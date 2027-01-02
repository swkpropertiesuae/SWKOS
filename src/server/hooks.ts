import { docTemplateHooks,studioDocumentHooks } from './domain/studio'
import {
knowledgeHooks,qualificationHooks,skillRuleHooks,
dailyReportHooks,inventorySubmissionHooks,developerRequestHooks,
transactionHooks,communicationHooks,commissionEntitlementHooks,
} from './domain/enterprise'
import { slaHooks,workHooks } from './domain/work'
import { automationRuleHooks } from './automation'
import type { EntityDef } from '../shared/types'
import { can,type Ctx,type Rec } from './engine'
import { q } from './db'
import { bad,forbidden } from './util'
import { encryptSecret } from './settings'
import { isPrivateOrLoopbackHost } from './webhooks'
import { jobHooks } from './domain/jobs'
import { secondaryHooks } from './domain/secondary'
import { onInventorySaved } from './domain/ecosystem'
import { sequenceHooks,enrolmentHooks,draftHooks,esignHooks } from './domain/followups'
import { growthLeadHooks,mortgageHooks,paymentPlanHooks,holdbackHooks } from './domain/growth'
import { unitHoldHooks,commercialTermsHooks,assignmentHooks } from './domain/commercial'
import { quoteHooks,partyHooks,leadHooks,opportunityHooks,contractHooks } from './domain/sales'
import { invoiceHooks,billHooks,receiptHooks,paymentHooks,journalHooks,expenseHooks,bankTxnHooks } from './domain/finance'
import { leaseHooks,salesContractHooks,agentCommissionHooks,dealWithdrawalHooks,dldFilingHooks,kycCheckHooks,amlReportHooks } from './domain/uae'
import { withCompliance,COMPLIANCE_KEYS } from './domain/compliance'
import { customFieldOwnerHooks,warningHooks,commissionPaymentHooks,portalListingHooks,customInvoiceHooks } from './domain/owner-custom'
import { userHooks,roleHooks,branchHooks,taskHooks,ticketHooks,leaveHooks,letterHooks,attendanceHooks,attendanceEventHooks,payslipHooks,poHooks,currencyHooks,activityHooks,apiKeyHooks,attachmentHooks,employeeHooks } from './domain/misc'

export interface HookArgs { def: EntityDef; rec: Rec; old: Rec | null; children: Record<string, Rec[]>; isNew: boolean; ctx: Ctx }
export interface DeleteArgs { def: EntityDef; rec: Rec; ctx: Ctx }
export interface Hooks {
  tokens?: (rec: Rec) => Record<string, string>
  numberDate?: (rec: Rec) => string
  beforeSave?: (a: HookArgs) => void
  afterSave?: (a: HookArgs) => void
  beforeDelete?: (a: DeleteArgs) => void
}

/** Runs two hook sets in order so an entity can carry both the original rules and a newer layer. */
function mergeHooks(a: Hooks, b: Hooks): Hooks {
  return {
    ...a,
    tokens: a.tokens || b.tokens ? (rec => ({ ...(a.tokens?.(rec) ?? {}), ...(b.tokens?.(rec) ?? {}) })) : undefined,
    numberDate: b.numberDate ?? a.numberDate,
    beforeSave: a.beforeSave || b.beforeSave ? (x => { a.beforeSave?.(x); b.beforeSave?.(x) }) : undefined,
    afterSave: a.afterSave || b.afterSave ? (x => { a.afterSave?.(x); b.afterSave?.(x) }) : undefined,
    beforeDelete: a.beforeDelete || b.beforeDelete ? (x => { a.beforeDelete?.(x); b.beforeDelete?.(x) }) : undefined,
  }
}

/** Every new or updated project/unit gets its Ecosystem hub (and a drafted storyboard once details + images are in). */
const ecosystemHooks = (entity: string): Hooks => ({ afterSave: ({ rec, ctx }) => { try { onInventorySaved(entity, rec, ctx.user?.id) } catch { /* never block a save */ } } })

