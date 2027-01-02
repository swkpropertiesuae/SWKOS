/**
 * SWK Properties LLC — Owner-controlled Role & Per-User Access Matrix.
 *
 * Layered on top of the existing SWK OS role rules (src/server/staff-access.ts and engine.can()).
 * Every permission defaults to "allowed", so SWK OS works exactly as before until the Owner switches
 * something off. The matrix can only narrow access: it never grants what the base role rules refuse.
 * The Owner (Shabib Siraj) can never be restricted, and only the Owner can change the matrix.
 */

export type SwkRbacRole = 'Admin' | 'Manager' | 'Independent' | 'HR' | 'Office Admin' | 'Staff (Attendance & General)'

export type RbacModuleId =
  | 'offplan'
  | 'secondary'
  | 'leasing'
  | 'crm'
  | 'finance'
  | 'hr'
  | 'governance'
  | 'tools'

export interface RbacModuleDef { id: RbacModuleId; title: string; description: string }

export interface RbacPermissionDef {
  key: string
  moduleId: RbacModuleId
  label: string
  description: string
  /** API path prefixes this permission guards. A request matches the longest prefix. */
  prefixes: readonly string[]
  /** Records reached through the generic record API (/api/e/<entity>) that this permission guards. */
  entities?: readonly string[]
  /** When set, only these methods are guarded (for example write-only permissions). */
  methods?: readonly string[]
}

export interface RbacRoleMeta { role: SwkRbacRole; label: string; tier: string; scope: string }

export const RBAC_ROLES: readonly RbacRoleMeta[] = [
  { role: 'Admin', label: 'Admin', tier: 'Tier 2', scope: 'Full access under the Owner. Locks the office Wi-Fi for attendance.' },
  { role: 'Manager', label: 'Operations Manager', tier: 'Tier 3', scope: 'Operations, employee records, CRM Vault and the reception code screen.' },
  { role: 'Independent', label: 'Independent Advisor', tier: 'Independent', scope: 'Brokerage and advisory modules, outside the operations hierarchy.' },
  { role: 'HR', label: 'HR', tier: 'Tier 4', scope: 'HR and Payroll, employee records, leave and attendance approvals.' },
  { role: 'Office Admin', label: 'Office Admin', tier: 'Tier 4', scope: 'Office desk, reception and day-to-day admin.' },
  { role: 'Staff (Attendance & General)', label: 'Staff', tier: 'Tier 4', scope: 'Attendance and general work. Leads only through masked dispatch.' },
]

export const RBAC_ROLE_NAMES: readonly SwkRbacRole[] = RBAC_ROLES.map(r => r.role)

export const RBAC_MODULES: readonly RbacModuleDef[] = [
  { id: 'offplan', title: 'DEPT 01 — Sales of Off-Plan Projects', description: 'Developer inventory, launches, EOI, booking, SPA and Oqood.' },
  { id: 'secondary', title: 'DEPT 02 — Secondary Projects', description: 'Seller inventory, RERA Form F (MOU), NOC and DLD trustee transfer.' },
  { id: 'leasing', title: 'DEPT 03 — Leasing Department', description: 'Landlord mandates, tenancy contracts, Ejari and PDC cheques.' },
  { id: 'crm', title: 'CRM, Leads & Portals', description: 'Leads intake, CRM Vault, WhatsApp, calls and portal syndication.' },
  { id: 'finance', title: 'Finance & Commissions', description: 'Invoices, receipts, escrow, 50/50 commission split and withdrawals.' },
  { id: 'hr', title: 'HR & Attendance', description: 'Employee records, payroll, WPS, leave and reception QR attendance.' },
  { id: 'governance', title: 'Owner & Governance', description: 'Approvals, recycle bin, compliance, AML and administration.' },
  { id: 'tools', title: 'Tools & Studio', description: 'Document studio, website studio, AI, utilities and backups.' },
]

