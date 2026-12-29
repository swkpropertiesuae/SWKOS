/**
 * 2x Daily Complete Company Briefings (Morning & Night) for Owner Shabib Siraj.
 *
 * Compiles live company-wide snapshots in Dubai time (Asia/Dubai) across pipelines, leads,
 * enquiries, attendance, daily staff reports, viewings, finance, compliance, and pending
 * Owner decisions — delivering over linked Baileys WhatsApp (including Owner's own
 * "Message Yourself" chat) or Meta Cloud API.
 */
import { q, tableExists } from '../db'
import { notify } from '../notify'
import { getSetting, setSettings } from '../settings'
import { isAdminSwkUser, isExemptFromOperationalTracking, isOwnerSwkUser } from '../staff-access'
import { addDays, bad, fromCents, r2, todayStr } from '../util'
import { computeDubaiShiftInfo, waitingToday } from '../domain/check-in'
import { ownerDecisionCounts } from '../domain/owner-approvals'
import { businessSnapshot } from './snapshot'
import { deliverToOwners, resolveOwnerBriefRecipients, waConfigured } from './whatsapp'
import { findBriefSenderSession, findDedicatedCompanySession, findOwnerConnectedSession } from './whatsapp-baileys'

export type BriefKind = 'morning' | 'night'

export interface BriefingsConfigPatch {
  morning_enabled?: boolean
  morning_time?: string
  night_enabled?: boolean
  night_time?: string
  send_to_owner_self?: boolean
  include_1030_attendance?: boolean
  allow_baileys_automations?: boolean
  owner_numbers?: string
}

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

function safeVal(table: string, sql: string, ...args: unknown[]): number {
  try {
    if (!tableExists(table)) return 0
    const v = Number(q.val<number>(sql, ...args) ?? 0)
    return Number.isFinite(v) ? v : 0
  } catch {
    return 0
  }
}

function safeAll<T = any>(table: string, sql: string, ...args: unknown[]): T[] {
  try {
    if (!tableExists(table)) return []
    return q.all<T>(sql, ...args)
  } catch {
    return []
  }
}

function fmtAed(v: number): string {
  const n = Number.isFinite(v) ? v : 0
  return `AED ${Math.round(n).toLocaleString('en-US')}`
}

function compactList(names: string[], max = 8): string {
  if (!names.length) return 'None'
  if (names.length <= max) return names.join(', ')
  return `${names.slice(0, max).join(', ')} (+${names.length - max} more)`
}

function cleanTime(val: unknown, fallback: string): string {
  const s = String(val ?? '').trim()
  return HHMM_RE.test(s) ? s : fallback
}

export function validateBriefTime(value: string, kind: BriefKind): string {
  const s = String(value || '').trim()
  if (!HHMM_RE.test(s)) {
    throw bad(`${kind === 'morning' ? 'Morning' : 'Night'} briefing time must be HH:MM (24-hour Dubai time)`)
  }
  if (kind === 'morning' && (s < '05:00' || s > '11:30')) {
    throw bad('Morning briefing time must be between 05:00 and 11:30 Dubai time')
  }
  if (kind === 'night' && (s < '17:00' || s > '23:30')) {
    throw bad('Night briefing time must be between 17:00 and 23:30 Dubai time')
  }
  return s
}

