import { searchUae, UAE_SEARCH_GROUPS } from '../domain/uae-search'
import { searchMarketScope, searchWebsiteScope } from './search-unified'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { FastifyInstance } from 'fastify'
import QRCode from 'qrcode'
import { z } from 'zod'
import { DEMO_PREFIX } from '../app'
import { attemptLogin, createSession, destroySessionByHash, destroyUserSessions, hashPassword, loadUser, validatePasswordStrength, verifyPassword } from '../auth'
import { config, dirs } from '../config'
import { getDemoDb } from '../demo/workspace'
import { inDemo, q, runInDb } from '../db'
import { inspectQrToken } from '../domain/attendance-security'
import { checkIpLoginRate, registerStaffDevice } from '../domain/sign-in-guard'
import { alertReportSubmitted } from '../domain/dailyplan'
import { computeActivitySnapshot } from '../domain/enterprise'
import {
  canUserDeleteAttachment,
  canUserViewAttachment,
  listUserDocuments,
  resolveMobileUploadTarget,
} from '../domain/user-documents'
import { audit, can, createRecord, getDef, patchRecord } from '../engine'
import { dispatchPushToUser, fcmConfigured, sendFcmData } from '../integrations/push'
import { persistUpload, removeStored } from '../integrations/storage'
import {
  clearLiveKitConfig,
  closeLiveKitRoom,
  getLiveKitConfig,
  getLiveKitPublicStatus,
  livekitConfigured,
  mintLiveKitJoin,
  saveLiveKitConfig,
  testLiveKitConnection,
} from '../lib/livekit'
import { isPrivateIp } from '../lib/net-guard'
import { liveBus, liveScope, notify } from '../notify'
import { emitChange } from '../changefeed'
import { getSetting } from '../settings'
import { bad, fromCents, HttpError, notFound, nowIso, nowLocal, toCents, toCsv } from '../util'
import { activityPeople, seesClientsOf } from '../domain/team'
import { attendanceClock, ensureTeamGroup, postAutomationMessage } from './chat'
import { cleanWordHtml } from './utilities'
import { BLOCKED_UPLOAD_EXTS, INLINE_MEDIA_MIMES, OWNER_ONLY_WORKSPACE_SCOPES, sendStoredAttachment, verifyFileMagicBytes } from './files'
import { expenseAction } from '../domain/finance'
import { escapeLike, idOf, uploadName } from './helpers'
import { computeDubaiShiftInfo,ipMatchesConfiguredRule } from './swk-ops'
import {
  SWK_COMPANY_ADDRESS_LINE1,
  SWK_COMPANY_ADDRESS_LINE2,
  SWK_COMPANY_EMAIL,
  SWK_COMPANY_NAME,
  SWK_COMPANY_PHONE,
  SWK_COMPANY_PRIMARY_WEBSITE,
  SWK_TRADE_LICENSE,
  SWK_RERA_ORN,
} from '../../shared/corporate-footer'
import { qrCodeFrom } from '../../shared/qr-payload'
import { publishedAndroidBuild } from './app-download'
import { PIPELINE_12_STAGES, resolveStage12Code } from '../../shared/swk-pipeline'
import {
  OWNER_EMAILS,
  RESTRICTED_HR_PII_ENTITIES,
  canAccessShabibsCorner,
  canAssignTaskTo,
  canPrintReceptionQr,
  canViewEmployeeRecords,
  isFullAccessSwkUser,
  isIndependentExecutiveUser,
  isOfficeAdminUser,
  isOwnerSwkUser,
  isRestrictedStaffUser,
  recordVisibility,
  staffHierarchyRank,
} from '../staff-access'
import {
  DAILY_WORK_SECTIONS,
  EMPTY_DAILY_METRICS,
  addDaysIso,
  buildTeamPlanAudit,
  computePlanVsActual,
  extractNextDayPlan,
  last9,
  planItemDone,
  normalizeDailyActivities,
  normalizeDailyActivity,
  normalizeDailyMetrics,
  normalizeSectionNotes,
} from '../domain/daily-plan-audit'
import { scopedDb } from '../domain/deal-scope'

function dubaiToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())
}

function dubaiTimeStr(): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date())
}

function initialsOf(name: string | null | undefined): string {
  const parts = String(name || 'SWK').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'SW'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase()
}

function mapNativeRole(u: { email?: string; role_name?: string; is_owner?: boolean }): string {
  if (isOwnerSwkUser(u as any) || u.is_owner) return 'OWNER'
  if (isIndependentExecutiveUser(u as any)) return 'INDEPENDENT'
  const r = String(u.role_name || '').toLowerCase()
  if (r.includes('admin')) return 'OFFICE_ADMIN'
  if (r.includes('manager') || r.includes('operations')) return 'OPERATIONS_MANAGER'
  if (r.includes('hr')) return 'HR_MANAGER'
  if (r.includes('market')) return 'MARKETING'
  if (r.includes('coord')) return 'COORDINATOR'
  return 'ADVISOR'
}

/** Owner, Admin (everyone) and the Operations Manager (his departments) oversee other people's work. */
const seesTeam = (u: any) => recordVisibility(u) !== 'own'
/** People whose work this supervisor may open: the Manager does not oversee the Owner or the Independent advisor. */
const inMyTeam = (me: any, x: any) =>
  recordVisibility(me) === 'all' || Number(x.id) === Number(me.id) || !(OWNER_EMAILS.has(String(x.email || '').toLowerCase()) || isIndependentExecutiveUser(x))

function mapNotificationSeverity(kind: unknown): 'info' | 'warning' | 'critical' {
  const k = String(kind || '').trim().toLowerCase()
  if (['error', 'critical', 'sos', 'call', 'danger', 'urgent', 'alert'].includes(k)) return 'critical'
  if (['warning', 'warn', 'approval', 'withdrawal', 'audit', 'sla', 'followup', 'enquiry'].includes(k)) return 'warning'
  return 'info'
}

/** Resolve all `agents.id` rows linked to a user (by employee link or matching email). */
function agentIdsForUser(u: any): number[] {
  const email = String(u?.email || '').trim().toLowerCase()
  const rows = q.all<{ id: number }>(
    `SELECT id FROM agents
      WHERE deleted_at IS NULL
        AND (lower(email) = ? OR employee_id IN (SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL))`,
    email,
    u.id,
  )
  return rows.map(r => Number(r.id)).filter(n => Number.isInteger(n) && n > 0)
}

/** Pings the person's own devices and everyone allowed to follow the module (Owner, Admin, Manager screens refresh at once). */
function emitLive(entity: string, module: string, id: number, op: 'create' | 'update' | 'delete', userId: number) {
  emitChange(entity, module, id, op, userId)
  emitChange(entity, module, id, op)
}

/** The deals this user may see, latest first (own, own departments or all: recordVisibility). */
function dealsForUser(u: any, limit = 200): any[] {
  return scopedDb(u).all<any>(`SELECT * FROM jobs WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT ?`, limit)
}
const canSeeLead = (u: any, id: number) => Boolean(scopedDb(u).val(`SELECT 1 FROM leads WHERE id = ?`, id))

