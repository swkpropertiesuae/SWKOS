/**
 * SWK Properties Staff Accounts & Role-Based Access Policy
 *
 * Official Governance & Access Hierarchy:
 * - Tier 1 — Supreme Company Owner (Controls Admin, Manager & All Company Operations):
 *   1. Shabib Siraj (Owner & Managing Director — shabib@swk.properties)
 *      - Role: Owner (Full System Access, Final Approver for Recycle Bin Deletions, Deal Withdrawals & Admin Decisions)
 *      - Holds direct supervisory control over admin@swk.properties and Operations Manager Mohammad Haseeb.
 * - Tier 2 — Full-Access System & Operations Administrator (Controlled by Owner shabib@swk.properties):
 *   2. SWK Admin (Full-Access Administrator — admin@swk.properties)
 *      - Role: Admin (Dedicated Full-Access Admin account under Owner supervision)
 *      - Full access across all 18+ SWK OS modules, operating under the direct authority and audit oversight of Owner shabib@swk.properties.
 * - Tier 3 — Sole Operations Manager (Hardcoded — Manages All Staff Actions & Reports Directly to Owner):
 *   3. Mohammad Haseeb (Operations Manager — haseeb@swk.properties)
 *      - Role: Manager (Hardcoded sole Operations Manager — oversees all operational staff attendance, tasks, field visits, deals & reviews, reporting directly to Owner Shabib Siraj).
 * - Independent Profile (Outside Company Operations & Management Hierarchy):
 *   4. Mohammed Islam (Rex) (Independent Advisor — rex@swk.properties)
 *      - Role: Independent (Completely independent of Manager Haseeb and all company operations; holds all major brokerage & advisory module access without HR, finance, admin, approvals, attendance tracking, or operational supervision).
 * - Tier 4 — Operational Staff (Managed by Operations Manager Mohammad Haseeb, who reports to Owner):
 *   - Restricted Staff (Attendance, Company Manual, Market Pulse & General Only):
 *     Talha@swk.properties, Fareed@swk.rent, Shahid@swk.rent, Umar@swk.rent, Saifullah@swk.properties, Sanket Katariya (sanketh@swk.rent)
 *   - Role-based office staff (own roles, not the restricted staff role):
 *     Rahaba Azeez (HR — rahaba@swk.properties): HR & Payroll module, employee records, leave and attendance approvals.
 *   - Fareed, Shahid, Umar, Sanketh sign in with @swk.rent (their @swk.properties address stays as an alias).
 *   - Any other staff account assigned the 'Staff (Attendance & General)' role.
 */

export interface SwkHardcodedStaffAccount {
  email: string
  displayEmail: string
  aliases: string[]
  name: string
  empNo: string
  roleName: 'Owner' | 'Admin' | 'Manager' | 'Independent' | 'HR' | 'Office Admin' | 'Staff (Attendance & General)'
  departmentCode: string
  designation: string
  phone: string
  fullAccess: boolean
  controlledBy?: string
  /** Optional one-time initial password used ONLY when first creating a newly onboarded non-leadership staff account. */
  initialPassword?: string
}

export const SWK_OWNER_ACCOUNT: SwkHardcodedStaffAccount = {
  email: 'shabib@swk.properties',
  displayEmail: 'shabib@swk.properties',
  aliases: ['shabib@swk.property', 'shabib@swkpropertiesuae.com'],
  name: 'Shabib Siraj',
  empNo: 'EMP-OWNER',
  roleName: 'Owner',
  departmentCode: 'MGT',
  designation: 'Owner & Managing Director (Controls Admin & All Accounts)',
  phone: '+971 50 100 0001',
  fullAccess: true,
}

export const SWK_ADMIN_ACCOUNT: SwkHardcodedStaffAccount = {
  email: 'admin@swk.properties',
  displayEmail: 'admin@swk.properties',
  aliases: ['admin@swk.property'],
  name: 'SWK Admin',
  empNo: 'EMP-ADMIN',
  roleName: 'Admin',
  departmentCode: 'MGT',
  designation: 'Full-Access System & Operations Administrator (Controlled by Owner Shabib Siraj)',
  phone: '+971 50 100 0000',
  fullAccess: true,
  controlledBy: 'shabib@swk.properties',
}

export const SWK_MANAGER_ACCOUNT: SwkHardcodedStaffAccount = {
  email: 'haseeb@swk.properties',
  displayEmail: 'haseeb@swk.properties',
  aliases: ['haseeb@swk.property', 'haseeb@swkpropertiesuae.com', 'manager@swkpropertiesuae.com'],
  name: 'Mohammad Haseeb',
  empNo: 'EMP-HASEEB',
  roleName: 'Manager',
  departmentCode: 'OPS',
  designation: 'Operations Manager',
  phone: '+971 50 100 0002',
  fullAccess: true,
  controlledBy: 'shabib@swk.properties',
}

