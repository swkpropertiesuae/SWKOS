import type { FastifyInstance } from 'fastify'
import { q, tableExists } from '../db'
import { HttpError, forbidden, fromCents, nowIso, safeJson, todayStr } from '../util'
import { z } from 'zod'
import { canAccessSwkAdminLogic } from '../staff-access'
import { isOwnerUser } from '../domain/owner-custom'
import { scopedDb } from '../domain/deal-scope'

/**
 * Live figures for the brokerage dashboard (Corbel UI, /brokerage), built from SWK OS records:
 *  - commission revenue per month: agent_commissions (gross, by transaction date; Lease/Renewal = leasing)
 *  - deals: opportunities (stage → enquiry / viewing / offer / contract / closed)
 *  - leads, sources and the enquiry heatmap: leads (created_at, Dubai time)
 *  - notifications: new leads, offers, leases ending soon
 * Management only (Owner, Admin, Operations Manager).
 */
type Scope = 'all' | 'sales' | 'leasing'
type Channel = 'sales' | 'leasing'
const SCOPES: Scope[] = ['all', 'sales', 'leasing']
const STAGE: Record<string, string> = { Prospecting: 'lead', Qualification: 'viewing', Quotation: 'offer', Negotiation: 'contract', Won: 'closed' }
export const STAGE_BACK: Record<string, string> = { lead: 'Prospecting', viewing: 'Qualification', offer: 'Quotation', contract: 'Negotiation', closed: 'Won' }

const safeAll = <T = any>(db: Pick<typeof q, 'all'>, table: string, sql: string, ...args: unknown[]): T[] => {
  try { return tableExists(table) ? db.all<T>(sql, ...args) : [] } catch { return [] }
}
const chOfDept = (d: unknown): Channel => (/leas/i.test(String(d ?? '')) ? 'leasing' : 'sales')
const chOfSource = (s: unknown): Channel => (/lease|renewal/i.test(String(s ?? '')) ? 'leasing' : 'sales')
const inScope = (scope: Scope, ch: Channel) => scope === 'all' || scope === ch
/** Dubai local date-time parts of a stored UTC ISO time. */
const dubai = (iso: string) => { const d = new Date(new Date(iso).getTime() + 4 * 3600_000); return { day: (d.getUTCDay() + 6) % 7, hour: d.getUTCHours(), date: d.toISOString().slice(0, 10) } }
const minutesAgo = (iso: string | null | undefined) => (iso ? Math.max(1, (Date.now() - new Date(iso).getTime()) / 60000) : 1)
/** Monthly deals-closed targets, set by the Owner. A fixed number per department wins over "deals per active agent". */
export const targetSettingsSchema = z.object({
  perAgent: z.number().min(0).max(100).default(2),
  minimum: z.number().int().min(0).max(10000).default(2),
  sales: z.number().int().min(0).max(10000).nullable().default(null),
  leasing: z.number().int().min(0).max(10000).nullable().default(null),
}).strict()
export type TargetSettings = z.infer<typeof targetSettingsSchema>
export function readTargetSettings(): TargetSettings {
  const raw = q.val<string>(`SELECT value FROM settings WHERE key = 'brokerage_targets'`)
  const p = targetSettingsSchema.safeParse(safeJson(raw ?? '{}', {}) ?? {})
  return p.success ? p.data : targetSettingsSchema.parse({})
}
export function brokerageTarget(scope: Scope, activeAgents: Record<Channel, number>, t = readTargetSettings()): number {
  const one = (ch: Channel) => t[ch] ?? Math.max(t.minimum, Math.round(t.perAgent * activeAgents[ch]))
  return scope === 'all' ? one('sales') + one('leasing') : one(scope)
}

const ratioDelta = (now: number, before: number) => (before > 0 ? (now - before) / before : now > 0 ? 1 : 0)
const hueOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)