/** Build the complete Morning Company Brief (default 08:30 Dubai). */
export function buildOwnerMorningBrief(day?: string): { text: string; date: string; metrics: Record<string, any> } {
  const date = day || todayStr()
  const plus30 = addDays(date, 30)
  const snap = businessSnapshot().data
  const decisions = ownerDecisionCounts()

  // Pipelines & inventory
  const offplanDeals = safeVal('jobs', `SELECT COUNT(*) FROM jobs WHERE department_division = 'Sales of Off-Plan Projects' AND job_status NOT IN ('Completed','Cancelled') AND deleted_at IS NULL`)
  const secondaryDeals = safeVal('jobs', `SELECT COUNT(*) FROM jobs WHERE department_division = 'Secondary Projects' AND job_status NOT IN ('Completed','Cancelled') AND deleted_at IS NULL`)
  const leasingDeals = safeVal('jobs', `SELECT COUNT(*) FROM jobs WHERE department_division = 'Leasing' AND job_status NOT IN ('Completed','Cancelled') AND deleted_at IS NULL`)
  const availableUnits = safeVal(
    'units',
    `SELECT COUNT(*) FROM units u WHERE u.deleted_at IS NULL AND u.active = 1 AND NOT EXISTS (SELECT 1 FROM leases l WHERE l.unit_id = u.id AND l.deleted_at IS NULL AND l.status IN ('Active','Ejari Registered'))`,
  )
  const availableProperties = safeVal('properties', `SELECT COUNT(*) FROM properties WHERE status IN ('Available','Active') AND deleted_at IS NULL`)
  const activeInventory = availableUnits || availableProperties

  // Leads & enquiries (include reopened 'In progress' enquiries waiting on staff)
  const newLeads = Number(snap.new_leads ?? 0)
  const unassignedLeads = safeVal('leads', `SELECT COUNT(*) FROM leads WHERE status = 'New' AND owner_id IS NULL AND deleted_at IS NULL`)
  const openEnquiries = safeVal('enquiries', `SELECT COUNT(*) FROM enquiries WHERE status IN ('New','Open','Waiting','In progress') AND (waiting_since IS NOT NULL OR first_response_at IS NULL)`)
  const oneHourAgo = new Date(Date.now() - 3600_000).toISOString()
  const overdueEnquiries = safeVal(
    'enquiries',
    `SELECT COUNT(*) FROM enquiries WHERE status IN ('New','Open','Waiting','In progress') AND (waiting_since IS NOT NULL OR first_response_at IS NULL) AND COALESCE(waiting_since, created_at) <= ?`,
    oneHourAgo,
  )

  // Today's schedule
  const todayViewings = safeAll<{ scheduled_at: string; property_title: string | null; lead_name: string | null; agent_name: string | null }>(
    'viewings',
    `SELECT v.scheduled_at, v.property_title, COALESCE(l.contact_name, l.company, '') AS lead_name, COALESCE(a.name, '') AS agent_name
       FROM viewings v
       LEFT JOIN leads l ON l.id = v.lead_id
       LEFT JOIN agents a ON a.id = v.agent_id
      WHERE substr(v.scheduled_at, 1, 10) = ? AND v.status NOT IN ('Cancelled') AND v.deleted_at IS NULL
      ORDER BY v.scheduled_at ASC LIMIT 20`,
    date,
  )
  const tasksDueToday = safeVal('tasks', `SELECT COUNT(*) FROM tasks WHERE status <> 'Done' AND due_date = ? AND deleted_at IS NULL`, date)
  const overdueTasks = Number(snap.overdue_tasks ?? 0)

  // Compliance & expiries (next 30 days)
  const expiringLeases30d = safeVal('leases', `SELECT COUNT(*) FROM leases WHERE status IN ('Active','Ejari Registered') AND end_date BETWEEN ? AND ? AND deleted_at IS NULL`, date, plus30)
  const expiringDocs30d = Number(snap.docs_expiring_30d ?? 0)
  const expiringNocs30d = safeVal('property_nocs', `SELECT COUNT(*) FROM property_nocs WHERE expiry_date IS NOT NULL AND expiry_date BETWEEN ? AND ? AND deleted_at IS NULL`, date, plus30)
  const openPermitAlerts = safeVal('permit_alerts', `SELECT COUNT(*) FROM permit_alerts WHERE deleted_at IS NULL AND status = 'Open'`)
  const openTickets = Number(snap.open_tickets ?? 0)

  const viewingLines = todayViewings.slice(0, 5).map(v => {
    const t = String(v.scheduled_at || '').slice(11, 16) || 'TBD'
    const prop = (v.property_title || 'Property').slice(0, 36)
    const who = v.lead_name ? ` · ${v.lead_name.slice(0, 24)}` : ''
    return `  · ${t} ${prop}${who}`
  })

  const lines: string[] = [
    `☀️ *SWK PROPERTIES — COMPLETE MORNING BRIEF (${date})*`,
    `Assalamu Alaikum Shabib Siraj (Owner), here is your full company morning snapshot:`,
    ``,
    `📊 *Pipelines & Inventory*`,
    `• Off-Plan: ${offplanDeals} | Secondary: ${secondaryDeals} | Leasing: ${leasingDeals}`,
    `• Total Open Jobs: ${Number(snap.open_jobs ?? 0)} (${Number(snap.jobs_opened_month ?? 0)} opened this month) | Available Units/Listings: ${activeInventory}`,
    ``,
    `🎯 *Leads & Enquiries*`,
    `• New Leads: ${newLeads}${unassignedLeads ? ` (${unassignedLeads} unassigned)` : ''}`,
    `• Open Enquiries Waiting: ${openEnquiries}${overdueEnquiries ? ` (⚠️ ${overdueEnquiries} waiting >1 hr)` : ''}`,
    ``,
    `📅 *Today's Schedule*`,
    `• Viewings Today: ${todayViewings.length} | Tasks Due Today: ${tasksDueToday} | Overdue Tasks: ${overdueTasks}`,
    ...viewingLines,
    ``,
    `💰 *Finance & Cash (AED)*`,
    `• Cash & Bank: ${fmtAed(Number(snap.cash_aed ?? 0))} | MTD Revenue: ${fmtAed(Number(snap.revenue_month_aed ?? 0))} | Unbilled: ${fmtAed(Number(snap.unbilled_revenue_aed ?? 0))}`,
    `• Open AR: ${fmtAed(Number(snap.ar_outstanding_aed ?? 0))} (Overdue: ${fmtAed(Number(snap.ar_overdue_aed ?? 0))} across ${Number(snap.overdue_invoices ?? 0)} inv.)`,
    `• Open AP: ${fmtAed(Number(snap.ap_outstanding_aed ?? 0))} (${Number(snap.bills_due_7d ?? 0)} bills due in 7d)`,
    ``,
    `🛡️ *Compliance & Expiries (30d)*`,
    `• Leases Expiring: ${expiringLeases30d} | Docs/NOCs Expiring: ${expiringDocs30d + expiringNocs30d} | Permit Alerts: ${openPermitAlerts} | Open Tickets: ${openTickets}`,
    ``,
    `✅ *Awaiting Your Decision (${decisions.total})*`,
    `• Master Log: ${decisions.master_log} | Seals: ${decisions.seals} | Deletes: ${decisions.deletes} | Manager Decisions: ${decisions.admin_decisions} | Withdrawals: ${decisions.withdrawals}${decisions.withdrawals_in_review ? ` (+${decisions.withdrawals_in_review} w/ Manager)` : ''}`,
  ]

  const text = lines.join('\n')
  return {
    text,
    date,
    metrics: {
      offplanDeals,
      secondaryDeals,
      leasingDeals,
      openJobs: Number(snap.open_jobs ?? 0),
      jobsOpenedMonth: Number(snap.jobs_opened_month ?? 0),
      activeInventory,
      newLeads,
      unassignedLeads,
      openEnquiries,
      overdueEnquiries,
      todayViewings: todayViewings.length,
      tasksDueToday,
      overdueTasks,
      cashAed: Number(snap.cash_aed ?? 0),
      revenueMonthAed: Number(snap.revenue_month_aed ?? 0),
      unbilledRevenueAed: Number(snap.unbilled_revenue_aed ?? 0),
      arOutstandingAed: Number(snap.ar_outstanding_aed ?? 0),
      arOverdueAed: Number(snap.ar_overdue_aed ?? 0),
      overdueInvoices: Number(snap.overdue_invoices ?? 0),
      apOutstandingAed: Number(snap.ap_outstanding_aed ?? 0),
      billsDue7d: Number(snap.bills_due_7d ?? 0),
      expiringLeases30d,
      expiringDocs30d,
      expiringNocs30d,
      openPermitAlerts,
      openTickets,
      decisions,
    },
  }
}

