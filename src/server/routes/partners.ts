import crypto from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, tx } from '../db'
import { config } from '../config'
import { hashPassword, validatePasswordStrength, verifyPassword } from '../auth'
import { hmacWithAppSecret } from '../settings'
import { notifyLeadership } from '../notify'
import { HttpError, nowIso } from '../util'
import { accountThread, accountWrites } from '../domain/enquiries'
import { ingestLead } from './integrations'
import { isAdminSwkUser, isManagerSwkUser, isOwnerSwkUser } from '../staff-access'

/**
 * SWK Partner Portal (ported from Betterway OS, reworded for real estate).
 * A2A partner agencies and referral affiliates apply, are approved by SWK management, sign in with their own
 * account (never a staff account), refer buyers, sellers, tenants or landlords, and follow each referral.
 * Privacy (UAE PDPL): a partner sees only the client's first name, the lead stage and the payout status.
 */

export const PARTNER_COOKIE = 'swk_partner'
const SESSION_TTL_S = 12 * 60 * 60
const DEPARTMENTS = ['Sales of Off-Plan Projects', 'Secondary Projects', 'Leasing'] as const

type Partner = Record<string, any>

// ---------------------------------------------------------------- session token (HMAC, stateless)
export function signPartnerToken(partnerId: number, exp = Math.floor(Date.now() / 1000) + SESSION_TTL_S): string {
  const body = Buffer.from(JSON.stringify({ k: 'SWK_PARTNER', id: partnerId, exp })).toString('base64url')
  return `${body}.${hmacWithAppSecret(`partner:${body}`)}`
}

export function verifyPartnerToken(token: string | undefined | null): number | null {
  if (!token) return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null
  const expected = hmacWithAppSecret(`partner:${body}`)
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (s.k !== 'SWK_PARTNER' || !Number.isInteger(s.id) || typeof s.exp !== 'number' || s.exp < Date.now() / 1000) return null
    return s.id
  } catch { return null }
}