const registry: Record<string, () => Hooks> = {
  properties: () => ecosystemHooks('properties'), units: () => ecosystemHooks('units'), secondary_listings: () => secondaryHooks,
  doc_templates: () => docTemplateHooks, studio_documents: () => studioDocumentHooks,
  knowledge_articles: () => knowledgeHooks, staff_qualifications: () => qualificationHooks, activity_skill_rules: () => skillRuleHooks,
  daily_reports: () => dailyReportHooks, inventory_submissions: () => inventorySubmissionHooks, developer_requests: () => developerRequestHooks,
  transactions: () => transactionHooks, communications: () => communicationHooks, commission_entitlements: () => commissionEntitlementHooks,
  automation_rules: () => automationRuleHooks, sla_policies: () => slaHooks, work_items: () => workHooks,
  jobs: () => jobHooks,
  unit_holds: () => unitHoldHooks, commercial_terms: () => commercialTermsHooks, offplan_assignments: () => assignmentHooks,
  followup_sequences: () => sequenceHooks, sequence_enrolments: () => enrolmentHooks, message_drafts: () => draftHooks, esign_requests: () => esignHooks,
  mortgage_cases: () => mortgageHooks, payment_plan_templates: () => paymentPlanHooks,
  quotations: () => quoteHooks, parties: () => partyHooks, leads: () => mergeHooks(leadHooks, growthLeadHooks), opportunities: () => opportunityHooks, contracts: () => contractHooks,
  invoices: () => invoiceHooks, bills: () => billHooks, receipts: () => receiptHooks, payments: () => paymentHooks, journal_entries: () => journalHooks,
  expenses: () => expenseHooks, bank_transactions: () => bankTxnHooks,
  users: () => userHooks, roles: () => roleHooks, branches: () => branchHooks, tasks: () => taskHooks, tickets: () => ticketHooks, leave_requests: () => leaveHooks, hr_letters: () => letterHooks,
  attendance: () => attendanceHooks, attendance_events: () => attendanceEventHooks, payslips: () => payslipHooks, purchase_orders: () => poHooks, currencies: () => currencyHooks, activities: () => activityHooks,
  leases: () => leaseHooks, sales_contracts: () => salesContractHooks, agent_commissions: () => mergeHooks(agentCommissionHooks, holdbackHooks), deal_withdrawals: () => dealWithdrawalHooks,
  dld_filings: () => dldFilingHooks, kyc_checks: () => kycCheckHooks, aml_reports: () => amlReportHooks,
  custom_fields: () => customFieldOwnerHooks, employee_warnings: () => warningHooks, commission_payments: () => commissionPaymentHooks,
  portal_listings: () => portalListingHooks, custom_invoices: () => customInvoiceHooks,
  api_keys: () => apiKeyHooks, attachments: () => attachmentHooks, employees: () => employeeHooks,
  webhooks: () => ({
    beforeSave({ rec }) {
      const rawUrl = String(rec.url ?? '').trim()
      let parsed: URL
      try { parsed = new URL(rawUrl) } catch { throw bad('Enter a valid webhook URL') }
      if (!['http:', 'https:'].includes(parsed.protocol) || isPrivateOrLoopbackHost(parsed.hostname)) {
        throw bad('Webhook URL must point to a public external host')
      }
      if (typeof rec.secret === 'string' && rec.secret.trim()) {
        rec.secret = encryptSecret(rec.secret.trim())
      } else if (rec.secret === undefined) {
        delete rec.secret
      }
    },
  }),
}

const IMMUTABLE_ENTITIES = new Set(['audit_events', 'supervisor_access_logs', 'location_access_logs', 'lead_assignment_logs'])
const PROTECTED_HISTORY_ENTITIES = new Set(['leads', 'parties', 'opportunities', 'communications', 'transactions', 'mandates', 'listing_mandates'])

function enforceDeleteGovernance(key: string, a: DeleteArgs) {
  if (IMMUTABLE_ENTITIES.has(key)) {
    throw bad(`${a.def.label} records are immutable audit logs and cannot be deleted`)
  }
  if (key === 'compliance_cases' && a.rec.legal_hold) {
    throw bad('Cannot delete a compliance case while Legal Hold is active (Control 3.20 / 4.09)')
  }
  const hold = q.get(
    `SELECT case_no FROM compliance_cases WHERE linked_entity = ? AND linked_record_id = ? AND legal_hold = 1 AND status <> 'Closed' AND deleted_at IS NULL LIMIT 1`,
    key, a.rec.id,
  )
  if (hold) {
    throw bad(`Record is locked under Legal Hold by Compliance Case ${hold.case_no} (Control 3.20 / 4.09)`)
  }
  if (PROTECTED_HISTORY_ENTITIES.has(key) && !a.ctx.system && a.ctx.user) {
    const role = String(a.ctx.user.role_name || '').trim().toLowerCase()
    const isAdminOrCompliance = can(a.ctx.user, 'admin', 'delete') || can(a.ctx.user, 'compliance', 'approve') || ['owner', 'admin', 'administrator', 'ceo', 'compliance', 'legal'].includes(role)
    if (!isAdminOrCompliance) {
      throw forbidden('Customer and lead history cannot be deleted by ordinary brokers or non-compliance roles (Control 3.31)')
    }
  }
}

const NONE: Hooks = {}
const wrapped = new Map<string, Hooks>()
export function hooksFor(key: string): Hooks {
  let w = wrapped.get(key)
  if (w) return w
  const raw = registry[key]?.() ?? NONE
  const base = COMPLIANCE_KEYS.has(key) ? withCompliance(key, raw) : raw
  w = {
    ...base,
    beforeDelete(a: DeleteArgs) {
      enforceDeleteGovernance(key, a)
      base.beforeDelete?.(a)
    },
  }
  wrapped.set(key, w)
  return w
}
