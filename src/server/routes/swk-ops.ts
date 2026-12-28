import type { FastifyInstance } from 'fastify'
import { inDemo, q, tx } from '../db'
import { can, createRecord, deleteRecord, getDef, getRecord, listRecords, patchRecord, SYSTEM_CTX, updateRecord, type Ctx, type SessionUser } from '../engine'
import { HttpError, fromCents, nowIso, nowLocal, toCents, todayStr } from '../util'
import { notify, notifyLeadership } from '../notify'
import { sendWhatsApp, ownerNumbers } from '../integrations/whatsapp'
import { getSetting, setSettings } from '../settings'
import { attemptLogin, createSession, destroyDeviceSessions, destroyUserSessions, hashPassword, loadUser, validatePasswordStrength } from '../auth'
import { COOKIE } from '../app'
import { checkPasswordForCheckin, currentQrToken, inspectQrToken, newChallenge, qrMode, regenerateFixedQr, setQrMode, verifyDeviceProof, verifyOfficeGeofence, type QrTokenInspection } from '../domain/attendance-security'
import { checkInAtOffice, checkInBoard, checkinPhoto, computeDubaiShiftInfo, decideCheckIn, decidePhone, FIELD_REASONS, metersFromOffice, myCheckInToday, newPhotoTask, readSpot, signInFromField, waitingToday, type CheckInFrom, type CheckInResult } from '../domain/check-in'
import { acceptNetwork, canSetOfficeNetwork, networkSuggestions, noteTry, officeNetworkFor, officeNetworks, officeRefusal, officeWifiName, removeNetwork } from '../domain/office-network'
import { openStored } from '../integrations/storage'
import { config } from '../config'
import { clientIp } from '../lib/client-ip'
import { idOf, need } from './helpers'
import { canAccessSwkAdminLogic, canPrintReceptionQr, isAdminSwkUser, isElevatedCanonicalEmail, isExemptFromOperationalTracking, isOwnerSwkUser } from '../staff-access'
import { checkEmployeeAndDocumentExpiries, computeMonthlyTargetSummaries, notifyEmployeeTargets } from '../domain/compliance'
import { UAE_COMMUNITIES } from '../../shared/uae-catalog/communities'
import type { EmirateName } from '../../shared/uae-catalog/types'
import { OWNER_WITHDRAWAL_STATUS, ownerDecisionCounts } from '../domain/owner-approvals'
import { retireSampleDldRows } from '../domain/dld-import'
import { dubaiTime } from '../../shared/dates'

export interface AreaIntelligence {
  code: string
  ticker: string
  slug: string
  name: string
  emirate: EmirateName
  area: string
  masterDeveloper: string
  image: string
  segment: 'Prime' | 'Upper-mid' | 'Mid' | 'Value'
  ppsf: number
  ppsfLY: number
  yoyPct: number
  yieldPct: number
  serviceCharge: number
  transactionsQ: number
  offPlanShare: number
  rentStudio: number
  rent1: number
  rent2: number
  rent3: number
  lat: number
  lng: number
  trend: number[]
  forecast15Y: { year: number; projectedPpsf: number; catalyst: string }[]
  nearby: {
    metro: string
    landmarks: string[]
    schools: string[]
    hospitals: string[]
    beachOrParkMins: string
  }
  amenities: string[]
  description: string
  ongoingProjects: string[]
  future15YearOutlook: string
  closingKeywords: string[]
  fieldVisitPitchScript: string[]
}

export const UAE_AREAS_FULL: AreaIntelligence[] = UAE_COMMUNITIES.map(c => ({
  code: c.code,
  ticker: c.ticker,
  slug: c.slug,
  name: c.name,
  emirate: c.emirate,
  area: c.area,
  masterDeveloper: c.masterDeveloper,
  image: c.image,
  segment: c.segment,
  ppsf: c.ppsf,
  ppsfLY: c.ppsfLY,
  yoyPct: c.yoyPct,
  yieldPct: c.yieldPct,
  serviceCharge: c.serviceCharge,
  transactionsQ: c.transactionsQ,
  offPlanShare: c.offPlanShare,
  rentStudio: c.rentStudio,
  rent1: c.rent1,
  rent2: c.rent2,
  rent3: c.rent3,
  lat: c.lat,
  lng: c.lng,
  trend: c.trend,
  forecast15Y: c.forecast15Y,
  nearby: c.nearby,
  amenities: c.amenities,
  description: c.description,
  ongoingProjects: c.ongoingProjects,
  future15YearOutlook: c.future15YearOutlook,
  closingKeywords: c.closingKeywords,
  fieldVisitPitchScript: c.fieldVisitPitchScript,
}))

// Backwards-compatible export consumed by search-unified & market intelligence routes
export const DUBAI_AREAS_24: AreaIntelligence[] = UAE_AREAS_FULL

export const UAE_MORTGAGE_BANKS = [
  { bank: 'First Abu Dhabi Bank (FAB)', fixedRate3Y: 3.89, fixedRate5Y: 3.99, variableMarginEibor: 1.49, maxLtvExpat: 80, maxLtvNational: 85, processingFeePct: 0.5, preApprovalDays: 3, highlight: 'Lowest 3-year fixed rate + 50% fee waiver on green/Emaar properties' },
  { bank: 'Emirates NBD', fixedRate3Y: 3.94, fixedRate5Y: 4.09, variableMarginEibor: 1.55, maxLtvExpat: 80, maxLtvNational: 85, processingFeePct: 0.75, preApprovalDays: 2, highlight: 'Fastest 48-hour digital pre-approval + Non-resident Golden Visa financing' },
  { bank: 'Abu Dhabi Commercial Bank (ADCB)', fixedRate3Y: 3.99, fixedRate5Y: 4.15, variableMarginEibor: 1.59, maxLtvExpat: 80, maxLtvNational: 85, processingFeePct: 0.5, preApprovalDays: 3, highlight: 'Free property valuation on ready secondary transfers above AED 2M' },
  { bank: 'Dubai Islamic Bank (DIB - Sharia)', fixedRate3Y: 4.05, fixedRate5Y: 4.19, variableMarginEibor: 1.65, maxLtvExpat: 80, maxLtvNational: 85, processingFeePct: 0.5, preApprovalDays: 3, highlight: '100% Sharia-compliant Ijara & Murabaha home finance' },
  { bank: 'Mashreq Bank', fixedRate3Y: 3.95, fixedRate5Y: 4.10, variableMarginEibor: 1.50, maxLtvExpat: 80, maxLtvNational: 85, processingFeePct: 0.5, preApprovalDays: 2, highlight: 'Up to 50% off-plan handover financing across top 15 Dubai developers' },
  { bank: 'HSBC UAE', fixedRate3Y: 3.85, fixedRate5Y: 3.95, variableMarginEibor: 1.45, maxLtvExpat: 80, maxLtvNational: 85, processingFeePct: 0.0, preApprovalDays: 4, highlight: 'Zero bank arrangement fee for Premier clients & international transfers' },
]

const escLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

function isAuthorizedOwner(user: any): boolean {
  if (!user) return false
  if (isOwnerSwkUser(user)) return true
  return inDemo() && String(user.email || '').trim().toLowerCase() === config.demo.email
}

function requireOwner(req: any) {
  if (!isAuthorizedOwner(req.user)) {
    throw new HttpError(403, 'Only Owner Shabib Siraj (full owner authorization) can approve or execute this administrative action.')
  }
}

function actorLabel(req: any): string {
  return String(req.user?.name || req.user?.email || 'Owner').trim()
}

export async function sendOwnerMorningBriefing() {
  const today = todayStr()
  const offplanDeals = q.val<number>(`SELECT COUNT(*) FROM jobs WHERE department_division = 'Sales of Off-Plan Projects' AND job_status NOT IN ('Completed','Cancelled') AND deleted_at IS NULL`) ?? 0
  const secondaryDeals = q.val<number>(`SELECT COUNT(*) FROM jobs WHERE department_division = 'Secondary Projects' AND job_status NOT IN ('Completed','Cancelled') AND deleted_at IS NULL`) ?? 0
  const leasingDeals = q.val<number>(`SELECT COUNT(*) FROM jobs WHERE department_division = 'Leasing' AND job_status NOT IN ('Completed','Cancelled') AND deleted_at IS NULL`) ?? 0
  const newLeads = q.val<number>(`SELECT COUNT(*) FROM leads WHERE status = 'New' AND deleted_at IS NULL`) ?? 0
  const todayVisits = q.val<number>(`SELECT COUNT(*) FROM viewings WHERE substr(scheduled_at, 1, 10) = ? AND status NOT IN ('Cancelled') AND deleted_at IS NULL`, today) ?? 0
  const owner = ownerDecisionCounts()

  const text = [
    `*SWK PROPERTIES — OWNER MORNING BRIEF (${today})*`,
    `Assalamu Alaikum Shabib Siraj (Owner), here is today's operational snapshot:`,
    `• *Off-Plan Pipeline*: ${offplanDeals} active deals`,
    `• *Secondary Pipeline*: ${secondaryDeals} active deals`,
    `• *Leasing Pipeline*: ${leasingDeals} active deals`,
    `• *Unassigned / New Leads*: ${newLeads}`,
    `• *Site Visits Scheduled Today*: ${todayVisits}`,
    `• *Awaiting Your Decision (${owner.total})*: ${owner.master_log} Company record changes | ${owner.seals} Seal/Signature requests | ${owner.deletes} Delete requests | ${owner.admin_decisions} Manager decisions | ${owner.withdrawals} Deal withdrawals${owner.withdrawals_in_review ? ` (+${owner.withdrawals_in_review} still with the Manager)` : ''}`,
    `• *Next Automated Report*: 10:30 AM attendance report (late after 10:05 AM).`,
  ].join('\n')

  notifyLeadership('SWK Morning Briefing — Owner Summary', text.replace(/\*/g, ''), '/dashboard', 'info', `owner-morning-${today}`)
  const nums = ownerNumbers()
  for (const n of nums) {
    await sendWhatsApp(n, text, { origin: 'morning_briefing', name: 'Shabib Siraj' })
  }
  return { ok: true, text, sentTo: nums, briefing: { recipient: 'Shabib Siraj (Owner)', text, sentTo: nums } }
}

