import crypto from 'node:crypto'
import { attendanceMonth, grossOf, refuseOwnDay } from './attendance-month'
import { q,inDemo,tx } from '../db'
import type { Hooks } from '../hooks'
import { bad,forbidden,r2,todayStr,nowLocal,safeJson } from '../util'
import { audit,getDef,labelsFor,type Ctx,type Rec,type Perms } from '../engine'
import { hashPassword,destroyUserSessions,validatePasswordStrength,newApiKey,signRoleGrant } from '../auth'
import { notify,notifyLeadership,notifyRole } from '../notify'
import { checkEmployeeAndDocumentExpiries } from './compliance'
import { MODULE_DEFS } from '../../shared/entities'
import { ACTIONS } from '../../shared/types'
import {
  isOwnerSwkUser,
  isAdminSwkUser,
  canAssignTaskTo,
  hardcodedAccountFor,
  HARDCODED_ROLE_PERMISSIONS,
  isElevatedCanonicalEmail,
  OWNER_EMAILS,
  ADMIN_EMAILS,
  hasWildcardPermission,
  NON_ELEVATED_ASSIGNABLE_ROLES,
  type NonElevatedAssignableRole,
} from '../staff-access'
import { momentOf } from '../../shared/dates'

// ---------------------------------------------------------------- users & roles
/** True when everything in `target` is already held by `actor`: nobody can hand out rights they do not have themselves. */
export function permissionsWithin(actor: Perms, target: Perms): boolean {
  if (actor === '*') return true
  if (target === '*') return false
  return Object.entries(target).every(([m, acts]) => (acts as string[]).every(a => actor[m]?.includes('*') || actor[m]?.includes(a)))
}
const rolePerms = (roleId: unknown): Perms => safeJson(q.val<string>(`SELECT permissions FROM roles WHERE id = ?`, roleId), {}) as Perms
function adminCount(excludeId?: number) {
  const rows = q.all(`SELECT u.id, r.permissions FROM users u JOIN roles r ON r.id = u.role_id WHERE u.deleted_at IS NULL AND u.active = 1 AND u.id <> ?`, excludeId ?? 0)
  return rows.filter(r => safeJson(r.permissions, {}) === '*').length
}
export const userHooks: Hooks = {
  beforeSave({ rec, old, isNew, ctx }) {
    rec.work_capacity_points ??= 40
    if (!Number.isInteger(rec.work_capacity_points) || rec.work_capacity_points < 1 || rec.work_capacity_points > 10000) throw bad('Work capacity must be 1–10000 points')
    if (rec.password) {
      if (!ctx.system) validatePasswordStrength(String(rec.password))
      rec.password_hash = hashPassword(String(rec.password))
      rec.must_change_password = rec.must_change_password ?? false
      rec.failed_logins = 0
      rec.locked_until = null
      rec.__pw = true
    }
    else if (isNew) throw bad('Set an initial password for the new user')
    delete rec.password
    if (rec.party_id) { const role = q.get(`SELECT name FROM roles WHERE id = ?`, rec.role_id); if (role?.name !== 'Customer Portal') throw bad('Portal company can only be set for users with the "Customer Portal" role') }
    const oldEmail = String(old?.email || '').trim().toLowerCase()
    const recEmail = String(rec.email || '').trim().toLowerCase()
    const emailChanged = !old || recEmail !== oldEmail
    const isProtectedPolicyEmail = (e: string) =>
      Boolean(e && (hardcodedAccountFor(e) || isElevatedCanonicalEmail(e) || OWNER_EMAILS.has(e) || ADMIN_EMAILS.has(e)))
    // SWK staff roles are fixed in code (src/server/staff-access.ts); a role or email change involving policy accounts is refused plainly.
    if (!ctx.system && old && rec.role_id !== old.role_id && (isProtectedPolicyEmail(oldEmail) || isProtectedPolicyEmail(recEmail))) {
      throw bad('The role of this SWK staff account is fixed by company policy and cannot be changed here.')
    }
    if (!ctx.system && old && emailChanged && (isProtectedPolicyEmail(oldEmail) || isProtectedPolicyEmail(recEmail))) {
      throw bad('This SWK staff e-mail address is managed automatically by company policy and cannot be assigned or changed.')
    }
    if (!ctx.system && isNew && isProtectedPolicyEmail(recEmail)) {
      throw bad('This SWK staff e-mail address is managed automatically by company policy.')
    }
    if (!ctx.system && !rec.party_id && rec.role_id) {
      const targetEmail = recEmail || oldEmail
      const targetRole = q.get<{ name: string; permissions: string }>(`SELECT name, permissions FROM roles WHERE id = ?`, rec.role_id)
      const targetPerms = targetRole ? safeJson<Perms>(targetRole.permissions, {}) : {}
      const isElevated =
        targetRole?.name === 'Owner' ||
        targetRole?.name === 'Admin' ||
        targetRole?.name === 'Manager' ||
        hasWildcardPermission(targetPerms)
      const allowedElevated = isElevatedCanonicalEmail(targetEmail) || (inDemo() && targetEmail === 'demo@swkpropertiesuae.com')
      if (isElevated && !allowedElevated) {
        throw bad('Elevated roles (Owner, Admin, Manager, or full wildcard access) cannot be assigned to non-canonical accounts.')
      }
    }
    if (!ctx.system && ctx.user) {
      const oldRoleName = old ? q.val<string>(`SELECT name FROM roles WHERE id = ?`, old.role_id) : null
      const newRoleName = rec.role_id ? q.val<string>(`SELECT name FROM roles WHERE id = ?`, rec.role_id) : null
      const targetIsOwner =
        OWNER_EMAILS.has(oldEmail) ||
        OWNER_EMAILS.has(recEmail) ||
        oldRoleName === 'Owner' ||
        newRoleName === 'Owner' ||
        isOwnerSwkUser({ email: old?.email, role_name: oldRoleName }) ||
        isOwnerSwkUser({ email: rec.email, role_name: newRoleName })
      if (targetIsOwner && !isOwnerSwkUser(ctx.user)) {
        throw bad('Only Owner Shabib Siraj (shabib@swk.properties) has authority to modify or assign an Owner account. The Admin account (admin@swk.properties) is under Owner control.')
      }
      if (ctx.user.permissions !== '*') {
        // A limited administrator may not touch full administrators or assign rights beyond their own.
        if (old && hasWildcardPermission(rolePerms(old.role_id))) throw bad('Only a full administrator can change a full administrator')
        if (!permissionsWithin(ctx.user.permissions, rolePerms(rec.role_id))) throw bad('You cannot assign a role with more access than you have')
      }
    }
    if (old && ctx.user && old.id === ctx.user.id && rec.active === false) throw bad('You cannot deactivate your own account')
    if (old) {
      const wasAdmin = safeJson(q.val<string>(`SELECT permissions FROM roles WHERE id = ?`, old.role_id), {}) === '*' && old.active
      const stillAdmin = safeJson(q.val<string>(`SELECT permissions FROM roles WHERE id = ?`, rec.role_id), {}) === '*' && rec.active
      if (wasAdmin && !stillAdmin && adminCount(old.id) < 1) throw bad('At least one active full-access user must remain')
    }
  },
  beforeDelete({ rec, ctx }) {
    const rName = rec.role_id ? q.val<string>(`SELECT name FROM roles WHERE id = ?`, rec.role_id) : null
    const delEmail = String(rec.email || '').trim().toLowerCase()
    if (OWNER_EMAILS.has(delEmail) || rName === 'Owner' || isOwnerSwkUser({ email: rec.email, role_name: rName })) {
      throw bad('The Owner account (shabib@swk.properties) cannot be deleted.')
    }
    if (!ctx.system && ctx.user && ADMIN_EMAILS.has(delEmail) && !isOwnerSwkUser(ctx.user)) {
      throw bad('Only Owner Shabib Siraj (shabib@swk.properties) has authority over the Admin account (admin@swk.properties).')
    }
  },
  afterSave({ rec, old, isNew, ctx }) {
    if (!ctx.system && ctx.user && !rec.party_id && !hardcodedAccountFor(rec.email)) {
      const roleChanged = isNew || !old || rec.role_id !== old.role_id
      const emailChanged = isNew || !old || String(rec.email || '').trim().toLowerCase() !== String(old.email || '').trim().toLowerCase()
      if (roleChanged || emailChanged) {
        const role = rec.role_id ? q.get<{ name: string; permissions: string }>(`SELECT name, permissions FROM roles WHERE id = ?`, rec.role_id) : null
        const rolePermsObj = role ? safeJson<Perms>(role.permissions, {}) : {}
        const isSignedEligible =
          !!role &&
          !hasWildcardPermission(rolePermsObj) &&
          (NON_ELEVATED_ASSIGNABLE_ROLES as readonly string[]).includes(role.name) &&
          (isOwnerSwkUser(ctx.user) || isAdminSwkUser(ctx.user))
        if (isSignedEligible) {
          const sig = signRoleGrant(rec.id, rec.email, role.name as NonElevatedAssignableRole)
          q.run(`UPDATE users SET role_grant_sig = ?, role_granted_by = ? WHERE id = ?`, sig, ctx.user.id, rec.id)
        } else if (old) {
          q.run(`UPDATE users SET role_grant_sig = NULL, role_granted_by = NULL WHERE id = ?`, rec.id)
        }
      }
    }
    if ((rec as any).__pw) {
      q.run(`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?`, rec.id)
      destroyUserSessions(rec.id)
      q.run(`UPDATE api_keys SET active = 0 WHERE user_id = ?`, rec.id)
      if (!isNew && !ctx.system) audit(ctx, getDef('users'), rec.id, 'password-reset', null, rec.email || rec.name || '')
    }
  },
}
const RESERVED_SYSTEM_ROLES = new Set(['owner', 'admin', 'manager', 'customer portal'])
export const roleHooks: Hooks = {
  beforeSave({ rec, old, isNew, ctx }) {
    // Lock is_system against non-system tampering (prevents two-step system role hijack)
    if (!ctx.system) rec.is_system = old?.is_system ?? false
    if (!ctx.system && isNew && RESERVED_SYSTEM_ROLES.has(String(rec.name ?? '').trim().toLowerCase())) {
      throw bad(`"${rec.name}" is a reserved system role name`)
    }
    if (old?.is_system && rec.name !== old.name) throw bad('System roles cannot be renamed')
    let p = rec.permissions
    if (old?.is_system && JSON.stringify(p) !== JSON.stringify(old.permissions)) throw bad('Permissions of system roles cannot be changed — create a new role instead')
    if (p === null || p === undefined) { rec.permissions = {}; return }
    if (p !== '*') {
      if (typeof p !== 'object' || Array.isArray(p)) throw bad('Invalid permission set')
      const mods = new Set<string>(MODULE_DEFS.map(m => m[0]))
      for (const [m, acts] of Object.entries<any>(p)) {
        if (!mods.has(m)) throw bad(`Unknown module ${m}`)
        if (!Array.isArray(acts) || acts.some(a => !(ACTIONS as readonly string[]).includes(a))) throw bad(`Invalid actions for ${m}`)
      }
    }
    if (!ctx.system && ctx.user && !permissionsWithin(ctx.user.permissions, p)) throw bad('You cannot grant more access than you have')
    rec.permissions = p
  },
  beforeDelete({ rec }) { if (rec.is_system) throw bad('System roles cannot be deleted') },
}
export const branchHooks: Hooks = {
  beforeSave({ rec }) {
    rec.code = String(rec.code ?? '').toUpperCase().replace(/\s/g, '')
    if (!/^[A-Z0-9]{2,5}$/.test(rec.code)) throw bad('Branch code must be 2–5 letters / digits (it prefixes job numbers)')
  },
}