/** Build the complete Night Company Brief (default 20:30 Dubai). */
export function buildOwnerNightBrief(day?: string): { text: string; date: string; metrics: Record<string, any> } {
  const date = day || todayStr()
  const tomorrow = addDays(date, 1)
  const snap = businessSnapshot().data
  const decisions = ownerDecisionCounts()
  const shift = computeDubaiShiftInfo(new Date(`${date}T12:00:00Z`))

  // 1. Attendance & Daily Work Reports across active non-exempt staff
  const employees = safeAll<any>(
    'employees',
    `SELECT id, emp_no, name, email, designation, user_id FROM employees WHERE status = 'Active' AND deleted_at IS NULL ORDER BY id`,
  )
  const attRows = safeAll<any>('attendance', `SELECT * FROM attendance WHERE att_date = ? AND deleted_at IS NULL`, date)
  const attByEmp = new Map<number, any>(attRows.map((r: any) => [Number(r.employee_id), r]))

  const darRows = safeAll<any>(
    'daily_reports',
    `SELECT employee_id, user_id, status, sys_calls_count, sys_leads_contacted, sys_viewings_completed, sys_tasks_completed, sys_offers_logged
       FROM daily_reports WHERE report_date = ? AND deleted_at IS NULL`,
    date,
  )
  const darByEmp = new Map<number, any>(darRows.map((r: any) => [Number(r.employee_id), r]))

  const onTime: string[] = []
  const fieldCheckIn: string[] = []
  const lateStaff: string[] = []
  const absentStaff: string[] = []
  const onLeave: string[] = []
  const submittedReports: string[] = []
  const missingReports: string[] = []

  let callsLogged = 0
  let leadsContacted = 0
  let reportViewings = 0
  let reportTasks = 0
  let reportOffers = 0

  for (const r of darRows) {
    callsLogged += Number(r.sys_calls_count ?? 0)
    leadsContacted += Number(r.sys_leads_contacted ?? 0)
    reportViewings += Number(r.sys_viewings_completed ?? 0)
    reportTasks += Number(r.sys_tasks_completed ?? 0)
    reportOffers += Number(r.sys_offers_logged ?? 0)
  }

  for (const emp of employees) {
    if (isExemptFromOperationalTracking(emp)) continue
    const row = attByEmp.get(Number(emp.id))
    const rowStatus = String(row?.status || '')
    const isLeave = Boolean(row && /leave|holiday|off/i.test(rowStatus))

    if (isLeave) {
      onLeave.push(emp.name)
    } else if (!row || (!row.check_in && row.checkin_mode !== 'Field Site Visit Live GPS' && rowStatus !== 'Field Visit' && rowStatus !== 'Field Site Visit')) {
      absentStaff.push(emp.name)
    } else if (rowStatus === 'Late' || (row.check_in && String(row.check_in).slice(-5) > '10:05')) {
      lateStaff.push(`${emp.name}${row.check_in ? ` (${String(row.check_in).slice(-5)})` : ''}`)
    } else if (row.checkin_mode === 'Field Site Visit Live GPS' || rowStatus === 'Field Visit' || rowStatus === 'Field Site Visit') {
      fieldCheckIn.push(emp.name)
    } else {
      onTime.push(emp.name)
    }

    if (!isLeave) {
      const dar = darByEmp.get(Number(emp.id))
      const darStatus = String(dar?.status || '')
      if (dar && (darStatus === 'Submitted (Frozen)' || darStatus === 'Approved by Manager' || darStatus === 'Exemption Logged')) {
        submittedReports.push(emp.name)
      } else {
        missingReports.push(emp.name)
      }
    }
  }
  const waiting = waitingToday()

  // 2. Today's Sales, Leads, Enquiries, Viewings & Offers Activity
  const leadsToday = safeVal('leads', `SELECT COUNT(*) FROM leads WHERE dubai_day(created_at) = ? AND deleted_at IS NULL`, date)
  const enquiriesToday = safeVal('enquiries', `SELECT COUNT(*) FROM enquiries WHERE dubai_day(created_at) = ?`, date)
  const enquiriesAnsweredToday = safeVal('enquiries', `SELECT COUNT(*) FROM enquiries WHERE first_response_at IS NOT NULL AND dubai_day(first_response_at) = ?`, date)
  const enquiriesStillWaiting = safeVal('enquiries', `SELECT COUNT(*) FROM enquiries WHERE status IN ('New','Open','Waiting','In progress') AND (waiting_since IS NOT NULL OR first_response_at IS NULL)`)
  const viewingsCompletedToday = safeVal('viewings', `SELECT COUNT(*) FROM viewings WHERE substr(scheduled_at, 1, 10) = ? AND status = 'Completed' AND deleted_at IS NULL`, date)
  const viewingsCancelledToday = safeVal('viewings', `SELECT COUNT(*) FROM viewings WHERE substr(scheduled_at, 1, 10) = ? AND status IN ('Cancelled','No-Show','No show') AND deleted_at IS NULL`, date)
  const dealsTouchedToday = safeVal('jobs', `SELECT COUNT(*) FROM jobs WHERE (dubai_day(created_at) = ? OR dubai_day(updated_at) = ?) AND deleted_at IS NULL`, date, date)
  const offersToday = safeVal('offers', `SELECT COUNT(*) FROM offers WHERE (offer_date = ? OR dubai_day(created_at) = ?) AND deleted_at IS NULL`, date, date)

  // 3. Today's Finance Activity (AED)
  const invoicesPostedTodayCount = safeVal('invoices', `SELECT COUNT(*) FROM invoices WHERE invoice_date = ? AND status IN ('Posted','Partially paid','Paid') AND doc_type IN ('Tax Invoice','Debit Note') AND deleted_at IS NULL`, date)
  const invoicesPostedTodayAed = r2(fromCents(safeVal('invoices', `SELECT COALESCE(SUM(total * ex_rate), 0) FROM invoices WHERE invoice_date = ? AND status IN ('Posted','Partially paid','Paid') AND doc_type IN ('Tax Invoice','Debit Note') AND deleted_at IS NULL`, date)))
  const receiptsTodayCount = safeVal('receipts', `SELECT COUNT(*) FROM receipts WHERE receipt_date = ? AND status = 'Posted' AND deleted_at IS NULL`, date)
  const receiptsTodayAed = r2(fromCents(safeVal('receipts', `SELECT COALESCE(SUM(amount * ex_rate), 0) FROM receipts WHERE receipt_date = ? AND status = 'Posted' AND deleted_at IS NULL`, date)))
  const paymentsTodayAed = r2(fromCents(safeVal('payments', `SELECT COALESCE(SUM(amount * ex_rate), 0) FROM payments WHERE payment_date = ? AND status = 'Posted' AND deleted_at IS NULL`, date)))

  // 4. Tomorrow's Preview
  const tomorrowViewings = safeVal('viewings', `SELECT COUNT(*) FROM viewings WHERE substr(scheduled_at, 1, 10) = ? AND status NOT IN ('Cancelled') AND deleted_at IS NULL`, tomorrow)
  const tomorrowTasks = safeVal('tasks', `SELECT COUNT(*) FROM tasks WHERE status <> 'Done' AND due_date = ? AND deleted_at IS NULL`, tomorrow)

  const lines: string[] = [
    `🌙 *SWK PROPERTIES — COMPLETE NIGHT BRIEF (${date})*`,
    `End-of-day company wrap for Shabib Siraj (Owner) · ${shift.shiftName}:`,
    ``,
    `👥 *Today's Attendance*`,
    `• On-Time (${onTime.length}): ${compactList(onTime, 6)}`,
    ...(fieldCheckIn.length ? [`• Field GPS (${fieldCheckIn.length}): ${compactList(fieldCheckIn, 6)}`] : []),
    `• Late >10:05 (${lateStaff.length}): ${compactList(lateStaff, 6)}`,
    `• Absent / Unaccounted (${absentStaff.length}): ${compactList(absentStaff, 6)}`,
    ...(onLeave.length ? [`• On Leave (${onLeave.length}): ${compactList(onLeave, 6)}`] : []),
    ...(waiting.length ? [`• Pending Check-In Approval (${waiting.length}): ${compactList(waiting, 5)}`] : []),
    ``,
    `📝 *Daily Work Reports*`,
    `• Submitted: ${submittedReports.length} | Missing (${missingReports.length}): ${compactList(missingReports, 8)}`,
    `• Logged Today: ${callsLogged} calls | ${leadsContacted} leads progressed | ${reportViewings} viewings | ${reportTasks} tasks | ${reportOffers} offers`,
    ``,
    `📈 *Today's Sales, Leads & Deals Activity*`,
    `• New Leads Today: ${leadsToday} | Deals Created/Updated: ${dealsTouchedToday} | Offers Logged: ${offersToday}`,
    `• Enquiries Today: ${enquiriesToday} received · ${enquiriesAnsweredToday} answered · ${enquiriesStillWaiting} still waiting`,
    `• Viewings Today: ${viewingsCompletedToday} completed | ${viewingsCancelledToday} cancelled/no-show`,
    ``,
    `💳 *Today's Finance Activity (AED)*`,
    `• Invoices Posted: ${invoicesPostedTodayCount} (${fmtAed(invoicesPostedTodayAed)})`,
    `• Receipts Collected: ${receiptsTodayCount} (${fmtAed(receiptsTodayAed)}) | Supplier Payments: ${fmtAed(paymentsTodayAed)}`,
    `• Closing Overdue AR: ${fmtAed(Number(snap.ar_overdue_aed ?? 0))} (${Number(snap.overdue_invoices ?? 0)} inv.)`,
    ``,
    `✅ *Still Awaiting Your Decision Tonight (${decisions.total})*`,
    `• Master Log: ${decisions.master_log} | Seals: ${decisions.seals} | Deletes: ${decisions.deletes} | Manager Decisions: ${decisions.admin_decisions} | Withdrawals: ${decisions.withdrawals}`,
    ``,
    `🌅 *Tomorrow's Preview (${tomorrow})*`,
    `• Viewings Scheduled: ${tomorrowViewings} | Tasks Due Tomorrow: ${tomorrowTasks}`,
  ]

  const text = lines.join('\n')
  return {
    text,
    date,
    metrics: {
      onTime,
      fieldCheckIn,
      lateStaff,
      absentStaff,
      onLeave,
      submittedReports,
      missingReports,
      callsLogged,
      leadsContacted,
      reportViewings,
      reportTasks,
      reportOffers,
      leadsToday,
      enquiriesToday,
      enquiriesAnsweredToday,
      enquiriesStillWaiting,
      viewingsCompletedToday,
      viewingsCancelledToday,
      dealsTouchedToday,
      offersToday,
      invoicesPostedTodayCount,
      invoicesPostedTodayAed,
      receiptsTodayCount,
      receiptsTodayAed,
      paymentsTodayAed,
      arOverdueAed: Number(snap.ar_overdue_aed ?? 0),
      decisions,
      tomorrowViewings,
      tomorrowTasks,
    },
  }
}

