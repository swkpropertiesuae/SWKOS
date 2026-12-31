/**
 * Sales Desk API — the five named sales agents (Fareed, Shahid, Talha, Saifullah, Asif) keep
 * their own deal board, inventory, viewings, NOC applications and new contacts here. Each agent
 * reads and writes only their own entries; the Owner, Admin and Operations Manager see everyone's
 * and can filter by agent. Used by SWK OS (/sales-desk), the SWK OS app and SWK Inside.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q } from '../db'
import { liveBus, liveScope, notify } from '../notify'
import { bad, forbidden, fromCents, notFound, nowIso } from '../util'
import { escapeLike, idOf } from './helpers'
import { canSuperviseSalesDesk, canUseSalesDesk, isSalesDeskAgent } from '../staff-access'
import {
  BUSINESS_LINES,
  COMMISSION_FROM,
  COMMISSION_STATUSES,
  isPurposeAccepted,
  LINE_PERMITS,
  LINE_STAGES,
  lineOf,
  LOST_REASONS,
  type BusinessLine,
} from '../../shared/business-lines'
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
import { dubaiTime } from '../../shared/dates'
import { offPlanNames } from '../domain/launch-pages'

const COLS = `e.id, e.kind, e.user_id, u.name AS agent_name, e.title, e.purpose, e.stage, e.status, e.contact_name, e.contact_phone,
  e.contact_email, e.community, e.project, e.unit_ref, e.property_type, e.bedrooms, e.size_sqft, e.price_aed, e.developer,
  e.noc_type, e.noc_ref, e.scheduled_at, e.context, e.outcome, e.next_step, e.next_step_at, e.created_at, e.updated_at,
  e.parent_id, e.inventory_ref, e.options_shown, e.lost_reason, e.commission_aed, e.commission_from, e.commission_status,
  e.authority, e.assigned_to, a.name AS assigned_name, e.expires_at, e.extra`
const FROM = `sales_desk_entries e JOIN users u ON u.id = e.user_id LEFT JOIN users a ON a.id = e.assigned_to`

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
  parent_id: z.number().int().positive().nullable().optional(),
  inventory_ref: z.string().trim().regex(/^((desk|os|unit):\d+)?$/, 'Unknown inventory reference').optional(),
  options_shown: z.string().trim().max(2000).optional(),
  lost_reason: z.string().trim().max(200).optional(),
  commission_aed: z.number().finite().nonnegative().max(1_000_000_000).nullable().optional(),
  commission_from: z.string().trim().max(40).optional(),
  commission_status: z.string().trim().max(40).optional(),
  authority: z.string().trim().max(120).optional(),
  assigned_to: z.number().int().positive().nullable().optional(),
  expires_at: z.string().trim().max(40).nullable().optional(),
  extra: z.object({
    // Deal Closed sheet
    client_nationality: z.string().trim().max(60),
    client_id_type: z.enum(['Emirates ID', 'Passport', '']),
    client_id_no: z.string().trim().max(40),
    payment_plan: z.string().trim().max(120),
    client_paid_pct: z.number().min(0).max(100).nullable(),
    spa_signed: z.boolean(),
    commission_pct: z.number().min(0).max(100).nullable(),
    cashback_pct: z.number().min(0).max(100).nullable(),
    advisor_pct: z.number().min(0).max(100).nullable(),
    closed_amount: z.number().finite().nonnegative().max(10_000_000_000).nullable(),
    closed_at: z.string().trim().max(10).regex(/^(\d{4}-\d{2}-\d{2})?$/),
    // Inventory sheet
    source_from: z.enum(['Direct owner', 'Developer', 'Management', '3rd-party agent', '']),
    third_party_name: z.string().trim().max(120),
    building_age: z.string().trim().max(40),
    view: z.string().trim().max(80),
    washrooms: z.string().trim().max(10),
    balcony: z.boolean(),
    original_price: z.number().finite().nonnegative().max(10_000_000_000).nullable(),
    cheques: z.string().trim().max(10),
  }).partial().strict().optional(),
})

type EntryInput = z.infer<typeof entryBody>
const parseExtra = (raw: unknown): Record<string, unknown> => { try { const v = JSON.parse(String(raw || '{}')); return v && typeof v === 'object' ? v : {} } catch { return {} } }
const withExtra = <T extends { extra?: unknown } | undefined>(r: T) => (r ? { ...r, extra: parseExtra(r.extra) } : r)

/**
 * `handlerOk`: staff outside the sales team (e.g. operations) may still open and update the NOCs / permits
 * handed to them; every query on such routes is then limited to `assigned_to = uid`.
 */