const issuedApiKeys = new WeakMap<Ctx, string>()
const issuedApiKeysByUser = new WeakMap<NonNullable<Ctx['user']>, string>()
const pendingIssuedApiKeys = new WeakMap<object, string>()

export function consumeIssuedApiKey(ctx: Ctx): string | undefined {
  const byCtx = issuedApiKeys.get(ctx)
  if (byCtx !== undefined) {
    issuedApiKeys.delete(ctx)
    if (ctx.user) issuedApiKeysByUser.delete(ctx.user)
    return byCtx
  }
  if (ctx.user) {
    const byUser = issuedApiKeysByUser.get(ctx.user)
    if (byUser !== undefined) {
      issuedApiKeysByUser.delete(ctx.user)
      return byUser
    }
  }
  return undefined
}

export const apiKeyHooks: Hooks = {
  beforeSave({ rec, old, isNew, ctx }) {
    if (!ctx.system && ctx.user) {
      if (!isNew && old && Number(rec.user_id) !== Number(old.user_id)) {
        throw bad('An existing API key cannot be reassigned to a different user')
      }
      const targetUserId = Number(rec.user_id)
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) throw bad('Select a valid active staff user for the API key')
      const target = q.get<{ id: number; email: string; party_id: number | null; active: number; role_name: string | null; role_permissions: string | null }>(
        `SELECT u.id, u.email, u.party_id, u.active, r.name AS role_name, r.permissions AS role_permissions
         FROM users u LEFT JOIN roles r ON r.id = u.role_id
         WHERE u.id = ? AND u.deleted_at IS NULL`,
        targetUserId,
      )
      if (!target || !target.active) throw bad('Target user not found or inactive')
      if (target.party_id != null) throw bad('API keys cannot be issued for Customer Portal users')
      const targetEmail = String(target.email || '').trim().toLowerCase()
      const targetRole = String(target.role_name || '').trim()
      const targetIsOwner =
        OWNER_EMAILS.has(targetEmail) ||
        targetRole === 'Owner' ||
        isOwnerSwkUser({ email: target.email, role_name: target.role_name })
      if (targetIsOwner && !isOwnerSwkUser(ctx.user)) {
        throw forbidden('Only Supreme Owner Shabib Siraj may create or manage API keys for the Owner account')
      }
      const targetIsAdmin =
        ADMIN_EMAILS.has(targetEmail) ||
        targetRole === 'Admin' ||
        isAdminSwkUser({ email: target.email, role_name: target.role_name })
      if (targetIsAdmin && !isOwnerSwkUser(ctx.user) && !isAdminSwkUser(ctx.user)) {
        throw forbidden('Only Owner or Admin may create or manage API keys for the Admin account')
      }
      const hardcoded = hardcodedAccountFor(target.email)
      const effectiveTargetPerms: Perms = hardcoded
        ? HARDCODED_ROLE_PERMISSIONS[hardcoded.roleName]
        : (safeJson<Perms>(target.role_permissions, {}) as Perms)
      if (!permissionsWithin(ctx.user.permissions, effectiveTargetPerms)) {
        throw forbidden('You cannot create or manage an API key with more permissions than your own account')
      }
    }
    if (isNew) {
      const k = newApiKey()
      rec.key_hash = k.hash
      rec.prefix = k.prefix
      pendingIssuedApiKeys.set(rec, k.key)
    } else if (old && !ctx.system) {
      rec.key_hash = old.key_hash
      rec.prefix = old.prefix
    }
  },
  afterSave({ rec, isNew, ctx }) {
    if (!isNew) return
    const key = pendingIssuedApiKeys.get(rec)
    if (key !== undefined) {
      pendingIssuedApiKeys.delete(rec)
      issuedApiKeys.set(ctx, key)
      if (ctx.user) issuedApiKeysByUser.set(ctx.user, key)
    }
  },
}
export const attachmentHooks: Hooks = {
  afterSave({ rec }) {
    if (rec.expiry_date) checkEmployeeAndDocumentExpiries(false)
  },
}
export const employeeHooks: Hooks = {
  afterSave({ rec }) {
    if (rec.visa_expiry || rec.eid_expiry || rec.passport_expiry || rec.work_permit_expiry || rec.health_card_expiry) {
      checkEmployeeAndDocumentExpiries(false)
    }
  },
}