export async function sendOwner1030AttendanceReport() {
  const today = todayStr()
  const shift = computeDubaiShiftInfo(new Date())
  const employees = q.all(`SELECT id, emp_no as emp_code, name, email, designation as role_title, user_id FROM employees WHERE status = 'Active' AND deleted_at IS NULL ORDER BY id`)
  const attRows = q.all(`SELECT * FROM attendance WHERE att_date = ? AND deleted_at IS NULL`, today)
  const attByEmp = new Map<number, any>(attRows.map((r: any) => [Number(r.employee_id), r]))

  const onTime: string[] = []
  const fieldCheckIn: string[] = []
  const lateAfter1005: string[] = []
  const absentOrUnaccounted: string[] = []
  const onLeave: string[] = []
  const continuousContemptors: { name: string; lateCount7d: number }[] = []

  const d7 = new Date(`${today}T00:00:00Z`)
  d7.setUTCDate(d7.getUTCDate() - 6)
  const cutoff7d = d7.toISOString().slice(0, 10)

  for (const emp of employees) {
    // Owner Shabib Siraj, system Admin, and Independent profile (Rex) are exempt from staff attendance & contemptor tracking
    if (isExemptFromOperationalTracking(emp)) continue
    const row = attByEmp.get(emp.id)
    const rowStatus = String(row?.status || '')
    if (row && /leave|holiday|off/i.test(rowStatus)) {
      onLeave.push(`${emp.name} (${rowStatus})`)
    } else if (!row || (!row.check_in && row.checkin_mode !== 'Field Site Visit Live GPS' && rowStatus !== 'Field Visit' && rowStatus !== 'Field Site Visit')) {
      absentOrUnaccounted.push(`${emp.name} (${emp.emp_code})`)
    } else if (rowStatus === 'Late' || (row.check_in && String(row.check_in).slice(-5) > '10:05')) {
      lateAfter1005.push(`${emp.name} (checked in ${row.check_in || 'late'}${row.late_minutes ? `, +${row.late_minutes}m` : ''})`)
    } else if (row.checkin_mode === 'Field Site Visit Live GPS' || rowStatus === 'Field Visit' || rowStatus === 'Field Site Visit') {
      fieldCheckIn.push(`${emp.name} (${row.check_in || 'Field GPS'})`)
    } else {
      onTime.push(`${emp.name} (${row.check_in || '≤10:05'})`)
    }

    const lateCountAtt = q.val<number>(
      `SELECT COUNT(*) FROM attendance WHERE employee_id = ? AND att_date BETWEEN ? AND ? AND status = 'Late' AND deleted_at IS NULL`,
      emp.id, cutoff7d, today,
    ) ?? 0
    const lateCountEv = q.val<number>(
      `SELECT COUNT(*) FROM attendance_events WHERE employee_id = ? AND work_date BETWEEN ? AND ? AND (duty_status = 'Late Arrival' OR late_minutes > 0) AND COALESCE(field_review, '') <> 'Rejected' AND deleted_at IS NULL`,
      emp.id, cutoff7d, today,
    ) ?? 0
    const lateCount7d = Math.max(lateCountAtt, lateCountEv)
    if (lateCount7d >= 3) {
      continuousContemptors.push({ name: emp.name, lateCount7d })
    }
  }

  const waiting = waitingToday()
  const text = [
    `🕥 *SWK 10:30 AM ATTENDANCE REPORT (${today})*`,
    `Working Hours: ${shift.shiftName} | Grace Cutoff: *10:05 AM*`,
    `✅ *On-Time in Office (≤10:05 AM)* (${onTime.length}): ${onTime.join(', ') || 'None'}`,
    `📍 *Field Site-Visit Live GPS Check-In* (${fieldCheckIn.length}): ${fieldCheckIn.join(', ') || 'None'}`,
    `⚠️ *Late Arrivals (>10:05 AM)* (${lateAfter1005.length}): ${lateAfter1005.join(', ') || 'None'}`,
    ...(waiting.length ? [`⏳ *Waiting for approval, counted as not checked in* (${waiting.length}): ${waiting.join(', ')}. Open Check-ins to decide.`] : []),
    `❌ *Not Checked In by 10:30 AM* (${absentOrUnaccounted.length}): ${absentOrUnaccounted.join(', ') || 'None'}`,
    ...(continuousContemptors.length
      ? [`🚨 *REPEATEDLY LATE (3 or more times in 7 days)*: ${continuousContemptors.map(c => `${c.name} (${c.lateCount7d}x late)`).join(', ')} — Manager Mohammad Haseeb alerted to take report & guide.`]
      : ['👏 *Nobody repeatedly late* in the last 7 days.']),
  ].join('\n')

  notifyLeadership('10:30 AM attendance report: late and absent', text.replace(/\*/g, ''), '/check-ins', lateAfter1005.length || absentOrUnaccounted.length ? 'warn' : 'info', `att-1030-${today}`)
  for (const n of ownerNumbers()) {
    await sendWhatsApp(n, text, { origin: 'attendance_1030', name: 'Shabib Siraj' })
  }

  return {
    ok: true,
    date: today,
    shift,
    summary: {
      onTime,
      fieldCheckIn,
      lateAfter1005,
      late_after_1005: lateAfter1005,
      absentOrUnaccounted,
      onLeave,
      waiting,
      continuousContemptors,
    },
    text,
  }
}

/**
 * Daily DLD job. It used to insert six fixed sample transactions and a sample news item every morning, labelled as DLD
 * open data, so Market Pulse showed invented numbers. Real transactions now come in through the DLD Import page
 * (routes/dld.ts). This job only hides any sample rows left from before, so nothing invented is shown.
 */
export function syncDailyDldTransactionsAndNews(_ctx: Ctx = SYSTEM_CTX) {
  const retired = retireSampleDldRows()
  return { ok: true, date: todayStr(), insertedCount: 0, inserted_count: 0, retired_sample_rows: retired, message: 'DLD transactions are added by importing the DLD open-data file on the DLD Import page.' }
}

