/**
 * SWK Inside — the standalone team messenger + Cloud PBX calling + Leads app (iOS, Android, web).
 *
 * Everything the native SWK Inside app needs that the OS routes do not already provide:
 *  - GET  /api/inside/bootstrap        who am I, what can I do, line status, unread counts
 *  - GET  /api/inside/stream           ONE live stream (chat, calls/SMS, notifications, lead assignments)
 *  - Leads (agent):    list, timeline (remarks + activity), add remark
 *  - Assign (Owner/Admin/Manager): list leads, create lead (Owner/Admin), share masked/unmasked, recall
 *  - WhatsApp, scoped: agents see only conversations of leads assigned to them; CRM staff see all.
 *
 * The Cloud PBX account balance is never read or returned here (owner policy).
 */
import { assertMayContact } from '../domain/telemarketing'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, tx } from '../db'
import { can } from '../engine'
import { liveBus, liveScope } from '../notify'
import { getSetting } from '../settings'
import { bad, forbidden, HttpError, notFound, nowIso } from '../util'
import { idOf } from './helpers'
import { pbxConfigured } from '../integrations/pbx'
import { ackLiveDelivery, dispatchPushToUser, markLiveServiceStream } from '../integrations/push'
import { config } from '../config'
import { asksForUpdates, publishedAndroidBuild } from './app-download'
import { normalizePhone, sendWhatsApp, waConfigured } from '../integrations/whatsapp'
import {
  VAULT_LEAD_CATEGORIES,
  VAULT_LEAD_STATUSES,
  VAULT_REF_PREFIX,
  canAssignVaultLeads,
  canSeeUnmaskedVaultMatch,
  createVaultLead,
  getVaultLeadSecretsForServerMemory,
  isLeadVaultCustodian,
  isOpaqueVaultToken,
  listSharedVaultLeadsForAgent,
  listVaultLeadsForCustodian,
  logVaultLeadActivity,
  lookupVaultMatchByPhone,
  lookupVaultMatchByRef,
  recallVaultLead,
  requireVaultAssigner,
  resolveVaultTargetForUser,
  scrubLeadSecretsFromText,
  scrubUpstreamError,
  shareVaultLeadWithAgent,
  updateSharedVaultLeadProgress,
  MASKED_EMAIL,
  MASKED_PHONE,
  MASKED_DETAIL,
} from '../domain/lead-vault'
import { canUseSalesDesk, canSuperviseSalesDesk, isSalesDeskAgent } from '../staff-access'
import { momentOf, showDates } from '../../shared/dates'

function staffId(req: FastifyRequest): number {
  if (!req.user || req.user.party_id) throw forbidden('Company staff only')
  return req.user.id
}

/** Lead-level live ping for the Inside app (never carries contact details). */
export function emitInside(userId: number, event: Record<string, unknown>) {
  liveBus.emit(`inside:${liveScope()}:${userId}`, { ...event, at: nowIso() })
}

export const REMARK_OUTCOMES = [
  // 'Called' is what the first SWK Inside build sends after a call: keep it valid.
  'Called',
  'Connected',
  'No answer',
  'Busy',
  'Switched off',
  'Wrong number',
  'Call back later',
  'Interested',
  'Not interested',
  'Viewing booked',
  'Offer discussed',
  'Follow-up',
  'Note',
] as const

/** Outcomes that mean the agent tried to reach the client (updates last_contacted_at). */
const CONTACT_OUTCOMES = new Set<string>(['Called', 'Connected', 'No answer', 'Busy', 'Switched off', 'Wrong number', 'Call back later'])

/** End of today in Dubai (UTC+4, no DST) as a UTC ISO string. */
function endOfDubaiDayIso(now = new Date()): string {
  const day = new Date(now.getTime() + 4 * 3600_000).toISOString().slice(0, 10)
  return new Date(new Date(`${day}T00:00:00+04:00`).getTime() + 24 * 3600_000 - 1).toISOString()
}