// ---------------------------------------------------------------- tasks, tickets, activities
export const taskHooks: Hooks = {
  beforeSave({ rec, old, ctx }) {
    const id = old?.id ?? rec.id
    // HARD RULE: Nobody can assign a task to an Owner or anyone senior to them in the job hierarchy.
    if (!ctx.system && ctx.user && rec.assignee_id && (!old || Number(old.assignee_id) !== Number(rec.assignee_id))) {
      const target = q.get<any>(
        `SELECT u.id, u.email, u.name, u.designation, u.party_id, r.name AS role_name
           FROM users u LEFT JOIN roles r ON r.id = u.role_id
          WHERE u.id = ? AND u.deleted_at IS NULL`,
        Number(rec.assignee_id),
      )
      if (target && !canAssignTaskTo(ctx.user, target)) {
        throw forbidden('You cannot assign tasks to the Owner or anyone senior to you.')
      }
    }
    // links must never loop: follow both links from each chosen task and refuse to come back to this one
    for (const f of ['parent_task_id', 'depends_on_id']) {
      if (!rec[f]) continue
      if (id && Number(rec[f]) === Number(id)) throw bad('A task cannot be linked to itself')
      const seen = new Set<number>(), stack = [Number(rec[f])]
      while (stack.length && seen.size < 200) {
        const cur = stack.pop()!
        if (seen.has(cur)) continue
        seen.add(cur)
        if (id && cur === Number(id)) throw bad('That link would make the tasks wait on each other')
        const r = q.get<any>(`SELECT parent_task_id, depends_on_id FROM tasks WHERE id = ? AND deleted_at IS NULL`, cur)
        if (r?.parent_task_id) stack.push(Number(r.parent_task_id))
        if (r?.depends_on_id) stack.push(Number(r.depends_on_id))
      }
      if (stack.length > 0) throw bad('Task dependency chain exceeds maximum allowed depth (200)')
    }
    // a task is finished only after the task it waits for and all of its sub-tasks
    if (rec.status === 'Done' && old?.status !== 'Done') {
      const dep = rec.depends_on_id ? q.get<any>(`SELECT title, status FROM tasks WHERE id = ? AND deleted_at IS NULL`, rec.depends_on_id) : null
      if (dep && dep.status !== 'Done') throw bad(`Finish "${dep.title}" first: this task waits for it`)
      const open = id ? q.val<number>(`SELECT COUNT(*) FROM tasks WHERE parent_task_id = ? AND status <> 'Done' AND deleted_at IS NULL`, id) ?? 0 : 0
      if (open) throw bad(`Finish its ${open} open sub-task${open === 1 ? '' : 's'} first`)
    }
    if (rec.status === 'Done' && !rec.completed_at) rec.completed_at = nowLocal()
    if (rec.status !== 'Done') rec.completed_at = null
    if (rec.link_entity && rec.link_id && (!rec.link_label || old?.link_id !== rec.link_id)) {
      try { rec.link_label = labelsFor(rec.link_entity, [rec.link_id]).get(rec.link_id) ?? null } catch { /* unknown entity */ }
    }
  },
  afterSave({ rec, old, ctx }) {
    if (rec.assignee_id && rec.assignee_id !== ctx.user?.id && old?.assignee_id !== rec.assignee_id) notify(rec.assignee_id, `Task assigned: ${rec.title}`, rec.due_date ? `Due ${rec.due_date}` : '', rec.link_entity ? `/e/${rec.link_entity}/${rec.link_id}` : '/e/tasks', 'task')
  },
}
const SLA_HOURS: Record<string, number> = { Urgent: 4, High: 8, Medium: 24, Low: 72 }
export const ticketHooks: Hooks = {
  beforeSave({ rec, old }) {
    if (!rec.due_at) rec.due_at = nowLocal(new Date(Date.now() + (SLA_HOURS[rec.priority] ?? 24) * 3600_000))
    if (['Resolved', 'Closed'].includes(rec.status)) { if (!rec.resolved_at) rec.resolved_at = nowLocal(); if (!rec.resolution) throw bad('Enter the resolution / root cause before resolving the ticket') }
    else rec.resolved_at = null
    void old
  },
  afterSave({ rec, old, ctx }) {
    if (rec.assigned_to && rec.assigned_to !== ctx.user?.id && old?.assigned_to !== rec.assigned_to) notify(rec.assigned_to, `Ticket ${rec.ticket_no} assigned`, rec.subject, `/e/tickets/${rec.id}`, 'assignment')
  },
}
export const activityHooks: Hooks = {
  beforeSave({ rec }) {
    if (rec.start_at && rec.end_at) { if (rec.end_at < rec.start_at) throw bad('End is before start'); rec.duration_min = Math.round((momentOf(rec.end_at).getTime() - momentOf(rec.start_at).getTime()) / 60000) }
    if (rec.type === 'Video call' && !rec.video_link) rec.video_link = `https://meet.jit.si/SWK-OS-${crypto.randomBytes(16).toString('hex')}`
  },
}