export const RBAC_PERMISSIONS: readonly RbacPermissionDef[] = [
  // DEPT 01 — Off-plan
  { key: 'offplan.projects', moduleId: 'offplan', label: 'Off-plan projects & launches', description: 'Developer inventory, project launches and units.', entities: ['projects', 'units', 'unit_holds', 'developers', 'developer_requests', 'inventory_submissions', 'offplan_assignments', 'payment_plan_templates'], prefixes: ['/api/projects', '/api/units', '/api/developer-requests', '/api/inventory-submissions'] },
  { key: 'offplan.sales', moduleId: 'offplan', label: 'Bookings, SPA & Oqood', description: 'Sales deals, offers, EOI and booking records.', entities: ['sales_contracts', 'offers', 'quotations', 'quotation_lines'], prefixes: ['/api/sales', '/api/offers', '/api/sales-desk'] },
  { key: 'offplan.catalog', moduleId: 'offplan', label: 'Catalog kit & ecosystem studio', description: 'Project catalogs, brochures and the ecosystem studio.', prefixes: ['/api/catalog-kit', '/api/ecosystem'] },

  // DEPT 02 — Secondary
  { key: 'secondary.properties', moduleId: 'secondary', label: 'Properties & seller inventory', description: 'Secondary listings, seller requirements and bulk imports.', entities: ['properties', 'secondary_listings', 'listing_mandates', 'mandates', 'portal_listings', 'website_listings'], prefixes: ['/api/secondary', '/api/properties', '/api/listing-mandates', '/api/mandates'] },
  { key: 'secondary.transfers', moduleId: 'secondary', label: 'Transactions, NOC & DLD transfer', description: 'Enterprise transactions, handover and DLD imports.', entities: ['transactions', 'handovers', 'dld_filings', 'dld_import_batches', 'dld_market_transactions', 'snagging_items'], prefixes: ['/api/enterprise-transactions', '/api/handover', '/api/dld', '/api/swk-ops/dld-sync'] },
  { key: 'secondary.a2a', moduleId: 'secondary', label: '3rd-party A2A matching', description: 'Agent-to-agent matching and agency hub feeds.', entities: ['agent_authorisations', 'agents', 'agent_commissions'], prefixes: ['/api/swk-ops/a2a-match', '/api/agency-hub', '/api/agent-authorisations'] },

  // DEPT 03 — Leasing
  { key: 'leasing.leases', moduleId: 'leasing', label: 'Tenancy contracts & Ejari', description: 'Leases, tenancy contracts and Ejari registration.', entities: ['leases', 'rent_schedules', 'rent_receipts', 'service_charges', 'maintenance'], prefixes: ['/api/leases'] },
  { key: 'leasing.viewings', moduleId: 'leasing', label: 'Viewings & area companion', description: 'Property viewings and the live area companion.', entities: ['viewings', 'property_visits'], prefixes: ['/api/viewings', '/api/swk-ops/area-companion'] },

  // CRM
  { key: 'crm.leads', moduleId: 'crm', label: 'Leads & follow-ups', description: 'Lead intake, qualification and follow-ups.', entities: ['leads', 'opportunities', 'contacts', 'activities', 'cold_calls', 'lead_routing_rules', 'lead_assignment_logs', 'followup_sequences', 'sequence_enrolments', 'campaigns'], prefixes: ['/api/leads', '/api/qualifications', '/api/opportunities', '/api/v1/crm'] },
  { key: 'crm.vault', moduleId: 'crm', label: 'CRM Vault', description: 'The CRM Vault and its routing rules (base rules still apply).', prefixes: ['/api/crm-vault'] },
  { key: 'crm.whatsapp', moduleId: 'crm', label: 'WhatsApp & email', description: 'WhatsApp threads, email messages and drafts.', entities: ['whatsapp_messages', 'communications', 'message_drafts', 'email_outbox'], prefixes: ['/api/whatsapp', '/api/inside/whatsapp', '/api/email', '/api/message-drafts', '/api/communications'] },
  { key: 'crm.calls', moduleId: 'crm', label: 'Calls & PBX', description: 'Cloud PBX, SIP calls and SMS.', entities: ['voice_calls'], prefixes: ['/api/pbx', '/api/sip', '/api/v1/calls'] },
  { key: 'crm.partners', moduleId: 'crm', label: 'Partner agencies & referrals', description: 'Approve A2A partner agencies and affiliates, follow referrals and record payouts.', prefixes: ['/api/partners'] },
  { key: 'crm.portals', moduleId: 'crm', label: 'Portal syndication & market pulse', description: 'Bayut / Dubizzle portals and DLD market pulse.', prefixes: ['/api/swk-ops/portals', '/api/swk-ops/market-pulse'] },

  // Finance
  { key: 'finance.invoicing', moduleId: 'finance', label: 'Invoices, receipts & payments', description: 'Invoices, receipts, payments, bills and quotes.', entities: ['invoices', 'invoice_lines', 'custom_invoices', 'receipts', 'receipt_allocations', 'payments', 'payment_allocations', 'bills', 'bill_lines', 'expenses', 'journal_entries', 'journal_lines', 'bank_accounts', 'bank_transactions', 'owner_statements'], prefixes: ['/api/finance', '/api/invoices', '/api/quotes'] },
  { key: 'finance.escrow', moduleId: 'finance', label: 'Escrow & PDC', description: 'Escrow collections and post-dated cheques.', entities: ['escrow_accounts', 'escrow_transactions'], prefixes: ['/api/escrow', '/api/search/escrow'] },
  { key: 'finance.commissions', moduleId: 'finance', label: '50/50 commission split', description: 'Commission entitlements and settlements.', entities: ['commission_entitlements', 'commission_payments'], prefixes: ['/api/commission-entitlements'] },
  { key: 'finance.withdrawals', moduleId: 'finance', label: 'Deal withdrawals & refunds', description: 'Withdrawal and refund protection requests.', entities: ['deal_withdrawals'], prefixes: ['/api/swk-ops/withdrawals'] },

  // HR
  { key: 'hr.payroll', moduleId: 'hr', label: 'Payroll & WPS', description: 'Payroll runs and MOHRE WPS export.', entities: ['payslips', 'wps_batches'], prefixes: ['/api/hr/payroll', '/api/hr/wps'] },
  { key: 'hr.leave', moduleId: 'hr', label: 'Leave & HR lifecycle', description: 'Leave requests, HR lifecycle and immigration cases.', entities: ['leave_requests', 'hr_letters', 'hr_lifecycle_cases', 'immigration_cases'], prefixes: ['/api/hr/leave', '/api/hr/letters', '/api/hr-lifecycle', '/api/immigration-cases'] },
  { key: 'hr.attendance_admin', moduleId: 'hr', label: 'Attendance administration', description: 'Attendance records, setup and control (own check-in is never blocked).', entities: ['attendance', 'attendance_events'], prefixes: ['/api/hr/attendance', '/api/swk-ops/attendance-setup', '/api/swk-ops/attendance-control'] },
  { key: 'hr.field', moduleId: 'hr', label: 'Field duty & GPS', description: 'Field reports and GPS sessions.', entities: ['field_sessions', 'daily_reports'], prefixes: ['/api/field-reports', '/api/field-gps'] },

  // Governance
  { key: 'governance.approvals', moduleId: 'governance', label: 'Approvals & admin decisions', description: 'Universal approvals, seal approvals and admin decisions.', entities: ['universal_approvals'], prefixes: ['/api/universal-approvals', '/api/seal-approvals', '/api/swk-ops/admin-decisions', '/api/v1/approvals'] },
  { key: 'governance.recycle_bin', moduleId: 'governance', label: 'Recycle bin', description: 'Restore or request deletion of records.', entities: ['recycle_bin_requests'], prefixes: ['/api/swk-ops/recycle-bin'] },
  { key: 'governance.compliance', moduleId: 'governance', label: 'Compliance, KYC & AML', description: 'Compliance cases, KYC and AML reporting.', entities: ['compliance_cases', 'compliance_items', 'compliance_exceptions', 'compliance_filings', 'kyc_checks', 'aml_reports'], prefixes: ['/api/compliance-cases', '/api/kyc', '/api/aml', '/api/swk-ops/compliance'] },
  { key: 'governance.admin', moduleId: 'governance', label: 'Users & settings', description: 'User accounts, settings and backups (base admin rules still apply).', prefixes: ['/api/admin'] },
  { key: 'governance.reports', moduleId: 'governance', label: 'Reports & KPIs', description: 'Reports, KPIs and brokerage insights.', prefixes: ['/api/reports', '/api/kpi', '/api/insights', '/api/brokerage-insights'] },

  // Tools
  { key: 'tools.studio', moduleId: 'tools', label: 'Document studio & PDF', description: 'Studio documents, PDF and print.', entities: ['studio_documents', 'doc_templates'], prefixes: ['/api/studio', '/api/pdf', '/api/print'] },
  { key: 'tools.website', moduleId: 'tools', label: 'Website studio', description: 'Website publishing, listings and social campaigns.', prefixes: ['/api/website'] },
  { key: 'tools.ai', moduleId: 'tools', label: 'AI & Omni router', description: 'AI agents, Omni AI chat and case studies.', prefixes: ['/api/ai', '/api/omni-ai', '/api/ai-case-studies'] },
  { key: 'tools.social', moduleId: 'tools', label: 'Social media hub', description: 'Social media uploads, submissions and daily updates.', prefixes: ['/api/social-media'] },
  { key: 'tools.utilities', moduleId: 'tools', label: 'Utilities & translator', description: 'Translator, converters and OCR.', prefixes: ['/api/utilities', '/api/v1/utilities', '/api/ocr'] },
]