export const SWK_INDEPENDENT_ACCOUNT: SwkHardcodedStaffAccount = {
  email: 'rex@swk.properties',
  displayEmail: 'rex@swk.properties',
  aliases: ['rex@swk.property', 'rex@swkpropertiesuae.com'],
  name: 'Mohammed Islam (Rex)',
  empNo: 'EMP-REX',
  roleName: 'Independent',
  departmentCode: 'SAL',
  designation: 'Independent Advisor',
  phone: '+447704302019',
  fullAccess: false,
}

export const SWK_STAFF_ACCOUNTS: readonly SwkHardcodedStaffAccount[] = [
  SWK_OWNER_ACCOUNT,
  SWK_ADMIN_ACCOUNT,
  SWK_MANAGER_ACCOUNT,
  SWK_INDEPENDENT_ACCOUNT,
  {
    email: 'talha@swk.properties',
    displayEmail: 'talha@swk.properties',
    aliases: ['talha@swk.property', 'talha@swkpropertiesuae.com'],
    name: 'Talha Shabbir',
    empNo: 'EMP-TALHA',
    roleName: 'Staff (Attendance & General)',
    departmentCode: 'IT',
    designation: 'BDM & Digital Operations',
    phone: '+971 50 100 0003',
    fullAccess: false,
    controlledBy: 'haseeb@swk.properties',
  },
  {
    email: 'fareed@swk.rent',
    displayEmail: 'fareed@swk.rent',
    aliases: ['fareed@swk.properties', 'fareed@swk.property', 'fareed@swkpropertiesuae.com'],
    name: 'Fareed',
    empNo: 'EMP-FAREED',
    roleName: 'Staff (Attendance & General)',
    departmentCode: 'SAL',
    designation: 'Property Consultant',
    phone: '+971 50 100 0004',
    fullAccess: false,
    controlledBy: 'haseeb@swk.properties',
  },
  {
    email: 'shahid@swk.rent',
    displayEmail: 'shahid@swk.rent',
    aliases: ['shahid@swk.properties', 'shahid@swk.property', 'shahid@swkpropertiesuae.com'],
    name: 'Shahid',
    empNo: 'EMP-SHAHID',
    roleName: 'Staff (Attendance & General)',
    departmentCode: 'SAL',
    designation: 'Property Consultant',
    phone: '+971 50 100 0005',
    fullAccess: false,
    controlledBy: 'haseeb@swk.properties',
  },
  {
    email: 'umar@swk.rent',
    displayEmail: 'umar@swk.rent',
    aliases: ['umar@swk.properties', 'umar@swk.property', 'umar@swkpropertiesuae.com'],
    name: 'Umar',
    empNo: 'EMP-UMAR',
    roleName: 'Staff (Attendance & General)',
    departmentCode: 'SAL',
    designation: 'Property Consultant',
    phone: '+971 50 100 0006',
    fullAccess: false,
    controlledBy: 'haseeb@swk.properties',
  },
  {
    email: 'saifullah@swk.properties',
    displayEmail: 'saifullah@swk.properties',
    aliases: ['saifullah@swk.property', 'saifullah@swkpropertiesuae.com'],
    name: 'Saifullah',
    empNo: 'EMP-SAIFULLAH',
    roleName: 'Staff (Attendance & General)',
    departmentCode: 'SAL',
    designation: 'Property Consultant',
    phone: '+971 50 100 0007',
    fullAccess: false,
    controlledBy: 'haseeb@swk.properties',
  },
  {
    email: 'sanketh@swk.rent',
    displayEmail: 'sanketh@swk.rent',
    aliases: ['sanketh@swk.properties', 'sanketh@swk.property', 'sanketh@swkpropertiesuae.com'],
    name: 'Sanket Katariya',
    empNo: 'EMP-SANKETH',
    roleName: 'Staff (Attendance & General)',
    departmentCode: 'SAL',
    designation: 'Property Consultant',
    phone: '+971 50 100 0009',
    fullAccess: false,
    controlledBy: 'haseeb@swk.properties',
  },
  {
    email: 'rahaba@swk.properties',
    displayEmail: 'rahaba@swk.properties',
    aliases: ['rahaba@swk.property', 'rahaba@swkpropertiesuae.com'],
    name: 'Rahaba Azeez',
    empNo: 'EMP-RAHABA',
    roleName: 'HR',
    departmentCode: 'HR',
    designation: 'HR Executive',
    phone: '+971 50 100 0011',
    fullAccess: false,
    controlledBy: 'haseeb@swk.properties',
  },
  {
    email: 'asif@swk.properties',
    displayEmail: 'asif@swk.properties',
    aliases: ['asif@swk.property', 'asif@swkpropertiesuae.com', 'asif@swk.rent'],
    name: 'Asif Khan',
    empNo: 'EMP-ASIF',
    roleName: 'Staff (Attendance & General)',
    departmentCode: 'SAL',
    designation: 'Sales Advisor',
    phone: '+971 50 100 0012',
    fullAccess: false,
    controlledBy: 'haseeb@swk.properties',
    initialPassword: 'Asifkhan@swk2026',
  },
] as const