function deskUser(req: FastifyRequest, handlerOk = false) {
  const u = req.user
  if (!u || u.party_id) throw forbidden('Company staff only')
  if (!canUseSalesDesk(u)) {
    if (handlerOk) return { uid: u.id, supervisor: false, handlerOnly: true }
    throw forbidden('The Sales Desk is for the sales team and management')
  }
  return { uid: u.id, supervisor: canSuperviseSalesDesk(u), handlerOnly: false }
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
  if (b.purpose && !isPurposeAccepted(b.purpose)) throw bad(`Business line must be one of: ${SALES_DESK_PURPOSES.join(', ')}`)
  if (b.commission_status && !(COMMISSION_STATUSES as readonly string[]).includes(b.commission_status)) throw bad(`Commission status must be one of: ${COMMISSION_STATUSES.join(', ')}`)
  validDate(b.expires_at, 'Expiry date')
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
  return withExtra(q.get<any>(`SELECT ${COLS} FROM ${FROM} WHERE e.id = ? AND e.deleted_at IS NULL`, id))
}

const activeStaff = (id: number) =>
  q.get<{ id: number; name: string }>(`SELECT id, name FROM users WHERE id = ? AND active = 1 AND deleted_at IS NULL AND party_id IS NULL`, id)

/** A NOC/permit may only hang off a deal the caller can see. */
function assertParentDeal(parentId: number | null | undefined, uid: number, supervisor: boolean) {
  if (!parentId) return
  const p = getEntry(parentId)
  if (!p || p.kind !== 'deal' || (!supervisor && p.user_id !== uid)) throw bad('That deal was not found')
}

