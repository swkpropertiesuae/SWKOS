/**
 * Daily Work & Matching Next-Day Plan Variance Engine (Boss Audit).
 *
 * Staff enter Today's Daily Work AND Tomorrow's Plan using the EXACT SAME structured section fields.
 * When the planned date arrives and staff logs Daily Work, this engine compares every planned metric
 * against actual execution for that exact date, surfacing completion % and every missed/uncompleted
 * planned item to both the staff member and leadership (Owner Shabib / Operations Manager Haseeb).
 */
import { q } from '../db'
import { isExemptFromOperationalTracking } from '../../shared/swk-staff-access'

export interface DailyWorkMetrics {
  callsMade: number
  whatsappChats: number
  newLeadsLogged: number
  followUpsDone: number
  viewingsConducted: number
  clientMeetings: number
  listingsAdded: number
  offersSubmitted: number
  dealsProgressed: number
  tasksCompleted: number
}

export interface DailySectionNotes {
  calls?: string
  leads?: string
  visits?: string
  inventory?: string
  deals?: string
}

/** One logged (or planned) piece of work: a call, meeting, viewing, area visit, follow-up… with full client detail. */
export interface DailyActivity {
  id: string
  time: string
  category: string
  clientOrProject: string
  phone: string
  email: string
  segment: string
  requirement: string
  area: string
  stage: string
  details: string
  outcome: string
  nextFollowUp: string
  nextAction: string
  /** Call source (Data, Lead, Agent…) or where received data came from. */
  source: string
  /** Buy, Sell, Take on rent, Give on rent. */
  interest: string
  /** How many of this type one entry stands for: 1, or more for a quick count such as 20 calls. */
  qty: number
}

export interface StructuredNextDayPlan {
  targetDate: string
  metrics: DailyWorkMetrics
  sectionNotes: DailySectionNotes
  summary: string
  plannedActivities: DailyActivity[]
}

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)

export function normalizeDailyActivity(a: any, idx: number): DailyActivity {
  const next = str(a?.nextFollowUp, 10)
  return {
    id: str(a?.id, 60) || `act-${idx + 1}`,
    time: str(a?.time, 30),
    category: str(a?.category, 60) || 'General',
    clientOrProject: str(a?.clientOrProject, 160),
    phone: str(a?.phone, 40),
    email: str(a?.email, 160),
    segment: str(a?.segment, 30),
    requirement: str(a?.requirement, 600),
    area: str(a?.area, 160),
    stage: str(a?.stage, 80),
    details: str(a?.details, 1000),
    outcome: str(a?.outcome, 80) || 'Completed',
    nextFollowUp: /^\d{4}-\d{2}-\d{2}$/.test(next) ? next : '',
    nextAction: str(a?.nextAction, 300),
    source: str(a?.source, 40),
    interest: str(a?.interest, 30),
    qty: Math.min(999, Math.max(1, Math.trunc(Number(a?.qty)) || 1)),
  }
}

export const normalizeDailyActivities = (raw: unknown): DailyActivity[] =>
  Array.isArray(raw) ? raw.slice(0, 100).map(normalizeDailyActivity) : []

export const EMPTY_DAILY_METRICS: DailyWorkMetrics = {
  callsMade: 0,
  whatsappChats: 0,
  newLeadsLogged: 0,
  followUpsDone: 0,
  viewingsConducted: 0,
  clientMeetings: 0,
  listingsAdded: 0,
  offersSubmitted: 0,
  dealsProgressed: 0,
  tasksCompleted: 0,
}

export const DAILY_WORK_SECTIONS: ReadonlyArray<{
  key: keyof DailyWorkMetrics
  label: string
  section: 'Calls & Comms' | 'Leads & Follow-Ups' | 'Visits & Meetings' | 'Inventory & Deals' | 'Execution'
}> = [
  { key: 'callsMade', label: 'Client Calls', section: 'Calls & Comms' },
  { key: 'whatsappChats', label: 'WhatsApp Chats', section: 'Calls & Comms' },
  { key: 'newLeadsLogged', label: 'New Leads / Enquiries', section: 'Leads & Follow-Ups' },
  { key: 'followUpsDone', label: 'Client Follow-Ups', section: 'Leads & Follow-Ups' },
  { key: 'viewingsConducted', label: 'Site Visits / Viewings', section: 'Visits & Meetings' },
  { key: 'clientMeetings', label: 'Client Meetings', section: 'Visits & Meetings' },
  { key: 'listingsAdded', label: 'Inventory / Listings Added', section: 'Inventory & Deals' },
  { key: 'offersSubmitted', label: 'Offers / MOUs', section: 'Inventory & Deals' },
  { key: 'dealsProgressed', label: 'Deals Progressed', section: 'Inventory & Deals' },
  { key: 'tasksCompleted', label: 'Tasks Completed', section: 'Execution' },
]