const cookieOpts = (req: FastifyRequest, maxAge: number) => ({
  httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge,
  secure: !!(config.cookieSecure ?? (config.isProd && (req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https'))),
})

/** Public shape of a partner: never the password hash, lockout counters or internal notes. */
export function publicPartner(p: Partner) {
  return {
    id: p.id, partnerCode: p.partner_code, partnerType: p.partner_type, contactName: p.contact_name, agencyName: p.agency_name,
    email: p.email, phone: p.phone, reraOrn: p.rera_orn, reraBrn: p.rera_brn, tradeLicense: p.trade_license,
    bankName: p.bank_name, iban: p.iban ? `${String(p.iban).slice(0, 4)} •••• ${String(p.iban).slice(-4)}` : null,
    splitPct: p.split_pct, status: p.status, portalEnabled: !!p.portal_enabled, createdAt: p.created_at,
  }
}

function newPartnerCode(): string {
  for (;;) {
    const code = 'SWK-P' + crypto.randomInt(10000, 99999)
    if (!q.val(`SELECT 1 FROM partner_agencies WHERE partner_code = ?`, code)) return code
  }
}

/** Referrals with only the details a partner may see. */
export function partnerReferrals(partnerId: number) {
  return q.all<Record<string, any>>(
    `SELECT r.id, r.client_first_name, r.department, r.interest, r.budget_aed, r.community, r.created_at,
            l.lead_no, l.status AS stage,
            (SELECT status FROM partner_payouts p WHERE p.referral_id = r.id ORDER BY p.id DESC LIMIT 1) AS payout_status,
            (SELECT amount_aed FROM partner_payouts p WHERE p.referral_id = r.id ORDER BY p.id DESC LIMIT 1) AS payout_amount_aed
       FROM partner_referrals r LEFT JOIN leads l ON l.id = r.lead_id
      WHERE r.partner_id = ? ORDER BY r.id DESC`, partnerId,
  ).map(r => ({ ...r, stage: r.stage ?? 'New', payout_status: r.payout_status ?? (r.stage === 'Converted' ? 'Due after handover' : 'Not due yet') }))
}

export function partnerDashboard(partnerId: number) {
  const refs = partnerReferrals(partnerId)
  const paid = q.val<number>(`SELECT COALESCE(SUM(amount_aed), 0) FROM partner_payouts WHERE partner_id = ? AND status = 'Paid'`, partnerId) ?? 0
  const pending = q.val<number>(`SELECT COALESCE(SUM(amount_aed), 0) FROM partner_payouts WHERE partner_id = ? AND status IN ('Approved', 'Requested')`, partnerId) ?? 0
  return {
    referrals: refs.length,
    active: refs.filter(r => !['Converted', 'Lost', 'Unqualified', 'Cancelled'].includes(r.stage)).length,
    converted: refs.filter(r => r.stage === 'Converted').length,
    paidAed: paid, pendingAed: pending,
  }
}

// ---------------------------------------------------------------- route plugin
const applySchema = z.object({
  partnerType: z.enum(['agent', 'affiliate']).default('agent'),
  contactName: z.string().trim().min(2).max(120),
  agencyName: z.string().trim().max(160).optional().or(z.literal('')),
  email: z.string().trim().toLowerCase().email().max(160),
  phone: z.string().trim().min(7).max(40),
  reraOrn: z.string().trim().max(60).optional().or(z.literal('')),
  reraBrn: z.string().trim().max(60).optional().or(z.literal('')),
  tradeLicense: z.string().trim().max(80).optional().or(z.literal('')),
  bankName: z.string().trim().max(120).optional().or(z.literal('')),
  iban: z.string().trim().max(40).optional().or(z.literal('')).refine(v => !v || /^AE\d{21}$/i.test(v.replace(/\s+/g, '')), 'IBAN must be a 23-character UAE IBAN starting with AE'),
  password: z.string().max(200),
  agreement: z.literal(true, { message: 'Please accept the SWK partner terms' }),
  notes: z.string().max(1000).optional(),
}).superRefine((v, ctx) => {
  if (v.partnerType === 'agent' && (v.agencyName ?? '').length < 2) ctx.addIssue({ code: 'custom', path: ['agencyName'], message: 'Agency name is required for agents' })
  if (v.partnerType === 'agent' && !v.reraOrn && !v.reraBrn) ctx.addIssue({ code: 'custom', path: ['reraBrn'], message: 'Enter your RERA BRN or agency ORN' })
})

const referralSchema = z.object({
  clientName: z.string().trim().min(2).max(120),
  clientPhone: z.string().trim().min(7).max(40),
  clientEmail: z.string().trim().email().max(160).optional().or(z.literal('')),
  department: z.enum(DEPARTMENTS),
  interest: z.string().trim().max(60).optional(),
  budgetAed: z.coerce.number().min(0).max(1_000_000_000).optional(),
  community: z.string().trim().max(120).optional(),
  note: z.string().trim().max(800).optional(),
  clientConsent: z.literal(true, { message: 'Confirm the client agreed to be contacted by SWK Properties' }),
})

export default async function (app: FastifyInstance) {
  const strict = (max: number, minutes = 15) => ({ config: { rateLimit: { max, timeWindow: `${minutes} minutes` } } })

  /** The signed-in, approved partner, or a 401/403. */
  const activePartner = (req: FastifyRequest, reply: FastifyReply): Partner => {
    const id = verifyPartnerToken(req.cookies?.[PARTNER_COOKIE])
    if (!id) throw new HttpError(401, 'Please sign in to the SWK Partner Portal')
    const p = q.get<Partner>(`SELECT * FROM partner_agencies WHERE id = ? AND deleted_at IS NULL`, id)
    if (!p || p.status !== 'Approved' || !p.portal_enabled) {
      reply.setCookie(PARTNER_COOKIE, '', cookieOpts(req, 0))
      throw new HttpError(403, 'Your partner access is awaiting approval or has been switched off')
    }
    return p
  }
  /** Partner mutations carry the same custom client header as staff ones (CSRF). */
  const needClientHeader = (req: FastifyRequest) => {
    const h = String(req.headers['x-swk-client'] || '').toLowerCase()
    if (h !== 'web' && h !== 'mobile' && h !== 'native') throw new HttpError(403, 'Missing client header')
  }

  // ---- public: apply, sign in, sign out
  app.post('/api/public/partners/apply', strict(5), async (req, reply) => {
    needClientHeader(req)
    const b = applySchema.parse(req.body)
    validatePasswordStrength(b.password)
    if (q.val(`SELECT 1 FROM partner_agencies WHERE lower(email) = ?`, b.email)) {
      // Same answer either way, so the form cannot be used to find out who is a partner.
      return reply.code(201).send({ ok: true, status: 'Pending' })
    }
    const now = nowIso()
    const code = newPartnerCode()
    q.run(
      `INSERT INTO partner_agencies (partner_code, partner_type, contact_name, agency_name, email, phone, rera_orn, rera_brn, trade_license, bank_name, iban, password_hash, status, portal_enabled, notes, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'Pending', 0, ?, ?, ?)`,
      code, b.partnerType, b.contactName, b.agencyName || null, b.email, b.phone, b.reraOrn || null, b.reraBrn || null, b.tradeLicense || null,
      b.bankName || null, b.iban ? b.iban.replace(/\s+/g, '').toUpperCase() : null, hashPassword(b.password), b.notes ?? null, now, now,
    )
    notifyLeadership('New partner application', `${b.contactName}${b.agencyName ? ` (${b.agencyName})` : ''} applied to the SWK Partner Portal.`, '/partner-agents', 'approval')
    return reply.code(201).send({ ok: true, status: 'Pending' })
  })

  app.post('/api/public/partners/login', strict(10), async (req, reply) => {
    needClientHeader(req)
    const b = z.object({ email: z.string().trim().toLowerCase().email().max(160), password: z.string().max(200) }).parse(req.body)
    const p = q.get<Partner>(`SELECT * FROM partner_agencies WHERE lower(email) = ? AND deleted_at IS NULL`, b.email)
    const fail = () => new HttpError(401, 'Email or password is incorrect')
    if (!p) { verifyPassword(b.password, null); throw fail() }
    if (p.locked_until && p.locked_until > nowIso()) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.')
    if (!verifyPassword(b.password, p.password_hash)) {
      const n = Number(p.failed_logins || 0) + 1
      q.run(`UPDATE partner_agencies SET failed_logins = ?, locked_until = ? WHERE id = ?`, n >= 5 ? 0 : n, n >= 5 ? new Date(Date.now() + 15 * 60_000).toISOString() : null, p.id)
      throw fail()
    }
    if (p.status !== 'Approved' || !p.portal_enabled) throw new HttpError(403, p.status === 'Pending' ? 'Your application is still being reviewed by SWK Properties' : 'Your partner access is switched off. Contact SWK Properties.')
    q.run(`UPDATE partner_agencies SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?`, nowIso(), p.id)
    reply.setCookie(PARTNER_COOKIE, signPartnerToken(p.id), cookieOpts(req, SESSION_TTL_S))
    return { ok: true, partner: publicPartner(p) }
  })

  app.post('/api/public/partners/logout', async (req, reply) => {
    reply.setCookie(PARTNER_COOKIE, '', cookieOpts(req, 0))
    return { ok: true }
  })

  // ---- signed-in partner
  app.get('/api/public/partners/me', async (req, reply) => {
    const p = activePartner(req, reply)
    return { ok: true, partner: publicPartner(p), dashboard: partnerDashboard(p.id) }
  })

  app.get('/api/public/partners/referrals', async (req, reply) => ({ ok: true, referrals: partnerReferrals(activePartner(req, reply).id) }))

  app.get('/api/public/partners/payouts', async (req, reply) => {
    const p = activePartner(req, reply)
    return { ok: true, payouts: q.all(`SELECT p.id, p.amount_aed, p.status, p.reference, p.created_at, p.paid_at, r.client_first_name FROM partner_payouts p LEFT JOIN partner_referrals r ON r.id = p.referral_id WHERE p.partner_id = ? ORDER BY p.id DESC`, p.id) }
  })

  app.post('/api/public/partners/referrals', strict(30, 60), async (req, reply) => {
    needClientHeader(req)
    const p = activePartner(req, reply)
    const b = referralSchema.parse(req.body)
    const res = ingestLead({
      name: b.clientName, phone: b.clientPhone, email: b.clientEmail || undefined, source: 'Partner agency (A2A)', channel: 'Partner referral', partnerId: p.id, consent: true,
      interest: b.interest, message: `Referred by partner ${p.partner_code} (${p.agency_name || p.contact_name}). ${b.note ?? ''}`.trim(),
    })
    if (!res.duplicate && res.created) {
      q.run(`UPDATE leads SET department_division = ?, destination = COALESCE(?, destination), est_value = COALESCE(?, est_value) WHERE id = ?`,
        b.department, b.community || null, b.budgetAed ?? null, res.lead_id)
    }
    const first = b.clientName.split(/\s+/)[0]!
    const id = q.insert(
      `INSERT INTO partner_referrals (partner_id, lead_id, client_first_name, department, interest, budget_aed, community, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      p.id, res.lead_id, first, b.department, b.interest ?? null, b.budgetAed ?? null, b.community ?? null, b.note ?? null, nowIso(),
    )
    notifyLeadership('New partner referral', `${p.agency_name || p.contact_name} referred ${first} (${b.department}).`, `/e/leads/${res.lead_id}`, 'info')
    return reply.code(201).send({ ok: true, referralId: id })
  })

  // ---- messages between the partner and our team (the Enquiries page in the OS)
  const Message = z.object({ body: z.string().trim().min(1, 'Write a message').max(2000) })
  app.get('/api/public/partners/messages', async (req, reply) => ({ ok: true, ...accountThread({ partnerId: activePartner(req, reply).id }) }))
  app.post('/api/public/partners/messages', strict(60, 60), async (req, reply) => {
    needClientHeader(req)
    const p = activePartner(req, reply)
    const { body } = Message.parse(req.body)
    return { ok: true, ...tx(() => accountWrites({ partnerId: p.id, source: 'Partner message', name: p.agency_name || p.contact_name, phone: p.phone ?? '', email: p.email }, body)) }
  })

  // ---- staff: Owner, Admin and Operations Manager manage partners
  const manager = (req: any) => {
    const u = req.user
    if (!u || u.party_id || u.apiKey || !(isOwnerSwkUser(u) || isAdminSwkUser(u) || isManagerSwkUser(u))) throw new HttpError(403, 'Only the Owner, Admin and Operations Manager manage partners')
    return u
  }

  app.get('/api/partners', async (req) => {
    manager(req)
    const rows = q.all<Partner>(`SELECT * FROM partner_agencies WHERE deleted_at IS NULL ORDER BY CASE status WHEN 'Pending' THEN 0 ELSE 1 END, id DESC`)
    return { ok: true, partners: rows.map(p => ({ ...publicPartner(p), notes: p.notes, decisionNote: p.decision_note, lastLoginAt: p.last_login_at, dashboard: partnerDashboard(p.id) })) }
  })

  app.get('/api/partners/:id/referrals', async (req) => {
    manager(req)
    const id = Number((req.params as any).id)
    return {
      ok: true,
      referrals: q.all(`SELECT r.*, l.lead_no, l.company AS client_name, l.status AS stage FROM partner_referrals r LEFT JOIN leads l ON l.id = r.lead_id WHERE r.partner_id = ? ORDER BY r.id DESC`, id),
      payouts: q.all(`SELECT * FROM partner_payouts WHERE partner_id = ? ORDER BY id DESC`, id),
    }
  })

  app.post('/api/partners/:id/decision', async (req) => {
    const u = manager(req)
    const id = Number((req.params as any).id)
    const b = z.object({ action: z.enum(['approve', 'suspend', 'reject', 'reactivate']), note: z.string().max(500).optional(), splitPct: z.coerce.number().min(0).max(50).optional() }).parse(req.body)
    const p = q.get<Partner>(`SELECT * FROM partner_agencies WHERE id = ? AND deleted_at IS NULL`, id)
    if (!p) throw new HttpError(404, 'Partner not found')
    const next = { approve: ['Approved', 1], reactivate: ['Approved', 1], suspend: ['Suspended', 0], reject: ['Rejected', 0] }[b.action] as [string, number]
    q.run(`UPDATE partner_agencies SET status = ?, portal_enabled = ?, decision_note = ?, split_pct = COALESCE(?, split_pct), decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?`,
      next[0], next[1], b.note ?? null, b.splitPct ?? null, u.id, nowIso(), nowIso(), id)
    return { ok: true, status: next[0] }
  })

  app.post('/api/partners/:id/payouts', async (req, reply) => {
    const u = manager(req)
    const id = Number((req.params as any).id)
    const b = z.object({ referralId: z.coerce.number().int().positive().optional(), amountAed: z.coerce.number().positive().max(10_000_000), status: z.enum(['Approved', 'Paid']).default('Approved'), reference: z.string().max(80).optional(), note: z.string().max(400).optional() }).parse(req.body)
    if (!q.val(`SELECT 1 FROM partner_agencies WHERE id = ? AND deleted_at IS NULL`, id)) throw new HttpError(404, 'Partner not found')
    if (b.referralId && !q.val(`SELECT 1 FROM partner_referrals WHERE id = ? AND partner_id = ?`, b.referralId, id)) throw new HttpError(400, 'That referral belongs to another partner')
    const now = nowIso()
    const pid = q.insert(`INSERT INTO partner_payouts (partner_id, referral_id, amount_aed, status, reference, note, created_by, created_at, paid_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      id, b.referralId ?? null, b.amountAed, b.status, b.reference ?? null, b.note ?? null, u.id, now, b.status === 'Paid' ? now : null)
    return reply.code(201).send({ ok: true, payoutId: pid })
  })

  app.post('/api/partners/payouts/:pid/paid', async (req) => {
    manager(req)
    const pid = Number((req.params as any).pid)
    const b = z.object({ reference: z.string().max(80).optional() }).parse(req.body ?? {})
    const r = q.run(`UPDATE partner_payouts SET status = 'Paid', paid_at = ?, reference = COALESCE(?, reference) WHERE id = ? AND status <> 'Paid'`, nowIso(), b.reference ?? null, pid)
    if (!r.changes) throw new HttpError(404, 'Payout not found or already paid')
    return { ok: true }
  })
}
