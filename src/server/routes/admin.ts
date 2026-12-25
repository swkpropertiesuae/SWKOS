import { validateDocumentSeal } from '../document-seal'
import type { FastifyInstance } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { db,q,tx,inDemo } from '../db'
import { dirs,config,BACKUP_EXT,isBackupFile } from '../config'
import { publicSettings,setSettings,SETTING_DEFAULTS,SECRET_SETTINGS } from '../settings'
import { audit,getDef,getRecord,createRecord,updateRecord,patchRecord } from '../engine'
import { bad,forbidden,nowIso,safeJson,todayStr,notFound } from '../util'
import { assertSafeHttpUrl,escapeLike,idOf,need,safePublicBaseUrl } from './helpers'
import { assertSafeExternalHost,assertSafeExternalUrl } from '../lib/net-guard'
import { retryOutbox,verifySmtp,smtpConfigured,queueEmail } from '../mailer'
import { consumeIssuedApiKey,generatePayroll,permissionsWithin } from '../domain/misc'
import { destroyUserSessions,loadUser,hashPassword,validatePasswordStrength,signRoleGrant } from '../auth'
import crypto from 'node:crypto'
import { ENTITY_LIST } from '../../shared/entities'
import {
  isOwnerSwkUser,
  isAdminSwkUser,
  canOpenEmployeeRecords,
  canViewEmployeeRecords,
  NON_ELEVATED_ASSIGNABLE_ROLES,
  hardcodedAccountFor,
  isElevatedCanonicalEmail,
  OWNER_EMAILS,
  ADMIN_EMAILS,
  hasWildcardPermission,
  type NonElevatedAssignableRole,
} from '../staff-access'