export interface PlanVarianceItem {
  key: keyof DailyWorkMetrics
  label: string
  section: string
  planned: number
  actual: number
  shortfall: number
  status: 'completed' | 'partial' | 'missed'
}

export interface PlanVsActualResult {
  forDate: string
  hasPlan: boolean
  plannedFromDate: string | null
  planSummary: string
  plannedSectionNotes: DailySectionNotes
  plannedMetrics: DailyWorkMetrics
  actualMetrics: DailyWorkMetrics
  completionPct: number
  totalPlanned: number
  totalExecuted: number
  completedCount: number
  partialCount: number
  missedCount: number
  items: PlanVarianceItem[]
  missedItems: PlanVarianceItem[]
  /** Individual items planned for this date (calls, visits…), for "Log as done" on the Daily work screen. */
  plannedActivities: DailyActivity[]
}

export function normalizeDailyMetrics(raw: any): DailyWorkMetrics {
  const m = raw && typeof raw === 'object' ? raw : {}
  return {
    callsMade: Math.max(0, Number(m.callsMade ?? 0) || 0),
    whatsappChats: Math.max(0, Number(m.whatsappChats ?? 0) || 0),
    newLeadsLogged: Math.max(0, Number(m.newLeadsLogged ?? 0) || 0),
    followUpsDone: Math.max(0, Number(m.followUpsDone ?? 0) || 0),
    viewingsConducted: Math.max(0, Number(m.viewingsConducted ?? 0) || 0),
    clientMeetings: Math.max(0, Number(m.clientMeetings ?? 0) || 0),
    listingsAdded: Math.max(0, Number(m.listingsAdded ?? 0) || 0),
    offersSubmitted: Math.max(0, Number(m.offersSubmitted ?? 0) || 0),
    dealsProgressed: Math.max(0, Number(m.dealsProgressed ?? 0) || 0),
    tasksCompleted: Math.max(0, Number(m.tasksCompleted ?? 0) || 0),
  }
}

export function normalizeSectionNotes(raw: any): DailySectionNotes {
  const n = raw && typeof raw === 'object' ? raw : {}
  return {
    calls: String(n.calls || '').trim(),
    leads: String(n.leads || '').trim(),
    visits: String(n.visits || '').trim(),
    inventory: String(n.inventory || '').trim(),
    deals: String(n.deals || '').trim(),
  }
}

export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return isoDate
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const last9 = (p: string) => p.replace(/\D/g, '').slice(-9)
/** A plan item is done when an entry was logged from it, or has the same type and the same phone or client. */
export const planItemDone = (p: DailyActivity, entries: DailyActivity[]) =>
  // A planned count ("20 calls") is done when that many were logged, one by one or as a count.
  p.id.startsWith('q-') ? entries.reduce((n, e) => n + (e.category === p.category ? e.qty : 0), 0) >= p.qty :
  entries.some(e =>
    e.id === `p-${p.id}` ||
    (e.category === p.category &&
      ((last9(p.phone).length === 9 && last9(e.phone) === last9(p.phone)) ||
        (!!p.clientOrProject && e.clientOrProject.toLowerCase() === p.clientOrProject.toLowerCase()))),
  )

export function parseStaffReport(row: any): Record<string, any> {
  if (!row?.system_snapshot) return {}
  try {
    const snap = typeof row.system_snapshot === 'string' ? JSON.parse(row.system_snapshot) : row.system_snapshot
    return snap?.staff_report && typeof snap.staff_report === 'object' ? snap.staff_report : {}
  } catch {
    return {}
  }
}

