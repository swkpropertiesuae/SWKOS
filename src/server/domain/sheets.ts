/**
 * One sheet per kind of entry (daily work, plans, follow-ups, deals, expenses, calls…), built from the same records as the
 * pages. Staff get their own rows, the Manager his departments', Owner and Admin everybody's. Dates leave as ISO; the
 * screens and the Excel file show DD/MM/YYYY.
 */
import { q } from '../db'
import { fromCents, todayStr } from '../util'
import { canViewEmployeeRecords, recordVisibility } from '../staff-access'
import { companyExpenses, staffClaims } from '../routes/expenses'
import { isFieldDuty } from '../routes/field-gps'
import { clock24 } from './attendance-month'
import { addDaysIso, DAILY_WORK_SECTIONS, extractNextDayPlan, normalizeDailyActivities, normalizeDailyMetrics, parseStaffReport, planItemDone, type DailyActivity } from './daily-plan-audit'
import { peopleFor, scopedDb } from './deal-scope'

export type ColType = 'text' | 'num' | 'money'
export interface SheetCol { key: string; label: string; type?: ColType }
type Row = Record<string, unknown> & { date: string; userId?: number | null }
interface Load { user: any; db: ReturnType<typeof scopedDb>; from: string; to: string; agent: (id: unknown) => number | null; employee: (id: unknown) => number | null }
interface Def { key: string; group: string; label: string; about: string; cols: [key: string, label: string, type?: ColType][]; /** The rows are already limited to what the user may see. */ scoped?: true; hr?: true; load: (x: Load) => Row[] }

/** The Dubai day of a stored value: a plain date, a local time, or a UTC instant. */
const day = (v: unknown) => { const s = String(v ?? ''); return /Z$|[+-]\d{2}:\d{2}$/.test(s) && s.includes('T') ? new Date(Date.parse(s) + 4 * 3600_000).toISOString().slice(0, 10) : s.slice(0, 10) }
const time = (v: unknown) => (String(v ?? '').includes('T') ? clock24(v) : '')
const money = (v: unknown) => (v === null || v === undefined ? null : fromCents(v))
/** Rows whose text column may fall in the range; the exact Dubai day is checked after loading. */
const near = (col: string, x: Load) => `${col} >= '${addDaysIso(x.from, -1)}' AND ${col} < '${addDaysIso(x.to, 2)}'`

const WORK_COLS: Def['cols'] = [['time', 'Time'], ['category', 'Type of work'], ['qty', 'Count', 'num'], ['client', 'Client / project'], ['phone', 'Phone'], ['email', 'Email'], ['segment', 'Segment'], ['interest', 'Wants to'], ['requirement', 'Requirement'], ['area', 'Area'], ['stage', 'Stage'], ['details', 'Details']]
const work = (a: DailyActivity) => ({ time: a.time, category: a.category, qty: a.qty, client: a.clientOrProject, phone: a.phone, email: a.email, segment: a.segment, interest: a.interest, requirement: a.requirement, area: a.area, stage: a.stage, details: a.details })
const reports = (from: string, to: string) => q.all<any>(`SELECT * FROM daily_reports WHERE deleted_at IS NULL AND report_date >= ? AND report_date <= ? ORDER BY report_date DESC, id DESC`, from, to)
const who = (r: any, x: Load) => Number(r.user_id) || x.employee(r.employee_id)
const reasonFor = (r: any, id: string) => { try { return String(JSON.parse(r.system_snapshot || '{}').plan_reasons?.[id]?.reason ?? '') } catch { return '' } }
/** Every planned item with the day it was planned for. A plan is written at most a few days ahead. */
const planned = (x: Load) => reports(addDaysIso(x.from, -14), x.to).flatMap(r => {
  const p = extractNextDayPlan(r, addDaysIso(String(r.report_date), 1))
  return !p ? [] : (p.plannedActivities.length ? p.plannedActivities : [null]).map(a => ({ a, p, written: String(r.report_date), userId: who(r, x), reason: a ? reasonFor(r, a.id) : '' }))
})