export default async function (app: FastifyInstance) {
  app.post('/api/workflow-runs/:id/retry',async req=>{
    need(req,'admin','edit')
    const b=z.object({reason:z.string().trim().min(10).max(1000)}).parse(req.body)
    return tx(()=>{
      const id=idOf((req.params as any).id),r=getRecord(getDef('workflow_runs'),id,req.ctx,{children:false})
      if(r.status!=='Failed')throw bad('Only failed internal actions can be retried')
      const payload:any=typeof r.payload==='string'?safeJson(r.payload,{}):r.payload??{}
      const action=payload.rule?.action??''
      if(!['Create follow-up task','Notify user','Queue e-mail to customer contact','Queue e-mail to address','Set field value'].includes(action))throw bad('External outcomes require review and cannot be replayed automatically')
      q.run(`UPDATE workflow_runs SET status='Queued',max_attempts=attempts+3,next_at=?,error=NULL WHERE id=? AND status='Failed'`,nowIso(),id)
      audit(req.ctx,getDef('workflow_runs'),id,'retry_workflow',{reason:b.reason},r._title)
      return {ok:true}
    })
  })
  app.post('/api/workflow-runs/:id/resolve',async req=>{
    need(req,'admin','edit')
    const b=z.object({outcome:z.enum(['Succeeded','Cancelled']),reason:z.string().trim().min(10).max(1000)}).parse(req.body)
    return tx(()=>{
      const id=idOf((req.params as any).id),r=getRecord(getDef('workflow_runs'),id,req.ctx,{children:false})
      if(r.status!=='Needs review')throw bad('Only uncertain runs can be resolved manually')
      q.run(`UPDATE workflow_runs SET status=?,finished_at=? WHERE id=? AND status='Needs review'`,b.outcome,nowIso(),id)
      audit(req.ctx,getDef('workflow_runs'),id,'resolve_workflow',{outcome:b.outcome,reason:b.reason},r._title)
      return {ok:true}
    })
  })

  /** Search service keys are the Admin's alone: others do not even see which ones are set. */
  const settingsFor = (req: any) => Object.fromEntries(Object.entries(publicSettings()).filter(([k]) => !k.startsWith('web_search_') || isAdminSwkUser(req.user)))
  app.get('/api/admin/settings', async (req) => { need(req, 'admin', 'view'); return settingsFor(req) })
  app.put('/api/admin/settings', async (req) => {
    need(req, 'admin', 'edit')
    const patch = { ...(req.body as Record<string, any>) }
    for (const k of SECRET_SETTINGS) if (patch[k] === '********') delete patch[k]
    delete patch.mail_accounts; delete patch.supabase_cursors; delete patch.seeded
    // the access matrix belongs to the Owner alone (/api/owner/rbac)
    delete patch.rbac_role_overrides; delete patch.rbac_user_overrides
    // The office Wi-Fi and place have their own page: this form sends every setting back, so an old tab would undo a new Wi-Fi. The search service keys belong to the Admin alone.
    for (const k of Object.keys(patch)) if (/^office_(wifi|gps)_/.test(k) || (/^web_search_/.test(k) && !isAdminSwkUser(req.user))) delete patch[k]
    const num = ['quote_validity_days', 'min_margin_pct', 'bill_approval_limit', 'payment_approval_limit', 'weight_divisor_air', 'weight_divisor_courier', 'sanctions_review_days', 'free_days_default', 'smtp_port', 'aml_cash_threshold', 'aml_filing_days']
    for (const k of num) if (k in patch && patch[k] !== '') { const v = Number(patch[k]); if (!Number.isFinite(v) || v < 0) throw bad(`${k} must be a non-negative number`); patch[k] = v }
    if ('company_trn' in patch && patch.company_trn && !/^\d{15}$/.test(String(patch.company_trn).replace(/\s/g, ''))) throw bad('A UAE TRN has 15 digits')
    if ('company_trn' in patch) patch.company_trn = String(patch.company_trn ?? '').replace(/\s/g, '')
    for (const [k, opts] of [['compliance_mode', ['enforce', 'advisory']], ['activity_scope_mode', ['off', 'warn', 'block']], ['vat_filing_frequency', ['Quarterly', 'Monthly']], ['rent_cap_mode', ['enforce', 'advisory']]] as const) if (k in patch && !(opts as readonly string[]).includes(patch[k])) throw bad(`${k} must be one of ${opts.join(', ')}`)
    if ('financial_year_end' in patch && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(patch.financial_year_end)) throw bad('Financial year end must be MM-DD, e.g. 12-31')
    if ('marketing_call_hours' in patch && !/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-4]):[0-5]\d$/.test(patch.marketing_call_hours)) throw bad('Write the marketing call hours like 09:00-18:00')
    if ('lock_date' in patch && patch.lock_date && !/^\d{4}-\d{2}-\d{2}$/.test(patch.lock_date)) throw bad('Lock date must be YYYY-MM-DD')
    if ('invoice_no_pattern' in patch) {
      const pat = String(patch.invoice_no_pattern ?? '').trim()
      const tokens = pat.match(/\{[^}]*\}/g) ?? []
      if (!pat || pat.length > 60 || !/^[A-Za-z0-9/\-_.{}:]+$/.test(pat) || !/\{seq:[1-8]\}/.test(pat) || tokens.some(t => !/^\{(prefix|branch|YY|YYYY|MM|DD|seq:[1-8])\}$/.test(t)) || tokens.filter(t => t.startsWith('{seq')).length !== 1) throw bad('Invoice number format must contain one {seq:3}-style counter and may use {prefix} {branch} {YY} {YYYY} {MM} {DD}, for example {branch}/INV{seq:3}')
      patch.invoice_no_pattern = pat
    }
    if ('document_seal' in patch) patch.document_seal = validateDocumentSeal(patch.document_seal)
    if ('document_signature' in patch) patch.document_signature = validateDocumentSeal(patch.document_signature)
    if ('document_seal_default' in patch && typeof patch.document_seal_default !== 'boolean') throw bad('Document seal default must be true or false')
    // SSRF & unsafe-URL guards on outbound integration URLs / SMTP hosts
    const outboundUrlKeys = [
      'supabase_url',
      'ai_base_url',
      'ai_fallback_base_url',
      'ai_fallback2_base_url',
      'einv_endpoint',
      'masked_call_webhook_url',
      'web_search_searxng_url',
    ] as const
    for (const k of outboundUrlKeys) {
      if (k in patch && String(patch[k] ?? '').trim()) {
        const clean = String(patch[k]).trim()
        await assertSafeExternalUrl(clean, { allowHttpInDev: true, label: k })
        patch[k] = clean
      }
    }
    if ('smtp_host' in patch && String(patch.smtp_host ?? '').trim()) {
      const host = String(patch.smtp_host).trim()
      const port = patch.smtp_port ? Number(patch.smtp_port) : 587
      await assertSafeExternalHost(host, { port, label: 'smtp_host' })
      patch.smtp_host = host
    }
    if ('review_request_link' in patch && String(patch.review_request_link ?? '').trim()) {
      patch.review_request_link = assertSafeHttpUrl(patch.review_request_link, 'review_request_link')
    }
    const before = publicSettings()
    setSettings(patch)
    const after = publicSettings()
    const changes: Record<string, [any, any]> = {}
    for (const k of Object.keys(patch)) if (k in SETTING_DEFAULTS && JSON.stringify(before[k]) !== JSON.stringify(after[k])) changes[k] = SECRET_SETTINGS.has(k) ? ['***', '***'] : (k === 'document_seal' || k === 'document_signature') ? [before[k] ? 'Image configured' : 'No image', after[k] ? 'Image configured' : 'No image'] : [before[k], after[k]]
    if (Object.keys(changes).length) audit(req.ctx, getDef('branches'), 0, 'settings', changes, 'Company settings')
    return settingsFor(req)
  })
  app.post('/api/admin/smtp-test', async (req) => { need(req, 'admin', 'edit'); return verifySmtp() })
  app.post('/api/admin/outbox/retry', async (req) => { need(req, 'admin', 'edit'); retryOutbox(); return { ok: true, smtp: smtpConfigured() } })

  // ---- audit viewer
  app.get('/api/admin/audit', async (req) => {
    need(req, 'admin', 'view')
    const s = req.query as any
    const cl: string[] = []; const a: any[] = []
    if (!isOwnerSwkUser(req.user)) {
      cl.push(`entity NOT LIKE 'privacy_fast_track%' AND entity NOT LIKE 'shabib_%'`)
    }
    if (s.entity) { cl.push('entity = ?'); a.push(String(s.entity)) }
    if (s.user) { cl.push(`user_name LIKE ? ESCAPE '\\'`); a.push(`%${escapeLike(String(s.user))}%`) }
    if (s.action) { cl.push('action = ?'); a.push(String(s.action)) }
    if (s.q) { const pat = `%${escapeLike(String(s.q))}%`; cl.push(`(record_label LIKE ? ESCAPE '\\' OR changes LIKE ? ESCAPE '\\')`); a.push(pat, pat) }
    if (s.from) { cl.push('at >= ?'); a.push(String(s.from)) }
    if (s.to) { cl.push('at <= ?'); a.push(String(s.to) + 'T23:59:59') }
    const where = cl.length ? 'WHERE ' + cl.join(' AND ') : ''
    const page = Math.max(1, Number(s.page) || 1), size = Math.min(Number(s.pageSize) || 50, 200)
    const total = q.val<number>(`SELECT COUNT(*) FROM audit_log ${where}`, ...a) ?? 0
    const rows = q.all(`SELECT * FROM audit_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...a, size, (page - 1) * size).map(r => ({ ...r, changes: safeJson(r.changes, null) }))
    return { total, page, pageSize: size, rows }
  })
  app.get('/api/admin/login-events', async (req) => { need(req, 'admin', 'view'); return q.all(`SELECT * FROM login_events ORDER BY id DESC LIMIT 200`) })

  /** Owner / Admin only: the role, module rights and recent use of the user linked to an employee. */
  app.get('/api/admin/employees/:id/access', async (req) => {
    if (!canOpenEmployeeRecords(req.user)) throw forbidden('Only the Owner and the Admin can see staff access.')
    const emp = q.get(`SELECT id, name, email, user_id FROM employees WHERE id = ? AND deleted_at IS NULL`, idOf((req.params as any).id))
    if (!emp) throw notFound('Employee not found')
    const userId = emp.user_id ?? q.val<number>(`SELECT id FROM users WHERE lower(email) = ? AND party_id IS NULL AND deleted_at IS NULL`, String(emp.email || '').toLowerCase())
    if (!userId) return { employee: emp, user: null }
    const u = loadUser(userId)
    const row = q.get(`SELECT active, last_login_at, locked_until, failed_logins, must_change_password, totp_secret IS NOT NULL AS totp FROM users WHERE id = ?`, userId)
    const since = new Date(Date.now() - 30 * 864e5).toISOString()
    return {
      employee: emp,
      user: { id: userId, email: u?.email, role: u?.role_name, permissions: u?.permissions ?? {}, active: !!row?.active, lastLogin: row?.last_login_at, lockedUntil: row?.locked_until, failedLogins: row?.failed_logins ?? 0, mustChangePassword: !!row?.must_change_password, totp: !!row?.totp },
      sessions: q.val<number>(`SELECT COUNT(*) FROM sessions WHERE user_id = ? AND expires_at > ?`, userId, nowIso()) ?? 0,
      logins: q.all(`SELECT at, success, reason, ip, user_agent FROM login_events WHERE user_id = ? ORDER BY id DESC LIMIT 15`, userId),
      usage: q.all(`SELECT entity, action, COUNT(*) AS n FROM audit_log WHERE user_id = ? AND at >= ? GROUP BY entity, action ORDER BY n DESC LIMIT 30`, userId, since),
      recent: q.all(`SELECT at, entity, record_label, action FROM audit_log WHERE user_id = ? ORDER BY id DESC LIMIT 20`, userId),
    }
  })

  // ---- user administration
  /** An administrator with limited rights must not be able to lock out, unlock or strip 2-step verification from a full administrator. */
  const manageUser = (req: any) => {
    need(req, 'admin', 'edit')
    const id = idOf(req.params.id)
    const target = loadUser(id)
    if (isOwnerSwkUser(target) && !isOwnerSwkUser(req.user)) {
      throw bad('Only Owner Shabib Siraj (shabib@swk.properties) has control over the Owner account. Admin (admin@swk.properties) cannot modify or sign out the Owner.')
    }
    if (target?.permissions === '*' && req.user.permissions !== '*') throw bad('Only a full administrator can change another full administrator')
    return id
  }
  const resolveAssignableRole = (roleId?: number, roleName?: string) => {
    const r = roleId
      ? q.get<{ id: number; name: string; permissions: string }>(`SELECT id, name, permissions FROM roles WHERE id = ? AND deleted_at IS NULL`, roleId)
      : q.get<{ id: number; name: string; permissions: string }>(`SELECT id, name, permissions FROM roles WHERE name = ? AND deleted_at IS NULL`, roleName || 'Staff (Attendance & General)')
    if (!r) throw bad('Unknown role')
    const p = safeJson(r.permissions, {})
    if (r.name === 'Owner' || r.name === 'Admin' || r.name === 'Manager' || hasWildcardPermission(p)) {
      throw bad('Elevated roles (Owner, Admin, Manager, or wildcard *) cannot be assigned to staff accounts.')
    }
    if (!(NON_ELEVATED_ASSIGNABLE_ROLES as readonly string[]).includes(r.name)) {
      throw bad(`Only non-elevated staff tiers (${NON_ELEVATED_ASSIGNABLE_ROLES.join(', ')}) can be assigned here.`)
    }
    return r as { id: number; name: NonElevatedAssignableRole; permissions: string }
  }
  app.post('/api/admin/users', async (req, reply) => {
    if (!canOpenEmployeeRecords(req.user)) throw forbidden('Only the Owner and the Admin can provision staff accounts.')
    need(req, 'admin', 'create')
    const b = z.object({
      name: z.string().trim().min(1).max(160),
      email: z.string().trim().email().max(160),
      password: z.string().min(1).max(200),
      role_id: z.number().int().positive().optional(),
      role_name: z.string().trim().min(1).max(80).optional(),
      branch_id: z.number().int().positive().nullable().optional(),
      department_id: z.number().int().positive().nullable().optional(),
      designation: z.string().trim().max(120).optional(),
      phone: z.string().trim().max(40).optional(),
      active: z.boolean().optional(),
      must_change_password: z.boolean().optional(),
    }).parse(req.body ?? {})
    const email = b.email.toLowerCase()
    if (hardcodedAccountFor(email) || isElevatedCanonicalEmail(email) || OWNER_EMAILS.has(email) || ADMIN_EMAILS.has(email)) {
      throw bad('This SWK staff account is hardcoded by company policy.')
    }
    const role = resolveAssignableRole(b.role_id, b.role_name)
    const rec = createRecord(getDef('users'), {
      name: b.name,
      email,
      password: b.password,
      role_id: role.id,
      branch_id: b.branch_id ?? null,
      department_id: b.department_id ?? null,
      designation: b.designation ?? null,
      phone: b.phone ?? null,
      active: b.active ?? true,
      must_change_password: b.must_change_password ?? false,
    }, req.ctx)
    const sig = signRoleGrant(rec.id, email, role.name)
    q.run(`UPDATE users SET role_grant_sig = ?, role_granted_by = ? WHERE id = ?`, sig, req.user!.id, rec.id)
    return reply.status(201).send({ record: rec, user: loadUser(rec.id) })
  })
  app.put('/api/admin/users/:id', async (req) => {
    if (!canOpenEmployeeRecords(req.user)) throw forbidden('Only the Owner and the Admin can update staff roles.')
    const id = manageUser(req)
    const existing = q.get<{ id: number; email: string; party_id: number | null }>(`SELECT id, email, party_id FROM users WHERE id = ? AND deleted_at IS NULL`, id)
    if (!existing) throw notFound('User not found')
    if (existing.party_id) throw bad('Customer portal accounts cannot be modified here')
    const existingEmail = String(existing.email || '').trim().toLowerCase()
    if (hardcodedAccountFor(existingEmail) || isElevatedCanonicalEmail(existingEmail) || OWNER_EMAILS.has(existingEmail) || ADMIN_EMAILS.has(existingEmail)) {
      throw bad('The role of this hardcoded SWK staff account is fixed by company policy.')
    }
    const b = z.object({
      name: z.string().trim().min(1).max(160).optional(),
      role_id: z.number().int().positive().optional(),
      role_name: z.string().trim().min(1).max(80).optional(),
      branch_id: z.number().int().positive().nullable().optional(),
      department_id: z.number().int().positive().nullable().optional(),
      designation: z.string().trim().max(120).optional(),
      phone: z.string().trim().max(40).optional(),
      active: z.boolean().optional(),
    }).parse(req.body ?? {})
    const patch: Record<string, any> = {}
    for (const k of ['name', 'branch_id', 'department_id', 'designation', 'phone', 'active'] as const) {
      if (b[k] !== undefined) patch[k] = b[k]
    }
    let resolvedRole: { id: number; name: NonElevatedAssignableRole } | null = null
    if (b.role_id !== undefined || b.role_name !== undefined) {
      resolvedRole = resolveAssignableRole(b.role_id, b.role_name)
      patch.role_id = resolvedRole.id
    }
    const rec = updateRecord(getDef('users'), id, patch, req.ctx)
    if (resolvedRole) {
      const sig = signRoleGrant(id, existing.email, resolvedRole.name)
      q.run(`UPDATE users SET role_grant_sig = ?, role_granted_by = ? WHERE id = ?`, sig, req.user!.id, id)
    }
    return { record: rec, user: loadUser(id) }
  })
  app.post('/api/admin/users/:id/unlock', async (req) => { const id = manageUser(req); q.run(`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?`, id); audit(req.ctx, getDef('users'), id, 'unlock', null, ''); return { ok: true } })
  app.post('/api/admin/users/:id/reset-2fa', async (req) => { const id = manageUser(req); q.run(`UPDATE users SET totp_secret = NULL, last_totp_step = NULL WHERE id = ?`, id); audit(req.ctx, getDef('users'), id, 'reset-2fa', null, ''); return { ok: true } })
  app.post('/api/admin/users/:id/sign-out', async (req) => { const id = manageUser(req); destroyUserSessions(id); audit(req.ctx, getDef('users'), id, 'force-signout', null, ''); return { ok: true } })

  // ---- Invitations and password recovery: one-time link, stored hashed, never reveals whether an address exists
  const sha = (t: string) => crypto.createHash('sha256').update(t).digest('hex')
  function sendLink(user: { id: number; email: string; name: string }, kind: 'invite' | 'reset') {
    const token = crypto.randomBytes(24).toString('hex')
    const hours = kind === 'invite' ? 72 : 1
    q.run(`UPDATE user_invites SET used_at = ? WHERE user_id = ? AND kind IN ('invite', 'reset') AND used_at IS NULL`, nowIso(), user.id)
    q.run(`INSERT INTO user_invites (user_id, token_hash, kind, expires_at, created_at) VALUES (?,?,?,?,?)`, user.id, sha(token), kind, new Date(Date.now() + hours * 3600_000).toISOString(), nowIso())
    const link = `${safePublicBaseUrl()}/accept-invite?token=${token}`
    queueEmail({ to: user.email, userId: user.id, subject: kind === 'invite' ? 'You have been invited to SWK OS' : 'Reset your SWK OS password', body: `Hello ${user.name},\n\n${kind === 'invite' ? 'Set your password to start using SWK OS' : 'Choose a new password'}: ${link}\n\nThis link works once and expires in ${hours} hour${hours > 1 ? 's' : ''}. If you did not expect it, ignore this email.` })
    return link
  }
  app.post('/api/admin/users/:id/invite', async (req) => {
    const id = manageUser(req)
    const u = loadUser(id)
    if (!u?.email) throw bad('This user has no email address')
    const link = sendLink({ id, email: u.email, name: u.name }, 'invite')
    audit(req.ctx, getDef('users'), id, 'invite', null, u.email)
    // Owner only: the one-time link is returned so it can be passed on by hand (e.g. when the staff mailbox is not set up yet).
    return isOwnerSwkUser(req.user) ? { ok: true, emailed: smtpConfigured(), link } : { ok: true, emailed: smtpConfigured() }
  })
  app.post('/api/public/invite/forgot', { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } }, async (req) => {
    const email = String(z.object({ email: z.string().email().max(160) }).parse(req.body).email).trim().toLowerCase()
    const staffMatch = hardcodedAccountFor(email)
    const candidates = staffMatch ? [email, staffMatch.email.toLowerCase(), ...staffMatch.aliases.map(a => a.toLowerCase())] : [email]
    let u: any
    for (const cand of new Set(candidates)) {
      u = q.get(`SELECT id, name, email FROM users WHERE lower(email) = ? AND deleted_at IS NULL AND active = 1 AND party_id IS NULL`, cand)
      if (u) break
    }
    // Always answer identically so the endpoint cannot be used to enumerate accounts, even if link delivery is misconfigured.
    if (u) { try { sendLink({ id: u.id, email: u.email, name: u.name }, 'reset') } catch (e) { req.log.error({ err: e }, 'password reset link could not be generated') } }
    return { ok: true }
  })
  app.post('/api/public/invite/accept', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } }, async (req) => {
    const b = z.object({ token: z.string().min(20).max(100), password: z.string().max(200) }).parse(req.body)
    validatePasswordStrength(b.password)
    const now = nowIso()
    const pwHash = hashPassword(b.password)
    tx(() => {
      const inv = q.get<{ id: number; user_id: number }>(
        `SELECT ui.id, ui.user_id
         FROM user_invites ui
         JOIN users u ON u.id = ui.user_id
         WHERE ui.token_hash = ?
           AND ui.kind IN ('invite', 'reset')
           AND ui.used_at IS NULL
           AND ui.expires_at > ?
           AND u.active = 1
           AND u.deleted_at IS NULL`,
        sha(b.token),
        now,
      )
      if (!inv) throw bad('This link is invalid or has expired. Ask for a new one.')
      const claimed = q.run(
        `UPDATE user_invites SET used_at = ? WHERE id = ? AND kind IN ('invite', 'reset') AND used_at IS NULL AND expires_at > ?`,
        now,
        inv.id,
        now,
      )
      if (Number((claimed as any)?.changes ?? 0) !== 1) {
        throw bad('This link is invalid or has expired. Ask for a new one.')
      }
      const updated = q.run(
        `UPDATE users SET password_hash = ?, must_change_password = 0, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ? AND active = 1 AND deleted_at IS NULL`,
        pwHash,
        now,
        inv.user_id,
      )
      if (Number((updated as any)?.changes ?? 0) !== 1) {
        throw bad('Account is no longer active.')
      }
      destroyUserSessions(inv.user_id)
    })
    return { ok: true }
  })

  // ---- API keys: show the key once at creation
  app.post('/api/admin/api-keys', async (req) => {
    need(req, 'admin', 'create')
    const raw = (req.body ?? {}) as Record<string, any>
    const targetUserId = idOf(raw.user_id)
    const target = loadUser(targetUserId)
    if (!target || target.party_id) throw bad('API keys can only act as an active staff account')
    if (isOwnerSwkUser(target) && !isOwnerSwkUser(req.user)) {
      throw forbidden('Only Owner Shabib Siraj can issue an API key acting as the Owner account.')
    }
    if (req.user!.permissions !== '*' && !permissionsWithin(req.user!.permissions, target.permissions)) {
      throw forbidden('You cannot issue an API key with broader privileges than your own account.')
    }
    const rec = createRecord(getDef('api_keys'), raw, req.ctx)
    const key = consumeIssuedApiKey(req.ctx)
    return { record: rec, key }
  })

  // ---- roles (permission matrix is edited through the generic API; this lists modules)
  app.get('/api/admin/roles', async (req) => {
    need(req, 'admin', 'view')
    return q.all(`SELECT r.id, r.name, r.description, r.is_system, r.permissions, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id AND u.deleted_at IS NULL) AS users FROM roles r WHERE r.deleted_at IS NULL ORDER BY r.id`).map(r => ({ ...r, permissions: safeJson(r.permissions, {}) }))
  })

  // ---- HR payroll generation
  app.post('/api/hr/payroll/generate', async (req) => {
    need(req, 'hr', 'create')
    if (!canViewEmployeeRecords(req.user)) throw forbidden('Payroll generation is restricted to Owner, Admin, Operations Manager, and HR.')
    const { period } = z.object({ period: z.string() }).parse(req.body)
    return generatePayroll(period, req.ctx)
  })
  app.post('/api/hr/leave/:id/:action', async (req) => {
    need(req, 'hr', 'approve')
    const p = req.params as any
    if (!['approve', 'reject', 'cancel'].includes(p.action)) throw bad('Unknown action')
    const def = getDef('leave_requests')
    const status = p.action === 'approve' ? 'Approved' : p.action === 'reject' ? 'Rejected' : 'Cancelled'
    const r = getRecord(def, idOf(p.id), req.ctx, { children: false })
    if (r.status !== 'Pending' && !(p.action === 'cancel' && r.status === 'Approved')) throw bad(`A ${r.status.toLowerCase()} request cannot be ${status.toLowerCase()}`)
    return patchRecord(def, r.id, { status, approver_id: req.user!.id }, req.ctx)
  })
  app.post('/api/hr/letters/:id/:action', async (req) => {
    need(req, 'hr', 'approve')
    const p = req.params as any
    if (!['ready', 'decline'].includes(p.action)) throw bad('Unknown action')
    const { note } = z.object({ note: z.string().trim().max(1000).default('') }).parse(req.body ?? {})
    if (p.action === 'decline' && !note) throw bad('Write why, so the person knows what to do')
    const def = getDef('hr_letters')
    const r = getRecord(def, idOf(p.id), req.ctx, { children: false })
    if (r.status !== 'Requested') throw bad('This request is already answered')
    return patchRecord(def, r.id, { status: p.action === 'ready' ? 'Ready' : 'Declined', hr_note: note }, req.ctx)
  })
  app.post('/api/hr/attendance/clock', async (req) => {
    // Legacy direct clock-in bypasses Office Reception QR / Wi-Fi / GPS verification; restricted strictly to Owner/Admin manual override.
    if (!canOpenEmployeeRecords(req.user)) {
      throw forbidden('Direct attendance clock-in is restricted to Owner/Admin manual override. Please use Office Reception QR check-in.')
    }
    need(req, 'hr', 'approve')
    const b = z.object({ employee_id: z.number().int().positive().optional(), reason: z.string().trim().max(400).optional() }).parse(req.body ?? {})
    const emp = b.employee_id
      ? q.get(`SELECT id FROM employees WHERE id = ? AND deleted_at IS NULL`, b.employee_id)
      : q.get(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL`, req.user!.id)
    if (!emp) throw bad('Employee record not found')
    const today = todayStr(), now = new Date().toLocaleString('sv-SE', { timeZone: config.timezone }).slice(0, 16).replace(' ', 'T')
    const row = q.get(`SELECT id, check_in, check_out FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL`, emp.id, today)
    const note = b.reason ? `Manual override (${req.user!.name}): ${b.reason}` : `Manual override by ${req.user!.name}`
    if (!row) {
      createRecord(getDef('attendance'), { employee_id: emp.id, att_date: today, check_in: now, status: 'Present', checkin_mode: 'Manager Override', note }, req.ctx)
      return { action: 'in', at: now }
    }
    if (row.check_out) throw bad('Already clocked out today')
    patchRecord(getDef('attendance'), row.id, { check_out: now, note }, req.ctx)
    return { action: 'out', at: now }
  })

  // ---- system info, stats and backups
  const requireBackupOwnerOrAdmin = (req: any) => {
    if (req.user?.party_id || (!isOwnerSwkUser(req.user) && !isAdminSwkUser(req.user))) {
      throw forbidden('Production backups and Master Excel exports are restricted to Owner and Admin.')
    }
    if (inDemo()) throw forbidden('Production Excel exports and backups cannot be accessed from the demo workspace')
  }
  const resolveContainedBackupPath = (rawName: string): { name: string; fullPath: string } | null => {
    const name = path.basename(rawName)
    if (!name || rawName !== name || !/^[A-Za-z0-9._-]+$/.test(name)) return null
    const root = path.resolve(dirs.backups)
    const candidate = path.resolve(root, name)
    if (!candidate.startsWith(root + path.sep) || !fs.existsSync(candidate)) return null
    try {
      const realRoot = fs.realpathSync(root)
      const realFile = fs.realpathSync(candidate)
      if (!realFile.startsWith(realRoot + path.sep)) return null
      return { name, fullPath: realFile }
    } catch {
      return null
    }
  }

  app.get('/api/admin/system', async (req) => {
    need(req, 'admin', 'view')
    const counts: Record<string, number> = {}
    for (const e of ENTITY_LIST) if (!e.child) counts[e.key] = q.val<number>(`SELECT COUNT(*) FROM "${e.key}" WHERE deleted_at IS NULL`) ?? 0
    const size = fs.existsSync(dirs.db) ? fs.statSync(dirs.db).size : 0
    let upl = 0; const walk = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else upl += fs.statSync(p).size } }
    if (fs.existsSync(dirs.uploads)) walk(dirs.uploads)
    return { version: '1.0.0', node: process.version, env: config.env, timezone: config.timezone, db_bytes: size, upload_bytes: upl, smtp: smtpConfigured(), counts, uptime_s: Math.round(process.uptime()) }
  })
  app.get('/api/admin/backups', async (req) => {
    need(req, 'admin', 'view')
    requireBackupOwnerOrAdmin(req)
    return fs.readdirSync(dirs.backups).filter(isBackupFile).sort().reverse().map(f => ({ name: f, bytes: fs.statSync(path.join(dirs.backups, f)).size, at: fs.statSync(path.join(dirs.backups, f)).mtime.toISOString() }))
  })
  app.post('/api/admin/backups', async (req) => {
    need(req, 'admin', 'edit')
    requireBackupOwnerOrAdmin(req)
    const name = `swk-${nowIso().replace(/[:.]/g, '-').slice(0, 19)}${BACKUP_EXT}`
    await db.backup(path.join(dirs.backups, name))
    audit(req.ctx, getDef('branches'), 0, 'backup', { file: [null, name] }, name)
    return { name }
  })
  app.get('/api/admin/backups/:name', async (req, reply) => {
    need(req, 'admin', 'export')
    if (inDemo()) throw forbidden('Production backups cannot be downloaded from the demo workspace')
    // Raw DB backup contains Owner-only privacy_fast_track_* tables & credential hashes; restrict strictly to Owner.
    if (!isOwnerSwkUser(req.user)) {
      throw forbidden('Raw database backup downloads are restricted exclusively to Owner Shabib Siraj.')
    }
    const rawName = String((req.params as any).name ?? '')
    const resolved = resolveContainedBackupPath(rawName)
    if (!resolved || !isBackupFile(resolved.name)) throw notFound('Backup not found')
    reply
      .header('content-type', 'application/octet-stream')
      .header('x-content-type-options', 'nosniff')
      .header('content-disposition', `attachment; filename="${resolved.name}"`)
    return reply.send(fs.createReadStream(resolved.fullPath))
  })

  // ---- Master All-Data Excel Workbook (.xlsx) & Automated Daily Full Backups (Owner / Admin only)
  app.get('/api/admin/excel/master.xlsx', async (req, reply) => {
    need(req, 'admin', 'export')
    requireBackupOwnerOrAdmin(req)
    const { buildMasterExcelWorkbook } = await import('../domain/excel-backup')
    const out = buildMasterExcelWorkbook({ includeOwnerPrivate: isOwnerSwkUser(req.user) })
    audit(req.ctx, getDef('branches'), 0, 'excel_export', { sheets: [null, out.sheetCount], rows: [null, out.totalRows] }, out.filename)
    reply
      .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('x-content-type-options', 'nosniff')
      .header('content-disposition', `attachment; filename="${out.filename}"`)
    return reply.send(out.buffer)
  })

  app.get('/api/admin/backups/full', async (req) => {
    need(req, 'admin', 'view')
    requireBackupOwnerOrAdmin(req)
    const { listFullBackups } = await import('../domain/excel-backup')
    return listFullBackups()
  })

  app.post('/api/admin/backups/full', async (req) => {
    need(req, 'admin', 'edit')
    requireBackupOwnerOrAdmin(req)
    const { runDailyFullBackup } = await import('../domain/excel-backup')
    const status = await runDailyFullBackup('manual')
    audit(req.ctx, getDef('branches'), 0, 'full_backup', { db: [null, status.db_file], excel: [null, status.excel_file] }, status.excel_file || 'full-backup')
    return status
  })

  app.get('/api/admin/backups/excel/:name', async (req, reply) => {
    need(req, 'admin', 'export')
    requireBackupOwnerOrAdmin(req)
    const { isExcelBackupFile } = await import('../domain/excel-backup')
    const rawName = String((req.params as any).name ?? '')
    const resolved = resolveContainedBackupPath(rawName)
    if (!resolved || !isExcelBackupFile(resolved.name)) throw notFound('Excel backup not found')
    reply
      .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('x-content-type-options', 'nosniff')
      .header('content-disposition', `attachment; filename="${resolved.name}"`)
    return reply.send(fs.createReadStream(resolved.fullPath))
  })

  // ---- business data: clear customers, jobs and money records, and load the SWK OS starter set
  app.get('/api/admin/business-data', async (req) => {
    need(req, 'admin', 'view')
    const { businessDataSummary, starterLoaded } = await import('../domain/business-data')
    return { ...businessDataSummary(), starter_loaded: starterLoaded(), confirm_phrase: RESET_PHRASE }
  })
  app.post('/api/admin/business-data/reset', async (req) => {
    need(req, 'admin', 'delete')
    const b = z.object({ confirm: z.string(), load_starter: z.boolean().default(false) }).parse(req.body ?? {})
    if (b.confirm !== RESET_PHRASE) throw bad(`Type ${RESET_PHRASE} exactly to confirm`)
    const { resetBusinessData, loadSwkStarterData, declineStarter, clearStarterDeclined } = await import('../domain/business-data')
    const r = await resetBusinessData(req.ctx)
    let starter: any = null
    if (b.load_starter) { clearStarterDeclined(); starter = await loadSwkStarterData(req.ctx) } else declineStarter()
    return { ...r, starter }
  })
  app.post('/api/admin/business-data/load-starter', async (req) => {
    need(req, 'admin', 'create')
    const { loadSwkStarterData } = await import('../domain/business-data')
    const r = await loadSwkStarterData(req.ctx)
    if (!r.loaded) throw bad(r.reason === 'already loaded' || r.reason === 'customer already exists' ? 'The SWK OS starter data is already in this workspace.' : `SWK OS starter data was not loaded (${r.reason}).`)
    return r
  })
}
const RESET_PHRASE = 'DELETE ALL BUSINESS DATA'

