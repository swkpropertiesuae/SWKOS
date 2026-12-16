import { q } from '../db'
import { config } from '../config'
import { createRecord,getDef,SYSTEM_CTX } from '../engine'
import { hmacWithAppSecret } from '../settings'
import { nowIso } from '../util'
import * as D from './data'
import { seedCompanyDocuments } from './company-documents'
import { seedCompliance } from './compliance'
import { syncStudioLibrary } from '../studio/library'
import { hashPassword,verifyPassword } from '../auth'
import {
  SWK_STAFF_ACCOUNTS,
  RETIRED_STAFF_EMAILS,
  OWNER_EMAILS,
  ADMIN_EMAILS,
  RESTRICTED_STAFF_PERMISSIONS,
  OFFICE_ADMIN_PERMISSIONS,
  HR_ROLE_PERMISSIONS,
  INDEPENDENT_EXECUTIVE_PERMISSIONS,
  MANAGER_PERMISSIONS,
  hardcodedAccountFor,
  swkPatternPassword,
  type SwkHardcodedStaffAccount,
} from '../../shared/swk-staff-access'
import { SWK_COMPANY_ADDRESS,SWK_COMPANY_EMAIL,SWK_COMPANY_PHONE,SWK_TRADE_LICENSE } from '../../shared/corporate-footer'
import { seedUaeDevelopersAndCommunities } from '../domain/uae-catalog-sync'
import crypto from 'node:crypto'

function generateInitialPassword(): string {
  return crypto.randomBytes(16).toString('base64url') + 'aA1!'
}

function resolveStaffAccountPassword(acc: SwkHardcodedStaffAccount): string {
  // Production: NEVER use repo-disclosed pattern passwords (Firstname@swk2026) for leadership accounts.
  // Leadership reads from env secrets (or random generated in config); non-leadership accounts use an explicit initialPassword when configured for onboarding (with must_change_password = 1) or a per-user random initial password.
  if (acc.roleName === 'Owner') return config.accounts.ownerPassword
  if (acc.roleName === 'Admin') return config.accounts.adminSwkPassword
  if (process.env.SWK_DEV_FIXTURE_PASSWORD && !config.isProd) return process.env.SWK_DEV_FIXTURE_PASSWORD
  // MANAGER_PASSWORD belongs exclusively to Mohammad Haseeb (the sole hardcoded Operations Manager).
  if (acc.email === 'haseeb@swk.properties') return config.accounts.managerPassword
  if (acc.initialPassword) return acc.initialPassword
  if (config.isProd) return generateInitialPassword()
  return config.accounts.bdmPassword
}

const idOf = (table: string, col: string, val: string) => q.val<number>(`SELECT id FROM ${table} WHERE ${col} = ? AND deleted_at IS NULL`, val)

