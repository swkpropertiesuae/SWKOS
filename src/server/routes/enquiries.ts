/** Enquiries from outside: the staff list and conversation, and the live chat of the website (docs/WEBSITE-LEADS.md). */
import crypto from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, tx } from '../db'
import { enquiryRef, isLiveThread, outsideMessages, staffAnswers, touch, visitorWrites } from '../domain/enquiries'
import { getDef, patchRecord, SYSTEM_CTX } from '../engine'
import { queueEmail, smtpConfigured } from '../mailer'
import { notify } from '../notify'
import { getSetting } from '../settings'
import { canHandleEnquiries } from '../staff-access'
import { bad, forbidden, HttpError, notFound, nowIso } from '../util'
import { idOf } from './helpers'
import { ingestLead, same } from './integrations'

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
const ANSWERED_BY = ['Phone call', 'WhatsApp', 'Email', 'Met in person'] as const

export default async function (app: FastifyInstance) {
  const staff = (req: any) => {
    const u = req.user
    if (!u) throw new HttpError(401, 'Please sign in')
    if (u.party_id || u.apiKey) throw forbidden('Company staff access required')
    return u
  }
  const one = (req: any) => {
    const u = staff(req), e = q.get<any>(`SELECT * FROM enquiries WHERE id = ?`, idOf(req.params.id))
    if (!e || (!canHandleEnquiries(u) && Number(e.assigned_to) !== Number(u.id))) throw notFound('Enquiry not found')
    return { u, e }
  }
  const people = () => q.all<any>(`SELECT id, name, email FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL ORDER BY name`).map(p => ({ id: Number(p.id), name: String(p.name || p.email) }))
  const view = (e: any) => ({
    id: Number(e.id), ref: enquiryRef(Number(e.id)), source: e.source, name: e.name || e.phone || e.email || 'Visitor', phone: e.phone, email: e.email, page: e.page_url,
    leadId: e.lead_id ? Number(e.lead_id) : null, leadNo: e.lead_no ?? '', status: e.status, waitingSince: e.waiting_since, assignedTo: e.assigned_to ? Number(e.assigned_to) : null, assignee: e.assignee ?? '',
    lastMessage: String(e.last_body ?? '').slice(0, 200), createdAt: e.created_at, updatedAt: e.updated_at, firstResponseAt: e.first_response_at,
  })
  const SELECT = `SELECT e.*, l.lead_no, u.name AS assignee, (SELECT m.body FROM enquiry_messages m WHERE m.enquiry_id = e.id AND m.from_side <> 'system' ORDER BY m.id DESC LIMIT 1) AS last_body FROM enquiries e LEFT JOIN leads l ON l.id = e.lead_id LEFT JOIN users u ON u.id = e.assigned_to`

  app.get('/api/v1/enquiries', async req => {
    const u = staff(req), handles = canHandleEnquiries(u)
    const p = z.object({ view: z.enum(['waiting', 'open', 'closed', 'all']).default('open'), source: z.string().max(60).default(''), q: z.string().trim().max(80).default(''), page: z.coerce.number().int().min(1).default(1) }).parse(req.query)
    const scope = handles ? '1 = 1' : 'e.assigned_to = ?', mine = handles ? [] : [u.id]
    const VIEWS = { waiting: `e.waiting_since IS NOT NULL`, open: `e.status <> 'Closed'`, closed: `e.status = 'Closed'`, all: '1 = 1' }
    const like = `%${p.q.toLowerCase().replace(/[\\%_]/g, m => `\\${m}`)}%`
    const where = `${scope} AND ${VIEWS[p.view]}${p.source ? ' AND e.source = ?' : ''}${p.q ? ` AND (lower(e.name) LIKE ? ESCAPE '\\' OR e.phone LIKE ? ESCAPE '\\' OR lower(e.email) LIKE ? ESCAPE '\\')` : ''}`
    const args = [...mine, ...(p.source ? [p.source] : []), ...(p.q ? [like, like, like] : [])]
    const n = (v: keyof typeof VIEWS) => Number(q.val(`SELECT COUNT(*) FROM enquiries e WHERE ${scope} AND ${VIEWS[v]}`, ...mine) ?? 0)
    const count = Number(q.val(`SELECT COUNT(*) FROM enquiries e WHERE ${where}`, ...args) ?? 0)
    return {
      canAssign: handles, people: handles ? people() : [], answeredBy: ANSWERED_BY,
      counts: { waiting: n('waiting'), open: n('open'), closed: n('closed'), all: n('all') },
      sources: q.all<any>(`SELECT e.source, COUNT(*) n FROM enquiries e WHERE ${scope} GROUP BY e.source ORDER BY n DESC`, ...mine).map(s => ({ source: s.source, count: Number(s.n) })),
      count, page: p.page, pages: Math.max(1, Math.ceil(count / 40)),
      rows: q.all<any>(`${SELECT} WHERE ${where} ORDER BY CASE WHEN e.waiting_since IS NULL THEN 1 ELSE 0 END, CASE WHEN e.waiting_since IS NULL THEN NULL ELSE e.waiting_since END, e.updated_at DESC LIMIT 40 OFFSET ?`, ...args, (p.page - 1) * 40).map(view),
    }
  })

  app.get('/api/v1/enquiries/:id', async req => {
    const { u, e } = one(req)
    const full = q.get<any>(`${SELECT} WHERE e.id = ?`, e.id)
    return {
      ...view(full), live: isLiveThread(e.source), canEmail: Boolean(e.email) && smtpConfigured(), canAssign: canHandleEnquiries(u),
      messages: q.all<any>(`SELECT m.*, x.name AS user_name FROM enquiry_messages m LEFT JOIN users x ON x.id = m.user_id WHERE m.enquiry_id = ? ORDER BY m.id LIMIT 500`, e.id)
        .map(m => ({ id: Number(m.id), from: m.from_side, by: m.user_name ?? '', body: m.body, at: m.created_at })),
    }
  })

  /** Chat, partners and the client portal read the reply on their page; a form or portal enquiry gets it by email. */
  app.post('/api/v1/enquiries/:id/reply', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async req => {
    const { u, e } = one(req)
    const { body } = z.object({ body: z.string().trim().min(1, 'Write a reply').max(4000) }).parse(req.body)
    if (!isLiveThread(e.source)) {
      if (!e.email) throw bad('This person left no email. Call or send a WhatsApp, then choose how you answered.')
      if (!smtpConfigured()) throw bad('Email is not connected yet. Call or send a WhatsApp, then choose how you answered.')
      queueEmail({ to: e.email, subject: 'Your enquiry with SWK Properties', body, link_entity: e.lead_id ? 'leads' : undefined, link_id: e.lead_id ? Number(e.lead_id) : undefined, userId: Number(u.id) })
    }
    tx(() => staffAnswers(e, u, body))
    if (e.party_id) for (const x of q.all<any>(`SELECT id FROM users WHERE party_id = ? AND active = 1 AND deleted_at IS NULL`, e.party_id)) notify(Number(x.id), 'New message from SWK Properties', body.slice(0, 160), '/portal', 'info')
    return { ok: true }
  })

  app.post('/api/v1/enquiries/:id/answered', async req => {
    const { u, e } = one(req)
    const b = z.object({ how: z.enum(ANSWERED_BY), note: z.string().trim().max(2000).default('') }).parse(req.body)
    tx(() => staffAnswers(e, u, `Answered by ${b.how.toLowerCase()}${b.note ? `: ${b.note}` : ''}`, 'system'))
    return { ok: true }
  })

  app.post('/api/v1/enquiries/:id/assign', async req => {
    const { u, e } = one(req)
    if (!canHandleEnquiries(u)) throw forbidden('Only the enquiries team can give an enquiry to someone.')
    const { userId } = z.object({ userId: z.coerce.number().int().positive() }).parse(req.body)
    const to = people().find(p => p.id === userId)
    if (!to) throw bad('Choose a staff member')
    tx(() => {
      const now = nowIso()
      q.run(`UPDATE enquiries SET assigned_to = ?, status = CASE WHEN status = 'New' THEN 'In progress' ELSE status END, updated_at = ? WHERE id = ?`, userId, now, e.id)
      q.insert(`INSERT INTO enquiry_messages (enquiry_id, from_side, user_id, body, created_at) VALUES (?, 'system', ?, ?, ?)`, e.id, u.id, `Given to ${to.name}`, now)
      // The lead goes with it, so the person can open and work on it.
      if (e.lead_id && q.val(`SELECT 1 FROM leads WHERE id = ? AND deleted_at IS NULL`, e.lead_id)) patchRecord(getDef('leads'), Number(e.lead_id), { owner_id: userId }, SYSTEM_CTX)
    })
    touch({ ...e, assigned_to: userId })
    if (userId !== Number(u.id)) notify(userId, `Enquiry for you: ${e.name || e.source}`, `${e.source}, from ${u.name}. Answer within one hour.`, `/enquiries?id=${e.id}`, 'enquiry')
    return { ok: true }
  })

  app.post('/api/v1/enquiries/:id/close', async req => {
    const { u, e } = one(req)
    const { note } = z.object({ note: z.string().trim().max(500).default('') }).parse(req.body ?? {})
    tx(() => {
      const now = nowIso()
      q.run(`UPDATE enquiries SET status = 'Closed', waiting_since = NULL, updated_at = ? WHERE id = ?`, now, e.id)
      q.insert(`INSERT INTO enquiry_messages (enquiry_id, from_side, user_id, body, created_at) VALUES (?, 'system', ?, ?, ?)`, e.id, u.id, `Closed${note ? `: ${note}` : ''}`, now)
    })
    touch(e)
    return { ok: true }
  })

  // ================================================================ live chat on the website
  // The website's own server calls these with the lead secret, so the browser never sees it. The visitor holds a random token; only its hash is stored.
  const site = (req: any) => {
    const secret = String(getSetting('lead_webhook_secret') || '')
    if (!secret || !same(secret, String(req.params.secret))) throw new HttpError(404, 'Not found')
  }
  const visitor = (req: any) => {
    const token = String(req.headers['x-visitor-token'] ?? '')
    const e = /^[\w-]{40,64}$/.test(token) ? q.get<any>(`SELECT * FROM enquiries WHERE visitor_hash = ?`, sha(token)) : null
    if (!e) throw new HttpError(404, 'This chat has ended. Please start a new one.')
    return e
  }
  const limit = { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }
  const Text = z.string().trim().min(1, 'Write a message').max(2000)

  app.post('/api/public/chat/:secret/start', limit, async (req, reply) => {
    site(req)
    const b = z.object({ name: z.string().trim().min(2, 'Write your name').max(120), phone: z.string().trim().max(40).optional(), email: z.union([z.literal(''), z.string().trim().email('Check the email address').max(160)]).optional(), message: Text, page: z.string().max(300).optional() })
      .refine(v => v.email || /^\+?[\d\s()-]{7,}$/.test(v.phone ?? ''), 'Leave a phone number or an email so we can reach you').parse(req.body)
    const token = crypto.randomBytes(32).toString('base64url'), visitorHash = sha(token)
    const r = tx(() => ingestLead({ external_id: `chat:${visitorHash.slice(0, 24)}`, name: b.name, phone: b.phone || undefined, email: b.email || undefined, message: b.message, source: 'Website', channel: 'Website chat', page: b.page, consent: true, visitorHash }))
    if (r.duplicate) throw bad('Please try again')
    return reply.status(201).send({ token, messages: outsideMessages(r.enquiry_id) })
  })
  app.get('/api/public/chat/:secret/messages', limit, async req => {
    site(req)
    const e = visitor(req), { after } = z.object({ after: z.coerce.number().int().min(0).default(0) }).parse(req.query)
    return { messages: outsideMessages(Number(e.id), after), closed: e.status === 'Closed' }
  })
  app.post('/api/public/chat/:secret/messages', limit, async req => {
    site(req)
    const e = visitor(req), { body } = z.object({ body: Text }).parse(req.body)
    if (Number(q.val(`SELECT COUNT(*) FROM enquiry_messages WHERE enquiry_id = ? AND from_side = 'visitor' AND created_at > ?`, e.id, new Date(Date.now() - 60_000).toISOString()) ?? 0) >= 15) throw new HttpError(429, 'Please wait a moment before sending more')
    tx(() => visitorWrites(e, body))
    return { messages: outsideMessages(Number(e.id)) }
  })
}
