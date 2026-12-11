/** Server rules for UAE real estate: lease rent caps and notice dates, DLD filings, KYC and goAML records.
 *  Figures and rules are indicative defaults. Confirm against current RERA / DLD / FIU guidance. */
import type { Hooks } from '../hooks'
import { bad,forbidden,todayStr,addDays } from '../util'
import { getSetting } from '../settings'
import { noticeDeadline,reraIncrease } from '../../shared/uae-rules'
import { isOwnerSwkUser } from '../../shared/swk-staff-access'
import { q } from '../db'
import { resolveA2AAmount,splitNetPool } from './commission-split'

const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '')

/** Whole months covered by a lease from its start date to its end date (inclusive), e.g. 2026-01-01 → 2026-12-31 is 12. */
export function leaseTermMonths(start: unknown, end: unknown): number | null {
  const s = day(start), e = day(end)
  if (!s || !e || e < s) return null
  const [sy, sm, sd] = s.split('-').map(Number) as [number, number, number]
  // Count whole months up to the day after the end date, so a lease ending the day before its anniversary is a full term.
  const after = new Date(`${e}T00:00:00Z`)
  after.setUTCDate(after.getUTCDate() + 1)
  const months = (after.getUTCFullYear() - sy) * 12 + (after.getUTCMonth() + 1 - sm) - (after.getUTCDate() < sd ? 1 : 0)
  return Math.max(0, months)
}

/** Fills unit title and term on leases saved before these were computed (display fields only; amounts are left as they are). */
export function backfillLeaseDerivedFields(): number {
  let n = 0
  for (const l of q.all<{ id: number; unit_id: number | null; start_date: string | null; end_date: string | null; unit_title: string | null; term_months: number | null }>(
    `SELECT id, unit_id, start_date, end_date, unit_title, term_months FROM leases WHERE (term_months IS NULL OR unit_title IS NULL OR unit_title = '') AND deleted_at IS NULL`,
  )) {
    const unitTitle = l.unit_title || (l.unit_id ? q.val<string>(`SELECT unit_no FROM units WHERE id = ?`, l.unit_id) ?? '' : '')
    const term = l.term_months ?? leaseTermMonths(l.start_date, l.end_date)
    if (unitTitle !== (l.unit_title ?? '') || term !== l.term_months) { q.run(`UPDATE leases SET unit_title = ?, term_months = ? WHERE id = ?`, unitTitle, term, l.id); n++ }
  }
  return n
}

export const leaseHooks: Hooks = {
  beforeSave({ rec, old }) {
    const start = day(rec.start_date), end = day(rec.end_date)
    if (start && end && end < start) throw bad('End date cannot be before the start date')
    rec.term_months = leaseTermMonths(start, end)
    rec.unit_title = rec.unit_id ? (q.val<string>(`SELECT unit_no FROM units WHERE id = ?`, rec.unit_id) ?? '') : ''
    const days = Number(rec.renewal_notice_days) > 0 ? Number(rec.renewal_notice_days) : 90
    rec.notice_deadline = noticeDeadline(rec.end_date, days)
    const rent = Number(rec.annual_rent) || 0, index = Number(rec.rera_average_rent) || 0
    if (rent > 0 && index > 0) {
      const r = reraIncrease(rent, index)
      rec.allowed_increase_pct = r.maxIncreasePct
      rec.max_renewal_rent = Math.round(r.maxRent * 100) / 100
    } else { rec.allowed_increase_pct = null; rec.max_renewal_rent = null }
    // 50/50 net split of the agency fee after the 3rd-party (A2A) partner's share.
    const fee = Math.max(0, Number(rec.agency_fee) || 0)
    const isA2A = Boolean(rec.is_third_party_agent)
    rec.a2a_commission_amount = resolveA2AAmount({
      gross: fee,
      isA2A,
      pct: Number(rec.a2a_commission_split_pct) || 0,
      amount: Number(rec.a2a_commission_amount) || 0,
      old: old ? { gross: Number(old.agency_fee) || 0, pct: Number(old.a2a_commission_split_pct) || 0, amount: Number(old.a2a_commission_amount) || 0 } : null,
    })
    const split = splitNetPool(fee, isA2A ? rec.a2a_commission_amount : 0)
    rec.advisor_50_share = split.advisor
    rec.company_50_share = split.company
  },
}