export const OWNER_EMAILS = new Set<string>([
  'shabib@swk.properties',
  'shabib@swk.property',
  'shabib@swkpropertiesuae.com',
])

export const ADMIN_EMAILS = new Set<string>([
  'admin@swk.properties',
  'admin@swk.property',
  'admin@swkpropertiesuae.com',
])

/** Sole hardcoded Operations Manager (Mohammad Haseeb) — oversees all staff actions and reports directly to Owner Shabib Siraj. */
export const MANAGER_EMAILS = new Set<string>([
  'haseeb@swk.properties',
  'haseeb@swk.property',
  'haseeb@swkpropertiesuae.com',
  'manager@swkpropertiesuae.com',
])

/** Hardcoded Independent profile (Mohammed Islam / Rex) — independent of Manager Haseeb and all company operations. */
export const INDEPENDENT_EMAILS = new Set<string>([
  'rex@swk.properties',
  'rex@swk.property',
  'rex@swkpropertiesuae.com',
])

const QR_PRINT_ALLOWED_EMAILS = new Set<string>([
  ...OWNER_EMAILS,
  ...ADMIN_EMAILS,
  ...MANAGER_EMAILS,
])

const FULL_ACCESS_EMAILS = new Set<string>([
  ...QR_PRINT_ALLOWED_EMAILS,
  'demo@swkpropertiesuae.com',
])

export const NON_ELEVATED_ASSIGNABLE_ROLES = [
  'HR',
  'Office Admin',
  'Staff (Attendance & General)',
] as const

export type NonElevatedAssignableRole = (typeof NON_ELEVATED_ASSIGNABLE_ROLES)[number]

/** The ONLY three canonical accounts that may hold Owner/Admin/Manager privileges, print/view reception QR, open CRM Vault, or view live Field GPS. */
export const CANONICAL_ELEVATED_EMAILS: ReadonlySet<string> = new Set([
  'shabib@swk.properties',
  'admin@swk.properties',
  'haseeb@swk.properties',
])

export function isElevatedCanonicalEmail(email: string | null | undefined): boolean {
  return CANONICAL_ELEVATED_EMAILS.has(String(email || '').trim().toLowerCase())
}

/** True when a permission set grants global '*' or any module-level '*' action wildcard. */
export function hasWildcardPermission(perms: unknown): boolean {
  if (perms === '*') return true
  if (!perms || typeof perms !== 'object' || Array.isArray(perms)) return false
  return Object.values(perms as Record<string, unknown>).some(acts => Array.isArray(acts) && acts.includes('*'))
}

/** Accounts explicitly removed from the SWK OS / CRM roster (purged on boot; Hamza & Areeba remain website-only on swkpropertiesuae.com). */
export const RETIRED_STAFF_EMAILS: readonly string[] = [
  'samarth@swk.properties',
  'samarth@swk.property',
  'samarth@swkpropertiesuae.com',
  'meenakshi@swk.properties',
  'meenakshi@swk.property',
  'meenakshi@swkpropertiesuae.com',
  'hamza@swk.properties',
  'hamza@swk.property',
  'hamza@swkpropertiesuae.com',
  'areeba@swk.properties',
  'areeba@swk.property',
  'areeba@swkpropertiesuae.com',
]

export const OFFICE_ADMIN_QR_EMAILS: ReadonlySet<string> = new Set([])

export function isOfficeAdminUser(
  user: { email?: string | null; role?: string | null; role_name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id) return false
  const role = String(user.role_name || user.role || '').trim().toLowerCase()
  return role === 'office admin'
}

/** Backwards-compatible alias for generic Office Admin role checks (Meenakshi account has been deleted). */
export const isOfficeAdminMeenakshi = isOfficeAdminUser

/**
 * HARD RULE: ONLY Owner Shabib, Admin, and Manager Haseeb
 * can view, generate, print or rotate the Office Attendance QR code.
 * Everyone else only scans it with the camera inside the check-in page.
 */
export function canPrintReceptionQr(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id) return false
  return isElevatedCanonicalEmail(user.email)
}