export async function seedReference(opts: { users?: boolean; demo?: boolean } = {}) {
  const seededSet = new Set(q.all<{ key: string }>(`SELECT key FROM settings WHERE key LIKE 'seed:%'`).map(r => r.key))
  const done = (g: string) => seededSet.has(`seed:${g}`)
  const mark = (g: string) => {
    seededSet.add(`seed:${g}`)
    q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, `seed:${g}`, nowIso())
  }
  const withUsers = opts.users !== false
  const mk = (key: string, payload: Record<string, any>) => createRecord(getDef(key), payload, SYSTEM_CTX)

  if (!done('branches')) {
    mk('branches', {
      code: 'DXB',
      name: 'Dubai – Head Office (Al Saqr Building, SZR)',
      address: SWK_COMPANY_ADDRESS,
      city: 'Dubai',
      country: 'United Arab Emirates',
      wifi_ssid: 'SWK-Office-SZR',
      gps_lat: '25.213925',
      gps_lng: '55.277978',
      geofence_radius_m: 100,
      phone: SWK_COMPANY_PHONE,
      email: SWK_COMPANY_EMAIL,
      trade_license: SWK_TRADE_LICENSE,
      is_head_office: true,
      active: true,
    })
    mark('branches')
  }
  if (!done('branches_szr_v4')) {
    const dxbId = idOf('branches', 'code', 'DXB')
    if (dxbId) {
      q.run(
        `UPDATE branches SET
          name = CASE WHEN name = 'Dubai – Head Office' OR name IS NULL OR name = '' THEN ? ELSE name END,
          address = CASE WHEN address IS NULL OR address = '' THEN ? ELSE address END,
          gps_lat = COALESCE(NULLIF(gps_lat, ''), '25.213925'),
          gps_lng = COALESCE(NULLIF(gps_lng, ''), '55.277978'),
          geofence_radius_m = COALESCE(geofence_radius_m, 100),
          phone = COALESCE(NULLIF(phone, ''), ?),
          email = COALESCE(NULLIF(email, ''), ?),
          trade_license = COALESCE(NULLIF(trade_license, ''), ?),
          updated_at = ?
         WHERE id = ?`,
        'Dubai – Head Office (Al Saqr Building, SZR)',
        SWK_COMPANY_ADDRESS,
        SWK_COMPANY_PHONE,
        SWK_COMPANY_EMAIL,
        SWK_TRADE_LICENSE,
        nowIso(),
        dxbId,
      )
    }
    mark('branches_szr_v4')
  }
  if (!done('legal_entity')) {
    const id = mk('legal_entities', { code: 'SWK', name: 'SWK Properties L.L.C.', base_currency: config.baseCurrency, is_default: true, active: true }).id
    q.run(`UPDATE branches SET legal_entity_id = ? WHERE legal_entity_id IS NULL`, id)
    mark('legal_entity')
  }
  if (!done('departments')) {
    for (const [code, name] of [
      ['OFFPLAN', 'Sales of Off-Plan Projects'],
      ['SECONDARY', 'Secondary Projects'],
      ['LEASING', 'Leasing Department'],
      ['OPS', 'Operations'],
      ['SAL', 'Sales & Business Development'],
      ['LEA', 'Leasing'],
      ['PM', 'Property Management'],
      ['ACC', 'Accounts & Finance'],
      ['DOC', 'Documentation & Conveyancing'],
      ['HR', 'Human Resources'],
      ['IT', 'BDM, Digital Marketing & IT'],
      ['MGT', 'Management'],
    ]) mk('departments', { code, name })
    mark('departments')
  }
  if (!done('departments_swk_v2')) {
    for (const [code, name] of [
      ['OFFPLAN', 'Sales of Off-Plan Projects'],
      ['SECONDARY', 'Secondary Projects'],
      ['LEASING', 'Leasing Department'],
      ['IT', 'BDM, Digital Marketing & IT'],
    ]) {
      if (!idOf('departments', 'code', code)) mk('departments', { code, name })
    }
    mark('departments_swk_v2')
  }
  if (!done('departments_swk_v4')) {
    for (const [code, name] of [
      ['BDM', 'Business Development (BDM)'],
      ['MKT', 'Digital Marketing'],
      ['FIN', 'Finance'],
    ]) {
      if (!idOf('departments', 'code', code)) mk('departments', { code, name })
    }
    mark('departments_swk_v4')
  }
  if (!done('roles')) {
    const V = ['view'], VE = ['view', 'export'], CRUD = ['view', 'create', 'edit', 'delete', 'export'], CE = ['view', 'create', 'edit', 'export'], ALL_MOD = ['view', 'create', 'edit', 'delete', 'approve', 'export']
    const roles = [
      { name: 'Admin', description: 'Full-Access System & Operations Administrator (admin@swk.properties) – Complete operational, CRM, ERP, finance, HR, portal & system administration access across SWK Properties OS, operating under the direct supervisory control of Owner Shabib Siraj (shabib@swk.properties)', system: true, permissions: '*' },
      { name: 'Owner', description: 'Company Owner & Managing Director (shabib@swk.properties – Shabib Siraj) – Supreme authority over all company operations, approvals, deletions, and direct supervisory control over admin@swk.properties', system: true, permissions: '*' },
      {
        name: 'Manager',
        description: 'Manager (Mohammad Haseeb) – Majority operational access; administrative decisions and record deletions require Owner approval',
        system: true,
        permissions: {
          dashboard: ALL_MOD, crm: ALL_MOD, sales: ALL_MOD, properties: ALL_MOD, mandates: ALL_MOD,
          transactions: ALL_MOD, leases: ALL_MOD, finance: ALL_MOD, assets: ALL_MOD, hr: ALL_MOD,
          support: ALL_MOD, projects: ALL_MOD, documents: ALL_MOD, compliance: ALL_MOD, ai: ALL_MOD,
          reports: ALL_MOD, masters: ALL_MOD, admin: V,
        },
      },
      {
        name: 'BDM & IT Admin',
        description: 'BDM & IT Admin (Talha Shabbir) – CRM, ERP, Digital Marketing, Portal Syndication (Bayut/Dubizzle) & IT Administration',
        system: true,
        permissions: {
          dashboard: ALL_MOD, crm: ALL_MOD, sales: ALL_MOD, properties: ALL_MOD, mandates: ALL_MOD,
          transactions: CE, leases: ALL_MOD, finance: VE, assets: CE, hr: V,
          support: ALL_MOD, projects: ALL_MOD, documents: ALL_MOD, compliance: VE, ai: ALL_MOD,
          reports: ALL_MOD, masters: ALL_MOD, admin: ['view', 'create', 'edit', 'export'],
        },
      },
      {
        name: 'Sales Advisor',
        description: 'Sales Advisor (Company Visa, Zero Basic Salary, 50-50% Commission Split with SWK Properties)',
        system: true,
        permissions: { dashboard: V, crm: CRUD, sales: [...CRUD, 'approve', 'export'], properties: CE, mandates: CE, transactions: CE, leases: CE, hr: CE, documents: CE, support: CE, projects: CRUD, reports: VE, masters: V },
      },
      { name: 'Sales', description: 'CRM, quotations and customer follow-up (Sales Advisor 50/50 split)', permissions: { dashboard: V, crm: CRUD, sales: [...CRUD, 'approve', 'export'], properties: CE, mandates: CE, transactions: CE, leases: CE, hr: CE, documents: CE, support: CE, projects: CRUD, reports: VE, masters: V } },
      { name: 'Operations', description: 'Deals, leases, transactions and properties', permissions: { dashboard: V, crm: V, sales: CRUD, leases: CRUD, transactions: CRUD, properties: CRUD, mandates: CRUD, hr: CE, compliance: V, documents: CRUD, support: CE, projects: CRUD, reports: VE, masters: V } },
      { name: 'Accounts', description: 'Invoicing, bills, banking and financial reports', permissions: { dashboard: V, crm: V, sales: V, finance: [...CRUD, 'approve'], documents: CE, reports: VE, masters: CE, hr: V, leases: CRUD } },
      { name: 'Property Mgmt', description: 'Leases, maintenance and inspections', permissions: { dashboard: V, sales: V, leases: CRUD, documents: CE, projects: CE, masters: V } },
      { name: 'HR', description: 'Employees, leave, attendance and payroll', permissions: { dashboard: V, hr: [...CRUD, 'approve'], documents: CE, projects: CE, masters: V } },
      { name: 'Viewer', description: 'Read-only access to business modules', permissions: { dashboard: V, crm: V, sales: V, leases: V, transactions: V, properties: V, finance: V, support: V, projects: V, documents: V, reports: V } },
      { name: 'Customer Portal', description: 'External customers — own deals, invoices and documents only', permissions: { dashboard: V, crm: V, sales: V, finance: V, leases: V, mandates: V, transactions: V, documents: V, support: ['view', 'create'] } },
    ]
    for (const r of roles) mk('roles', { name: r.name, description: r.description, is_system: r.system || false, permissions: r.permissions })
    q.run(`UPDATE roles SET is_system = 1 WHERE name IN ('Admin','Owner','Manager','BDM & IT Admin','Sales Advisor')`)
    mark('roles')
  }
  if (!done('roles_swk_v2')) {
    const V = ['view'], VE = ['view', 'export'], CRUD = ['view', 'create', 'edit', 'delete', 'export'], CE = ['view', 'create', 'edit', 'export'], ALL_MOD = ['view', 'create', 'edit', 'delete', 'approve', 'export']
    if (!idOf('roles', 'name', 'Owner')) mk('roles', { name: 'Owner', description: 'Company Owner & Managing Director (shabib@swk.properties – Shabib Siraj) – Supreme authority over all company operations, approvals, deletions, and direct supervisory control over admin@swk.properties', is_system: true, permissions: '*' })
    if (!idOf('roles', 'name', 'BDM & IT Admin')) mk('roles', { name: 'BDM & IT Admin', description: 'BDM & IT Admin (Talha Shabbir) – CRM, ERP, Digital Marketing, Portal Syndication & IT Admin', is_system: true, permissions: { dashboard: ALL_MOD, crm: ALL_MOD, sales: ALL_MOD, properties: ALL_MOD, mandates: ALL_MOD, transactions: CE, leases: ALL_MOD, finance: VE, assets: CE, hr: V, support: ALL_MOD, projects: ALL_MOD, documents: ALL_MOD, compliance: VE, ai: ALL_MOD, reports: ALL_MOD, masters: ALL_MOD, admin: ['view', 'create', 'edit', 'export'] } })
    if (!idOf('roles', 'name', 'Sales Advisor')) mk('roles', { name: 'Sales Advisor', description: 'Sales Advisor (Company Visa, Zero Basic Salary, 50-50% Commission Split)', is_system: true, permissions: { dashboard: V, crm: CRUD, sales: [...CRUD, 'approve', 'export'], properties: CE, mandates: CE, transactions: CE, leases: CE, hr: CE, documents: CE, support: CE, projects: CRUD, reports: VE, masters: V } })
    mark('roles_swk_v2')
  }
  // Staff accounts come only from ensureHardcodedSwkStaffAccounts (owner, admin, manager and staff @swk.properties); no legacy @swkpropertiesuae.com users.
  if (!done('countries')) {
    const names = new Intl.DisplayNames(['en'], { type: 'region' })
    for (const code of D.ISO_COUNTRIES) {
      let name = code
      try { name = names.of(code) ?? code } catch { /* keep code */ }
      const region = D.REGIONS.find(([, s]) => s.has(code))?.[0] ?? 'Other'
      mk('countries', { code, name, region, currency: D.CURRENCY_BY_COUNTRY[code] ?? null, active: true })
    }
    mark('countries')
  }
  if (!done('currencies')) {
    for (const [code, name, symbol] of D.CURRENCIES) mk('currencies', { code, name, symbol, rate: code === 'AED' ? 1 : code === 'USD' ? 3.6725 : null, active: true })
    mark('currencies')
  }
  if (!done('vat')) { for (const [code, name, rate, category] of D.VAT_CODES) mk('vat_codes', { code, name, rate, category }); mark('vat') }
  if (!done('terms')) { for (const [name, days] of D.PAYMENT_TERMS) mk('payment_terms', { name, days }); mark('terms') }
  if (!done('accounts')) {
    for (const [code, name, type, subtype, role] of D.ACCOUNTS) mk('accounts', { code, name, type, subtype, role: role ?? '', active: true })
    mark('accounts')
  }
  // Added after first release: databases created earlier receive the rounding account without disturbing their existing chart.
  if (!done('accounts_rounding')) {
    if (!idOf('accounts', 'code', '7910') && !q.val(`SELECT 1 FROM accounts WHERE role = 'rounding' AND deleted_at IS NULL`)) mk('accounts', { code: '7910', name: 'Rounding differences', type: 'Expense', subtype: 'Operating expense', role: 'rounding', active: true })
    mark('accounts_rounding')
  }
  if (!done('charges')) {
    for (const [code, name, applies_to, group, vat, inc, cost] of D.CHARGE_CODES) {
      mk('charge_codes', { code, name, applies_to, group, vat_code_id: idOf('vat_codes', 'code', vat), income_account_id: idOf('accounts', 'code', inc), cost_account_id: idOf('accounts', 'code', cost), active: true })
    }
    mark('charges')
  }
  if (!done('banks')) {
    mk('bank_accounts', { name: 'Main operating account (AED)', type: 'Bank', currency: 'AED', gl_account_id: idOf('accounts', 'code', '1100'), active: true })
    mk('bank_accounts', { name: 'Cash in hand', type: 'Cash', currency: 'AED', gl_account_id: idOf('accounts', 'code', '1000'), active: true })
    mk('bank_accounts', { name: 'Petty cash', type: 'Petty cash', currency: 'AED', gl_account_id: idOf('accounts', 'code', '1010'), active: true })
    mark('banks')
  }
  if (!done('communities') || !done('developers') || !done('uae_catalog_v5_masters')) {
    seedUaeDevelopersAndCommunities()
    mark('communities')
    mark('communities_swk_v2')
    mark('developers')
    mark('developers_swk_v4')
    mark('uae_catalog_v5_masters')
  }
  if (!done('compliance')) { seedCompliance({ demo: opts.demo }); mark('compliance') }
  if (!opts.demo && !done('company_documents_20261123')) {
    seedCompanyDocuments()
    mark('company_documents_20261015')
    mark('document_presentation_20261015')
    mark('company_documents_20261123')
  }
  if (withUsers && !opts.demo && !done('swk_staff_accounts_v2')) {
    ensureHardcodedSwkStaffAccounts()
    mark('swk_staff_accounts_v2')
  }
  // syncStudioLibrary() hashes library.json and skips in one query when up to date,
  // so existing deployments automatically refresh all built-in Document Studio templates.
  syncStudioLibrary()
}