// ---------------------------------------------------------------- HR
function parseUtcDayMs(isoDate: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate ?? ''))
  if (!m) throw bad('Invalid date format (expected YYYY-MM-DD)')
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  const ms = Date.UTC(y, mo - 1, d)
  const check = new Date(ms)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw bad('Invalid calendar date')
  }
  return ms
}

function weekdays(from: string, to: string, maxSpanDays = 366): number {
  const startMs = parseUtcDayMs(from)
  const endMs = parseUtcDayMs(to)
  if (endMs < startMs) return 0
  const totalDays = Math.floor((endMs - startMs) / 86_400_000) + 1
  if (totalDays > maxSpanDays) throw bad(`Date range cannot exceed ${maxSpanDays} days`)
  const fullWeeks = Math.floor(totalDays / 7)
  const rem = totalDays % 7
  const startDow = new Date(startMs).getUTCDay()
  let extra = 0
  for (let i = 0; i < rem; i++) {
    const dow = (startDow + i) % 7
    if (dow !== 0 && dow !== 6) extra++
  }
  return fullWeeks * 5 + extra
}
export const leaveHooks: Hooks = {
  beforeSave({ rec, old, ctx }) {
    if (rec.to_date < rec.from_date) throw bad('"To" date is before "From" date')
    if (old && old.status !== 'Pending' && !ctx.system) throw bad(`A ${old.status.toLowerCase()} request cannot be edited`)
    rec.days = weekdays(rec.from_date, rec.to_date)
    if (rec.days <= 0) throw bad('The selected period contains no working days')
    const clash = q.get(`SELECT id FROM leave_requests WHERE employee_id = ? AND status IN ('Pending','Approved') AND deleted_at IS NULL AND id <> ? AND from_date <= ? AND to_date >= ?`, rec.employee_id, rec.id ?? 0, rec.to_date, rec.from_date)
    if (clash) throw bad('This overlaps another leave request for the employee')
    if (rec.type === 'Annual') {
      const emp = q.get(`SELECT annual_leave_days FROM employees WHERE id = ?`, rec.employee_id)
      const used = q.val<number>(`SELECT COALESCE(SUM(days),0) FROM leave_requests WHERE employee_id = ? AND type = 'Annual' AND status IN ('Pending','Approved') AND deleted_at IS NULL AND id <> ? AND substr(from_date,1,4) = ?`, rec.employee_id, rec.id ?? 0, rec.from_date.slice(0, 4)) ?? 0
      if (used + rec.days > (emp?.annual_leave_days ?? 30)) throw bad(`Exceeds annual leave entitlement (${emp?.annual_leave_days ?? 30} days; ${used} already booked)`)
    }
  },
  afterSave({ rec, isNew }) {
    if (isNew) {
      const e = q.get(`SELECT name, manager_id FROM employees WHERE id = ?`, rec.employee_id)
      const m = e?.manager_id ? q.get(`SELECT user_id FROM employees WHERE id = ?`, e.manager_id) : null
      const empLabel = e?.name ? ` (${e.name})` : ''
      const title = `Leave request awaiting approval${empLabel}`
      const body = `${rec.type || 'Leave'}: ${rec.from_date} → ${rec.to_date} (${rec.days} day${rec.days === 1 ? '' : 's'})`
      const link = `/e/leave_requests/${rec.id}`
      notify(m?.user_id, title, body, link, 'approval', `leave-req-${rec.id}:mgr`)
      notifyRole('hr', title, body, link, 'approval', `leave-req-${rec.id}:hr`)
      notifyLeadership(title, body, link, 'approval', `leave-req-${rec.id}:lead`)
    }
  },
}
/** Staff ask HR for a letter: HR hears at once, the person hears when it is ready (or why not). */
export const letterHooks: Hooks = {
  beforeSave({ old, ctx }) {
    if (old && old.status !== 'Requested' && !ctx.system) throw bad('HR has answered this request. Ask for a new letter if you need one.')
  },
  afterSave({ rec, old, isNew }) {
    const link = `/e/hr_letters/${rec.id}`
    const person = q.get(`SELECT name, user_id FROM employees WHERE id = ?`, rec.employee_id)
    if (isNew) notifyRole('hr', `${person?.name ?? 'Staff'} asked for a letter`, [rec.letter_type, rec.addressed_to && `for ${rec.addressed_to}`, rec.needed_by && `needed by ${rec.needed_by.split('-').reverse().join('/')}`].filter(Boolean).join(', '), link, 'approval', `hr-letter-${rec.id}`)
    else if (old?.status !== rec.status) notify(person?.user_id, rec.status === 'Ready' ? `Your letter is ready: ${rec.letter_type}` : `HR answered your letter request: ${rec.letter_type}`, rec.hr_note || 'Open the request to see it.', link, 'info', `hr-letter-${rec.id}-${rec.status}`)
  },
}
export const attendanceEventHooks: Hooks = {
  beforeSave({ rec, old, ctx }) { if (!ctx.system) { refuseOwnDay(ctx.user, rec.employee_id); refuseOwnDay(ctx.user, old?.employee_id) } },
}
export const attendanceHooks: Hooks = {
  beforeSave({ rec, old, ctx }) {
    if (!ctx.system) { refuseOwnDay(ctx.user, rec.employee_id); refuseOwnDay(ctx.user, old?.employee_id) }
    const dup = q.get(`SELECT id FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL AND id <> ?`, rec.employee_id, rec.att_date, rec.id ?? 0)
    if (dup) throw bad('Attendance already recorded for this employee on that date')
    if (rec.check_in && rec.check_out) { if (rec.check_out < rec.check_in) throw bad('Check-out is before check-in'); rec.hours = r2((momentOf(rec.check_out).getTime() - momentOf(rec.check_in).getTime()) / 3600000) }
    else rec.hours = 0
  },
}
export const payslipHooks: Hooks = {
  beforeSave({ rec, old, ctx }) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(rec.period)) throw bad('Period must be YYYY-MM')
    if (old && old.status === 'Paid' && !ctx.system) throw bad('A paid payslip cannot be edited')
    const dup = q.get(`SELECT id FROM payslips WHERE employee_id = ? AND period = ? AND deleted_at IS NULL AND id <> ?`, rec.employee_id, rec.period, rec.id ?? 0)
    if (dup) throw bad('A payslip already exists for this employee and period')
    rec.net_pay = r2((rec.basic ?? 0) + (rec.allowances ?? 0) + (rec.overtime ?? 0) - (rec.deductions ?? 0))
    if (rec.net_pay < 0) throw bad('Net pay cannot be negative')
    if (rec.status === 'Paid' && !rec.paid_on) rec.paid_on = todayStr()
  },
}
export function generatePayroll(period: string, ctx: any): { created: number; skipped: number } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw bad('Period must be YYYY-MM')
  return tx(() => {
    const emps = q.all(`SELECT * FROM employees WHERE deleted_at IS NULL AND status IN ('Active','On leave','Probation')`)
    let created = 0, skipped = 0
    const sheet = new Map(attendanceMonth(period).map(r => [r.employeeId, r]))
    for (const e of emps) {
      if (q.get(`SELECT id FROM payslips WHERE employee_id = ? AND period = ? AND deleted_at IS NULL`, e.id, period)) { skipped++; continue }
      const { basic, allowances: allow, gross: grossPay } = grossOf(e)
      // Same figures as the monthly attendance sheet; people outside daily tracking (Owner, Independent) have no deduction.
      const month = sheet.get(Number(e.id))
      const days = month?.deductionDays ?? 0
      const ded = month?.deduction ?? 0
      const netPay = Math.max(0, r2(grossPay - ded))
      const now = new Date().toISOString()
      q.run(`INSERT INTO payslips(employee_id, period, basic, allowances, overtime, deductions, net_pay, unpaid_days, status, version, created_at, updated_at, created_by, updated_by) VALUES (?,?,?,?,?,?,?,?,'Draft',1,?,?,?,?)`,
        e.id, period, Math.round(basic * 100), Math.round(allow * 100), 0, Math.round(ded * 100), Math.round(netPay * 100), days, now, now, ctx.user?.id ?? null, ctx.user?.id ?? null)
      created++
    }
    return { created, skipped }
  })
}