export const salesContractHooks: Hooks = {
  beforeSave({ rec }) {
    if (rec.personal_account_prohibited_ack === false) {
      throw bad('UAE Compliance Gate: You must confirm that no client funds are received into any Sales Advisor personal account.')
    }
    if (/personal\s*(bank|account|iban)|agent\s*personal|advisor\s*personal/i.test(`${rec.payment_method ?? ''} ${rec.payment_schedule ?? ''} ${rec.special_conditions ?? ''} ${rec.notes ?? ''}`)) {
      throw bad('UAE Compliance Violation: Client payments cannot be received into a Sales Advisor personal account.')
    }
    const salePrice = Number(rec.sale_price) || 0
    if (salePrice > 0) {
      const dldPct = Number(rec.dld_fee_pct ?? 4)
      const agPct = Number(rec.agency_fee_pct ?? 2)
      const dldFee = Math.round(salePrice * (dldPct / 100) * 100) / 100
      const agencyFee = Math.round(salePrice * (agPct / 100) * 100) / 100
      rec.dld_fee_amount = dldFee
      rec.agency_fee_amount = agencyFee
      rec.seller_net = Math.max(0, Math.round((salePrice - agencyFee) * 100) / 100)
    }
  },
}

export const agentCommissionHooks: Hooks = {
  beforeSave({ rec, old }) {
    const gross = Number(rec.gross_commission) || 0
    const a2a = Number(rec.third_party_a2a_share) || 0
    const netPool = Math.max(0, Math.round((gross - a2a) * 100) / 100)
    rec.company_net_pool = netPool
    const pct = Number(rec.agent_split_pct ?? rec.split_pct ?? 50)
    const agtShare = Math.round(netPool * (pct / 100) * 100) / 100
    const inputsChanged = !old
      || Number(old.gross_commission || 0) !== gross
      || Number(old.third_party_a2a_share || 0) !== a2a
      || Number(old.agent_split_pct ?? old.split_pct ?? 50) !== pct
    if (inputsChanged || rec.agent_share === undefined || rec.agent_share === null) {
      rec.agent_share = agtShare
    }
    if (inputsChanged || rec.brokerage_share === undefined || rec.brokerage_share === null) {
      rec.brokerage_share = Math.round((netPool - Number(rec.agent_share)) * 100) / 100
    }
  },
}

const OWNER_APPROVED_WITHDRAWAL_STATUSES = new Set([
  'Approved by Owner',
  'Approved by Owner – Ready for Refund',
  'Refund Processed',
  'Refund Executed & Reconciled',
  'Closed – Deposit Forfeited per Terms',
])

export const dealWithdrawalHooks: Hooks = {
  beforeSave({ rec, old, isNew, ctx }) {
    if (/personal\s*(bank|account|iban)|agent\s*personal|advisor\s*personal/i.test(`${rec.original_payment_mode ?? ''} ${rec.refund_settlement_channel ?? ''} ${rec.refund_bank_reference ?? ''} ${rec.notes ?? ''}`)) {
      throw bad('UAE Compliance Violation: Client refunds and payments cannot pass through a Sales Advisor personal account.')
    }
    // Net refundable = amount paid − contractual deduction, unless a different refundable amount was entered.
    const r2 = (n: number) => Math.round(n * 100) / 100
    const paid = r2(Number(rec.amount_paid_by_client) || 0)
    const deducted = r2(Number(rec.forfeited_or_deducted_amount) || 0)
    if (paid < 0 || deducted < 0) throw bad('Amounts cannot be negative')
    if (deducted > paid) throw bad('The deduction / forfeiture cannot be more than the amount paid by the client')
    const auto = r2(paid - deducted)
    const refundable = r2(Number(rec.refundable_amount_to_client) || 0)
    const inputsChanged = !!old && (r2(Number(old.amount_paid_by_client) || 0) !== paid || r2(Number(old.forfeited_or_deducted_amount) || 0) !== deducted)
    const typedNow = !!old && refundable !== r2(Number(old.refundable_amount_to_client) || 0)
    const approvedAlready = !!old && OWNER_APPROVED_WITHDRAWAL_STATUSES.has(String(old.status ?? ''))
    if (!approvedAlready && (!(refundable > 0) || (inputsChanged && !typedNow))) rec.refundable_amount_to_client = auto
    if (Number(rec.refundable_amount_to_client) + deducted > paid + 0.01) throw bad('Deduction plus refundable amount cannot exceed the amount paid by the client')
    if (!ctx.system) {
      const owner = isOwnerSwkUser(ctx.user)
      const nextStatus = String(rec.status ?? '')
      if (isNew) {
        if (OWNER_APPROVED_WITHDRAWAL_STATUSES.has(nextStatus) && !owner) {
          throw forbidden('Only Supreme Owner Shabib Siraj (shabib@swk.properties) can approve a deal withdrawal or refund determination.')
        }
      } else if (old) {
        const prevStatus = String(old.status ?? '')
        if (nextStatus !== prevStatus) {
          if (OWNER_APPROVED_WITHDRAWAL_STATUSES.has(nextStatus) && !owner) {
            throw forbidden('Only Supreme Owner Shabib Siraj (shabib@swk.properties) can approve a deal withdrawal & client refund determination.')
          }
          if ((nextStatus === 'Refund Processed' || nextStatus === 'Refund Executed & Reconciled') && prevStatus !== 'Approved by Owner' && prevStatus !== 'Approved by Owner – Ready for Refund' && !owner) {
            throw forbidden('Deal withdrawal refund must be approved by Owner (Shabib Siraj) before processing refund.')
          }
        }
        // Lock financial determination fields after Owner approval unless modified by Supreme Owner
        if (OWNER_APPROVED_WITHDRAWAL_STATUSES.has(prevStatus) && !owner) {
          for (const f of ['refundable_amount_to_client', 'forfeited_or_deducted_amount', 'amount_paid_by_client', 'commission_clawback_amount']) {
            if (JSON.stringify(rec[f] ?? null) !== JSON.stringify(old[f] ?? null)) {
              throw forbidden('Only Supreme Owner Shabib Siraj may alter financial amounts on an Owner-approved withdrawal.')
            }
          }
        }
      }
    }
  },
}