/** Master Log (CORE) access: Owner & Admin (full direct) + Office Admin role (read & submit approval proposals). */
export function canAccessMasterLog(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id) return false
  return isOwnerSwkUser(user) || isAdminSwkUser(user) || isOfficeAdminUser(user)
}

/** Shabib's Corner & Privacy Fast Track: STRICTLY locked to Supreme Owner Shabib Siraj only. */
export function canAccessShabibsCorner(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  return isOwnerSwkUser(user)
}

/**
 * HARD RULE: ONLY Owner Shabib (shabib@swk.properties), Admin (admin@swk.properties),
 * and Operations Manager Haseeb (haseeb@swk.properties) can access the Master CRM Vault,
 * view unmasked owner phone numbers, or assign/revoke deals to field agents.
 */
export function canAccessCrmVault(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id) return false
  return isElevatedCanonicalEmail(user.email)
}

/**
 * HARD RULE: ONLY the 3 canonical elevated accounts (shabib@swk.properties, admin@swk.properties,
 * haseeb@swk.properties) can access the Live Field GPS Map of all staff.
 */
export function canAccessFieldLiveMap(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id) return false
  return isElevatedCanonicalEmail(user.email)
}

/**
 * Hard check for Administration & Governance logic (Recycle Bin, Withdrawals, Universal Approvals,
 * Owner Morning Briefing, 10:30 AM Contemptor Report, System Settings, Roles & Users).
 * Visible ONLY to Owner, Admin, Haseeb, or explicitly scoped non-restricted admin fixtures.
 */
export function canAccessSwkAdminLogic(
  user: {
    email?: string | null
    role?: string | null
    role_name?: string | null
    name?: string | null
    party_id?: number | null
    permissions?: '*' | Record<string, string[]> | null
  } | null | undefined,
): boolean {
  if (!user || user.party_id) return false
  if (isElevatedCanonicalEmail(user.email)) return true
  if (isRestrictedStaffUser(user)) return false
  if (isOwnerSwkUser(user) || isAdminSwkUser(user)) return true
  const perms = user.permissions
  if (perms && typeof perms === 'object' && Array.isArray(perms.admin) && perms.admin.includes('view')) {
    return true
  }
  return false
}

const RESTRICTED_STAFF_EMAILS = new Set<string>([
  'talha@swk.property',
  'talha@swk.properties',
  'talha@swkpropertiesuae.com',
  'fareed@swk.property',
  'fareed@swk.properties',
  'fareed@swkpropertiesuae.com',
  'fareed@swk.rent',
  'shahid@swk.property',
  'shahid@swk.properties',
  'shahid@swkpropertiesuae.com',
  'shahid@swk.rent',
  'umar@swk.property',
  'umar@swk.properties',
  'umar@swkpropertiesuae.com',
  'umar@swk.rent',
  'saifullah@swk.property',
  'saifullah@swk.properties',
  'saifullah@swkpropertiesuae.com',
  'sanketh@swk.property',
  'sanketh@swk.properties',
  'sanketh@swkpropertiesuae.com',
  'sanketh@swk.rent',
  'asif@swk.properties',
  'asif@swk.property',
  'asif@swkpropertiesuae.com',
  'asif@swk.rent',
])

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
  'daily_reports',
  'knowledge_articles',
  'staff_qualifications',
  'activity_skill_rules',
  'communities',
  'developers',
  'dld_market_transactions',
  'real_estate_news',
  'branches',
  'departments',
])

export const RESTRICTED_STAFF_SELF_SCOPED_ENTITIES = new Set<string>([
  'attendance',
  'attendance_events',
  'leave_requests',
  'daily_reports',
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

export function isSwkCompanyEmail(email: string | null | undefined): boolean {
  const e = String(email || '').trim().toLowerCase()
  return e.endsWith('@swk.properties') || e.endsWith('@swk.property') || e.endsWith('@swkpropertiesuae.com') || e.endsWith('@swk.rent')
}

export function isOwnerSwkUser(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id || isRestrictedStaffUser(user)) return false
  const email = String(user.email || '').trim().toLowerCase()
  const role = String(user.role_name || user.role || '').trim().toLowerCase()
  if (role && role !== 'owner') return false
  return email === 'shabib@swk.properties'
}

export function isAdminSwkUser(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id || isRestrictedStaffUser(user)) return false
  const email = String(user.email || '').trim().toLowerCase()
  const role = String(user.role_name || user.role || '').trim().toLowerCase()
  if (role && role !== 'admin') return false
  if (email === 'admin@swk.properties') return true
  return email === 'demo@swkpropertiesuae.com' && role === 'admin'
}