/**
 * Ensures:
 * 1. The former Shabib Siraj Admin account is converted into the dedicated Full-Access Admin account
 *    (admin@swk.properties / Password: Admin@swk.properties) under Owner control.
 * 2. A fresh Owner account with full access (shabib@swk.properties / Password: Shabib@swk.properties)
 *    exists for Shabib Siraj with direct supervisory control over admin@swk.properties.
 * 3. The 6 official @swk.property staff accounts (Haseeb, Talha, Fareed, Shahid, Umar, Saifullah)
 *    exist with their hardcoded credentials, roles, and employee profiles.
 */
function findStaffUserRow(email: string): { id: number; email: string; password_hash: string; must_change_password: number; active: number } | undefined {
  const clean = email.trim().toLowerCase()
  const acc = hardcodedAccountFor(clean)
  const candidates = acc ? [acc.email.toLowerCase(), ...acc.aliases.map(a => a.toLowerCase())] : [clean]
  for (const cand of candidates) {
    const row = q.get<{ id: number; email: string; password_hash: string; must_change_password: number; active: number }>(
      `SELECT id, email, password_hash, must_change_password, active FROM users WHERE lower(email) = ? AND party_id IS NULL AND deleted_at IS NULL LIMIT 1`,
      cand,
    )
    if (row) return row
  }
  return undefined
}