const activeStreams = new Map<string, number>()

/** The SWK Inside build the phone says it runs (Android versionCode), or null. */
function insideBuildOf(req: FastifyRequest): number | null {
  const raw = Number(req.headers['x-swk-app-build'] ?? (req.query as any)?.build ?? 0)
  return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null
}
const insideDownloadUrl = () => `${(config.baseUrl || 'https://os.swk.properties').replace(/\/$/, '')}/get-inside`

// Phones on SWK Inside builds older than 3 have no update prompt of their own: the server reminds them once a day
// with a notification instead.
const FIRST_BUILD_WITH_PROMPT = 3
const UPDATE_NUDGE_EVERY_MS = 24 * 60 * 60 * 1000
const lastUpdateNudge = new Map<number, number>()
async function nudgeOldInsideBuild(req: FastifyRequest, uid: number): Promise<void> {
  const mine = insideBuildOf(req)
  if (!asksForUpdates() || mine === null || mine >= FIRST_BUILD_WITH_PROMPT) return
  if (String(req.headers['x-swk-app'] || '') !== 'inside' || String(req.headers['x-swk-app-platform'] || '') !== 'android') return
  const last = lastUpdateNudge.get(uid) ?? 0
  if (Date.now() - last < UPDATE_NUDGE_EVERY_MS) return
  const latest = await publishedAndroidBuild('inside')
  if (latest === null || mine >= latest) return
  lastUpdateNudge.set(uid, Date.now())
  await dispatchPushToUser(uid, {
    title: 'Update SWK Inside',
    body: 'A new version of SWK Inside is ready. Open os.swk.properties/get-inside on this phone and tap Download. If it says "App not installed", uninstall the old SWK Inside first, then install again.',
    url: insideDownloadUrl(),
    tag: 'swk-inside-update',
    channel: 'swk_ops_alerts',
  })
}

