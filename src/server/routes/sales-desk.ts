/**
 * Sales Desk API — the five named sales agents (Fareed, Shahid, Talha, Saifullah, Sanket) keep
 * their own deal board, inventory, viewings, NOC applications and new contacts here. Each agent
 * reads and writes only their own entries; the Owner, Admin and Operations Manager see everyone's
 * and can filter by agent. Used by SWK OS (/sales-desk), the SWK OS app and SWK Inside.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q } from '../db'
import { liveBus, liveScope, notify } from '../notify'
import { bad, forbidden, notFound, nowIso } from '../util'
import { escapeLike, idOf } from './helpers'
import { canSuperviseSalesDesk, canUseSalesDesk, isSalesDeskAgent } from '../../shared/swk-staff-access'
import {
  DEFAULT_DEAL_STAGE,
  SALES_DESK_KINDS,
  SALES_DESK_KIND_KEYS,
  SALES_DESK_NOC_TYPES,
  SALES_DESK_PROPERTY_TYPES,
  SALES_DESK_PURPOSES,
  SALES_DESK_STAGES,
  salesDeskKind,
  type SalesDeskKind,
} from '../../shared/sales-desk'

const COLS = `e.id, e.kind, e.user_id, u.name AS agent_name, e.title, e.purpose, e.stage, e.status, e.contact_name, e.contact_phone,
  e.contact_email, e.community, e.project, e.unit_ref, e.property_type, e.bedrooms, e.size_sqft, e.price_aed, e.developer,
  e.noc_type, e.noc_ref, e.scheduled_at, e.context, e.outcome, e.next_step, e.next_step_at, e.created_at, e.updated_at`

const stageCodes = SALES_DESK_STAGES.map(s => s.code)

const entryBody = z.object({
  title: z.string().trim().max(200).optional(),
  purpose: z.string().trim().max(40).optional(),
  stage: z.string().trim().max(40).optional(),
  status: z.string().trim().max(40).optional(),
  contact_name: z.string().trim().max(160).optional(),
  contact_phone: z.string().trim().max(40).optional(),
  contact_email: z.string().trim().max(160).optional(),
  community: z.string().trim().max(160).optional(),
  project: z.string().trim().max(160).optional(),
  unit_ref: z.string().trim().max(80).optional(),
  property_type: z.string().trim().max(40).optional(),
  bedrooms: z.string().trim().max(20).optional(),
  size_sqft: z.number().finite().nonnegative().max(1_000_000).nullable().optional(),
  price_aed: z.number().finite().nonnegative().max(10_000_000_000).nullable().optional(),
  developer: z.string().trim().max(160).optional(),
  noc_type: z.string().trim().max(80).optional(),
  noc_ref: z.string().trim().max(80).optional(),
  scheduled_at: z.string().trim().max(40).nullable().optional(),
  context: z.string().trim().max(4000).optional(),
  outcome: z.string().trim().max(2000).optional(),
  next_step: z.string().trim().max(400).optional(),
  next_step_at: z.string().trim().max(40).nullable().optional(),
})

type EntryInput = z.infer<typeof entryBody>

function deskUser(req: FastifyRequest) {
  const u = req.user
  if (!u || u.party_id) throw forbidden('Company staff only')
  if (!canUseSalesDesk(u)) throw forbidden('The Sales Desk is for the sales team and management')
  return { uid: u.id, supervisor: canSuperviseSalesDesk(u) }
}

/** YYYY-MM-DD in Dubai time (UTC+4, no DST). */
function dubaiDate(d = new Date()): string {
  return new Date(d.getTime() + 4 * 3600_000).toISOString().slice(0, 10)
}

/** UTC ISO range covering one Dubai calendar day. */
function dubaiDayRange(day: string): [string, string] {
  const start = new Date(`${day}T00:00:00+04:00`)
  const end = new Date(start.getTime() + 24 * 3600_000)
  return [start.toISOString(), end.toISOString()]
}

function validDate(v: string | null | undefined, label: string) {
  if (v && Number.isNaN(Date.parse(v))) throw bad(`${label} is not a valid date`)
}

/**
 * Dates are compared as text against UTC ISO ranges (today's viewings, what is due), so every stored
 * date must be a UTC ISO string. "2026-12-12T15:00+04:00" or a bare "2026-12-12 15:00" would otherwise
 * sort wrongly and drop out of "today".
 */
function isoOrNull(v: string | null | undefined): string | null {
  if (!v) return null
  const t = Date.parse(v)
  return Number.isNaN(t) ? null : new Date(t).toISOString()
}