/** Notify ONLY Owner & Admin users (never Manager Haseeb or staff) for confidential company briefs. */
function notifyOwnerAndAdminOnly(title: string, body: string, link: string, dedupeKey?: string) {
  const users = q.all<{ id: number; email: string; role_name: string | null }>(
    `SELECT u.id, u.email, r.name AS role_name
       FROM users u LEFT JOIN roles r ON r.id = u.role_id
      WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL`,
  )
  for (const u of users) {
    if (isOwnerSwkUser(u) || isAdminSwkUser(u)) {
      notify(Number(u.id), title, body, link, 'info', dedupeKey)
    }
  }
}

/** Compile and send the Morning or Night Complete Company Brief to Owner(s). */
export async function sendOwnerCompleteBrief(
  kind: BriefKind,
  opts: { manual?: boolean; day?: string } = {},
): Promise<{ ok: boolean; kind: BriefKind; date: string; sentTo: string[]; transport: string | null; errors: string[]; text: string }> {
  const built = kind === 'morning' ? buildOwnerMorningBrief(opts.day) : buildOwnerNightBrief(opts.day)
  const title = kind === 'morning' ? 'SWK Complete Morning Brief — Owner Summary' : 'SWK Complete Night Brief — Owner Summary'
  const dedupeKey = opts.manual ? undefined : `owner-complete-${kind}-${built.date}`
  notifyOwnerAndAdminOnly(title, built.text.replace(/\*/g, ''), '/dashboard', dedupeKey)

  const origin = kind === 'morning' ? 'morning_briefing' : 'night_briefing'
  const res = await deliverToOwners(built.text, { origin, tpl: 'wa_tpl_report', name: 'Shabib Siraj' })
  return {
    ok: res.ok,
    kind,
    date: built.date,
    sentTo: res.sentTo,
    transport: res.transport,
    errors: res.errors,
    text: built.text,
  }
}