/** Hardcoded sole Operations Manager (Mohammad Haseeb) — manages all operational staff actions and reports directly to Owner Shabib Siraj. */
export function isManagerSwkUser(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id || isRestrictedStaffUser(user)) return false
  const email = String(user.email || '').trim().toLowerCase()
  const role = String(user.role_name || user.role || '').trim().toLowerCase()
  if (role && role !== 'manager') return false
  return MANAGER_EMAILS.has(email)
}

/** Hardcoded Independent profile (Mohammed Islam / Rex) — independent of Manager Haseeb and all company operations; major brokerage access only. */
export function isIndependentExecutiveUser(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; emp_no?: string | null; emp_code?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id) return false
  const email = String(user.email || '').trim().toLowerCase()
  const role = String(user.role_name || user.role || '').trim().toLowerCase()
  const empNo = String(user.emp_no || user.emp_code || '').trim().toUpperCase()
  if (INDEPENDENT_EMAILS.has(email) || empNo === 'EMP-REX') return true
  return role === 'independent'
}

/**
 * Owner Shabib Siraj, system Admin, and Independent profile (Rex) are exempt from staff attendance
 * contemptor tracking, mandatory daily-report escalations, and Manager Haseeb's staff supervision rosters.
 */
export function isExemptFromOperationalTracking(
  subject: { email?: string | null; name?: string | null; role?: string | null; role_name?: string | null; designation?: string | null; role_title?: string | null; emp_no?: string | null; emp_code?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!subject) return false
  const email = String(subject.email || '').trim().toLowerCase()
  const name = String(subject.name || '').trim()
  const role = String(subject.role_name || subject.role || '').trim().toLowerCase()
  const title = String(subject.designation || subject.role_title || '').trim().toLowerCase()
  const empNo = String(subject.emp_no || subject.emp_code || '').trim().toUpperCase()
  if (OWNER_EMAILS.has(email) || ADMIN_EMAILS.has(email) || INDEPENDENT_EMAILS.has(email)) return true
  if (empNo === 'EMP-OWNER' || empNo === 'EMP-ADMIN' || empNo === 'EMP-REX') return true
  if (role === 'owner' || role === 'admin' || role === 'independent') return true
  if (/shabib/i.test(name) || /owner/i.test(title) || /independent/i.test(title)) return true
  return false
}

/**
 * Checks whether the user has full operational access (Owner, Admin, Operations Manager Haseeb, or demo admin).
 */
export function isFullAccessSwkUser(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id || isRestrictedStaffUser(user)) return false
  const email = String(user.email || '').trim().toLowerCase()
  const role = String(user.role_name || user.role || '').trim().toLowerCase()
  if (email === 'demo@swkpropertiesuae.com') return role === 'admin'
  return isElevatedCanonicalEmail(email)
}

export function isRestrictedStaffUser(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id) return false
  const email = String(user.email || '').trim().toLowerCase()
  const role = String(user.role_name || user.role || '').trim().toLowerCase()
  if (role === 'staff (attendance & general)') return true
  if (isElevatedCanonicalEmail(email)) return false
  if (INDEPENDENT_EMAILS.has(email) || role === 'independent') return false
  if (email === 'demo@swkpropertiesuae.com' && role === 'admin') return false
  if (isSwkCompanyEmail(email)) {
    const fixed = hardcodedAccountFor(email)
    if (fixed) {
      const fixedIsElevated = fixed.roleName === 'Owner' || fixed.roleName === 'Admin' || fixed.roleName === 'Manager'
      if (fixedIsElevated && !isElevatedCanonicalEmail(email) && !(email === 'manager@swkpropertiesuae.com' && role === 'manager')) {
        return true
      }
      return fixed.roleName === 'Staff (Attendance & General)'
    }
    if (role === 'hr' || role === 'office admin') return false
    return true
  }
  if (role && role !== 'staff (attendance & general)') return false
  if (RESTRICTED_STAFF_EMAILS.has(email)) return true
  if (email.endsWith('@swk.property') && !FULL_ACCESS_EMAILS.has(email)) return true
  return false
}

/**
 * Sales agents with the Sales Desk: their own deal board, inventory, viewings, NOC applications,
 * new contacts and day pipeline (in SWK OS, the SWK OS app and SWK Inside). Each agent sees and
 * edits only their own entries; the Owner, Admin and Operations Manager see everyone's.
 */
export const SALES_DESK_AGENT_EMAILS: ReadonlySet<string> = new Set([
  'fareed@swk.rent',
  'shahid@swk.rent',
  'talha@swk.properties',
  'saifullah@swk.properties',
  'sanketh@swk.rent',
  'asif@swk.properties',
])