/** A NEW Owner, Admin, or Manager password set as an environment secret takes effect on the next container start. The same secret is applied only once, so a personal password set later in the app is not overwritten on every restart. */
export function applyConfiguredPasswords(opts?: { forceEmails?: Set<string> }) {
  // The Admin cannot change the Owner (by design), so each leadership account has its own environment secret.
  const targets: [string | undefined, string, string, string][] = [
    [process.env.ADMIN_SWK_PASSWORD?.trim() || process.env.ADMIN_PASSWORD?.trim(), 'admin@swk.properties', 'pwsecret:admin', 'admin-secret:'],
    [process.env.OWNER_PASSWORD?.trim(), 'shabib@swk.properties', 'pwsecret:owner', 'owner-secret:'],
    [process.env.MANAGER_PASSWORD?.trim(), 'haseeb@swk.properties', 'pwsecret:manager', 'manager-secret:'],
  ]
  for (const [pw, email, key, salt] of targets) {
    if (!pw) continue
    const row = findStaffUserRow(email)
    if (!row) continue
    const mark = hmacWithAppSecret(salt + pw)
    const force = Boolean(opts?.forceEmails?.has(email))
    if (!force && q.val(`SELECT value FROM settings WHERE key = ?`, key) === mark) continue
    q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, mark, nowIso())
    if (verifyPassword(pw, row.password_hash)) {
      q.run(`UPDATE users SET must_change_password = 0, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?`, nowIso(), row.id)
      continue
    }
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?`, hashPassword(pw), nowIso(), row.id)
    q.run(`DELETE FROM sessions WHERE user_id = ?`, row.id)
    console.log(`Password for ${email} set from its environment secret.`)
  }
}

/**
 * Production recovery helper (hardened):
 * - NEVER falls back to predictable pattern passwords (Firstname@swk2026) for Owner, Admin, Manager, or any staff account.
 * - Restores Owner/Admin/Manager ONLY when their explicit environment secret is configured.
 * - Personal passwords (must_change_password = 0) and disabled accounts (active = 0) are NEVER touched.
 */
export function recoverFromRetiredPatternPasswords() {
  const retiredKey = 'pwreset:retire-swk2026-pattern'
  const recoveryKey = 'pwreset:recover-retired-2026-11-25'
  if (!config.isProd) return
  if (!q.val(`SELECT 1 FROM settings WHERE key = ?`, retiredKey)) return
  if (q.val(`SELECT 1 FROM settings WHERE key = ?`, recoveryKey)) return

  const envByEmail: Record<string, string | undefined> = {
    'admin@swk.properties': process.env.ADMIN_SWK_PASSWORD?.trim() || process.env.ADMIN_PASSWORD?.trim(),
    'shabib@swk.properties': process.env.OWNER_PASSWORD?.trim(),
    'haseeb@swk.properties': process.env.MANAGER_PASSWORD?.trim(),
  }
  const forceEnvEmails = new Set<string>()
  let recovered = 0

  for (const acc of SWK_STAFF_ACCOUNTS) {
    const email = acc.email.toLowerCase()
    const row = findStaffUserRow(email)
    if (!row || !row.active || !row.must_change_password) continue
    if (envByEmail[email]) {
      forceEnvEmails.add(email)
      recovered++
    }
  }

  if (forceEnvEmails.size > 0) {
    applyConfiguredPasswords({ forceEmails: forceEnvEmails })
  }

  q.run(
    `INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = excluded.updated_at`,
    recoveryKey,
    nowIso(),
  )
  console.log(`Recovered ${recovered} leadership account(s) from configured environment secrets.`)
}

/** Retired legacy hook — predictable @swk2026 pattern passwords are permanently disabled in production. */
export function applySwk2026Passwords() {
  const key = 'pwreset:swk2026-pattern'
  if (!config.isProd || q.val(`SELECT 1 FROM settings WHERE key = ?`, key)) return
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO NOTHING`, key, nowIso())
}

export const STAFF_DEMO_RESET_KEY_2026 = 'pwreset:staff-demo-swk2026-2026-12-10'

/**
 * One-time Owner-directed temporary demo password reset for every active internal staff user
 * EXCEPT Owner (shabib@swk.properties / role 'Owner') and Admin (admin@swk.properties / role 'Admin').
 *
 * - Sets each active non-Owner, non-Admin staff user's temporary demo password to `swkPatternPassword(email)`
 *   (e.g. Haseeb@swk2026, Fareed@swk2026, Shahid@swk2026, Talha@swk2026, Saifullah@swk2026, Rahaba@swk2026,
 *   Umar@swk2026, Sanketh@swk2026, Rex@swk2026).
 * - Sets `must_change_password = 1`, clears lockouts (`failed_logins = 0, locked_until = NULL`), and revokes
 *   active sessions so every staff member signs in with the temporary demo password and is immediately prompted
 *   (on both Web OS and Mobile App) to replace it with their own strong personal password.
 * - Strictly idempotent via `settings[STAFF_DEMO_RESET_KEY_2026]` so personal passwords chosen afterwards
 *   are NEVER overwritten on subsequent server restarts.
 */
export function applyStaffDemoPasswordReset2026() {
  if (!config.isProd) return
  if (q.val(`SELECT 1 FROM settings WHERE key = ?`, STAFF_DEMO_RESET_KEY_2026)) return
  const ts = nowIso()
  const excludedEmails = new Set<string>([
    ...OWNER_EMAILS,
    ...ADMIN_EMAILS,
    'demo@swkpropertiesuae.com',
    'system@swk.properties',
    String(config.demo.email || '').trim().toLowerCase(),
  ])
  const rows = q.all<{ id: number; email: string; role_name: string | null }>(
    `SELECT u.id, u.email, r.name AS role_name
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
      WHERE u.party_id IS NULL
        AND u.active = 1
        AND u.deleted_at IS NULL`,
  )
  let count = 0
  for (const row of rows) {
    const cleanEmail = String(row.email || '').trim().toLowerCase()
    const roleName = String(row.role_name || '').trim()
    if (!cleanEmail || excludedEmails.has(cleanEmail)) continue
    if (roleName === 'Owner' || roleName === 'Admin') continue
    const demoPw = hardcodedAccountFor(cleanEmail)?.initialPassword || swkPatternPassword(cleanEmail)
    q.run(
      `UPDATE users
          SET password_hash = ?,
              must_change_password = 1,
              failed_logins = 0,
              locked_until = NULL,
              updated_at = ?
        WHERE id = ? AND active = 1`,
      hashPassword(demoPw),
      ts,
      row.id,
    )
    q.run(`DELETE FROM sessions WHERE user_id = ?`, row.id)
    count++
  }
  q.run(
    `INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = excluded.updated_at`,
    STAFF_DEMO_RESET_KEY_2026,
    ts,
  )
  console.log(`Staff temporary demo password reset applied to ${count} account(s) (Owner & Admin excluded; must_change_password=1).`)
}

/**
 * One-time reset of non-Owner/non-Admin staff passwords.
 * Security invariants:
 * - NEVER resets Owner (shabib@swk.properties) or Admin (admin@swk.properties); leadership passwords
 *   are controlled strictly via OWNER_PASSWORD / ADMIN_SWK_PASSWORD in applyConfiguredPasswords().
 * - PASSWORD_RESET_SUFFIX NEVER applies to Owner, Admin, or Manager.
 * - Disabled users (active = 0) are NEVER reactivated.
 */