export function extractNextDayPlan(row: any, defaultTargetDate?: string): StructuredNextDayPlan | null {
  if (!row) return null
  const sr = parseStaffReport(row)
  const rawPlan = sr.nextDayPlan && typeof sr.nextDayPlan === 'object' ? sr.nextDayPlan : null
  const fallbackSummary = String(rawPlan?.summary || sr.planTomorrow || row.next_day_priorities || '').trim()
  const metrics = normalizeDailyMetrics(rawPlan?.metrics)
  const plannedActivities = normalizeDailyActivities(rawPlan?.plannedActivities)
  const hasAnyMetric = Object.values(metrics).some(v => v > 0)
  if (!rawPlan && !fallbackSummary) return null
  const targetDate = String(rawPlan?.targetDate || defaultTargetDate || addDaysIso(String(row.report_date || ''), 1)).slice(0, 10)
  if (!hasAnyMetric && !fallbackSummary && !plannedActivities.length) return null
  return {
    targetDate,
    metrics,
    sectionNotes: normalizeSectionNotes(rawPlan?.sectionNotes),
    summary: fallbackSummary,
    plannedActivities,
  }
}

/**
 * Matches the staff member's prior Next-Day Plan targeting `targetDate` against their actual Daily Work
 * recorded on `targetDate`, highlighting every completed, partial, and missed planned target.
 */
export function computePlanVsActual(empId: number | null, userId: number, targetDate: string): PlanVsActualResult {
  const actualRow = empId
    ? q.get<any>(
        `SELECT * FROM daily_reports WHERE deleted_at IS NULL AND report_date = ? AND (employee_id = ? OR user_id = ?) ORDER BY id DESC LIMIT 1`,
        targetDate, empId, userId,
      )
    : q.get<any>(
        `SELECT * FROM daily_reports WHERE deleted_at IS NULL AND report_date = ? AND user_id = ? ORDER BY id DESC LIMIT 1`,
        targetDate, userId,
      )

  const priorRows = empId
    ? q.all<any>(
        `SELECT * FROM daily_reports WHERE deleted_at IS NULL AND report_date < ? AND (employee_id = ? OR user_id = ?) ORDER BY report_date DESC, id DESC LIMIT 10`,
        targetDate, empId, userId,
      )
    : q.all<any>(
        `SELECT * FROM daily_reports WHERE deleted_at IS NULL AND report_date < ? AND user_id = ? ORDER BY report_date DESC, id DESC LIMIT 10`,
        targetDate, userId,
      )

  // Prefer the prior report whose nextDayPlan.targetDate explicitly equals targetDate;
  // otherwise use the most recent prior report within 4 days that declared structured targets.
  let matchedRow: any = null
  let matchedPlan: StructuredNextDayPlan | null = null
  for (const r of priorRows) {
    const p = extractNextDayPlan(r)
    if (!p) continue
    if (p.targetDate === targetDate) {
      matchedRow = r
      matchedPlan = p
      break
    }
  }
  if (!matchedPlan && priorRows.length) {
    const oldestAllowed = addDaysIso(targetDate, -4)
    for (const r of priorRows) {
      if (String(r.report_date || '') < oldestAllowed) break
      const p = extractNextDayPlan(r)
      if (p) {
        matchedRow = r
        matchedPlan = p
        break
      }
    }
  }

  const actualSr = parseStaffReport(actualRow)
  const actualMetrics = normalizeDailyMetrics(actualSr.metrics)

  if (!matchedPlan) {
    return {
      forDate: targetDate,
      hasPlan: false,
      plannedFromDate: null,
      planSummary: '',
      plannedSectionNotes: {},
      plannedMetrics: { ...EMPTY_DAILY_METRICS },
      actualMetrics,
      completionPct: 100,
      totalPlanned: 0,
      totalExecuted: 0,
      completedCount: 0,
      partialCount: 0,
      missedCount: 0,
      items: [],
      missedItems: [],
      plannedActivities: [],
    }
  }

  const items: PlanVarianceItem[] = []
  let totalPlanned = 0
  let totalExecuted = 0

  for (const def of DAILY_WORK_SECTIONS) {
    const planned = matchedPlan.metrics[def.key] || 0
    const actual = actualMetrics[def.key] || 0
    if (planned <= 0) continue
    const shortfall = Math.max(0, planned - actual)
    const status: PlanVarianceItem['status'] = actual >= planned ? 'completed' : actual > 0 ? 'partial' : 'missed'
    totalPlanned += planned
    totalExecuted += Math.min(planned, actual)
    items.push({
      key: def.key,
      label: def.label,
      section: def.section,
      planned,
      actual,
      shortfall,
      status,
    })
  }

  const missedItems = items.filter(i => i.status !== 'completed')
  const completionPct = totalPlanned > 0 ? Math.round((totalExecuted / totalPlanned) * 100) : (actualRow ? 100 : 0)

  return {
    forDate: targetDate,
    hasPlan: true,
    plannedFromDate: matchedRow?.report_date ? String(matchedRow.report_date) : null,
    planSummary: matchedPlan.summary,
    plannedSectionNotes: matchedPlan.sectionNotes,
    plannedMetrics: matchedPlan.metrics,
    actualMetrics,
    completionPct,
    totalPlanned,
    totalExecuted,
    completedCount: items.filter(i => i.status === 'completed').length,
    partialCount: items.filter(i => i.status === 'partial').length,
    missedCount: items.filter(i => i.status === 'missed').length,
    items,
    missedItems,
    plannedActivities: matchedPlan.plannedActivities,
  }
}