function validate(kind: SalesDeskKind, b: EntryInput, creating: boolean) {
  const def = salesDeskKind(kind)!
  if (b.status !== undefined && !def.statuses.includes(b.status)) throw bad(`Status must be one of: ${def.statuses.join(', ')}`)
  if (b.stage !== undefined && b.stage !== '' && !stageCodes.includes(b.stage)) throw bad('Unknown pipeline stage')
  if (b.purpose && !(SALES_DESK_PURPOSES as readonly string[]).includes(b.purpose)) throw bad(`Purpose must be one of: ${SALES_DESK_PURPOSES.join(', ')}`)
  if (b.contact_phone && !/^[+0-9 ()-]{6,40}$/.test(b.contact_phone)) throw bad('Phone number is not valid')
  if (b.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.contact_email)) throw bad('Email is not valid')
  validDate(b.scheduled_at, 'Date and time')
  validDate(b.next_step_at, 'Next step date')
  if (!creating) return
  if (kind === 'contact' && !b.contact_name && !b.contact_phone) throw bad('Add at least a name or a number')
  if (kind === 'viewing' && !b.scheduled_at) throw bad('Add the viewing date and time')
  if (kind === 'noc' && !b.noc_type) throw bad('Choose the NOC type')
  if ((kind === 'inventory' || kind === 'deal') && !b.title && !b.project && !b.community) throw bad('Add a title, project or community')
}

function autoTitle(kind: SalesDeskKind, b: EntryInput): string {
  if (b.title) return b.title
  const place = [b.unit_ref, b.project, b.community].filter(Boolean).join(' · ')
  switch (kind) {
    case 'contact': return b.contact_name || b.contact_phone || 'New contact'
    case 'viewing': return `Viewing${place ? ` · ${place}` : ''}${b.contact_name ? ` with ${b.contact_name}` : ''}`
    case 'noc': return `${b.noc_type || 'NOC'}${place ? ` · ${place}` : ''}`
    case 'inventory': return [b.bedrooms ? `${b.bedrooms} BR` : '', b.property_type, place].filter(Boolean).join(' ') || 'New listing'
    default: return [b.contact_name, place].filter(Boolean).join(' · ') || 'New deal'
  }
}

function getEntry(id: number) {
  return q.get<any>(`SELECT ${COLS} FROM sales_desk_entries e JOIN users u ON u.id = e.user_id WHERE e.id = ? AND e.deleted_at IS NULL`, id)
}

function emitDesk(userId: number, payload: Record<string, unknown>) {
  const scope = liveScope()
  liveBus.emit(`inside:${scope}:${userId}`, { type: 'sales_desk', ...payload, at: nowIso() })
  // Supervisors' boards refresh too (same rule as who may supervise, so the two never drift apart).
  for (const m of q.all<{ id: number; email: string; party_id: number | null }>(`SELECT id, email, party_id FROM users WHERE active = 1 AND deleted_at IS NULL AND party_id IS NULL`)) {
    if (m.id !== userId && canSuperviseSalesDesk(m)) {
      liveBus.emit(`inside:${scope}:${m.id}`, { type: 'sales_desk', ...payload, at: nowIso() })
    }
  }
}