export function applyPasswordReset() {
  const id = process.env.PASSWORD_RESET_ID?.trim()
  if (!id) return
  const key = `pwreset:${id}`
  if (q.get(`SELECT 1 AS x FROM settings WHERE key = ?`, key)) return
  const suffix = process.env.PASSWORD_RESET_SUFFIX?.trim()
  const PROTECTED_EMAILS = new Set(['shabib@swk.properties', 'admin@swk.properties'])
  const set = (emails: string[], pw: string | undefined, mustChange = 1, allowSuffix = false) => {
    const cleanPw = pw?.trim()
    const useSuffix = allowSuffix && Boolean(suffix)
    if (!cleanPw && !useSuffix) return 0
    let n = 0
    for (const email of emails) {
      if (PROTECTED_EMAILS.has(email.toLowerCase())) continue
      const own = useSuffix ? email.split('@')[0] + suffix! : cleanPw!
      const row = findStaffUserRow(email)
      if (!row || !row.active) continue
      q.run(`UPDATE users SET password_hash = ?, must_change_password = ?, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ? AND active = 1`, hashPassword(own), mustChange, nowIso(), row.id)
      q.run(`DELETE FROM sessions WHERE user_id = ?`, row.id)
      n++
    }
    return n
  }
  const mgr = set(['haseeb@swk.properties'], process.env.MANAGER_PASSWORD, 1, false)
  const staff = set(
    SWK_STAFF_ACCOUNTS.filter(a => !a.fullAccess && a.roleName !== 'Manager').map(a => a.email),
    process.env.BDM_PASSWORD,
    1,
    true,
  )
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?)`, key, JSON.stringify(true), nowIso())
  console.log(`Password reset ${id}: manager ${mgr}, staff ${staff} account(s) (Owner/Admin excluded by policy).`)
}

/**
 * Removes explicitly deleted staff (e.g. Samarth) from active users, sessions, chat groups & employees.
 * Idempotent on every start so existing production DBs reflect the roster immediately.
 */
export function retireDeletedSwkStaff() {
  const ts = nowIso()
  for (const email of RETIRED_STAFF_EMAILS) {
    const users = q.all<{ id: number }>(`SELECT id FROM users WHERE lower(email) = ? AND deleted_at IS NULL`, email.toLowerCase())
    for (const u of users) {
      q.run(`DELETE FROM sessions WHERE user_id = ?`, u.id)
      try { q.run(`DELETE FROM chat_members WHERE user_id = ?`, u.id) } catch { /* chat tables optional in tests */ }
      q.run(`UPDATE users SET active = 0, deleted_at = ?, updated_at = ? WHERE id = ?`, ts, ts, u.id)
    }
    q.run(`UPDATE employees SET status = 'Terminated', deleted_at = ?, updated_at = ? WHERE lower(email) = ? AND deleted_at IS NULL`, ts, ts, email.toLowerCase())
    try {
      q.run(`UPDATE agents SET deleted_at = ?, updated_at = ? WHERE lower(email) = ? AND deleted_at IS NULL`, ts, ts, email.toLowerCase())
    } catch { /* agents table optional in minimal tests */ }
  }
  q.run(
    `UPDATE employees SET status = 'Terminated', deleted_at = ?, updated_at = ? WHERE emp_no IN ('EMP-SAMARTH', 'EMP-MEENAKSHI', 'EMP-HAMZA', 'EMP-AREEBA') AND deleted_at IS NULL`,
    ts,
    ts,
  )
  try {
    q.run(
      `UPDATE agents SET deleted_at = ?, updated_at = ? WHERE lower(name) IN ('meenakshi', 'hamza tariq', 'areeba mansoor') AND deleted_at IS NULL`,
      ts,
      ts,
    )
  } catch { /* agents table optional */ }
}

/**
 * Runs on every start. Moves a staff user whose official email changed (fareed@swk.properties -> fareed@swk.rent),
 * retires removed staff (Samarth), syncs display names (Sanketh -> Sanket Katariya),
 * and creates any roster account that has no user yet. NEVER changes any existing user's password or email.
 */
export function syncSwkStaffRoster() {
  retireDeletedSwkStaff()
  const staffRoleId = idOf('roles', 'name', 'Staff (Attendance & General)')
  const independentRoleId = idOf('roles', 'name', 'Independent')
  const managerRoleId = idOf('roles', 'name', 'Manager')
  const dxb = idOf('branches', 'code', 'DXB') ?? 1
  const dept = (code: string) => idOf('departments', 'code', code) ?? idOf('departments', 'code', 'MGT') ?? 1
  const userIdBy = (email: string) => q.val<number>(`SELECT id FROM users WHERE lower(email) = ? AND deleted_at IS NULL LIMIT 1`, email.toLowerCase())
  const shabibEmpId = q.val<number>(`SELECT id FROM employees WHERE (emp_no = 'EMP-OWNER' OR lower(email) = 'shabib@swk.properties') AND deleted_at IS NULL ORDER BY id ASC LIMIT 1`) ?? null
  let haseebEmpId = q.val<number>(`SELECT id FROM employees WHERE (emp_no = 'EMP-HASEEB' OR lower(email) = 'haseeb@swk.properties') AND deleted_at IS NULL ORDER BY id ASC LIMIT 1`) ?? null
  for (const acc of SWK_STAFF_ACCOUNTS) {
    let userId = userIdBy(acc.email)
    if (!userId) {
      const oldId = acc.aliases.map(userIdBy).find(Boolean)
      if (oldId) {
        q.run(`UPDATE users SET email = ?, name = ?, updated_at = ? WHERE id = ?`, acc.displayEmail, acc.name, nowIso(), oldId)
        q.run(`UPDATE employees SET email = ?, name = ?, updated_at = ? WHERE user_id = ? AND deleted_at IS NULL`, acc.displayEmail, acc.name, nowIso(), oldId)
        console.log(`Staff email moved to ${acc.displayEmail}.`)
        continue
      }
    } else if (acc.empNo === 'EMP-SANKETH') {
      // Sync Sanket Katariya display name without touching email or password
      q.run(`UPDATE users SET name = ?, updated_at = ? WHERE id = ? AND name <> ?`, acc.name, nowIso(), userId, acc.name)
      q.run(`UPDATE employees SET name = ?, updated_at = ? WHERE (user_id = ? OR emp_no = 'EMP-SANKETH') AND deleted_at IS NULL AND name <> ?`, acc.name, nowIso(), userId, acc.name)
    } else if (acc.empNo === 'EMP-REX' && independentRoleId) {
      // Keep Rex independent (never Manager, no UK/regional description, no manager_id) without touching password or active status
      q.run(`UPDATE users SET name = ?, role_id = ?, designation = ?, updated_at = ? WHERE id = ?`, acc.name, independentRoleId, acc.designation, nowIso(), userId)
      q.run(`UPDATE employees SET name = ?, designation = ?, manager_id = NULL, updated_at = ? WHERE (user_id = ? OR emp_no = 'EMP-REX') AND deleted_at IS NULL`, acc.name, acc.designation, nowIso(), userId)
    } else if (acc.empNo === 'EMP-HASEEB' && managerRoleId) {
      // Keep Mohammad Haseeb hardcoded as sole Operations Manager reporting to Owner Shabib
      q.run(`UPDATE users SET name = ?, role_id = ?, designation = ?, updated_at = ? WHERE id = ?`, acc.name, managerRoleId, acc.designation, nowIso(), userId)
      q.run(`UPDATE employees SET name = ?, designation = ?, manager_id = ?, updated_at = ? WHERE (user_id = ? OR emp_no = 'EMP-HASEEB') AND deleted_at IS NULL`, acc.name, acc.designation, shabibEmpId, nowIso(), userId)
    }
    const roleId = idOf('roles', 'name', acc.roleName) ?? staffRoleId
    if (userId || !roleId) continue
    const pw = resolveStaffAccountPassword(acc)
    const isLeadership = acc.fullAccess || acc.roleName === 'Manager'
    userId = createRecord(getDef('users'), {
      name: acc.name, email: acc.displayEmail, password: pw, role_id: roleId, branch_id: dxb,
      department_id: dept(acc.departmentCode), designation: acc.designation, active: true, must_change_password: !isLeadership && acc.roleName !== 'Independent',
    }, SYSTEM_CTX).id
    const envKey = acc.roleName === 'Owner' ? 'OWNER_PASSWORD' : acc.roleName === 'Admin' ? 'ADMIN_SWK_PASSWORD' : acc.roleName === 'Manager' ? 'MANAGER_PASSWORD' : 'BDM_PASSWORD'
    if (isLeadership && config.isProd && !process.env[envKey]?.trim() && !(acc.roleName === 'Admin' && process.env.ADMIN_PASSWORD?.trim())) {
      console.warn(`[staff] ${acc.email} created with a random initial password because ${envKey} is not set. Configure ${envKey} in environment secrets or reset via Owner/Admin control.`)
    }
    const managerForEmp =
      acc.roleName === 'Owner' || acc.roleName === 'Independent'
        ? null
        : acc.roleName === 'Admin' || acc.roleName === 'Manager'
          ? shabibEmpId
          : (haseebEmpId ?? shabibEmpId)
    const empId = q.val<number>(`SELECT id FROM employees WHERE (emp_no = ? OR lower(email) = ?) AND deleted_at IS NULL LIMIT 1`, acc.empNo, acc.email.toLowerCase())
    if (empId) {
      q.run(`UPDATE employees SET user_id = ?, email = ?, designation = ?, manager_id = ?, updated_at = ? WHERE id = ?`, userId, acc.displayEmail, acc.designation, managerForEmp, nowIso(), empId)
      if (acc.empNo === 'EMP-HASEEB') haseebEmpId = empId
    } else {
      const createdEmp = createRecord(getDef('employees'), {
        emp_no: acc.empNo, name: acc.name, user_id: userId, department_id: dept(acc.departmentCode), designation: acc.designation,
        branch_id: dxb, manager_id: managerForEmp, status: 'Active', join_date: nowIso().slice(0, 10), contract_type: 'Unlimited', phone: acc.phone, email: acc.displayEmail,
        compensation_model: acc.fullAccess || acc.roleName === 'HR' || acc.roleName === 'Office Admin' ? 'Salaried Management / Operations' : 'Commission Only (50/50 Company Visa – 0 Basic)',
        company_visa_sponsored: acc.roleName !== 'Independent',
        commission_split_company_pct: 50, commission_split_agent_pct: 50, basic_salary: 0,
      }, SYSTEM_CTX)
      if (acc.empNo === 'EMP-HASEEB') haseebEmpId = createdEmp.id
    }
    console.log(`[staff] ${acc.email} created.`)
  }
}

export function ensureHardcodedSwkStaffAccounts() {
  retireDeletedSwkStaff()
  const mk = (key: string, payload: Record<string, any>) => createRecord(getDef(key), payload, SYSTEM_CTX)
  const dxb = idOf('branches', 'code', 'DXB') ?? 1
  const dept = (code: string) => idOf('departments', 'code', code) ?? idOf('departments', 'code', 'MGT') ?? 1

  // 1. Ensure Owner, Admin, Manager (Haseeb), Independent (Rex), HR, Office Admin, and restricted Staff roles exist
  const ownerDesc = 'Company Owner & Managing Director (shabib@swk.properties – Shabib Siraj) – Supreme authority over all company operations, approvals, deletions, and direct supervisory control over admin@swk.properties and Operations Manager Mohammad Haseeb'
  const adminDesc = 'Full-Access System & Operations Administrator (admin@swk.properties) – Complete operational, CRM, ERP, finance, HR, portal & system administration access across SWK Properties OS, operating under the direct supervisory control of Owner Shabib Siraj (shabib@swk.properties)'

  let ownerRoleId = idOf('roles', 'name', 'Owner')
  if (!ownerRoleId) {
    ownerRoleId = mk('roles', {
      name: 'Owner',
      description: ownerDesc,
      is_system: true,
      permissions: '*',
    }).id
  } else {
    q.run(`UPDATE roles SET description = ?, is_system = 1, permissions = '"*"', updated_at = ? WHERE id = ?`, ownerDesc, nowIso(), ownerRoleId)
  }

  let adminRoleId = idOf('roles', 'name', 'Admin')
  if (!adminRoleId) {
    adminRoleId = mk('roles', {
      name: 'Admin',
      description: adminDesc,
      is_system: true,
      permissions: '*',
    }).id
  } else {
    q.run(`UPDATE roles SET description = ?, is_system = 1, permissions = '"*"', updated_at = ? WHERE id = ?`, adminDesc, nowIso(), adminRoleId)
  }

  let staffRoleId = idOf('roles', 'name', 'Staff (Attendance & General)')
  if (!staffRoleId) {
    staffRoleId = mk('roles', {
      name: 'Staff (Attendance & General)',
      description: 'Restricted Staff Access – Attendance & QR Check-In, Company Manual, Market Pulse & General Only',
      is_system: true,
      permissions: RESTRICTED_STAFF_PERMISSIONS,
    }).id
  } else {
    q.run(
      `UPDATE roles SET permissions = ?, updated_at = ? WHERE id = ?`,
      JSON.stringify(RESTRICTED_STAFF_PERMISSIONS),
      nowIso(),
      staffRoleId,
    )
  }

  const upsertRole = (name: string, description: string, permissions: Record<string, string[]>) => {
    const id = idOf('roles', 'name', name)
    if (!id) return mk('roles', { name, description, is_system: true, permissions }).id as number
    q.run(`UPDATE roles SET description = ?, permissions = ?, is_system = 1, updated_at = ? WHERE id = ?`, description, JSON.stringify(permissions), nowIso(), id)
    return id
  }
  const managerRoleId = upsertRole(
    'Manager',
    'Operations Manager (Mohammad Haseeb) – Sole hardcoded manager handling all staff actions and reporting directly to Owner Shabib Siraj',
    MANAGER_PERMISSIONS,
  )
  const independentRoleId = upsertRole(
    'Independent',
    'Independent Advisory (Mohammed Islam / Rex) – All major brokerage & advisory workspaces, completely independent of company operations and management',
    INDEPENDENT_EXECUTIVE_PERMISSIONS,
  )
  const hrRoleId = upsertRole('HR', 'HR (Rahaba Azeez) – Employees, leave, attendance, payroll and HR documents with approvals', HR_ROLE_PERMISSIONS)
  const officeAdminRoleId = upsertRole('Office Admin', 'Office Admin – Reception, documents, calendar, support tickets and walk-in enquiries', OFFICE_ADMIN_PERMISSIONS)
  const officeRoleDone = Boolean(q.val(`SELECT 1 FROM settings WHERE key = 'seed:swk_hr_office_admin_roles_v1'`))
  const rexHierarchyDone = Boolean(q.val(`SELECT 1 FROM settings WHERE key = 'seed:swk_rex_independent_haseeb_mgr_v1'`))

  // Convert legacy Shabib@swk.property Admin account into admin@swk.properties (preserving existing password & active state)
  const legacyShabibAdminId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'shabib@swk.property' AND deleted_at IS NULL LIMIT 1`)
  const existingAdminPropsId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'admin@swk.properties' AND deleted_at IS NULL LIMIT 1`)
  if (legacyShabibAdminId && !existingAdminPropsId) {
    q.run(
      `UPDATE users SET email = 'admin@swk.properties', name = 'SWK Admin', role_id = ?, designation = 'Full-Access System & Operations Administrator (Controlled by Owner Shabib Siraj)', updated_at = ? WHERE id = ?`,
      adminRoleId,
      nowIso(),
      legacyShabibAdminId,
    )
  } else if (legacyShabibAdminId && existingAdminPropsId && legacyShabibAdminId !== existingAdminPropsId) {
    q.run(`DELETE FROM users WHERE id = ?`, legacyShabibAdminId)
  }

  // Also ensure legacy admin@swkpropertiesuae.com reflects the converted Admin role (not Shabib Siraj)
  q.run(
    `UPDATE users SET name = 'SWK Admin', role_id = ?, designation = 'Full-Access System & Operations Administrator (Controlled by Owner Shabib Siraj)', updated_at = ? WHERE lower(email) = 'admin@swkpropertiesuae.com' AND deleted_at IS NULL`,
    adminRoleId,
    nowIso(),
  )
  // Ensure legacy shabib@swkpropertiesuae.com reflects Owner role metadata without touching password or active status
  q.run(
    `UPDATE users SET name = 'Shabib Siraj', role_id = ?, designation = 'Owner & Managing Director (Controls Admin & All Accounts)', updated_at = ? WHERE lower(email) = 'shabib@swkpropertiesuae.com' AND deleted_at IS NULL`,
    ownerRoleId,
    nowIso(),
  )

  let shabibEmpId =
    q.val<number>(`SELECT id FROM employees WHERE lower(name) LIKE '%shabib%' AND deleted_at IS NULL ORDER BY id ASC LIMIT 1`) ?? null
  let haseebEmpId =
    q.val<number>(`SELECT id FROM employees WHERE (emp_no = 'EMP-HASEEB' OR lower(email) = 'haseeb@swk.properties') AND deleted_at IS NULL ORDER BY id ASC LIMIT 1`) ?? null

  // 2. Sync Owner (shabib@swk.properties), Admin (admin@swk.properties), sole Manager (haseeb@swk.properties), Independent (rex@swk.properties), and official staff accounts.
  //    Security invariant: NEVER overwrite password_hash, clear lockouts, or re-enable disabled users on existing rows.
  for (const acc of SWK_STAFF_ACCOUNTS) {
    const targetRoleId =
      acc.roleName === 'Owner'
        ? ownerRoleId
        : acc.roleName === 'Admin'
          ? adminRoleId
          : acc.roleName === 'Manager'
            ? managerRoleId
            : acc.roleName === 'Independent'
              ? independentRoleId
              : acc.roleName === 'HR'
                ? hrRoleId
                : acc.roleName === 'Office Admin'
                  ? officeAdminRoleId
                  : staffRoleId

    const initialRoleSeedDone = Boolean(q.val(`SELECT 1 FROM settings WHERE key = 'seed:swk_staff_roles_v3'`))
    let userId = q.val<number>(`SELECT id FROM users WHERE lower(email) = ? AND deleted_at IS NULL LIMIT 1`, acc.email.toLowerCase())
    const isLeadership = acc.fullAccess || acc.roleName === 'Manager'

    if (!userId) {
      const resolvedPw = resolveStaffAccountPassword(acc)
      const created = mk('users', {
        name: acc.name,
        email: acc.displayEmail,
        password: resolvedPw,
        role_id: targetRoleId,
        branch_id: dxb,
        department_id: dept(acc.departmentCode),
        designation: acc.designation,
        active: true,
        must_change_password: config.isProd && !isLeadership && acc.roleName !== 'Independent',
      })
      userId = created.id
      const envKey = acc.roleName === 'Owner' ? 'OWNER_PASSWORD' : acc.roleName === 'Admin' ? 'ADMIN_SWK_PASSWORD' : acc.roleName === 'Manager' ? 'MANAGER_PASSWORD' : 'BDM_PASSWORD'
      const wasGenerated =
        acc.roleName === 'Owner'
          ? config.accounts.ownerPasswordGenerated
          : acc.roleName === 'Admin'
            ? config.accounts.adminSwkPasswordGenerated
            : acc.roleName === 'Manager'
              ? config.accounts.managerPasswordGenerated
              : config.isProd && !acc.initialPassword
      if (wasGenerated && config.isProd) {
        console.warn(`[first start] ${acc.email} initialized with a random password (${envKey} not set in env). Use environment secrets or Admin invite reset to provision access.`)
      }
    } else if (!initialRoleSeedDone || acc.fullAccess || acc.roleName === 'Independent') {
      q.run(
        `UPDATE users SET name = ?, email = ?, role_id = ?, department_id = ?, designation = ?, updated_at = ? WHERE id = ?`,
        acc.name,
        acc.displayEmail,
        targetRoleId,
        dept(acc.departmentCode),
        acc.designation,
        nowIso(),
        userId,
      )
    } else {
      q.run(
        `UPDATE users SET name = ?, role_id = COALESCE(role_id, ?), department_id = ?, designation = ?, updated_at = ? WHERE id = ?`,
        acc.name,
        targetRoleId,
        dept(acc.departmentCode),
        acc.designation,
        nowIso(),
        userId,
      )
    }

    // One-time move of HR / Office Admin accounts off the restricted staff role (they keep their password and active state).
    if (!officeRoleDone && (acc.roleName === 'HR' || acc.roleName === 'Office Admin')) {
      q.run(`UPDATE users SET role_id = ?, department_id = ?, designation = ?, updated_at = ? WHERE id = ?`, targetRoleId, dept(acc.departmentCode), acc.designation, nowIso(), userId)
      for (const alias of acc.aliases) q.run(`UPDATE users SET role_id = ? WHERE lower(email) = ? AND deleted_at IS NULL`, targetRoleId, alias.toLowerCase())
    }

    // One-time migration moving Rex aliases cleanly off Manager to Independent (preserves password & active state).
    if (!rexHierarchyDone && acc.roleName === 'Independent') {
      for (const alias of acc.aliases) {
        q.run(`UPDATE users SET role_id = ?, designation = ?, updated_at = ? WHERE lower(email) = ? AND deleted_at IS NULL`, independentRoleId, acc.designation, nowIso(), alias.toLowerCase())
      }
    }

    // If this staff account is restricted (e.g., Talha), sync role metadata on legacy aliases without modifying password or active status
    if (!acc.fullAccess && acc.roleName === 'Staff (Attendance & General)') {
      for (const alias of acc.aliases) {
        if (!initialRoleSeedDone) {
          q.run(
            `UPDATE users SET role_id = ?, updated_at = ? WHERE lower(email) = ? AND deleted_at IS NULL`,
            staffRoleId,
            nowIso(),
            alias.toLowerCase(),
          )
        } else {
          q.run(
            `UPDATE users SET role_id = COALESCE(role_id, ?), updated_at = ? WHERE lower(email) = ? AND deleted_at IS NULL`,
            staffRoleId,
            nowIso(),
            alias.toLowerCase(),
          )
        }
      }
    }

    // Official SWK Reporting Hierarchy:
    // - Owner (Shabib): manager_id = NULL (Supreme Owner)
    // - Independent (Rex): manager_id = NULL (Completely independent of Manager & company operations)
    // - Admin & Operations Manager (Haseeb): manager_id = shabibEmpId (Report directly to Owner Shabib)
    // - All Operational Staff (Talha, Fareed, Shahid, Umar, Saifullah, Sanket, Rahaba, etc.): manager_id = haseebEmpId (Managed by Haseeb)
    const managerForEmp =
      acc.roleName === 'Owner' || acc.roleName === 'Independent'
        ? null
        : acc.roleName === 'Admin' || acc.roleName === 'Manager'
          ? shabibEmpId
          : (haseebEmpId ?? shabibEmpId)

    let emp = q.get(
      `SELECT * FROM employees WHERE (emp_no = ? OR user_id = ? OR lower(email) = ? OR lower(name) = ?) AND deleted_at IS NULL ORDER BY id ASC LIMIT 1`,
      acc.empNo,
      userId,
      acc.email.toLowerCase(),
      acc.name.toLowerCase(),
    )
    if (!emp) {
      emp = mk('employees', {
        emp_no: acc.empNo,
        name: acc.name,
        user_id: userId,
        department_id: dept(acc.departmentCode),
        designation: acc.designation,
        branch_id: dxb,
        manager_id: managerForEmp,
        status: 'Active',
        join_date: acc.roleName === 'Owner' ? '2020-01-01' : acc.roleName === 'Admin' ? '2020-01-15' : '2024-01-15',
        contract_type: 'Unlimited',
        phone: acc.phone,
        email: acc.displayEmail,
        compensation_model: acc.fullAccess || acc.roleName === 'HR' || acc.roleName === 'Office Admin' ? 'Salaried Management / Operations' : 'Commission Only (50/50 Company Visa – 0 Basic)',
        company_visa_sponsored: acc.roleName !== 'Independent',
        commission_split_company_pct: 50,
        commission_split_agent_pct: 50,
        basic_salary: 0,
      })
    } else {
      q.run(
        `UPDATE employees SET user_id = ?, email = ?, name = ?, designation = ?, manager_id = ?, updated_at = ? WHERE id = ?`,
        userId,
        acc.displayEmail,
        acc.name,
        acc.designation,
        managerForEmp,
        nowIso(),
        emp.id,
      )
    }
    if (acc.roleName === 'Owner' && emp?.id) {
      shabibEmpId = emp.id
    }
    if (acc.roleName === 'Manager' && acc.empNo === 'EMP-HASEEB' && emp?.id) {
      haseebEmpId = emp.id
    }
  }

  // Enforce canonical reporting hierarchy across existing DB records:
  // - Admin & Manager Haseeb report directly to Owner Shabib
  // - All operational staff report to Operations Manager Mohammad Haseeb
  // - Owner Shabib & Independent profile Rex have manager_id = NULL
  if (shabibEmpId) {
    q.run(
      `UPDATE employees SET manager_id = ? WHERE lower(email) IN ('admin@swk.properties', 'haseeb@swk.properties') AND id <> ?`,
      shabibEmpId,
      shabibEmpId,
    )
    q.run(`UPDATE employees SET manager_id = NULL WHERE id = ?`, shabibEmpId)
  }
  q.run(`UPDATE employees SET manager_id = NULL, designation = 'Independent Advisor' WHERE (emp_no = 'EMP-REX' OR lower(email) IN ('rex@swk.properties', 'rex@swk.property', 'rex@swkpropertiesuae.com')) AND deleted_at IS NULL`)
  if (haseebEmpId && !rexHierarchyDone) {
    q.run(
      `UPDATE employees SET manager_id = ? WHERE deleted_at IS NULL AND id <> ? AND COALESCE(emp_no, '') NOT IN ('EMP-OWNER', 'EMP-ADMIN', 'EMP-HASEEB', 'EMP-REX') AND lower(COALESCE(email, '')) NOT IN ('shabib@swk.properties', 'admin@swk.properties', 'haseeb@swk.properties', 'rex@swk.properties', 'rex@swk.property', 'rex@swkpropertiesuae.com')`,
      haseebEmpId,
      haseebEmpId,
    )
  }

  q.run(`INSERT INTO settings(key, value, updated_at) VALUES ('seed:swk_hr_office_admin_roles_v1', '1', ?) ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = excluded.updated_at`, nowIso())
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES ('seed:swk_rex_independent_haseeb_mgr_v1', '1', ?) ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = excluded.updated_at`, nowIso())
  q.run(
    `INSERT INTO settings(key, value, updated_at) VALUES ('seed:swk_staff_roles_v3', '1', ?) ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = excluded.updated_at`,
    nowIso(),
  )
}