const DEFS: Def[] = [
  { key: 'daily-work', group: 'Daily', label: 'Daily work', about: 'Every piece of work logged, with the client and the result',
    cols: [...WORK_COLS, ['outcome', 'Result'], ['nextFollowUp', 'Next follow-up'], ['nextAction', 'Next step'], ['source', 'Source']],
    load: x => reports(x.from, x.to).flatMap(r => normalizeDailyActivities(parseStaffReport(r).activities).map(a => ({ date: String(r.report_date), userId: who(r, x), ...work(a), outcome: a.outcome, nextFollowUp: a.nextFollowUp, nextAction: a.nextAction, source: a.source }))) },
  { key: 'daily-plan', group: 'Daily', label: 'Daily plan', about: 'What was planned for each day, and whether it was done',
    cols: [['state', 'Done?'], ...WORK_COLS, ['reason', 'Why not done'], ['written', 'Planned on']],
    load: x => {
      const done = new Map<string, DailyActivity[]>()
      for (const r of reports(x.from, x.to)) { const k = `${who(r, x)}|${r.report_date}`; if (!done.has(k)) done.set(k, normalizeDailyActivities(parseStaffReport(r).activities)) }
      const today = todayStr()
      return planned(x).filter(i => i.a).map(({ a, p, written, userId, reason }) => {
        const ok = planItemDone(a!, done.get(`${userId}|${p.targetDate}`) ?? [])
        return { date: p.targetDate, userId, state: ok ? 'Done' : p.targetDate >= today ? 'Planned' : 'Not done', ...work(a!), reason, written }
      })
    } },
  { key: 'next-day-plan', group: 'Daily', label: 'Next-day plan', about: 'The plan each person wrote for the next day',
    cols: [['target', 'Plan for'], ...WORK_COLS, ['summary', 'Plan in words']],
    load: x => planned(x).map(({ a, p, written, userId }) => ({ date: written, userId, target: p.targetDate, ...(a ? work(a) : {}), summary: p.summary })) },
  { key: 'daily-numbers', group: 'Daily', label: 'Daily numbers', about: 'Calls, follow-ups, viewings and meetings of each person, day by day',
    cols: [...DAILY_WORK_SECTIONS.map(s => [s.key, s.label, 'num'] as [string, string, ColType]), ['state', 'Report']],
    load: x => reports(x.from, x.to).map(r => ({ date: String(r.report_date), userId: who(r, x), ...normalizeDailyMetrics(parseStaffReport(r).metrics), state: String(r.status || '') })) },
  { key: 'follow-ups', group: 'Clients', label: 'Follow-ups', about: 'Clients to call back, by date', scoped: true,
    cols: [['ref', 'Ref no.'], ['client', 'Client'], ['phone', 'Phone'], ['status', 'Status'], ['department', 'Department'], ['remarks', 'Remarks'], ['kind', 'From']],
    load: x => [
      ...x.db.all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL AND next_follow_up >= ? AND next_follow_up <= ?`, x.from, `${x.to}~`).map(l => ({ date: day(l.next_follow_up), userId: l.owner_id, ref: l.lead_no, client: l.contact_name || l.company, phone: l.phone, status: l.status, department: l.department_division, remarks: l.remarks, kind: 'Enquiry' })),
      ...x.db.all<any>(`SELECT * FROM cold_calls WHERE deleted_at IS NULL AND follow_up_date >= ? AND follow_up_date <= ?`, x.from, x.to).map(c => ({ date: day(c.follow_up_date), userId: c.owner_id, ref: '', client: c.contact_name, phone: c.phone, status: c.status, department: c.department_division, remarks: c.follow_up_notes || c.remarks, kind: 'Cold call' })),
    ] },
  { key: 'enquiries', group: 'Clients', label: 'Enquiries', about: 'New enquiries and what became of them', scoped: true,
    cols: [['ref', 'Ref no.'], ['client', 'Client'], ['phone', 'Phone'], ['email', 'Email'], ['source', 'Source'], ['department', 'Department'], ['status', 'Status'], ['value', 'Value (AED)', 'money'], ['next', 'Next follow-up'], ['remarks', 'Remarks']],
    load: x => x.db.all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL AND ${near('created_at', x)}`).map(l => ({ date: day(l.created_at), userId: l.owner_id, ref: l.lead_no, client: l.contact_name || l.company, phone: l.phone, email: l.email, source: l.source, department: l.department_division, status: l.status, value: money(l.est_value), next: l.next_follow_up, remarks: l.remarks })) },
  { key: 'cold-calls', group: 'Calls', label: 'Cold calls', about: 'Each number with its last result', scoped: true,
    cols: [['client', 'Name'], ['phone', 'Phone'], ['list', 'List'], ['status', 'Result'], ['attempts', 'Calls', 'num'], ['remarks', 'Remarks'], ['next', 'Follow-up'], ['department', 'Department']],
    load: x => x.db.all<any>(`SELECT * FROM cold_calls WHERE deleted_at IS NULL AND ${near(`COALESCE(NULLIF(last_called_at, ''), created_at)`, x)}`).map(c => ({ date: day(c.last_called_at || c.created_at), userId: c.owner_id, client: c.contact_name, phone: c.phone, list: c.list_name, status: c.status, attempts: Number(c.attempts) || 0, remarks: c.remarks, next: c.follow_up_date, department: c.department_division })) },
  { key: 'call-log', group: 'Calls', label: 'Calling list log', about: 'Every call made from the assigned numbers', hr: true,
    cols: [['time', 'Time'], ['client', 'Name'], ['phone', 'Phone'], ['list', 'List'], ['status', 'Result'], ['remark', 'Remark'], ['next', 'Follow-up']],
    load: x => q.all<any>(`SELECT g.*, n.name, n.phone, l.name AS list_name FROM call_logs g JOIN call_numbers n ON n.id = g.number_id JOIN call_lists l ON l.id = g.list_id WHERE ${near('g.called_at', x)} ORDER BY g.id DESC`).map(c => ({ date: day(c.called_at), userId: c.user_id, time: time(c.called_at), client: c.name, phone: c.phone, list: c.list_name, status: c.status, remark: c.remark, next: c.follow_up_date })) },
  { key: 'call-daily', group: 'Calls', label: 'Calling per day', about: 'How many assigned numbers each person called, and the results', hr: true,
    cols: [['calls', 'Calls', 'num'], ['interested', 'Interested', 'num'], ['followUp', 'Follow-up', 'num'], ['noAnswer', 'No answer', 'num'], ['notInterested', 'Not interested', 'num']],
    load: x => {
      const out = new Map<string, any>()
      for (const c of q.all<any>(`SELECT user_id, status, called_at FROM call_logs WHERE ${near('called_at', x)}`)) {
        const d = day(c.called_at), k = `${d}|${c.user_id}`
        const r = out.get(k) ?? { date: d, userId: Number(c.user_id), calls: 0, interested: 0, followUp: 0, noAnswer: 0, notInterested: 0 }
        r.calls++; r[/^Interested/.test(c.status) ? 'interested' : /Follow|Callback/.test(c.status) ? 'followUp' : /No Answer/.test(c.status) ? 'noAnswer' : 'notInterested']++
        out.set(k, r)
      }
      return [...out.values()]
    } },
  { key: 'numbers-given', group: 'Calls', label: 'Numbers assigned', about: 'Who was given how many numbers, from which list, by whom', hr: true,
    cols: [['time', 'Time'], ['list', 'List'], ['action', 'What'], ['quantity', 'Numbers', 'num'], ['by', 'By']],
    load: x => q.all<any>(`SELECT a.*, l.name AS list_name, b.name AS by_name FROM call_assignments a JOIN call_lists l ON l.id = a.list_id LEFT JOIN users b ON b.id = a.by_user_id WHERE ${near('a.created_at', x)} ORDER BY a.id DESC`).map(a => ({ date: day(a.created_at), userId: a.user_id, time: time(a.created_at), list: a.list_name, action: a.action, quantity: Number(a.quantity), by: a.by_name })) },
  { key: 'deals', group: 'Deals', label: 'Deals', about: 'Deal files opened in the period', scoped: true,
    cols: [['ref', 'Deal no.'], ['name', 'Deal'], ['type', 'Type'], ['department', 'Department'], ['status', 'Status'], ['value', 'Value (AED)', 'money'], ['commission', 'Commission (AED)', 'money'], ['close', 'Target close']],
    load: x => x.db.all<any>(`SELECT * FROM jobs WHERE deleted_at IS NULL AND deal_date >= ? AND deal_date <= ?`, x.from, x.to).map(j => ({ date: day(j.deal_date), userId: x.agent(j.agent_id), ref: j.job_no, name: j.deal_name, type: j.deal_type, department: j.department_division, status: j.job_status, value: money(j.deal_value), commission: money(j.commission_amount), close: j.target_close })) },
  { key: 'viewings', group: 'Deals', label: 'Viewings', about: 'Viewings and what the client said', scoped: true,
    cols: [['time', 'Time'], ['ref', 'Viewing no.'], ['property', 'Property'], ['status', 'Status'], ['interest', 'Interest'], ['feedback', 'Feedback'], ['notes', 'Notes']],
    load: x => x.db.all<any>(`SELECT * FROM viewings WHERE deleted_at IS NULL AND ${near('scheduled_at', x)}`).map(v => ({ date: day(v.scheduled_at), userId: x.agent(v.agent_id), time: time(v.scheduled_at), ref: v.viewing_no, property: v.property_title, status: v.status, interest: v.interest_level, feedback: v.feedback, notes: v.agent_notes })) },
  { key: 'commissions', group: 'Money', label: 'Commissions', about: 'Commission of each person', scoped: true,
    cols: [['ref', 'Commission no.'], ['gross', 'Deal commission (AED)', 'money'], ['share', 'Person’s share (AED)', 'money'], ['status', 'Status'], ['paid', 'Paid on']],
    load: x => x.db.all<any>(`SELECT * FROM agent_commissions WHERE deleted_at IS NULL AND transaction_date >= ? AND transaction_date <= ?`, x.from, x.to).map(c => ({ date: day(c.transaction_date), userId: x.agent(c.agent_id), ref: c.commission_no, gross: money(c.gross_commission), share: money(c.agent_share), status: c.status, paid: c.paid_date })) },
  { key: 'expenses', group: 'Money', label: 'Company expenses', about: 'Money spent for the company', scoped: true,
    cols: [['ref', 'Claim no.'], ['category', 'Category'], ['description', 'What for'], ['amount', 'Amount (AED)', 'money'], ['status', 'Status'], ['claimed', 'Claimed on'], ['paid', 'Paid on']],
    load: x => companyExpenses(x.user).map(e => ({ date: day(e.expense_date), userId: x.employee(e.employee_id) ?? e.created_by, ref: e.expense_no, category: e.category, description: e.description, amount: money(e.amount), status: e.status === 'Submitted' ? 'Waiting' : e.status, claimed: e.claimed_on, paid: e.paid_on })) },
  { key: 'staff-claims', group: 'Money', label: 'Claims between staff', about: 'Money one staff member claims from another', scoped: true,
    cols: [['from', 'Claims from'], ['category', 'Category'], ['description', 'What for'], ['amount', 'Amount (AED)', 'money'], ['status', 'Status'], ['settled', 'Settled on']],
    load: x => staffClaims(x.user).map(c => ({ date: day(c.claim_date), userId: c.from_user_id, from: q.val<string>(`SELECT name FROM users WHERE id = ?`, c.to_user_id), category: c.category, description: c.description, amount: money(c.amount), status: c.status, settled: c.settled_at })) },
  { key: 'tasks', group: 'Office', label: 'Tasks', about: 'Tasks by due date',
    cols: [['title', 'Task'], ['priority', 'Priority'], ['status', 'Status'], ['given', 'Given on'], ['done', 'Done on'], ['details', 'Details']],
    load: x => q.all<any>(`SELECT * FROM tasks WHERE deleted_at IS NULL AND ${near(`COALESCE(NULLIF(due_date, ''), created_at)`, x)}`).map(t => ({ date: day(t.due_date || t.created_at), userId: t.assignee_id ?? t.created_by, title: t.title, priority: t.priority, status: t.status, given: day(t.created_at), done: t.completed_at ? day(t.completed_at) : '', details: t.description })) },
  { key: 'attendance', group: 'Office', label: 'Attendance', about: 'Check-in and check-out of each day', hr: true,
    cols: [['in', 'In'], ['out', 'Out'], ['hours', 'Hours', 'num'], ['status', 'Status'], ['how', 'How'], ['note', 'Note']],
    load: x => q.all<any>(`SELECT * FROM attendance WHERE deleted_at IS NULL AND att_date >= ? AND att_date <= ?`, x.from, x.to).map(a => ({ date: day(a.att_date), userId: x.employee(a.employee_id), in: a.check_in ? clock24(a.check_in) : '', out: a.check_out ? clock24(a.check_out) : '', hours: Number(a.hours) || 0, status: a.status, how: a.checkin_mode, note: a.note })) },
  { key: 'leave', group: 'Office', label: 'Leave', about: 'Leave asked for and approved', hr: true,
    cols: [['type', 'Type'], ['to', 'Until'], ['days', 'Days', 'num'], ['status', 'Status'], ['reason', 'Reason']],
    load: x => q.all<any>(`SELECT * FROM leave_requests WHERE deleted_at IS NULL AND from_date >= ? AND from_date <= ?`, x.from, x.to).map(l => ({ date: day(l.from_date), userId: x.employee(l.employee_id), type: l.type, to: l.to_date, days: Number(l.days) || 0, status: l.status, reason: l.reason })) },
  { key: 'field-visits', group: 'Office', label: 'Field visits', about: 'Field duty of each person',
    cols: [['time', 'Started'], ['place', 'Place'], ['status', 'Status']],
    load: x => q.all<any>(`SELECT * FROM field_sessions WHERE deleted_at IS NULL AND duty_date >= ? AND duty_date <= ?`, x.from, x.to).map(f => ({ date: day(f.duty_date), userId: x.employee(f.employee_id), time: time(f.started_at), place: isFieldDuty(f) ? `Field duty: ${f.assigned_location}` : f.assigned_location, status: f.status })) },
  { key: 'sales-desk', group: 'Deals', label: 'Sales desk', about: 'Sales Desk entries: deals, inventory, viewings, NOCs and contacts',
    cols: [['kind', 'Kind'], ['title', 'Title'], ['purpose', 'For'], ['stage', 'Stage'], ['status', 'Status'], ['client', 'Client'], ['phone', 'Phone'], ['community', 'Community'], ['project', 'Project'], ['unit', 'Unit'], ['price', 'Price (AED)', 'money'], ['outcome', 'Result'], ['next', 'Next step']],
    load: x => q.all<any>(`SELECT * FROM sales_desk_entries WHERE deleted_at IS NULL AND ${near('created_at', x)}`).map(e => ({ date: day(e.created_at), userId: e.user_id, kind: e.kind, title: e.title, purpose: e.purpose, stage: e.stage, status: e.status, client: e.contact_name, phone: e.contact_phone, community: e.community, project: e.project, unit: e.unit_ref, price: e.price_aed, outcome: e.outcome, next: e.next_step })) },
]