export const RBAC_PERMISSION_MAP: Readonly<Record<string, RbacPermissionDef>> = Object.fromEntries(RBAC_PERMISSIONS.map(p => [p.key, p]))

/** Role overrides: role name -> permission key -> allowed. Only `false` narrows access; missing means allowed. */
export type RbacRoleOverrides = Partial<Record<SwkRbacRole, Record<string, boolean>>>
/** Per-user overrides: permission key -> allowed. A user value wins over the role value. */
export type RbacUserOverrides = Record<string, boolean>

export function isRbacRole(role: string | null | undefined): role is SwkRbacRole {
  return RBAC_ROLE_NAMES.includes(role as SwkRbacRole)
}

/** Keep only known roles, known permission keys and boolean values. */
export function sanitizeRoleOverrides(raw: unknown): RbacRoleOverrides {
  const out: RbacRoleOverrides = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [role, perms] of Object.entries(raw as Record<string, unknown>)) {
    if (!isRbacRole(role)) continue
    const clean = sanitizeUserOverrides(perms)
    if (Object.keys(clean).length) out[role] = clean
  }
  return out
}

export function sanitizeUserOverrides(raw: unknown): RbacUserOverrides {
  const out: RbacUserOverrides = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k in RBAC_PERMISSION_MAP && typeof v === 'boolean') out[k] = v
  }
  return out
}