export const dldFilingHooks: Hooks = {
  beforeSave({ rec, old }) {
    const issue = day(rec.issue_date), exp = day(rec.expiry_date)
    if (issue && exp && exp < issue) throw bad('Valid until cannot be before the issue date')
    const sub = day(rec.submitted_date), reg = day(rec.registered_date)
    if (sub && reg && reg < sub) throw bad('Registered on cannot be before submitted on')
    if (rec.status === 'Registered') {
      if (!String(rec.reference_no ?? '').trim()) throw bad('Enter the DLD / developer reference number before marking a filing as registered')
      rec.registered_date ||= todayStr()
      rec.submitted_date ||= rec.registered_date
    }
    if (rec.status === 'Submitted') rec.submitted_date ||= todayStr()
    if (old?.status === 'Registered' && rec.status !== 'Registered' && !['Expired', 'Cancelled'].includes(String(rec.status))) throw bad('A registered filing can only be marked Expired or Cancelled')
    if (old && ['Expired', 'Cancelled'].includes(String(old.status)) && rec.status !== old.status) throw bad(`A ${String(old.status).toLowerCase()} filing cannot be reopened`)
  },
}

export const kycCheckHooks: Hooks = {
  beforeSave({ rec }) {
    if (rec.result && rec.result !== 'Pending' && rec.result !== 'Not applicable') rec.checked_on ||= todayStr()
    const checked = day(rec.checked_on), exp = day(rec.expiry_date)
    if (checked && exp && exp < checked) throw bad('Valid until cannot be before the check date')
  },
}

export const amlReportHooks: Hooks = {
  beforeSave({ rec, old }) {
    if (old && ['Filed', 'Closed'].includes(String(old.status))) {
      if (old.status === 'Closed' && rec.status !== 'Closed') {
        throw bad('A closed goAML report cannot be reopened. Create a new report if more information must be sent')
      }
      if (old.status === 'Filed' && !['Filed', 'Closed'].includes(String(rec.status))) {
        throw bad('A filed goAML report cannot be reopened. Create a new report if more information must be sent')
      }
      for (const f of ['report_type', 'reason', 'party_id', 'amount', 'transaction_date', 'narrative', 'goaml_ref', 'filed_on']) {
        if (JSON.stringify(rec[f] ?? null) !== JSON.stringify(old[f] ?? null)) {
          throw bad(`A ${String(old.status).toLowerCase()} goAML report cannot be changed`)
        }
      }
    }
    rec.detected_on ||= todayStr()
    if (!rec.filing_due) rec.filing_due = addDays(day(rec.detected_on) || todayStr(), Math.max(0, Number(getSetting('aml_filing_days') ?? 5)))
    if (rec.status === 'Filed') {
      if (!String(rec.goaml_ref ?? '').trim()) throw bad('Enter the goAML reference before marking a report as filed')
      rec.filed_on ||= todayStr()
    }
    if (rec.status === 'Not required' && String(rec.mlro_decision ?? '').trim().length < 10) throw bad('Record the compliance officer decision (at least 10 characters) before marking a report as not required')
  },
}
