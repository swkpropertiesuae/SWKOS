/**
 * What the signed-in person may open, as decided by the server.
 *
 * This file ships to every browser, so it holds no names, e-mail addresses, phone numbers or account rules.
 * The staff roster and the rules live in src/server/staff-access.ts; `/api/auth/me` returns the result as `access`.
 * These checks only decide what the screen shows: the server checks every request again.
 */
export interface AccessFlags {
  owner: boolean
  admin: boolean
  manager: boolean
  independent: boolean
  officeAdmin: boolean
  restricted: boolean
  crmVault: boolean
  fieldLiveMap: boolean
  adminLogic: boolean
  masterLog: boolean
  documentTemplates: boolean
  sealDirect: boolean
  sealRequest: boolean
  printReceptionQr: boolean
  salesDesk: boolean
  assignCalls: boolean
  openEmployees: boolean
  viewEmployees: boolean
  /** Whose records this person sees: everyone's, their team's or only their own. */
  visibility: 'all' | 'team' | 'own'
}

export type AccessUser = { party_id?: number | null; access?: AccessFlags | null } | null | undefined

const allowed = (key: Exclude<keyof AccessFlags, 'visibility'>) => (user: AccessUser): boolean => Boolean(user && !user.party_id && user.access?.[key])

export const isOwnerSwkUser = allowed('owner')
export const isAdminSwkUser = allowed('admin')
export const isManagerSwkUser = allowed('manager')
export const isIndependentExecutiveUser = allowed('independent')
export const isOfficeAdminUser = allowed('officeAdmin')
export const canAccessCrmVault = allowed('crmVault')
export const canAccessFieldLiveMap = allowed('fieldLiveMap')
export const canAccessSwkAdminLogic = allowed('adminLogic')
export const canAccessMasterLog = allowed('masterLog')
export const canAccessShabibsCorner = allowed('owner')
export const canAccessDocumentTemplates = allowed('documentTemplates')
export const canUseCompanySealDirectly = allowed('sealDirect')
export const canRequestCompanySeal = allowed('sealRequest')
export const canPrintReceptionQr = allowed('printReceptionQr')
export const canUseSalesDesk = allowed('salesDesk')
export const canAssignCalls = allowed('assignCalls')
export const canOpenEmployeeRecords = allowed('openEmployees')
export const canViewEmployeeRecords = allowed('viewEmployees')

/** Fails closed: a staff member whose flags are missing gets the most limited view. */
export const isRestrictedStaffUser = (user: AccessUser): boolean => Boolean(user && !user.party_id && (user.access?.restricted ?? true))
export const recordVisibility = (user: AccessUser): AccessFlags['visibility'] => (user && !user.party_id && user.access?.visibility) || 'own'

export const RESTRICTED_STAFF_PERMISSIONS: Record<string, string[]> = {
  dashboard: ['view'],
  hr: ['view', 'create'],
  masters: ['view'],
  ai: ['view', 'create'],
}

export const RESTRICTED_STAFF_ALLOWED_ENTITIES = new Set<string>([
  'attendance',
  'attendance_events',
  'leave_requests',
  'hr_letters',
  'daily_reports',
  'knowledge_articles',
  'staff_qualifications',
  'activity_skill_rules',
  'communities',
  'developers',
  'property_nocs',
  'dld_market_transactions',
  'real_estate_news',
  'branches',
  'departments',
])

/** Sensitive HR, payroll, WPS, immigration/visa, and lifecycle entities gated strictly behind canViewEmployeeRecords(). */
export const RESTRICTED_HR_PII_ENTITIES = new Set<string>([
  'employees',
  'employee_warnings',
  'payslips',
  'wps_batches',
  'immigration_cases',
  'hr_lifecycle_cases',
])

export function isAllowedPathForRestrictedStaff(pathname: string): boolean {
  const clean = String(pathname || '/').split('?')[0] || '/'
  const exactAllowed = new Set([
    '/',
    '/home',
    '/login',
    '/qr-checkin',
    '/reception-qr',
    '/swk/reception-qr',
    '/qr-reception',
    '/market',
    '/competency',
    '/toolkit',
    '/tools',
    '/calendar',
    '/profile',
    '/legal',
    '/team',
    '/chat',
    '/inside',
    '/my-deals',
    '/my-warnings',
    '/workspace-tools',
    '/handover',
    '/handover-portal',
    '/utilities',
    '/phone',
    '/field-duty',
    '/nocs',
    // Units we can offer, advert permits and Dubai open data: every staff member reads them, the server decides who changes them.
    '/available-inventory',
    '/inventory-lists',
    '/permits',
    '/open-data',
    // Trending projects to send to a client, in the name of the person who shares.
    '/share-projects',
    '/live-map',
    '/mobile-apps',
    '/customise-ui',
    '/sidebar',
    // Custom lists the Owner shared with all staff (the server still checks each list's visibility).
    '/lists',
    // Sales Desk (each agent's own deal board, inventory, viewings, NOCs and contacts; the server checks who may use it).
    '/sales-desk',
    // Own daily work, next-day plan and own attendance month (the server returns only their own rows).
    '/daily-work',
    '/my-team',
    '/enquiries',
    '/digital-card',
    '/attendance-sheet',
    // Own entries as sheets, own expenses and claims, own numbers to call.
    '/sheets',
    '/expenses-claims',
    '/my-calls',
    // SWK Real Estate Academy is open to every staff member.
    '/academy',
    // Social Media Studio (staff upload videos/content, Admin/IT return edited files, daily platform updates).
    '/social-media',
    // Bayut & Portal Inventory + Simple Inventory Quick-Add (submission needs Manager, then Owner approval).
    '/portals',
    // Personal WhatsApp QR linking & inbox (every staff member sees their own linked WhatsApp; Company CRM stays gated).
    '/whatsapp',
  ])
  if (exactAllowed.has(clean)) return true
  if (
    clean.startsWith('/inside/') ||
    clean.startsWith('/reception-qr/') ||
    clean.startsWith('/swk/reception-qr/') ||
    clean.startsWith('/qr-reception/') ||
    clean.startsWith('/handover/') ||
    clean.startsWith('/team/') ||
    clean.startsWith('/print/') ||
    clean.startsWith('/utilities/') ||
    clean.startsWith('/phone/') ||
    clean.startsWith('/field-duty/') ||
    clean.startsWith('/inventory-lists/') ||
    clean.startsWith('/lists/') ||
    clean.startsWith('/academy/') ||
    clean.startsWith('/social-media/') ||
    clean.startsWith('/sheets/') ||
    clean.startsWith('/portals/')
  ) {
    return true
  }
  if (clean.startsWith('/e/')) {
    const entity = clean.split('/')[2] || ''
    return RESTRICTED_STAFF_ALLOWED_ENTITIES.has(entity)
  }
  return false
}