export default async function (app: FastifyInstance) {
  // ------------------------------------------------------------------ bootstrap
  app.get('/api/inside/bootstrap', async (req) => {
    const uid = staffId(req)
    const u = req.user!
    const ext = q.get<{ extension_no: string; caller_id: string; is_online: number }>(
      `SELECT extension_no, caller_id, is_online FROM pbx_extensions WHERE user_id = ? AND active = 1`,
      uid,
    )
    const chatUnread = Number(
      q.val<number>(
        `SELECT COALESCE(SUM((SELECT COUNT(*) FROM chat_messages m
            WHERE m.thread_id = cm.thread_id AND m.id > cm.last_read_id AND m.user_id <> ? AND m.deleted_at IS NULL AND m.kind <> 'system')), 0)
         FROM chat_members cm WHERE cm.user_id = ? AND cm.archived = 0`,
        uid,
        uid,
      ) ?? 0,
    )
    const leadsOpen = Number(
      q.val<number>(
        `SELECT COUNT(*) FROM inside_vault_leads WHERE deleted_at IS NULL AND assigned_user_id = ? AND status NOT IN ('Closed Won','Closed Lost','Recalled')`,
        uid,
      ) ?? 0,
    )
    // Follow-ups are stored as UTC ISO strings; "due" means on or before the end of today in Dubai.
    const followUpsDue = Number(
      q.val<number>(
        `SELECT COUNT(DISTINCT r.vault_lead_id) FROM inside_vault_lead_remarks r
         JOIN inside_vault_leads l ON l.id = r.vault_lead_id
         WHERE l.assigned_user_id = ? AND l.deleted_at IS NULL AND l.status NOT IN ('Closed Won','Closed Lost')
           AND r.next_follow_up_at IS NOT NULL AND r.next_follow_up_at <= ?
           AND r.id = (SELECT MAX(r2.id) FROM inside_vault_lead_remarks r2 WHERE r2.vault_lead_id = r.vault_lead_id)`,
        uid,
        endOfDubaiDayIso(),
      ) ?? 0,
    )
    void nudgeOldInsideBuild(req, uid).catch(() => {})
    return {
      user: { id: uid, name: u.name, email: u.email, role: (u as any).role_name || (u as any).role || '' },
      permissions: {
        can_assign_leads: canAssignVaultLeads(u),
        can_create_leads: isLeadVaultCustodian(u),
        can_whatsapp_all: can(u, 'crm', 'view'),
        sales_desk: canUseSalesDesk(u),
        sales_desk_supervisor: canSuperviseSalesDesk(u),
        sales_desk_agent: isSalesDeskAgent(u),
      },
      line: {
        pbx_configured: pbxConfigured(),
        extension: ext ? { number: ext.extension_no, caller_id: ext.caller_id || '', online: Boolean(ext.is_online) } : null,
        whatsapp_configured: waConfigured(),
        sms_enabled: pbxConfigured() && Boolean(getSetting('pbx_sms_sender_id') || getSetting('pbx_default_did')),
      },
      counts: { chat_unread: chatUnread, leads_open: leadsOpen, follow_ups_due: followUpsDue },
      lead_statuses: VAULT_LEAD_STATUSES,
      lead_categories: VAULT_LEAD_CATEGORIES,
      remark_outcomes: REMARK_OUTCOMES,
      server_time: nowIso(),
    }
  })

  // Newer SWK Inside builds ask this when they open and show "Update available" with a Download button.
  app.get('/api/inside/update-status', async (req) => {
    staffId(req)
    const latestBuild = await publishedAndroidBuild('inside')
    const myBuild = insideBuildOf(req)
    return {
      latestBuild,
      myBuild,
      needsUpdate: asksForUpdates() && myBuild !== null && latestBuild !== null && myBuild < latestBuild,
      downloadUrl: insideDownloadUrl(),
    }
  })

  // ------------------------------------------------------------------ one live stream
  app.get('/api/inside/stream', async (req, reply) => {
    const uid = staffId(req)
    const scope = liveScope()
    const key = `${scope}:${uid}`
    const open = activeStreams.get(key) ?? 0
    if (open >= 6) throw new HttpError(429, 'Too many SWK Inside live connections')
    activeStreams.set(key, open + 1)
    const sessHash = req.sessionHash ?? null
    // The Android app's background connection names the push token of its phone, so pushes to that phone pause while
    // the connection itself delivers. Only a token this user registered counts.
    const rawLiveToken = req.headers['x-swk-live-push-token']
    const liveToken = req.headers['x-swk-live-service'] === '1' && typeof rawLiveToken === 'string' ? rawLiveToken.trim().slice(0, 4096) : ''
    const liveTokenOwned =
      !!liveToken &&
      !!q.get(`SELECT 1 AS x FROM push_subscriptions WHERE endpoint_or_token = ? AND user_id = ? AND active = 1`, liveToken, uid)
    if (liveTokenOwned) markLiveServiceStream(liveToken, true)
    reply.hijack()
    const res = reply.raw
    const baseHeaders = reply.getHeaders() as Record<string, string | string[] | number | undefined>
    res.writeHead(200, {
      ...baseHeaders,
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })
    // ~2 KB of padding so proxies and React Native's XHR flush the first event right away.
    res.write(`: ${' '.repeat(2048)}\nretry: 3000\n\n`)
    const write = (event: string, data: unknown) => {
      try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`) } catch { /* closed */ }
    }
    write('ready', { at: nowIso() })
    const channels: [string, (e: any) => void][] = [
      [`chat:${scope}:${uid}`, (e) => write('chat', e)],
      [`pbx:${scope}:${uid}`, (e) => write('pbx', e)],
      [`u:${scope}:${uid}`, (e) => write('notify', { id: e?.id, title: e?.title, body: e?.body, link: e?.link, kind: e?.kind })],
      [`inside:${scope}:${uid}`, (e) => write('inside', e)],
    ]
    let closed = false
    const cleanup = () => {
      if (closed) return
      closed = true
      clearInterval(ping)
      if (liveTokenOwned) markLiveServiceStream(liveToken, false)
      for (const [ch, fn] of channels) liveBus.off(ch, fn)
      liveBus.off(`revoke:${scope}:${uid}`, onRevoke)
      const n = (activeStreams.get(key) ?? 1) - 1
      if (n <= 0) activeStreams.delete(key)
      else activeStreams.set(key, n)
    }
    const onRevoke = (ev: any) => {
      if (ev?.exceptHash && sessHash && ev.exceptHash === sessHash) return
      if (ev?.sessionHash && sessHash && ev.sessionHash !== sessHash) return
      cleanup()
      try { res.end() } catch { /* ignore */ }
    }
    for (const [ch, fn] of channels) liveBus.on(ch, fn)
    liveBus.on(`revoke:${scope}:${uid}`, onRevoke)
    const ping = setInterval(() => {
      try { res.write(': ping\n\n') } catch { cleanup() }
    }, 20_000)
    req.raw.on('close', cleanup)
    res.on('close', cleanup)
  })

  // The background connection confirms which live events it showed, so the matching push to that phone is skipped.
  app.post('/api/inside/live-ack', async (req) => {
    const uid = staffId(req)
    const b = z
      .object({ token: z.string().min(4).max(4096), keys: z.array(z.string().min(1).max(120)).min(1).max(50) })
      .parse(req.body || {})
    const token = b.token.trim()
    const owned = q.get(`SELECT 1 AS x FROM push_subscriptions WHERE endpoint_or_token = ? AND user_id = ? AND active = 1`, token, uid)
    if (owned) ackLiveDelivery(token, b.keys)
    return { ok: true }
  })

  // ------------------------------------------------------------------ Leads (assigned agent)
  app.get('/api/inside/leads', async (req) => {
    staffId(req)
    const qs = req.query as any
    return listSharedVaultLeadsForAgent(req.user!, {
      q: typeof qs?.q === 'string' ? qs.q : undefined,
      status: typeof qs?.status === 'string' ? qs.status : undefined,
    })
  })

  app.get('/api/inside/leads/:id/timeline', async (req) => {
    const uid = staffId(req)
    const id = idOf((req.params as any).id)
    const lead = q.get<{ id: number; vault_ref: string; assigned_user_id: number | null; share_mode: string }>(
      `SELECT id, vault_ref, assigned_user_id, share_mode FROM inside_vault_leads WHERE id = ? AND deleted_at IS NULL`,
      id,
    )
    if (!lead) throw notFound('Lead not found')
    const supervisor = canAssignVaultLeads(req.user)
    if (!supervisor && lead.assigned_user_id !== uid) throw forbidden('This lead is not assigned to you')
    const custodian = isLeadVaultCustodian(req.user)
    const open = custodian || (lead.share_mode === 'unmasked' && lead.assigned_user_id === uid)
    const secrets = open ? null : getVaultLeadSecretsForServerMemory(id)
    const clean = (t: string) => (open ? t : scrubLeadSecretsFromText(t, secrets))
    const remarks = q.all<any>(
      `SELECT id, user_id, user_name, outcome, body, next_follow_up_at, created_at FROM inside_vault_lead_remarks WHERE vault_lead_id = ? ORDER BY id DESC LIMIT 200`,
      id,
    ).map(r => ({ ...r, body: clean(r.body || '') }))
    const activity = q.all<any>(
      `SELECT id, user_name, channel, status, summary, created_at FROM inside_vault_lead_logs WHERE vault_lead_id = ? ORDER BY id DESC LIMIT 200`,
      id,
    ).map(r => ({ ...r, summary: clean(r.summary || '') }))
    return { vault_ref: lead.vault_ref, remarks, activity }
  })

  app.post('/api/inside/leads/:id/remarks', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const uid = staffId(req)
    const id = idOf((req.params as any).id)
    const b = z.object({
      outcome: z.enum(REMARK_OUTCOMES).default('Note'),
      body: z.string().trim().max(4000).default(''),
      next_follow_up_at: z.string().trim().max(40).nullable().optional(),
      status: z.string().trim().max(40).optional(),
    }).parse(req.body ?? {})
    if (!b.body && b.outcome === 'Note') throw bad('Write a remark or choose an outcome')
    if (b.next_follow_up_at && Number.isNaN(momentOf(b.next_follow_up_at).getTime())) throw bad('Follow-up date is not valid')
    // Store follow-ups as UTC ISO so the "due today" count compares like with like.
    const followUp = b.next_follow_up_at ? momentOf(b.next_follow_up_at).toISOString() : null
    const lead = q.get<{ id: number; vault_ref: string; assigned_user_id: number | null; assigned_by_user_id: number | null }>(
      `SELECT id, vault_ref, assigned_user_id, assigned_by_user_id FROM inside_vault_leads WHERE id = ? AND deleted_at IS NULL`,
      id,
    )
    if (!lead) throw notFound('Lead not found')
    if (!canAssignVaultLeads(req.user) && lead.assigned_user_id !== uid) throw forbidden('This lead is not assigned to you')
    if (b.status && !(VAULT_LEAD_STATUSES as readonly string[]).includes(b.status)) throw bad(`Invalid status: ${b.status}`)
    // Only the assigned agent or a custodian may change the status (same rule as the Vault itself).
    // Checked before anything is written, so a refused status never leaves a half-saved remark behind.
    if (b.status && !isLeadVaultCustodian(req.user) && lead.assigned_user_id !== uid) {
      throw forbidden('Only the agent working this lead (or the Owner/Admin) can change its status')
    }
    const now = nowIso()
    const remarkId = tx(() => {
      const newId = q.insert(
        `INSERT INTO inside_vault_lead_remarks (vault_lead_id, user_id, user_name, outcome, body, next_follow_up_at, created_at) VALUES (?,?,?,?,?,?,?)`,
        id,
        uid,
        req.user!.name,
        b.outcome,
        b.body,
        followUp,
        now,
      )
      if (b.status) updateSharedVaultLeadProgress(req.user!, id, { status: b.status })
      if (CONTACT_OUTCOMES.has(b.outcome)) {
        q.run(`UPDATE inside_vault_leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?`, now, now, id)
      }
      logVaultLeadActivity(id, req.user!, 'remark', b.outcome, `Remark: ${b.outcome}${followUp ? ` · follow-up ${showDates(followUp)}` : ''}`)
      return newId
    })
    if (lead.assigned_by_user_id && lead.assigned_by_user_id !== uid) {
      emitInside(lead.assigned_by_user_id, { type: 'lead_remark', lead_id: id, vault_ref: lead.vault_ref })
    }
    emitInside(uid, { type: 'lead_remark', lead_id: id, vault_ref: lead.vault_ref })
    return { ok: true, id: remarkId }
  })

  // ------------------------------------------------------------------ Assign (Owner / Admin / Manager)
  app.get('/api/inside/assign/leads', async (req) => {
    staffId(req)
    requireVaultAssigner(req.user)
    const qs = req.query as any
    const params = {
      q: typeof qs?.q === 'string' ? qs.q : undefined,
      status: typeof qs?.status === 'string' ? qs.status : undefined,
      assigned_user_id: typeof qs?.assigned_user_id === 'string' ? qs.assigned_user_id : undefined,
      category: typeof qs?.category === 'string' ? qs.category : undefined,
    }
    if (isLeadVaultCustodian(req.user)) return { ...listVaultLeadsForCustodian(req.user!, params), sees_contacts: true }
    // The Operations Manager assigns leads without seeing their contact details.
    const where: string[] = ['l.deleted_at IS NULL']
    const args: any[] = []
    if (params.status && params.status !== 'all') { where.push('l.status = ?'); args.push(params.status) }
    if (params.category && params.category !== 'all') { where.push('l.lead_category = ?'); args.push(params.category) }
    if (params.assigned_user_id === 'unassigned') where.push('l.assigned_user_id IS NULL')
    else if (params.assigned_user_id && /^\d+$/.test(params.assigned_user_id)) { where.push('l.assigned_user_id = ?'); args.push(Number(params.assigned_user_id)) }
    const rows = q.all<any>(
      `SELECT l.id, l.vault_ref, l.lead_category, l.community_area, l.property_interest, l.budget_band, l.source, l.agent_brief,
              l.status, l.share_mode, l.assigned_user_id, l.assigned_at, l.last_contacted_at, l.created_at, l.updated_at,
              au.name AS assigned_user_name, ab.name AS assigned_by_name
       FROM inside_vault_leads l
       LEFT JOIN users au ON au.id = l.assigned_user_id
       LEFT JOIN users ab ON ab.id = l.assigned_by_user_id
       WHERE ${where.join(' AND ')} ORDER BY l.id DESC LIMIT 300`,
      ...args,
    ).map(r => {
      const secrets = getVaultLeadSecretsForServerMemory(r.id)
      const s = (t: string) => scrubLeadSecretsFromText(t || '', secrets)
      return {
        ...r,
        community_area: s(r.community_area), property_interest: s(r.property_interest), budget_band: s(r.budget_band),
        source: s(r.source), agent_brief: s(r.agent_brief),
        client_name: `Protected Lead (${r.vault_ref})`, phone: MASKED_PHONE, secondary_phone: '', email: MASKED_EMAIL,
        exact_unit: MASKED_DETAIL, private_details: MASKED_DETAIL, share_mode: r.share_mode === 'unmasked' ? 'unmasked' : 'masked',
      }
    })
    const search = String(params.q || '').trim().toLowerCase()
    const filtered = search
      ? rows.filter(r => [r.vault_ref, r.community_area, r.property_interest, r.budget_band, r.assigned_user_name].join(' ').toLowerCase().includes(search))
      : rows
    const staff = q.all<any>(
      `SELECT u.id, u.name, u.email, COALESCE(u.designation, r.name, '') AS designation
       FROM users u LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL ORDER BY u.name ASC`,
    )
    const summary = {
      total: q.val<number>(`SELECT COUNT(*) FROM inside_vault_leads WHERE deleted_at IS NULL`) ?? 0,
      shared: q.val<number>(`SELECT COUNT(*) FROM inside_vault_leads WHERE deleted_at IS NULL AND assigned_user_id IS NOT NULL`) ?? 0,
      unassigned: q.val<number>(`SELECT COUNT(*) FROM inside_vault_leads WHERE deleted_at IS NULL AND assigned_user_id IS NULL`) ?? 0,
    }
    return { rows: filtered, staff, summary, sees_contacts: false }
  })

  app.post('/api/inside/assign/leads', async (req) => {
    staffId(req)
    if (!isLeadVaultCustodian(req.user)) throw forbidden('Only the Owner or Admin can add leads to the Vault')
    const b = z.object({
      client_name: z.string().trim().min(1).max(160),
      phone: z.string().trim().min(6).max(40),
      secondary_phone: z.string().trim().max(40).optional(),
      email: z.string().trim().max(160).optional(),
      exact_unit: z.string().trim().max(200).optional(),
      private_details: z.string().max(2000).optional(),
      lead_category: z.string().trim().max(40).optional(),
      community_area: z.string().trim().max(160).optional(),
      property_interest: z.string().trim().max(200).optional(),
      budget_band: z.string().trim().max(120).optional(),
      source: z.string().trim().max(80).optional(),
      agent_brief: z.string().max(2000).optional(),
      assign_to: z.number().int().positive().nullable().optional(),
      share_mode: z.enum(['masked', 'unmasked']).optional(),
    }).parse(req.body ?? {})
    const { assign_to, share_mode, ...input } = b
    const row: any = createVaultLead(req.user!, { ...input, assigned_user_id: null, send_chat_dm: false } as any, req.ctx)
    let shared: any = null
    if (assign_to && row?.id) {
      shared = shareVaultLeadWithAgent(req.user!, row.id, assign_to, { shareMode: share_mode ?? 'masked' }, req.ctx)
      emitInside(assign_to, { type: 'lead_assigned', lead_id: row.id, vault_ref: row.vault_ref })
    }
    return { ok: true, row, shared }
  })

  app.post('/api/inside/assign/leads/:id', async (req) => {
    staffId(req)
    requireVaultAssigner(req.user)
    const id = idOf((req.params as any).id)
    const b = z.object({
      user_id: z.number().int().positive(),
      share_mode: z.enum(['masked', 'unmasked']).default('masked'),
      note: z.string().max(600).optional(),
      send_chat_dm: z.boolean().optional(),
    }).parse(req.body ?? {})
    const prev = q.val<number>(`SELECT assigned_user_id FROM inside_vault_leads WHERE id = ? AND deleted_at IS NULL`, id)
    const out = shareVaultLeadWithAgent(req.user!, id, b.user_id, { shareMode: b.share_mode, note: b.note, sendChatDm: b.send_chat_dm }, req.ctx)
    if (prev && prev !== b.user_id) emitInside(prev, { type: 'lead_recalled', lead_id: id })
    emitInside(b.user_id, { type: 'lead_assigned', lead_id: id, vault_ref: out.vault_ref })
    return out
  })

  app.post('/api/inside/assign/leads/:id/recall', async (req) => {
    staffId(req)
    requireVaultAssigner(req.user)
    const id = idOf((req.params as any).id)
    const b = z.object({ reason: z.string().max(300).optional() }).parse(req.body ?? {})
    const prev = q.val<number>(`SELECT assigned_user_id FROM inside_vault_leads WHERE id = ? AND deleted_at IS NULL`, id)
    const out = recallVaultLead(req.user!, id, b.reason, req.ctx)
    if (prev) emitInside(prev, { type: 'lead_recalled', lead_id: id })
    return out
  })

  // ------------------------------------------------------------------ WhatsApp (scoped)
  app.get('/api/inside/whatsapp/threads', async (req) => {
    const uid = staffId(req)
    const seeAll = can(req.user, 'crm', 'view')
    const rows = q.all<any>(
      `SELECT m.wa_id, m.contact_name, p.name AS party_name, m.direction, m.body, m.at
       FROM whatsapp_messages m LEFT JOIN parties p ON p.id = m.party_id
       WHERE m.deleted_at IS NULL AND m.id IN (SELECT MAX(id) FROM whatsapp_messages WHERE deleted_at IS NULL GROUP BY wa_id)
       ORDER BY m.id DESC LIMIT 150`,
    )
    const threads: any[] = []
    for (const r of rows) {
      const match = lookupVaultMatchByPhone(r.wa_id)
      if (!match) {
        if (!seeAll) continue
        threads.push({ wa_id: r.wa_id, name: r.contact_name || r.party_name || `+${r.wa_id}`, direction: r.direction, last: r.body, at: r.at, is_vault_masked: false })
        continue
      }
      const unmasked = canSeeUnmaskedVaultMatch(req.user, match)
      if (!unmasked && match.assigned_user_id !== uid) continue
      const secrets = match.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(match.id) : null
      threads.push({
        wa_id: `${VAULT_REF_PREFIX}${match.vault_ref}`,
        name: unmasked && secrets?.client_name ? secrets.client_name : `Lead ${match.vault_ref}`,
        direction: r.direction,
        last: unmasked ? r.body : scrubLeadSecretsFromText(r.body, secrets),
        at: r.at,
        is_vault_masked: !unmasked,
        vault_lead_id: match.kind === 'inside_vault_lead' ? match.id : null,
        vault_ref: match.vault_ref,
      })
    }
    return { configured: waConfigured(), can_message_any_number: can(req.user, 'crm', 'edit'), threads }
  })

  app.get('/api/inside/whatsapp/thread/:waId', async (req) => {
    const uid = staffId(req)
    const raw = String((req.params as any).waId ?? '').trim()
    if (isOpaqueVaultToken(raw)) {
      const match = lookupVaultMatchByRef(raw)
      if (!match) return { messages: [] }
      const unmasked = canSeeUnmaskedVaultMatch(req.user, match)
      if (!unmasked && match.assigned_user_id !== uid) throw forbidden('This conversation is not assigned to you')
      const secrets = match.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(match.id) : null
      const tokenRows = q.all<any>(
        `SELECT id, direction, body, status, error, at FROM whatsapp_messages WHERE wa_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 200`,
        `${VAULT_REF_PREFIX}${match.vault_ref}`,
      )
      return {
        messages: tokenRows.reverse().map(m => ({
          ...m,
          body: unmasked ? m.body : scrubLeadSecretsFromText(m.body, secrets),
          error: m.error ? scrubUpstreamError(m.error) : null,
        })),
      }
    }
    if (!can(req.user, 'crm', 'view')) throw forbidden('You can open WhatsApp conversations of your assigned leads only')
    const waId = normalizePhone(raw)
    const match = lookupVaultMatchByPhone(waId)
    if (match && !canSeeUnmaskedVaultMatch(req.user, match)) throw forbidden('This number is protected in the Leads Vault')
    const rows = q.all<any>(
      `SELECT id, direction, body, status, error, at FROM whatsapp_messages WHERE wa_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 200`,
      waId,
    )
    return { messages: rows.reverse() }
  })

  app.post('/api/inside/whatsapp/send', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    staffId(req)
    const b = z.object({ to: z.string().trim().min(5).max(80), text: z.string().trim().min(1).max(4096) }).parse(req.body ?? {})
    if (isOpaqueVaultToken(b.to)) {
      const { lead, phoneDigits } = resolveVaultTargetForUser(req.user!, b.to)
      assertMayContact(phoneDigits)
      const res = await sendWhatsApp(phoneDigits, b.text, {
        origin: `${VAULT_REF_PREFIX}${lead.vault_ref}`,
        vaultMask: { vaultRef: lead.vault_ref, vaultLeadId: lead.id },
      })
      logVaultLeadActivity(lead.id, req.user!, 'whatsapp', res.ok ? 'Sent' : 'Failed', `WhatsApp from SWK Inside (${b.text.length} chars)`)
      if (!res.ok) throw new HttpError(409, scrubUpstreamError(res.error || 'WhatsApp is not connected'))
      q.run(`UPDATE inside_vault_leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), lead.id)
      return { ok: true }
    }
    if (!can(req.user, 'crm', 'edit')) throw forbidden('You can message your assigned leads only')
    const match = lookupVaultMatchByPhone(b.to)
    if (match && !canSeeUnmaskedVaultMatch(req.user, match)) throw forbidden('This number is protected in the Leads Vault')
    const res = await sendWhatsApp(b.to, b.text, {
      origin: req.user!.name,
      vaultMask: match?.kind === 'inside_vault_lead' ? { vaultRef: match.vault_ref, vaultLeadId: match.id } : null,
    })
    if (!res.ok) throw new HttpError(409, scrubUpstreamError(res.error || 'WhatsApp is not connected'))
    return { ok: true }
  })
}