// ---------------------------------------------------------------- purchase orders
const PO_LOCKED_FIELDS = ['vendor_id', 'po_date', 'expected_date', 'currency', 'ex_rate', 'branch_id', 'job_id', 'property_id']
export const poHooks: Hooks = {
  numberDate: r => r.po_date,
  beforeSave({ rec, old, children, ctx }) {
    if (old && ['Ordered', 'Received', 'Cancelled'].includes(old.status) && !ctx.system) {
      if (children.lines) throw bad(`A ${old.status.toLowerCase()} purchase order cannot be edited`)
      if (['Received', 'Cancelled'].includes(old.status)) throw bad(`A ${old.status.toLowerCase()} purchase order cannot be edited`)
      for (const f of PO_LOCKED_FIELDS) {
        if (JSON.stringify(rec[f] ?? null) !== JSON.stringify(old[f] ?? null)) {
          throw bad(`An ${old.status.toLowerCase()} purchase order header cannot be edited`)
        }
      }
    }
    for (const l of children.lines ?? []) {
      l.qty = Number(l.qty ?? 1); l.rate = Number(l.rate ?? 0); l.vat_pct = Number(l.vat_pct ?? 5)
      if (!Number.isFinite(l.qty) || l.qty < 0 || !Number.isFinite(l.rate) || l.rate < 0) throw bad('Purchase order quantity and rate must be finite non-negative numbers')
      if (!Number.isFinite(l.vat_pct) || l.vat_pct < 0 || l.vat_pct > 100) throw bad('Purchase order VAT percentage must be between 0 and 100')
      l.amount = r2(l.qty * l.rate); l.vat_amount = r2(l.amount * l.vat_pct / 100)
    }
    if (old && old.status !== rec.status && ['Ordered', 'Received'].includes(rec.status) && !['Approved', 'Ordered'].includes(old.status) && !ctx.system) throw bad('Approve the purchase order before placing the order')
  },
  afterSave({ rec }) {
    const l = q.all(`SELECT amount, vat_amount FROM po_lines WHERE po_id = ? AND deleted_at IS NULL`, rec.id)
    const s = l.reduce((a, x) => a + (x.amount ?? 0), 0), v = l.reduce((a, x) => a + (x.vat_amount ?? 0), 0)
    q.run(`UPDATE purchase_orders SET subtotal = ?, vat_total = ?, total = ? WHERE id = ?`, s, v, s + v, rec.id)
  },
}

// ---------------------------------------------------------------- currencies
export const currencyHooks: Hooks = {
  beforeSave({ rec, old }) {
    rec.code = String(rec.code ?? '').toUpperCase()
    if (!/^[A-Z]{3}$/.test(rec.code)) throw bad('Currency code must be 3 letters')
    if (rec.code === 'AED') rec.rate = 1
    if (rec.rate !== null && rec.rate !== undefined && rec.rate <= 0) throw bad('Rate must be positive')
    if (rec.rate && (!old || old.rate !== rec.rate)) rec.rate_date = todayStr()
  },
  afterSave({ rec, old, ctx }) {
    if (rec.rate && (!old || old.rate !== rec.rate) && rec.code !== 'AED') {
      const now = new Date().toISOString()
      q.run(`INSERT INTO exchange_rates(currency, rate_date, rate, source, version, created_at, updated_at, created_by, updated_by) VALUES (?,?,?,?,1,?,?,?,?)`, rec.code, todayStr(), rec.rate, 'Manual update', now, now, ctx.user?.id ?? null, ctx.user?.id ?? null)
    }
  },
}
export type { Rec }