/** Effective allowed map for a role plus optional user overrides. Unknown roles keep every permission. */
export function resolveEffectiveRbac(role: string | null | undefined, roleOverrides: RbacRoleOverrides = {}, userOverrides: RbacUserOverrides = {}): Record<string, boolean> {
  const roleOv = isRbacRole(role) ? roleOverrides[role] ?? {} : {}
  const out: Record<string, boolean> = {}
  for (const p of RBAC_PERMISSIONS) out[p.key] = userOverrides[p.key] ?? roleOv[p.key] ?? true
  return out
}

/** The permission guarding an API path, by longest matching prefix, or null when none applies. */
export function permissionForApiPath(method: string, rawPath: string): RbacPermissionDef | null {
  const path = (String(rawPath || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
  const m = String(method || 'GET').toUpperCase()
  const rec = /^\/api\/e\/([a-z0-9_]+)(?:\/|$)/.exec(path)
  if (rec) return RBAC_PERMISSIONS.find(p => p.entities?.includes(rec[1]) && (!p.methods || p.methods.includes(m))) ?? null
  let best: RbacPermissionDef | null = null
  let bestLen = -1
  for (const p of RBAC_PERMISSIONS) {
    if (p.methods && !p.methods.includes(m)) continue
    for (const prefix of p.prefixes) {
      if ((path === prefix || path.startsWith(prefix + '/')) && prefix.length > bestLen) { best = p; bestLen = prefix.length }
    }
  }
  return best
}