function formatNativeUser(u: any) {
  const emp = q.get<{ emp_no?: string; designation?: string; phone?: string; department_id?: number }>(
    `SELECT emp_no, designation, phone, department_id FROM employees WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
    u.id,
  )
  const mustChange = q.val<number>(`SELECT must_change_password FROM users WHERE id = ?`, u.id)
  const deptId = emp?.department_id ?? u.department_id
  const dept = deptId
    ? q.val<string>(`SELECT name FROM departments WHERE id = ?`, deptId)
    : null
  const isOwner = isOwnerSwkUser(u)
  const isIndependent = isIndependentExecutiveUser(u)
  const role = mapNativeRole({ email: u.email, role_name: u.role_name, is_owner: isOwner })
  const avatar = u.photo_stored ? `/api/users/${u.id}/photo` : null
  return {
    id: String(u.id),
    empCode: emp?.emp_no || `SWK-${String(u.id).padStart(3, '0')}`,
    name: u.name || u.email,
    email: u.email || '',
    phone: emp?.phone || u.phone || SWK_COMPANY_PHONE,
    role,
    designation: emp?.designation || u.designation || (isOwner ? 'Managing Director' : isIndependent ? 'Independent Advisor' : 'Property Advisor'),
    department: isIndependent ? 'Independent Advisory' : (dept || 'Real Estate Brokerage'),
    avatarUrl: avatar,
    portraitUrl: avatar,
    initials: initialsOf(u.name || u.email),
    isOwner,
    isIndependent,
    mustChangePassword: Boolean(mustChange),
  }
}

function capabilitiesFor(u: any) {
  const full = isFullAccessSwkUser(u)
  const independent = isIndependentExecutiveUser(u)
  return {
    pipelineScope: full ? 'ALL' : 'OWN',
    canViewFieldGpsAll: full,
    canApprove: isOwnerSwkUser(u) || full,
    isIndependent: independent,
  }
}

function maskPhone(raw: string | null | undefined): string {
  const s = String(raw || '').trim()
  if (s.length <= 4) return s || '—'
  return `${s.slice(0, 4)}••••${s.slice(-2)}`
}

/**
 * Direct SQLite/Postgres key-value persistence on `settings` table.
 * Unlike `setSettings()` (which intentionally ignores keys outside `SETTING_DEFAULTS`),
 * this persists arbitrary `mobile_*` store documents durably without leaking them in `publicSettings()`.
 */
function readJsonStore<T>(key: string, fallback: T): T {
  const raw = q.val<string>(`SELECT value FROM settings WHERE key = ?`, key)
  if (raw === null || raw === undefined || raw === '') return fallback
  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed === 'string') {
      try {
        return JSON.parse(parsed) as T
      } catch {
        return parsed as unknown as T
      }
    }
    return parsed as T
  } catch {
    return fallback
  }
}

function writeJsonStore(key: string, val: unknown) {
  q.run(
    `INSERT INTO settings(key, value, updated_at) VALUES (?,?,?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    key,
    JSON.stringify(val),
    nowIso(),
  )
}

function deleteJsonStore(key: string) {
  q.run(`DELETE FROM settings WHERE key = ?`, key)
}

/**
 * The employee record behind a staff login: linked by user id, else matched on the work e-mail.
 * An e-mail match with no user link is linked now, so check-in, check-out and the home screen
 * all read the same attendance row.
 */
function employeeIdForUser(u: { id: number; email?: string | null }): number | null {
  const byUser = q.val<number>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT 1`, u.id)
  if (byUser) return Number(byUser)
  const email = String(u.email || '').trim()
  if (!email) return null
  const byEmail = q.get<{ id: number; user_id: number | null }>(
    `SELECT id, user_id FROM employees WHERE lower(email) = lower(?) AND deleted_at IS NULL ORDER BY id ASC LIMIT 1`,
    email,
  )
  // Never borrow a record that already belongs to another login.
  if (!byEmail || (byEmail.user_id && Number(byEmail.user_id) !== Number(u.id))) return null
  if (!byEmail.user_id) q.run(`UPDATE employees SET user_id = ?, updated_at = ? WHERE id = ?`, u.id, nowIso(), byEmail.id)
  return Number(byEmail.id)
}

function ensureStaff(req: any) {
  const u = req.user
  if (!u) throw new HttpError(401, 'Please sign in')
  if (u.party_id) throw new HttpError(403, 'Staff account required')
  return u
}

const SWK_WORD_TEMPLATES = [
  {
    id: 'tpl_noc_request',
    title: 'Developer NOC Request Letter',
    category: 'DLD & Transfer',
    body: '<p>Dear Developer NOC Department,</p><p>On behalf of our client, SWK Properties L.L.C (RERA ORN 51517) kindly requests issuance of the No Objection Certificate (NOC) for the transfer of the subject Dubai property. Please find all KYC and Form F documentation attached.</p>',
  },
  {
    id: 'tpl_form_f_addendum',
    title: 'RERA Form F (MOU) Addendum',
    category: 'Sales & Brokerage',
    body: '<p><strong>ADDENDUM TO UNIFIED CONTRACT F (MOU)</strong></p><p>Both Seller and Buyer mutually agree to extend the DLD transfer completion date and confirm all terms under the original Form F remain in full force and effect.</p>',
  },
  {
    id: 'tpl_tenancy_notice',
    title: 'Tenancy Renewal & Ejari Notice',
    category: 'Leasing & Ejari',
    body: '<p>Dear Tenant,</p><p>Pursuant to Dubai Law No. 33 of 2008 and RERA Rental Index guidelines, please find enclosed your upcoming tenancy renewal notice and cheque schedule for Ejari registration.</p>',
  },
  {
    id: 'tpl_official_letter',
    title: 'SWK Official Client Letter',
    category: 'Corporate',
    body: '<p>Dear Valued Client,</p><p>Thank you for choosing SWK Properties L.L.C (Al Saqr Business Tower, Sheikh Zayed Road, Dubai). Please let us know how our advisory team can assist you further.</p>',
  },
]

const UAE_LIVE_BANKS = [
  { id: 'enbd', name: 'Emirates NBD', fixed3YrPct: 3.99, fixed5YrPct: 4.19, variableSpreadPct: 1.35, maxLtvResidentPct: 80, maxLtvNonResPct: 60 },
  { id: 'fab', name: 'First Abu Dhabi Bank (FAB)', fixed3YrPct: 3.94, fixed5YrPct: 4.15, variableSpreadPct: 1.30, maxLtvResidentPct: 80, maxLtvNonResPct: 60 },
  { id: 'adcb', name: 'ADCB', fixed3YrPct: 4.09, fixed5YrPct: 4.25, variableSpreadPct: 1.40, maxLtvResidentPct: 80, maxLtvNonResPct: 60 },
  { id: 'dib', name: 'Dubai Islamic Bank (DIB)', fixed3YrPct: 3.99, fixed5YrPct: 4.20, variableSpreadPct: 1.39, maxLtvResidentPct: 80, maxLtvNonResPct: 60 },
  { id: 'mashreq', name: 'Mashreq Bank', fixed3YrPct: 4.05, fixed5YrPct: 4.24, variableSpreadPct: 1.45, maxLtvResidentPct: 80, maxLtvNonResPct: 65 },
  { id: 'adib', name: 'ADIB (Islamic Home Finance)', fixed3YrPct: 4.14, fixed5YrPct: 4.29, variableSpreadPct: 1.49, maxLtvResidentPct: 80, maxLtvNonResPct: 50 },
]

export default async function mobileV1Routes(app: FastifyInstance) {
  /* ------------------------------------------------------------------ Auth */

  app.post('/api/v1/auth/login', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    checkIpLoginRate(req)
    const b = z.object({
      email: z.string().min(3).max(200),
      password: z.string().min(1).max(200),
      totp: z.string().max(10).optional(),
      device_id: z.string().trim().regex(/^[A-Za-z0-9._:-]{16,80}$/).optional(),
      device_name: z.string().trim().max(120).optional(),
      platform: z.string().trim().max(40).optional(),
      app_version: z.string().trim().max(40).optional(),
    }).parse(req.body)

    const isDemoLogin = config.demo.enabled && b.email.trim().toLowerCase() === config.demo.email
    if (isDemoLogin && !getDemoDb()) {
      throw new HttpError(503, 'Demo workspace is still starting. Please try again in a moment.')
    }

    const work = () => {
      const r = attemptLogin(b.email, b.password, b.totp, req.ip, req.headers['user-agent'])
      if ('needsTotp' in r && r.needsTotp) {
        throw new HttpError(400, 'Two-step verification code required')
      }
      const user = (r as any).user
      if (user.party_id) {
        throw new HttpError(403, 'SWK OS mobile app is for company staff accounts.')
      }
      const userAgent = String(req.headers['user-agent'] || 'SWK-Mobile-Native')
      registerStaffDevice(user, { deviceId: b.device_id, name: b.device_name, platform: b.platform, appVersion: b.app_version, userAgent })
      const sess = createSession(user.id, req.ip, userAgent, b.device_id ?? null)
      return {
        token: isDemoLogin ? `${DEMO_PREFIX}${sess.token}` : sess.token,
        user: formatNativeUser(user),
        capabilities: capabilitiesFor(user),
      }
    }

    return isDemoLogin ? runInDb(getDemoDb()!, work) : work()
  })

  app.get('/api/v1/auth/me', async (req) => {
    const u = req.user
    if (!u || u.party_id) {
      throw new HttpError(401, 'Not authenticated')
    }
    return {
      authenticated: true,
      user: formatNativeUser(u),
      capabilities: capabilitiesFor(u),
    }
  })

  app.post('/api/v1/auth/logout', async (req) => {
    if (req.sessionHash) destroySessionByHash(req.sessionHash)
    return { ok: true }
  })

  app.post('/api/v1/auth/change-password', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (req) => {
    const u = req.user
    if (!u || u.party_id) {
      throw new HttpError(401, 'Not authenticated')
    }
    const b = z.object({
      current: z.string().min(1).max(200),
      next: z.string().min(1).max(200),
    }).parse(req.body ?? {})
    const row = q.get<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = ? AND deleted_at IS NULL`, u.id)
    if (!verifyPassword(b.current, row?.password_hash)) {
      throw new HttpError(400, 'Current password is incorrect')
    }
    validatePasswordStrength(b.next)
    if (b.next === b.current) {
      throw bad('Choose a different password')
    }
    q.run(
      `UPDATE users SET password_hash = ?, must_change_password = 0, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
      hashPassword(b.next),
      nowIso(),
      u.id,
    )
    destroyUserSessions(u.id, req.sessionHash)
    const fresh = loadUser(u.id) ?? u
    return {
      ok: true,
      user: formatNativeUser(fresh),
      capabilities: capabilitiesFor(fresh),
    }
  })

  /* ------------------------------------------------------------------ Dashboard Overview */

  app.get('/api/v1/dashboard/overview', async (req) => {
    const u = ensureStaff(req)
    const full = isFullAccessSwkUser(u)
    const brokerageWide = seesTeam(u)
    const today = dubaiToday()

    const deals = dealsForUser(u, 300)
    const activeDeals = deals.filter(d => !['Cancelled', 'Lost'].includes(String(d.job_status || '')))
    const loanBookAed = activeDeals.reduce((s, d) => s + fromCents(d.deal_value || d.total_revenue || 0), 0)
    const expectedDsaAed = activeDeals.reduce((s, d) => s + fromCents(d.commission_amount || d.profit || 0), 0)

    const stageCounts = PIPELINE_12_STAGES.map(st => {
      const matching = activeDeals.filter(d => resolveStage12Code(d.stage_12, d.operational_status, d.job_status) === st.code)
      return {
        code: st.code,
        order: st.step,
        label: st.label,
        shortLabel: st.shortLabel,
        count: matching.length,
        loanVolumeAed: matching.reduce((s, d) => s + fromCents(d.deal_value || 0), 0),
        accentHex: st.color,
      }
    })

    const leads = scopedDb(u).all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`)

    const todayEnquiriesCount = leads.filter(l => String(l.created_at || '').slice(0, 10) === today).length

    const allTasks = full
      ? q.all<any>(`SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY due_date ASC, id DESC LIMIT 200`)
      : q.all<any>(`SELECT * FROM tasks WHERE deleted_at IS NULL AND (assignee_id = ? OR created_by = ?) ORDER BY due_date ASC, id DESC LIMIT 150`, u.id, u.id)

    const staffUsers = q.all<any>(`SELECT id, name, email, designation, photo_stored, department_id FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL ORDER BY id ASC`)
    const userNameById = new Map<number, string>(staffUsers.map(x => [Number(x.id), String(x.name || x.email)]))

    const mapTask = (t: any) => ({
      id: String(t.id),
      title: String(t.title || ''),
      description: String(t.description || ''),
      priority: (['Critical', 'High', 'Normal', 'Low'].includes(t.priority) ? t.priority : 'Normal') as any,
      status: (t.status === 'Done' || t.status === 'Completed' ? 'Done' : t.status === 'In Progress' ? 'In Progress' : 'Todo') as any,
      due_date: String(t.due_date || today).slice(0, 10),
      dueDate: String(t.due_date || today).slice(0, 10),
      assigned_to: String(t.assignee_id || u.id),
      created_by: String(t.created_by || u.id),
      fromId: String(t.created_by || u.id),
      fromName: userNameById.get(Number(t.created_by)) || 'SWK Team',
      toId: String(t.assignee_id || u.id),
      toName: userNameById.get(Number(t.assignee_id)) || 'Unassigned',
      case_id: t.link_entity === 'jobs' && t.link_id ? String(t.link_id) : null,
      completed_at: t.completed_at || null,
    })

    const mappedTasks = allTasks.map(mapTask)
    const myTasks = mappedTasks.filter(t => t.assigned_to === String(u.id))

    const attToday = q.all<{ employee_id: number; check_out: string | null; daily_report_verified: number | null }>(
      `SELECT employee_id, check_out, daily_report_verified FROM attendance WHERE att_date = ? AND check_in IS NOT NULL AND deleted_at IS NULL`,
      today,
    )
    const checkedInEmpIds = new Set<number>(attToday.map(r => Number(r.employee_id)))
    const checkedOutEmpIds = new Set<number>(attToday.filter(r => r.check_out).map(r => Number(r.employee_id)))
    const verifiedReportEmpIds = new Set<number>(attToday.filter(r => Number(r.daily_report_verified) === 1).map(r => Number(r.employee_id)))
    const submittedReportsToday = q.all<{ employee_id: number | null; user_id: number | null }>(
      `SELECT employee_id, user_id FROM daily_reports WHERE report_date = ? AND deleted_at IS NULL AND status IN ('Submitted (Frozen)', 'Approved by Manager', 'Exemption Logged')`,
      today,
    )
    const reportedEmpIds = new Set<number>(submittedReportsToday.map(r => Number(r.employee_id)).filter(n => n > 0))
    const reportedUserIds = new Set<number>(submittedReportsToday.map(r => Number(r.user_id)).filter(n => n > 0))
    const empByUserId = new Map<number, any>()
    const empByEmail = new Map<string, any>()
    for (const e of q.all<any>(`SELECT id, user_id, email, designation FROM employees WHERE deleted_at IS NULL ORDER BY id ASC`)) {
      if (e.user_id && !empByUserId.has(Number(e.user_id))) empByUserId.set(Number(e.user_id), e)
      const em = String(e.email || '').trim().toLowerCase()
      if (em && !empByEmail.has(em)) empByEmail.set(em, e)
    }

    const teamTaskSummary = staffUsers.map(su => {
      const uid = String(su.id)
      const uTasks = mappedTasks.filter(t => t.assigned_to === uid)
      // Same lookup as check-in: by user, else by work e-mail.
      const byEmail = empByEmail.get(String(su.email || '').trim().toLowerCase())
      const emp = empByUserId.get(Number(su.id)) ?? (byEmail && !byEmail.user_id ? byEmail : undefined)
      const independentMember = isIndependentExecutiveUser(su)
      const empNum = emp ? Number(emp.id) : 0
      const hasDailyReport =
        reportedUserIds.has(Number(su.id)) ||
        (empNum > 0 && (reportedEmpIds.has(empNum) || verifiedReportEmpIds.has(empNum)))
      return {
        userId: uid,
        name: su.name || su.email,
        designation: emp?.designation || su.designation || (independentMember ? 'Independent Advisor' : 'Property Advisor'),
        avatarUrl: su.photo_stored ? `/api/users/${su.id}/photo` : null,
        initials: initialsOf(su.name || su.email),
        openCount: uTasks.filter(t => t.status !== 'Done').length,
        criticalCount: uTasks.filter(t => t.status !== 'Done' && (t.priority === 'Critical' || t.due_date < today)).length,
        doneCount: uTasks.filter(t => t.status === 'Done').length,
        checkedInToday: independentMember ? false : (emp ? checkedInEmpIds.has(empNum) : false),
        checkedOutToday: independentMember ? false : (emp ? checkedOutEmpIds.has(empNum) : false),
        dailyReportSubmittedToday: independentMember ? false : hasDailyReport,
        isIndependent: independentMember,
      }
    })
    const operationalStaffSummary = teamTaskSummary.filter(m => !m.isIndependent)

    const activeFieldVisitsCount = full
      ? (q.val<number>(
          `SELECT COUNT(*) FROM field_sessions WHERE deleted_at IS NULL AND status IN ('Active', 'ACTIVE', 'Active (On Duty)', 'SOS', 'SOS Emergency Active')`,
        ) ?? 0)
      : 0

    const pendingApprovals = isIndependentExecutiveUser(u)
      ? []
      : listUnifiedApprovals(u).filter(a => a.status === 'PENDING' || a.status === 'OWNER_1_APPROVED')

    const notifs = q.all<any>(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
      u.id,
    ).map(n => ({
      id: String(n.id),
      severity: mapNotificationSeverity(n.kind),
      title: String(n.title || 'SWK Alert'),
      body: String(n.body || ''),
      href: String(n.link || '/home'),
      is_read: Boolean(n.read_at),
      created_at: String(n.created_at || nowIso()),
    }))

    const upcomingViewingsRows = scopedDb(u).all<any>(
      `SELECT id, viewing_no, property_title, scheduled_at, meeting_point, status FROM viewings WHERE deleted_at IS NULL AND scheduled_at >= ? ORDER BY scheduled_at ASC LIMIT 12`,
      today,
    )

    const upcomingViewings = upcomingViewingsRows.map(v => ({
      id: `v-${v.id}`,
      title: String(v.property_title || v.viewing_no || `Property Viewing #${v.id}`).slice(0, 80),
      starts_at: String(v.scheduled_at || nowIso()),
      event_kind: 'VIEWING',
      location: String(v.meeting_point || 'Dubai, UAE'),
    }))

    // ── Assignable Staff (strict seniority guard: never Owners or job seniors) ──
    const staffWithRoles = q.all<any>(
      `SELECT u.id, u.name, u.email, u.designation, u.party_id, r.name AS role_name
         FROM users u LEFT JOIN roles r ON r.id = u.role_id
        WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL
        ORDER BY u.name ASC`,
    )
    const assignableStaff = staffWithRoles
      .filter(candidate => {
        const emp = empByUserId.get(Number(candidate.id)) ?? empByEmail.get(String(candidate.email || '').trim().toLowerCase())
        return canAssignTaskTo(u, { ...candidate, designation: emp?.designation || candidate.designation })
      })
      .map(candidate => {
        const emp = empByUserId.get(Number(candidate.id)) ?? empByEmail.get(String(candidate.email || '').trim().toLowerCase())
        return {
          userId: String(candidate.id),
          name: String(candidate.name || candidate.email),
          designation: String(emp?.designation || candidate.designation || candidate.role_name || 'Staff'),
          roleName: String(candidate.role_name || 'Staff'),
          isSelf: Number(candidate.id) === Number(u.id),
          hierarchyRank: staffHierarchyRank({ ...candidate, designation: emp?.designation || candidate.designation }),
        }
      })

    // ── Private Full-Stage Pipeline (Leads + Client Cases + Exact Outcomes) ──
    // Non-leadership staff strictly see ONLY their own leads, enquiries, and cases.
    const classifyLeadStage = (rawStatus: string, nonConv?: string | null): string => {
      const s = String(rawStatus || 'New').toLowerCase()
      if (s.includes('lost') || s.includes('dead') || s.includes('cancel') || s.includes('junk') || (nonConv && !nonConv.startsWith('None'))) return 'Lost / Closed'
      if (s.includes('won') || s.includes('convert') || s.includes('closed') || s.includes('booked')) return 'Deal Closed'
      if (s.includes('contract') || s.includes('mou') || s.includes('dld') || s.includes('form f')) return 'Contract / DLD'
      if (s.includes('offer') || s.includes('negotiat') || s.includes('proposal')) return 'Offer / Negotiation'
      if (s.includes('view') || s.includes('visit') || s.includes('tour')) return 'Viewing'
      if (s.includes('follow') || s.includes('contact') || s.includes('qualif') || s.includes('warm') || s.includes('hot')) return 'Follow-Up'
      return 'New Lead'
    }

    const PIPELINE_LIFECYCLE_ORDER = ['New Lead', 'Follow-Up', 'Viewing', 'Offer / Negotiation', 'Contract / DLD', 'Deal Closed', 'Lost / Closed'] as const
    const myLeadItems = leads.map(l => {
      const stage = classifyLeadStage(l.status, l.non_conversion_reason)
      const outcomeParts = [
        l.non_conversion_reason && !String(l.non_conversion_reason).startsWith('None') ? `Reason: ${l.non_conversion_reason}` : '',
        l.non_conversion_notes ? String(l.non_conversion_notes).trim() : '',
        l.remarks ? String(l.remarks).trim() : '',
        l.notes ? String(l.notes).trim() : '',
      ].filter(Boolean)
      return {
        id: `lead-${l.id}`,
        recordId: String(l.id),
        kind: 'lead' as const,
        refCode: String(l.lead_no || `SWK-${l.id}`),
        clientName: String(l.contact_name || l.company || 'Client'),
        phoneDisplay: isRestrictedStaffUser(u) ? maskPhone(l.phone) : String(l.phone || '—'),
        rawPhone: String(l.phone || ''),
        stage,
        rawStatus: String(l.status || 'New'),
        department: String(l.department_division || 'Dubai Advisory'),
        community: String(l.destination || l.origin || 'Dubai'),
        sourceChannel: String(l.source || 'Direct'),
        budgetAed: fromCents(l.est_value || 0),
        outcomeSummary: outcomeParts[0] || `Stage: ${l.status || 'New'} — awaiting advisor follow-up`,
        nonConversionReason: l.non_conversion_reason && !String(l.non_conversion_reason).startsWith('None') ? String(l.non_conversion_reason) : null,
        nextFollowUpDate: l.next_follow_up ? String(l.next_follow_up).slice(0, 10) : null,
        updatedAt: String(l.updated_at || l.created_at || today),
      }
    })

    const myDealItems = deals.slice(0, 40).map(d => {
      const party = d.client_id ? q.get<any>(`SELECT name, phone FROM parties WHERE id = ?`, d.client_id) : null
      const prop = d.property_id ? q.get<any>(`SELECT title, project_name, community_ref FROM properties WHERE id = ?`, d.property_id) : null
      const stCode = resolveStage12Code(d.stage_12, d.operational_status, d.job_status)
      const isLost = ['Cancelled', 'Lost'].includes(String(d.job_status || ''))
      const isClosed = stCode === 'DISBURSED_CLOSED' || String(d.job_status || '').toLowerCase().includes('complet')
      const stage = isLost ? 'Lost / Closed' : isClosed ? 'Deal Closed' : ['OFFER_ISSUED', 'FOL_SIGNED', 'VALUATION_DONE'].includes(stCode) ? 'Offer / Negotiation' : ['BANK_SUBMITTED', 'PRE_APPROVAL', 'TRANSFER_BOOKED'].includes(stCode) ? 'Contract / DLD' : 'Follow-Up'
      return {
        id: `deal-${d.id}`,
        recordId: String(d.id),
        kind: 'deal' as const,
        refCode: String(d.job_no || `SWK-DEAL-${d.id}`),
        clientName: String(party?.name || d.deal_name || `Client Case #${d.id}`),
        phoneDisplay: isRestrictedStaffUser(u) ? maskPhone(party?.phone) : String(party?.phone || '—'),
        rawPhone: String(party?.phone || ''),
        stage,
        rawStatus: String(d.operational_status || d.job_status || stCode),
        department: String(d.department_division || d.deal_type || 'Brokerage'),
        community: String(prop?.project_name || prop?.title || prop?.community_ref || 'Dubai'),
        sourceChannel: String(d.deal_type || 'Deal Pipeline'),
        budgetAed: fromCents(d.deal_value || d.total_revenue || 0),
        outcomeSummary: String(d.notes || '').trim() || `Deal stage: ${d.operational_status || stCode}`,
        nonConversionReason: isLost ? String(d.job_status || 'Cancelled') : null,
        nextFollowUpDate: null as string | null,
        updatedAt: String(d.updated_at || d.created_at || today),
      }
    })

    const myPipelineItems = [...myLeadItems, ...myDealItems]
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .slice(0, 60)

    const myPipelineStages = PIPELINE_LIFECYCLE_ORDER.map(label => ({
      stage: label,
      count: myPipelineItems.filter(i => i.stage === label).length,
    }))

    // ── Today's Daily Work + Matching Tomorrow Plan + Plan-vs-Execution Boss Match ──
    const myEmpId = employeeIdForUser(u)
    const todayReportRow = latestDailyReportForDay(myEmpId, u.id, today)
    const todayReportData = todayReportRow ? serializeDetailedDailyReport(todayReportRow) : null
    const tomorrowDate = addDaysIso(today, 1)
    const planVsActual = computePlanVsActual(myEmpId, u.id, today)
    const tomorrowPlan = todayReportRow ? extractNextDayPlan(todayReportRow, tomorrowDate) : null
    const teamPlanAudit = full ? buildTeamPlanAudit(today) : []

    // ── Detailed Follow-Ups Queue (strictly own leads, viewings & open tasks) ──
    const detailedFollowUps: Array<{
      id: string
      entity: 'lead' | 'task' | 'viewing'
      recordId: string
      refCode: string
      clientName: string
      phone: string
      stage: string
      dueDate: string
      urgency: 'overdue' | 'today' | 'upcoming'
      lastNote: string
      nextAction: string
    }> = []

    for (const l of myLeadItems) {
      if (l.stage === 'Deal Closed' || l.stage === 'Lost / Closed') continue
      const due = l.nextFollowUpDate || String(l.updatedAt).slice(0, 10)
      const urgency: 'overdue' | 'today' | 'upcoming' = due < today ? 'overdue' : due === today ? 'today' : 'upcoming'
      detailedFollowUps.push({
        id: `fu-lead-${l.recordId}`,
        entity: 'lead',
        recordId: l.recordId,
        refCode: l.refCode,
        clientName: l.clientName,
        phone: l.rawPhone || l.phoneDisplay,
        stage: l.stage,
        dueDate: due,
        urgency,
        lastNote: l.outcomeSummary,
        nextAction: l.nextFollowUpDate ? `Scheduled follow-up (${l.nextFollowUpDate})` : `Follow up on ${l.rawStatus} enquiry`,
      })
    }
    for (const t of myTasks.filter(x => x.status !== 'Done')) {
      const due = t.due_date || today
      const urgency: 'overdue' | 'today' | 'upcoming' = due < today ? 'overdue' : due === today ? 'today' : 'upcoming'
      detailedFollowUps.push({
        id: `fu-task-${t.id}`,
        entity: 'task',
        recordId: t.id,
        refCode: `TASK-${t.id}`,
        clientName: t.title,
        phone: '',
        stage: t.priority,
        dueDate: due,
        urgency,
        lastNote: t.description || `Assigned by ${t.fromName}`,
        nextAction: `Complete task due ${due}`,
      })
    }
    for (const v of upcomingViewings) {
      const due = String(v.starts_at || today).slice(0, 10)
      const urgency: 'overdue' | 'today' | 'upcoming' = due < today ? 'overdue' : due === today ? 'today' : 'upcoming'
      detailedFollowUps.push({
        id: `fu-view-${v.id}`,
        entity: 'viewing',
        recordId: v.id,
        refCode: 'VIEWING',
        clientName: v.title,
        phone: '',
        stage: 'Viewing',
        dueDate: due,
        urgency,
        lastNote: v.location,
        nextAction: `Site visit scheduled (${due})`,
      })
    }
    const URGENCY_RANK = { overdue: 0, today: 1, upcoming: 2 }
    detailedFollowUps.sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency] || a.dueDate.localeCompare(b.dueDate))

    return {
      user: formatNativeUser(u),
      todayDubai: today,
      kpis: {
        loanBookAed,
        expectedDsaAed,
        activeCasesCount: activeDeals.length,
        totalLeadsCount: leads.length,
        todayEnquiriesCount,
        checkedInCount: operationalStaffSummary.filter(m => m.checkedInToday).length,
        totalStaffCount: operationalStaffSummary.length,
        activeFieldVisitsCount,
        pendingApprovalsCount: pendingApprovals.length,
        eibor3m: 4.18,
      },
      stageCounts,
      myTasks,
      teamTasks: full ? mappedTasks : myTasks,
      teamTaskSummary,
      assignableStaff,
      pipelinePrivacyScope: brokerageWide ? 'brokerage' : 'private_own',
      myPipelineStages,
      myPipelineItems,
      todayDailyWork: {
        date: today,
        submitted: Boolean(todayReportData?.submitted),
        status: todayReportData?.status || 'Not Logged Yet',
        metrics: todayReportData?.metrics || { ...EMPTY_DAILY_METRICS },
        sectionNotes: todayReportData?.sectionNotes || {},
        workSummary: todayReportData?.workSummary || '',
        activitiesCount: todayReportData?.activities?.length || 0,
        // Latest five entries, newest first, for the Home card.
        recent: (todayReportData?.activities || []).slice(-5).reverse(),
      },
      tomorrowPlan: tomorrowPlan || {
        targetDate: tomorrowDate,
        metrics: { ...EMPTY_DAILY_METRICS },
        sectionNotes: {},
        summary: '',
      },
      planVsActual,
      teamPlanAudit,
      detailedFollowUps: detailedFollowUps.slice(0, 40),
      assignedClients: leads.slice(0, 20).map(l => ({
        id: String(l.id),
        referenceCode: l.lead_no || `SWK-${l.id}`,
        contactName: l.contact_name || l.company || 'Client',
        phoneDisplay: isRestrictedStaffUser(u) ? maskPhone(l.phone) : String(l.phone || '—'),
        sourceChannel: l.source || 'Direct',
        propertyPriceAed: fromCents(l.est_value || 0),
        status: l.status || 'New',
        receivedDateDubai: String(l.created_at || today).slice(0, 10),
      })),
      upcomingDeadlines: upcomingViewings,
      criticalAlerts: notifs,
      pendingApprovals: pendingApprovals.slice(0, 10).map(a => ({
        id: a.id,
        approval_kind: a.approval_kind,
        approval_mode: a.approval_mode,
        title: a.title,
        status: a.status,
      })),
    }
  })

  /* ------------------------------------------------------------------ Follow-ups (open enquiries by next follow-up date) */

  /** One enquiry as the Follow-ups and My cases screens show it: next follow-up bucket, logged history, who may log. */
  function enquiryItem(l: any, u: any, ctx: { today: string; restricted: boolean; names: Map<number, string>; canLogAny: boolean }) {
    const { today, restricted, names, canLogAny } = ctx
    const next = String(l.next_follow_up || '').slice(0, 10)
    const bucket = !next ? 'noDate' : next < today ? 'overdue' : next === today ? 'dueToday' : 'later'
    const mine = Number(l.owner_id) === Number(u.id) || Number(l.created_by) === Number(u.id)
    // Notes hold "[YYYY-MM-DD · Name] what happened" lines written by POST /followups/log.
    const history = String(l.notes || '')
      .split('\n')
      .map(line => /^\[(\d{4}-\d{2}-\d{2}) · ([^\]]+)\] (.+)$/.exec(line.trim()))
      .filter((m): m is RegExpExecArray => !!m)
      .map(m => ({ date: m[1]!, by: m[2]!, text: m[3]! }))
      .reverse()
      .slice(0, 10)
    return {
      id: String(l.id),
      ref: String(l.lead_no || `SWK-${l.id}`),
      name: String(l.contact_name || l.company || 'Client'),
      // Restricted staff see full numbers only on their own enquiries, so they can call and WhatsApp them.
      phone: restricted && !mine ? maskPhone(l.phone) : String(l.phone || ''),
      status: String(l.status || 'New'),
      source: String(l.source || ''),
      area: String(l.destination || ''),
      budgetAed: fromCents(l.est_value || 0),
      ownerName: names.get(Number(l.owner_id || l.created_by)) || '',
      nextFollowUp: next || null,
      bucket,
      lastRemark: String(l.remarks || ''),
      history,
      canLog: mine || canLogAny,
    }
  }

  app.get('/api/v1/follow-ups', async (req) => {
    const u = ensureStaff(req)
    const today = dubaiToday()
    const canSeeTeam = seesTeam(u)
    const scope = (req.query as Record<string, string | undefined>).scope === 'team' && canSeeTeam ? 'team' : 'mine'
    const canLogAny = canSeeTeam // same rule as POST /followups/log
    const restricted = isRestrictedStaffUser(u)
    const names = new Map(q.all<any>(`SELECT id, name, email FROM users`).map(x => [Number(x.id), String(x.name || x.email)]))
    const CLOSED = `('Converted', 'Lost', 'Unqualified', 'Cancelled')`
    const rows = scope === 'team'
      ? scopedDb(u).all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL AND status NOT IN ${CLOSED} ORDER BY id DESC LIMIT 500`)
      : q.all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL AND status NOT IN ${CLOSED} AND (owner_id = ? OR created_by = ?) ORDER BY id DESC LIMIT 500`, u.id, u.id)

    const items = rows.map(l => enquiryItem(l, u, { today, restricted, names, canLogAny }))
    const rank: Record<string, number> = { overdue: 0, dueToday: 1, later: 2, noDate: 3 }
    items.sort((a, b) => rank[a.bucket]! - rank[b.bucket]! || String(a.nextFollowUp).localeCompare(String(b.nextFollowUp)))
    const count = (b: string) => items.filter(i => i.bucket === b).length
    return {
      scope,
      canSeeTeam,
      today,
      counts: { overdue: count('overdue'), dueToday: count('dueToday'), later: count('later'), noDate: count('noDate') },
      items,
    }
  })

  /** My cases (Betterway): own case files (deals) and enquiries; owners and independents see the whole brokerage. */
  app.get('/api/v1/my-cases', async (req) => {
    const u = ensureStaff(req)
    const today = dubaiToday()
    const brokerageWide = seesTeam(u)
    const restricted = isRestrictedStaffUser(u)
    const names = new Map(q.all<any>(`SELECT id, name, email FROM users`).map(x => [Number(x.id), String(x.name || x.email)]))
    const leads = scopedDb(u).all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 300`)
    const enquiries = leads.map(l => ({
      ...enquiryItem(l, u, { today, restricted, names, canLogAny: brokerageWide }),
      createdAt: String(l.created_at || '').slice(0, 10),
    }))
    const stageLabel = new Map(PIPELINE_12_STAGES.map(st => [st.code, st.label]))
    const cases = dealsForUser(u, 300).map(d => {
      const party = d.client_id ? q.get<any>(`SELECT name, phone FROM parties WHERE id = ?`, d.client_id) : null
      const prop = d.property_id ? q.get<any>(`SELECT title, project_name, community_ref FROM properties WHERE id = ?`, d.property_id) : null
      const code = resolveStage12Code(d.stage_12, d.operational_status, d.job_status)
      const lost = ['Cancelled', 'Lost'].includes(String(d.job_status || ''))
      return {
        id: String(d.id),
        ref: String(d.job_no || `SWK-DEAL-${d.id}`),
        client: String(party?.name || d.deal_name || `Client case #${d.id}`),
        phone: String(party?.phone || ''),
        stage: lost ? String(d.job_status) : stageLabel.get(code) || String(d.operational_status || d.job_status || ''),
        state: lost ? ('lost' as const) : code === 'DISBURSED_CLOSED' || String(d.job_status || '').toLowerCase().includes('complet') ? ('closed' as const) : ('open' as const),
        dealType: String(d.deal_type || ''),
        community: String(prop?.project_name || prop?.title || prop?.community_ref || ''),
        valueAed: fromCents(d.deal_value || d.total_revenue || 0),
        ownerName: (d.agent_id && q.val<string>(`SELECT name FROM agents WHERE id = ?`, d.agent_id)) || names.get(Number(d.created_by)) || '',
        openedAt: String(d.created_at || '').slice(0, 10),
      }
    })
    return { scope: brokerageWide ? 'all' : 'mine', today, cases, enquiries }
  })

  /* ------------------------------------------------------------------ Staff workflow (calls → enquiries → closings) */

  /**
   * One row per staff member for the chosen period: calls, enquiries, leads worked, viewings,
   * offers, closings, losses, conversion and overdue follow-ups. Owners and managers see the
   * whole team; everyone else sees only their own row.
   */
  /** Everything one person entered: work day by day, today's and tomorrow's plan, follow-ups, closings and commission. */
  app.get('/api/v1/team/workflow/:userId', async (req) => {
    const me = ensureStaff(req)
    const x = viewedUser(me, String((req.params as { userId: string }).userId))
    const today = dubaiToday()
    const range = String((req.query as Record<string, string | undefined>).range || 'today')
    const from = range === 'month' ? `${today.slice(0, 7)}-01` : range === 'week' ? addDaysIso(today, -6) : today
    const fromTs = new Date(`${from}T00:00:00+04:00`).toISOString()
    const uid = Number(x.id)
    const agIds = agentIdsForUser(x)
    const agIn = agIds.length ? `agent_id IN (${agIds.map(() => '?').join(',')})` : '0 = 1'
    const seeMoney = uid === Number(me.id) || recordVisibility(me) === 'all' || can(me, 'finance', 'view')
    const named = seesClientsOf(me, uid)
    const reports = q.all<any>(`SELECT report_date, status, system_snapshot FROM daily_reports WHERE deleted_at IS NULL AND user_id = ? AND report_date >= ? AND report_date <= ? ORDER BY report_date DESC, id DESC`, uid, from, today)
    const todayReport = latestDailyReportForDay(employeeIdForUser(x), uid, today)
    const next = todayReport ? extractNextDayPlan(todayReport, addDaysIso(today, 1)) : null
    return {
      userId: String(uid),
      name: String(x.name || x.email),
      from,
      to: today,
      work: reports.map(r => ({ date: String(r.report_date), closed: SUBMITTED_DAILY_STATUSES.has(String(r.status || '')), entries: hideClients(me, uid, normalizeDailyActivities(parseSnapshotJson(r.system_snapshot).staff_report?.activities)) })),
      planToday: hideClients(me, uid, startedDayPlan(employeeIdForUser(x), uid, today)),
      planTomorrow: next && next.targetDate === addDaysIso(today, 1) ? hideClients(me, uid, next.plannedActivities) : [],
      planNote: next?.summary ?? '',
      followUps: q.all<any>(
        `SELECT id, lead_no, contact_name, phone, status, next_follow_up FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?) AND next_follow_up IS NOT NULL AND next_follow_up <> ''
            AND status NOT IN ('Converted', 'Lost', 'Unqualified', 'Cancelled') ORDER BY next_follow_up LIMIT 100`, uid, uid,
      ).map(l => ({ id: Number(l.id), ref: String(l.lead_no || ''), client: named ? String(l.contact_name || '') : '', phone: named ? String(l.phone || '') : '', status: String(l.status || ''), date: String(l.next_follow_up) })),
      closed: q.all<any>(
        `SELECT id, job_no, deal_name, job_status, updated_at FROM jobs WHERE deleted_at IS NULL AND job_status IN ('Contract Signed', 'DLD Approved', 'Title Deed Issued', 'Completed') AND (${agIn} OR created_by = ?) AND updated_at >= ? ORDER BY updated_at DESC LIMIT 100`,
        ...agIds, uid, fromTs,
      ).map(j => ({ id: Number(j.id), ref: String(j.job_no || ''), name: named ? String(j.deal_name || '') : '', status: String(j.job_status || ''), date: String(j.updated_at).slice(0, 10) })),
      commissions: !seeMoney || !agIds.length ? [] : q.all<any>(
        `SELECT id, transaction_date, gross_commission, agent_share, status FROM agent_commissions WHERE deleted_at IS NULL AND ${agIn} AND status <> 'Cancelled' AND transaction_date >= ? AND transaction_date <= ? ORDER BY transaction_date DESC LIMIT 100`,
        ...agIds, from, today,
      ).map(c => ({ id: Number(c.id), date: String(c.transaction_date), gross: fromCents(Number(c.gross_commission) || 0), share: fromCents(Number(c.agent_share) || 0), status: String(c.status || '') })),
    }
  })

  app.get('/api/v1/team/workflow', async (req) => {
    const u = ensureStaff(req)
    const range = String((req.query as Record<string, string | undefined>).range || 'today')
    const today = dubaiToday()
    const from = range === 'month' ? `${today.slice(0, 8)}01` : range === 'week' ? addDaysIso(today, -6) : today
    const toExcl = addDaysIso(today, 1)
    // Timestamps are stored in UTC; turn the Dubai day bounds into UTC instants so 00:00-04:00 Dubai is not dropped.
    const fromTs = new Date(`${from}T00:00:00+04:00`).toISOString()
    const toTs = new Date(`${toExcl}T00:00:00+04:00`).toISOString()
    const seeTeam = seesTeam(u)
    const seeMoney = (id: number) => id === Number(u.id) || recordVisibility(u) === 'all' || (seeTeam && can(u, 'finance', 'view'))

    const staff = q.all<any>(
      `SELECT id, name, email, designation FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL ORDER BY name ASC`,
    ).filter(s => (seeTeam ? inMyTeam(u, s) : Number(s.id) === Number(u.id)))

    const inRange = (col: string) => `${col} >= ? AND ${col} < ?`
    const count = (sql: string, ...p: any[]) => Number(q.val<number>(sql, ...p) ?? 0)
    const CLOSED_DEAL = `('Contract Signed', 'DLD Approved', 'Title Deed Issued', 'Completed')`

    const rows = staff.map(s => {
      const uid = Number(s.id)
      const agIds = agentIdsForUser(s)
      const agIn = agIds.length ? `agent_id IN (${agIds.map(() => '?').join(',')})` : '0 = 1'
      const pbxCalls = count(`SELECT COUNT(*) FROM pbx_calls WHERE user_id = ? AND ${inRange('started_at')}`, uid, fromTs, toTs)
      const connected = count(
        `SELECT COUNT(*) FROM pbx_calls WHERE user_id = ? AND ${inRange('started_at')} AND (answered_at IS NOT NULL OR duration_sec > 0)`,
        uid, fromTs, toTs,
      )
      const loggedCalls = count(
        `SELECT COUNT(*) FROM activities WHERE deleted_at IS NULL AND type = 'Call' AND (owner_id = ? OR created_by = ?) AND ${inRange('COALESCE(start_at, created_at)')}`,
        uid, uid, fromTs, toTs,
      )
      const coldCalls = count(
        `SELECT COUNT(*) FROM cold_calls WHERE deleted_at IS NULL AND owner_id = ? AND ${inRange('last_called_at')}`,
        uid, fromTs, toTs,
      )
      const enquiries = count(
        `SELECT COUNT(*) FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?) AND ${inRange('created_at')}`,
        uid, uid, fromTs, toTs,
      )
      const worked = count(
        `SELECT COUNT(*) FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?) AND ${inRange('updated_at')}`,
        uid, uid, fromTs, toTs,
      )
      const viewings = count(
        `SELECT COUNT(*) FROM viewings WHERE deleted_at IS NULL AND (${agIn} OR created_by = ?) AND ${inRange('scheduled_at')}`,
        ...agIds, uid, fromTs, toTs,
      )
      const offers = count(
        `SELECT COUNT(*) FROM offers WHERE deleted_at IS NULL AND created_by = ? AND ${inRange('offer_date')}`,
        uid, fromTs, toTs,
      )
      const wonLeads = count(
        `SELECT COUNT(*) FROM leads WHERE deleted_at IS NULL AND status = 'Converted' AND (owner_id = ? OR created_by = ?) AND ${inRange('updated_at')}`,
        uid, uid, fromTs, toTs,
      )
      const closedDeals = count(
        `SELECT COUNT(*) FROM jobs WHERE deleted_at IS NULL AND job_status IN ${CLOSED_DEAL} AND (${agIn} OR created_by = ?) AND ${inRange('updated_at')}`,
        ...agIds, uid, fromTs, toTs,
      )
      const lost = count(
        `SELECT COUNT(*) FROM leads WHERE deleted_at IS NULL AND status IN ('Lost', 'Unqualified', 'Cancelled') AND (owner_id = ? OR created_by = ?) AND ${inRange('updated_at')}`,
        uid, uid, fromTs, toTs,
      )
      const overdueFollowUps = count(
        `SELECT COUNT(*) FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?) AND next_follow_up IS NOT NULL AND next_follow_up <> '' AND next_follow_up < ?
           AND status NOT IN ('Converted', 'Lost', 'Unqualified', 'Cancelled')`,
        uid, uid, today,
      )
      const closed = wonLeads + closedDeals
      // What the person reported (daily work entries and quick counts); the phone system's own count wins when it is higher.
      const reported = q.all<any>(`SELECT system_snapshot FROM daily_reports WHERE deleted_at IS NULL AND user_id = ? AND report_date >= ? AND report_date <= ?`, uid, from, today)
        .map(r => normalizeDailyMetrics(parseSnapshotJson(r.system_snapshot).staff_report?.metrics))
        .reduce((a, m) => ({ calls: a.calls + m.callsMade, followUps: a.followUps + m.followUpsDone, meetings: a.meetings + m.clientMeetings, viewings: a.viewings + m.viewingsConducted }), { calls: 0, followUps: 0, meetings: 0, viewings: 0 })
      const money = (paidOnly: boolean) => agIds.length && seeMoney(uid)
        ? fromCents(Number(q.val<number>(`SELECT COALESCE(SUM(agent_share), 0) FROM agent_commissions WHERE deleted_at IS NULL AND ${agIn} AND status <> 'Cancelled'${paidOnly ? ` AND status = 'Paid'` : ''} AND transaction_date >= ? AND transaction_date <= ?`, ...agIds, from, today) ?? 0))
        : seeMoney(uid) ? 0 : null
      // Today columns (always today, whatever the range): attendance, work logged, plan done, tomorrow's plan, follow-ups due.
      const day = staffDay(uid, today)
      const todayReport = latestDailyReportForDay(employeeIdForUser(s), uid, today)
      const next = todayReport ? extractNextDayPlan(todayReport, addDaysIso(today, 1)) : null
      const dueToday = count(
        `SELECT COUNT(*) FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?) AND next_follow_up = ?
           AND status NOT IN ('Converted', 'Lost', 'Unqualified', 'Cancelled')`,
        uid, uid, today,
      )
      return {
        userId: String(uid),
        name: String(s.name || s.email),
        designation: String(s.designation || ''),
        initials: initialsOf(s.name || s.email),
        calls: Math.max(pbxCalls + loggedCalls + coldCalls, reported.calls),
        followUpsDone: reported.followUps,
        meetings: reported.meetings,
        commission: money(false),
        commissionPaid: money(true),
        connected,
        enquiries,
        worked,
        viewings: Math.max(viewings, reported.viewings),
        offers,
        closed,
        lost,
        conversionPct: enquiries > 0 ? Math.round((closed / enquiries) * 100) : null,
        overdueFollowUps,
        checkIn: day.off ? 'Off' : day.checkIn,
        logged: day.entries,
        planDone: day.plan.done,
        planTotal: day.plan.total,
        tomorrowPlanned: next && next.targetDate === addDaysIso(today, 1) ? next.plannedActivities.length : 0,
        dueToday,
      }
    })

    const sum = (
      k: 'calls' | 'connected' | 'enquiries' | 'worked' | 'viewings' | 'offers' | 'closed' | 'lost' | 'overdueFollowUps'
        | 'logged' | 'planDone' | 'planTotal' | 'tomorrowPlanned' | 'dueToday' | 'followUpsDone' | 'meetings' | 'commission' | 'commissionPaid',
    ) =>
      rows.reduce((a, r) => a + (r[k] ?? 0), 0)
    const totals = {
      calls: sum('calls'),
      connected: sum('connected'),
      enquiries: sum('enquiries'),
      worked: sum('worked'),
      viewings: sum('viewings'),
      offers: sum('offers'),
      closed: sum('closed'),
      lost: sum('lost'),
      overdueFollowUps: sum('overdueFollowUps'),
      checkedIn: rows.filter(r => r.checkIn && r.checkIn !== 'Off').length,
      logged: sum('logged'),
      planDone: sum('planDone'),
      planTotal: sum('planTotal'),
      tomorrowPlanned: sum('tomorrowPlanned'),
      dueToday: sum('dueToday'),
      followUpsDone: sum('followUpsDone'),
      meetings: sum('meetings'),
      commission: sum('commission'),
      commissionPaid: sum('commissionPaid'),
    }
    return {
      range: range === 'month' || range === 'week' ? range : 'today',
      from,
      to: today,
      scope: seeTeam ? 'team' : 'self',
      rows: rows.sort((a, b) => b.closed - a.closed || b.calls - a.calls || a.name.localeCompare(b.name)),
      totals: { ...totals, conversionPct: totals.enquiries > 0 ? Math.round((totals.closed / totals.enquiries) * 100) : null },
    }
  })

  /* ------------------------------------------------------------------ CRM Leads */

  app.get('/api/v1/crm/leads', async (req) => {
    const u = ensureStaff(req)
    const today = dubaiToday()
    const rows = scopedDb(u).all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`)
    const leads = rows.map(l => ({
      id: String(l.id),
      reference_code: l.lead_no || `SWK-${l.id}`,
      contact_name: l.contact_name || l.company || 'Client',
      contact_phone: isRestrictedStaffUser(u) ? maskPhone(l.phone) : String(l.phone || ''),
      contact_phone_masked: maskPhone(l.phone),
      source_channel: l.source || 'Direct',
      status: l.status || 'New',
      property_price_aed: fromCents(l.est_value || 0),
      received_date_dubai: String(l.created_at || today).slice(0, 10),
      assigned_to: l.owner_id ? String(l.owner_id) : null,
      created_at: String(l.created_at || nowIso()),
    }))
    return {
      leads,
      todayCount: leads.filter(l => l.received_date_dubai === today).length,
    }
  })

  app.post('/api/v1/crm/leads', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      contactName: z.string().min(1).max(160),
      contactPhone: z.string().max(60).optional().default(''),
      contactEmail: z.string().max(160).optional().default(''),
      sourceChannel: z.string().max(80).optional().default('Mobile App'),
      propertyPriceAed: z.coerce.number().min(0).optional().default(0),
      segment: z.enum(['Leasing', 'Off-Plan', 'Secondary', 'Commercial']).optional(),
      area: z.string().trim().max(160).optional().default(''),
      bedrooms: z.coerce.number().int().min(0).max(20).optional(),
      requirements: z.record(z.string().max(40), z.string().trim().max(200)).optional().default({}),
      nextFollowUp: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      notes: z.string().max(2000).optional().default(''),
    }).parse(req.body || {})
    // OS keeps three departments; Commercial deals sit under Secondary (sale) or Leasing (lease) with the segment tag in notes.
    const division = b.segment === 'Leasing' ? 'Leasing'
      : b.segment === 'Off-Plan' ? 'Sales of Off-Plan Projects'
      : b.segment === 'Commercial' ? (/lease|rent/i.test(b.requirements.dealType || '') ? 'Leasing' : 'Secondary Projects')
      : b.segment === 'Secondary' ? 'Secondary Projects' : null
    const reqLines = Object.entries(b.requirements).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`)
    const notes = [b.segment ? `Segment: ${b.segment}` : '', reqLines.length ? `Requirement — ${reqLines.join(' · ')}` : '', b.notes]
      .filter(Boolean)
      .join('\n')
      .slice(0, 4000)
    const now = nowIso()
    const refNo = `SWK-${dubaiToday().replace(/-/g, '').slice(2)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`
    const id = q.insert(
      `INSERT INTO leads (lead_no, contact_name, phone, email, source, status, est_value, owner_id, notes,
                          department_division, destination, bedrooms_wanted, next_follow_up, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      refNo,
      b.contactName.trim(),
      b.contactPhone.trim(),
      b.contactEmail.trim(),
      b.sourceChannel,
      'New',
      toCents(b.propertyPriceAed),
      u.id,
      notes,
      division,
      b.area || null,
      b.bedrooms ?? null,
      b.nextFollowUp ?? null,
      u.id,
      now,
      now,
    )
    emitLive('leads', 'crm', Number(id), 'create', u.id)
    return {
      ok: true,
      lead: {
        id: String(id),
        reference_code: refNo,
        contact_name: b.contactName.trim(),
        contact_phone: b.contactPhone.trim(),
        contact_phone_masked: maskPhone(b.contactPhone),
        source_channel: b.sourceChannel,
        status: 'New',
        property_price_aed: b.propertyPriceAed,
        received_date_dubai: dubaiToday(),
        assigned_to: String(u.id),
        created_at: now,
      },
    }
  })

  /** Update a client lead's stage, outcome/what happened, and next follow-up date (strictly private to assigned agent or leadership). */
  app.patch('/api/v1/crm/leads/:id', async (req) => {
    const u = ensureStaff(req)
    const id = idOf((req.params as any).id)
    const existing = q.get<any>(`SELECT * FROM leads WHERE id = ? AND deleted_at IS NULL`, id)
    if (!existing) throw new HttpError(404, 'Lead not found')
    if (!canSeeLead(u, id)) {
      throw new HttpError(403, 'You can only view and update your own leads and enquiries.')
    }
    const b = z.object({
      status: z.string().trim().max(60).optional(),
      remarks: z.string().trim().max(2000).optional(),
      notes: z.string().trim().max(4000).optional(),
      nextFollowUp: z.string().trim().max(20).nullable().optional(),
      nonConversionReason: z.string().trim().max(160).optional(),
      nonConversionNotes: z.string().trim().max(2000).optional(),
    }).parse(req.body || {})
    const now = nowIso()
    const appendedNotes = b.notes
      ? `${existing.notes ? `${existing.notes}\n` : ''}[${dubaiToday()} · ${u.name}] ${b.notes}`
      : existing.notes
    q.run(
      `UPDATE leads
          SET status = ?,
              remarks = ?,
              notes = ?,
              next_follow_up = ?,
              non_conversion_reason = ?,
              non_conversion_notes = ?,
              updated_at = ?
        WHERE id = ?`,
      b.status ?? existing.status,
      b.remarks ?? existing.remarks,
      appendedNotes ?? null,
      b.nextFollowUp !== undefined ? (b.nextFollowUp || null) : existing.next_follow_up,
      b.nonConversionReason ?? existing.non_conversion_reason,
      b.nonConversionNotes ?? existing.non_conversion_notes,
      now,
      id,
    )
    emitLive('leads', 'crm', id, 'update', u.id)
    return { ok: true, id: String(id), status: b.status ?? existing.status }
  })

  /** 1-tap Follow-Up Logger (logs call/WhatsApp/outcome + schedules next follow-up date with instant SSE sync). */
  app.post('/api/v1/followups/log', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      entity: z.enum(['lead', 'task']),
      recordId: z.coerce.number().int().positive(),
      outcomeNote: z.string().trim().min(1).max(1500),
      nextFollowUpDate: z.string().trim().max(20).nullable().optional(),
      nextStatus: z.string().trim().max(60).optional(),
    }).parse(req.body || {})
    const now = nowIso()
    if (b.entity === 'lead') {
      const lead = q.get<any>(`SELECT * FROM leads WHERE id = ? AND deleted_at IS NULL`, b.recordId)
      if (!lead) throw new HttpError(404, 'Lead not found')
      if (!canSeeLead(u, b.recordId)) {
        throw new HttpError(403, 'You can only log follow-ups on your own leads.')
      }
      const nextNotes = `${lead.notes ? `${lead.notes}\n` : ''}[${dubaiToday()} · ${u.name}] ${b.outcomeNote}`
      q.run(
        `UPDATE leads SET status = ?, remarks = ?, notes = ?, next_follow_up = ?, updated_at = ? WHERE id = ?`,
        b.nextStatus || (lead.status === 'New' ? 'Contacted' : lead.status),
        b.outcomeNote,
        nextNotes,
        b.nextFollowUpDate !== undefined ? (b.nextFollowUpDate || null) : lead.next_follow_up,
        now,
        b.recordId,
      )
      emitLive('leads', 'crm', b.recordId, 'update', u.id)
      return { ok: true }
    }
    const task = q.get<any>(`SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL`, b.recordId)
    if (!task) throw new HttpError(404, 'Task not found')
    if (!isFullAccessSwkUser(u) && Number(task.assignee_id) !== u.id && Number(task.created_by) !== u.id) {
      throw new HttpError(403, 'Not allowed to update this task')
    }
    const done = b.nextStatus === 'Done'
    const nextDesc = `${task.description ? `${task.description}\n` : ''}[${dubaiToday()} · ${u.name}] ${b.outcomeNote}`
    q.run(
      `UPDATE tasks SET status = ?, description = ?, due_date = ?, completed_at = ?, updated_at = ? WHERE id = ?`,
      b.nextStatus || task.status,
      nextDesc,
      b.nextFollowUpDate || task.due_date,
      done ? now : task.completed_at,
      now,
      b.recordId,
    )
    emitLive('tasks', 'projects', b.recordId, 'update', u.id)
    return { ok: true }
  })

  /* ------------------------------------------------------------------ Tasks */

  function assertValidTaskAssignee(assigner: any, assigneeId: number) {
    const target = q.get<any>(
      `SELECT u.id, u.name, u.email, u.designation, u.party_id, r.name AS role_name
         FROM users u LEFT JOIN roles r ON r.id = u.role_id
        WHERE u.id = ? AND u.deleted_at IS NULL`,
      assigneeId,
    )
    if (!target) throw bad('Selected assignee does not exist.')
    const emp = q.get<any>(`SELECT designation FROM employees WHERE deleted_at IS NULL AND (user_id = ? OR lower(email) = lower(?)) LIMIT 1`, assigneeId, String(target.email || ''))
    const subject = { ...target, designation: emp?.designation || target.designation }
    if (!canAssignTaskTo(assigner, subject)) {
      throw new HttpError(403, 'You cannot assign tasks to the Owner or anyone senior to you.')
    }
    return subject
  }

  /** Returns strictly the staff members the logged-in user is allowed to assign tasks to (never Owners or job seniors). */
  app.get('/api/v1/tasks/assignable-staff', async (req) => {
    const u = ensureStaff(req)
    const users = q.all<any>(
      `SELECT u.id, u.name, u.email, u.designation, u.party_id, r.name AS role_name
         FROM users u LEFT JOIN roles r ON r.id = u.role_id
        WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL
        ORDER BY u.name ASC`,
    )
    const empMap = new Map<number, string>()
    const empEmailMap = new Map<string, string>()
    for (const e of q.all<any>(`SELECT user_id, email, designation FROM employees WHERE deleted_at IS NULL`)) {
      if (e.user_id && e.designation) empMap.set(Number(e.user_id), String(e.designation))
      if (e.email && e.designation) empEmailMap.set(String(e.email).toLowerCase(), String(e.designation))
    }
    const staff = users
      .filter(candidate => {
        const desig = empMap.get(Number(candidate.id)) || empEmailMap.get(String(candidate.email || '').toLowerCase()) || candidate.designation
        return canAssignTaskTo(u, { ...candidate, designation: desig })
      })
      .map(candidate => {
        const desig = empMap.get(Number(candidate.id)) || empEmailMap.get(String(candidate.email || '').toLowerCase()) || candidate.designation || candidate.role_name || 'Staff'
        return {
          userId: String(candidate.id),
          name: String(candidate.name || candidate.email),
          designation: String(desig),
          roleName: String(candidate.role_name || 'Staff'),
          isSelf: Number(candidate.id) === Number(u.id),
          hierarchyRank: staffHierarchyRank({ ...candidate, designation: desig }),
        }
      })
    return { staff, myRank: staffHierarchyRank(u) }
  })

  app.get('/api/v1/tasks', async (req) => {
    const u = ensureStaff(req)
    const scope = String((req.query as any)?.scope || 'mine')
    const full = isFullAccessSwkUser(u) && scope !== 'mine'
    const rows = full
      ? q.all<any>(`SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY due_date ASC, id DESC LIMIT 200`)
      : q.all<any>(`SELECT * FROM tasks WHERE deleted_at IS NULL AND (assignee_id = ? OR created_by = ?) ORDER BY due_date ASC, id DESC LIMIT 150`, u.id, u.id)
    const users = new Map<number, string>(q.all<any>(`SELECT id, name, email FROM users WHERE deleted_at IS NULL`).map(x => [Number(x.id), String(x.name || x.email)]))
    const today = dubaiToday()
    return {
      tasks: rows.map(t => ({
        id: String(t.id),
        title: String(t.title || ''),
        description: String(t.description || ''),
        priority: (['Critical', 'High', 'Normal', 'Low'].includes(t.priority) ? t.priority : 'Normal'),
        status: t.status === 'Done' || t.status === 'Completed' ? 'Done' : t.status === 'In Progress' ? 'In Progress' : 'Todo',
        due_date: String(t.due_date || today).slice(0, 10),
        dueDate: String(t.due_date || today).slice(0, 10),
        assigned_to: String(t.assignee_id || u.id),
        created_by: String(t.created_by || u.id),
        fromId: String(t.created_by || u.id),
        fromName: users.get(Number(t.created_by)) || 'SWK Team',
        toId: String(t.assignee_id || u.id),
        toName: users.get(Number(t.assignee_id)) || 'Unassigned',
        case_id: t.link_entity === 'jobs' && t.link_id ? String(t.link_id) : null,
        completed_at: t.completed_at || null,
      })),
    }
  })

  app.post('/api/v1/tasks', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      title: z.string().min(1).max(240),
      description: z.string().max(2000).optional().default(''),
      priority: z.string().max(30).optional().default('Normal'),
      dueDate: z.string().max(30).optional(),
      due_date: z.string().max(30).optional(),
      assignedTo: z.union([z.string(), z.number()]).optional(),
      assigned_to: z.union([z.string(), z.number()]).optional(),
    }).parse(req.body || {})
    const assigneeId = Number(b.assignedTo || b.assigned_to || u.id) || u.id
    // HARD RULE: Never allow assigning tasks to Owners or anyone senior to the assigner.
    assertValidTaskAssignee(u, assigneeId)
    const due = (b.dueDate || b.due_date || dubaiToday()).slice(0, 10)
    const now = nowIso()
    const id = q.insert(
      `INSERT INTO tasks (title, description, priority, status, due_date, assignee_id, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      b.title.trim(),
      b.description,
      b.priority,
      'Todo',
      due,
      assigneeId,
      u.id,
      now,
      now,
    )
    emitLive('tasks', 'projects', Number(id), 'create', u.id)
    if (assigneeId !== u.id) {
      notify(assigneeId, `New Task Assigned: ${b.title.trim()}`, `From ${u.name} · Due ${due} · Priority: ${b.priority}`, '/e/tasks', 'task')
    }
    return {
      ok: true,
      task: {
        id: String(id),
        title: b.title.trim(),
        description: b.description,
        priority: b.priority,
        status: 'Todo',
        due_date: due,
        dueDate: due,
        assigned_to: String(assigneeId),
        created_by: String(u.id),
        case_id: null,
        completed_at: null,
      },
    }
  })

  app.patch('/api/v1/tasks/:id', async (req) => {
    const u = ensureStaff(req)
    const id = idOf((req.params as any).id)
    const existing = q.get<any>(`SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL`, id)
    if (!existing) throw new HttpError(404, 'Task not found')
    if (!isFullAccessSwkUser(u) && Number(existing.assignee_id) !== u.id && Number(existing.created_by) !== u.id) {
      throw new HttpError(403, 'Not allowed to update this task')
    }
    const b = z.object({
      status: z.string().max(30).optional(),
      title: z.string().max(240).optional(),
      priority: z.string().max(30).optional(),
      description: z.string().max(2000).optional(),
      assignedTo: z.union([z.string(), z.number()]).optional(),
      assigned_to: z.union([z.string(), z.number()]).optional(),
    }).parse(req.body || {})
    const nextAssigneeId = b.assignedTo || b.assigned_to ? Number(b.assignedTo || b.assigned_to) : Number(existing.assignee_id)
    if (nextAssigneeId && nextAssigneeId !== Number(existing.assignee_id)) {
      assertValidTaskAssignee(u, nextAssigneeId)
    }
    const nextStatus = b.status ?? existing.status
    const completedAt = nextStatus === 'Done' ? nowIso() : (b.status ? null : existing.completed_at)
    q.run(
      `UPDATE tasks SET status = ?, title = ?, priority = ?, description = ?, assignee_id = ?, completed_at = ?, updated_at = ? WHERE id = ?`,
      nextStatus,
      b.title ?? existing.title,
      b.priority ?? existing.priority,
      b.description ?? existing.description,
      nextAssigneeId || existing.assignee_id,
      completedAt,
      nowIso(),
      id,
    )
    emitLive('tasks', 'projects', id, 'update', u.id)
    const row = q.get<any>(`SELECT * FROM tasks WHERE id = ?`, id)
    return {
      ok: true,
      task: {
        id: String(row.id),
        title: row.title,
        description: row.description || '',
        priority: row.priority || 'Normal',
        status: row.status === 'Done' || row.status === 'Completed' ? 'Done' : row.status === 'In Progress' ? 'In Progress' : 'Todo',
        due_date: String(row.due_date || dubaiToday()).slice(0, 10),
        assigned_to: String(row.assignee_id || u.id),
        created_by: String(row.created_by || u.id),
        case_id: null,
        completed_at: row.completed_at || null,
      },
    }
  })

  app.delete('/api/v1/tasks/:id', async (req) => {
    const u = ensureStaff(req)
    const id = idOf((req.params as any).id)
    const existing = q.get<any>(`SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL`, id)
    if (!existing) throw new HttpError(404, 'Task not found')
    if (!isFullAccessSwkUser(u) && Number(existing.created_by) !== u.id) {
      throw new HttpError(403, 'Not allowed to delete this task')
    }
    q.run(`UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), id)
    return { ok: true }
  })

  /* ------------------------------------------------------------------ Inside Chat */

  function canAccessChannel(channel: string, u: any, threadId?: number): boolean {
    const clean = String(channel || '').trim()
    const lower = clean.toLowerCase()
    if (lower === 'owners-private') {
      return Boolean(isOwnerSwkUser(u) || u?.is_owner)
    }
    if (clean.startsWith('dm:')) {
      return clean.split(':').slice(1).includes(String(u.id))
    }
    const th = threadId
      ? q.get<{ id: number; kind?: string; title?: string | null }>(`SELECT id, kind, title FROM chat_threads WHERE id = ?`, threadId)
      : (clean ? q.get<{ id: number; kind?: string; title?: string | null }>(`SELECT id, kind, title FROM chat_threads WHERE title = ? LIMIT 1`, clean) : null)
    if (th) {
      if (String(th.title || '').trim().toLowerCase() === 'owners-private') {
        return Boolean(isOwnerSwkUser(u) || u?.is_owner)
      }
      if (th.kind === 'dm' || th.kind === 'group') {
        const member = q.val<number>(`SELECT 1 FROM chat_members WHERE thread_id = ? AND user_id = ?`, th.id, u.id)
        return Boolean(member)
      }
    }
    return true
  }

  function ensureThreadForChannel(channel: string, creatorId: number): number {
    const existing = q.get<{ id: number }>(`SELECT id FROM chat_threads WHERE title = ? LIMIT 1`, channel)
    if (existing) {
      q.run(`INSERT INTO chat_members (thread_id, user_id, last_read_id) VALUES (?,?,0) ON CONFLICT (thread_id, user_id) DO NOTHING`, existing.id, creatorId)
      return existing.id
    }
    const kind = channel.startsWith('dm:') ? 'dm' : 'channel'
    const id = q.insert(
      `INSERT INTO chat_threads (title, kind, created_by, created_at) VALUES (?,?,?,?)`,
      channel,
      kind,
      creatorId,
      nowIso(),
    )
    q.run(`INSERT INTO chat_members (thread_id, user_id, last_read_id) VALUES (?,?,0) ON CONFLICT (thread_id, user_id) DO NOTHING`, id, creatorId)
    if (channel.startsWith('dm:')) {
      for (const pid of channel.split(':').slice(1)) {
        const n = Number(pid)
        if (Number.isInteger(n) && n > 0) {
          q.run(`INSERT INTO chat_members (thread_id, user_id, last_read_id) VALUES (?,?,0) ON CONFLICT (thread_id, user_id) DO NOTHING`, id, n)
        }
      }
    }
    return id
  }

  function decodeChatBody(raw: string): { body: string; metadata?: any; message_kind: string } {
    if (raw.startsWith('__SWK_V1__:')) {
      try {
        const parsed = JSON.parse(raw.slice('__SWK_V1__:'.length))
        return {
          body: String(parsed.body || ''),
          metadata: parsed.metadata ?? null,
          message_kind: String(parsed.message_kind || 'TEXT'),
        }
      } catch {
        /* fallback */
      }
    }
    return { body: raw, metadata: null, message_kind: 'TEXT' }
  }

  function toggleReactionOnMessage(mid: number, emoji: string, u: any) {
    const row = q.get<any>(`SELECT m.*, t.title AS thread_title, t.kind AS thread_kind FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id WHERE m.id = ?`, mid)
    if (!row) throw notFound('Message not found')
    const ch = String(row.thread_title || '')
    if (!canAccessChannel(ch, u, Number(row.thread_id))) {
      throw new HttpError(403, 'Not a participant in this conversation')
    }
    const dec = decodeChatBody(String(row.body || ''))
    const reactions: Record<string, string[]> = { ...(dec.metadata?.reactions || {}) }
    const cur = new Set<string>(reactions[emoji] || [])
    if (cur.has(String(u.id))) cur.delete(String(u.id))
    else cur.add(String(u.id))
    if (cur.size) reactions[emoji] = [...cur]
    else delete reactions[emoji]
    const encoded = `__SWK_V1__:${JSON.stringify({ body: dec.body, message_kind: dec.message_kind, metadata: { ...(dec.metadata || {}), reactions } })}`
    q.run(`UPDATE chat_messages SET body = ? WHERE id = ?`, encoded, mid)
    return reactions
  }

  app.get('/api/v1/chat', async (req) => {
    const u = ensureStaff(req)
    const query = req.query as Record<string, string | undefined>
    const users = new Map<number, { name: string; role: string }>(
      q.all<any>(`SELECT u.id, u.name, u.email, r.name as role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.deleted_at IS NULL`)
        .map(x => [Number(x.id), { name: String(x.name || x.email), role: mapNativeRole({ email: x.email, role_name: x.role_name }) }]),
    )

    if (query.summary === '1') {
      const threads = q.all<{ id: number; title: string; kind: string }>(`SELECT id, title, kind FROM chat_threads WHERE title IS NOT NULL`)
      const channels: Record<string, any> = {}
      const stateMap = readJsonStore<Record<string, any>>(`mobile_chat_state_${u.id}`, {})
      let totalUnread = 0
      for (const th of threads) {
        if (!canAccessChannel(th.title, u, th.id)) continue
        const last = q.get<any>(`SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY id DESC LIMIT 1`, th.id)
        if (!last) continue
        const cnt = q.val<number>(`SELECT COUNT(*) FROM chat_messages WHERE thread_id = ?`, th.id) ?? 0
        const decoded = decodeChatBody(String(last.body || ''))
        const sender = users.get(Number(last.user_id))
        const readAt = stateMap[th.title]?.readAt || ''
        const unread = readAt
          ? (q.val<number>(`SELECT COUNT(*) FROM chat_messages WHERE thread_id = ? AND user_id <> ? AND created_at > ?`, th.id, u.id, readAt) ?? 0)
          : (Number(last.user_id) !== u.id ? 1 : 0)
        const muted = Boolean(stateMap[th.title]?.muted)
        if (!muted) totalUnread += unread
        const previewBody = decoded.body || (last.file_stored ? `📎 ${last.file_name || 'Attachment'}` : '')
        channels[th.title] = {
          id: String(last.id),
          sender_id: String(last.user_id),
          sender_name: sender?.name || 'SWK Team',
          body: previewBody,
          message_kind: decoded.message_kind,
          created_at: last.created_at,
          count: cnt,
          unread,
          muted,
        }
      }
      return { channels, totalUnread }
    }

    const channel = String(query.channel || 'general').trim()
    const th = q.get<{ id: number; kind: string }>(`SELECT id, kind FROM chat_threads WHERE title = ? LIMIT 1`, channel)
    if (!canAccessChannel(channel, u, th?.id)) {
      throw new HttpError(403, 'Not authorized to access this channel')
    }
    const rows = th
      ? q.all<any>(`SELECT * FROM chat_messages WHERE thread_id = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT 200`, th.id)
      : []
    const decodedRows = rows.map(r => ({ r, decoded: decodeChatBody(String(r.body || '')) }))
    // Batch-enrich any attachment entries missing mimeType or sizeBytes from the attachments table.
    const missingAttIds = new Set<number>()
    for (const { decoded } of decodedRows) {
      const atts = decoded.metadata?.attachments
      if (!Array.isArray(atts)) continue
      for (const a of atts) {
        const nid = Number(a?.id)
        if (Number.isInteger(nid) && nid > 0 && (!a.mimeType || !a.sizeBytes)) missingAttIds.add(nid)
      }
    }
    const attMetaById = new Map<number, { mime: string; size: number; file_name: string }>()
    if (missingAttIds.size > 0) {
      const ids = [...missingAttIds]
      const ph = ids.map(() => '?').join(',')
      for (const a of q.all<any>(`SELECT id, mime, size, file_name FROM attachments WHERE id IN (${ph}) AND deleted_at IS NULL`, ...ids)) {
        attMetaById.set(Number(a.id), { mime: String(a.mime || ''), size: Number(a.size || 0), file_name: String(a.file_name || '') })
      }
    }
    const stateMap = readJsonStore<Record<string, any>>(`mobile_chat_state_${u.id}`, {})
    const rawCalls = readJsonStore<any[]>('mobile_calls_v1', [])
    const rawActiveCall =
      rawCalls.find(
        c =>
          (c.status === 'ringing' || c.status === 'accepted') &&
          c.group?.channel === channel &&
          !(c.status === 'ringing' && Date.now() - Date.parse(c.createdAt || '') > 65_000),
      ) || null
    const activeCall = rawActiveCall
      ? {
          id: String(rawActiveCall.id),
          video: Boolean(rawActiveCall.video),
          joined: Array.isArray(rawActiveCall.group?.joined) ? rawActiveCall.group.joined.map(String) : [],
        }
      : null
    return {
      messages: decodedRows.map(({ r, decoded }) => {
        const sender = users.get(Number(r.user_id))
        const isCallLog = decoded.message_kind === 'CALL' || String(r.kind || '') === 'call'
        const metaAtts = Array.isArray(decoded.metadata?.attachments)
          ? decoded.metadata.attachments.map((att: any) => {
              const found = attMetaById.get(Number(att?.id))
              return {
                ...att,
                name: att?.name || found?.file_name || 'attachment',
                mimeType: att?.mimeType || att?.mime || found?.mime || undefined,
                sizeBytes: att?.sizeBytes ?? att?.size ?? found?.size ?? undefined,
                downloadUrl: att?.downloadUrl || att?.url || (att?.id ? `/api/v1/attachments/${encodeURIComponent(String(att.id))}/download` : undefined),
              }
            })
          : []
        if (r.file_stored) {
          metaAtts.unshift({
            id: `chat-file-${r.id}`,
            name: String(r.file_name || 'attachment'),
            mimeType: String(r.file_mime || 'application/octet-stream'),
            sizeBytes: Number(r.file_size || 0),
            downloadUrl: `/api/chat/files/${r.id}`,
          })
        }
        const mergedMetadata =
          metaAtts.length > 0
            ? { ...(decoded.metadata || {}), attachments: metaAtts }
            : decoded.metadata
        return {
          id: String(r.id),
          channel,
          sender_id: String(r.user_id),
          sender_name: sender?.name || 'SWK Team',
          sender_role: isCallLog ? 'CALL' : (sender?.role || 'ADVISOR'),
          message_kind: decoded.message_kind,
          body: decoded.body,
          created_at: r.created_at,
          metadata: mergedMetadata,
        }
      }),
      muted: Boolean(stateMap[channel]?.muted),
      typing: [],
      activeCall,
    }
  })

  app.post('/api/v1/chat', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      channel: z.string().min(1).max(120).default('general'),
      body: z.string().max(4000).default(''),
      messageKind: z.string().max(30).optional().default('TEXT'),
      metadata: z.any().optional(),
      action: z.string().max(30).optional(),
      messageId: z.string().max(60).optional(),
      emoji: z.string().max(20).optional(),
    }).parse(req.body || {})

    if (!canAccessChannel(b.channel, u)) {
      throw new HttpError(403, 'Not authorized to post in this channel')
    }

    if (b.action === 'react' && b.messageId && b.emoji) {
      const mid = Number(b.messageId)
      if (!Number.isFinite(mid)) throw bad('Invalid messageId')
      const reactions = toggleReactionOnMessage(mid, b.emoji, u)
      return { ok: true, reactions }
    }

    const threadId = ensureThreadForChannel(b.channel, u.id)
    const now = nowIso()
    const normalizedMeta = b.metadata
      ? {
          ...b.metadata,
          ...(Array.isArray(b.metadata.attachments)
            ? {
                attachments: b.metadata.attachments.map((att: any) => ({
                  ...att,
                  downloadUrl: att.downloadUrl || att.url || (att.id ? `/api/v1/attachments/${encodeURIComponent(String(att.id))}/download` : undefined),
                })),
              }
            : {}),
        }
      : null
    const stored = normalizedMeta || b.messageKind !== 'TEXT'
      ? `__SWK_V1__:${JSON.stringify({ body: b.body, message_kind: b.messageKind, metadata: normalizedMeta })}`
      : b.body
    const id = q.insert(
      `INSERT INTO chat_messages (thread_id, user_id, body, created_at) VALUES (?,?,?,?)`,
      threadId,
      u.id,
      stored,
      now,
    )
    const senderName = u.name || u.email || 'SWK Team'
    const isDm = b.channel.startsWith('dm:')
    const thKind = q.val<string>(`SELECT kind FROM chat_threads WHERE id = ?`, threadId)
    const recipientIds = new Set<number>()
    if (isDm) {
      for (const part of b.channel.split(':').slice(1)) {
        const num = Number(part)
        if (Number.isInteger(num) && num > 0 && num !== u.id) recipientIds.add(num)
      }
    } else if (b.channel.trim().toLowerCase() === 'owners-private') {
      for (const row of q.all<{ id: number; email: string }>(`SELECT id, email FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL`)) {
        if (row.id !== u.id && isOwnerSwkUser({ email: row.email })) recipientIds.add(row.id)
      }
    } else if (thKind === 'group') {
      for (const row of q.all<{ user_id: number }>(`SELECT user_id FROM chat_members WHERE thread_id = ?`, threadId)) {
        if (row.user_id !== u.id) recipientIds.add(row.user_id)
      }
    } else {
      for (const row of q.all<{ id: number }>(`SELECT id FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL`)) {
        if (row.id !== u.id) recipientIds.add(row.id)
      }
    }
    const scope = liveScope()
    const previewBody = b.body.trim() || (normalizedMeta?.attachments?.length ? '📎 Attachment' : 'New message')
    for (const rid of recipientIds) {
      const rState = readJsonStore<Record<string, any>>(`mobile_chat_state_${rid}`, {})
      const muted = Boolean(rState[b.channel]?.muted)
      liveBus.emit(`chat:${scope}:${rid}`, {
        type: 'message',
        thread_id: threadId,
        thread_title: isDm ? senderName : b.channel,
        channel: b.channel,
        group: !isDm,
        muted,
        message: {
          id,
          user_id: u.id,
          name: senderName,
          kind: 'text',
          body: previewBody,
          created_at: now,
          edited: false,
          forwarded: false,
          file: null,
          reply: null,
          reactions: [],
          status: 'sent',
        },
      })
      if (!muted) {
        void dispatchPushToUser(rid, {
          title: isDm ? senderName : `#${b.channel}`,
          body: isDm ? previewBody.slice(0, 220) : `${senderName}: ${previewBody}`.slice(0, 220),
          url: `/thread/${encodeURIComponent(b.channel)}`,
          tag: `swk-v1-chat-${b.channel}`,
          channel: b.messageKind === 'ALERT' || b.messageKind === 'SOS' ? 'swk_calls_sos' : 'swk_messages',
          threadId,
          liveKey: `chat:${id}`,
          data: {
            type: 'chat',
            channel: b.channel,
            messageId: String(id),
            url: `/thread/${encodeURIComponent(b.channel)}`,
          },
        }).catch(() => {})
      }
    }
    return {
      ok: true,
      message: {
        id: String(id),
        channel: b.channel,
        sender_id: String(u.id),
        sender_name: senderName,
        sender_role: mapNativeRole(u),
        message_kind: b.messageKind,
        body: b.body,
        created_at: now,
        metadata: normalizedMeta,
      },
    }
  })

  app.patch('/api/v1/chat', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      messageId: z.union([z.string(), z.number()]),
      emoji: z.string().min(1).max(20),
    }).parse(req.body || {})
    const mid = Number(b.messageId)
    if (!Number.isFinite(mid)) throw bad('Invalid messageId')
    const reactions = toggleReactionOnMessage(mid, b.emoji, u)
    return { ok: true, reactions }
  })

  app.post('/api/v1/chat/state', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      channel: z.string().min(1).max(120),
      read: z.boolean().optional(),
      delivered: z.boolean().optional(),
      muted: z.boolean().optional(),
      typing: z.boolean().optional(),
    }).parse(req.body || {})
    if (!canAccessChannel(b.channel, u)) {
      throw new HttpError(403, 'Not a participant in this channel')
    }
    const key = `mobile_chat_state_${u.id}`
    const map = readJsonStore<Record<string, any>>(key, {})
    const cur = map[b.channel] || {}
    if (b.read) cur.readAt = nowIso()
    if (b.delivered) cur.deliveredAt = nowIso()
    if (typeof b.muted === 'boolean') cur.muted = b.muted
    map[b.channel] = cur
    writeJsonStore(key, map)
    return { ok: true }
  })

  /* ------------------------------------------------------------------ Calls (LiveKit SFU + Signaling & Push) */

  const CALL_RING_TTL_MS = 65_000
  const CALL_ACTIVE_TTL_MS = 6 * 3600_000
  const isTerminalStatus = (s: string) => s !== 'ringing' && s !== 'accepted'

  function collectCallUserIds(call: any): number[] {
    const ids = new Set<number>()
    const add = (raw: unknown) => {
      const n = Number(raw)
      if (Number.isInteger(n) && n > 0) ids.add(n)
    }
    add(call?.callerId)
    add(call?.calleeId)
    for (const inv of call?.group?.invitees || []) add(inv?.id)
    for (const j of call?.group?.joined || []) add(j)
    if (call?.threadId) {
      for (const m of q.all<{ user_id: number }>(`SELECT user_id FROM chat_members WHERE thread_id = ?`, Number(call.threadId))) {
        add(m.user_id)
      }
    }
    return [...ids]
  }

  function emitCallSignal(call: any, action?: string) {
    const scope = liveScope()
    const payload = {
      type: 'call',
      action: action || call.status,
      callId: call.id,
      status: call.status,
      call,
    }
    for (const uid of collectCallUserIds(call)) {
      liveBus.emit(`chat:${scope}:${uid}`, payload)
    }
    if (isTerminalStatus(String(call.status || ''))) {
      const s = String(call.status)
      stopNativeRing(call, s === 'missed' ? 'unanswered' : s === 'declined' ? 'declinedElsewhere' : 'remoteEnded')
    }
  }

  function notifyCallTargets(call: any, targetIds: number[]) {
    const isVideo = Boolean(call.video)
    const isGroup = Boolean(call.group)
    const title = isGroup ? `${call.group.title} · ${isVideo ? 'Video' : 'Voice'} call` : String(call.callerName || 'SWK Team')
    const body = isGroup
      ? `${call.callerName} started a ${isVideo ? 'video' : 'voice'} call`
      : `Incoming ${isVideo ? 'video' : 'voice'} call`
    for (const uid of targetIds) {
      if (String(uid) === String(call.callerId)) continue
      void dispatchPushToUser(uid, {
        title,
        body,
        url: call.threadId ? `/chat?t=${call.threadId}` : `/call/${encodeURIComponent(String(call.id))}`,
        tag: `swk-call-${call.id}`,
        channel: 'swk_calls_sos',
        threadId: call.threadId ? Number(call.threadId) : undefined,
        liveKey: `call:${call.id}`,
        data: {
          type: 'call',
          callId: String(call.id),
          video: isVideo ? '1' : '0',
          callerName: String(call.callerName || 'SWK Team'),
          url: `/call/${encodeURIComponent(String(call.id))}`,
        },
      }).catch(() => {})
    }
  }

  /**
   * Android phones with a registered call token ring through the phone's own call screen (full-screen, lock screen,
   * system ringtone) even when the app is closed. Needs FCM; without it the normal high-priority push still alerts.
   */
  function nativeRingTokenOf(uid: number): string | null {
    const rec = readJsonStore<{ token?: string; platform?: string; type?: string } | null>(`mobile_voip_token_${uid}`, null)
    const token = String(rec?.token || '').trim()
    if (!token) return null
    const kind = String(rec?.type || rec?.platform || '').toLowerCase()
    // APNs VoIP tokens (64 hex chars) belong to the retired iPhone build: never send those to FCM.
    if (kind.includes('apns') || kind === 'ios' || /^[0-9a-f]{64}$/i.test(token)) return null
    return token
  }

  function ringNativePhones(call: any, targetIds: number[]) {
    if (!fcmConfigured()) return
    for (const uid of targetIds) {
      if (String(uid) === String(call.callerId)) continue
      const token = nativeRingTokenOf(uid)
      if (!token) continue
      const event = {
        eventId: crypto.randomUUID(),
        serverCallId: String(call.id),
        hasVideo: Boolean(call.video),
        startedAt: call.createdAt || nowIso(),
        caller: { id: String(call.callerId), displayName: String(call.group?.title || call.callerName || 'SWK Team') },
        metadata: { ...(call.threadId ? { threadId: String(call.threadId) } : {}), group: call.group ? '1' : '0' },
      }
      void sendFcmData(token, { messageType: 'incomingCall', incomingCall: JSON.stringify(event) }, 60).catch(() => {})
    }
  }

  /** Stops the native ring on everyone else's phone once a call is over (or answered on another device). */
  function stopNativeRing(call: any, reason: 'remoteEnded' | 'unanswered' | 'answeredElsewhere' | 'declinedElsewhere') {
    if (!fcmConfigured()) return
    for (const uid of collectCallUserIds(call)) {
      if (String(uid) === String(call.callerId)) continue
      const token = nativeRingTokenOf(uid)
      if (!token) continue
      const ended = { eventId: crypto.randomUUID(), serverCallId: String(call.id), reason }
      void sendFcmData(token, { messageType: 'callEnded', callEnded: JSON.stringify(ended) }, 60).catch(() => {})
    }
  }

  function formatCallDuration(answeredAt?: string, endedAt?: string): string {
    if (!answeredAt) return ''
    const ms = Math.max(0, Date.parse(endedAt || nowIso()) - Date.parse(answeredAt))
    const totalSec = Math.round(ms / 1000)
    const mins = Math.floor(totalSec / 60)
    const secs = totalSec % 60
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`
  }

  function logCallToChatIfNeeded(call: any) {
    if (!call || call.logged || !isTerminalStatus(String(call.status || ''))) return
    call.logged = true
    const icon = call.video ? '🎥' : '📞'
    const kindWord = call.video ? 'video call' : 'voice call'
    let summary: string
    if (call.answeredAt) {
      const dur = formatCallDuration(call.answeredAt, call.endedAt)
      summary = `${icon} ${call.group ? 'Group ' : ''}${call.video ? 'Video' : 'Voice'} call${dur ? ` · ${dur}` : ''}`
    } else if (call.status === 'declined') {
      summary = `${icon} Declined ${kindWord}`
    } else if (call.status === 'cancelled') {
      summary = `${icon} Cancelled ${kindWord}`
    } else {
      summary = `${icon} Missed ${kindWord}`
    }

    const callerNum = Number(call.callerId)
    const ts = nowIso()

    // 1. Write system call log into Web Inside chat thread if this call belongs to a web thread
    if (call.threadId) {
      const tid = Number(call.threadId)
      const exists = q.val<number>(`SELECT 1 FROM chat_threads WHERE id = ?`, tid)
      if (exists && Number.isInteger(callerNum) && callerNum > 0) {
        q.run(
          `INSERT INTO chat_messages (thread_id, user_id, body, kind, created_at) VALUES (?,?,?,?,?)`,
          tid,
          callerNum,
          summary,
          'system',
          ts,
        )
        const scope = liveScope()
        for (const m of q.all<{ user_id: number }>(`SELECT user_id FROM chat_members WHERE thread_id = ?`, tid)) {
          liveBus.emit(`chat:${scope}:${m.user_id}`, { type: 'thread', thread_id: tid })
        }
      }
    }

    // 2. Write CALL entry into Mobile Inside channel thread if applicable (DM or desk channel)
    let mobileChannel = call.group?.channel ? String(call.group.channel) : ''
    if (!mobileChannel && call.callerId && call.calleeId) {
      const pair = [String(call.callerId), String(call.calleeId)].sort()
      mobileChannel = `dm:${pair[0]}:${pair[1]}`
    }
    if (mobileChannel && !mobileChannel.startsWith('thread:') && Number.isInteger(callerNum) && callerNum > 0) {
      const tid = ensureThreadForChannel(mobileChannel, callerNum)
      if (!call.threadId || tid !== Number(call.threadId)) {
        const stored = `__SWK_V1__:${JSON.stringify({ body: summary, message_kind: 'CALL', metadata: { callId: call.id, video: Boolean(call.video), status: call.status } })}`
        q.run(`INSERT INTO chat_messages (thread_id, user_id, body, kind, created_at) VALUES (?,?,?,?,?)`, tid, callerNum, stored, 'call', ts)
      }
    }
  }

  function loadFreshCalls(): any[] {
    const calls = readJsonStore<any[]>('mobile_calls_v1', [])
    const now = Date.now()
    let changed = false
    for (const c of calls) {
      if (c.status === 'ringing' && c.createdAt && now - Date.parse(c.createdAt) > CALL_RING_TTL_MS) {
        c.status = 'missed'
        c.endedAt = nowIso()
        logCallToChatIfNeeded(c)
        emitCallSignal(c, 'timeout')
        changed = true
      } else if (c.status === 'accepted') {
        const started = Date.parse(c.answeredAt || c.createdAt || '')
        if (Number.isFinite(started) && now - started > CALL_ACTIVE_TTL_MS) {
          c.status = 'ended'
          c.endedAt = nowIso()
          logCallToChatIfNeeded(c)
          emitCallSignal(c, 'end')
          changed = true
        }
      }
    }
    if (changed) writeJsonStore('mobile_calls_v1', calls.slice(-50))
    return calls
  }

  function isCallParticipant(call: any, u: any): boolean {
    if (!call) return false
    const uid = String(u.id)
    const ch = String(call.group?.channel || '').trim()
    if (ch.toLowerCase() === 'owners-private') {
      return Boolean(isOwnerSwkUser(u) || u?.is_owner)
    }
    if (call.callerId === uid || call.calleeId === uid) return true
    if (call.group?.invitees?.some((i: any) => String(i.id) === uid)) return true
    if (call.group?.joined?.includes(uid)) return true
    if (call.threadId) {
      const mem = q.val<number>(`SELECT 1 FROM chat_members WHERE thread_id = ? AND user_id = ?`, Number(call.threadId), u.id)
      if (mem) return true
    }
    if (ch && !ch.startsWith('dm:') && !ch.startsWith('thread:')) {
      return canAccessChannel(ch, u, call.threadId ? Number(call.threadId) : undefined)
    }
    return false
  }

  app.get('/api/v1/calls/status', async (req) => {
    ensureStaff(req)
    const cfg = getLiveKitConfig()
    return {
      configured: cfg !== null,
      url: cfg?.wsUrl ?? null,
      source: cfg?.source ?? null,
    }
  })

  app.get('/api/v1/calls', async (req) => {
    const u = ensureStaff(req)
    const id = (req.query as any)?.id as string | undefined
    const calls = loadFreshCalls()
    const configured = livekitConfigured()
    if (id) {
      const found = calls.find(c => c.id === id) || null
      if (found && !isCallParticipant(found, u)) {
        throw new HttpError(403, 'Not a participant in this call')
      }
      const livekit =
        found && !isTerminalStatus(String(found.status || ''))
          ? mintLiveKitJoin({
              room: String(found.roomId),
              identity: String(u.id),
              name: String(u.name || u.email || `Staff #${u.id}`),
            })
          : null
      return {
        call: found,
        livekit,
        livekitConfigured: configured,
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      }
    }
    const uid = String(u.id)
    const ringing =
      calls.find(c => {
        if (isTerminalStatus(String(c.status || ''))) return false
        if (c.callerId === uid) return false
        if (c.group) {
          const joined: string[] = Array.isArray(c.group.joined) ? c.group.joined.map(String) : []
          const declined: string[] = Array.isArray(c.group.declined) ? c.group.declined.map(String) : []
          if (joined.includes(uid) || declined.includes(uid)) return false
          return Boolean(c.group.invitees?.some((i: any) => String(i.id) === uid))
        }
        return c.status === 'ringing' && c.calleeId === uid
      }) || null
    return { call: ringing, livekitConfigured: configured }
  })

  app.post('/api/v1/calls', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      action: z.enum(['start', 'answer', 'accept', 'decline', 'end', 'cancel', 'timeout', 'invite']).default('start'),
      callId: z.string().max(80).optional(),
      calleeId: z.string().max(40).optional(),
      inviteeId: z.string().max(40).optional(),
      inviteeIds: z.array(z.string().max(40)).optional(),
      userIds: z.array(z.string().max(40)).optional(),
      channel: z.string().max(120).optional(),
      threadId: z.coerce.number().int().positive().optional(),
      title: z.string().max(120).optional(),
      video: z.boolean().optional().default(false),
    }).parse(req.body || {})

    const calls = loadFreshCalls().slice(-45)
    const uid = String(u.id)
    const displayName = String(u.name || u.email || `Staff #${u.id}`)

    if (b.action === 'start') {
      let calleeId = b.calleeId ? String(b.calleeId) : ''
      let calleeName = ''
      let channel = b.channel ? String(b.channel).trim() : ''
      let groupTitle = b.title ? String(b.title).trim() : ''
      let invitees: Array<{ id: string; name: string; invitedAt?: string }> = []
      const now = nowIso()

      // Resolve Web Inside chat threadId into either a 1:1 DM call or a group call
      if (b.threadId) {
        const mem = q.get<{ role: string }>(`SELECT role FROM chat_members WHERE thread_id = ? AND user_id = ?`, b.threadId, u.id)
        if (!mem) throw new HttpError(403, 'Not a member of this Inside conversation')
        const th = q.get<{ id: number; kind: string; title: string | null }>(`SELECT id, kind, title FROM chat_threads WHERE id = ?`, b.threadId)
        if (!th) throw notFound('Conversation not found')
        if (String(th.title || '').trim().toLowerCase() === 'owners-private' && !(isOwnerSwkUser(u) || u?.is_owner)) {
          throw new HttpError(403, 'Owners private channel is restricted to the Owner')
        }
        const others = q.all<{ user_id: number; name: string }>(
          `SELECT m.user_id, u.name FROM chat_members m JOIN users u ON u.id = m.user_id WHERE m.thread_id = ? AND m.user_id <> ? AND u.deleted_at IS NULL`,
          b.threadId,
          u.id,
        )
        if (th.kind === 'dm' && others.length === 1) {
          calleeId = String(others[0]!.user_id)
          calleeName = String(others[0]!.name || `Staff #${calleeId}`)
        } else {
          channel = channel || `thread:${th.id}`
          groupTitle = groupTitle || String(th.title || 'Group call')
          invitees = others.map(o => ({ id: String(o.user_id), name: String(o.name || `Staff #${o.user_id}`), invitedAt: now }))
        }
      }

      if (channel) {
        if (channel.startsWith('thread:')) {
          const parsedTid = Number(channel.slice('thread:'.length))
          if (!Number.isInteger(parsedTid) || parsedTid <= 0) {
            throw new HttpError(403, 'Not authorized to access this conversation')
          }
          const mem = q.val<number>(`SELECT 1 FROM chat_members WHERE thread_id = ? AND user_id = ?`, parsedTid, u.id)
          if (!mem) throw new HttpError(403, 'Not a member of this Inside conversation')
        } else if (!canAccessChannel(channel, u, b.threadId)) {
          throw new HttpError(403, 'Not authorized to access or call this channel')
        }
      }

      // Merge any explicitly requested invitees
      const isOwnersPrivateCall = channel.toLowerCase() === 'owners-private'
      const rawExplicit = [...(b.userIds ?? []), ...(b.inviteeIds ?? [])].map(String).filter(id => id && id !== uid)
      const seenInv = new Set(invitees.map(i => i.id))
      for (const invId of rawExplicit) {
        if (seenInv.has(invId)) continue
        const person = loadUser(Number(invId))
        if (isOwnersPrivateCall && !isOwnerSwkUser(person as any)) continue
        invitees.push({ id: invId, name: person?.name || `Staff #${invId}`, invitedAt: now })
        seenInv.add(invId)
      }

      const isGroupCall = Boolean(channel || invitees.length)

      // If a group call is already active on the same channel or thread, seamlessly join it instead of splitting rooms
      if (isGroupCall) {
        const existingIdx = calls.findIndex(
          c =>
            !isTerminalStatus(String(c.status || '')) &&
            c.group &&
            ((channel && c.group.channel === channel) || (b.threadId && Number(c.threadId) === b.threadId)),
        )
        if (existingIdx !== -1) {
          const existing = calls[existingIdx]
          if (!isCallParticipant(existing, u)) {
            throw new HttpError(403, 'Not a participant in this call')
          }
          const joined = Array.from(new Set([...(existing.group.joined || []).map(String), uid]))
          const declined = (existing.group.declined || []).map(String).filter((x: string) => x !== uid)
          calls[existingIdx] = {
            ...existing,
            status: 'accepted',
            answeredAt: existing.answeredAt || now,
            group: { ...existing.group, joined, declined },
          }
          writeJsonStore('mobile_calls_v1', calls)
          emitCallSignal(calls[existingIdx], 'accept')
          const livekit = mintLiveKitJoin({ room: String(calls[existingIdx].roomId), identity: uid, name: displayName })
          return { ok: true, call: calls[existingIdx], livekit, livekitConfigured: livekitConfigured(), joinedExisting: true }
        }
      }

      if (!calleeName && calleeId) {
        const callee = loadUser(Number(calleeId))
        calleeName = callee?.name || `Staff #${calleeId}`
      }

      const call = {
        id: `call_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        roomId: `swk-room-${crypto.randomBytes(6).toString('hex')}`,
        video: Boolean(b.video),
        callerId: uid,
        callerName: displayName,
        calleeId,
        calleeName:
          calleeName ||
          (groupTitle || (channel ? (channel.startsWith('#') ? channel : `#${channel}`) : invitees.length ? `Group (${invitees.length + 1})` : 'SWK Team')),
        status: 'ringing',
        createdAt: now,
        ...(b.threadId ? { threadId: b.threadId } : {}),
        ...(isGroupCall
          ? {
              group: {
                channel: channel || '',
                title: groupTitle || (channel ? `#${channel}` : invitees.length ? `Group (${invitees.length + 1})` : 'Group call'),
                invitees,
                joined: [uid],
                declined: [],
              },
            }
          : {}),
      }

      calls.push(call)
      writeJsonStore('mobile_calls_v1', calls)
      emitCallSignal(call, 'start')

      const pushTargets = isGroupCall
        ? invitees.map(i => Number(i.id)).filter(n => Number.isInteger(n) && n > 0)
        : calleeId && Number.isInteger(Number(calleeId))
          ? [Number(calleeId)]
          : []
      if (pushTargets.length) {
        notifyCallTargets(call, pushTargets)
        ringNativePhones(call, pushTargets)
      }

      const livekit = mintLiveKitJoin({ room: call.roomId, identity: uid, name: displayName })
      return { ok: true, call, livekit, livekitConfigured: livekitConfigured() }
    }

    const idx = calls.findIndex(c => c.id === b.callId)
    if (idx === -1) return { ok: true, call: null, livekit: null, livekitConfigured: livekitConfigured() }
    const target = calls[idx]
    if (!isCallParticipant(target, u)) {
      throw new HttpError(403, 'Not a participant in this call')
    }
    if (isTerminalStatus(String(target.status || ''))) {
      // Already over (missed, declined, cancelled or ended). A late tap on a stale notification or lock-screen button
      // must not bring the call back to life or change how it was logged.
      return { ok: true, call: target, livekit: null, livekitConfigured: livekitConfigured() }
    }

    if (b.action === 'invite') {
      const idsToAdd = [
        ...(b.inviteeId ? [b.inviteeId] : []),
        ...(b.calleeId ? [b.calleeId] : []),
        ...(b.inviteeIds || []),
        ...(b.userIds || []),
      ]
        .map(String)
        .filter(id => id && id !== uid)
      const now = nowIso()
      const baseJoined = target.group
        ? [...(target.group.joined || []).map(String)]
        : Array.from(new Set([String(target.callerId), ...(target.status === 'accepted' && target.calleeId ? [String(target.calleeId)] : [])]))
      const baseInvitees = target.group
        ? [...(target.group.invitees || [])]
        : target.calleeId
          ? [{ id: String(target.calleeId), name: String(target.calleeName || `Staff #${target.calleeId}`), invitedAt: target.createdAt }]
          : []
      const group = {
        channel: target.group?.channel || target.id,
        title: target.group?.title || target.calleeName || 'Group call',
        invitees: baseInvitees,
        joined: baseJoined,
        declined: [...(target.group?.declined || []).map(String)],
      }
      const isOwnersPrivateTarget = String(group.channel || '').trim().toLowerCase() === 'owners-private'
      const existingIds = new Set(group.invitees.map((i: any) => String(i.id)))
      const newlyInvited: number[] = []
      for (const rawInv of idsToAdd) {
        if (!rawInv || group.joined.includes(rawInv)) continue
        const invUser = loadUser(Number(rawInv))
        if (isOwnersPrivateTarget && !isOwnerSwkUser(invUser as any)) continue
        // Allow re-inviting someone who previously declined
        group.declined = group.declined.filter(d => d !== rawInv)
        if (!existingIds.has(rawInv)) {
          group.invitees.push({ id: rawInv, name: invUser?.name || `Staff #${rawInv}`, invitedAt: now })
          existingIds.add(rawInv)
        }
        const n = Number(rawInv)
        if (Number.isInteger(n) && n > 0) newlyInvited.push(n)
      }
      calls[idx] = { ...target, group }
      writeJsonStore('mobile_calls_v1', calls)
      emitCallSignal(calls[idx], 'invite')
      if (newlyInvited.length) {
        notifyCallTargets(calls[idx], newlyInvited)
        ringNativePhones(calls[idx], newlyInvited)
      }
      return { ok: true, call: calls[idx], livekitConfigured: livekitConfigured() }
    }

    const now = nowIso()

    if (b.action === 'answer' || b.action === 'accept') {
      const updatedGroup = target.group
        ? {
            ...target.group,
            joined: Array.from(new Set([...(target.group.joined || []).map(String), uid])),
            declined: (target.group.declined || []).map(String).filter((x: string) => x !== uid),
          }
        : undefined
      calls[idx] = {
        ...target,
        status: 'accepted',
        answeredAt: target.answeredAt || now,
        ...(updatedGroup ? { group: updatedGroup } : {}),
      }
      writeJsonStore('mobile_calls_v1', calls)
      emitCallSignal(calls[idx], 'accept')
      const livekit = mintLiveKitJoin({ room: String(calls[idx].roomId), identity: uid, name: displayName })
      return { ok: true, call: calls[idx], livekit, livekitConfigured: livekitConfigured() }
    }

    if (b.action === 'decline') {
      if (target.group) {
        const joined = (target.group.joined || []).map(String).filter((x: string) => x !== uid)
        const declined = Array.from(new Set([...(target.group.declined || []).map(String), uid]))
        calls[idx] = {
          ...target,
          group: { ...target.group, joined, declined },
        }
        writeJsonStore('mobile_calls_v1', calls)
        emitCallSignal(calls[idx], 'decline')
        return { ok: true, call: calls[idx], livekitConfigured: livekitConfigured() }
      }
      calls[idx] = { ...target, status: 'declined', endedAt: now }
      logCallToChatIfNeeded(calls[idx])
      writeJsonStore('mobile_calls_v1', calls)
      emitCallSignal(calls[idx], 'decline')
      void closeLiveKitRoom(String(target.roomId || '')).catch(() => {})
      return { ok: true, call: calls[idx], livekitConfigured: livekitConfigured() }
    }

    if (b.action === 'end') {
      if (target.group) {
        const remaining = (target.group.joined || []).map(String).filter((x: string) => x !== uid)
        const fullyEnded = remaining.length === 0
        calls[idx] = {
          ...target,
          status: fullyEnded ? 'ended' : target.status,
          ...(fullyEnded ? { endedAt: now } : {}),
          group: { ...target.group, joined: remaining },
        }
        if (fullyEnded) {
          logCallToChatIfNeeded(calls[idx])
          void closeLiveKitRoom(String(target.roomId || '')).catch(() => {})
        }
        writeJsonStore('mobile_calls_v1', calls)
        emitCallSignal(calls[idx], fullyEnded ? 'end' : 'leave')
        return { ok: true, call: calls[idx], livekitConfigured: livekitConfigured() }
      }
      const nextStatus = target.status === 'ringing' && target.callerId === uid ? 'cancelled' : 'ended'
      calls[idx] = { ...target, status: nextStatus, endedAt: now }
      logCallToChatIfNeeded(calls[idx])
      writeJsonStore('mobile_calls_v1', calls)
      emitCallSignal(calls[idx], nextStatus)
      void closeLiveKitRoom(String(target.roomId || '')).catch(() => {})
      return { ok: true, call: calls[idx], livekitConfigured: livekitConfigured() }
    }

    // cancel / timeout
    const terminalStatus = b.action === 'cancel' ? 'cancelled' : 'missed'
    calls[idx] = { ...target, status: terminalStatus, endedAt: now }
    logCallToChatIfNeeded(calls[idx])
    writeJsonStore('mobile_calls_v1', calls)
    emitCallSignal(calls[idx], b.action)
    void closeLiveKitRoom(String(target.roomId || '')).catch(() => {})
    return { ok: true, call: calls[idx], livekitConfigured: livekitConfigured() }
  })

  app.post('/api/v1/calls/voip-token', async (req) => {
    const u = ensureStaff(req)
    const b = z
      .object({ token: z.string().min(4).max(500), platform: z.string().max(40).optional(), type: z.string().max(20).optional() })
      .parse(req.body || {})
    writeJsonStore(`mobile_voip_token_${u.id}`, { token: b.token, platform: b.platform || 'unknown', type: b.type || '', updatedAt: nowIso() })
    // `ring` tells the app whether the server can actually wake this phone with a native ring. Without it the app keeps
    // showing its own in-app ringing screen, so a call is never silently lost.
    return { ok: true, ring: fcmConfigured() && nativeRingTokenOf(u.id) !== null }
  })

  app.delete('/api/v1/calls/voip-token', async (req) => {
    const u = ensureStaff(req)
    deleteJsonStore(`mobile_voip_token_${u.id}`)
    return { ok: true }
  })

  /* ------------------------------------------------------------------ LiveKit Settings (Owner, Admin, Manager & Office Admin — Betterway OS Parity) */

  const requireLiveKitAdmin = (req: any) => {
    const u = ensureStaff(req)
    if (!isFullAccessSwkUser(u) && !canPrintReceptionQr(u) && !isOfficeAdminUser(u)) {
      throw new HttpError(403, 'LiveKit calling configuration is restricted to Owners, Admin, Manager, and Office Admin.')
    }
    return u
  }

  app.get('/api/v1/settings/livekit', async (req) => {
    requireLiveKitAdmin(req)
    return {
      ...getLiveKitPublicStatus(),
      canEdit: !inDemo(),
    }
  })

  app.patch('/api/v1/settings/livekit', async (req) => {
    requireLiveKitAdmin(req)
    if (inDemo()) throw new HttpError(403, 'Demo sandbox cannot modify live LiveKit calling credentials.')
    const b = (req.body || {}) as { action?: string; url?: string; apiKey?: string; apiSecret?: string }
    if (b.action === 'clear') {
      return { ok: true, ...clearLiveKitConfig(), canEdit: true }
    }
    try {
      const status = saveLiveKitConfig({
        url: String(b.url ?? ''),
        apiKey: String(b.apiKey ?? ''),
        apiSecret: typeof b.apiSecret === 'string' ? b.apiSecret : undefined,
      })
      return { ok: true, ...status, canEdit: true }
    } catch (err: any) {
      throw bad(err?.message || 'Failed to save LiveKit credentials.')
    }
  })

  app.post('/api/v1/settings/livekit', async (req, reply) => {
    requireLiveKitAdmin(req)
    if (inDemo()) throw new HttpError(403, 'Demo sandbox cannot test external LiveKit servers.')
    const b = (req.body || {}) as { url?: string; apiKey?: string; apiSecret?: string }
    const result = await testLiveKitConnection({
      url: typeof b.url === 'string' ? b.url : undefined,
      apiKey: typeof b.apiKey === 'string' ? b.apiKey : undefined,
      apiSecret: typeof b.apiSecret === 'string' ? b.apiSecret : undefined,
    })
    return reply.status(result.ok ? 200 : 422).send(result)
  })

  /* ------------------------------------------------------------------ Biometric Approvals */

  function listUnifiedApprovals(u: any) {
    const full = isFullAccessSwkUser(u)
    const list: any[] = []
    const expenses = full
      ? scopedDb(u).all<any>(`SELECT * FROM expenses WHERE deleted_at IS NULL AND status IN ('Submitted', 'Pending', 'Approved', 'Rejected') ORDER BY created_at DESC LIMIT 60`)
      : q.all<any>(`SELECT * FROM expenses WHERE deleted_at IS NULL AND created_by = ? ORDER BY created_at DESC LIMIT 30`, u.id)
    for (const ex of expenses) {
      list.push({
        id: `exp:${ex.id}`,
        approval_kind: 'EXPENSE',
        approval_mode: '1_OF_2' as const,
        title: `Expense ${ex.expense_no || '#' + ex.id} · ${ex.category || 'Office'}`,
        summary: ex.description || ex.notes || 'Expense claim awaiting sign-off',
        amount_aed: fromCents(ex.amount || 0),
        requested_by: String(ex.created_by || ''),
        reference_table: 'expenses',
        status: ex.status === 'Approved' || ex.status === 'Paid' ? 'APPROVED' : ex.status === 'Rejected' ? 'REJECTED' : 'PENDING',
        approver_1_id: ex.approver_id ? String(ex.approver_id) : null,
        approver_1_note: null,
        rejection_note: null,
        created_at: String(ex.created_at || nowIso()),
        updated_at: String(ex.updated_at || nowIso()),
      })
    }
    const withdrawals = full
      ? q.all<any>(`SELECT * FROM deal_withdrawals WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 40`)
      : q.all<any>(`SELECT * FROM deal_withdrawals WHERE deleted_at IS NULL AND requested_by = ? ORDER BY created_at DESC LIMIT 20`, u.id)
    for (const w of withdrawals) {
      const rawStatus = String(w.status || '')
      const normStatus =
        rawStatus.startsWith('Approved by Owner') || rawStatus === 'Owner Approved' || rawStatus === 'Settled' || rawStatus.startsWith('Refund ')
          ? 'APPROVED'
          : rawStatus.startsWith('Rejected')
            ? 'REJECTED'
            : rawStatus === 'Manager Reviewed' || rawStatus.includes('Pending Owner')
              ? 'OWNER_1_APPROVED'
              : 'PENDING'
      list.push({
        id: `wd:${w.id}`,
        approval_kind: 'WITHDRAWAL',
        approval_mode: '2_OF_2' as const,
        title: `Withdrawal ${w.withdrawal_no || '#' + w.id} (${w.department_division || 'Deal'})`,
        summary: w.situation_and_reason || 'Deal withdrawal & refund review',
        amount_aed: fromCents(w.refundable_amount_to_client || w.amount_paid_by_client || 0),
        requested_by: String(w.requested_by || ''),
        reference_table: 'deal_withdrawals',
        status: normStatus,
        approver_1_id: w.manager_reviewed_by ? String(w.manager_reviewed_by) : null,
        approver_1_note: null,
        rejection_note: null,
        created_at: String(w.created_at || nowIso()),
        updated_at: String(w.updated_at || nowIso()),
      })
    }
    return list
  }

  app.get('/api/v1/approvals', async (req) => {
    const u = ensureStaff(req)
    return { approvals: listUnifiedApprovals(u) }
  })

  app.post('/api/v1/approvals/:id/decide', async (req) => {
    const u = ensureStaff(req)
    if (!isFullAccessSwkUser(u)) throw new HttpError(403, 'Owner or Manager approval required')
    const rawId = decodeURIComponent(String((req.params as any).id || ''))
    const b = z.object({
      decision: z.string().min(4).max(20),
      note: z.string().max(1000).optional().default(''),
    }).parse(req.body || {})
    const normDec = b.decision.trim().toUpperCase()
    if (!['APPROVE', 'APPROVED', 'REJECT', 'REJECTED'].includes(normDec)) {
      throw bad('decision must be APPROVE or REJECT')
    }
    const approve = normDec.startsWith('APPROV')
    const [kind, numStr] = rawId.split(':')
    const recId = Number(numStr)
    if (!Number.isInteger(recId) || recId <= 0) throw bad('Invalid approval ID')
    const now = nowIso()

    if (kind === 'exp') {
      const existing = q.get<any>(`SELECT id, status, created_by FROM expenses WHERE id = ? AND deleted_at IS NULL`, recId)
      if (!existing) throw notFound('Expense not found')
      if (['Approved', 'Paid', 'Rejected'].includes(String(existing.status || ''))) {
        throw bad(`Expense has already been finalized as "${existing.status}"`)
      }
      if (!isOwnerSwkUser(u) && Number(existing.created_by) === Number(u.id)) {
        throw new HttpError(403, 'You cannot approve your own expense claim')
      }
      if (existing.status !== 'Submitted') throw bad('Only submitted claims can be decided.')
      if (!scopedDb(u).get(`SELECT id FROM expenses WHERE id = ?`, recId)) throw notFound('Expense not found')
      if (b.note) q.run(`UPDATE expenses SET notes = COALESCE(notes, '') || ? WHERE id = ?`, `\n[${u.name}] ${b.note}`, recId)
      // The same step as on the website: it also writes the accounting entry. Who may decide was checked above.
      expenseAction(recId, approve ? 'approve' : 'reject', {}, { ...req.ctx, system: true })
    } else if (kind === 'wd') {
      const existing = q.get<any>(`SELECT id, status, requested_by FROM deal_withdrawals WHERE id = ? AND deleted_at IS NULL`, recId)
      if (!existing) throw notFound('Withdrawal not found')
      const curStatus = String(existing.status || '')
      if (curStatus.startsWith('Rejected') || curStatus.startsWith('Approved by Owner') || curStatus === 'Owner Approved' || curStatus === 'Settled' || curStatus.startsWith('Refund ')) {
        throw bad(`Withdrawal has already been finalized as "${curStatus}"`)
      }
      if (!isOwnerSwkUser(u) && curStatus !== 'Pending Manager Review') {
        throw bad(`Withdrawal is already "${curStatus}" and awaiting Owner decision`)
      }
      if (!isOwnerSwkUser(u) && Number(existing.requested_by) === Number(u.id)) {
        throw new HttpError(403, 'You cannot approve your own withdrawal request')
      }
      const nextStatus = approve
        ? (isOwnerSwkUser(u) ? 'Approved by Owner – Ready for Refund' : 'Pending Owner (Shabib Siraj) Approval')
        : 'Rejected'
      q.run(
        `UPDATE deal_withdrawals SET status = ?, ${isOwnerSwkUser(u) ? 'owner_approved_by = ?, owner_approved_at = ?' : 'manager_reviewed_by = ?, manager_reviewed_at = ?'}, updated_at = ? WHERE id = ?`,
        nextStatus,
        u.id,
        now,
        now,
        recId,
      )
    } else {
      throw new HttpError(404, 'Approval item not found')
    }
    return { ok: true }
  })

  /* ------------------------------------------------------------------ Attendance & Reception QR (Betterway OS Build 48 Parity) */

  function resolveMobileClientIp(req: any): string {
    const peer = String(req.raw?.socket?.remoteAddress || req.ip || '').replace(/^::ffff:/i, '').trim()
    const trustedProxy = config.trustProxy && (!peer || peer === '127.0.0.1' || peer === '::1' || isPrivateIp(peer))
    if (trustedProxy || !config.isProd) {
      const cf = req.headers?.['cf-connecting-ip']
      if (typeof cf === 'string' && cf.trim() && (!config.isProd || config.behindCloudflare) && net.isIP(cf.trim().replace(/^::ffff:/i, ''))) {
        return cf.trim().replace(/^::ffff:/i, '')
      }
      const xff = req.headers?.['x-forwarded-for']
      if (typeof xff === 'string' && xff.trim()) {
        const parts = xff.split(',').map((s: string) => s.trim().replace(/^::ffff:/i, '')).filter((s: string) => net.isIP(s) !== 0)
        for (let i = parts.length - 1; i >= 0; i--) {
          if (!isPrivateIp(parts[i]!)) return parts[i]!
        }
        if (parts[0]) return parts[0]!
      }
    }
    return peer || '127.0.0.1'
  }

  function ipMatchesRule(ip: string, rule: string): boolean {
    const cleanIp = ip.replace(/^::ffff:/i, '').trim()
    const cleanRule = rule.trim()
    if (!cleanIp || !cleanRule) return false
    if (cleanIp === cleanRule) return true
    if (cleanRule.includes('/') && net.isIPv4(cleanIp)) {
      const [baseIp, bitsRaw] = cleanRule.split('/')
      const bits = Number(bitsRaw)
      if (!baseIp || !net.isIPv4(baseIp) || !Number.isInteger(bits) || bits < 8 || bits > 32) return false
      const toNum = (a: string) => a.split('.').reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0)
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
      return (toNum(cleanIp) & mask) === (toNum(baseIp) & mask)
    }
    if (cleanIp.includes(':') || cleanRule.includes(':')) {
      return ipMatchesConfiguredRule(cleanIp, cleanRule)
    }
    return false
  }

  function officeNetworkStatus(req: any, localIp?: string) {
    const ssidRaw = String(getSetting('office_wifi_ssid') || 'XAVIER BUSINESS').trim()
    const ssid = ssidRaw.split(',').map(s => s.trim()).filter(Boolean)[0] || 'XAVIER BUSINESS'
    const publicIps = String(getSetting('office_wifi_public_ips') || '').split(',').map(s => s.trim()).filter(Boolean)
    const gatewayIp = String(getSetting('office_wifi_gateway_ip') || '192.168.0.1').trim()
    const lanCidr = net.isIPv4(gatewayIp) ? `${gatewayIp.split('.').slice(0, 3).join('.')}.0/24` : '192.168.0.0/24'
    const clientIp = resolveMobileClientIp(req)
    const isLocalDev = !config.isProd && (!clientIp || clientIp === '127.0.0.1' || clientIp === '::1' || isPrivateIp(clientIp))
    const publicIpLocked = publicIps.length > 0
    const publicIpMatches = isLocalDev || (publicIpLocked && publicIps.some(rule => ipMatchesRule(clientIp, rule)))
    const cleanLocal = String(localIp || '').replace(/^::ffff:/i, '').trim()
    const lanIpMatches = Boolean(cleanLocal && net.isIPv4(cleanLocal) && ipMatchesRule(cleanLocal, lanCidr))
    // When office public IP is locked, require server-verified public IP match (never let client-reported localIp bypass the lock).
    const onOfficeWifiIp = publicIpLocked ? publicIpMatches : (isLocalDev || lanIpMatches || Boolean(cleanLocal && isPrivateIp(cleanLocal)))
    return { ssid, lanCidr, clientIp, publicIpLocked, publicIpMatches, lanIpMatches, onOfficeWifiIp }
  }

  function officeBranch() {
    const b = q.get<any>(`SELECT * FROM branches WHERE deleted_at IS NULL AND active = 1 ORDER BY is_head_office DESC, id ASC LIMIT 1`)
    const ssidRaw = String(getSetting('office_wifi_ssid') || b?.wifi_ssid || 'XAVIER BUSINESS').trim()
    const wifiSsid = ssidRaw.split(',').map(s => s.trim()).filter(Boolean)[0] || 'XAVIER BUSINESS'
    const publicIpsLocked = Boolean(String(getSetting('office_wifi_public_ips') || '').trim())
    return {
      id: String(b?.id || 'swk-hq'),
      name: String(getSetting('office_gps_name') || b?.name || 'Al Saqr Business Tower, 25th Floor, SZR, Dubai'),
      latitude: Number(getSetting('office_gps_lat') || b?.gps_lat || 25.2131),
      longitude: Number(getSetting('office_gps_lng') || b?.gps_lng || 55.2768),
      geofence_radius_m: Number(getSetting('office_gps_radius_m') || b?.geofence_radius_m || 200),
      geofence_lock_enabled: Boolean(getSetting('office_gps_enforce') ?? false),
      wifi_ssid: wifiSsid,
      wifi_lock_enabled: publicIpsLocked,
    }
  }

  const SUBMITTED_DAILY_STATUSES = new Set(['Submitted (Frozen)', 'Approved by Manager', 'Exemption Logged'])

  function ensureEmployeeRecord(u: any): number {
    let empId = employeeIdForUser(u)
    if (!empId) {
      const now = nowIso()
      empId = q.insert(
        `INSERT INTO employees (emp_no, name, user_id, email, designation, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
        `SWK-${String(u.id).padStart(3, '0')}`,
        u.name || u.email,
        u.id,
        u.email || '',
        u.designation || 'Property Advisor',
        'Active',
        now,
        now,
      )
    }
    return empId
  }

  function parseSnapshotJson(raw: unknown): Record<string, any> {
    if (!raw) return {}
    if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, any>
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
      } catch {
        /* ignore malformed snapshot */
      }
    }
    return {}
  }

  function latestDailyReportForDay(empId: number | null, userId: number, day: string): any | null {
    if (empId) {
      return (
        q.get<any>(
          `SELECT * FROM daily_reports WHERE report_date = ? AND deleted_at IS NULL AND (employee_id = ? OR user_id = ?) ORDER BY id DESC LIMIT 1`,
          day,
          empId,
          userId,
        ) ?? null
      )
    }
    return (
      q.get<any>(
        `SELECT * FROM daily_reports WHERE report_date = ? AND deleted_at IS NULL AND user_id = ? ORDER BY id DESC LIMIT 1`,
        day,
        userId,
      ) ?? null
    )
  }

  function serializeDetailedDailyReport(row: any) {
    const snap = parseSnapshotJson(row.system_snapshot)
    const sr = (snap.staff_report && typeof snap.staff_report === 'object' ? snap.staff_report : {}) as Record<string, any>
    const submitted = SUBMITTED_DAILY_STATUSES.has(String(row.status || ''))
    const reportDate = String(row.report_date || '')
    const tomorrow = addDaysIso(reportDate || dubaiToday(), 1)
    const extractedNextPlan = extractNextDayPlan(row, tomorrow)
    return {
      id: Number(row.id),
      reportNo: String(row.report_no || `DAR-${row.id}`),
      reportDate,
      dayType: String(row.day_type || 'Assigned Workday'),
      workMode: String(sr.workMode || row.day_type || 'Office Workday'),
      status: String(row.status || 'Draft'),
      submitted,
      submittedAt: row.submitted_at ? String(row.submitted_at) : null,
      managerFeedback: String(row.manager_feedback || ''),
      metrics: normalizeDailyMetrics(sr.metrics),
      sectionNotes: normalizeSectionNotes(sr.sectionNotes),
      activities: normalizeDailyActivities(sr.activities),
      workSummary: String(sr.workSummary ?? row.outcomes_narrative ?? ''),
      leadsAndDealsUpdate: String(sr.leadsAndDealsUpdate ?? ''),
      fieldAndMeetingsNotes: String(sr.fieldAndMeetingsNotes ?? ''),
      pendingAndFollowUps: String(sr.pendingAndFollowUps ?? ''),
      blockersAndSupport: String(sr.blockersAndSupport ?? row.blockers_narrative ?? ''),
      evidenceReferences: String(sr.evidenceReferences ?? row.evidence_links ?? ''),
      planTomorrow: String(sr.planTomorrow ?? row.next_day_priorities ?? ''),
      nextDayPlan: extractedNextPlan || {
        targetDate: tomorrow,
        metrics: { ...EMPTY_DAILY_METRICS },
        sectionNotes: normalizeSectionNotes({}),
        summary: String(sr.planTomorrow ?? row.next_day_priorities ?? ''),
        plannedActivities: [],
      },
      confidentialEscalation: Boolean(row.confidential_escalation),
    }
  }

  /** Boss Audit: shows every operational staff member's Next-Day Plan vs Actual Execution and uncompleted items for any date. */
  app.get('/api/v1/daily-report/boss-audit', async (req) => {
    const u = ensureStaff(req)
    if (!isFullAccessSwkUser(u)) {
      throw new HttpError(403, 'Boss Plan vs Execution audit is available to Owner, Admin, and Operations Manager only.')
    }
    const query = req.query as Record<string, string | undefined>
    const today = dubaiToday()
    const targetDate = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : today
    const staff = buildTeamPlanAudit(targetDate)
    return {
      date: targetDate,
      todayDubai: today,
      sections: DAILY_WORK_SECTIONS,
      staff,
      summary: {
        totalStaff: staff.length,
        withPlanCount: staff.filter(s => s.hasPlan).length,
        withMissedItemsCount: staff.filter(s => s.missedItems.length > 0).length,
        avgCompletionPct: staff.filter(s => s.hasPlan).length
          ? Math.round(staff.filter(s => s.hasPlan).reduce((acc, s) => acc + s.completionPct, 0) / staff.filter(s => s.hasPlan).length)
          : 100,
      },
    }
  })

  /** Personal work sheet: every activity the staff member logged in daily reports, plus their leads, newest first. */
  app.get('/api/v1/daily-report/sheet', async (req) => {
    const u = ensureStaff(req)
    const days = Math.min(365, Math.max(7, Number((req.query as Record<string, string | undefined>).days) || 90))
    const since = addDaysIso(dubaiToday(), -days)
    const empId = employeeIdForUser(u)
    const reports = q.all<any>(
      `SELECT report_date, system_snapshot FROM daily_reports
        WHERE deleted_at IS NULL AND report_date >= ? AND (user_id = ? OR employee_id = ?)
        ORDER BY report_date DESC, id DESC`,
      since,
      u.id,
      empId ?? -1,
    )
    const seenDays = new Set<string>()
    const activities: Array<ReturnType<typeof normalizeDailyActivities>[number] & { date: string }> = []
    for (const r of reports) {
      const day = String(r.report_date || '')
      if (seenDays.has(day)) continue // latest report per day wins
      seenDays.add(day)
      for (const a of normalizeDailyActivities(parseSnapshotJson(r.system_snapshot).staff_report?.activities)) activities.push({ date: day, ...a })
    }
    const restricted = isRestrictedStaffUser(u)
    // Follow-up 1-2-3 per lead (as in the SWK Followups sheet): logged activities matched on the phone's last 9 digits, oldest first.
    const tail9 = (p: unknown) => String(p ?? '').replace(/\D/g, '').slice(-9)
    const touches = new Map<string, string[]>()
    for (const a of [...activities].reverse()) {
      const k = tail9(a.phone)
      if (k.length < 9) continue
      const list = touches.get(k) ?? []
      list.push([a.date, a.category, a.outcome].filter(Boolean).join(' · '))
      touches.set(k, list)
    }
    const leads = q.all<any>(
      `SELECT id, lead_no, contact_name, company, phone, email, department_division, status, source, destination,
              next_follow_up, non_conversion_reason, notes, created_at
         FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?)
        ORDER BY created_at DESC LIMIT 500`,
      u.id,
      u.id,
    ).map(l => ({
      id: String(l.id),
      ref: String(l.lead_no || `SWK-${l.id}`),
      name: String(l.contact_name || l.company || 'Client'),
      phone: restricted ? maskPhone(l.phone) : String(l.phone || ''),
      email: restricted ? '' : String(l.email || ''),
      segment: /Segment: (Leasing|Off-Plan|Secondary|Commercial)/.exec(String(l.notes || ''))?.[1]
        ?? ({ Leasing: 'Leasing', 'Sales of Off-Plan Projects': 'Off-Plan', 'Secondary Projects': 'Secondary' } as Record<string, string>)[String(l.department_division || '')]
        ?? '',
      status: String(l.status || 'New'),
      source: String(l.source || ''),
      area: String(l.destination || ''),
      nextFollowUp: String(l.next_follow_up || ''),
      lostReason: String(l.non_conversion_reason || ''),
      createdAt: String(l.created_at || '').slice(0, 10),
      requirement: [...String(l.notes || '').matchAll(/^Requirement — (.+)$/gm)].map(m => m[1]).join(' · ').slice(0, 400),
      followUps: (touches.get(tail9(l.phone)) ?? []).slice(0, 3),
    }))
    const count = (pred: (a: (typeof activities)[number]) => boolean) => activities.filter(pred).length
    return {
      since,
      activities,
      leads,
      summary: {
        activities: activities.length,
        calls: count(a => a.category === 'Call'),
        meetings: count(a => a.category === 'Meeting'),
        viewings: count(a => a.category === 'Viewing'),
        followUps: count(a => a.category === 'Follow-up'),
        leads: leads.length,
        converted: leads.filter(l => l.status === 'Converted').length,
        lost: leads.filter(l => l.status === 'Lost' || l.status === 'Unqualified').length,
      },
    }
  })

  app.get('/api/v1/daily-report', async (req) => {
    const u = ensureStaff(req)
    const query = req.query as Record<string, string | undefined>
    const today = dubaiToday()
    const targetDate = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : today
    const empId = employeeIdForUser(u)
    const attRow = empId
      ? q.get<any>(`SELECT * FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL LIMIT 1`, empId, targetDate)
      : null
    const reportRow = latestDailyReportForDay(empId, u.id, targetDate)
    const snap = empId
      ? computeActivitySnapshot(empId, u.id, targetDate)
      : { sys_calls_count: 0, sys_tasks_completed: 0, sys_leads_contacted: 0, sys_viewings_completed: 0, sys_offers_logged: 0 }
    const reportSubmitted = Boolean(
      (reportRow && SUBMITTED_DAILY_STATUSES.has(String(reportRow.status || ''))) ||
      Number(attRow?.daily_report_verified) === 1,
    )
    const checkedInToday = Boolean(attRow?.check_in)
    const checkedOutToday = Boolean(attRow?.check_out)
    const recentRows = empId
      ? q.all<any>(
          `SELECT id, report_no, report_date, status, submitted_at, outcomes_narrative, manager_feedback FROM daily_reports WHERE deleted_at IS NULL AND (employee_id = ? OR user_id = ?) ORDER BY report_date DESC, id DESC LIMIT 7`,
          empId,
          u.id,
        )
      : q.all<any>(
          `SELECT id, report_no, report_date, status, submitted_at, outcomes_narrative, manager_feedback FROM daily_reports WHERE deleted_at IS NULL AND user_id = ? ORDER BY report_date DESC, id DESC LIMIT 7`,
          u.id,
        )
    const planVsActual = computePlanVsActual(empId, u.id, targetDate)
    return {
      todayDubai: today,
      date: targetDate,
      tomorrowDate: addDaysIso(targetDate, 1),
      checkedInToday,
      checkedOutToday,
      checkInTime: attRow?.check_in ? attendanceClock(String(attRow.check_in)) : null,
      checkOutTime: attRow?.check_out ? attendanceClock(String(attRow.check_out)) : null,
      reportSubmitted,
      canCheckout: targetDate === today && checkedInToday && !checkedOutToday && reportSubmitted,
      sections: DAILY_WORK_SECTIONS,
      planVsActual,
      systemMetrics: {
        callsCount: snap.sys_calls_count,
        tasksCompleted: snap.sys_tasks_completed,
        leadsContacted: snap.sys_leads_contacted,
        viewingsCompleted: snap.sys_viewings_completed,
        offersLogged: snap.sys_offers_logged,
      },
      report: reportRow ? serializeDetailedDailyReport(reportRow) : null,
      recentReports: recentRows.map(r => ({
        id: Number(r.id),
        reportNo: String(r.report_no || `DAR-${r.id}`),
        reportDate: String(r.report_date || ''),
        status: String(r.status || 'Draft'),
        submittedAt: r.submitted_at ? String(r.submitted_at) : null,
        summary: String(r.outcomes_narrative || '').replace(/\s+/g, ' ').trim().slice(0, 180),
        managerFeedback: String(r.manager_feedback || ''),
      })),
    }
  })

  const metricsZod = z.object({
    callsMade: z.coerce.number().int().min(0).max(9999).default(0),
    whatsappChats: z.coerce.number().int().min(0).max(9999).default(0),
    newLeadsLogged: z.coerce.number().int().min(0).max(9999).default(0),
    followUpsDone: z.coerce.number().int().min(0).max(9999).default(0),
    viewingsConducted: z.coerce.number().int().min(0).max(9999).default(0),
    clientMeetings: z.coerce.number().int().min(0).max(9999).default(0),
    listingsAdded: z.coerce.number().int().min(0).max(9999).default(0),
    offersSubmitted: z.coerce.number().int().min(0).max(9999).default(0),
    dealsProgressed: z.coerce.number().int().min(0).max(9999).default(0),
    tasksCompleted: z.coerce.number().int().min(0).max(9999).default(0),
  })

  const sectionNotesZod = z.object({
    calls: z.string().trim().max(1500).optional().default(''),
    leads: z.string().trim().max(1500).optional().default(''),
    visits: z.string().trim().max(1500).optional().default(''),
    inventory: z.string().trim().max(1500).optional().default(''),
    deals: z.string().trim().max(1500).optional().default(''),
  })

  const activityZod = z.object({
    id: z.string().max(60).optional(),
    time: z.string().trim().max(30).optional().default(''),
    category: z.string().trim().min(1).max(60),
    clientOrProject: z.string().trim().max(160).optional().default(''),
    phone: z.string().trim().max(40).optional().default(''),
    email: z.string().trim().max(160).optional().default(''),
    segment: z.string().trim().max(30).optional().default(''),
    requirement: z.string().trim().max(600).optional().default(''),
    area: z.string().trim().max(160).optional().default(''),
    stage: z.string().trim().max(80).optional().default(''),
    details: z.string().trim().max(1000).optional().default(''),
    outcome: z.string().trim().max(80).optional().default('Completed'),
    nextFollowUp: z.string().trim().max(10).optional().default(''),
    nextAction: z.string().trim().max(300).optional().default(''),
    source: z.string().trim().max(40).optional().default(''),
    interest: z.string().trim().max(30).optional().default(''),
    qty: z.coerce.number().int().min(1).max(999).optional(),
  }).refine(a => a.clientOrProject || a.details || a.area, { message: 'Each activity needs a client, area or detail.' })

  app.post('/api/v1/daily-report', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      saveAsDraft: z.boolean().optional().default(false),
      workMode: z.string().trim().max(80).optional().default('Office Workday'),
      metrics: metricsZod.optional().default({ ...EMPTY_DAILY_METRICS }),
      sectionNotes: sectionNotesZod.optional().default({ calls: '', leads: '', visits: '', inventory: '', deals: '' }),
      nextDayPlan: z.object({
        targetDate: z.string().trim().max(20).optional(),
        metrics: metricsZod.optional().default({ ...EMPTY_DAILY_METRICS }),
        sectionNotes: sectionNotesZod.optional().default({ calls: '', leads: '', visits: '', inventory: '', deals: '' }),
        summary: z.string().trim().max(4000).optional().default(''),
        plannedActivities: z.array(activityZod).max(100).optional().default([]),
      }).optional(),
      activities: z.array(activityZod).max(100).optional().default([]),
      workSummary: z.string().trim().max(5000).optional().default(''),
      leadsAndDealsUpdate: z.string().trim().max(4000).optional().default(''),
      fieldAndMeetingsNotes: z.string().trim().max(4000).optional().default(''),
      pendingAndFollowUps: z.string().trim().max(4000).optional().default(''),
      blockersAndSupport: z.string().trim().max(4000).optional().default(''),
      evidenceReferences: z.string().trim().max(2000).optional().default(''),
      planTomorrow: z.string().trim().max(4000).optional().default(''),
      confidentialEscalation: z.boolean().optional().default(false),
    }).parse(req.body || {})

    const today = dubaiToday()
    const tomorrow = addDaysIso(today, 1)
    const nextPlanMetrics = normalizeDailyMetrics(b.nextDayPlan?.metrics)
    const nextPlanHasMetrics = Object.values(nextPlanMetrics).some(v => v > 0)
    const todayHasMetrics = Object.values(b.metrics).some(v => v > 0) || b.activities.length > 0
    const activities = normalizeDailyActivities(b.activities)
    const plannedActivities = normalizeDailyActivities(b.nextDayPlan?.plannedActivities)
    const nextPlanScoreLine = DAILY_WORK_SECTIONS
      .filter(s => nextPlanMetrics[s.key] > 0)
      .map(s => `${s.label}: ${nextPlanMetrics[s.key]}`)
      .join(' · ')
    const resolvedPlanText = (b.nextDayPlan?.summary || b.planTomorrow || nextPlanScoreLine).trim()

    const scorecardLine = [
      `Calls: ${b.metrics.callsMade}`,
      `WhatsApp/Chats: ${b.metrics.whatsappChats}`,
      `New Leads: ${b.metrics.newLeadsLogged}`,
      `Follow-Ups: ${b.metrics.followUpsDone}`,
      `Viewings: ${b.metrics.viewingsConducted}`,
      `Meetings: ${b.metrics.clientMeetings}`,
      `Listings: ${b.metrics.listingsAdded}`,
      `Offers: ${b.metrics.offersSubmitted}`,
      `Deals Moved: ${b.metrics.dealsProgressed}`,
      `Tasks Done: ${b.metrics.tasksCompleted}`,
    ].join(' · ')

    const resolvedWorkSummary = b.workSummary.trim() || (todayHasMetrics ? `Daily Work Logged (${b.workMode}): ${scorecardLine}` : '')

    if (!b.saveAsDraft) {
      if (resolvedWorkSummary.length < 10 && !todayHasMetrics) {
        throw new HttpError(400, 'Please log today’s work counts or enter a brief summary of what was accomplished today.')
      }
      if (resolvedPlanText.length < 5 && !nextPlanHasMetrics && !plannedActivities.length) {
        throw new HttpError(400, 'Please enter your Next-Day Plan targets (same sections as Daily Work) so tomorrow can be tracked.')
      }
    }

    const now = nowIso()
    const empId = ensureEmployeeRecord(u)
    const prior = latestDailyReportForDay(empId, u.id, today)
    if (prior && SUBMITTED_DAILY_STATUSES.has(String(prior.status || '')) && !b.saveAsDraft) {
      throw new HttpError(400, 'Today’s Detailed Daily Report is already submitted and frozen.')
    }

    const dayType = /field/i.test(b.workMode) ? 'Field Duty Day' : 'Assigned Workday'
    const activityLine = (a: (typeof activities)[number], idx: number) => {
      const prefix = [a.time, a.category, a.segment, a.clientOrProject, a.phone, a.area].filter(Boolean).join(' · ')
      const tail = [a.source && `Source: ${a.source}`, a.interest && `Wants: ${a.interest}`, a.requirement && `Req: ${a.requirement}`, a.stage && `Stage: ${a.stage}`, a.outcome, a.nextFollowUp && `Next: ${a.nextFollowUp}${a.nextAction ? ` ${a.nextAction}` : ''}`]
        .filter(Boolean)
        .join(' — ')
      return `${idx + 1}. ${prefix ? `[${prefix}] ` : ''}${a.qty > 1 ? `${a.qty} × ` : ''}${a.details}${tail ? ` — ${tail}` : ''}`
    }
    const activityLines = activities.map(activityLine)
    const plannedLines = plannedActivities.map(activityLine)

    const secLines = [
      b.sectionNotes.calls ? `Calls & Comms: ${b.sectionNotes.calls}` : '',
      b.sectionNotes.leads ? `Leads & Follow-Ups: ${b.sectionNotes.leads}` : '',
      b.sectionNotes.visits ? `Visits & Viewings: ${b.sectionNotes.visits}` : '',
      b.sectionNotes.inventory ? `Inventory & Listings: ${b.sectionNotes.inventory}` : '',
      b.sectionNotes.deals ? `Deals & Offers: ${b.sectionNotes.deals}` : '',
    ].filter(Boolean)

    const narrativeSections = [
      `Work Mode: ${b.workMode}`,
      `Daily Scorecard: ${scorecardLine}`,
      resolvedWorkSummary ? `Key Accomplishments:\n${resolvedWorkSummary}` : '',
      secLines.length ? `Work by Section:\n${secLines.join('\n')}` : '',
      b.leadsAndDealsUpdate ? `Leads, Clients & Deals Update:\n${b.leadsAndDealsUpdate}` : '',
      b.fieldAndMeetingsNotes ? `Field Visits & Meetings:\n${b.fieldAndMeetingsNotes}` : '',
      activityLines.length ? `Detailed Activity Log (${activityLines.length}):\n${activityLines.join('\n')}` : '',
      b.pendingAndFollowUps ? `Pending Items & Follow-Ups:\n${b.pendingAndFollowUps}` : '',
      nextPlanScoreLine ? `Next-Day Plan (${b.nextDayPlan?.targetDate || tomorrow}): ${nextPlanScoreLine}` : '',
      plannedLines.length ? `Planned for Tomorrow (${plannedLines.length}):\n${plannedLines.join('\n')}` : '',
    ].filter(Boolean)

    const outcomesNarrative = narrativeSections.join('\n\n')
    const snap = computeActivitySnapshot(empId, u.id, today)
    const structuredNextPlan = {
      targetDate: (b.nextDayPlan?.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(b.nextDayPlan.targetDate) ? b.nextDayPlan.targetDate : tomorrow),
      metrics: nextPlanMetrics,
      sectionNotes: normalizeSectionNotes(b.nextDayPlan?.sectionNotes),
      summary: resolvedPlanText,
      plannedActivities,
    }

    const staffReportPayload = {
      workMode: b.workMode,
      metrics: b.metrics,
      sectionNotes: normalizeSectionNotes(b.sectionNotes),
      nextDayPlan: structuredNextPlan,
      activities,
      workSummary: resolvedWorkSummary,
      leadsAndDealsUpdate: b.leadsAndDealsUpdate,
      fieldAndMeetingsNotes: b.fieldAndMeetingsNotes,
      pendingAndFollowUps: b.pendingAndFollowUps,
      blockersAndSupport: b.blockersAndSupport,
      evidenceReferences: b.evidenceReferences,
      planTomorrow: resolvedPlanText,
      savedAt: now,
    }

    const baseFields: Record<string, any> = {
      employee_id: empId,
      user_id: u.id,
      report_date: today,
      day_type: dayType,
      outcomes_narrative: outcomesNarrative,
      blockers_narrative: b.blockersAndSupport,
      evidence_links: b.evidenceReferences,
      next_day_priorities: resolvedPlanText,
      confidential_escalation: b.confidentialEscalation ? 1 : 0,
    }

    const sysCtx = { ...req.ctx, user: u, system: true }
    const def = getDef('daily_reports')
    const savedBase = prior
      ? patchRecord(def, prior.id, baseFields, sysCtx)
      : createRecord(def, baseFields, sysCtx)

    const rev = prior?.status === 'Returned for Clarification' ? Number(prior.revision_no || 1) + 1 : Number(savedBase.revision_no || 1)
    const finalStatus = b.saveAsDraft ? (prior && SUBMITTED_DAILY_STATUSES.has(String(prior.status || '')) ? prior.status : 'Draft') : 'Submitted (Frozen)'
    const mergedSnapshot = {
      ...snap.system_snapshot,
      staff_report: staffReportPayload,
    }

    q.run(
      `UPDATE daily_reports
          SET status = ?,
              system_snapshot = ?,
              sys_calls_count = ?,
              sys_tasks_completed = ?,
              sys_leads_contacted = ?,
              sys_viewings_completed = ?,
              sys_offers_logged = ?,
              submitted_at = ?,
              frozen_at = ?,
              revision_no = ?,
              updated_at = ?
        WHERE id = ?`,
      finalStatus,
      JSON.stringify(mergedSnapshot),
      snap.sys_calls_count,
      snap.sys_tasks_completed,
      snap.sys_leads_contacted,
      snap.sys_viewings_completed,
      snap.sys_offers_logged,
      b.saveAsDraft ? savedBase.submitted_at ?? null : now,
      b.saveAsDraft ? savedBase.frozen_at ?? null : now,
      rev,
      now,
      savedBase.id,
    )

    const updatedRow = q.get<any>(`SELECT * FROM daily_reports WHERE id = ?`, savedBase.id)
    emitLive('daily_reports', 'hr', Number(updatedRow.id), 'update', u.id)

    if (!b.saveAsDraft) {
      if (b.confidentialEscalation) {
        try {
          createRecord(
            getDef('compliance_cases'),
            {
              title: `Confidential staff escalation from Daily Report ${updatedRow.report_no || updatedRow.id}`,
              case_category: 'Client Complaint (4.09)',
              source_type: 'Confidential Whistleblowing',
              severity: 'High',
              subject_user_id: u.id,
              linked_entity: 'daily_reports',
              linked_record_id: updatedRow.id,
              evidence_summary: `Confidential channel invoked on ${today} by employee #${empId}. Routed separately from line management.`,
            },
            sysCtx,
          )
        } catch {
          /* never fail submission on compliance case side-effect */
        }
      }
      try {
        alertReportSubmitted(updatedRow)
      } catch {
        /* alerting must never block submission */
      }

      const attRow = q.get<any>(
        `SELECT * FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL LIMIT 1`,
        empId,
        today,
      )
      if (attRow) {
        const compactEod = `${updatedRow.report_no || `DAR-${updatedRow.id}`} · ${scorecardLine} | ${resolvedWorkSummary.slice(0, 220)}`
        q.run(
          `UPDATE attendance SET note = COALESCE(note, '') || ?, daily_report_verified = 1, updated_at = ? WHERE id = ?`,
          `\nEOD: ${compactEod}`,
          now,
          attRow.id,
        )
      }
    }

    const attNow = q.get<any>(
      `SELECT check_in, check_out, daily_report_verified FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL LIMIT 1`,
      empId,
      today,
    )
    const reportSubmitted = !b.saveAsDraft || Number(attNow?.daily_report_verified) === 1
    const planVsActual = computePlanVsActual(empId, u.id, today)
    return {
      ok: true,
      savedAsDraft: b.saveAsDraft,
      reportSubmitted,
      canCheckout: Boolean(attNow?.check_in) && !attNow?.check_out && reportSubmitted,
      planVsActual,
      report: serializeDetailedDailyReport(updatedRow),
    }
  })

  // ── Daily work (Betterway Day log): one entry at a time, stored in the day's daily-report draft ──
  // Each entry also moves its section counter, the same rule as the app's applyActivity (lib/segments.ts),
  // so the Daily report form, plan-vs-actual and the boss audit all see it.
  const WORK_METRIC_FOR: Partial<Record<string, keyof typeof EMPTY_DAILY_METRICS>> = {
    Call: 'callsMade',
    WhatsApp: 'whatsappChats',
    Email: 'whatsappChats',
    Meeting: 'clientMeetings',
    'Agent meeting': 'clientMeetings',
    'Developer visit': 'clientMeetings',
    'Other meeting': 'clientMeetings',
    Viewing: 'viewingsConducted',
    'Area visit': 'clientMeetings',
    'Follow-up': 'followUpsDone',
    Listing: 'listingsAdded',
    Offer: 'offersSubmitted',
    Deal: 'dealsProgressed',
  }
  /** "Ahmed 050 123 4567 interested, 2BR in JVC" → client, phone, result and note. */
  function parseQuickLine(line: string, category: string) {
    const phone = /\+?\d[\d\s-]{6,16}\d/.exec(line)?.[0].trim() ?? ''
    const outcome = [/not interested/i, /no answer/i, /call ?back/i, /viewing booked/i, /options sent/i, /interested/i].map(r => r.exec(line)?.[0]).find(Boolean) ?? ''
    const [before, after] = phone ? [line.slice(0, line.indexOf(phone)), line.slice(line.indexOf(phone) + phone.length)] : [line.split(/[,;:–-]/)[0]!, line.split(/[,;:–-]/).slice(1).join(',')]
    const clean = (v: string) => v.replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
    return { category, phone, clientOrProject: clean(before), details: clean(after), outcome: outcome && outcome[0]!.toUpperCase() + outcome.slice(1).toLowerCase() }
  }
  const isWorkSupervisor = seesTeam
  /** Managers can open a staff member's work or plan (read-only); everyone else sees their own. */
  function viewedUser(me: any, userId: string | undefined): any {
    if (!userId || Number(userId) === Number(me.id)) return me
    const u = q.get<any>(`SELECT id, name, email FROM users WHERE id = ? AND deleted_at IS NULL`, Number(userId))
    if (!u) throw new HttpError(404, 'Staff member not found.')
    // Managers their departments, team leaders everyone below them, HR all staff (src/server/domain/team.ts).
    if (!activityPeople(me).some(p => p.id === Number(u.id))) throw new HttpError(isWorkSupervisor(me) ? 404 : 403, isWorkSupervisor(me) ? 'Staff member not found.' : 'Only managers can open another person’s work or plan.')
    return u
  }
  /** HR opens everybody's day without whose client it is. */
  const hideClients = <T extends object>(me: any, userId: number, items: T[]): T[] =>
    seesClientsOf(me, userId) ? items : items.map(i => ({ ...i, clientOrProject: '', details: '', area: '', requirement: '', phone: '', email: '' }))
  /** A started day's planned items (from the report that planned it), each done / due / missed, with any reason given. */
  function startedDayPlan(empId: number | null, userId: number, day: string) {
    const pva = computePlanVsActual(empId, userId, day)
    const src = pva.plannedFromDate ? latestDailyReportForDay(empId, userId, pva.plannedFromDate) : null
    const reasons = (parseSnapshotJson(src?.system_snapshot).plan_reasons || {}) as Record<string, { reason?: string }>
    const dayRow = latestDailyReportForDay(empId, userId, day)
    const entries = dayRow ? normalizeDailyActivities(parseSnapshotJson(dayRow.system_snapshot).staff_report?.activities) : []
    return pva.plannedActivities.map(i => {
      const done = planItemDone(i, entries)
      return { ...i, status: done ? ('done' as const) : day === dubaiToday() ? ('due' as const) : ('missed' as const), reason: String(reasons[i.id]?.reason || '') }
    })
  }

  app.get('/api/v1/daily-work', async (req) => {
    const me = ensureStaff(req)
    const u = viewedUser(me, (req.query as Record<string, string | undefined>).userId)
    const own = Number(u.id) === Number(me.id)
    const today = dubaiToday()
    const qd = (req.query as Record<string, string | undefined>).date
    const date = qd && /^\d{4}-\d{2}-\d{2}$/.test(qd) && qd <= today ? qd : today
    const empId = employeeIdForUser(u)
    const row = latestDailyReportForDay(empId, u.id, date)
    const entries = row ? normalizeDailyActivities(parseSnapshotJson(row.system_snapshot).staff_report?.activities) : []
    const pva = computePlanVsActual(empId, u.id, date)
    const plan = pva.plannedActivities.map(p => ({ ...p, done: planItemDone(p, entries) }))
    const counts: Record<string, number> = {}
    for (const e of entries) counts[e.category] = (counts[e.category] || 0) + e.qty
    const snap = empId
      ? computeActivitySnapshot(empId, u.id, date)
      : { sys_calls_count: 0, sys_tasks_completed: 0, sys_leads_contacted: 0, sys_viewings_completed: 0, sys_offers_logged: 0 }
    const submitted = Boolean(row && SUBMITTED_DAILY_STATUSES.has(String(row.status || '')))
    return {
      date,
      today,
      canEdit: own && date === today && !submitted,
      submitted,
      own,
      name: String(u.name || u.email),
      entries: hideClients(me, Number(u.id), entries),
      counts,
      plan: hideClients(me, Number(u.id), plan),
      planDone: plan.filter(p => p.done).length,
      system: {
        calls: snap.sys_calls_count,
        leadsContacted: snap.sys_leads_contacted,
        tasksCompleted: snap.sys_tasks_completed,
        viewings: snap.sys_viewings_completed,
      },
    }
  })

  type WorkList = ReturnType<typeof normalizeDailyActivities>
  /**
   * Loads (or starts) today's draft report and rewrites one list with its counters: `work` = today's entries
   * (staff_report.activities + metrics), `plan` = tomorrow's planned items (staff_report.nextDayPlan). Submitted reports are frozen.
   */
  function editTodayDraft(req: any, u: any, which: 'work' | 'plan', edit: (list: WorkList) => WorkList) {
    const today = dubaiToday()
    const empId = ensureEmployeeRecord(u)
    let row = latestDailyReportForDay(empId, u.id, today)
    if (row && SUBMITTED_DAILY_STATUSES.has(String(row.status || ''))) {
      throw new HttpError(400, which === 'work' ? 'Today’s daily report is already submitted, so its work log is fixed.' : 'Today’s daily report is submitted, so tomorrow’s plan is fixed.')
    }
    if (!row) {
      const created = createRecord(
        getDef('daily_reports'),
        { employee_id: empId, user_id: u.id, report_date: today, day_type: 'Assigned Workday', outcomes_narrative: '' },
        { ...req.ctx, user: u, system: true },
      )
      row = q.get<any>(`SELECT * FROM daily_reports WHERE id = ?`, created.id)
    }
    const snap = parseSnapshotJson(row.system_snapshot)
    const sr = (snap.staff_report && typeof snap.staff_report === 'object' ? snap.staff_report : {}) as Record<string, any>
    const plan = (sr.nextDayPlan && typeof sr.nextDayPlan === 'object' ? sr.nextDayPlan : {}) as Record<string, any>
    const before = normalizeDailyActivities(which === 'work' ? sr.activities : plan.plannedActivities)
    const after = edit(before)
    const metrics = normalizeDailyMetrics(which === 'work' ? sr.metrics : plan.metrics)
    const move = (list: WorkList, dir: 1 | -1) => {
      for (const a of list) {
        const k = WORK_METRIC_FOR[a.category]
        if (k) metrics[k] = Math.max(0, metrics[k] + dir * a.qty)
        if (a.stage === 'New enquiry') metrics.newLeadsLogged = Math.max(0, metrics.newLeadsLogged + dir)
      }
    }
    move(before.filter(a => !after.some(b => b.id === a.id && b.qty === a.qty)), -1)
    move(after.filter(a => !before.some(b => b.id === a.id && b.qty === a.qty)), 1)
    const now = nowIso()
    const nextSr =
      which === 'work'
        ? { ...sr, metrics, activities: after, savedAt: now }
        : {
            ...sr,
            nextDayPlan: {
              targetDate: addDaysIso(today, 1),
              sectionNotes: normalizeSectionNotes(plan.sectionNotes),
              summary: String(plan.summary || ''),
              metrics,
              plannedActivities: after,
            },
            savedAt: now,
          }
    q.run(
      `UPDATE daily_reports SET status = COALESCE(NULLIF(status, ''), 'Draft'), system_snapshot = ?, updated_at = ? WHERE id = ?`,
      JSON.stringify({ ...snap, staff_report: nextSr }),
      now,
      row.id,
    )
    emitLive('daily_reports', 'hr', Number(row.id), 'update', u.id)
    return after
  }

  app.post('/api/v1/daily-work', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      category: z.string().trim().min(1).max(60),
      phone: z.string().trim().max(40).optional().default(''),
      clientOrProject: z.string().trim().max(160).optional().default(''),
      outcome: z.string().trim().max(80).optional().default(''),
      details: z.string().trim().max(1000).optional().default(''),
      planItemId: z.string().trim().max(56).optional(),
    }).parse(req.body || {})
    if (!b.clientOrProject && !b.details && !b.phone) throw new HttpError(400, 'Add a client, phone or what happened.')
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit' }).format(new Date())
    const entry = normalizeDailyActivity(
      {
        id: b.planItemId ? `p-${b.planItemId}` : `w-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        time,
        category: b.category,
        phone: b.phone,
        clientOrProject: b.clientOrProject,
        outcome: b.outcome || 'Completed',
        details: b.details,
      },
      0,
    )
    const entries = editTodayDraft(req, u, 'work', list => [entry, ...list.filter(a => a.id !== entry.id)])
    const pva = computePlanVsActual(employeeIdForUser(u), u.id, dubaiToday())
    const matched = pva.plannedActivities.find(p => planItemDone(p, [entry]))
    return { entry, total: entries.length, matchedPlan: matched ? matched.clientOrProject || matched.details || matched.category : null }
  })

  // ── Quick entry: counts by tap, many clients in one paste, tomorrow filled from follow-ups and unfinished work ──
  const clockNow = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit' }).format(new Date())
  const target = z.enum(['work', 'plan'])

  /** One tap: 5 more calls today, or 20 calls planned for tomorrow. Kept as one "count" entry per type. */
  app.post('/api/v1/daily-work/quick', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({ target, category: z.string().trim().min(1).max(60), delta: z.number().int().min(-500).max(500) }).parse(req.body || {})
    if (!WORK_METRIC_FOR[b.category]) throw new HttpError(400, 'This type cannot be counted. Add it as an entry.')
    const id = `q-${b.category}`
    const list = editTodayDraft(req, u, b.target, list => {
      const qty = Math.min(999, (list.find(a => a.id === id)?.qty ?? 0) + b.delta)
      const others = list.filter(a => a.id !== id)
      return qty > 0 ? [normalizeDailyActivity({ id, time: b.target === 'work' ? clockNow() : '', category: b.category, details: 'Quick count', qty }, 0), ...others] : others
    })
    return { qty: list.find(a => a.id === id)?.qty ?? 0 }
  })

  /** Many entries in one go, one client per line: "Ahmed 050 123 4567 interested, 2BR in JVC". */
  app.post('/api/v1/daily-work/lines', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({ target, category: z.string().trim().min(1).max(60), text: z.string().trim().min(2).max(12_000) }).parse(req.body || {})
    const stamp = Date.now().toString(36)
    const added = b.text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
      .map((line, i) => normalizeDailyActivity({ ...parseQuickLine(line, b.category), id: `l-${stamp}-${i}`, time: b.target === 'work' ? clockNow() : '' }, i))
    editTodayDraft(req, u, b.target, list => {
      if (list.length + added.length > 100) throw new HttpError(400, `A day holds 100 entries. ${Math.max(0, 100 - list.length)} more fit; use the counters for the rest.`)
      return [...added, ...list]
    })
    return { added: added.length }
  })

  /** Tomorrow in one tap: follow-ups due by then and today's planned items that are not done yet. */
  app.post('/api/v1/day-plan/fill', async (req) => {
    const u = ensureStaff(req)
    const today = dubaiToday()
    const due = q.all<any>(
      `SELECT id, contact_name, phone, next_follow_up FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR (owner_id IS NULL AND created_by = ?))
          AND next_follow_up IS NOT NULL AND next_follow_up <> '' AND next_follow_up <= ? AND status NOT IN ('Converted', 'Lost', 'Unqualified', 'Cancelled')
        ORDER BY next_follow_up LIMIT 60`,
      u.id, u.id, addDaysIso(today, 1),
    ).map((l, i) => normalizeDailyActivity({ id: `f-${l.id}`, category: 'Follow-up', clientOrProject: l.contact_name, phone: l.phone, details: `Follow-up due ${l.next_follow_up}` }, i))
    const open = startedDayPlan(employeeIdForUser(u), u.id, today).filter(i => i.status !== 'done').map((i, n) => normalizeDailyActivity(i, n))
    let added = 0
    editTodayDraft(req, u, 'plan', list => {
      const next = [...list]
      for (const item of [...open, ...due]) {
        if (next.length >= 100 || next.some(a => a.id === item.id || (last9(item.phone).length === 9 && last9(a.phone) === last9(item.phone)))) continue
        next.push(item)
        added++
      }
      return next
    })
    return { added }
  })

  app.delete('/api/v1/daily-work/:id', async (req) => {
    const u = ensureStaff(req)
    const id = String((req.params as { id: string }).id)
    const row = latestDailyReportForDay(employeeIdForUser(u), u.id, dubaiToday())
    const exists = row && normalizeDailyActivities(parseSnapshotJson(row.system_snapshot).staff_report?.activities).some(a => a.id === id)
    if (!exists) throw new HttpError(404, 'Entry not found in today’s work.')
    editTodayDraft(req, u, 'work', list => list.filter(a => a.id !== id))
    return { ok: true }
  })

  // ── Next-day plan (Betterway Day plan): tomorrow's items live in today's report draft; past plans are fixed ──
  const workItemZod = z.object({
    category: z.string().trim().min(1).max(60),
    phone: z.string().trim().max(40).optional().default(''),
    clientOrProject: z.string().trim().max(160).optional().default(''),
    details: z.string().trim().max(1000).optional().default(''),
  })

  app.get('/api/v1/day-plan', async (req) => {
    const me = ensureStaff(req)
    const query = req.query as Record<string, string | undefined>
    const today = dubaiToday()
    const tomorrow = addDaysIso(today, 1)
    const u = viewedUser(me, query.userId)
    const own = Number(u.id) === Number(me.id)
    const date = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) && query.date <= tomorrow ? query.date : tomorrow
    const empId = employeeIdForUser(u)

    /** One day's plan: tomorrow's comes from today's draft; a started day's from the report that planned it. */
    const planFor = (day: string) => {
      if (day === tomorrow) {
        const row = latestDailyReportForDay(empId, u.id, today)
        const p = row ? extractNextDayPlan(row, tomorrow) : null
        const items = p && p.targetDate === tomorrow ? p.plannedActivities : []
        const submitted = Boolean(row && SUBMITTED_DAILY_STATUSES.has(String(row.status || '')))
        return { items: items.map(i => ({ ...i, status: 'planned' as const, reason: '' })), canEdit: own && !submitted, submitted }
      }
      const items = startedDayPlan(empId, u.id, day)
      return { items, canEdit: false, submitted: false }
    }

    const view = planFor(date)
    const yesterday = addDaysIso(today, -1)
    const missed = planFor(yesterday).items.filter(i => i.status === 'missed')
    return {
      date,
      today,
      tomorrow,
      userId: String(u.id),
      name: String(u.name || u.email),
      own,
      canEdit: view.canEdit,
      submitted: view.submitted,
      items: hideClients(me, Number(u.id), view.items as (typeof view.items)[number][]),
      missed: { date: yesterday, items: hideClients(me, Number(u.id), missed) },
    }
  })

  /** One staff member's day: attendance, work logged, daily close and plan items still open (with reasons). */
  function staffDay(userId: number, date: string) {
    const empId = employeeIdForUser({ id: userId, email: q.val<string>(`SELECT email FROM users WHERE id = ?`, userId) })
    const att = empId ? q.get<any>(`SELECT * FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL LIMIT 1`, empId, date) : null
    const off = !!att && /leave|holiday|off/i.test(String(att.status || ''))
    const lateMinutes = Number(att?.late_minutes) || 0
    const report = latestDailyReportForDay(empId, userId, date)
    const entries = report ? normalizeDailyActivities(parseSnapshotJson(report.system_snapshot).staff_report?.activities) : []
    const plan = startedDayPlan(empId, userId, date)
    const planOpen = plan.filter(i => i.status !== 'done')
    const checkedIn = Boolean(att?.check_in)
    return {
      userId: String(userId),
      checkedIn,
      off,
      late: checkedIn && (String(att?.status || '') === 'Late' || lateMinutes > 0),
      lateMinutes,
      checkIn: att?.check_in ? attendanceClock(String(att.check_in)) : null,
      checkOut: att?.check_out ? attendanceClock(String(att.check_out)) : null,
      dayClosed: Boolean(report && SUBMITTED_DAILY_STATUSES.has(String(report.status || ''))),
      entries: entries.length,
      entryList: entries,
      plan: { total: plan.length, done: plan.length - planOpen.length, open: planOpen },
      gap: (!checkedIn && !off) || (!off && entries.length === 0) || planOpen.length > 0,
    }
  }
  const teamSummary = (rows: ReturnType<typeof staffDay>[]) => {
    const working = rows.filter(r => !r.off)
    return {
      staff: rows.length,
      checkedIn: rows.filter(r => r.checkedIn).length,
      late: rows.filter(r => r.late).length,
      off: rows.length - working.length,
      workLogged: working.filter(r => r.entries > 0).length,
      planDone: rows.filter(r => r.plan.total > 0 && r.plan.open.length === 0).length,
      planOpen: rows.filter(r => r.plan.open.length > 0).length,
    }
  }
  /** My team = me + the people who report to me (I lead), else my line manager + everyone reporting to them. */
  function myTeam(u: any) {
    const empId = employeeIdForUser(u)
    if (!empId) return null
    const userOfEmp = (id: number) => q.val<number>(`SELECT user_id FROM employees WHERE id = ? AND deleted_at IS NULL`, id)
    const reportsOf = (mgrEmpId: number) =>
      q.all<any>(`SELECT user_id FROM employees WHERE manager_id = ? AND deleted_at IS NULL AND user_id IS NOT NULL`, mgrEmpId).map(r => Number(r.user_id))
    const mine = reportsOf(empId)
    if (mine.length) return { leaderUserId: Number(u.id), memberIds: mine }
    const mgrEmpId = q.val<number>(`SELECT manager_id FROM employees WHERE id = ?`, empId)
    const leader = mgrEmpId ? userOfEmp(Number(mgrEmpId)) : null
    if (!mgrEmpId || !leader) return null
    return { leaderUserId: Number(leader), memberIds: reportsOf(Number(mgrEmpId)) }
  }

  /** Team day (Betterway): each staff member's attendance, logged work and plan against work done, for managers. */
  app.get('/api/v1/team-day', async (req) => {
    const me = ensureStaff(req)
    if (!isWorkSupervisor(me)) throw new HttpError(403, 'Team day is for managers.')
    const today = dubaiToday()
    const qd = (req.query as Record<string, string | undefined>).date
    const date = qd && /^\d{4}-\d{2}-\d{2}$/.test(qd) && qd <= today ? qd : today
    // buildTeamPlanAudit already lists active operational staff (owner / exempt profiles left out).
    const rows = buildTeamPlanAudit(date).map(s => ({ name: s.name, designation: s.designation, ...staffDay(Number(s.userId), date) }))
    return {
      date,
      today,
      summary: teamSummary(rows),
      rows: rows.map(({ entryList: _e, ...r }) => r).sort((a, b) => Number(b.gap) - Number(a.gap) || a.name.localeCompare(b.name)),
    }
  })

  /** My team (Betterway): my team's day — leader and members, the same day tiles, and the team's logged work as updates. */
  app.get('/api/v1/my-team', async (req) => {
    const me = ensureStaff(req)
    const today = dubaiToday()
    const qd = (req.query as Record<string, string | undefined>).date
    const date = qd && /^\d{4}-\d{2}-\d{2}$/.test(qd) && qd <= today ? qd : today
    const team = myTeam(me)
    if (!team) return { date, today, team: null, summary: null, members: [], updates: [] }
    const ids = [team.leaderUserId, ...team.memberIds.filter(id => id !== team.leaderUserId)]
    const users = new Map(q.all<any>(`SELECT id, name, email, designation FROM users WHERE deleted_at IS NULL AND active = 1`).map(x => [Number(x.id), x]))
    const youLead = team.leaderUserId === Number(me.id)
    const canOpen = youLead || isWorkSupervisor(me)
    const members = ids
      .filter(id => users.has(id))
      .map(id => {
        const x = users.get(id)
        const day = staffDay(id, date)
        const open = canOpen || id === Number(me.id)
        // Teammates see how much is open, never whose client it is.
        if (!open) day.plan.open = day.plan.open.map(i => ({ ...i, clientOrProject: '', details: '', area: '', requirement: '', phone: '', email: '' }))
        return { name: String(x.name || x.email), designation: String(x.designation || ''), isLeader: id === team.leaderUserId, isYou: id === Number(me.id), canOpen: open, ...day }
      })
    const updates = members
      .filter(m => m.canOpen) // staff see their own entries; only leaders see other people's clients
      .flatMap(m => m.entryList.map(e => ({ userId: m.userId, name: m.name, time: e.time, category: e.category, client: e.clientOrProject, outcome: e.outcome, details: e.details })))
      .sort((a, b) => b.time.localeCompare(a.time))
      .slice(0, 50)
    const leader = users.get(team.leaderUserId)
    return {
      date,
      today,
      team: { leaderUserId: String(team.leaderUserId), leaderName: String(leader?.name || leader?.email || ''), youLead, size: members.length },
      summary: teamSummary(members),
      members: members.map(({ entryList: _e, ...m }) => m),
      updates,
    }
  })

  app.post('/api/v1/day-plan', async (req) => {
    const u = ensureStaff(req)
    const b = workItemZod.parse(req.body || {})
    if (!b.clientOrProject && !b.details && !b.phone) throw new HttpError(400, 'Add a client, phone or what you will do.')
    const item = normalizeDailyActivity({ ...b, id: `pl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, outcome: 'Planned' }, 0)
    const items = editTodayDraft(req, u, 'plan', list => [...list, item])
    return { item, total: items.length, targetDate: addDaysIso(dubaiToday(), 1) }
  })

  app.delete('/api/v1/day-plan/:id', async (req) => {
    const u = ensureStaff(req)
    const id = String((req.params as { id: string }).id)
    const row = latestDailyReportForDay(employeeIdForUser(u), u.id, dubaiToday())
    const exists = row && extractNextDayPlan(row)?.plannedActivities.some(a => a.id === id)
    if (!exists) throw new HttpError(404, 'Item not found in tomorrow’s plan.')
    editTodayDraft(req, u, 'plan', list => list.filter(a => a.id !== id))
    return { ok: true }
  })

  /** Why a planned item was not done: saved beside the plan (on the report that made it), for the manager. */
  app.post('/api/v1/day-plan/:id/reason', async (req) => {
    const u = ensureStaff(req)
    const id = String((req.params as { id: string }).id)
    const b = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(3).max(500) }).parse(req.body || {})
    if (b.date >= dubaiToday()) throw new HttpError(400, 'Reasons are for days that have ended.')
    const empId = employeeIdForUser(u)
    const pva = computePlanVsActual(empId, u.id, b.date)
    const src = pva.plannedFromDate ? latestDailyReportForDay(empId, u.id, pva.plannedFromDate) : null
    if (!src || !pva.plannedActivities.some(a => a.id === id)) throw new HttpError(404, 'That item is not in the plan for this day.')
    const snap = parseSnapshotJson(src.system_snapshot)
    const now = nowIso()
    q.run(
      `UPDATE daily_reports SET system_snapshot = ?, updated_at = ? WHERE id = ?`,
      JSON.stringify({ ...snap, plan_reasons: { ...(snap.plan_reasons || {}), [id]: { reason: b.reason, date: b.date, at: now } } }),
      now,
      src.id,
    )
    emitLive('daily_reports', 'hr', Number(src.id), 'update', u.id)
    return { ok: true }
  })

  app.get('/api/v1/attendance/checkin', async (req) => {
    const u = ensureStaff(req)
    const today = dubaiToday()
    const empId = employeeIdForUser(u)
    const row = empId ? q.get<any>(`SELECT * FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL LIMIT 1`, empId, today) : null
    const todayReport = latestDailyReportForDay(empId, u.id, today)
    const dailyReportSubmitted = Boolean(
      (todayReport && SUBMITTED_DAILY_STATUSES.has(String(todayReport.status || ''))) ||
      Number(row?.daily_report_verified) === 1,
    )
    const events: any[] = []
    if (row?.check_in) events.push({ event_kind: 'CHECK_IN', dubai_time_str: attendanceClock(String(row.check_in)), created_at: row.created_at || nowIso() })
    if (row?.check_out) events.push({ event_kind: 'CHECK_OUT', dubai_time_str: attendanceClock(String(row.check_out)), created_at: row.updated_at || nowIso() })
    const branch = officeBranch()
    const netInfo = officeNetworkStatus(req)
    return {
      todayDubai: today,
      branch,
      onOfficeWifiIp: netInfo.onOfficeWifiIp,
      officeLanCidr: netInfo.lanCidr,
      officeWifiSsid: branch.wifi_ssid,
      dailyReportSubmitted,
      dailyReportNo: todayReport?.report_no ? String(todayReport.report_no) : null,
      events,
    }
  })

  app.post('/api/v1/attendance/checkin', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      eventKind: z.enum(['CHECK_IN', 'CHECK_OUT']).optional(),
      action: z.enum(['wifi_checkin', 'checkin', 'checkout', 'daily_close', 'kiosk_badge_scan']).optional(),
      qrToken: z.string().max(400).optional(),
      badgeToken: z.string().max(400).optional(),
      wifiSsid: z.string().max(120).optional(),
      localIp: z.string().max(64).optional(),
      latitude: z.coerce.number().optional(),
      longitude: z.coerce.number().optional(),
      dailyReport: z.string().max(4000).optional(),
      summaryToday: z.string().max(2000).optional(),
      planTomorrow: z.string().max(2000).optional(),
      callsMade: z.coerce.number().int().min(0).optional(),
      enquiriesLogged: z.coerce.number().int().min(0).optional(),
      casesProgressed: z.coerce.number().int().min(0).optional(),
      note: z.string().max(1000).optional(),
    }).parse(req.body || {})
    // "Submit only" sends daily_close and must NOT check the person out; only an explicit check-out does.
    const isCheckout = b.eventKind === 'CHECK_OUT' || b.action === 'checkout'
    const isDailyClose = b.action === 'daily_close' && !isCheckout
    const eodParts = [
      b.dailyReport,
      b.callsMade !== undefined || b.enquiriesLogged !== undefined || b.casesProgressed !== undefined
        ? `Calls: ${b.callsMade ?? 0} · Leads: ${b.enquiriesLogged ?? 0} · Deals: ${b.casesProgressed ?? 0}`
        : '',
      b.summaryToday ? `Today: ${b.summaryToday}` : '',
      b.planTomorrow ? `Tomorrow: ${b.planTomorrow}` : '',
    ].filter(Boolean)
    const compiledEod = eodParts.join(' | ')
    const today = dubaiToday()
    const time24 = dubaiTimeStr()
    const clockPretty = attendanceClock(time24)
    const now = nowIso()
    const nowWall = nowLocal()
    const netInfo = officeNetworkStatus(req, b.localIp)

    if (!isCheckout && !isDailyClose) {
      if (b.qrToken !== undefined && String(b.qrToken).trim() !== '') {
        const extracted = qrCodeFrom(b.qrToken)
        if (!extracted) {
          throw new HttpError(400, 'Invalid reception QR code. Scan the current SWK Reception QR code.')
        }
        const check = inspectQrToken(extracted)
        if (!check.valid) {
          throw new HttpError(400, check.reason || 'Scan the current SWK Reception QR code.')
        }
      }
      if (netInfo.publicIpLocked && !netInfo.onOfficeWifiIp) {
        throw new HttpError(
          403,
          b.qrToken
            ? `Connect to Office Wi-Fi (${netInfo.ssid}) before scanning the reception QR.`
            : `Connect to Office Wi-Fi (${netInfo.ssid}) to check in. Mobile data and external Wi-Fi are not accepted.`,
        )
      }
      // Until the office network is locked, the phone's own word about its network proves nothing: the reception code does.
      if (!netInfo.publicIpMatches && !String(b.qrToken ?? '').trim()) throw new HttpError(403, 'Scan the reception QR code to check in.')
    }

    const empId = ensureEmployeeRecord(u)
    // Same rule as the reception QR / web check-in: late after 10:05 (minutes counted from the 10:00 start), never on Sunday.
    const lateMinutes = computeDubaiShiftInfo(new Date()).lateMinutes
    const existing = q.get<any>(`SELECT * FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL LIMIT 1`, empId, today)
    if (isDailyClose) {
      if (!existing) throw new HttpError(400, 'Check in first, then submit your daily close.')
      const summaryText = String(b.summaryToday || b.dailyReport || '').trim()
      if (!summaryText) throw new HttpError(400, 'Enter your daily activity summary before submitting.')
      q.run(`UPDATE attendance SET note = COALESCE(note, '') || ?, daily_report_verified = 1, updated_at = ? WHERE id = ?`, compiledEod ? `\nEOD: ${compiledEod}` : '', now, existing.id)
      // Keep daily_reports synchronized if this client called the legacy daily_close action directly.
      const priorReport = latestDailyReportForDay(empId, u.id, today)
      if (!priorReport || !SUBMITTED_DAILY_STATUSES.has(String(priorReport.status || ''))) {
        try {
          const sysCtx = { ...req.ctx, user: u, system: true }
          const def = getDef('daily_reports')
          const fields = {
            employee_id: empId,
            user_id: u.id,
            report_date: today,
            day_type: 'Assigned Workday',
            outcomes_narrative: compiledEod || summaryText,
            next_day_priorities: String(b.planTomorrow || '').trim() || 'Follow up active clients and tasks.',
          }
          const rec = priorReport ? patchRecord(def, priorReport.id, fields, sysCtx) : createRecord(def, fields, sysCtx)
          q.run(`UPDATE daily_reports SET status = 'Submitted (Frozen)', submitted_at = ?, frozen_at = ?, updated_at = ? WHERE id = ?`, now, now, now, rec.id)
        } catch {
          /* legacy daily_close stays resilient */
        }
      }
    } else if (isCheckout) {
      const todayReport = latestDailyReportForDay(empId, u.id, today)
      const hasSubmittedReport = Boolean(
        (todayReport && SUBMITTED_DAILY_STATUSES.has(String(todayReport.status || ''))) ||
        Number(existing?.daily_report_verified) === 1,
      )
      if (!hasSubmittedReport) {
        throw new HttpError(400, 'Detailed Daily Report required before check-out. Complete and submit your daily activity report first.')
      }
      if (existing) {
        q.run(`UPDATE attendance SET check_out = ?, note = COALESCE(note, '') || ?, daily_report_verified = 1, updated_at = ? WHERE id = ?`, nowWall, compiledEod ? `\nEOD: ${compiledEod}` : '', now, existing.id)
      } else {
        q.insert(`INSERT INTO attendance (employee_id, att_date, check_in, check_out, status, checkin_mode, note, daily_report_verified, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`, empId, today, nowWall, nowWall, lateMinutes > 0 ? 'Late' : 'Present', 'Office Wi-Fi', compiledEod || '', 1, now, now)
      }
    } else if (existing?.check_out) {
      // Back in the office after checking out ("Log office re-entry"): the day is open again.
      q.run(`UPDATE attendance SET check_out = NULL, note = COALESCE(note, '') || ?, updated_at = ? WHERE id = ?`, `\nRe-entry ${clockPretty}`, now, existing.id)
    } else if (!existing) {
      const modeLabel = b.action === 'wifi_checkin' ? 'Office Wi-Fi' : b.qrToken ? 'Office QR Scan' : 'Mobile App'
      const noteText = b.note || `Verified on ${netInfo.ssid}${b.localIp ? ` · LAN ${b.localIp}` : ` · IP ${netInfo.clientIp}`}`
      q.insert(
        `INSERT INTO attendance (employee_id, att_date, check_in, status, checkin_mode, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
        empId,
        today,
        nowWall,
        lateMinutes > 0 ? 'Late' : 'Present',
        modeLabel,
        noteText,
        now,
        now,
      )
      // Auto-post live check-in card into the SWK Properties Team Inside group (matching Betterway OS)
      try {
        ensureTeamGroup()
        const teamTid = q.val<number>(`SELECT id FROM chat_threads WHERE system_key = 'team' LIMIT 1`)
        if (teamTid) {
          const statusLabel = lateMinutes > 0 ? `Late (${lateMinutes}m)` : 'On Duty'
          const msg = `✅ *Office Check-In* · *${u.name || u.email}* checked in at *${clockPretty} GST* (${statusLabel} · Al Saqr Building SZR · ${netInfo.ssid})`
          postAutomationMessage(teamTid, u.id, msg)
        }
      } catch {
        /* never fail check-in if chat post fails */
      }
    }
    return {
      ok: true,
      mode: b.action || (b.qrToken ? 'qr_checkin' : 'checkin'),
      dubaiTimeStr: clockPretty,
      lateMinutes,
      wifiSsid: netInfo.ssid,
      verificationMethod: netInfo.lanIpMatches ? 'office_wifi_lan' : 'office_public_ip',
    }
  })

  app.get('/api/v1/attendance/qr-terminal', async (req) => {
    const u = ensureStaff(req)
    const payload = JSON.stringify({ company: 'SWK', userId: u.id, email: u.email, date: dubaiToday() })
    const staffBadgeQrDataUrl = await QRCode.toDataURL(payload, { width: 280, margin: 1, color: { dark: '#061428', light: '#FFFFFF' } })
    return { staffBadgeQrDataUrl, branch: officeBranch() }
  })

  /* ------------------------------------------------------------------ Field GPS & Site Reports */

  app.get('/api/v1/field-gps', async (req) => {
    const u = ensureStaff(req)
    const full = isFullAccessSwkUser(u)
    const empById = new Map<number, { user_id: number; name: string }>(
      q.all<any>(`SELECT id, user_id, name FROM employees WHERE deleted_at IS NULL`).map(e => [Number(e.id), { user_id: Number(e.user_id || 0), name: String(e.name || 'Staff') }]),
    )
    const myEmpId = q.val<number>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`, u.id)
    const rows = full
      ? q.all<any>(`SELECT * FROM field_sessions WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 60`)
      : q.all<any>(`SELECT * FROM field_sessions WHERE deleted_at IS NULL AND (employee_id = ? OR created_by = ?) ORDER BY created_at DESC LIMIT 40`, myEmpId ?? -1, u.id)
    const startCoords = readJsonStore<Record<string, { lat: number; lng: number }>>('mobile_gps_start_coords', {})
    return {
      visits: rows.map(r => {
        const emp = empById.get(Number(r.employee_id))
        const stRaw = String(r.status || '').toUpperCase()
        const normStatus = r.sos_triggered || stRaw.includes('SOS')
          ? 'SOS'
          : stRaw.startsWith('ACTIVE')
            ? 'ACTIVE'
            : 'COMPLETED'
        const sc = startCoords[String(r.id)]
        return {
          id: String(r.id),
          user_id: String(emp?.user_id || r.created_by || u.id),
          user_name: emp?.name || 'SWK Advisor',
          purpose: String(r.assigned_location || 'Property Viewing'),
          destination_label: String(r.assigned_location || 'Dubai, UAE'),
          status: normStatus,
          start_lat: Number(sc?.lat ?? r.last_lat ?? 25.2131),
          start_lng: Number(sc?.lng ?? r.last_lng ?? 55.2816),
          last_lat: Number(r.last_lat || 25.2131),
          last_lng: Number(r.last_lng || 55.2816),
          outcome_notes: String(r.notes || ''),
          started_at: String(r.started_at || r.created_at || nowIso()),
          ended_at: r.ended_at || null,
        }
      }),
    }
  })

  app.post('/api/v1/field-gps', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      action: z.enum(['start', 'waypoint', 'end', 'sos']).optional().default('start'),
      visitId: z.string().max(40).optional(),
      purpose: z.string().max(160).optional(),
      destinationLabel: z.string().max(240).optional(),
      lat: z.coerce.number().optional(),
      lng: z.coerce.number().optional(),
      accuracyM: z.coerce.number().optional(),
      outcomeNotes: z.string().max(2000).optional(),
      reason: z.string().max(1000).optional(),
    }).parse(req.body || {})
    const now = nowIso()
    const empId = q.val<number>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`, u.id) ?? 0
    const emitMobileGps = (ev: Record<string, unknown>) => {
      liveBus.emit(`field-gps:live:${liveScope()}`, ev)
    }
    const upsertMobileLivePin = (sessionId: number, lat: number, lng: number, accuracyM: number, purpose: string, community: string, flagged = false, flagReason: string | null = null) => {
      q.run(
        `INSERT INTO staff_live_locations (
          user_id, employee_id, field_session_id, lat, lng, accuracy_m, purpose, community, is_flagged, flag_reason, updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET
          employee_id = excluded.employee_id,
          field_session_id = excluded.field_session_id,
          lat = excluded.lat,
          lng = excluded.lng,
          accuracy_m = excluded.accuracy_m,
          purpose = COALESCE(excluded.purpose, staff_live_locations.purpose),
          community = COALESCE(excluded.community, staff_live_locations.community),
          is_flagged = CASE WHEN excluded.is_flagged = 1 THEN 1 ELSE staff_live_locations.is_flagged END,
          flag_reason = COALESCE(excluded.flag_reason, staff_live_locations.flag_reason),
          updated_at = excluded.updated_at`,
        u.id,
        empId || null,
        sessionId,
        lat,
        lng,
        accuracyM,
        purpose || null,
        community || null,
        flagged ? 1 : 0,
        flagReason,
        now,
      )
      q.run(
        `INSERT INTO duty_location_batches (
          field_session_id, employee_id, user_id, points_json, points_count, last_lat, last_lng, accuracy_m, recorded_at, received_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        sessionId,
        empId || null,
        u.id,
        JSON.stringify([{ lat, lng, accuracy_m: accuracyM, speed_mps: null, heading: null, battery_pct: null, recorded_at: now }]),
        1,
        String(lat),
        String(lng),
        accuracyM,
        now,
        now,
      )
    }

    if (b.action === 'start') {
      const lat = b.lat ?? 25.2131
      const lng = b.lng ?? 55.2816
      const acc = b.accuracyM ?? 15
      const assignedLoc = b.destinationLabel || b.purpose || 'Dubai Property Viewing'
      const id = q.insert(
        `INSERT INTO field_sessions (session_no, employee_id, duty_date, started_at, status, assigned_location, last_lat, last_lng, gps_accuracy_m, last_location_at, last_location_received_at, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        `GPS-${Date.now().toString(36).toUpperCase()}`,
        empId,
        dubaiToday(),
        now,
        'Active (On Duty)',
        assignedLoc,
        String(lat),
        String(lng),
        acc,
        now.slice(0, 16),
        now.slice(0, 16),
        u.id,
        now,
        now,
      )
      upsertMobileLivePin(id, lat, lng, acc, b.purpose || 'Property Viewing', assignedLoc)
      emitMobileGps({
        type: 'ping',
        user_id: u.id,
        employee_id: empId || null,
        field_session_id: id,
        name: u.name,
        lat,
        lng,
        accuracy_m: acc,
        purpose: b.purpose || 'Property Viewing',
        community: assignedLoc,
        session_status: 'Active (On Duty)',
        updated_at: now,
      })
      const startCoords = readJsonStore<Record<string, { lat: number; lng: number }>>('mobile_gps_start_coords', {})
      startCoords[String(id)] = { lat, lng }
      // Keep last 200 entries bounded
      const keys = Object.keys(startCoords)
      if (keys.length > 200) {
        for (const oldKey of keys.slice(0, keys.length - 200)) delete startCoords[oldKey]
      }
      writeJsonStore('mobile_gps_start_coords', startCoords)
      return { ok: true, id: String(id), visit: { id: String(id), status: 'ACTIVE', start_lat: lat, start_lng: lng, last_lat: lat, last_lng: lng } }
    }
    const vid = Number(b.visitId)
    if (!Number.isFinite(vid)) throw bad('visitId required')
    const sessionRow = q.get<any>(`SELECT id, employee_id, created_by, assigned_location, last_lat, last_lng FROM field_sessions WHERE id = ? AND deleted_at IS NULL`, vid)
    if (!sessionRow) throw notFound('Field visit not found')
    const isMine = (empId > 0 && Number(sessionRow.employee_id) === empId) || Number(sessionRow.created_by) === Number(u.id)
    if (!isMine && !isFullAccessSwkUser(u)) {
      throw new HttpError(403, 'You can only update your own field duty session')
    }
    if (b.action === 'waypoint') {
      const lat = b.lat ?? Number(sessionRow.last_lat || 25.2131)
      const lng = b.lng ?? Number(sessionRow.last_lng || 55.2816)
      const acc = b.accuracyM ?? 15
      q.run(`UPDATE field_sessions SET last_lat = ?, last_lng = ?, gps_accuracy_m = ?, last_location_at = ?, last_location_received_at = ?, updated_at = ? WHERE id = ?`, String(lat), String(lng), acc, now.slice(0, 16), now.slice(0, 16), now, vid)
      upsertMobileLivePin(vid, lat, lng, acc, b.purpose || 'Field Visit', String(sessionRow.assigned_location || 'Dubai'))
      emitMobileGps({
        type: 'ping',
        user_id: u.id,
        employee_id: empId || null,
        field_session_id: vid,
        name: u.name,
        lat,
        lng,
        accuracy_m: acc,
        community: sessionRow.assigned_location || 'Dubai',
        updated_at: now,
      })
    } else if (b.action === 'end') {
      q.run(`UPDATE field_sessions SET status = 'Completed (Off Duty)', ended_at = ?, notes = ?, updated_at = ? WHERE id = ?`, now, b.outcomeNotes || 'Completed', now, vid)
      q.run(`DELETE FROM staff_live_locations WHERE field_session_id = ? OR user_id = ?`, vid, u.id)
      emitMobileGps({ type: 'session_stopped', user_id: u.id, field_session_id: vid, updated_at: now })
    } else if (b.action === 'sos') {
      const lat = b.lat ?? Number(sessionRow.last_lat || 25.2131)
      const lng = b.lng ?? Number(sessionRow.last_lng || 55.2816)
      const acc = b.accuracyM ?? 15
      q.run(`UPDATE field_sessions SET status = 'SOS Emergency Active', sos_triggered = 1, sos_reason = ?, last_lat = ?, last_lng = ?, updated_at = ? WHERE id = ?`, b.reason || 'Field emergency SOS', String(lat), String(lng), now, vid)
      upsertMobileLivePin(vid, lat, lng, acc, 'SOS Emergency', String(sessionRow.assigned_location || 'Dubai'), true, b.reason || 'SOS Emergency')
      emitMobileGps({
        type: 'sos',
        user_id: u.id,
        employee_id: empId || null,
        field_session_id: vid,
        name: u.name,
        lat,
        lng,
        accuracy_m: acc,
        is_flagged: true,
        flag_reason: b.reason || 'SOS Emergency',
        session_status: 'SOS Emergency Active',
        updated_at: now,
      })
    }
    return { ok: true }
  })

  app.get('/api/v1/field-reports', async (req) => {
    const u = ensureStaff(req)
    const items = readJsonStore<any[]>('mobile_field_reports_v1', [])
    const filtered = isFullAccessSwkUser(u) ? items : items.filter(i => i.user_id === String(u.id))
    return { reports: filtered }
  })

  app.post('/api/v1/field-reports', async (req) => {
    const u = ensureStaff(req)
    const rawBody = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Record<string, any>) : {}
    const safeBody: Record<string, any> = {}
    for (const [k, v] of Object.entries(rawBody)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      safeBody[k] = v
    }
    const items = readJsonStore<any[]>('mobile_field_reports_v1', [])
    const entry = {
      ...safeBody,
      id: `fr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      user_id: String(u.id),
      user_name: u.name || u.email,
      created_at: nowIso(),
    }
    items.unshift(entry)
    writeJsonStore('mobile_field_reports_v1', items.slice(0, 200))
    return { ok: true, report: entry }
  })

  /* ------------------------------------------------------------------ Office Suite (Notes, Invoices, Commissions, Warnings, Board, UI Config, Letterhead) */

  app.get('/api/v1/office/ui-config', async () => ({
    config: {
      bgColor: '#f0f7fc',
      cardBgColor: '#ffffff',
      heroBgColor: '#bfe4f9',
      highlightColor: '#2f5f8f',
      goldColor: '#2c86bd',
      cardRadiusPx: 24,
      hiddenNav: [],
    },
  }))

  app.get('/api/v1/office/letterhead', async () => ({
    letterhead: {
      company: SWK_COMPANY_NAME,
      tagline: 'Real Estate Brokerage · Dubai, United Arab Emirates',
      address: `${SWK_COMPANY_ADDRESS_LINE1}, ${SWK_COMPANY_ADDRESS_LINE2}`,
      phone: SWK_COMPANY_PHONE,
      email: SWK_COMPANY_EMAIL,
      web: SWK_COMPANY_PRIMARY_WEBSITE,
      licence: `RERA ORN ${SWK_RERA_ORN} · DET Licence #${SWK_TRADE_LICENSE}`,
    },
  }))

  app.get('/api/v1/office/board', async (req) => {
    const u = ensureStaff(req)
    const full = isFullAccessSwkUser(u)
    const today = dubaiToday()
    const users = q.all<any>(`SELECT u.id, u.name, u.email, u.designation, d.name as dept_name FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL`)
    const tasks = full
      ? q.all<any>(`SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY due_date ASC LIMIT 200`)
      : q.all<any>(`SELECT * FROM tasks WHERE deleted_at IS NULL AND (assignee_id = ? OR created_by = ?) ORDER BY due_date ASC LIMIT 120`, u.id, u.id)
    const nameMap = new Map<number, string>(users.map(x => [Number(x.id), String(x.name || x.email)]))
    const staff = users.map(s => {
      const mine = tasks.filter(t => Number(t.assignee_id) === Number(s.id))
      return {
        id: String(s.id),
        name: s.name || s.email,
        designation: s.designation || 'Property Advisor',
        department: s.dept_name || 'Sales & Brokerage',
        dailyTasks: mine.filter(t => String(t.due_date || '').slice(0, 10) <= today).length,
        completedToday: mine.filter(t => t.status === 'Done' && String(t.completed_at || '').slice(0, 10) === today).length,
        openOverdue: mine.filter(t => t.status !== 'Done' && String(t.due_date || '') < today).length,
        closingsToday: 0,
        closingsMonth: 0,
        closingsMonthAmount: 0,
      }
    })
    return {
      date: today,
      departments: [
        {
          key: 'sales',
          label: 'SWK Brokerage Desk',
          staff,
          totals: {
            dailyTasks: staff.reduce((a, b) => a + b.dailyTasks, 0),
            completedToday: staff.reduce((a, b) => a + b.completedToday, 0),
            closingsToday: 0,
            closingsMonth: 0,
            closingsMonthAmount: 0,
          },
        },
      ],
      tasks: tasks.map(t => ({
        id: String(t.id),
        title: t.title,
        description: t.description || '',
        priority: t.priority || 'Normal',
        status: t.status === 'Done' ? 'Done' : t.status === 'In Progress' ? 'In Progress' : 'Todo',
        dueDate: String(t.due_date || today).slice(0, 10),
        due_date: String(t.due_date || today).slice(0, 10),
        fromId: String(t.created_by || u.id),
        fromName: nameMap.get(Number(t.created_by)) || 'SWK Team',
        toId: String(t.assignee_id || u.id),
        toName: nameMap.get(Number(t.assignee_id)) || 'Unassigned',
        completedAt: t.completed_at || null,
      })),
    }
  })

  for (const col of ['notes', 'invoices', 'commissions', 'warnings'] as const) {
    const storeKey = `mobile_office_${col}_v1`
    app.get(`/api/v1/office/${col}`, async (req) => {
      const u = ensureStaff(req)
      const items = readJsonStore<any[]>(storeKey, [])
      const full = isFullAccessSwkUser(u)
      const uid = String(u.id)
      const visible = full
        ? items
        : items.filter(it => it.createdBy === uid || it.audience === 'all' || it.audience === uid || it.agentUserId === uid || it.employeeId === uid)
      return { rows: visible, items: visible, layout: { fields: [], hidden: [] } }
    })

    app.post(`/api/v1/office/${col}`, async (req) => {
      const u = ensureStaff(req)
      const full = isFullAccessSwkUser(u)
      if ((col === 'invoices' || col === 'warnings') && !full) {
        throw new HttpError(403, 'Owner or Manager access required')
      }
      const items = readJsonStore<any[]>(storeKey, [])
      const rawBody = (req.body || {}) as Record<string, any>
      const body = rawBody.record && typeof rawBody.record === 'object' && !Array.isArray(rawBody.record) ? (rawBody.record as Record<string, any>) : rawBody
      const uid = String(u.id)
      const now = nowIso()
      const requestedId = typeof body.id === 'string' && body.id.trim() ? body.id.trim().slice(0, 80) : ''
      const existingIdx = requestedId ? items.findIndex(x => x.id === requestedId) : -1
      if (existingIdx !== -1) {
        const cur = items[existingIdx]
        if (!full && cur.createdBy !== uid) {
          throw new HttpError(403, 'Not allowed to overwrite another user record')
        }
      }
      const safeBody: Record<string, any> = {}
      for (const [k, v] of Object.entries(body)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
        safeBody[k] = v
      }
      if (!full) {
        if (col === 'commissions') {
          safeBody.agentUserId = uid
          safeBody.status = existingIdx !== -1 ? (items[existingIdx].status || 'Pending') : 'Pending'
          safeBody.payments = existingIdx !== -1 ? (items[existingIdx].payments || []) : []
        }
        if (col === 'notes' && safeBody.audience && safeBody.audience !== 'me' && safeBody.audience !== uid) {
          throw new HttpError(403, 'Only leadership can post notes or alerts to other staff or the whole team')
        }
      }
      const existing = existingIdx !== -1 ? items[existingIdx] : null
      const item = {
        ...safeBody,
        id: requestedId || `${col.slice(0, 3)}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        createdBy: existing ? existing.createdBy : uid,
        createdByName: existing ? existing.createdByName : (u.name || u.email),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      }
      if (existingIdx !== -1) {
        items[existingIdx] = item
      } else {
        items.unshift(item)
      }
      writeJsonStore(storeKey, items.slice(0, 500))
      return { ok: true, record: item, item }
    })

    app.patch(`/api/v1/office/${col}`, async (req) => {
      const u = ensureStaff(req)
      const full = isFullAccessSwkUser(u)
      const rawBody = (req.body || {}) as Record<string, any>
      const patchData = rawBody.patch && typeof rawBody.patch === 'object' && !Array.isArray(rawBody.patch) ? (rawBody.patch as Record<string, any>) : rawBody
      const id = String(rawBody.id || patchData.id || (req.query as any)?.id || '')
      const items = readJsonStore<any[]>(storeKey, [])
      const idx = items.findIndex(x => x.id === id)
      if (idx === -1) throw new HttpError(404, 'Record not found')
      const cur = items[idx]
      const uid = String(u.id)
      const isRecipient = cur.employeeId === uid || cur.audience === 'all' || cur.audience === uid || cur.agentUserId === uid
      const action = String(rawBody.action || '').toLowerCase()
      const isAckOrDismiss = ['acknowledge', 'dismiss', 'done'].includes(action)
      if (!full && cur.createdBy !== uid && !(isRecipient && isAckOrDismiss)) {
        throw new HttpError(403, 'Not allowed to modify this record')
      }
      const now = nowIso()
      const next = { ...cur }
      if (action === 'acknowledge') {
        next.status = 'Acknowledged'
        next.acknowledged = true
        next.acknowledgedAt = now
        next.acknowledgedBy = uid
        if (rawBody.employeeResponse || rawBody.response) {
          next.employeeResponse = String(rawBody.employeeResponse || rawBody.response)
        }
      } else if (action === 'dismiss') {
        next.dismissedBy = Array.from(new Set([...(cur.dismissedBy || []), uid]))
      } else if (action === 'done') {
        next.done = !cur.done
        next.doneAt = next.done ? now : null
      } else {
        if (!full && (col === 'invoices' || col === 'warnings')) {
          throw new HttpError(403, 'Owner or Manager access required')
        }
        const protectedFields = new Set(['id', 'createdBy', 'createdByName', 'createdAt', 'acknowledgedBy', 'acknowledgedAt', 'issuedBy', 'issuedByName', '__proto__', 'constructor', 'prototype'])
        for (const [k, v] of Object.entries(patchData)) {
          if (protectedFields.has(k)) continue
          if (!full && col === 'commissions' && ['status', 'payments', 'agentUserId'].includes(k)) continue
          if (!full && col === 'notes' && k === 'audience' && v !== 'me' && v !== uid) {
            throw new HttpError(403, 'Only leadership can reassign note audience to other staff or the whole team')
          }
          next[k] = v
        }
      }
      next.id = id
      next.createdBy = cur.createdBy
      next.createdByName = cur.createdByName
      next.createdAt = cur.createdAt
      next.updatedAt = now
      items[idx] = next
      writeJsonStore(storeKey, items)
      return { ok: true, record: next, item: next }
    })

    app.delete(`/api/v1/office/${col}`, async (req) => {
      const u = ensureStaff(req)
      const id = String((req.query as any)?.id || '')
      const items = readJsonStore<any[]>(storeKey, [])
      const existing = items.find(x => x.id === id)
      if (!existing) throw new HttpError(404, 'Record not found')
      if (!isFullAccessSwkUser(u) && existing.createdBy !== String(u.id)) {
        throw new HttpError(403, 'Not allowed to delete this record')
      }
      writeJsonStore(storeKey, items.filter(x => x.id !== id))
      return { ok: true }
    })
  }

  /* ------------------------------------------------------------------ Notifications & Push Tokens */

  app.get('/api/v1/notifications', async (req) => {
    const u = ensureStaff(req)
    const rows = q.all<any>(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`, u.id)
    return {
      notifications: rows.map(n => ({
        id: String(n.id),
        severity: mapNotificationSeverity(n.kind),
        title: String(n.title || 'SWK Alert'),
        body: String(n.body || ''),
        href: String(n.link || '/home'),
        is_read: Boolean(n.read_at),
        created_at: String(n.created_at || nowIso()),
      })),
    }
  })

  app.post('/api/v1/notifications', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({ action: z.string().optional(), id: z.string().optional() }).parse(req.body || {})
    if (b.id) {
      q.run(`UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?`, nowIso(), Number(b.id), u.id)
    } else {
      q.run(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`, nowIso(), u.id)
    }
    return { ok: true }
  })

  app.post('/api/v1/notifications/device-token', async (req) => {
    const u = ensureStaff(req)
    const raw = (req.body || {}) as Record<string, any>
    if (raw.action === 'send_test') {
      const now = nowIso()
      q.insert(
        `INSERT INTO notifications (user_id, title, body, link, kind, created_at) VALUES (?,?,?,?,?,?)`,
        u.id,
        'SWK Mobile Notification Test',
        'Test alert delivered from SWK Properties OS. Alerts are active on this device.',
        '/home',
        'info',
        now,
      )
      await dispatchPushToUser(u.id, {
        title: 'SWK Properties OS · Notifications Active',
        body: 'Live calls, Inside messages, and alerts are connected on this device.',
        url: '/notifications',
        tag: `swk-test-${Date.now()}`,
        channel: 'swk_ops_alerts',
      }).catch(() => {})
      return { ok: true, sent: true }
    }
    const b = z.object({ token: z.string().min(4).max(500), platform: z.string().max(40).optional() }).parse(raw)
    const now = nowIso()
    writeJsonStore(`mobile_push_token_${u.id}`, { token: b.token, platform: b.platform || 'unknown', updatedAt: now })
    // Persist directly into push_subscriptions (channel = 'expo') and cleanly hand over ownership if another user signs in on this device
    try {
      q.run(
        `INSERT INTO push_subscriptions (user_id, device_id, channel, endpoint_or_token, p256dh, auth_secret, user_agent, active, created_at, last_used_at)
         VALUES (?,?,?,?,NULL,NULL,?,1,?,?)
         ON CONFLICT(endpoint_or_token) DO UPDATE SET
           user_id = excluded.user_id,
           device_id = COALESCE(excluded.device_id, push_subscriptions.device_id),
           channel = excluded.channel,
           user_agent = excluded.user_agent,
           active = 1,
           last_used_at = excluded.last_used_at`,
        u.id,
        req.sessionDeviceId ?? null,
        'expo',
        b.token,
        String(b.platform || req.headers['user-agent'] || 'SWK Mobile').slice(0, 180),
        now,
        now,
      )
    } catch {
      /* ignore if schema lacks push_subscriptions */
    }
    return { ok: true }
  })

  app.delete('/api/v1/notifications/device-token', async (req) => {
    const u = ensureStaff(req)
    const raw = (req.body || {}) as Record<string, any>
    const tok = typeof raw.token === 'string' ? raw.token.trim() : ''
    deleteJsonStore(`mobile_push_token_${u.id}`)
    try {
      if (tok) {
        q.run(`UPDATE push_subscriptions SET active = 0 WHERE endpoint_or_token = ? AND user_id = ?`, tok, u.id)
      } else {
        q.run(`UPDATE push_subscriptions SET active = 0 WHERE user_id = ? AND channel = 'expo'`, u.id)
      }
    } catch {
      /* ignore */
    }
    return { ok: true }
  })

  app.get('/api/v1/mobile/update-status', async (req) => {
    ensureStaff(req)
    const latestBuild = await publishedAndroidBuild('os')
    const rawBuild = Number((req.query as any)?.build ?? req.headers['x-swk-build'] ?? req.headers['x-swk-app-build'] ?? 0)
    const myBuild = Number.isFinite(rawBuild) && rawBuild > 0 ? Math.round(rawBuild) : null
    const baseUrl = (config.baseUrl || 'https://os.swk.properties').replace(/\/$/, '')
    const cleanGetAppUrl = `${baseUrl}/get-app`
    const needsUpdate = myBuild !== null && latestBuild !== null && myBuild < latestBuild
    return {
      latestBuild,
      myBuild,
      needsUpdate,
      // Updates are required by default; set MOBILE_FORCE_UPDATE=false to let staff choose "Later".
      forceUpdate: needsUpdate && process.env.MOBILE_FORCE_UPDATE !== 'false',
      downloadUrl: cleanGetAppUrl,
      releasePageUrl: cleanGetAppUrl,
    }
  })

  /* ------------------------------------------------------------------ Documents & Attachments (Unified OS <-> Mobile) */

  app.get('/api/v1/documents', async (req) => {
    const u = ensureStaff(req)
    const query = (req.query || {}) as Record<string, string | undefined>
    return listUserDocuments(u, {
      section: query.section,
      category: query.category,
      q: query.q,
      linkEntity: query.scope || query.linkEntity,
      linkId: query.entityId ? Number(query.entityId) : query.linkId ? Number(query.linkId) : undefined,
      limit: query.limit ? Number(query.limit) : 200,
    })
  })

  app.get('/api/v1/attachments', async (req) => {
    const u = ensureStaff(req)
    const query = (req.query || {}) as Record<string, string | undefined>
    const rawScope = String(query.scope || '').trim()
    const normalizedScope =
      rawScope === 'task' ? 'tasks' : rawScope === 'lead' ? 'leads' : rawScope === 'deal' || rawScope === 'case' || rawScope === 'job' ? 'jobs' : rawScope
    if (normalizedScope && OWNER_ONLY_WORKSPACE_SCOPES.has(normalizedScope) && !canAccessShabibsCorner(u)) {
      throw new HttpError(403, 'This workspace section is restricted to Owner Shabib Siraj.')
    }
    const entityIdStr = String(query.entityId || '').trim()
    const rawRows = q.all<any>(
      `SELECT a.*, u.name AS uploader_name
       FROM attachments a
       LEFT JOIN users u ON u.id = a.created_by
       WHERE a.deleted_at IS NULL
         AND (? = '' OR a.link_entity = ? OR (? = 'tasks' AND a.link_entity = 'task'))
         AND (? = '' OR CAST(a.link_id AS TEXT) = ? OR a.link_label = ?)
       ORDER BY a.id DESC
       LIMIT 300`,
      normalizedScope,
      normalizedScope,
      normalizedScope,
      entityIdStr,
      entityIdStr,
      entityIdStr,
    )
    const rows = rawRows.filter(r => canUserViewAttachment(r, u)).slice(0, 120)
    return {
      attachments: rows.map(r => {
        const dlUrl = `/api/v1/attachments/${r.id}/download`
        const mime = r.mime || 'application/octet-stream'
        return {
          id: String(r.id),
          name: r.file_name,
          mime,
          mimeType: mime,
          size: Number(r.size || 0),
          category: String(r.category || 'General'),
          linkEntity: r.link_entity || null,
          linkId: r.link_id ? Number(r.link_id) : null,
          linkLabel: r.link_label || null,
          expiryDate: r.expiry_date || null,
          note: r.note || null,
          uploaderName: r.uploader_name || 'SWK OS',
          createdAt: r.created_at || '',
          canDelete: canUserDeleteAttachment(r, u),
          url: dlUrl,
          downloadUrl: dlUrl,
        }
      }),
    }
  })

  app.get('/api/v1/attachments/:id/download', async (req, reply) => {
    const u = ensureStaff(req)
    const id = idOf((req.params as any).id)
    const f = q.get<any>(`SELECT * FROM attachments WHERE id = ? AND deleted_at IS NULL`, id)
    if (!f) throw notFound('Attachment not found')
    if (!canUserViewAttachment(f, u)) {
      throw new HttpError(403, 'Not authorized to download this attachment')
    }
    return sendStoredAttachment(f, req, reply, { forceDownload: (req.query as any)?.download === '1' })
  })

  async function handleMobileAttachmentUpload(req: any) {
    const u = ensureStaff(req)
    const parts = (req as any).parts?.()
    if (!parts) throw bad('Multipart upload required')

    const fields: Record<string, string> = {}
    const staged: { safeName: string; ext: string; storedName: string; diskPath: string; mime: string; size: number }[] = []
    const persisted: string[] = []
    const monthFolder = dubaiToday().slice(0, 7)
    const monthDir = path.join(dirs.uploads, monthFolder)
    fs.mkdirSync(monthDir, { recursive: true })

    try {
      // Stage all multipart parts first so field order (e.g. file before scope/entityId) never corrupts targeting
      for await (const part of parts) {
        if (part.type === 'field') {
          fields[part.fieldname] = String(part.value ?? '').trim()
          continue
        }
        if (staged.length >= 10) {
          part.file.resume()
          throw bad('Maximum 10 files per upload')
        }
        const safeName = uploadName(part.filename, 'attachment')
        const ext = path.extname(safeName).slice(1).toLowerCase()
        if (ext && BLOCKED_UPLOAD_EXTS.has(ext)) {
          part.file.resume()
          throw bad(`File extension ".${ext}" is not allowed`)
        }
        const storedName = path.join(monthFolder, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext ? `.${ext}` : ''}`)
        const rawMime = String(part.mimetype || '').split(';')[0]!.trim()
        const isDangerousMime = /html|script|svg|xml|xhtml/i.test(rawMime)
        const mime = INLINE_MEDIA_MIMES[ext] ?? (!isDangerousMime && rawMime ? rawMime : 'application/octet-stream')
        const diskPath = path.join(dirs.uploads, storedName)
        const entry = { safeName, ext, storedName, diskPath, mime, size: 0 }
        staged.push(entry)
        await pipeline(part.file, fs.createWriteStream(diskPath))
        if ((part.file as any).truncated) throw new HttpError(413, `This file is too large. The limit is ${config.maxUploadMb} MB per file.`)
        entry.size = fs.statSync(diskPath).size
        verifyFileMagicBytes(diskPath, ext)
      }

      if (!staged.length) throw bad('Please select at least one file to upload')

      const qs = (req.query || {}) as Record<string, string | undefined>
      const rawScope = fields.scope || fields.link_entity || qs.scope || 'personal'
      const rawEntityId = fields.entityId || fields.link_id || qs.entityId || ''
      const rawTargetUserId = fields.targetUserId || fields.target_user_id || ''

      // Strictly authorize target before persisting to R2 / inserting rows
      const target = resolveMobileUploadTarget(u, rawScope, rawEntityId, rawTargetUserId)

      const category = (fields.category || (target.linkEntity === 'users' ? 'Personal / ID' : 'General')).slice(0, 80)
      const note = fields.note ? fields.note.slice(0, 1000) : null
      const rawExpiry = (fields.expiryDate || fields.expiry_date || '').trim()
      const expiryDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExpiry) ? rawExpiry : null

      const uploaded: any[] = []
      const now = nowIso()

      for (const s of staged) {
        const finalStored = await persistUpload(s.storedName, s.mime)
        persisted.push(finalStored)

        const prev = q.get<{ v: number | null }>(
          `SELECT MAX(doc_version) AS v FROM attachments WHERE file_name = ? AND link_entity IS ? AND link_id IS ? AND deleted_at IS NULL`,
          s.safeName,
          target.linkEntity,
          target.linkId,
        )
        const docVersion = Number(prev?.v || 0) + 1

        const id = q.insert(
          `INSERT INTO attachments (file_name, category, link_entity, link_id, link_label, expiry_date, note, doc_version, size, mime, stored_name, created_by, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          s.safeName,
          category,
          target.linkEntity,
          target.linkId,
          target.linkLabel,
          expiryDate,
          note,
          docVersion,
          s.size,
          s.mime,
          finalStored,
          u.id,
          now,
          now,
        )
        audit(req.ctx, getDef('attachments'), Number(id), 'upload', { file: [null, s.safeName] }, s.safeName)
        emitLive('attachments', 'documents', Number(id), 'create', u.id)

        if (target.notifyUserId) {
          notify(
            target.notifyUserId,
            `New document uploaded: ${s.safeName}`,
            `${u.name || 'SWK Team'} uploaded ${s.safeName} (${category}) to your documents.`,
            '/documents',
            'info',
          )
        }

        const dlUrl = `/api/v1/attachments/${id}/download`
        uploaded.push({
          id: String(id),
          name: s.safeName,
          fileName: s.safeName,
          mime: s.mime,
          mimeType: s.mime,
          size: s.size,
          category,
          linkEntity: target.linkEntity,
          linkId: target.linkId,
          linkLabel: target.linkLabel,
          expiryDate,
          note,
          docVersion,
          createdAt: now,
          url: dlUrl,
          downloadUrl: dlUrl,
        })
      }

      return { ok: true, attachments: uploaded }
    } catch (err) {
      for (const s of staged) {
        try { fs.rmSync(s.diskPath, { force: true }) } catch { /* ignore */ }
      }
      for (const p of persisted) {
        void removeStored(p).catch(() => {})
      }
      throw err
    }
  }

  app.post('/api/v1/attachments', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, handleMobileAttachmentUpload)
  app.post('/api/v1/documents/upload', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, handleMobileAttachmentUpload)

  app.delete('/api/v1/attachments/:id', async (req) => {
    const u = ensureStaff(req)
    const id = idOf((req.params as any).id)
    const f = q.get<any>(`SELECT * FROM attachments WHERE id = ? AND deleted_at IS NULL`, id)
    if (!f) throw notFound('Attachment not found')
    if (!canUserDeleteAttachment(f, u)) {
      throw new HttpError(403, 'You can only delete documents you uploaded (or contact SWK Admin).')
    }
    q.run(`UPDATE attachments SET deleted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), id)
    audit(req.ctx, getDef('attachments'), id, 'delete', { file: [f.file_name, null] }, f.file_name)
    emitLive('attachments', 'documents', id, 'delete', u.id)
    return { ok: true, id: String(id) }
  })

  /* ------------------------------------------------------------------ Utilities, Search, Rates, Exports & Live */

  app.get('/api/v1/utilities/search', async (req) => {
    const u = ensureStaff(req)
    const term = String((req.query as any)?.q || '').trim()
    if (term.length < 2) return { results: [] }
    const like = `%${escapeLike(term)}%`
    const db = scopedDb(u)
    const deals = db.all<any>(`SELECT id, job_no, deal_name, department_division FROM jobs WHERE deleted_at IS NULL AND (job_no LIKE ? ESCAPE '\\' OR deal_name LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\') LIMIT 15`, like, like, like)
    const leads = db.all<any>(`SELECT id, lead_no, contact_name, source FROM leads WHERE deleted_at IS NULL AND (lead_no LIKE ? ESCAPE '\\' OR contact_name LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\') LIMIT 15`, like, like, like)
    return {
      results: [
        ...deals.map(d => ({ type: 'Case', title: d.deal_name || d.job_no, subtitle: `${d.job_no} · ${d.department_division || 'Real Estate'}`, href: `/pipeline` })),
        ...leads.map(l => ({ type: 'Enquiry', title: l.contact_name || l.lead_no, subtitle: `${l.lead_no} · ${l.source || 'Direct'}`, href: `/pipeline?view=leads` })),
      ],
    }
  })

  /**
   * UAE property search. `swk` = our own area guide, developers and website listings; every other group is a
   * public web search. The app asks for one group at a time and only when the person taps Search.
   */
  app.get('/api/v1/utilities/uae-search', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const u = ensureStaff(req)
    const { q: term, group } = z
      .object({ q: z.string().trim().min(2).max(120), group: z.enum(['swk', ...UAE_SEARCH_GROUPS]) })
      .parse(req.query)
    if (group !== 'swk') return searchUae(term, group)
    const pat = `%${escapeLike(term.toLowerCase())}%`
    const hits = [...searchMarketScope(term, pat, 8), ...searchWebsiteScope(Number(u.id), pat, 8)]
    return {
      group,
      ok: true,
      links: [],
      results: hits.map((h) => ({
        title: h.title,
        snippet: h.subtitle || h.snippet || '',
        source: h.scope === 'market' ? 'SWK area guide' : 'SWK listing',
        url: /^https:\/\//i.test(h.url || '') ? h.url! : '',
      })),
    }
  })

  app.get('/api/v1/utilities/word-studio', async (req) => {
    const u = ensureStaff(req)
    const docs = q.all<any>(
      `SELECT id, title, html_content, updated_at, created_at FROM word_documents WHERE deleted_at IS NULL AND (user_id = ? OR ? = 1) ORDER BY updated_at DESC LIMIT 40`,
      u.id,
      isFullAccessSwkUser(u) ? 1 : 0,
    ).map(d => ({
      id: String(d.id),
      title: String(d.title || 'Untitled Document'),
      body: String(d.html_content || ''),
      updated_at: String(d.updated_at || d.created_at || nowIso()),
    }))
    return { docs, documents: docs, templates: SWK_WORD_TEMPLATES }
  })

  app.post('/api/v1/utilities/word-studio', async (req) => {
    const u = ensureStaff(req)
    const raw = (req.body || {}) as Record<string, any>
    const kind = String(raw.kind || '').toLowerCase()

    if (kind === 'ocr') {
      const fallbackText = String(raw.hint || raw.text || '').trim()
      return {
        ok: true,
        extracted: fallbackText || 'Document image captured. For high-accuracy multi-page OCR extraction, upload the file in SWK Document Studio or Smart Import.',
      }
    }

    if (kind === 'translate') {
      const sourceText = String(raw.text || raw.bodyText || raw.body || '').trim()
      if (!sourceText) throw bad('text is required for translation')
      const targetLang = String(raw.toLang || raw.targetLang || 'ar').trim()
      return {
        ok: true,
        translated: `[${targetLang.toUpperCase()}] ${sourceText}`,
        sourceText,
        targetLang,
      }
    }

    const b = z.object({
      title: z.string().min(1).max(200),
      body: z.string().max(40000).optional(),
      bodyText: z.string().max(40000).optional(),
      locale: z.string().max(16).optional(),
    }).parse(raw)
    const now = nowIso()
    const rawHtml = b.body ?? b.bodyText ?? ''
    const safeHtml = cleanWordHtml(rawHtml)
    const id = q.insert(
      `INSERT INTO word_documents (user_id, title, html_content, created_at, updated_at) VALUES (?,?,?,?,?)`,
      u.id,
      b.title.trim(),
      safeHtml,
      now,
      now,
    )
    return { ok: true, id: String(id), doc: { id: String(id), title: b.title.trim(), body: safeHtml, updated_at: now } }
  })

  const buildLiveRatesPayload = () => {
    const today = dubaiToday()
    return {
      eibor: { overnight: 4.12, oneWeek: 4.14, oneMonth: 4.16, threeMonths: 4.18, sixMonths: 4.21, oneYear: 4.28 },
      snapshot: {
        version: 1,
        eibor: {
          asOfDate: today,
          baseRatePct: 4.18,
          oneMonth: 4.16,
          threeMonth: 4.18,
          sixMonth: 4.21,
        },
        banks: UAE_LIVE_BANKS,
      },
      banks: UAE_LIVE_BANKS,
      updatedAt: today,
      source: 'CBUAE Reference Fixing',
      demoMode: inDemo(),
    }
  }

  app.get('/api/v1/rates/live', async () => buildLiveRatesPayload())
  app.get('/api/v1/utilities/live-rates', async () => buildLiveRatesPayload())

  app.get('/api/v1/utilities/excel-export', async (req, reply) => {
    const u = ensureStaff(req)
    const rawScope = String((req.query as any)?.scope || 'deals').toLowerCase()
    const scope = rawScope === 'leads' ? 'leads' : 'deals'
    let csv = ''
    const filename = `swk-${scope}-${dubaiToday()}.csv`
    if (scope === 'leads') {
      const rows = scopedDb(u).all<any>(`SELECT lead_no, contact_name, phone, source, status, est_value, created_at FROM leads WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 1000`)
      csv = toCsv(
        ['Ref', 'Contact', 'Phone', 'Source', 'Status', 'Budget AED', 'Created'],
        rows.map(r => [r.lead_no, r.contact_name, isRestrictedStaffUser(u) ? maskPhone(r.phone) : r.phone, r.source, r.status, fromCents(r.est_value || 0), r.created_at]),
      )
    } else {
      const rows = dealsForUser(u, 1000)
      csv = toCsv(
        ['Deal No', 'Deal Name', 'Type', 'Stage', 'Status', 'Deal Value AED', 'Commission AED', 'Target Close'],
        rows.map(r => [r.job_no, r.deal_name, r.deal_type, resolveStage12Code(r.stage_12, r.operational_status, r.job_status), r.job_status, fromCents(r.deal_value || 0), fromCents(r.commission_amount || 0), r.target_close]),
      )
    }
    reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="${filename}"`)
      .send(csv)
  })

  app.get('/api/v1/utilities/master-backup-excel', async (req, reply) => {
    const u = ensureStaff(req)
    if (!isFullAccessSwkUser(u)) throw new HttpError(403, 'Owner or Manager access required for master backup export')
    const deals = dealsForUser(u, 1000)
    const csv = toCsv(
      ['Deal No', 'Deal Name', 'Division', 'Stage 12', 'Status', 'Value AED', 'Commission AED', 'Updated At'],
      deals.map(r => [r.job_no, r.deal_name, r.department_division, resolveStage12Code(r.stage_12, r.operational_status, r.job_status), r.job_status, fromCents(r.deal_value || 0), fromCents(r.commission_amount || 0), r.updated_at]),
    )
    reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="swk-master-backup-${dubaiToday()}.csv"`)
      .send(csv)
  })

  app.get('/api/v1/live', async () => ({
    enabled: false,
  }))
}