export default async function (app: FastifyInstance) {
  app.get('/api/sales-desk/meta', async (req) => {
    const { supervisor } = deskUser(req)
    const agents = supervisor
      ? q.all<{ id: number; name: string; email: string }>(
          `SELECT id, name, email FROM users WHERE active = 1 AND deleted_at IS NULL AND party_id IS NULL ORDER BY name`,
        ).filter(u => isSalesDeskAgent(u) || canSuperviseSalesDesk(u))
      : []
    return {
      kinds: SALES_DESK_KINDS,
      stages: SALES_DESK_STAGES,
      purposes: SALES_DESK_PURPOSES,
      property_types: SALES_DESK_PROPERTY_TYPES,
      noc_types: SALES_DESK_NOC_TYPES,
      supervisor,
      agents,
      today: dubaiDate(),
    }
  })

  app.get('/api/sales-desk/entries', async (req) => {
    const { uid, supervisor } = deskUser(req)
    const qs = req.query as Record<string, string | undefined>
    const where = ['e.deleted_at IS NULL']
    const args: any[] = []
    if (!supervisor) { where.push('e.user_id = ?'); args.push(uid) }
    else if (qs.user_id && /^\d+$/.test(qs.user_id)) { where.push('e.user_id = ?'); args.push(Number(qs.user_id)) }
    if (qs.kind) {
      if (!SALES_DESK_KIND_KEYS.includes(qs.kind as SalesDeskKind)) throw bad('Unknown list')
      where.push('e.kind = ?'); args.push(qs.kind)
    }
    if (qs.status) { where.push('e.status = ?'); args.push(qs.status) }
    if (qs.day && /^\d{4}-\d{2}-\d{2}$/.test(qs.day)) {
      const [a, b] = dubaiDayRange(qs.day)
      where.push('((e.created_at >= ? AND e.created_at < ?) OR (e.scheduled_at >= ? AND e.scheduled_at < ?))'); args.push(a, b, a, b)
    }
    if (qs.q && qs.q.trim()) {
      const like = `%${escapeLike(qs.q.trim().toLowerCase())}%`
      where.push(`(lower(e.title) LIKE ? ESCAPE '\\' OR lower(e.contact_name) LIKE ? ESCAPE '\\' OR lower(e.contact_phone) LIKE ? ESCAPE '\\' OR lower(e.community) LIKE ? ESCAPE '\\' OR lower(e.project) LIKE ? ESCAPE '\\' OR lower(e.context) LIKE ? ESCAPE '\\')`)
      args.push(like, like, like, like, like, like)
    }
    const limit = Math.max(1, Math.min(500, Number(qs.limit) || 200))
    const rows = q.all<any>(
      `SELECT ${COLS} FROM sales_desk_entries e JOIN users u ON u.id = e.user_id WHERE ${where.join(' AND ')} ORDER BY e.updated_at DESC, e.id DESC LIMIT ?`,
      ...args,
      limit,
    )
    return { rows }
  })

  app.get('/api/sales-desk/entries/:id', async (req) => {
    const { uid, supervisor } = deskUser(req)
    const row = getEntry(idOf((req.params as any).id))
    if (!row || (!supervisor && row.user_id !== uid)) throw notFound('Entry not found')
    return { row }
  })

  app.post('/api/sales-desk/entries', { config: { rateLimit: { max: 90, timeWindow: '1 minute' } } }, async (req) => {
    const { uid, supervisor } = deskUser(req)
    const b = entryBody.extend({
      kind: z.enum(SALES_DESK_KIND_KEYS as [SalesDeskKind, ...SalesDeskKind[]]),
      for_user_id: z.number().int().positive().optional(),
    }).parse(req.body ?? {})
    validate(b.kind, b, true)
    const owner = supervisor && b.for_user_id ? b.for_user_id : uid
    if (owner !== uid) {
      const target = q.get<{ id: number; email: string; party_id: number | null }>(
        `SELECT id, email, party_id FROM users WHERE id = ? AND active = 1 AND deleted_at IS NULL AND party_id IS NULL`,
        owner,
      )
      // Entries can only be filed for someone who can open the Sales Desk, or they would vanish from view.
      if (!target || !canUseSalesDesk(target)) throw bad('That agent was not found on the Sales Desk')
    }
    const def = salesDeskKind(b.kind)!
    const now = nowIso()
    const stage = b.kind === 'deal' ? b.stage || DEFAULT_DEAL_STAGE : b.stage || ''
    const id = q.insert(
      `INSERT INTO sales_desk_entries (kind, user_id, title, purpose, stage, status, contact_name, contact_phone, contact_email, community, project,
         unit_ref, property_type, bedrooms, size_sqft, price_aed, developer, noc_type, noc_ref, scheduled_at, context, outcome, next_step, next_step_at,
         created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      b.kind, owner, autoTitle(b.kind, b), b.purpose || '', stage, b.status || def.defaultStatus,
      b.contact_name || '', b.contact_phone || '', b.contact_email || '', b.community || '', b.project || '',
      b.unit_ref || '', b.property_type || '', b.bedrooms || '', b.size_sqft ?? null, b.price_aed ?? null, b.developer || '',
      b.noc_type || '', b.noc_ref || '', isoOrNull(b.scheduled_at), b.context || '', b.outcome || '', b.next_step || '', isoOrNull(b.next_step_at),
      now, now,
    )
    if (owner !== uid) notify(owner, `${def.label} added for you`, autoTitle(b.kind, b), '/sales-desk', 'info')
    emitDesk(owner, { action: 'created', kind: b.kind, id })
    return { ok: true, row: getEntry(id) }
  })

  app.patch('/api/sales-desk/entries/:id', async (req) => {
    const { uid, supervisor } = deskUser(req)
    const id = idOf((req.params as any).id)
    const row = getEntry(id)
    if (!row || (!supervisor && row.user_id !== uid)) throw notFound('Entry not found')
    const b = entryBody.parse(req.body ?? {})
    validate(row.kind, b, false)
    const sets: string[] = []
    const args: any[] = []
    for (const [k, v] of Object.entries(b)) {
      if (v === undefined) continue
      sets.push(`${k} = ?`)
      args.push(k === 'scheduled_at' || k === 'next_step_at' ? isoOrNull(v as string | null) : v)
    }
    if (!sets.length) return { ok: true, row }
    sets.push('updated_at = ?')
    args.push(nowIso())
    q.run(`UPDATE sales_desk_entries SET ${sets.join(', ')} WHERE id = ?`, ...args, id)
    emitDesk(row.user_id, { action: 'updated', kind: row.kind, id })
    return { ok: true, row: getEntry(id) }
  })

  app.delete('/api/sales-desk/entries/:id', async (req) => {
    const { uid, supervisor } = deskUser(req)
    const id = idOf((req.params as any).id)
    const row = getEntry(id)
    if (!row || (!supervisor && row.user_id !== uid)) throw notFound('Entry not found')
    q.run(`UPDATE sales_desk_entries SET deleted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), id)
    emitDesk(row.user_id, { action: 'deleted', kind: row.kind, id })
    return { ok: true }
  })

  /** Today at a glance: what each agent added today, the deal board, and what is due. */
  app.get('/api/sales-desk/today', async (req) => {
    const { uid, supervisor } = deskUser(req)
    const qs = req.query as Record<string, string | undefined>
    const day = qs.day && /^\d{4}-\d{2}-\d{2}$/.test(qs.day) ? qs.day : dubaiDate()
    const [a, b] = dubaiDayRange(day)
    const scopeUser = supervisor ? (qs.user_id && /^\d+$/.test(qs.user_id) ? Number(qs.user_id) : null) : uid
    const scopeSql = scopeUser ? ' AND e.user_id = ?' : ''
    const scopeArgs = scopeUser ? [scopeUser] : []

    const added = q.all<{ kind: string; n: number }>(
      `SELECT e.kind, COUNT(*) AS n FROM sales_desk_entries e WHERE e.deleted_at IS NULL AND e.created_at >= ? AND e.created_at < ?${scopeSql} GROUP BY e.kind`,
      a, b, ...scopeArgs,
    )
    const counts: Record<string, number> = Object.fromEntries(SALES_DESK_KIND_KEYS.map(k => [k, 0]))
    for (const r of added) counts[r.kind] = Number(r.n)

    const viewingsToday = q.all<any>(
      `SELECT ${COLS} FROM sales_desk_entries e JOIN users u ON u.id = e.user_id
       WHERE e.deleted_at IS NULL AND e.kind = 'viewing' AND e.scheduled_at >= ? AND e.scheduled_at < ?${scopeSql} ORDER BY e.scheduled_at ASC LIMIT 100`,
      a, b, ...scopeArgs,
    )
    const due = q.all<any>(
      `SELECT ${COLS} FROM sales_desk_entries e JOIN users u ON u.id = e.user_id
       WHERE e.deleted_at IS NULL AND e.next_step_at IS NOT NULL AND e.next_step_at < ? AND e.status NOT IN ('Won','Lost','Sold','Rented','Approved','Rejected','Done','Cancelled','Not interested')${scopeSql}
       ORDER BY e.next_step_at ASC LIMIT 100`,
      b, ...scopeArgs,
    )
    const todayItems = q.all<any>(
      `SELECT ${COLS} FROM sales_desk_entries e JOIN users u ON u.id = e.user_id
       WHERE e.deleted_at IS NULL AND e.created_at >= ? AND e.created_at < ?${scopeSql} ORDER BY e.created_at DESC LIMIT 200`,
      a, b, ...scopeArgs,
    )
    const openDeals = q.all<any>(
      `SELECT ${COLS} FROM sales_desk_entries e JOIN users u ON u.id = e.user_id
       WHERE e.deleted_at IS NULL AND e.kind = 'deal' AND e.status IN ('Open','On hold')${scopeSql} ORDER BY e.updated_at DESC LIMIT 400`,
      ...scopeArgs,
    )
    const board = SALES_DESK_STAGES.map(s => ({ ...s, deals: openDeals.filter(d => d.stage === s.code) }))
    const pipelineValue = openDeals.reduce((sum, d) => sum + (Number(d.price_aed) || 0), 0)

    let byAgent: any[] = []
    if (supervisor && !scopeUser) {
      byAgent = q.all<any>(
        `SELECT u.id AS user_id, u.name AS agent_name, e.kind, COUNT(*) AS n
         FROM sales_desk_entries e JOIN users u ON u.id = e.user_id
         WHERE e.deleted_at IS NULL AND e.created_at >= ? AND e.created_at < ?
         GROUP BY u.id, u.name, e.kind ORDER BY u.name`,
        a, b,
      ).reduce((acc: any[], r) => {
        let row = acc.find(x => x.user_id === r.user_id)
        if (!row) { row = { user_id: r.user_id, agent_name: r.agent_name, ...Object.fromEntries(SALES_DESK_KIND_KEYS.map(k => [k, 0])) }; acc.push(row) }
        row[r.kind] = Number(r.n)
        return acc
      }, [])
    }
    return {
      day,
      supervisor,
      counts,
      viewings_today: viewingsToday,
      due,
      today_items: todayItems,
      board,
      open_deals: openDeals.length,
      pipeline_value_aed: pipelineValue,
      by_agent: byAgent,
    }
  })
}