/** Read through scopedDb: the Owner and Admin get the whole company, the Manager his departments. */
export function brokerageInsights(db: Pick<typeof q, 'all'> = q) {
  const today = todayStr()
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7)) - 1
  const monthStart = today.slice(0, 8) + '01'
  const prevMonthDate = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10)

  // ---- commission revenue (AED thousands)
  const comms = safeAll<any>(db, 'agent_commissions', `SELECT gross_commission, third_party_a2a_share, source_type, transaction_date FROM agent_commissions WHERE deleted_at IS NULL AND status <> 'Cancelled' AND transaction_date >= ?`, `${year - 1}-01-01`)
  const revenue: Record<Channel, Record<'cur' | 'prev', number[]>> = { sales: { cur: Array(12).fill(0), prev: Array(12).fill(0) }, leasing: { cur: Array(12).fill(0), prev: Array(12).fill(0) } }
  for (const c of comms) {
    const y = Number(String(c.transaction_date).slice(0, 4)), m = Number(String(c.transaction_date).slice(5, 7)) - 1
    const key = y === year ? 'cur' : y === year - 1 ? 'prev' : null
    if (!key || m < 0 || m > 11) continue
    revenue[chOfSource(c.source_type)][key][m] += (fromCents(c.gross_commission) - fromCents(c.third_party_a2a_share)) / 1000
  }
  for (const ch of ['sales', 'leasing'] as Channel[]) for (const k of ['cur', 'prev'] as const) revenue[ch][k] = revenue[ch][k].map(v => Math.round(v * 10) / 10)

  // ---- deals (opportunities)
  const opps = safeAll<any>(db, 'opportunities', `SELECT o.*, p.name AS client_name, u.name AS owner_name FROM opportunities o LEFT JOIN parties p ON p.id = o.party_id LEFT JOIN users u ON u.id = o.owner_id WHERE o.deleted_at IS NULL AND o.stage <> 'Lost' ORDER BY o.id DESC LIMIT 200`)
  const deals = opps.map(o => {
    const channel = chOfDept(o.department_division)
    const dept = channel === 'leasing' ? 'Leasing' : /off.?plan/i.test(String(o.department_division)) ? 'Off-Plan' : 'Secondary'
    const status = STAGE[o.stage] ?? 'lead'
    const history = [{ status: 'lead', ago: minutesAgo(o.created_at), by: o.owner_name ?? 'SWK OS' }]
    if (status !== 'lead') history.push({ status, ago: minutesAgo(o.updated_at), by: o.owner_name ?? 'SWK OS' })
    return {
      id: o.opp_no ?? `OPP-${o.id}`, client: o.client_name ?? 'Client', area: o.destination || o.origin || '—', hue: hueOf(String(o.client_name ?? o.id)),
      channel, dept, payment: o.buyer_finance_type || o.legal_payment_mode || '—', status, placed: minutesAgo(o.created_at), property: o.title,
      value: fromCents(o.value), commissionPct: channel === 'leasing' ? 5 : dept === 'Off-Plan' ? 4 : 2, agent: o.owner_name ?? 'Unassigned', history,
      recordId: o.id, recordVersion: o.version,
    }
  })

  // ---- leads
  const since = new Date(Date.UTC(year, month - 3, 1)).toISOString()
  const leads = safeAll<any>(db, 'leads', `SELECT department_division, source, created_at, status FROM leads WHERE deleted_at IS NULL AND created_at >= ?`, since)
  const leadsIn = (scope: Scope, from: string, to?: string) => leads.filter(l => inScope(scope, chOfDept(l.department_division)) && l.created_at >= from && (!to || l.created_at < to))
  const isoMonthStart = new Date(Date.UTC(year, month, 1)).toISOString(), isoPrevMonth = new Date(Date.UTC(year, month - 1, 1)).toISOString()

  const heat: Record<Channel, number[][]> = { sales: [0, 1, 2, 3].map(() => Array(7).fill(0)), leasing: [0, 1, 2, 3].map(() => Array(7).fill(0)) }
  const fourWeeks = new Date(Date.now() - 28 * 86400_000).toISOString()
  for (const l of leads) {
    if (l.created_at < fourWeeks) continue
    const { day, hour } = dubai(l.created_at)
    const part = hour < 8 ? 0 : hour < 12 ? 1 : hour < 16 ? 2 : 3
    heat[chOfDept(l.department_division)][part]![day]++
  }

  const sources = Object.fromEntries(SCOPES.map(scope => {
    const now = leadsIn(scope, isoMonthStart), before = leadsIn(scope, isoPrevMonth, isoMonthStart)
    const by = new Map<string, number>()
    for (const l of now) by.set(l.source || 'Other', (by.get(l.source || 'Other') ?? 0) + 1)
    const sorted = [...by.entries()].sort((a, b) => b[1] - a[1])
    const parts = sorted.slice(0, 4).map(([label, value]) => ({ label, value }))
    const rest = sorted.slice(4).reduce((s, [, v]) => s + v, 0)
    if (rest) parts.push({ label: 'Other', value: rest })
    return [scope, { total: now.length, delta: ratioDelta(now.length, before.length), label: scope === 'all' ? 'Leads this month' : scope === 'sales' ? 'Sales leads' : 'Leasing leads', parts }]
  })) as Record<Scope, { total: number; delta: number; label: string; parts: { label: string; value: number }[] }>

  // ---- targets: the Owner's setting (default two closed deals a month per active agent, at least 2 per department)
  const agents = safeAll<any>(db, 'agents', `SELECT department_division FROM agents WHERE deleted_at IS NULL AND status = 'Active'`)
  const active = { sales: agents.filter(a => chOfDept(a.department_division) === 'sales').length, leasing: agents.filter(a => chOfDept(a.department_division) === 'leasing').length }
  const targetSettings = readTargetSettings()
  const target = (scope: Scope) => brokerageTarget(scope, active, targetSettings)

  const kpi = Object.fromEntries(SCOPES.map(scope => {
    const openDeals = deals.filter(d => d.status !== 'closed' && inScope(scope, d.channel as Channel))
    const pipeline = openDeals.reduce((s, d) => s + d.value, 0)
    const newThis = opps.filter(o => inScope(scope, chOfDept(o.department_division)) && o.created_at >= isoMonthStart).reduce((s, o) => s + fromCents(o.value), 0)
    const newPrev = opps.filter(o => inScope(scope, chOfDept(o.department_division)) && o.created_at >= isoPrevMonth && o.created_at < isoMonthStart).reduce((s, o) => s + fromCents(o.value), 0)
    const closedIn = (from: string, to?: string) => comms.filter(c => inScope(scope, chOfSource(c.source_type)) && c.transaction_date >= from && (!to || c.transaction_date < to)).length
    const closed = closedIn(monthStart), closedPrev = closedIn(prevMonthDate, monthStart)
    const won90 = opps.filter(o => o.stage === 'Won' && inScope(scope, chOfDept(o.department_division)) && o.updated_at >= new Date(Date.now() - 90 * 86400_000).toISOString()).length
    const leads90 = leadsIn(scope, new Date(Date.now() - 90 * 86400_000).toISOString()).length
    const conv = leads90 ? won90 / leads90 : 0
    const rev = (scope === 'all' ? revenue.sales.cur[month]! + revenue.leasing.cur[month]! : revenue[scope].cur[month]!)
    const revPrev = month > 0 ? (scope === 'all' ? revenue.sales.cur[month - 1]! + revenue.leasing.cur[month - 1]! : revenue[scope].cur[month - 1]!) : (scope === 'all' ? revenue.sales.prev[11]! + revenue.leasing.prev[11]! : revenue[scope].prev[11]!)
    const scoreOf = (cl: number, r: number, rPrev: number) => {
      const tgt = target(scope)
      const closeRatio = tgt > 0 ? Math.min(1, cl / tgt) : (cl > 0 ? 1 : 0)
      return Math.round(100 * (0.5 * closeRatio + 0.3 * Math.min(1, conv / 0.08) + 0.2 * Math.min(1, rPrev > 0 ? r / rPrev : r > 0 ? 1 : 0)))
    }
    const score = scoreOf(closed, rev, revPrev), scorePrev = scoreOf(closedPrev, revPrev, revPrev)
    const label = scope === 'all' ? 'The brokerage' : scope === 'sales' ? 'Sales' : 'Leasing'
    const headline = score >= 80 ? `${label} is ahead of plan` : score >= 55 ? `${label} is on plan` : `${label} is behind plan`
    const detail = `${closed} of ${target(scope)} target deals closed this month; commission ${rev >= revPrev ? 'up' : 'down'} on last month (AED ${Math.round(rev)}k vs ${Math.round(revPrev)}k).`
    return [scope, { pipeline, pipelineD: ratioDelta(newThis, newPrev), closed, closedD: ratioDelta(closed, closedPrev), conv, convD: 0, score, scoreD: score - scorePrev, note: [headline, detail] }]
  }))

  const trend = Object.fromEntries(SCOPES.map(scope => {
    const weeks = Array.from({ length: 10 }, (_, i) => {
      const to = new Date(Date.now() - (9 - i) * 7 * 86400_000).toISOString(), from = new Date(Date.now() - (10 - i) * 7 * 86400_000).toISOString()
      const l = leadsIn(scope, from, to).length
      const w = opps.filter(o => o.stage === 'Won' && inScope(scope, chOfDept(o.department_division)) && o.updated_at >= from && o.updated_at < to).length
      return l ? w / l : 0
    })
    const max = Math.max(...weeks, 0.0001)
    return [scope, weeks.map(v => Math.max(0.04, v / max))]
  }))

  const yearComms = comms.filter(c => c.transaction_date >= new Date(Date.UTC(year - 1, month, 1)).toISOString().slice(0, 10))
  const avgCommission = Object.fromEntries(SCOPES.map(scope => {
    const list = yearComms.filter(c => inScope(scope, chOfSource(c.source_type)))
    return [scope, list.length ? list.reduce((s, c) => s + fromCents(c.gross_commission), 0) / list.length : 0]
  }))

  // ---- notifications
  const notices: { id: string; kind: string; text: string; ago: number }[] = []
  for (const l of safeAll<any>(db, 'leads', `SELECT id, company, source, destination, created_at FROM leads WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 3`)) {
    notices.push({ id: `l${l.id}`, kind: 'lead', text: `New ${l.source ?? ''} lead: ${l.company ?? 'client'}${l.destination ? ` · ${l.destination}` : ''}`.replace('  ', ' '), ago: minutesAgo(l.created_at) })
  }
  for (const o of opps.filter(x => x.stage === 'Quotation').slice(0, 2)) notices.push({ id: `o${o.id}`, kind: 'offer', text: `Offer stage: ${o.title} (${o.client_name ?? 'client'})`, ago: minutesAgo(o.updated_at) })
  const in60 = new Date(Date.now() + 60 * 86400_000).toISOString().slice(0, 10)
  for (const l of safeAll<any>(db, 'leases', `SELECT id, lease_no, end_date, updated_at FROM leases WHERE deleted_at IS NULL AND end_date >= ? AND end_date <= ? ORDER BY end_date LIMIT 2`, today, in60)) {
    notices.push({ id: `e${l.id}`, kind: 'expiry', text: `Lease ${l.lease_no ?? l.id} ends on ${l.end_date}: renewal and Ejari`, ago: minutesAgo(l.updated_at) })
  }
  notices.sort((a, b) => a.ago - b.ago)

  const leadsToday = leads.filter(l => dubai(l.created_at).date === today).length
  return {
    live: true, year, month, revenue, kpi, closedTarget: Object.fromEntries(SCOPES.map(s => [s, target(s)])), targetSettings, activeAgents: active, trend, avgCommission, heat, sources,
    deals, notices, liveCount: leadsToday, liveLabel: leadsToday === 1 ? 'new lead today' : 'new leads today',
  }
}

export default async function (app: FastifyInstance) {
  app.put('/api/brokerage/targets', async req => {
    if (!isOwnerUser(req.user)) throw forbidden('Only the Owner can set the brokerage targets')
    const t = targetSettingsSchema.parse(req.body ?? {})
    q.run(`INSERT INTO settings(key, value, updated_at) VALUES ('brokerage_targets',?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, JSON.stringify(t), nowIso())
    return { targetSettings: t }
  })

  app.get('/api/home/insights', async req => {
    const u = req.user
    if (!u || u.party_id || !(isOwnerUser(u) || canAccessSwkAdminLogic(u))) throw new HttpError(403, 'The brokerage dashboard is for the Owner and management')
    return brokerageInsights(scopedDb(u))
  })
}