export const sheetList = () => DEFS.map(({ key, group, label, about }) => ({ key, group, label, about }))

export function loadSheet(user: any, key: string, from: string, to: string, personId?: number) {
  const def = DEFS.find(d => d.key === key)
  if (!def) return null
  const mode = recordVisibility(user)
  const everyone = mode === 'all' || (def.hr && mode === 'own' && canViewEmployeeRecords(user))
  const people = everyone ? peopleFor({ id: 0, email: 'admin@swk.properties', role_name: 'Admin' }) : peopleFor(user)
  const mine = new Set(people.map(p => p.id))
  const names = new Map(q.all<any>(`SELECT id, name, email FROM users`).map(u => [Number(u.id), String(u.name || u.email)]))
  const byEmail = new Map(q.all<any>(`SELECT id, email FROM users WHERE deleted_at IS NULL`).map(u => [String(u.email).toLowerCase(), Number(u.id)]))
  const employees = new Map(q.all<any>(`SELECT id, user_id, email FROM employees`).map(e => [Number(e.id), Number(e.user_id) || byEmail.get(String(e.email || '').toLowerCase()) || null]))
  const agents = new Map(q.all<any>(`SELECT id, employee_id, email FROM agents`).map(a => [Number(a.id), byEmail.get(String(a.email || '').toLowerCase()) ?? employees.get(Number(a.employee_id)) ?? null]))
  const rows = def.load({ user, db: scopedDb(user), from, to, agent: id => agents.get(Number(id)) ?? null, employee: id => employees.get(Number(id)) ?? null })
    .map(r => ({ ...r, userId: r.userId ? Number(r.userId) : null }) as Row)
    .filter(r => r.date >= from && r.date <= to && (personId ? r.userId === personId : true) && (def.scoped || mode === 'all' || (!!r.userId && mine.has(r.userId))))
    .sort((a, b) => b.date.localeCompare(a.date) || (names.get(a.userId ?? 0) ?? '').localeCompare(names.get(b.userId ?? 0) ?? '') || String(a.time ?? '').localeCompare(String(b.time ?? '')))
  const columns: SheetCol[] = [{ key: 'date', label: 'Date' }, { key: 'staff', label: 'Staff' }, ...def.cols.map(([key, label, type]) => ({ key, label, ...(type ? { type } : {}) }))]
  const out = rows.map(({ userId, ...r }) => ({ ...r, staff: names.get(userId ?? 0) ?? '' }) as Record<string, unknown>)
  const totals: Record<string, number> = {}
  for (const c of columns) if (c.type) totals[c.key] = Math.round(out.reduce((s, r) => s + (Number(r[c.key]) || 0), 0) * 100) / 100
  return { key, label: def.label, about: def.about, columns, rows: out, totals, people: people.length > 1 ? people.map(({ id, name }) => ({ id, name })) : [] }
}