export default async function swkOpsRoutes(app: FastifyInstance) {
  const requireAdminOrHaseeb = (req: any) => {
    if (!canAccessSwkAdminLogic(req.user)) {
      throw new HttpError(403, 'Administration access is restricted until proper role access is granted by the Owner.')
    }
  }

  // ------------------------------------------------------------------ 1. Recycle Bin (Pending Owner Approval)
  app.get('/api/swk-ops/recycle-bin', async (req) => {
    requireAdminOrHaseeb(req)
    const items = q.all(`
      SELECT r.*, r.entity_key as entity, r.record_label as record_title, u1.email as requested_by_email, u2.name as decided_by_name
      FROM recycle_bin_requests r
      LEFT JOIN users u1 ON u1.id = r.requested_by
      LEFT JOIN users u2 ON u2.id = r.decided_by
      WHERE r.deleted_at IS NULL
      ORDER BY CASE WHEN r.status = 'Pending Owner Approval' THEN 0 ELSE 1 END, r.id DESC
      LIMIT 200
    `)
    const counts = {
      pending: items.filter((i: any) => i.status === 'Pending Owner Approval').length,
      approved: items.filter((i: any) => i.status === 'Approved & Permanently Deleted' || i.status === 'Approved & Deleted').length,
      rejected: items.filter((i: any) => i.status === 'Restored (Deletion Rejected)' || i.status === 'Rejected & Restored').length,
    }
    return { items, counts }
  })

  app.post('/api/swk-ops/recycle-bin/:id/decide', async (req) => {
    requireOwner(req)
    const binId = idOf((req.params as { id: string }).id)
    const body = (req.body ?? {}) as { decision?: 'approve' | 'reject'; owner_notes?: string }
    if (body.decision !== 'approve' && body.decision !== 'reject') {
      throw new HttpError(400, 'Specify decision as "approve" or "reject".')
    }
    const row = q.get<any>(`SELECT * FROM recycle_bin_requests WHERE id = ? AND deleted_at IS NULL`, binId)
    if (!row) throw new HttpError(404, 'Recycle Bin request not found')
    if (row.status !== 'Pending Owner Approval') throw new HttpError(400, `Request is already ${row.status}`)
    const actor = actorLabel(req)

    return tx(() => {
      const entityKey = row.entity_key || row.entity
      const recordTitle = row.record_label || row.record_title || `#${row.record_id}`
      if (body.decision === 'approve') {
        const def = getDef(entityKey)
        const targetExists = q.get(`SELECT id FROM ${def.key} WHERE id = ? AND deleted_at IS NULL`, Number(row.record_id))
        if (targetExists) {
          deleteRecord(def, Number(row.record_id), { ...req.ctx, auditReason: `${actor} approved Recycle Bin #${row.bin_no}: ${row.reason}`, recycleBin: false })
        }
        q.run(
          `UPDATE recycle_bin_requests SET status = 'Approved & Permanently Deleted', decided_by = ?, decided_at = ?, decision_notes = ?, updated_at = ? WHERE id = ?`,
          req.user!.id, nowIso(), body.owner_notes ?? `Approved by ${actor}`, nowIso(), row.id,
        )
        if (row.requested_by) {
          notify(row.requested_by, `Deletion Approved by Owner: ${recordTitle}`, `Bin ${row.bin_no} permanently deleted.`, `/recycle-bin`, 'info')
        }
        notifyLeadership(`Owner Approved Deletion: ${recordTitle}`, `${actor} approved permanent deletion of ${entityKey} #${row.record_id} (${row.bin_no}).`, '/recycle-bin', 'info')
        return { ok: true, status: 'Approved & Deleted', bin_status: 'Approved & Permanently Deleted', id: row.id }
      } else {
        q.run(
          `UPDATE recycle_bin_requests SET status = 'Restored (Deletion Rejected)', decided_by = ?, decided_at = ?, decision_notes = ?, updated_at = ? WHERE id = ?`,
          req.user!.id, nowIso(), body.owner_notes ?? `Rejected by ${actor} — record kept active`, nowIso(), row.id,
        )
        if (row.requested_by) {
          notify(row.requested_by, `Deletion Rejected by Owner: ${recordTitle}`, `Record remains active. Note: ${body.owner_notes ?? 'Retained'}`, `/e/${entityKey}/${row.record_id}`, 'warn')
        }
        notifyLeadership(`Owner Rejected Deletion: ${recordTitle}`, `${actor} rejected deletion of ${entityKey} #${row.record_id} (${row.bin_no}). Record stays active.`, `/e/${entityKey}/${row.record_id}`, 'info')
        return { ok: true, status: 'Rejected & Restored', bin_status: 'Restored (Deletion Rejected)', id: row.id }
      }
    })
  })

  // ------------------------------------------------------------------ 2. Deal Withdrawals & Client Refunds
  app.get('/api/swk-ops/withdrawals', async (req) => {
    requireAdminOrHaseeb(req)
    const items = q.all(`
      SELECT w.*, p.name as client_name, pr.title as property_title, j.job_no as job_no_ref, u.name as owner_approver_name
      FROM deal_withdrawals w
      LEFT JOIN parties p ON p.id = w.client_id
      LEFT JOIN properties pr ON pr.id = w.property_id
      LEFT JOIN jobs j ON j.id = w.job_id
      LEFT JOIN users u ON u.id = w.owner_approved_by
      WHERE w.deleted_at IS NULL
      ORDER BY w.id DESC
    `).map((w: any) => ({
      ...w,
      amount_paid_by_client: fromCents(w.amount_paid_by_client ?? 0),
      forfeited_or_deducted_amount: fromCents(w.forfeited_or_deducted_amount ?? 0),
      refundable_amount_to_client: fromCents(w.refundable_amount_to_client ?? 0),
    }))
    return { items }
  })

  app.post('/api/swk-ops/withdrawals', async (req) => {
    const body = (req.body ?? {}) as Record<string, any>
    const reasonText = String(body.situation_and_reason ?? body.reason_details ?? body.reason ?? '').trim()
    if (!reasonText || reasonText.length < 5) {
      throw new HttpError(400, 'Detailed withdrawal reason and agreed payment terms are required.')
    }
    const paid = Number(body.amount_paid_by_client ?? body.total_amount_paid ?? 0)
    if (!Number.isFinite(paid) || paid < 0) {
      throw new HttpError(400, 'amount_paid_by_client must be a finite non-negative amount.')
    }
    const withBy = String(body.withdrawing_party ?? body.withdrawn_by ?? 'Client / Buyer')
    let forfeitPct = Number(body.agreed_forfeiture_pct ?? 0)
    if (body.agreed_forfeiture_pct === undefined && body.forfeited_or_deducted_amount === undefined && body.forfeited_deduction_amount === undefined) {
      if (withBy.includes('Developer') || withBy.includes('Seller') || withBy.includes('Mortgage Rejection')) {
        forfeitPct = 0 // 100% full refund when developer/seller withdraws or mortgage contingency triggers
      } else {
        forfeitPct = 10 // Standard 10% earnest/booking forfeiture per agreed terms
      }
    }
    if (!Number.isFinite(forfeitPct) || forfeitPct < 0 || forfeitPct > 100) {
      throw new HttpError(400, 'agreed_forfeiture_pct must be between 0 and 100.')
    }
    const deduction = Number(body.forfeited_or_deducted_amount ?? body.forfeited_deduction_amount ?? Math.round(paid * (forfeitPct / 100) * 100) / 100)
    const refundable = Number(body.refundable_amount_to_client ?? body.refundable_to_client ?? body.refundable_amount ?? Math.max(0, Math.round((paid - deduction) * 100) / 100))
    if (!Number.isFinite(deduction) || deduction < 0 || (paid > 0 && deduction > paid)) {
      throw new HttpError(400, 'forfeited_or_deducted_amount must be between 0 and amount_paid_by_client.')
    }
    if (!Number.isFinite(refundable) || refundable < 0 || refundable > paid) {
      throw new HttpError(400, 'refundable_amount_to_client must be between 0 and amount_paid_by_client.')
    }
    if (paid > 0 && deduction + refundable > paid + 0.01) {
      throw new HttpError(400, 'Deduction plus refundable amount cannot exceed total amount paid by client.')
    }

    // Resolve property_id and client_id explicitly (from body or accessible job — never silently default to arbitrary record #1)
    let jobRec: any = null
    const jobId = body.job_id ? idOf(body.job_id) : null
    if (jobId) {
      jobRec = getRecord(getDef('jobs'), jobId, req.ctx, { children: false })
    }
    const rawPropId = body.property_id ?? jobRec?.property_id
    const rawClientId = body.client_id ?? body.customer_id ?? jobRec?.client_id
    if (!rawPropId || !Number.isInteger(Number(rawPropId)) || Number(rawPropId) <= 0) {
      throw new HttpError(400, 'A valid property_id is required to log a deal withdrawal.')
    }
    if (!rawClientId || !Number.isInteger(Number(rawClientId)) || Number(rawClientId) <= 0) {
      throw new HttpError(400, 'A valid client_id is required to log a deal withdrawal.')
    }
    const propId = Number(rawPropId)
    const clientId = Number(rawClientId)

    const rec = createRecord(getDef('deal_withdrawals'), {
      department_division: body.department_division || 'Sales of Off-Plan Projects',
      job_id: jobId,
      property_id: propId,
      client_id: clientId,
      withdrawing_party: ['Client / Buyer', 'Developer (Project Delay / Cancellation)', 'Seller / Landlord', 'Bank Mortgage Rejection (Subject-to-Finance Clause)', 'Mutual Termination'].includes(withBy) ? withBy : 'Client / Buyer',
      withdrawal_stage: ['EOI / Booking Form Stage', 'After Form F / MOU Signed (10% Deposit Held)', 'After SPA Signed / Oqood Registered', 'During Construction / Handover Delay', 'Before Ejari Registration'].includes(body.withdrawal_stage) ? body.withdrawal_stage : 'After Form F / MOU Signed (10% Deposit Held)',
      original_payment_mode: ['SWK Company Bank Account (AED/FX)', 'Developer DLD Escrow Account', 'Manager Cheque (Uncashed)', 'Post-Dated Cheques (PDC)', 'Worldwide Currency Exchange (Licensed UAE Exchange House)', 'UAE-Permitted Crypto / USDT (VARA-Licensed Gateway)'].includes(body.original_payment_mode) ? body.original_payment_mode : 'SWK Company Bank Account (AED/FX)',
      amount_paid_by_client: paid,
      forfeited_or_deducted_amount: deduction,
      refundable_amount_to_client: refundable,
      refund_settlement_channel: ['Return via SWK Company Bank Transfer', 'Developer Escrow Refund to Client', 'Return Original Uncashed Manager Cheque / PDC', 'Licensed UAE Exchange Refund', 'VARA-Regulated USDT / Crypto Refund to Verified Client Wallet', 'No Refund (100% Forfeited per Signed Contract Terms)'].includes(body.refund_settlement_channel) ? body.refund_settlement_channel : 'Return via SWK Company Bank Transfer',
      agreed_terms_at_payment: body.agreed_terms_at_payment || 'Standard UAE RERA / DLD payment & refund terms agreed at booking.',
      situation_and_reason: reasonText,
      status: 'Pending Manager Review',
    }, req.ctx)

    notifyLeadership(
      `Deal Withdrawal Logged: ${rec.withdrawal_no}`,
      `${withBy} withdrawal — Paid: AED ${paid.toLocaleString('en-US')}, Refundable: AED ${refundable.toLocaleString('en-US')}. Awaiting Manager review & Owner Shabib Siraj approval.`,
      `/withdrawals`,
      'warn',
    )
    return { ...rec, withdrawal: rec }
  })

  app.post('/api/swk-ops/withdrawals/:id/manager-review', async (req) => {
    if (!can(req.user, 'sales', 'approve') && !can(req.user, 'finance', 'approve') && !isAuthorizedOwner(req.user) && !canAccessSwkAdminLogic(req.user)) {
      throw new HttpError(403, 'Only Manager Mohammad Haseeb or Owner Shabib Siraj can submit a withdrawal review.')
    }
    const withdrawalId = idOf((req.params as { id: string }).id)
    const body = (req.body ?? {}) as { manager_recommendation?: string; deduction_forfeiture_amount?: number; refundable_to_client?: number }
    const row = q.get<any>(`SELECT * FROM deal_withdrawals WHERE id = ? AND deleted_at IS NULL`, withdrawalId)
    if (!row) throw new HttpError(404, 'Withdrawal record not found')
    if (row.status !== 'Pending Manager Review') {
      throw new HttpError(400, `Withdrawal ${row.withdrawal_no} is already "${row.status}" and cannot be re-submitted for manager review.`)
    }
    const paidAed = fromCents(row.amount_paid_by_client || 0)
    const curDed = fromCents(row.forfeited_or_deducted_amount || 0)
    const curRef = fromCents(row.refundable_amount_to_client || 0)
    let nextDed = curDed
    let nextRef = curRef
    if (body.deduction_forfeiture_amount !== undefined) {
      const d = Number(body.deduction_forfeiture_amount)
      if (!Number.isFinite(d) || d < 0 || (paidAed > 0 && d > paidAed)) throw new HttpError(400, 'Invalid deduction_forfeiture_amount')
      nextDed = d
      if (body.refundable_to_client === undefined && paidAed > 0) nextRef = Math.max(0, Math.round((paidAed - d) * 100) / 100)
    }
    if (body.refundable_to_client !== undefined) {
      const r = Number(body.refundable_to_client)
      if (!Number.isFinite(r) || r < 0 || r > paidAed) throw new HttpError(400, 'Invalid refundable_to_client')
      nextRef = r
    }
    if (paidAed > 0 && nextDed + nextRef > paidAed + 0.01) {
      throw new HttpError(400, `Deduction (${nextDed}) + refundable (${nextRef}) cannot exceed paid amount (${paidAed})`)
    }
    const actor = actorLabel(req)
    const rec = updateRecord(getDef('deal_withdrawals'), row.id, {
      notes: body.manager_recommendation || `Reviewed by ${actor} — recommended for Owner final approval per payment terms.`,
      manager_reviewed_by: req.user!.id,
      manager_reviewed_at: nowIso(),
      ...(body.deduction_forfeiture_amount !== undefined ? { forfeited_or_deducted_amount: nextDed } : {}),
      ...(body.refundable_to_client !== undefined || (body.deduction_forfeiture_amount !== undefined && paidAed > 0) ? { refundable_amount_to_client: nextRef } : {}),
      status: 'Pending Owner (Shabib Siraj) Approval',
    }, { ...req.ctx, system: true, auditReason: body.manager_recommendation || 'Manager review of deal withdrawal' })

    notifyLeadership(
      `Withdrawal Awaiting Owner Approval: ${row.withdrawal_no}`,
      `${actor} reviewed ${row.withdrawal_no}. Ready for Owner final decision.`,
      `/withdrawals`,
      'warn',
    )
    return { ...rec, status: 'Pending Owner Approval', entity_status: rec.status }
  })

  app.post('/api/swk-ops/withdrawals/:id/owner-approve', async (req) => {
    requireOwner(req)
    const withdrawalId = idOf((req.params as { id: string }).id)
    const body = (req.body ?? {}) as { decision?: 'approve' | 'refund_paid' | 'reject'; refund_reference?: string; owner_approval_notes?: string; notes?: string; refundable_to_client?: number; deduction_forfeiture_amount?: number }
    const row = q.get<any>(`SELECT * FROM deal_withdrawals WHERE id = ? AND deleted_at IS NULL`, withdrawalId)
    if (!row) throw new HttpError(404, 'Withdrawal record not found')
    if (row.status === 'Rejected' || row.status === 'Refund Executed & Reconciled') {
      throw new HttpError(400, `Withdrawal ${row.withdrawal_no} is already finalized as "${row.status}".`)
    }
    const nextStatus = body.decision === 'reject'
      ? 'Rejected'
      : (body.decision === 'refund_paid' || body.refund_reference)
        ? 'Refund Executed & Reconciled'
        : 'Approved by Owner – Ready for Refund'
    if (row.status === 'Approved by Owner – Ready for Refund' && nextStatus === 'Approved by Owner – Ready for Refund') {
      throw new HttpError(400, `Withdrawal ${row.withdrawal_no} is already approved and ready for refund.`)
    }
    // The Manager reviews first: the Owner decides only once the withdrawal has reached the Owner stage,
    // and a refund can be recorded only after the Owner has approved it.
    if (nextStatus === 'Refund Executed & Reconciled') {
      if (row.status !== 'Approved by Owner – Ready for Refund' && row.status !== OWNER_WITHDRAWAL_STATUS) {
        throw new HttpError(400, `Withdrawal ${row.withdrawal_no} is "${row.status}". It must be approved by the Owner before the refund is recorded.`)
      }
    } else if (row.status !== OWNER_WITHDRAWAL_STATUS) {
      throw new HttpError(400, `Withdrawal ${row.withdrawal_no} is "${row.status}". The Operations Manager must review it before the Owner decides.`)
    }
    if (nextStatus === 'Rejected' && !String(body.notes || body.owner_approval_notes || '').trim()) {
      throw new HttpError(400, 'Give a reason when rejecting a withdrawal, so the team and client know why.')
    }
    const paidAed = fromCents(row.amount_paid_by_client || 0)
    const curDed = fromCents(row.forfeited_or_deducted_amount || 0)
    const curRef = fromCents(row.refundable_amount_to_client || 0)
    let nextDed = curDed
    let nextRef = curRef
    if (body.deduction_forfeiture_amount !== undefined) {
      const d = Number(body.deduction_forfeiture_amount)
      if (!Number.isFinite(d) || d < 0 || (paidAed > 0 && d > paidAed)) throw new HttpError(400, 'Invalid deduction_forfeiture_amount')
      nextDed = d
      if (body.refundable_to_client === undefined && paidAed > 0) nextRef = Math.max(0, Math.round((paidAed - d) * 100) / 100)
    }
    if (body.refundable_to_client !== undefined) {
      const r = Number(body.refundable_to_client)
      if (!Number.isFinite(r) || r < 0 || r > paidAed) throw new HttpError(400, 'Invalid refundable_to_client')
      nextRef = r
    }
    if (paidAed > 0 && nextDed + nextRef > paidAed + 0.01) {
      throw new HttpError(400, `Deduction (${nextDed}) + refundable (${nextRef}) cannot exceed paid amount (${paidAed})`)
    }
    const actor = actorLabel(req)
    const rec = updateRecord(getDef('deal_withdrawals'), row.id, {
      status: nextStatus,
      owner_approved_by: req.user!.id,
      owner_approved_at: nowIso(),
      ...(body.refund_reference ? { refund_bank_reference: body.refund_reference } : {}),
      ...(body.refundable_to_client !== undefined || (body.deduction_forfeiture_amount !== undefined && paidAed > 0) ? { refundable_amount_to_client: nextRef } : {}),
      ...(body.deduction_forfeiture_amount !== undefined ? { forfeited_or_deducted_amount: nextDed } : {}),
      ...(body.notes || body.owner_approval_notes ? { notes: body.notes || body.owner_approval_notes } : {}),
    }, { ...req.ctx, system: true, auditReason: `${actor} decision (${nextStatus}) on withdrawal ${row.withdrawal_no}` })

    if (nextStatus !== 'Rejected' && row.job_id) {
      const existingJob = q.get<{ notes: string | null }>(`SELECT notes FROM jobs WHERE id = ? AND deleted_at IS NULL`, row.job_id)
      const noteLine = `Deal Withdrawal ${row.withdrawal_no}: ${row.situation_and_reason}`
      const mergedNotes = existingJob?.notes ? `${existingJob.notes}\n${noteLine}` : noteLine
      q.run(`UPDATE jobs SET job_status = 'Cancelled', notes = ?, updated_at = ? WHERE id = ?`, mergedNotes, nowIso(), row.job_id)
    }
    notifyLeadership(`Owner ${nextStatus}: ${row.withdrawal_no}`, `${actor} marked withdrawal ${row.withdrawal_no} as ${nextStatus}.`, `/withdrawals`, 'info')
    return { ...rec, status: body.refund_reference ? 'Refund Paid & Closed' : nextStatus, entity_status: nextStatus }
  })

  // ------------------------------------------------------------------ 3. Manager Administrative Decision Requests (Haseeb -> Shabib)
  app.get('/api/swk-ops/admin-decisions', async (req) => {
    requireAdminOrHaseeb(req)
    const items = q.all(`
      SELECT a.*, u1.name as requested_by_name, u2.name as decided_by_name
      FROM approval_requests a
      LEFT JOIN users u1 ON u1.id = a.requested_by
      LEFT JOIN users u2 ON u2.id = a.decided_by
      ORDER BY CASE WHEN a.status = 'Pending' THEN 0 ELSE 1 END, a.id DESC
    `)
    return { items }
  })

  app.post('/api/swk-ops/admin-decisions', async (req) => {
    requireAdminOrHaseeb(req)
    const body = (req.body ?? {}) as { subject?: string; category?: string; decision_type?: string; reason?: string; justification?: string; amount?: number; entity?: string; record_id?: number }
    const reasonText = body.reason || body.justification
    if (!body.subject || !reasonText) throw new HttpError(400, 'Subject and detailed reasoning are required for Owner approval.')
    const cat = body.category || body.decision_type || 'Administrative Decision'
    const recId = body.record_id || (Date.now() % 100000000)
    const amtNum = body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== '' ? Number(body.amount) : NaN
    const amtLabel = Number.isFinite(amtNum) && amtNum > 0 ? ` (AED ${amtNum.toLocaleString('en-US')})` : ''
    const id = q.insert(
      `INSERT INTO approval_requests (entity, record_id, requested_by, requested_at, status, reason) VALUES (?, ?, ?, ?, 'Pending', ?)`,
      body.entity || 'admin_decision',
      recId,
      req.user!.id,
      nowIso(),
      `[${cat}] ${body.subject} — ${reasonText}${amtLabel}`,
    )
    notifyLeadership(
      `Admin Decision Requested by ${req.user!.name}`,
      `${body.subject}: ${reasonText} — Awaiting Owner approval.`,
      `/recycle-bin`,
      'warn',
    )
    const approval = q.get(`SELECT * FROM approval_requests WHERE id = ?`, id)
    return { ...approval, approval }
  })

  app.post('/api/swk-ops/admin-decisions/:id/owner-decide', async (req) => {
    requireOwner(req)
    const decisionId = idOf((req.params as { id: string }).id)
    const body = (req.body ?? {}) as { decision?: 'Approved' | 'Rejected' | 'approve' | 'reject'; comment?: string; notes?: string }
    const normalized = (body.decision === 'approve' || body.decision === 'Approved')
      ? 'Approved'
      : (body.decision === 'reject' || body.decision === 'Rejected')
        ? 'Rejected'
        : null
    if (!normalized) throw new HttpError(400, 'Decision must be Approved or Rejected')
    const row = q.get<any>(`SELECT * FROM approval_requests WHERE id = ?`, decisionId)
    if (!row) throw new HttpError(404, 'Decision request not found')
    if (row.status !== 'Pending') throw new HttpError(400, `Decision request is already ${row.status}`)
    const actor = actorLabel(req)
    const commentText = body.comment ?? body.notes ?? `${normalized} by ${actor}`
    q.run(
      `UPDATE approval_requests SET status = ?, decided_by = ?, decided_at = ?, reason = ? WHERE id = ?`,
      normalized, req.user!.id, nowIso(), `${row.reason} | Owner Note: ${commentText}`, row.id,
    )
    if (row.requested_by) {
      notify(row.requested_by, `Owner ${normalized} Admin Decision`, `${row.reason} — ${commentText}`, `/recycle-bin`, normalized === 'Approved' ? 'info' : 'warn')
    }
    return { ok: true, id: row.id, status: normalized }
  })

  // ------------------------------------------------------------------ 4. Bayut & Dubizzle Portal Syndication + 3rd-Party A2A Match
  // No Bayut/Dubizzle/Property Finder API or XML feed is wired up yet: say so instead of showing a fake "Live" status.
  const NO_FEED = 'No live feed connected: publish manually on the portal, then record it here'
  app.get('/api/swk-ops/portals/status', async (req) => {
    need(req, 'properties', 'view')
    const props = q.all(`
      SELECT id, property_no as prop_code, title, department_division, COALESCE(sub_community, building_name, address, '') as community,
             CASE WHEN department_division = 'Leasing' THEN 'Rent' ELSE 'Sale' END as purpose,
             status, rera_permit_no as trakheesi_permit, syndicate_bayut as portal_bayut, syndicate_dubizzle as portal_dubizzle, syndicate_pf as portal_pf,
             inventory_source_type as inventory_source, is_third_party_agent as is_a2a_listing,
             external_agency_name as third_party_agency_name, external_agent_name as third_party_agent_name,
             a2a_commission_split_pct as third_party_commission_pct, price as list_price, rent_annual as annual_rent
      FROM properties WHERE deleted_at IS NULL ORDER BY id DESC
    `)
    const logs = q.all(`SELECT * FROM portal_syndication_logs ORDER BY id DESC LIMIT 30`)
    const leadsBySource = q.all(`SELECT source, COUNT(*) as count FROM leads WHERE deleted_at IS NULL GROUP BY source ORDER BY count DESC`)
    return {
      portals: [
        { key: 'bayut', name: 'Bayut UAE', activeListings: props.filter((p: any) => p.portal_bayut).length, account: 'SWK Properties LLC — Bayut Pro Agency #BRN-SWK', status: NO_FEED },
        { key: 'dubizzle', name: 'Dubizzle Property', activeListings: props.filter((p: any) => p.portal_dubizzle).length, account: 'SWK Properties LLC — Dubizzle Verified Agency', status: NO_FEED },
        { key: 'pf', name: 'Property Finder UAE', activeListings: props.filter((p: any) => p.portal_pf).length, account: 'SWK Properties LLC — PF Enterprise', status: NO_FEED },
      ],
      byDepartment: {
        offplan: props.filter((p: any) => p.department_division === 'Sales of Off-Plan Projects').length,
        secondary: props.filter((p: any) => p.department_division === 'Secondary Projects').length,
        leasing: props.filter((p: any) => p.department_division === 'Leasing').length,
        a2aCount: props.filter((p: any) => p.is_a2a_listing || p.inventory_source === '3rd-Party Agent (A2A)').length,
      },
      leadsBySource,
      recentLogs: logs,
    }
  })

  // Records a publish REQUEST for every listing flagged for a portal. Nothing is sent: a person publishes on the portal and then enters the real ad reference.
  app.post('/api/swk-ops/portals/sync', async (req) => {
    need(req, 'properties', 'edit')
    const body = (req.body ?? {}) as { portal?: string; department_division?: string }
    const portalName = body.portal || 'Bayut & Dubizzle'
    const publishable = q.all(`SELECT id, department_division, syndicate_bayut, syndicate_dubizzle, syndicate_pf FROM properties WHERE deleted_at IS NULL AND status IN ('Available','Off-Plan','Under Offer') AND (syndicate_bayut = 1 OR syndicate_dubizzle = 1 OR syndicate_pf = 1)`)
    let requested = 0
    for (const p of publishable) {
      q.run(
        `INSERT INTO portal_syndication_logs (portal_name, property_id, department_division, action, feed_status, external_listing_ref, synced_by, synced_at) VALUES (?, ?, ?, 'PUBLISH_REQUEST', 'Pending manual publish', NULL, ?, ?)`,
        portalName, p.id, p.department_division || body.department_division || 'Secondary Projects', req.user?.id ?? null, nowIso(),
      )
      requested++
    }
    notifyLeadership(`Portal publish requests logged`, `${requested} listings need manual publishing on ${portalName}. No automatic feed is connected.`, `/pipeline`, 'info')
    return { ok: true, portal: portalName, requested, automatic: false, syncedAt: nowIso() }
  })

  app.get('/api/swk-ops/a2a-match', async (req) => {
    need(req, 'properties', 'view')
    const qParams = (req.query ?? {}) as { department_division?: string; community?: string; bedrooms?: string; max_budget?: string; only_a2a?: string }
    const { rows: scopedProps } = listRecords(getDef('properties'), { page: 1, pageSize: 200, sort: 'id', dir: 'desc' }, req.ctx)
    const sorted = [...scopedProps].sort(
      (a: any, b: any) => (b.is_third_party_agent ? 1 : 0) - (a.is_third_party_agent ? 1 : 0) || Number(b.id) - Number(a.id),
    )
    const filtered = sorted.filter((p: any) => {
      const community = String(p.sub_community || p.building_name || p.address || '')
      const purpose = p.department_division === 'Leasing' ? 'Rent' : 'Sale'
      const isA2A = Boolean(p.is_third_party_agent || p.inventory_source_type === '3rd-Party Agent (A2A)')
      if (qParams.department_division && p.department_division !== qParams.department_division) return false
      if (qParams.community && !community.toLowerCase().includes(qParams.community.toLowerCase())) return false
      if (qParams.bedrooms && Number(p.bedrooms) !== Number(qParams.bedrooms)) return false
      if (qParams.only_a2a === '1' && !isA2A) return false
      if (qParams.max_budget) {
        const budgetAed = Number(qParams.max_budget)
        if (Number.isFinite(budgetAed)) {
          const valAed = purpose === 'Rent' ? Number(p.rent_annual || 0) : Number(p.price || 0)
          if (valAed > 0 && valAed > budgetAed) return false
        }
      }
      return true
    }).slice(0, 100).map((p: any) => {
      const community = String(p.sub_community || p.building_name || p.address || '')
      const purpose = p.department_division === 'Leasing' ? 'Rent' : 'Sale'
      const listPriceAed = Number(p.price || 0)
      const annualRentAed = Number(p.rent_annual || 0)
      const baseValue = purpose === 'Rent' ? annualRentAed : listPriceAed
      const grossCommPct = purpose === 'Rent' ? 5 : 2
      const grossComm = Math.round(baseValue * (grossCommPct / 100))
      const isA2A = Boolean(p.is_third_party_agent || p.inventory_source_type === '3rd-Party Agent (A2A)')
      const a2aSharePct = isA2A ? Number(p.a2a_commission_split_pct || 50) : 0
      const thirdPartyPayout = Math.round(grossComm * (a2aSharePct / 100))
      const swkNetPool = grossComm - thirdPartyPayout
      const swkCompanyShare50 = Math.round(swkNetPool * 0.5)
      const advisorShare50 = swkNetPool - swkCompanyShare50
      return {
        id: p.id,
        property_no: p.property_no,
        prop_code: p.property_no,
        title: p.title,
        department_division: p.department_division,
        community,
        building_name: p.building_name ?? null,
        address: p.address ?? null,
        property_type: p.property_type ?? null,
        bedrooms: p.bedrooms ?? null,
        bathrooms: p.bathrooms ?? null,
        area_sqft: p.area_sqft ?? null,
        status: p.status ?? null,
        purpose,
        inventory_source: p.inventory_source_type ?? null,
        is_a2a_listing: isA2A,
        third_party_agency_name: p.external_agency_name ?? null,
        third_party_agent_name: p.external_agent_name ?? null,
        third_party_commission_pct: p.a2a_commission_split_pct ?? null,
        list_price: toCents(listPriceAed),
        annual_rent: toCents(annualRentAed),
        list_price_aed: listPriceAed,
        annual_rent_aed: annualRentAed,
        commissionPreview: {
          grossCommissionAed: grossComm,
          isA2A,
          a2aPartnerSharePct: a2aSharePct,
          thirdPartyAgentPayoutAed: thirdPartyPayout,
          swkNetPoolAed: swkNetPool,
          swkCompany50PctAed: swkCompanyShare50,
          salesAdvisor50PctAed: advisorShare50,
        },
      }
    })
    return { items: filtered, a2a_brokers: filtered, total: filtered.length }
  })

  // ------------------------------------------------------------------ 5. Market Pulse, Daily DLD Sync, News & Site-Visit Area Companion
  app.get('/api/swk-ops/market-pulse', async (req) => {
    if (!req.user || req.user.party_id) throw new HttpError(403, 'Staff only')
    const dldRows = q.all(`SELECT * FROM dld_market_transactions WHERE deleted_at IS NULL ORDER BY txn_date DESC, id DESC LIMIT 60`).map((r: any) => ({
      ...r,
      trans_date: r.txn_date,
      project_name: r.building_or_project,
      procedure_name: r.procedure_type,
      actual_worth: fromCents(r.transacted_value_aed),
      price_per_sqft: fromCents(r.price_per_sqft_aed),
      meter_sale_price: Math.round(fromCents(r.price_per_sqft_aed) * 10.764),
    }))
    const newsRows = q.all(`SELECT * FROM real_estate_news WHERE deleted_at IS NULL ORDER BY published_at DESC, id DESC LIMIT 30`).map((n: any) => ({
      ...n,
      published_date: n.published_at ? dubaiTime(String(n.published_at)).slice(0, 10) : '',
      client_pitch_talking_point: n.client_pitch_takeaway,
    }))
    return {
      areas: DUBAI_AREAS_24,
      communities: DUBAI_AREAS_24,
      dldTransactions: dldRows,
      dld_transactions: dldRows,
      news: newsRows,
      mortgageBanks: UAE_MORTGAGE_BANKS,
      mortgage_rates: UAE_MORTGAGE_BANKS,
      lastUpdated: nowIso(),
    }
  })

  app.post('/api/swk-ops/dld-sync', async (req) => {
    requireAdminOrHaseeb(req)
    const res = syncDailyDldTransactionsAndNews(req.ctx)
    return res
  })

  app.get('/api/swk-ops/area-companion/:code', async (req) => {
    if (!req.user || req.user.party_id) throw new HttpError(403, 'Staff only')
    const { code } = req.params as { code: string }
    const qKey = String(code || '').toUpperCase().trim()
    const area = DUBAI_AREAS_24.find(
      a => a.code === qKey || a.ticker.toUpperCase() === qKey || a.slug.toUpperCase() === qKey || a.name.toUpperCase() === qKey || a.name.toUpperCase().includes(qKey),
    ) ?? DUBAI_AREAS_24[0]

    const areaPattern = `%${escLike(area.name.toUpperCase())}%`
    const dldInArea = q.all(
      `SELECT * FROM dld_market_transactions WHERE deleted_at IS NULL AND (community_code = ? OR UPPER(area_name) LIKE ? ESCAPE '\\') ORDER BY txn_date DESC, id DESC LIMIT 15`,
      area.code, areaPattern,
    ).map((r: any) => ({
      ...r,
      trans_date: r.txn_date,
      project_name: r.building_or_project,
      procedure_name: r.procedure_type,
      actual_worth: fromCents(r.transacted_value_aed),
      price_per_sqft: fromCents(r.price_per_sqft_aed),
    }))

    const areaNews = q.all(
      `SELECT * FROM real_estate_news WHERE deleted_at IS NULL AND (UPPER(COALESCE(area_name, '')) LIKE ? ESCAPE '\\' OR UPPER(COALESCE(headline, '')) LIKE ? ESCAPE '\\') ORDER BY published_at DESC, id DESC LIMIT 10`,
      areaPattern, areaPattern,
    )

    // Gate active SWK property inventory strictly on properties:view (restricted staff and non-property roles get [])
    const swkUnitsInArea = can(req.user, 'properties', 'view')
      ? listRecords(getDef('properties'), { page: 1, pageSize: 12, q: area.name, sort: 'id', dir: 'desc' }, req.ctx).rows.map((p: any) => ({
          id: p.id,
          prop_code: p.property_no,
          title: p.title,
          department_division: p.department_division,
          property_type: p.property_type,
          bedrooms: p.bedrooms,
          area_sqft: p.area_sqft,
          list_price: Number(p.price || 0),
          annual_rent: Number(p.rent_annual || 0),
          status: p.status,
          inventory_source: p.inventory_source_type,
          is_a2a_listing: Boolean(p.is_third_party_agent),
          third_party_agency_name: p.external_agency_name,
        }))
      : []

    return {
      area,
      stock_card: {
        ticker: `DLD:${area.code === 'MARN' || area.code === 'DMAR' ? 'MARINA' : area.code}`,
        price_sqft: area.ppsf,
        yoy_change_pct: area.yoyPct,
        gross_yield_pct: area.yieldPct,
      },
      companion: {
        future_15yr_outlook: area.future15YearOutlook,
        closing_keywords: area.closingKeywords,
        pitch_phrases: area.fieldVisitPitchScript,
        nearby: area.nearby,
        ongoing_projects: area.ongoingProjects,
      },
      dldTransactions: dldInArea,
      news: areaNews,
      availableInventory: swkUnitsInArea,
      mortgageRates: UAE_MORTGAGE_BANKS.slice(0, 3),
    }
  })

  // ------------------------------------------------------------------ 6. Owner WhatsApp Morning Briefing & 10:30 AM Attendance Report
  app.post('/api/swk-ops/briefings/morning', async (req) => {
    requireAdminOrHaseeb(req)
    return await sendOwnerMorningBriefing()
  })

  app.post('/api/swk-ops/briefings/attendance-1030', async (req) => {
    requireAdminOrHaseeb(req)
    const reportRes = await sendOwner1030AttendanceReport()
    return reportRes
  })

  // ------------------------------------------------------------------ 7. Standalone Reception QR Check-In Endpoints
  const officeGps = () => ({
    name: String(getSetting('office_gps_name') || 'SWK Properties HQ'),
    lat: Number(getSetting('office_gps_lat') ?? 25.2131),
    lng: Number(getSetting('office_gps_lng') ?? 55.2768),
    radius: Number(getSetting('office_gps_radius_m') ?? 200) || 200,
    max_accuracy_m: Number(getSetting('gps_max_accuracy_m') ?? 150) || 150,
    enforce_gps: Boolean(getSetting('office_gps_enforce') ?? false),
    qr_mode: qrMode(),
    qr_step_s: Number(getSetting('qr_step_seconds') ?? 20) || 20,
    require_live_camera: Boolean(getSetting('qr_require_live_camera') ?? true),
  })

  const getWifiCfg = (ip: string) => {
    const networks = officeNetworks(), here = officeNetworkFor(ip), gps = officeGps()
    return {
      ssid: here?.name || officeWifiName(),
      networks,
      detected_client_ip: ip,
      ip_matches_office: !!here,
      office_ip_locked: networks.length > 0,
      office_gps_set: Number.isFinite(gps.lat) && Number.isFinite(gps.lng),
      office_gps_name: gps.name,
      office_gps_lat: gps.lat,
      office_gps_lng: gps.lng,
      office_gps_radius_m: gps.radius,
      gps_max_accuracy_m: gps.max_accuracy_m,
      office_gps_enforce: gps.enforce_gps,
      qr_mode: gps.qr_mode,
      qr_step_s: gps.qr_step_s,
      qr_require_live_camera: gps.require_live_camera,
    }
  }
  // Only the Owner and the Admin see and accept the networks that staff tried.
  const wifiSetup = (req: any) => ({ ...getWifiCfg(clientIp(req)), office_gps: officeGps(), can_change: canSetOfficeNetwork(req.user), suggestions: canSetOfficeNetwork(req.user) ? networkSuggestions() : [] })

  // Signed-out pages need only the network status: a fixed list, so a new setting never becomes public by accident.
  const publicWifi = (cfg: ReturnType<typeof getWifiCfg>) => ({
    ssid: cfg.ssid,
    detected_client_ip: cfg.detected_client_ip,
    ip_matches_office: cfg.ip_matches_office,
    office_ip_locked: cfg.office_ip_locked,
    qr_mode: cfg.qr_mode,
    qr_step_s: cfg.qr_step_s,
    qr_require_live_camera: cfg.qr_require_live_camera,
  })
  app.get('/api/public/reception-qr/current', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => ({
    standalone: true,
    requires_login: false,
    office_wifi: publicWifi(getWifiCfg(clientIp(req))),
    shift_info: computeDubaiShiftInfo(new Date()),
  }))

  app.get('/api/public/reception-qr/wifi-config', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => publicWifi(getWifiCfg(clientIp(req))))

  const saveWifiConfig = async (req: any) => {
    if (!canSetOfficeNetwork(req.user)) throw new HttpError(403, 'Only the Owner or the Admin can choose the office Wi-Fi.')
    const b = (req.body ?? {}) as Record<string, any>
    const name = String(b.name ?? b.office_wifi_ssid ?? '')
    if (b.clear_ips) b.office_wifi_public_ips = ''
    if (b.lock_current_ip) acceptNetwork(req.user, clientIp(req), name, !!b.keep)
    if (b.accept_network) {
      const network = String(b.accept_network)
      if (![...officeNetworks(), ...networkSuggestions()].some(n => n.network === network)) throw new HttpError(404, 'This network is no longer on the list. Reload the page.')
      acceptNetwork(req.user, network, name, !!b.keep)
    }
    if (b.remove_network) removeNetwork(req.user, String(b.remove_network))
    const cleanPatch: Record<string, any> = {}
    if (b.use_current_gps && Number.isFinite(Number(b.gps_lat)) && Number.isFinite(Number(b.gps_lng))) {
      cleanPatch.office_gps_lat = String(Number(b.gps_lat)); cleanPatch.office_gps_lng = String(Number(b.gps_lng))
    }
    for (const k of ['office_gps_name', 'office_gps_lat', 'office_gps_lng', 'office_gps_radius_m', 'office_gps_enforce', 'gps_max_accuracy_m', 'qr_step_seconds', 'qr_require_live_camera', 'office_wifi_ssid', 'office_wifi_public_ips']) {
      if (b[k] !== undefined) cleanPatch[k] = b[k]
    }
    if (cleanPatch.qr_step_seconds !== undefined) {
      const v = Number(cleanPatch.qr_step_seconds)
      if (!Number.isFinite(v) || v < 10 || v > 300) throw new HttpError(400, 'qr_step_seconds must be between 10 and 300')
      cleanPatch.qr_step_seconds = Math.round(v)
    }
    if (cleanPatch.office_gps_radius_m !== undefined) {
      const v = Number(cleanPatch.office_gps_radius_m)
      if (!Number.isFinite(v) || v < 20 || v > 5000) throw new HttpError(400, 'office_gps_radius_m must be between 20 and 5000')
      cleanPatch.office_gps_radius_m = Math.round(v)
    }
    if (cleanPatch.gps_max_accuracy_m !== undefined) {
      const v = Number(cleanPatch.gps_max_accuracy_m)
      if (!Number.isFinite(v) || v < 10 || v > 1000) throw new HttpError(400, 'gps_max_accuracy_m must be between 10 and 1000')
      cleanPatch.gps_max_accuracy_m = Math.round(v)
    }
    setSettings(cleanPatch)
    return wifiSetup(req)
  }
  for (const url of ['/api/swk-ops/attendance-setup', '/api/v1/attendance/office-wifi']) app.post(url, saveWifiConfig)
  // ---- rotating QR for the reception screen: Owner, Admin, Manager Haseeb, and Office Admin (only from the office network once it is locked)
  app.get('/api/swk-ops/reception-token', async (req, reply) => {
    reply.header('cache-control', 'no-store')
    if (!canPrintReceptionQr(req.user)) throw new HttpError(403, 'Only the Owner, Admin, Manager Haseeb, or Office Admin can open the reception code screen.')
    const cfg = getWifiCfg(clientIp(req))
    if (cfg.office_ip_locked && !cfg.ip_matches_office) throw new HttpError(403, `Open the reception screen on the office network (${cfg.ssid}).`)
    return currentQrToken()
  })
  // Owner/Admin/Manager/Office Admin: regenerate fixed code or switch between fixed and 20-second rotating code
  app.post('/api/swk-ops/reception-token/regenerate', async (req, reply) => {
    reply.header('cache-control', 'no-store')
    if (!canPrintReceptionQr(req.user)) throw new HttpError(403, 'Only the Owner, Admin, Manager, or Office Admin can change the reception code.')
    regenerateFixedQr()
    return currentQrToken()
  })
  app.post('/api/swk-ops/reception-token/mode', async (req, reply) => {
    reply.header('cache-control', 'no-store')
    if (!canPrintReceptionQr(req.user)) throw new HttpError(403, 'Only the Owner, Admin, Manager, or Office Admin can change the reception code.')
    const mode = String((req.body as any)?.mode || '')
    if (mode !== 'fixed' && mode !== 'rotating') throw new HttpError(400, 'mode must be fixed or rotating')
    setQrMode(mode)
    return currentQrToken()
  })
  const attendanceControl = (req: any) => {
    const day = String((req.query as any)?.day || '')
    return {
      ...checkInBoard(req.user, /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : todayStr()),
      devices: q.all(`SELECT d.id, d.user_id, u.name, d.label, d.device_id, d.status, d.platform, d.app_version, d.revoked_at, d.revoked_reason, d.first_seen, d.last_seen, d.checkin_since FROM staff_devices d JOIN users u ON u.id = d.user_id ORDER BY (d.checkin_since IS NULL), d.last_seen DESC LIMIT 100`),
      can_set_wifi: canSetOfficeNetwork(req.user),
    }
  }
  app.get('/api/swk-ops/attendance-control', async (req) => {
    if (!isElevatedCanonicalEmail(req.user?.email)) throw new HttpError(403, 'Only the Owner, Admin, or Manager can review attendance control.')
    return attendanceControl(req)
  })
  app.post('/api/swk-ops/attendance-control/device/:id', async (req) => {
    if (!isElevatedCanonicalEmail(req.user?.email)) throw new HttpError(403, 'Only the Owner, Admin, or Manager can approve devices.')
    const id = idOf((req.params as any).id)
    const dev = q.get<{ id: number; user_id: number; device_id: string }>(`SELECT id, user_id, device_id FROM staff_devices WHERE id = ?`, id)
    if (!dev) throw new HttpError(404, 'Device not found')
    const b = (req.body ?? {}) as any
    const approve = !!b.approve
    if (!approve && isOwnerSwkUser(loadUser(dev.user_id)) && !isAuthorizedOwner(req.user)) {
      throw new HttpError(403, 'Only the Owner can block an Owner device.')
    }
    decidePhone(req.user!, dev.id, approve)
    if (!approve) tx(() => {
        const reason = typeof b.reason === 'string' && b.reason.trim() ? b.reason.trim().slice(0, 240) : 'Blocked via Attendance Control'
        q.run(
          `UPDATE staff_devices SET status = 'Blocked', decided_by = ?, revoked_at = ?, revoked_reason = ?, checkin_since = NULL, checkin_asked_at = NULL WHERE id = ?`,
          req.user!.id,
          nowIso(),
          reason,
          dev.id,
        )
        destroyDeviceSessions(dev.device_id)
        q.run(`UPDATE push_subscriptions SET active = 0 WHERE device_id = ?`, dev.device_id)
    })
    return attendanceControl(req)
  })
  app.post('/api/swk-ops/attendance-control/field/:id', async (req) => {
    if (!isElevatedCanonicalEmail(req.user?.email)) throw new HttpError(403, 'Only the Owner, Admin, or Manager can approve field check-ins.')
    const b = (req.body ?? {}) as any
    decideCheckIn(req.user!, idOf((req.params as any).id), { approve: !!b.approve, time_agreed: !!b.time_agreed, reason: b.reason })
    return attendanceControl(req)
  })
  app.get('/api/swk-ops/attendance-setup', async (req) => {
    if (!canPrintReceptionQr(req.user)) throw new HttpError(403, 'Only the Owner, Admin, Manager, or Office Admin can view attendance setup.')
    return wifiSetup(req)
  })

  // One-time challenge the phone must sign, so a check-in cannot be replayed or made up by hand.
  app.get('/api/public/reception-qr/challenge', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => ({ challenge: newChallenge(clientIp(req)) }))

  // What the next check-in photo must show, for the website and the app.
  for (const url of ['/api/public/reception-qr/photo-task', '/api/v1/attendance/photo-task']) app.get(url, { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (_req, reply) => { reply.header('cache-control', 'no-store'); return newPhotoTask() })
  for (const url of ['/api/attendance/checkin-photo/:id', '/api/v1/attendance/checkin-photo/:id']) app.get(url, async (req, reply) => {
    const f = await openStored(checkinPhoto(req.user!, idOf((req.params as any).id)))
    if (!f) throw new HttpError(404, 'No photo for this check-in')
    return reply.header('cache-control', 'private, max-age=86400').header('x-content-type-options', 'nosniff').type('image/jpeg').send(f)
  })

  const phoneLabel = (req: any) => String((req.body as any)?.device_name || req.headers?.['user-agent'] || 'Phone').slice(0, 160)
  const webPhone = (req: any, payload: string) => {
    const b = req.body as any, ip = clientIp(req)
    return { ip, deviceId: verifyDeviceProof({ challenge: String(b.challenge || ''), payload, pub: b.device_pub, sig: String(b.device_sig || '') }, ip), label: phoneLabel(req) }
  }

  /** The rules are in domain/check-in.ts. The reception code adds one more: it changes every 20 seconds and must come from the live camera. */
  const handlePublicQrCheckIn = async (req: any, reply: any) => {
    const b = (req.body ?? {}) as Record<string, any>
    const ip = clientIp(req), ua = String(req.headers?.['user-agent'] || '').slice(0, 160)
    if (!officeNetworkFor(ip) && !req.sessionUserForCheckin) throw officeRefusal(ip)
    const qrCheck = inspectQrToken(b.qr_payload)
    if (!qrCheck.valid) {
      throw new HttpError(400, qrCheck.reason || 'Scan the code on the reception screen with the camera in this page. The code must be the current one from the reception screen.')
    }
    const captureSource = String(b.capture_source || '').trim().toLowerCase()
    const requireLiveCam = Boolean(getSetting('qr_require_live_camera') ?? true)
    if (qrCheck.mode === 'rotating' && requireLiveCam) {
      if (captureSource !== 'live_camera') {
        throw new HttpError(403, 'Static screenshots and forwarded QR links are blocked. Scan the live rotating reception display directly using your browser camera.')
      }
      if (b.captured_at) {
        const capTs = Date.parse(String(b.captured_at))
        if (!Number.isFinite(capTs) || Math.abs(Date.now() - capTs) > 45_000) {
          throw new HttpError(400, 'Camera capture expired. Point your live camera at the rotating reception screen again.')
        }
      }
    }
    const phone = webPhone(req, String(b.qr_payload)), capture = captureSource || 'live_camera'

    // Already signed in on this phone: check in with the session, no password needed.
    const sessionUser = req.sessionUserForCheckin as any
    if (sessionUser) return officeCheckIn(sessionUser, b, phone, capture, qrCheck)
    const loginEmail = String(b.email || '').trim().toLowerCase()
    const loginPassword = String(b.password || '')
    if (!loginEmail || !loginPassword) throw new HttpError(400, 'Enter your company email and password.')
    // Wrong passwords count against this connection, never against the person, so nobody can lock a colleague out from here.
    checkPasswordForCheckin(loginEmail, loginPassword, ip)
    const loginRes = attemptLogin(loginEmail, loginPassword, b.totp, ip, ua)
    if ('needsTotp' in loginRes && loginRes.needsTotp) return { needsTotp: true }
    const authUser = (loginRes as any).user
    const out = await officeCheckIn(loadUser(authUser.id)!, b, phone, capture, qrCheck)
    // Scanning signs the person in as well, bound to the verified hardware deviceId so blocking the device revokes this session.
    const sess = createSession(authUser.id, ip, ua, phone.deviceId)
    const secure = config.cookieSecure ?? (config.isProd && (req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https'))
    reply.setCookie(COOKIE, sess.token, { httpOnly: true, sameSite: 'lax', secure: !!secure, path: '/', expires: sess.expires })
    return { ...out, signed_in: true }
  }

  const officeCheckIn = async (u: SessionUser, b: Record<string, any>, phone: CheckInFrom, capture: string, qr?: QrTokenInspection) => {
    // Indoor GPS drifts, so the exact office circle is checked only when the Admin switched that on.
    const g = getSetting('office_gps_enforce') ? verifyOfficeGeofence(u.id, { lat: b.gps_lat, lng: b.gps_lng, accuracy_m: b.gps_accuracy_m }) : null
    const r = await checkInAtOffice(u, b, phone, { wifi: !qr, qr, ref: qr ? (qr.mode === 'rotating' ? `rotating-${officeGps().qr_step_s}s-${capture}` : 'fixed-office-qr') : undefined, gps: g ? { flags: g.flags, note: `GPS ${g.distance_m}m from ${g.office_name} (±${g.accuracy_m}m)` } : undefined })
    const cfg = getWifiCfg(phone.ip)
    return {
      verified: true,
      already_checked_in: r.already,
      waiting: r.waiting,
      employee: { id: r.employee.id, name: r.employee.name, emp_no: r.employee.emp_no, designation: r.employee.designation, email: r.employee.email },
      verification_summary: {
        verified_by: 'Office Wi-Fi',
        office_network_verified: true,
        office_wifi_ssid: cfg.ssid,
        client_ip: phone.ip,
        qr_mode: qr?.mode ?? 'fixed',
        capture_source: capture,
        gps_verified: Boolean(g),
        office_name: g?.office_name ?? cfg.office_gps_name,
        distance_m: g?.distance_m ?? null,
        timestamp_gst: r.time,
        shift_name: r.event.shift_name,
        grace_cutoff_gst: '10:05',
        is_late: r.late > 0,
        late_minutes: r.late,
      },
      event: r.event,
    }
  }

  app.post('/api/public/reception-qr/check-in', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, handlePublicQrCheckIn)
  app.post('/api/public/reception-qr/scan-login-checkin', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, handlePublicQrCheckIn)
  app.post('/api/public/qr-checkin', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, handlePublicQrCheckIn)
  // Signed-in phones: same office-network, live-code and device-key checks, without typing the password again.
  app.post('/api/attendance/qr-checkin', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req: any, reply) => {
    if (!req.user || req.user.party_id) throw new HttpError(401, 'Sign in first')
    req.sessionUserForCheckin = req.user
    return handlePublicQrCheckIn(req, reply)
  })
  // Signed-in phone on the office Wi-Fi: no reception code and no photo needed, the phone key is.
  const signedIn = (req: any) => { if (!req.user || req.user.party_id) throw new HttpError(401, 'Sign in first'); return req.user as SessionUser }
  app.post('/api/attendance/wifi-checkin', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req: any) => officeCheckIn(signedIn(req), req.body ?? {}, webPhone(req, 'WIFI_CHECKIN'), 'office_wifi'))
  // Staff who start the day outside the office. The app has no page key: its session belongs to one phone.
  const fieldAnswer = (r: CheckInResult) => ({ ok: true, waiting: r.waiting, already_checked_in: r.already, time: r.time.slice(11, 16), late_minutes: r.late, name: r.employee.name })
  app.post('/api/attendance/field-checkin', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req: any) => fieldAnswer(await signInFromField(signedIn(req), req.body ?? {}, webPhone(req, 'FIELD_CHECKIN'))))
  app.post('/api/v1/attendance/field-checkin', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req: any) => fieldAnswer(await signInFromField(signedIn(req), req.body ?? {}, { ip: clientIp(req), deviceId: req.sessionDeviceId ?? '', label: phoneLabel(req) })))
  app.get('/api/attendance/my-today', async (req) => ({ today: myCheckInToday(signedIn(req)), reasons: FIELD_REASONS }))
  // "I am in the office, the Wi-Fi changed": the Owner and the Admin get the network to accept.
  for (const url of ['/api/attendance/report-wifi', '/api/v1/attendance/report-wifi']) app.post(url, { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req: any) => {
    const u = signedIn(req), b = (req.body ?? {}) as Record<string, any>, ip = clientIp(req)
    if (officeNetworkFor(ip)) return { ok: true, accepted: true }
    if (b.connection === 'cellular') throw new HttpError(403, 'You are on mobile data. Connect to the office Wi-Fi first.', { reason: 'mobile_data' })
    noteTry(u, ip, metersFromOffice(readSpot(b)), true)
    return { ok: true, accepted: false }
  })

  // ------------------------------------------------------------------ 8. Owner (shabib@swk.properties) Direct Control Over Admin (admin@swk.properties)
  app.get('/api/swk-ops/owner-admin-control', async (req) => {
    requireOwner(req)
    const ownerUser = q.get<any>(
      `SELECT u.id, u.name, u.email, u.designation, u.active, u.last_login_at, r.name AS role_name
       FROM users u LEFT JOIN roles r ON r.id = u.role_id
       WHERE lower(u.email) = 'shabib@swk.properties' AND u.deleted_at IS NULL LIMIT 1`,
    )
    const adminUser = q.get<any>(
      `SELECT u.id, u.name, u.email, u.designation, u.active, u.failed_logins, u.locked_until, u.last_login_at, r.name AS role_name, r.description AS role_description
       FROM users u LEFT JOIN roles r ON r.id = u.role_id
       WHERE lower(u.email) = 'admin@swk.properties' AND u.deleted_at IS NULL LIMIT 1`,
    )
    const adminSessions = adminUser
      ? q.all<any>(
          `SELECT id, created_at, last_seen, ip, user_agent FROM sessions WHERE user_id = ? ORDER BY last_seen DESC LIMIT 10`,
          adminUser.id,
        )
      : []
    const adminAuditTrail = adminUser
      ? q.all<any>(
          `SELECT id, at, action, entity, record_id, record_label FROM audit_log WHERE user_id = ? OR lower(user_name) LIKE '%admin%' ORDER BY id DESC LIMIT 15`,
          adminUser.id,
        )
      : []
    return {
      owner: ownerUser,
      admin: adminUser,
      active_sessions_count: adminSessions.length,
      active_sessions: adminSessions.map((s: any) => ({ ...s, id: String(s.id).slice(0, 12) })),
      recent_audit_trail: adminAuditTrail,
      can_control: isAuthorizedOwner(req.user),
      hierarchy_policy: {
        owner_account: 'shabib@swk.properties',
        controlled_admin_account: 'admin@swk.properties',
        rule: 'Owner Shabib Siraj (shabib@swk.properties) holds supreme supervisory control over Admin (admin@swk.properties). Admin has full operational & system access across all 18+ SWK OS modules under Owner oversight and cannot alter or deactivate the Owner account.',
      },
    }
  })

  app.post('/api/swk-ops/owner-admin-control/action', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    requireOwner(req)
    const body = (req.body ?? {}) as {
      action?: 'suspend' | 'activate' | 'force_signout' | 'reset_password' | 'unlock'
      new_password?: string
      notes?: string
    }
    const adminUser = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'admin@swk.properties' AND deleted_at IS NULL LIMIT 1`)
    if (!adminUser) throw new HttpError(404, 'Admin account (admin@swk.properties) not found')

    const act = body.action
    if (!act || !['suspend', 'activate', 'force_signout', 'reset_password', 'unlock'].includes(act)) {
      throw new HttpError(400, 'Specify a valid Owner control action: suspend, activate, force_signout, reset_password, or unlock.')
    }

    if (act === 'suspend') {
      q.run(`UPDATE users SET active = 0, updated_at = ? WHERE id = ?`, nowIso(), adminUser.id)
      destroyUserSessions(adminUser.id)
      q.run(`UPDATE api_keys SET active = 0 WHERE user_id = ?`, adminUser.id)
    } else if (act === 'activate') {
      q.run(`UPDATE users SET active = 1, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?`, nowIso(), adminUser.id)
    } else if (act === 'force_signout') {
      destroyUserSessions(adminUser.id)
      q.run(`UPDATE api_keys SET active = 0 WHERE user_id = ?`, adminUser.id)
    } else if (act === 'unlock') {
      q.run(`UPDATE users SET failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?`, nowIso(), adminUser.id)
    } else if (act === 'reset_password') {
      const explicitPw = typeof body.new_password === 'string' ? body.new_password.trim() : ''
      if (!explicitPw) {
        throw new HttpError(400, 'Enter a strong new password for admin@swk.properties (at least 10 characters with upper-case, lower-case, and a digit or symbol).')
      }
      validatePasswordStrength(explicitPw)
      q.run(
        `UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 0, locked_until = NULL, active = 1, updated_at = ? WHERE id = ?`,
        hashPassword(explicitPw),
        nowIso(),
        adminUser.id,
      )
      destroyUserSessions(adminUser.id)
      q.run(`UPDATE api_keys SET active = 0 WHERE user_id = ?`, adminUser.id)
    }

    const actor = actorLabel(req)
    q.run(
      `INSERT INTO audit_log(at, user_id, user_name, entity, record_id, record_label, action, changes, ip) VALUES (?,?,?,?,?,?,?,?,?)`,
      nowIso(),
      req.user!.id,
      actor,
      'users',
      adminUser.id,
      'admin@swk.properties',
      `owner-control:${act}`,
      JSON.stringify({ _reason: body.notes || `${actor} executed ${act} on admin@swk.properties` }),
      req.ip ?? null,
    )

    return {
      ok: true,
      action: act,
      controlled_account: 'admin@swk.properties',
      executed_by: req.user!.email,
    }
  })

  // ------------------------------------------------------------------ 9. Automated Employee Targets (1st & 15th) & Document Expiry Notifications
  app.get('/api/swk-ops/targets/summary', async (req) => {
    need(req, 'hr', 'approve')
    return computeMonthlyTargetSummaries()
  })

  app.post('/api/swk-ops/targets/notify', async (req) => {
    requireAdminOrHaseeb(req)
    const body = (req.body ?? {}) as { mode?: 'start' | 'mid' | 'auto' }
    const mode = body.mode === 'start' || body.mode === 'mid' ? body.mode : 'auto'
    const res = notifyEmployeeTargets(mode, true)
    return { ok: true, ...res }
  })

  app.post('/api/swk-ops/compliance/check-expiries', async (req) => {
    requireAdminOrHaseeb(req)
    const res = checkEmployeeAndDocumentExpiries(true)
    return { ok: true, ...res }
  })
}