/** A dropped deal must say why, so the lost-reason report stays honest. */
function assertLostReason(status: string | undefined, lostReason: string | undefined, current?: string) {
  if (status === 'Lost' && !(lostReason || current)) throw bad(`Choose why the deal was lost: ${LOST_REASONS.join(', ')}`)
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
    // Staff outside the desk get meta too, so they can work the NOCs and permits handed to them.
    const { supervisor, handlerOnly } = deskUser(req, true)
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
      lines: BUSINESS_LINES,
      line_stages: LINE_STAGES,
      line_permits: LINE_PERMITS,
      commission_from: COMMISSION_FROM,
      commission_statuses: COMMISSION_STATUSES,
      lost_reasons: LOST_REASONS,
      // Anyone a NOC or permit can be handed to (the "concerned person").
      staff: q.all<{ id: number; name: string }>(`SELECT id, name FROM users WHERE active = 1 AND deleted_at IS NULL AND party_id IS NULL ORDER BY name`),
      supervisor,
      handler_only: handlerOnly,
      agents,
      today: dubaiDate(),
    }
  })

  app.get('/api/sales-desk/entries', async (req) => {
    const { uid, supervisor, handlerOnly } = deskUser(req, true)
    const qs = req.query as Record<string, string | undefined>
    if (handlerOnly) qs.assigned = 'me'
    const where = ['e.deleted_at IS NULL']
    const args: any[] = []
    if (!supervisor) { where.push('e.user_id = ?'); args.push(uid) }
    else if (qs.user_id && /^\d+$/.test(qs.user_id)) { where.push('e.user_id = ?'); args.push(Number(qs.user_id)) }
    if (qs.kind) {
      if (!SALES_DESK_KIND_KEYS.includes(qs.kind as SalesDeskKind)) throw bad('Unknown list')
      where.push('e.kind = ?'); args.push(qs.kind)
    }
    if (qs.status) { where.push('e.status = ?'); args.push(qs.status) }
    if (qs.parent_id && /^\d+$/.test(qs.parent_id) && !handlerOnly) {
      // Permits on a deal are visible to whoever may open the deal (the owner, a supervisor, or the person handling them).
      assertParentDeal(Number(qs.parent_id), uid, supervisor)
      where.splice(0, where.length, 'e.deleted_at IS NULL', 'e.parent_id = ?')
      args.splice(0, args.length, Number(qs.parent_id))
    } else if (qs.assigned === 'me') {
      where.splice(0, where.length, 'e.deleted_at IS NULL', 'e.assigned_to = ?')
      args.splice(0, args.length, uid)
    }
    const line = lineOf(qs.line)
    if (line) {
      const legacy = { Leasing: 'Rent', 'Off-Plan': 'Off-plan sale', Secondary: 'Secondary sale', Commercial: '' }[line]
      where.push('(e.purpose = ? OR e.purpose = ?)'); args.push(line, legacy || line)
    }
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
      `SELECT ${COLS} FROM ${FROM} WHERE ${where.join(' AND ')} ORDER BY e.updated_at DESC, e.id DESC LIMIT ?`,
      ...args,
      limit,
    ).map(withExtra)
    return { rows }
  })

  app.get('/api/sales-desk/entries/:id', async (req) => {
    const { uid, supervisor } = deskUser(req, true)
    const row = getEntry(idOf((req.params as any).id))
    if (!row || (!supervisor && row.user_id !== uid && row.assigned_to !== uid)) throw notFound('Entry not found')
    return { row }
  })

  app.post('/api/sales-desk/entries', { config: { rateLimit: { max: 90, timeWindow: '1 minute' } } }, async (req) => {
    const { uid, supervisor } = deskUser(req)
    const b = entryBody.extend({
      kind: z.enum(SALES_DESK_KIND_KEYS as [SalesDeskKind, ...SalesDeskKind[]]),
      for_user_id: z.number().int().positive().optional(),
    }).parse(req.body ?? {})
    validate(b.kind, b, true)
    assertParentDeal(b.parent_id, uid, supervisor)
    assertLostReason(b.status, b.lost_reason)
    if (b.assigned_to && !activeStaff(b.assigned_to)) throw bad('That person was not found')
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
         parent_id, inventory_ref, options_shown, lost_reason, commission_aed, commission_from, commission_status, authority, assigned_to, expires_at,
         extra, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      b.kind, owner, autoTitle(b.kind, b), b.purpose || '', stage, b.status || def.defaultStatus,
      b.contact_name || '', b.contact_phone || '', b.contact_email || '', b.community || '', b.project || '',
      b.unit_ref || '', b.property_type || '', b.bedrooms || '', b.size_sqft ?? null, b.price_aed ?? null, b.developer || '',
      b.noc_type || '', b.noc_ref || '', isoOrNull(b.scheduled_at), b.context || '', b.outcome || '', b.next_step || '', isoOrNull(b.next_step_at),
      b.parent_id ?? null, b.inventory_ref || '', b.options_shown || '', b.lost_reason || '', b.commission_aed ?? null, b.commission_from || '',
      b.commission_status || '', b.authority || '', b.assigned_to ?? null, isoOrNull(b.expires_at),
      JSON.stringify(b.extra ?? {}), now, now,
    )
    if (owner !== uid) notify(owner, `${def.label} added for you`, autoTitle(b.kind, b), '/sales-desk', 'info')
    if (b.assigned_to && b.assigned_to !== uid) {
      notify(b.assigned_to, `${def.label} handed to you`, autoTitle(b.kind, b), '/sales-desk', 'info')
      emitDesk(b.assigned_to, { action: 'assigned', kind: b.kind, id })
    }
    emitDesk(owner, { action: 'created', kind: b.kind, id })
    return { ok: true, row: getEntry(id) }
  })

  app.patch('/api/sales-desk/entries/:id', async (req) => {
    const { uid, supervisor } = deskUser(req, true)
    const id = idOf((req.params as any).id)
    const row = getEntry(id)
    // The person a NOC / permit is handed to may update it (status, reference, expiry) without owning it.
    const isHandler = row?.assigned_to === uid
    if (!row || (!supervisor && row.user_id !== uid && !isHandler)) throw notFound('Entry not found')
    const raw = entryBody.parse(req.body ?? {})
    const b: EntryInput = !supervisor && row.user_id !== uid
      ? { status: raw.status, noc_ref: raw.noc_ref, outcome: raw.outcome, expires_at: raw.expires_at, next_step: raw.next_step, next_step_at: raw.next_step_at }
      : raw
    validate(row.kind, b, false)
    assertParentDeal(b.parent_id, uid, supervisor)
    assertLostReason(b.status, b.lost_reason, row.lost_reason)
    if (b.assigned_to && !activeStaff(b.assigned_to)) throw bad('That person was not found')
    const sets: string[] = []
    const args: any[] = []
    for (const [k, v] of Object.entries(b)) {
      if (v === undefined) continue
      sets.push(`${k} = ?`)
      args.push(k === 'extra' ? JSON.stringify({ ...row.extra, ...(v as object) }) : k === 'scheduled_at' || k === 'next_step_at' || k === 'expires_at' ? isoOrNull(v as string | null) : v)
    }
    if (!sets.length) return { ok: true, row }
    sets.push('updated_at = ?')
    args.push(nowIso())
    q.run(`UPDATE sales_desk_entries SET ${sets.join(', ')} WHERE id = ?`, ...args, id)
    emitDesk(row.user_id, { action: 'updated', kind: row.kind, id })
    if (b.assigned_to && b.assigned_to !== row.assigned_to && b.assigned_to !== uid) {
      notify(b.assigned_to, `${salesDeskKind(row.kind)?.label ?? 'Item'} handed to you`, row.title, '/sales-desk', 'info')
      emitDesk(b.assigned_to, { action: 'assigned', kind: row.kind, id })
    }
    // A permit decided by the concerned person reaches the deal owner straight away.
    if (b.status && b.status !== row.status && row.user_id !== uid) {
      notify(row.user_id, `${row.title}: ${b.status}`, row.noc_ref || row.outcome || '', '/sales-desk', b.status === 'Rejected' ? 'warning' : 'info')
    }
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

  /**
   * Step 1 of every pipeline: all inventory in the OS for a line — units agents took on the Sales Desk plus the
   * company's projects / units in SWK OS. Owner contact details on another agent's listing are never sent.
   */
  /**
   * Advisor account statement (SWK "Staff Submission" sheet): each closed deal's advisor share is credited when the commission
   * is received, and debited when it is paid out to the advisor. Balance = commission still owed to the advisor.
   */
  app.get('/api/sales-desk/statement', async (req) => {
    const { uid, supervisor } = deskUser(req)
    const qs = req.query as Record<string, string | undefined>
    const who = supervisor && qs.user_id && /^\d+$/.test(qs.user_id) ? Number(qs.user_id) : uid
    const deals = q.all<any>(
      `SELECT ${COLS} FROM ${FROM} WHERE e.deleted_at IS NULL AND e.kind = 'deal' AND e.user_id = ? AND e.commission_aed > 0
        ORDER BY e.updated_at ASC, e.id ASC`, who,
    ).map(withExtra)
    const lines: { date: string; deal_id: number; description: string; debit: number; credit: number; balance: number }[] = []
    let balance = 0, expected = 0
    const round = (n: number) => Math.round(n * 100) / 100
    const closed = deals.map((d) => {
      const x = d.extra as Record<string, any>
      const net = Number(d.commission_aed) || 0
      const advisorPct = Number(x.advisor_pct) || 0
      const advisor = round(net * advisorPct / 100)
      const day = String(x.closed_at || (d.updated_at ? dubaiTime(String(d.updated_at)) : '')).slice(0, 10)
      const name = `${d.title}${d.unit_ref ? ` · ${d.unit_ref}` : ''}`
      if (d.commission_status === 'Received' || d.commission_status === 'Paid to agent') {
        balance = round(balance + advisor)
        lines.push({ date: day, deal_id: d.id, description: `Commission received — ${name}`, debit: 0, credit: advisor, balance })
      } else expected = round(expected + advisor)
      if (d.commission_status === 'Paid to agent') {
        balance = round(balance - advisor)
        lines.push({ date: day, deal_id: d.id, description: `Paid to advisor — ${name}`, debit: advisor, credit: 0, balance })
      }
      return {
        id: d.id, date: day, client: d.contact_name, client_nationality: x.client_nationality ?? '', developer: d.developer, project: d.project,
        unit_ref: d.unit_ref, property_type: d.property_type, price_aed: d.price_aed, payment_plan: x.payment_plan ?? '',
        client_paid_pct: x.client_paid_pct ?? null, spa_signed: !!x.spa_signed, commission_pct: x.commission_pct ?? null,
        cashback_pct: x.cashback_pct ?? null, cashback_aed: d.price_aed && x.cashback_pct ? round(d.price_aed * x.cashback_pct / 100) : 0,
        commission_aed: net, advisor_pct: advisorPct, advisor_aed: advisor, swk_aed: round(net - advisor), commission_status: d.commission_status,
      }
    })
    const agent = q.get<{ name: string }>(`SELECT name FROM users WHERE id = ?`, who)
    return { user_id: who, name: agent?.name ?? '', deals: closed, lines, balance, expected }
  })

  app.get('/api/sales-desk/inventory', async (req) => {
    const { uid, supervisor } = deskUser(req)
    const qs = req.query as Record<string, string | undefined>
    const line = lineOf(qs.line)
    const needle = (qs.q || '').trim().toLowerCase()
    const projects = offPlanNames(), share = (entity: 'properties' | 'units', id: number | undefined) => (id ? { entity, id } : undefined)
    const desk = q.all<any>(
      `SELECT ${COLS} FROM ${FROM} WHERE e.deleted_at IS NULL AND e.kind = 'inventory' AND e.status NOT IN ('Sold','Rented','Off market')
        ORDER BY e.updated_at DESC LIMIT 400`,
    ).map(r => ({
      ref: `desk:${r.id}`,
      source: 'Sales Desk' as const,
      id: r.id,
      line: lineOf(r.purpose),
      title: r.title,
      community: r.community,
      project: r.project,
      unit_ref: r.unit_ref,
      property_type: r.property_type,
      bedrooms: r.bedrooms,
      size_sqft: r.size_sqft,
      price_aed: r.price_aed,
      status: r.status,
      agent_name: r.agent_name,
      contact_name: supervisor || r.user_id === uid ? r.contact_name : '',
      contact_phone: supervisor || r.user_id === uid ? r.contact_phone : '',
      updated_at: r.updated_at,
      share: lineOf(r.purpose) === 'Off-Plan' ? share('properties', projects.get(String(r.project || '').trim().toLowerCase()) ?? projects.get(String(r.title || '').trim().toLowerCase())) : undefined,
    }))
    const deptLine: Record<string, BusinessLine> = { 'Sales of Off-Plan Projects': 'Off-Plan', 'Secondary Projects': 'Secondary', Leasing: 'Leasing' }
    const os = q.all<any>(
      `SELECT id, title, project_name, building_name, sub_community, property_type, bedrooms, area_sqft, price, rent_annual, status,
              department_division, is_off_plan, updated_at
         FROM properties WHERE deleted_at IS NULL AND COALESCE(status, 'Available') NOT IN ('Sold', 'Rented', 'Withdrawn')
        ORDER BY updated_at DESC LIMIT 400`,
    ).map(p => {
      const l: BusinessLine = Number(p.is_off_plan) === 1 ? 'Off-Plan' : deptLine[String(p.department_division || '')] ?? 'Secondary'
      const rent = l === 'Leasing' && Number(p.rent_annual) > 0
      return {
        ref: `os:${p.id}`,
        source: 'SWK OS' as const,
        id: Number(p.id),
        line: l,
        title: String(p.title || p.project_name || 'Project'),
        community: String(p.sub_community || ''),
        project: String(p.project_name || p.building_name || ''),
        unit_ref: '',
        property_type: String(p.property_type || ''),
        bedrooms: p.bedrooms == null ? '' : String(p.bedrooms),
        size_sqft: p.area_sqft == null ? null : Number(p.area_sqft),
        price_aed: fromCents(rent ? p.rent_annual : p.price) || null,
        status: String(p.status || 'Available'),
        agent_name: '',
        contact_name: '',
        contact_phone: '',
        updated_at: String(p.updated_at || ''),
        share: l === 'Off-Plan' ? share('properties', Number(p.id)) : undefined,
      }
    })
    // Units imported from developer / management lists: one row per open unit. A project with units is listed through them.
    const units = q.all<any>(
      `SELECT un.id, un.unit_no, un.status, un.bedrooms, un.area_sqft, un.sale_price, un.rent_annual, un.view, un.floor_no, un.updated_at,
              p.id AS property_id, p.title, p.project_name, p.building_name, p.sub_community, p.property_type, p.department_division, p.is_off_plan
         FROM units un JOIN properties p ON p.id = un.property_id AND p.deleted_at IS NULL
        WHERE un.deleted_at IS NULL AND COALESCE(un.status, 'Available') IN ('Available', 'Reserved', 'Under Offer')
        ORDER BY un.updated_at DESC LIMIT 1500`,
    ).map(u => {
      const l: BusinessLine = Number(u.is_off_plan) === 1 ? 'Off-Plan' : deptLine[String(u.department_division || '')] ?? 'Secondary'
      const rent = l === 'Leasing' && Number(u.rent_annual) > 0
      return {
        ref: `unit:${u.id}`,
        source: 'SWK OS' as const,
        id: Number(u.id),
        line: l,
        title: `${u.unit_no} · ${u.project_name || u.title}`,
        community: String(u.sub_community || ''),
        project: String(u.project_name || u.building_name || u.title || ''),
        unit_ref: String(u.unit_no || ''),
        property_type: String(u.property_type || ''),
        bedrooms: u.bedrooms == null ? '' : Number(u.bedrooms) === 0 ? 'Studio' : String(u.bedrooms),
        size_sqft: u.area_sqft == null ? null : Number(u.area_sqft),
        price_aed: fromCents(rent ? u.rent_annual : u.sale_price) || null,
        status: String(u.status || 'Available'),
        agent_name: '',
        contact_name: '',
        contact_phone: '',
        updated_at: String(u.updated_at || ''),
        share: l === 'Off-Plan' ? share('units', Number(u.id)) : undefined,
        property_id: Number(u.property_id),
      }
    })
    const withUnits = new Set(units.map(u => u.property_id))
    const all = [...desk, ...os.filter(p => !withUnits.has(p.id)), ...units.map(({ property_id: _p, ...u }) => u)]
    const rows = all.filter(
      r => (!line || r.line === line) && (!needle || `${r.title} ${r.community} ${r.project} ${r.unit_ref}`.toLowerCase().includes(needle)),
    )
    return { rows, counts: Object.fromEntries(BUSINESS_LINES.map(l => [l, all.filter(r => r.line === l).length])) }
  })

  /** Today at a glance: what each agent added today, the deal board, and what is due. */
  app.get('/api/sales-desk/today', async (req) => {
    const { uid, supervisor } = deskUser(req)
    const qs = req.query as Record<string, string | undefined>
    const day = qs.day && /^\d{4}-\d{2}-\d{2}$/.test(qs.day) ? qs.day : dubaiDate()
    const [a, b] = dubaiDayRange(day)
    const scopeUser = supervisor ? (qs.user_id && /^\d+$/.test(qs.user_id) ? Number(qs.user_id) : null) : uid
    const line = lineOf(qs.line)
    const legacy = line ? { Leasing: 'Rent', 'Off-Plan': 'Off-plan sale', Secondary: 'Secondary sale', Commercial: 'Commercial' }[line] : ''
    const scopeSql = (scopeUser ? ' AND e.user_id = ?' : '') + (line ? ' AND (e.purpose = ? OR e.purpose = ?)' : '')
    const scopeArgs: unknown[] = [...(scopeUser ? [scopeUser] : []), ...(line ? [line, legacy] : [])]

    const added = q.all<{ kind: string; n: number }>(
      `SELECT e.kind, COUNT(*) AS n FROM sales_desk_entries e WHERE e.deleted_at IS NULL AND e.created_at >= ? AND e.created_at < ?${scopeSql} GROUP BY e.kind`,
      a, b, ...scopeArgs,
    )
    const counts: Record<string, number> = Object.fromEntries(SALES_DESK_KIND_KEYS.map(k => [k, 0]))
    for (const r of added) counts[r.kind] = Number(r.n)

    const viewingsToday = q.all<any>(
      `SELECT ${COLS} FROM ${FROM}
       WHERE e.deleted_at IS NULL AND e.kind = 'viewing' AND e.scheduled_at >= ? AND e.scheduled_at < ?${scopeSql} ORDER BY e.scheduled_at ASC LIMIT 100`,
      a, b, ...scopeArgs,
    )
    const due = q.all<any>(
      `SELECT ${COLS} FROM ${FROM}
       WHERE e.deleted_at IS NULL AND e.next_step_at IS NOT NULL AND e.next_step_at < ? AND e.status NOT IN ('Won','Lost','Sold','Rented','Approved','Rejected','Done','Cancelled','Not interested')${scopeSql}
       ORDER BY e.next_step_at ASC LIMIT 100`,
      b, ...scopeArgs,
    )
    const todayItems = q.all<any>(
      `SELECT ${COLS} FROM ${FROM}
       WHERE e.deleted_at IS NULL AND e.created_at >= ? AND e.created_at < ?${scopeSql} ORDER BY e.created_at DESC LIMIT 200`,
      a, b, ...scopeArgs,
    )
    const openDeals = q.all<any>(
      `SELECT ${COLS} FROM ${FROM}
       WHERE e.deleted_at IS NULL AND e.kind = 'deal' AND e.status IN ('Open','On hold')${scopeSql} ORDER BY e.updated_at DESC LIMIT 400`,
      ...scopeArgs,
    )
    // With a line chosen, columns carry that line's words (e.g. "Ejari registered" instead of "DLD Transfer").
    const board = SALES_DESK_STAGES.map(s => ({
      ...s,
      label: line ? LINE_STAGES[line].find(x => x.code === s.code)?.label ?? s.label : s.label,
      gate: line ? LINE_STAGES[line].find(x => x.code === s.code)?.gate ?? '' : '',
      deals: openDeals.filter(d => d.stage === s.code),
    }))
    const lostDeals = q.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM sales_desk_entries e WHERE e.deleted_at IS NULL AND e.kind = 'deal' AND e.status = 'Lost'${scopeSql}`,
      ...scopeArgs,
    )
    const commission = q.get<{ expected: number; received: number }>(
      `SELECT COALESCE(SUM(CASE WHEN e.commission_status IN ('Received','Paid to agent') THEN 0 ELSE e.commission_aed END), 0) AS expected,
              COALESCE(SUM(CASE WHEN e.commission_status IN ('Received','Paid to agent') THEN e.commission_aed ELSE 0 END), 0) AS received
         FROM sales_desk_entries e WHERE e.deleted_at IS NULL AND e.kind = 'deal' AND e.status <> 'Lost' AND e.commission_aed IS NOT NULL${scopeSql}`,
      ...scopeArgs,
    )
    const openPermits = q.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM sales_desk_entries e WHERE e.deleted_at IS NULL AND e.kind = 'noc' AND e.status IN ('To apply','Applied','In review')${scopeSql}`,
      ...scopeArgs,
    )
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
      line,
      lost_deals: Number(lostDeals?.n ?? 0),
      commission_expected_aed: Number(commission?.expected ?? 0),
      commission_received_aed: Number(commission?.received ?? 0),
      open_permits: Number(openPermits?.n ?? 0),
      by_agent: byAgent,
    }
  })
}