function describeResolvedSender(): string | null {
  const briefSender = findBriefSenderSession()
  if (briefSender) return `${briefSender.label}${briefSender.phone_digits ? ` (+${briefSender.phone_digits})` : ''} [Briefing Sender]`
  const comp = findDedicatedCompanySession()
  if (comp) return `${comp.label}${comp.phone_digits ? ` (+${comp.phone_digits})` : ''} [Company SIM]`
  const owner = findOwnerConnectedSession()
  if (owner) return `${owner.label}${owner.phone_digits ? ` (+${owner.phone_digits})` : ''} [Owner Linked Phone]`
  if (waConfigured()) return 'Meta WhatsApp Cloud API'
  return null
}

export function getBriefingsConfig() {
  const morningPreview = buildOwnerMorningBrief().text
  const nightPreview = buildOwnerNightBrief().text
  return {
    morning_enabled: Boolean(getSetting('wa_brief_morning_enabled')),
    morning_time: cleanTime(getSetting('wa_brief_morning_time'), '08:30'),
    night_enabled: Boolean(getSetting('wa_brief_night_enabled')),
    night_time: cleanTime(getSetting('wa_brief_night_time'), '20:30'),
    send_to_owner_self: Boolean(getSetting('wa_brief_send_to_owner_self')),
    include_1030_attendance: Boolean(getSetting('wa_brief_include_1030_attendance')),
    allow_baileys_automations: Boolean(getSetting('wa_baileys_allow_automations')),
    owner_numbers: String(getSetting('wa_owner_numbers') ?? ''),
    resolved_sender: describeResolvedSender(),
    resolved_recipients: resolveOwnerBriefRecipients(),
    morning_preview: morningPreview,
    night_preview: nightPreview,
  }
}

export function updateBriefingsConfig(patch: BriefingsConfigPatch) {
  const next: Record<string, any> = {}
  if (patch.morning_enabled !== undefined) next.wa_brief_morning_enabled = Boolean(patch.morning_enabled)
  if (patch.morning_time !== undefined) next.wa_brief_morning_time = validateBriefTime(patch.morning_time, 'morning')
  if (patch.night_enabled !== undefined) next.wa_brief_night_enabled = Boolean(patch.night_enabled)
  if (patch.night_time !== undefined) next.wa_brief_night_time = validateBriefTime(patch.night_time, 'night')
  if (patch.send_to_owner_self !== undefined) next.wa_brief_send_to_owner_self = Boolean(patch.send_to_owner_self)
  if (patch.include_1030_attendance !== undefined) next.wa_brief_include_1030_attendance = Boolean(patch.include_1030_attendance)
  if (patch.allow_baileys_automations !== undefined) next.wa_baileys_allow_automations = Boolean(patch.allow_baileys_automations)
  if (patch.owner_numbers !== undefined) next.wa_owner_numbers = String(patch.owner_numbers ?? '').trim().slice(0, 500)
  if (Object.keys(next).length) setSettings(next)
  return getBriefingsConfig()
}