type AccessUser = { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined

/** True for the named sales agents (by primary email or any alias). */
export function isSalesDeskAgent(user: AccessUser): boolean {
  if (!user || user.party_id) return false
  const fixed = hardcodedAccountFor(user.email)
  return Boolean(fixed && SALES_DESK_AGENT_EMAILS.has(fixed.email.toLowerCase()))
}

/** Owner, Admin and Operations Manager oversee every agent's Sales Desk. */
export function canSuperviseSalesDesk(user: AccessUser): boolean {
  if (!user || user.party_id || isRestrictedStaffUser(user)) return false
  const email = String(user.email || '').trim().toLowerCase()
  return isElevatedCanonicalEmail(email) || MANAGER_EMAILS.has(email) || (email === 'demo@swkpropertiesuae.com')
}

export function canUseSalesDesk(user: AccessUser): boolean {
  return isSalesDeskAgent(user) || canSuperviseSalesDesk(user)
}

/** Owner, Admin and HR hand out the numbers of a calling list. */
export function canAssignCalls(user: Parameters<typeof recordVisibility>[0]): boolean {
  return recordVisibility(user) === 'all' || (canViewEmployeeRecords(user) && !isManagerSwkUser(user))
}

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
    '/mobile-apps',
    '/customise-ui',
    '/sidebar',
    // Custom lists the Owner shared with all staff (the server still checks each list's visibility).
    '/lists',
    // Sales Desk (each agent's own deal board, inventory, viewings, NOCs and contacts; the server checks who may use it).
    '/sales-desk',
    // Own daily work, next-day plan and own attendance month (the server returns only their own rows).
    '/daily-work',
    '/attendance-sheet',
    // Own entries as sheets, own expenses and claims, own numbers to call.
    '/sheets',
    '/expenses-claims',
    '/my-calls',
    // SWK Real Estate Academy is open to every staff member.
    '/academy',
    // Social Media Studio (staff upload videos/content, Admin/IT return edited files, daily platform updates).
    '/social-media',
    // Bayut & Portal Inventory + Simple Inventory Quick-Add (submission requires Manager Haseeb -> Owner Shabib approval).
    '/portals',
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

/** Employee records (and the Access & usage view) open only for the Owner and the Admin. */
export function canOpenEmployeeRecords(
  user: { email?: string | null; role?: string | null; role_name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id || isRestrictedStaffUser(user)) return false
  return isOwnerSwkUser(user) || isAdminSwkUser(user)
}

/** Employee records open for the Owner, the Admin, the Operations Manager (Haseeb) and HR-role staff (Rahaba). Handover custody and Access & usage stay Owner/Admin only (canOpenEmployeeRecords). */
export function canViewEmployeeRecords(
  user: { email?: string | null; role?: string | null; role_name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id || isRestrictedStaffUser(user)) return false
  const e = String(user.email ?? '').trim().toLowerCase()
  if (String(user.role_name || user.role || '').trim().toLowerCase() === 'hr') return true
  return canOpenEmployeeRecords(user) || MANAGER_EMAILS.has(e)
}

/**
 * HARD RULE: Document Templates (Letter Studio & doc_templates) are restricted STRICTLY to
 * Owner, Admin, HR, and Office Admin. Operations Manager (Haseeb), sales/leasing agents,
 * viewers, and portal users are blocked.
 */
export function canAccessDocumentTemplates(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  if (!user || user.party_id || isRestrictedStaffUser(user)) return false
  if (isOwnerSwkUser(user) || isAdminSwkUser(user)) return true
  const role = String(user.role_name || user.role || '').trim().toLowerCase()
  if (role === 'hr' || role === 'office admin') return true
  const email = String(user.email || '').trim().toLowerCase()
  const fixed = hardcodedAccountFor(email)
  if (fixed && (fixed.roleName === 'Owner' || fixed.roleName === 'Admin' || fixed.roleName === 'HR' || fixed.roleName === 'Office Admin')) {
    return true
  }
  return false
}

/**
 * HARD RULE: ONLY the Supreme Owner (shabib@swk.properties) can apply the Company Seal
 * and Authorized Owner Signature directly without prior approval.
 * Admin, HR, and Office Admin MUST obtain explicit Owner approval before applying them.
 */
export function canUseCompanySealDirectly(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  return isOwnerSwkUser(user)
}

/** Roles eligible to request Owner approval to attach the Company Seal & Signature. */
export function canRequestCompanySeal(
  user: { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined,
): boolean {
  return canAccessDocumentTemplates(user)
}

/** Password pattern for every hardcoded account except the Manager: first part of the email, capitalised, + '@swk2026' (Shabib@swk2026). */
export function swkPatternPassword(email: string): string {
  const local = String(email).split('@')[0]
  return local.charAt(0).toUpperCase() + local.slice(1).toLowerCase() + '@swk2026'
}

/** Office Admin role permissions (Meenakshi): front office, documents, calendar, support and walk-in enquiries. No finance, deals or settings. */
export const OFFICE_ADMIN_PERMISSIONS: Record<string, string[]> = {
  dashboard: ['view'],
  crm: ['view', 'create'],
  documents: ['view', 'create', 'edit', 'export'],
  projects: ['view', 'create', 'edit'],
  support: ['view', 'create', 'edit'],
  hr: ['view', 'create'],
  masters: ['view'],
  ai: ['view', 'create'],
}

/** HR role permissions (Rahaba Azeez): full HR & payroll with approvals, HR documents, no deals or finance. */
export const HR_ROLE_PERMISSIONS: Record<string, string[]> = {
  dashboard: ['view'],
  hr: ['view', 'create', 'edit', 'delete', 'approve', 'export'],
  documents: ['view', 'create', 'edit', 'export'],
  projects: ['view', 'create', 'edit', 'export'],
  masters: ['view'],
  reports: ['view', 'export'],
  ai: ['view', 'create'],
}

const MAJOR_CRUD_EXPORT = ['view', 'create', 'edit', 'delete', 'export']
/**
 * Independent profile permissions (Mohammed Islam / Rex):
 * Full access to all major real estate & brokerage workspaces (CRM, Deals/Sales, Properties, Mandates,
 * Transactions, Leases, Client Documents, Projects, Compliance, Reports, Masters, AI) without any
 * company operations (no admin, HR/staff/attendance, finance/expenses/payroll, assets, support, website, or approvals).
 */
export const INDEPENDENT_EXECUTIVE_PERMISSIONS: Record<string, string[]> = {
  dashboard: ['view'],
  crm: MAJOR_CRUD_EXPORT,
  sales: MAJOR_CRUD_EXPORT,
  properties: MAJOR_CRUD_EXPORT,
  mandates: MAJOR_CRUD_EXPORT,
  transactions: MAJOR_CRUD_EXPORT,
  leases: MAJOR_CRUD_EXPORT,
  documents: ['view', 'create', 'edit', 'export'],
  projects: MAJOR_CRUD_EXPORT,
  compliance: ['view', 'create', 'edit', 'export'],
  reports: ['view', 'export'],
  masters: ['view'],
  ai: ['view', 'create'],
}

const ALL_MOD = ['view', 'create', 'edit', 'delete', 'approve', 'export']
/** Operations Manager (Mohammad Haseeb — sole hardcoded manager): full operational access; administration is view-only. */
export const MANAGER_PERMISSIONS: Record<string, string[]> = {
  dashboard: ALL_MOD, crm: ALL_MOD, sales: ALL_MOD, properties: ALL_MOD, mandates: ALL_MOD,
  transactions: ALL_MOD, leases: ALL_MOD, finance: ALL_MOD, assets: ALL_MOD, hr: ALL_MOD,
  support: ALL_MOD, projects: ALL_MOD, documents: ALL_MOD, compliance: ALL_MOD, ai: ALL_MOD,
  reports: ALL_MOD, masters: ALL_MOD, admin: ['view'],
}

/**
 * HARD RULE: the access of every SWK staff account is fixed here in code, by email.
 * The database role and its permission set are ignored for these accounts, so no screen, API call,
 * role edit or user edit can give a person more (or less) than this table. Change access only here.
 */
export const HARDCODED_ROLE_PERMISSIONS: Record<SwkHardcodedStaffAccount['roleName'], '*' | Record<string, string[]>> = {
  Owner: '*',
  Admin: '*',
  Manager: MANAGER_PERMISSIONS,
  Independent: INDEPENDENT_EXECUTIVE_PERMISSIONS,
  HR: HR_ROLE_PERMISSIONS,
  'Office Admin': OFFICE_ADMIN_PERMISSIONS,
  'Staff (Attendance & General)': RESTRICTED_STAFF_PERMISSIONS,
}

/** The fixed account (and so the fixed role) behind an email or one of its aliases. */
export function hardcodedAccountFor(email: string | null | undefined): SwkHardcodedStaffAccount | undefined {
  const e = String(email || '').trim().toLowerCase()
  if (!e) return undefined
  return SWK_STAFF_ACCOUNTS.find(a => a.email.toLowerCase() === e || a.aliases.some(x => x.toLowerCase() === e))
}

export interface HierarchySubject {
  id?: number | null
  email?: string | null
  name?: string | null
  role?: string | null
  role_name?: string | null
  designation?: string | null
  role_title?: string | null
  party_id?: number | null
}

/**
 * Institutional seniority score used to enforce task assignment hierarchy across Web OS & Mobile.
 * Owner (100) > Admin (90) > Operations Manager (80) > Director/Head (70) > Independent (60)
 * > HR/Office Admin (55) > BDM/Team Lead/Senior Advisor (50) > Advisor/Consultant/Coordinator/Staff (30).
 */
export function staffHierarchyRank(subject: HierarchySubject | null | undefined): number {
  if (!subject || subject.party_id) return 0
  const email = String(subject.email || '').trim().toLowerCase()
  const role = String(subject.role_name || subject.role || '').trim().toLowerCase()
  const fixed = hardcodedAccountFor(email)
  const title = String(subject.designation || subject.role_title || fixed?.designation || '').trim().toLowerCase()

  if (OWNER_EMAILS.has(email) || fixed?.roleName === 'Owner' || role === 'owner') return 100
  if (ADMIN_EMAILS.has(email) || fixed?.roleName === 'Admin' || role === 'admin' || (email === 'demo@swkpropertiesuae.com' && role === 'admin')) return 90
  if (MANAGER_EMAILS.has(email) || fixed?.roleName === 'Manager' || role === 'manager') return 80
  if (INDEPENDENT_EMAILS.has(email) || fixed?.roleName === 'Independent' || role === 'independent') return 60
  if (fixed?.roleName === 'HR' || role === 'hr' || fixed?.roleName === 'Office Admin' || role === 'office admin') return 55
  if (/^\s*(owner|managing director)\b/.test(title)) return 100
  if (/\boperations manager\b|\bgeneral manager\b|\bsales manager\b|\bmanager\b/.test(title)) return 80
  if (/\bdirector\b|\bhead of\b|\bvp\b|\bchief\b/.test(role) || /\bdirector\b|\bhead of\b|\bvp\b|\bchief\b/.test(title)) return 70
  if (/\bsenior\b|\bteam lead\b|\bbdm\b|\bsupervisor\b|\blead\b/.test(role) || /\bsenior\b|\bteam lead\b|\bbdm\b|\bsupervisor\b|\blead\b/.test(title)) return 50
  return 30
}

/**
 * HARD RULE: Nobody can assign a task to an Owner or to anyone senior to them in the job hierarchy.
 * - Anyone may assign a task to themselves.
 * - The Owner (rank 100) may assign a task to anyone.
 * - Management/staff may only assign to people strictly below them (or operational peers <= 40),
 *   and NEVER to an Owner or anyone with a higher seniority rank.
 */
export function canAssignTaskTo(
  assigner: HierarchySubject | null | undefined,
  assignee: HierarchySubject | null | undefined,
): boolean {
  if (!assigner || !assignee || assigner.party_id || assignee.party_id) return false
  if (assigner.id != null && assignee.id != null && Number(assigner.id) === Number(assignee.id)) return true
  const assignerEmail = String(assigner.email || '').trim().toLowerCase()
  const assigneeEmail = String(assignee.email || '').trim().toLowerCase()
  if (assignerEmail && assigneeEmail && assignerEmail === assigneeEmail) return true

  const assignerRank = staffHierarchyRank(assigner)
  const assigneeRank = staffHierarchyRank(assignee)

  // Owner can assign to anyone
  if (assignerRank >= 100) return true
  // Nobody else can ever assign a task to the Owner
  if (assigneeRank >= 100) return false
  // Nobody can assign a task to someone senior to them
  if (assigneeRank > assignerRank) return false
  // Leadership ranks (Manager 80, Admin 90) cannot be assigned tasks by same-tier peers
  if (assigneeRank >= 80 && assignerRank <= assigneeRank) return false
  return true
}

export type RecordVisibility = 'all' | 'team' | 'own'

/**
 * HARD RULE (Owner's instruction, checked by tests/role-visibility.ts on every deployment):
 * Owner and Admin see everyone's leads, enquiries, deals and pipeline; the Operations Manager sees his
 * departments' (not the Owner's or the Independent advisor's); everyone else sees only their own.
 * src/server/domain/deal-scope.ts turns this into the database filter. Change visibility only here.
 */
export function recordVisibility(user: (NonNullable<AccessUser> & { permissions?: unknown }) | null | undefined): RecordVisibility {
  if (!user || user.party_id) return 'own'
  if (isOwnerSwkUser(user) || isAdminSwkUser(user)) return 'all'
  if (isManagerSwkUser(user)) return 'team'
  if (hardcodedAccountFor(user.email) || isRestrictedStaffUser(user)) return 'own'
  // Accounts outside the fixed staff table: only administrators and sales directors oversee others.
  const p = user.permissions as '*' | Record<string, string[]> | undefined
  if (p === '*' || p?.admin?.length || p?.sales_director?.length) return 'all'
  return 'own'
}