export interface StaffBossAuditRow {
  userId: string
  name: string
  designation: string
  forDate: string
  hasPlan: boolean
  plannedFromDate: string | null
  completionPct: number
  totalPlanned: number
  totalExecuted: number
  missedCount: number
  partialCount: number
  planSummary: string
  missedItems: PlanVarianceItem[]
  reportSubmitted: boolean
}

/**
 * Computes Boss Audit across all operational staff for a specific date so the Owner / Manager immediately
 * sees which Next-Day Plan commitments were NOT completed on that exact date.
 */
export function buildTeamPlanAudit(targetDate: string): StaffBossAuditRow[] {
  const staff = q.all<any>(
    `SELECT u.id, u.name, u.email, u.designation, r.name AS role_name
       FROM users u LEFT JOIN roles r ON r.id = u.role_id
      WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL
      ORDER BY u.name ASC`,
  )
  const empByUserId = new Map<number, any>()
  const empByEmail = new Map<string, any>()
  for (const e of q.all<any>(`SELECT id, user_id, email, designation FROM employees WHERE deleted_at IS NULL ORDER BY id ASC`)) {
    if (e.user_id && !empByUserId.has(Number(e.user_id))) empByUserId.set(Number(e.user_id), e)
    const em = String(e.email || '').trim().toLowerCase()
    if (em && !empByEmail.has(em)) empByEmail.set(em, e)
  }

  const out: StaffBossAuditRow[] = []
  for (const su of staff) {
    const emp = empByUserId.get(Number(su.id)) ?? empByEmail.get(String(su.email || '').trim().toLowerCase())
    if (isExemptFromOperationalTracking({ ...su, designation: emp?.designation || su.designation })) continue
    const empId = emp ? Number(emp.id) : null
    const pva = computePlanVsActual(empId, Number(su.id), targetDate)
    const todayReport = empId
      ? q.get<any>(`SELECT status FROM daily_reports WHERE deleted_at IS NULL AND report_date = ? AND (employee_id = ? OR user_id = ?) ORDER BY id DESC LIMIT 1`, targetDate, empId, su.id)
      : q.get<any>(`SELECT status FROM daily_reports WHERE deleted_at IS NULL AND report_date = ? AND user_id = ? ORDER BY id DESC LIMIT 1`, targetDate, su.id)
    const submitted = Boolean(todayReport && ['Submitted (Frozen)', 'Approved by Manager', 'Exemption Logged'].includes(String(todayReport.status || '')))
    out.push({
      userId: String(su.id),
      name: String(su.name || su.email),
      designation: String(emp?.designation || su.designation || 'Property Consultant'),
      forDate: targetDate,
      hasPlan: pva.hasPlan,
      plannedFromDate: pva.plannedFromDate,
      completionPct: pva.completionPct,
      totalPlanned: pva.totalPlanned,
      totalExecuted: pva.totalExecuted,
      missedCount: pva.missedCount,
      partialCount: pva.partialCount,
      planSummary: pva.planSummary,
      missedItems: pva.missedItems,
      reportSubmitted: submitted,
    })
  }
  // Surface people with missed items first so Boss sees gaps immediately
  return out.sort((a, b) => (b.missedItems.length - a.missedItems.length) || (a.completionPct - b.completionPct) || a.name.localeCompare(b.name))
}
