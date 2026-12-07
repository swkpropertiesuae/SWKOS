import crypto from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import QRCode from 'qrcode'
import { z } from 'zod'
import { DEMO_PREFIX } from '../app'
import { attemptLogin, createSession, destroySessionByHash, loadUser } from '../auth'
import { config } from '../config'
import { getDemoDb } from '../demo/workspace'
import { inDemo, q, runInDb } from '../db'
import { persistUpload } from '../integrations/storage'
import { getSetting, setSettings } from '../settings'
import { bad, HttpError, nowIso } from '../util'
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
import { PIPELINE_12_STAGES, legacyStageFor12, resolveStage12Code } from '../../shared/swk-pipeline'
import { isFullAccessSwkUser, isOwnerSwkUser, isRestrictedStaffUser } from '../../shared/swk-staff-access'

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
  const r = String(u.role_name || '').toLowerCase()
  if (r.includes('admin')) return 'OFFICE_ADMIN'
  if (r.includes('manager') || r.includes('operations')) return 'OPERATIONS_MANAGER'
  if (r.includes('hr')) return 'HR_MANAGER'
  if (r.includes('market')) return 'MARKETING'
  if (r.includes('coord')) return 'COORDINATOR'
  return 'ADVISOR'
}

function formatNativeUser(u: any) {
  const emp = q.get<{ emp_no?: string; designation?: string; phone?: string; department_id?: number }>(
    `SELECT emp_no, designation, phone, department_id FROM employees WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
    u.id,
  )
  const deptId = emp?.department_id ?? u.department_id
  const dept = deptId
    ? q.val<string>(`SELECT name FROM departments WHERE id = ?`, deptId)
    : null
  const isOwner = isOwnerSwkUser(u)
  const role = mapNativeRole({ email: u.email, role_name: u.role_name, is_owner: isOwner })
  const avatar = u.photo_stored ? `/api/auth/photo/${u.id}` : null
  return {
    id: String(u.id),
    empCode: emp?.emp_no || `SWK-${String(u.id).padStart(3, '0')}`,
    name: u.name || u.email,
    email: u.email || '',
    phone: emp?.phone || u.phone || SWK_COMPANY_PHONE,
    role,
    designation: emp?.designation || u.designation || (isOwner ? 'Managing Director' : 'Property Advisor'),
    department: dept || 'Real Estate Brokerage',
    avatarUrl: avatar,
    portraitUrl: avatar,
    initials: initialsOf(u.name || u.email),
    isOwner,
  }
}

function capabilitiesFor(u: any) {
  const full = isFullAccessSwkUser(u)
  return {
    pipelineScope: full ? 'ALL' : 'OWN',
    canViewFieldGpsAll: full,
    canApprove: isOwnerSwkUser(u) || full,
  }
}

function maskPhone(raw: string | null | undefined): string {
  const s = String(raw || '').trim()
  if (s.length <= 4) return s || '—'
  return `${s.slice(0, 4)}••••${s.slice(-2)}`
}

function readJsonStore<T>(key: string, fallback: T): T {
  const raw = getSetting(key)
  if (!raw) return fallback
  try {
    return typeof raw === 'string' ? (JSON.parse(raw) as T) : (raw as T)
  } catch {
    return fallback
  }
}

function writeJsonStore(key: string, val: unknown) {
  setSettings({ [key]: JSON.stringify(val) })
}

function ensureStaff(req: any) {
  const u = req.user
  if (!u) throw new HttpError(401, 'Please sign in')
  if (u.party_id) throw new HttpError(403, 'Staff account required')
  return u
}

export default async function mobileV1Routes(app: FastifyInstance) {
  /* ------------------------------------------------------------------ Auth */

  app.post('/api/v1/auth/login', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const b = z.object({
      email: z.string().min(3).max(200),
      password: z.string().min(1).max(200),
      totp: z.string().max(10).optional(),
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
      const sess = createSession(user.id, req.ip, String(req.headers['user-agent'] || 'SWK-Mobile-Native'), null)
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

  /* ------------------------------------------------------------------ Dashboard Overview */

  app.get('/api/v1/dashboard/overview', async (req) => {
    const u = ensureStaff(req)
    const full = isFullAccessSwkUser(u)
    const today = dubaiToday()
    const myEmpId = q.val<number>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`, u.id)

    const deals = full
      ? q.all<any>(`SELECT * FROM jobs WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 300`)
      : q.all<any>(`SELECT * FROM jobs WHERE deleted_at IS NULL AND (agent_id = ? OR owner_id = ? OR created_by = ?) ORDER BY updated_at DESC LIMIT 200`, u.id, u.id, u.id)

    const activeDeals = deals.filter(d => !['Cancelled', 'Lost'].includes(String(d.job_status || '')))
    const loanBookAed = activeDeals.reduce((s, d) => s + Number(d.deal_value || d.total_revenue || 0), 0)
    const expectedDsaAed = activeDeals.reduce((s, d) => s + Number(d.commission_amount || d.profit || 0), 0)

    const stageCounts = PIPELINE_12_STAGES.map(st => {
      const matching = activeDeals.filter(d => resolveStage12Code(d.stage_12, d.operational_status, d.job_status) === st.code)
      return {
        code: st.code,
        order: st.step,
        label: st.label,
        shortLabel: st.shortLabel,
        count: matching.length,
        loanVolumeAed: matching.reduce((s, d) => s + Number(d.deal_value || 0), 0),
        accentHex: st.color,
      }
    })

    const leads = full
      ? q.all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`)
      : q.all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?) ORDER BY created_at DESC LIMIT 120`, u.id, u.id)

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

    const checkedInEmpIds = new Set<number>(
      q.all<{ employee_id: number }>(`SELECT DISTINCT employee_id FROM attendance WHERE att_date = ? AND check_in IS NOT NULL AND deleted_at IS NULL`, today).map(r => Number(r.employee_id)),
    )
    const empByUserId = new Map<number, any>()
    for (const e of q.all<any>(`SELECT id, user_id, designation FROM employees WHERE deleted_at IS NULL`)) {
      if (e.user_id) empByUserId.set(Number(e.user_id), e)
    }

    const teamTaskSummary = staffUsers.map(su => {
      const uid = String(su.id)
      const uTasks = mappedTasks.filter(t => t.assigned_to === uid)
      const emp = empByUserId.get(Number(su.id))
      return {
        userId: uid,
        name: su.name || su.email,
        designation: emp?.designation || su.designation || 'Property Advisor',
        avatarUrl: su.photo_stored ? `/api/auth/photo/${su.id}` : null,
        initials: initialsOf(su.name || su.email),
        openCount: uTasks.filter(t => t.status !== 'Done').length,
        criticalCount: uTasks.filter(t => t.status !== 'Done' && (t.priority === 'Critical' || t.due_date < today)).length,
        doneCount: uTasks.filter(t => t.status === 'Done').length,
        checkedInToday: emp ? checkedInEmpIds.has(Number(emp.id)) : false,
      }
    })

    const activeFieldVisitsCount = q.val<number>(
      `SELECT COUNT(*) FROM field_sessions WHERE deleted_at IS NULL AND status IN ('Active', 'ACTIVE', 'SOS')`,
    ) ?? 0

    const pendingApprovals = listUnifiedApprovals(u).filter(a => a.status === 'PENDING' || a.status === 'OWNER_1_APPROVED')

    const notifs = q.all<any>(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
      u.id,
    ).map(n => ({
      id: String(n.id),
      severity: (n.kind === 'error' || n.kind === 'critical' ? 'critical' : n.kind === 'warning' ? 'warning' : 'info') as 'info' | 'warning' | 'critical',
      title: String(n.title || 'Alert'),
      body: String(n.body || ''),
      href: String(n.link || '/home'),
      is_read: Boolean(n.read_at),
      created_at: String(n.created_at || nowIso()),
    }))

    const upcomingViewings = q.all<any>(
      full
        ? `SELECT id, viewing_no, property_title, scheduled_at, meeting_point, status FROM viewings WHERE deleted_at IS NULL AND scheduled_at >= ? ORDER BY scheduled_at ASC LIMIT 12`
        : `SELECT id, viewing_no, property_title, scheduled_at, meeting_point, status FROM viewings WHERE deleted_at IS NULL AND scheduled_at >= ? AND (agent_id = ? OR created_by = ?) ORDER BY scheduled_at ASC LIMIT 12`,
      ...(full ? [today] : [today, myEmpId ?? u.id, u.id]),
    ).map(v => ({
      id: `v-${v.id}`,
      title: String(v.property_title || v.viewing_no || `Property Viewing #${v.id}`).slice(0, 80),
      starts_at: String(v.scheduled_at || nowIso()),
      event_kind: 'VIEWING',
      location: String(v.meeting_point || 'Dubai, UAE'),
    }))

    return {
      user: formatNativeUser(u),
      todayDubai: today,
      kpis: {
        loanBookAed,
        expectedDsaAed,
        activeCasesCount: activeDeals.length,
        totalLeadsCount: leads.length,
        todayEnquiriesCount,
        checkedInCount: teamTaskSummary.filter(m => m.checkedInToday).length,
        totalStaffCount: teamTaskSummary.length,
        activeFieldVisitsCount,
        pendingApprovalsCount: pendingApprovals.length,
        eibor3m: 4.18,
      },
      stageCounts,
      myTasks,
      teamTasks: full ? mappedTasks : myTasks,
      teamTaskSummary,
      assignedClients: leads.slice(0, 20).map(l => ({
        id: String(l.id),
        referenceCode: l.lead_no || `SWK-${l.id}`,
        contactName: l.contact_name || l.company || 'Client',
        phoneDisplay: isRestrictedStaffUser(u) ? maskPhone(l.phone) : String(l.phone || '—'),
        sourceChannel: l.source || 'Direct',
        propertyPriceAed: Number(l.est_value || 0),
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

  /* ------------------------------------------------------------------ 12-Stage Deals Pipeline */

  function mapDealToCase(d: any, u: any) {
    const party = d.client_id ? q.get<any>(`SELECT name, phone, email FROM parties WHERE id = ?`, d.client_id) : null
    const prop = d.property_id ? q.get<any>(`SELECT title, project_name, community_ref, developer_ref FROM properties WHERE id = ?`, d.property_id) : null
    const stageCode = resolveStage12Code(d.stage_12, d.operational_status, d.job_status)
    const price = Number(d.deal_value || d.total_revenue || 0)
    const comm = Number(d.commission_amount || d.profit || 0)
    return {
      id: String(d.id),
      case_code: d.job_no || `SWK-DEAL-${d.id}`,
      borrower_name: party?.name || d.deal_name || `Deal #${d.id}`,
      borrower_phone: isRestrictedStaffUser(u) ? maskPhone(party?.phone) : String(party?.phone || ''),
      borrower_email: isRestrictedStaffUser(u) ? '' : String(party?.email || ''),
      nationality: 'UAE',
      residency_status: d.department_division || 'Dubai Real Estate',
      borrower_profile: d.deal_type || 'Sale',
      mortgage_type: d.buyer_finance_type || 'Cash / Mortgage',
      stage_code: stageCode,
      emirate: 'Dubai',
      community: prop?.community_ref || 'Dubai',
      project_name: prop?.project_name || prop?.title || d.deal_name || 'Dubai Property',
      developer: prop?.developer_ref || d.external_agency_name || 'SWK Direct',
      property_price_aed: price,
      requested_loan_aed: comm || Math.round(price * 0.02),
      monthly_income_aed: 0,
      ltv_pct: Number(d.commission_pct || 2),
      dbr_pct: 0,
      advisor_id: String(d.agent_id || d.owner_id || d.created_by || u.id),
      next_action: d.notes || '',
      updated_at: String(d.updated_at || nowIso()),
      created_at: String(d.created_at || nowIso()),
      stage_evidence_log: [],
      bank_submissions: [],
      case_documents: [],
    }
  }

  app.get('/api/v1/pipeline/cases', async (req) => {
    const u = ensureStaff(req)
    const full = isFullAccessSwkUser(u)
    const rows = full
      ? q.all<any>(`SELECT * FROM jobs WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 200`)
      : q.all<any>(`SELECT * FROM jobs WHERE deleted_at IS NULL AND (agent_id = ? OR owner_id = ? OR created_by = ?) ORDER BY updated_at DESC LIMIT 150`, u.id, u.id, u.id)
    return { cases: rows.map(r => mapDealToCase(r, u)), stages: PIPELINE_12_STAGES }
  })

  app.get('/api/v1/pipeline/cases/:id', async (req) => {
    const u = ensureStaff(req)
    const id = Number((req.params as any).id)
    if (!Number.isFinite(id)) throw bad('Invalid deal ID')
    const d = q.get<any>(`SELECT * FROM jobs WHERE id = ? AND deleted_at IS NULL`, id)
    if (!d) throw new HttpError(404, 'Deal not found')
    if (!isFullAccessSwkUser(u) && Number(d.agent_id) !== u.id && Number(d.owner_id) !== u.id && Number(d.created_by) !== u.id) {
      throw new HttpError(403, 'Not assigned to this deal')
    }
    return { case: mapDealToCase(d, u) }
  })

  app.post('/api/v1/pipeline/cases/:id/advance', async (req) => {
    const u = ensureStaff(req)
    const id = Number((req.params as any).id)
    const b = z.object({
      toStage: z.string().min(2).max(40).optional(),
      stageCode: z.string().min(2).max(40).optional(),
      evidence: z.string().max(1000).optional(),
    }).parse(req.body || {})
    const d = q.get<any>(`SELECT * FROM jobs WHERE id = ? AND deleted_at IS NULL`, id)
    if (!d) throw new HttpError(404, 'Deal not found')
    if (!isFullAccessSwkUser(u) && Number(d.agent_id) !== u.id && Number(d.owner_id) !== u.id && Number(d.created_by) !== u.id) {
      throw new HttpError(403, 'Not assigned to this deal')
    }
    const target = b.toStage || b.stageCode || resolveStage12Code(d.stage_12, d.operational_status, d.job_status)
    const legacy = legacyStageFor12(target)
    const nextNotes = b.evidence ? `${d.notes ? d.notes + '\n' : ''}[${dubaiToday()} · ${u.name}] ${target}: ${b.evidence}` : d.notes
    q.run(
      `UPDATE jobs SET stage_12 = ?, operational_status = ?, notes = ?, updated_at = ? WHERE id = ?`,
      target,
      legacy,
      nextNotes ?? null,
      nowIso(),
      id,
    )
    const updated = q.get<any>(`SELECT * FROM jobs WHERE id = ?`, id)
    return { ok: true, case: mapDealToCase(updated, u) }
  })

  /* ------------------------------------------------------------------ CRM Leads */

  app.get('/api/v1/crm/leads', async (req) => {
    const u = ensureStaff(req)
    const full = isFullAccessSwkUser(u)
    const today = dubaiToday()
    const rows = full
      ? q.all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`)
      : q.all<any>(`SELECT * FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?) ORDER BY created_at DESC LIMIT 150`, u.id, u.id)
    const leads = rows.map(l => ({
      id: String(l.id),
      reference_code: l.lead_no || `SWK-${l.id}`,
      contact_name: l.contact_name || l.company || 'Client',
      contact_phone: isRestrictedStaffUser(u) ? maskPhone(l.phone) : String(l.phone || ''),
      contact_phone_masked: maskPhone(l.phone),
      source_channel: l.source || 'Direct',
      status: l.status || 'New',
      property_price_aed: Number(l.est_value || 0),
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
      notes: z.string().max(2000).optional().default(''),
    }).parse(req.body || {})
    const now = nowIso()
    const refNo = `SWK-${dubaiToday().replace(/-/g, '').slice(2)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`
    const id = q.insert(
      `INSERT INTO leads (lead_no, contact_name, phone, email, source, status, est_value, owner_id, notes, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      refNo,
      b.contactName.trim(),
      b.contactPhone.trim(),
      b.contactEmail.trim(),
      b.sourceChannel,
      'New',
      b.propertyPriceAed,
      u.id,
      b.notes,
      u.id,
      now,
      now,
    )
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

  /* ------------------------------------------------------------------ Tasks */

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
    const id = Number((req.params as any).id)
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
    }).parse(req.body || {})
    const nextStatus = b.status ?? existing.status
    const completedAt = nextStatus === 'Done' ? nowIso() : (b.status ? null : existing.completed_at)
    q.run(
      `UPDATE tasks SET status = ?, title = ?, priority = ?, description = ?, completed_at = ?, updated_at = ? WHERE id = ?`,
      nextStatus,
      b.title ?? existing.title,
      b.priority ?? existing.priority,
      b.description ?? existing.description,
      completedAt,
      nowIso(),
      id,
    )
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
    const id = Number((req.params as any).id)
    const existing = q.get<any>(`SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL`, id)
    if (!existing) throw new HttpError(404, 'Task not found')
    if (!isFullAccessSwkUser(u) && Number(existing.created_by) !== u.id) {
      throw new HttpError(403, 'Not allowed to delete this task')
    }
    q.run(`UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), id)
    return { ok: true }
  })

  /* ------------------------------------------------------------------ Inside Chat */

  function ensureThreadForChannel(channel: string, creatorId: number): number {
    const existing = q.get<{ id: number }>(`SELECT id FROM chat_threads WHERE title = ? LIMIT 1`, channel)
    if (existing) return existing.id
    const kind = channel.startsWith('dm:') ? 'dm' : 'channel'
    const id = q.insert(
      `INSERT INTO chat_threads (title, kind, created_by, created_at) VALUES (?,?,?,?)`,
      channel,
      kind,
      creatorId,
      nowIso(),
    )
    q.run(`INSERT INTO chat_members (thread_id, user_id, last_read_id) VALUES (?,?,0) ON CONFLICT (thread_id, user_id) DO NOTHING`, id, creatorId)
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

  app.get('/api/v1/chat', async (req) => {
    const u = ensureStaff(req)
    const query = req.query as Record<string, string | undefined>
    const users = new Map<number, { name: string; role: string }>(
      q.all<any>(`SELECT u.id, u.name, u.email, r.name as role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.deleted_at IS NULL`)
        .map(x => [Number(x.id), { name: String(x.name || x.email), role: mapNativeRole({ email: x.email, role_name: x.role_name }) }]),
    )

    if (query.summary === '1') {
      const threads = q.all<{ id: number; title: string }>(`SELECT id, title FROM chat_threads WHERE title IS NOT NULL`)
      const channels: Record<string, any> = {}
      const stateMap = readJsonStore<Record<string, any>>(`mobile_chat_state_${u.id}`, {})
      for (const th of threads) {
        if (th.title.startsWith('dm:') && !th.title.split(':').slice(1).includes(String(u.id))) continue
        const last = q.get<any>(`SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY id DESC LIMIT 1`, th.id)
        if (!last) continue
        const cnt = q.val<number>(`SELECT COUNT(*) FROM chat_messages WHERE thread_id = ?`, th.id) ?? 0
        const decoded = decodeChatBody(String(last.body || ''))
        const sender = users.get(Number(last.user_id))
        const readAt = stateMap[th.title]?.readAt || ''
        const unread = readAt
          ? (q.val<number>(`SELECT COUNT(*) FROM chat_messages WHERE thread_id = ? AND user_id <> ? AND created_at > ?`, th.id, u.id, readAt) ?? 0)
          : (Number(last.user_id) !== u.id ? 1 : 0)
        channels[th.title] = {
          id: String(last.id),
          sender_id: String(last.user_id),
          sender_name: sender?.name || 'SWK Team',
          body: decoded.body,
          message_kind: decoded.message_kind,
          created_at: last.created_at,
          count: cnt,
          unread,
          muted: Boolean(stateMap[th.title]?.muted),
        }
      }
      return { channels }
    }

    const channel = String(query.channel || 'general').trim()
    if (channel.startsWith('dm:') && !channel.split(':').slice(1).includes(String(u.id))) {
      throw new HttpError(403, 'Not a participant in this direct message')
    }
    const th = q.get<{ id: number }>(`SELECT id FROM chat_threads WHERE title = ? LIMIT 1`, channel)
    const rows = th
      ? q.all<any>(`SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY id ASC LIMIT 200`, th.id)
      : []
    const stateMap = readJsonStore<Record<string, any>>(`mobile_chat_state_${u.id}`, {})
    return {
      messages: rows.map(r => {
        const decoded = decodeChatBody(String(r.body || ''))
        const sender = users.get(Number(r.user_id))
        return {
          id: String(r.id),
          channel,
          sender_id: String(r.user_id),
          sender_name: sender?.name || 'SWK Team',
          sender_role: sender?.role || 'ADVISOR',
          message_kind: decoded.message_kind,
          body: decoded.body,
          created_at: r.created_at,
          metadata: decoded.metadata,
        }
      }),
      muted: Boolean(stateMap[channel]?.muted),
      typing: [],
      activeCall: null,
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

    if (b.channel.startsWith('dm:') && !b.channel.split(':').slice(1).includes(String(u.id))) {
      throw new HttpError(403, 'Not a participant in this direct message')
    }

    if (b.action === 'react' && b.messageId && b.emoji) {
      const mid = Number(b.messageId)
      const row = q.get<any>(`SELECT * FROM chat_messages WHERE id = ?`, mid)
      if (row) {
        const dec = decodeChatBody(String(row.body || ''))
        const reactions: Record<string, string[]> = { ...(dec.metadata?.reactions || {}) }
        const cur = new Set<string>(reactions[b.emoji] || [])
        if (cur.has(String(u.id))) cur.delete(String(u.id))
        else cur.add(String(u.id))
        if (cur.size) reactions[b.emoji] = [...cur]
        else delete reactions[b.emoji]
        const encoded = `__SWK_V1__:${JSON.stringify({ body: dec.body, message_kind: dec.message_kind, metadata: { ...(dec.metadata || {}), reactions } })}`
        q.run(`UPDATE chat_messages SET body = ? WHERE id = ?`, encoded, mid)
      }
      return { ok: true }
    }

    const threadId = ensureThreadForChannel(b.channel, u.id)
    const now = nowIso()
    const stored = b.metadata || b.messageKind !== 'TEXT'
      ? `__SWK_V1__:${JSON.stringify({ body: b.body, message_kind: b.messageKind, metadata: b.metadata ?? null })}`
      : b.body
    const id = q.insert(
      `INSERT INTO chat_messages (thread_id, user_id, body, created_at) VALUES (?,?,?,?)`,
      threadId,
      u.id,
      stored,
      now,
    )
    return {
      ok: true,
      message: {
        id: String(id),
        channel: b.channel,
        sender_id: String(u.id),
        sender_name: u.name || u.email,
        sender_role: mapNativeRole(u),
        message_kind: b.messageKind,
        body: b.body,
        created_at: now,
        metadata: b.metadata ?? null,
      },
    }
  })

  app.post('/api/v1/chat/state', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      channel: z.string().min(1).max(120),
      read: z.boolean().optional(),
      muted: z.boolean().optional(),
      typing: z.boolean().optional(),
    }).parse(req.body || {})
    const key = `mobile_chat_state_${u.id}`
    const map = readJsonStore<Record<string, any>>(key, {})
    const cur = map[b.channel] || {}
    if (b.read) cur.readAt = nowIso()
    if (typeof b.muted === 'boolean') cur.muted = b.muted
    map[b.channel] = cur
    writeJsonStore(key, map)
    return { ok: true }
  })

  /* ------------------------------------------------------------------ Calls (Signaling & VoIP Token) */

  app.get('/api/v1/calls', async (req) => {
    const u = ensureStaff(req)
    const id = (req.query as any)?.id as string | undefined
    const calls = readJsonStore<any[]>('mobile_calls_v1', [])
    if (id) {
      const found = calls.find(c => c.id === id) || null
      return { call: found, livekit: null, iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
    }
    const ringing = calls.find(
      c => c.status === 'ringing' && (c.calleeId === String(u.id) || c.group?.invitees?.some((i: any) => i.id === String(u.id))),
    ) || null
    return { call: ringing }
  })

  app.post('/api/v1/calls', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      action: z.enum(['start', 'answer', 'decline', 'end', 'cancel', 'invite']).default('start'),
      callId: z.string().max(80).optional(),
      calleeId: z.string().max(40).optional(),
      channel: z.string().max(120).optional(),
      video: z.boolean().optional().default(false),
    }).parse(req.body || {})

    const calls = readJsonStore<any[]>('mobile_calls_v1', []).slice(-40)
    if (b.action === 'start') {
      const callee = b.calleeId ? loadUser(Number(b.calleeId)) : null
      const call = {
        id: `call_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        roomId: `swk-room-${crypto.randomBytes(4).toString('hex')}`,
        video: b.video,
        callerId: String(u.id),
        callerName: u.name || u.email,
        calleeId: b.calleeId || '',
        calleeName: callee?.name || (b.channel ? `#${b.channel}` : 'SWK Team'),
        status: 'ringing',
        createdAt: nowIso(),
        ...(b.channel ? { group: { channel: b.channel, title: `#${b.channel}`, invitees: [], joined: [String(u.id)], declined: [] } } : {}),
      }
      calls.push(call)
      writeJsonStore('mobile_calls_v1', calls)
      return { ok: true, call }
    }

    const idx = calls.findIndex(c => c.id === b.callId)
    if (idx !== -1) {
      const nextStatus = b.action === 'answer' ? 'accepted' : b.action === 'decline' ? 'declined' : b.action === 'cancel' ? 'cancelled' : 'ended'
      calls[idx] = {
        ...calls[idx],
        status: nextStatus,
        ...(nextStatus === 'accepted' ? { answeredAt: nowIso() } : {}),
        ...(nextStatus !== 'accepted' ? { endedAt: nowIso() } : {}),
      }
      writeJsonStore('mobile_calls_v1', calls)
      return { ok: true, call: calls[idx] }
    }
    return { ok: true, call: null }
  })

  app.post('/api/v1/calls/voip-token', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({ token: z.string().min(4).max(500), platform: z.string().max(40).optional() }).parse(req.body || {})
    writeJsonStore(`mobile_voip_token_${u.id}`, { token: b.token, platform: b.platform || 'unknown', updatedAt: nowIso() })
    return { ok: true }
  })

  /* ------------------------------------------------------------------ Biometric Approvals */

  function listUnifiedApprovals(u: any) {
    const full = isFullAccessSwkUser(u)
    const list: any[] = []
    const expenses = full
      ? q.all<any>(`SELECT * FROM expenses WHERE deleted_at IS NULL AND status IN ('Submitted', 'Pending', 'Approved', 'Rejected') ORDER BY created_at DESC LIMIT 60`)
      : q.all<any>(`SELECT * FROM expenses WHERE deleted_at IS NULL AND created_by = ? ORDER BY created_at DESC LIMIT 30`, u.id)
    for (const ex of expenses) {
      list.push({
        id: `exp:${ex.id}`,
        approval_kind: 'EXPENSE',
        approval_mode: '1_OF_2' as const,
        title: `Expense ${ex.expense_no || '#' + ex.id} · ${ex.category || 'Office'}`,
        summary: ex.description || ex.notes || 'Expense claim awaiting sign-off',
        amount_aed: Number(ex.amount || 0),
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
      list.push({
        id: `wd:${w.id}`,
        approval_kind: 'WITHDRAWAL',
        approval_mode: '2_OF_2' as const,
        title: `Withdrawal ${w.withdrawal_no || '#' + w.id} (${w.department_division || 'Deal'})`,
        summary: w.situation_and_reason || 'Deal withdrawal & refund review',
        amount_aed: Number(w.refundable_amount_to_client || w.amount_paid_by_client || 0),
        requested_by: String(w.requested_by || ''),
        reference_table: 'deal_withdrawals',
        status: w.status === 'Owner Approved' || w.status === 'Settled' ? 'APPROVED' : w.status === 'Rejected' ? 'REJECTED' : w.status === 'Manager Reviewed' ? 'OWNER_1_APPROVED' : 'PENDING',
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
      decision: z.enum(['APPROVE', 'REJECT', 'approve', 'reject']),
      note: z.string().max(1000).optional().default(''),
    }).parse(req.body || {})
    const approve = b.decision.toUpperCase() === 'APPROVE'
    const [kind, numStr] = rawId.split(':')
    const recId = Number(numStr)
    if (!Number.isFinite(recId)) throw bad('Invalid approval ID')
    const now = nowIso()

    if (kind === 'exp') {
      q.run(
        `UPDATE expenses SET status = ?, approver_id = ?, notes = COALESCE(notes, '') || ?, updated_at = ? WHERE id = ?`,
        approve ? 'Approved' : 'Rejected',
        u.id,
        b.note ? `\n[${u.name}] ${b.note}` : '',
        now,
        recId,
      )
    } else if (kind === 'wd') {
      const nextStatus = approve ? (isOwnerSwkUser(u) ? 'Owner Approved' : 'Manager Reviewed') : 'Rejected'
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

  /* ------------------------------------------------------------------ Attendance & Reception QR */

  function officeBranch() {
    const b = q.get<any>(`SELECT * FROM branches WHERE deleted_at IS NULL AND active = 1 ORDER BY is_head_office DESC, id ASC LIMIT 1`)
    return {
      id: String(b?.id || 'swk-hq'),
      name: b?.name || 'Al Saqr Business Tower, 25th Floor, SZR, Dubai',
      latitude: Number(b?.gps_lat || getSetting('office_gps_lat') || 25.2131),
      longitude: Number(b?.gps_lng || getSetting('office_gps_lng') || 55.2816),
      geofence_radius_m: Number(b?.geofence_radius_m || 250),
      geofence_lock_enabled: false,
      wifi_ssid: b?.wifi_ssid || 'SWK_Properties',
      wifi_lock_enabled: false,
    }
  }

  app.get('/api/v1/attendance/checkin', async (req) => {
    const u = ensureStaff(req)
    const today = dubaiToday()
    const empId = q.val<number>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`, u.id)
    const row = empId ? q.get<any>(`SELECT * FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL LIMIT 1`, empId, today) : null
    const events: any[] = []
    if (row?.check_in) events.push({ event_kind: 'CHECK_IN', dubai_time_str: String(row.check_in).slice(0, 5), created_at: row.created_at || nowIso() })
    if (row?.check_out) events.push({ event_kind: 'CHECK_OUT', dubai_time_str: String(row.check_out).slice(0, 5), created_at: row.updated_at || nowIso() })
    return { todayDubai: today, branch: officeBranch(), events }
  })

  app.post('/api/v1/attendance/checkin', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({
      eventKind: z.enum(['CHECK_IN', 'CHECK_OUT']).optional().default('CHECK_IN'),
      qrToken: z.string().max(400).optional(),
      wifiSsid: z.string().max(120).optional(),
      dailyReport: z.string().max(4000).optional(),
      note: z.string().max(1000).optional(),
    }).parse(req.body || {})
    const today = dubaiToday()
    const time = dubaiTimeStr()
    const now = nowIso()
    let empId = q.val<number>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`, u.id)
    if (!empId) {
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
    const existing = q.get<any>(`SELECT * FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL LIMIT 1`, empId, today)
    if (b.eventKind === 'CHECK_OUT') {
      if (existing) {
        q.run(`UPDATE attendance SET check_out = ?, note = COALESCE(note, '') || ?, daily_report_verified = 1, updated_at = ? WHERE id = ?`, time, b.dailyReport ? `\nEOD: ${b.dailyReport}` : '', now, existing.id)
      } else {
        q.insert(`INSERT INTO attendance (employee_id, att_date, check_in, check_out, status, checkin_mode, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`, empId, today, time, time, 'Present', 'Mobile QR', b.dailyReport || '', now, now)
      }
    } else if (!existing) {
      q.insert(`INSERT INTO attendance (employee_id, att_date, check_in, status, checkin_mode, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`, empId, today, time, 'Present', b.qrToken ? 'Reception QR' : 'Mobile App', b.note || '', now, now)
    }
    const [hh, mm] = time.split(':').map(Number)
    const lateMinutes = Math.max(0, (hh || 0) * 60 + (mm || 0) - (10 * 60 + 5))
    return { ok: true, dubaiTimeStr: time, lateMinutes }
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
    return {
      visits: rows.map(r => {
        const emp = empById.get(Number(r.employee_id))
        return {
          id: String(r.id),
          user_id: String(emp?.user_id || r.created_by || u.id),
          user_name: emp?.name || u.name || 'SWK Advisor',
          purpose: String(r.assigned_location || 'Property Viewing'),
          destination_label: String(r.assigned_location || 'Dubai, UAE'),
          status: r.sos_triggered ? 'SOS' : (String(r.status || 'Active').toUpperCase() === 'ACTIVE' ? 'ACTIVE' : 'COMPLETED'),
          start_lat: Number(r.last_lat || 25.2131),
          start_lng: Number(r.last_lng || 55.2816),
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
    if (b.action === 'start') {
      const id = q.insert(
        `INSERT INTO field_sessions (session_no, employee_id, duty_date, started_at, status, assigned_location, last_lat, last_lng, gps_accuracy_m, last_location_at, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        `GPS-${Date.now().toString(36).toUpperCase()}`,
        empId,
        dubaiToday(),
        now,
        'Active',
        b.destinationLabel || b.purpose || 'Dubai Property Viewing',
        b.lat ?? 25.2131,
        b.lng ?? 55.2816,
        b.accuracyM ?? 15,
        now,
        u.id,
        now,
        now,
      )
      return { ok: true, id: String(id) }
    }
    const vid = Number(b.visitId)
    if (!Number.isFinite(vid)) throw bad('visitId required')
    if (b.action === 'waypoint') {
      q.run(`UPDATE field_sessions SET last_lat = ?, last_lng = ?, gps_accuracy_m = ?, last_location_at = ?, updated_at = ? WHERE id = ?`, b.lat ?? 25.2131, b.lng ?? 55.2816, b.accuracyM ?? 15, now, now, vid)
    } else if (b.action === 'end') {
      q.run(`UPDATE field_sessions SET status = 'Completed', ended_at = ?, notes = ?, updated_at = ? WHERE id = ?`, now, b.outcomeNotes || 'Completed', now, vid)
    } else if (b.action === 'sos') {
      q.run(`UPDATE field_sessions SET status = 'SOS', sos_triggered = 1, sos_reason = ?, updated_at = ? WHERE id = ?`, b.reason || 'Field emergency SOS', now, vid)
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
    const body = (req.body || {}) as Record<string, any>
    const items = readJsonStore<any[]>('mobile_field_reports_v1', [])
    const entry = {
      id: `fr_${Date.now().toString(36)}`,
      user_id: String(u.id),
      user_name: u.name || u.email,
      created_at: nowIso(),
      ...body,
    }
    items.unshift(entry)
    writeJsonStore('mobile_field_reports_v1', items.slice(0, 200))
    return { ok: true, report: entry }
  })

  /* ------------------------------------------------------------------ Office Suite (Notes, Invoices, Commissions, Warnings, Board, UI Config, Letterhead) */

  app.get('/api/v1/office/ui-config', async () => ({
    config: {
      bgColor: '#eef2f7',
      cardBgColor: '#ffffff',
      heroBgColor: '#061428',
      highlightColor: '#144272',
      goldColor: '#5e9ed2',
      cardRadiusPx: 18,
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
      const visible = full
        ? items
        : items.filter(it => it.createdBy === String(u.id) || it.audience === 'all' || it.audience === String(u.id) || it.agentUserId === String(u.id) || it.employeeId === String(u.id))
      return { items: visible, layout: { fields: [], hidden: [] } }
    })

    app.post(`/api/v1/office/${col}`, async (req) => {
      const u = ensureStaff(req)
      if ((col === 'invoices' || col === 'warnings') && !isFullAccessSwkUser(u)) {
        throw new HttpError(403, 'Owner or Manager access required')
      }
      const items = readJsonStore<any[]>(storeKey, [])
      const body = (req.body || {}) as Record<string, any>
      const now = nowIso()
      const item = {
        ...body,
        id: body.id || `${col.slice(0, 3)}_${Date.now().toString(36)}`,
        createdBy: String(u.id),
        createdByName: u.name || u.email,
        createdAt: body.createdAt || now,
        updatedAt: now,
      }
      items.unshift(item)
      writeJsonStore(storeKey, items.slice(0, 500))
      return { ok: true, item }
    })

    app.patch(`/api/v1/office/${col}`, async (req) => {
      const u = ensureStaff(req)
      const body = (req.body || {}) as Record<string, any>
      const id = String(body.id || (req.query as any)?.id || '')
      const items = readJsonStore<any[]>(storeKey, [])
      const idx = items.findIndex(x => x.id === id)
      if (idx === -1) throw new HttpError(404, 'Record not found')
      if (!isFullAccessSwkUser(u) && items[idx].createdBy !== String(u.id)) {
        throw new HttpError(403, 'Not allowed to modify this record')
      }
      items[idx] = { ...items[idx], ...body, id, updatedAt: nowIso() }
      writeJsonStore(storeKey, items)
      return { ok: true, item: items[idx] }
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
        severity: n.kind === 'error' || n.kind === 'critical' ? 'critical' : n.kind === 'warning' ? 'warning' : 'info',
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
    const b = z.object({ token: z.string().min(4).max(500), platform: z.string().max(40).optional() }).parse(req.body || {})
    writeJsonStore(`mobile_push_token_${u.id}`, { token: b.token, platform: b.platform || 'unknown', updatedAt: nowIso() })
    return { ok: true }
  })

  /* ------------------------------------------------------------------ Attachments */

  app.get('/api/v1/attachments', async (req) => {
    ensureStaff(req)
    const query = req.query as Record<string, string | undefined>
    const rows = q.all<any>(
      `SELECT * FROM attachments WHERE deleted_at IS NULL AND (? = '' OR link_entity = ?) AND (? = '' OR CAST(link_id AS TEXT) = ?) ORDER BY created_at DESC LIMIT 60`,
      query.scope || '',
      query.scope || '',
      query.entityId || '',
      query.entityId || '',
    )
    return {
      attachments: rows.map(r => ({
        id: String(r.id),
        name: r.file_name,
        mime: r.mime || 'application/octet-stream',
        size: Number(r.size || 0),
        url: `/api/files/${r.id}/download`,
      })),
    }
  })

  app.post('/api/v1/attachments', async (req) => {
    const u = ensureStaff(req)
    const parts = (req as any).parts?.()
    if (!parts) throw bad('Multipart upload required')
    let scope = 'mobile'
    let entityId = '0'
    const uploaded: any[] = []
    for await (const part of parts) {
      if (part.type === 'field') {
        if (part.fieldname === 'scope') scope = String(part.value || 'mobile')
        if (part.fieldname === 'entityId') entityId = String(part.value || '0')
      } else if (part.type === 'file') {
        const buf = await part.toBuffer()
        const safeName = String(part.filename || 'attachment').replace(/[^\w.\-() ]+/g, '_').slice(0, 140)
        const storedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeName}`
        await persistUpload(storedName, buf)
        const now = nowIso()
        const id = q.insert(
          `INSERT INTO attachments (file_name, category, link_entity, link_id, link_label, size, mime, stored_name, created_by, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          safeName,
          scope,
          scope,
          Number(entityId) || 0,
          entityId,
          buf.length,
          part.mimetype || 'application/octet-stream',
          storedName,
          u.id,
          now,
          now,
        )
        uploaded.push({
          id: String(id),
          name: safeName,
          mime: part.mimetype || 'application/octet-stream',
          size: buf.length,
          url: `/api/files/${id}/download`,
        })
      }
    }
    return { ok: true, attachments: uploaded }
  })

  /* ------------------------------------------------------------------ Utilities, Search, Rates & Live */

  app.get('/api/v1/utilities/search', async (req) => {
    const u = ensureStaff(req)
    const term = String((req.query as any)?.q || '').trim()
    if (term.length < 2) return { results: [] }
    const like = `%${term}%`
    const full = isFullAccessSwkUser(u)
    const deals = full
      ? q.all<any>(`SELECT id, job_no, deal_name, department_division FROM jobs WHERE deleted_at IS NULL AND (job_no LIKE ? OR deal_name LIKE ? OR notes LIKE ?) LIMIT 15`, like, like, like)
      : q.all<any>(`SELECT id, job_no, deal_name, department_division FROM jobs WHERE deleted_at IS NULL AND (agent_id = ? OR owner_id = ? OR created_by = ?) AND (job_no LIKE ? OR deal_name LIKE ? OR notes LIKE ?) LIMIT 15`, u.id, u.id, u.id, like, like, like)
    const leads = full
      ? q.all<any>(`SELECT id, lead_no, contact_name, source FROM leads WHERE deleted_at IS NULL AND (lead_no LIKE ? OR contact_name LIKE ? OR notes LIKE ?) LIMIT 15`, like, like, like)
      : q.all<any>(`SELECT id, lead_no, contact_name, source FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?) AND (lead_no LIKE ? OR contact_name LIKE ? OR notes LIKE ?) LIMIT 15`, u.id, u.id, like, like, like)
    return {
      results: [
        ...deals.map(d => ({ type: 'Case', title: d.deal_name || d.job_no, subtitle: `${d.job_no} · ${d.department_division || 'Real Estate'}`, href: `/pipeline` })),
        ...leads.map(l => ({ type: 'Enquiry', title: l.contact_name || l.lead_no, subtitle: `${l.lead_no} · ${l.source || 'Direct'}`, href: `/pipeline?view=leads` })),
      ],
    }
  })

  app.get('/api/v1/utilities/word-studio', async (req) => {
    const u = ensureStaff(req)
    const docs = q.all<any>(`SELECT id, title, updated_at FROM word_documents WHERE deleted_at IS NULL AND (user_id = ? OR ? = 1) ORDER BY updated_at DESC LIMIT 40`, u.id, isFullAccessSwkUser(u) ? 1 : 0)
    return { documents: docs }
  })

  app.post('/api/v1/utilities/word-studio', async (req) => {
    const u = ensureStaff(req)
    const b = z.object({ title: z.string().min(1).max(200), body: z.string().max(40000).default('') }).parse(req.body || {})
    const now = nowIso()
    const id = q.insert(
      `INSERT INTO word_documents (user_id, title, html_content, created_at, updated_at) VALUES (?,?,?,?,?)`,
      u.id,
      b.title,
      b.body,
      now,
      now,
    )
    return { ok: true, id: String(id) }
  })

  app.get('/api/v1/rates/live', async () => ({
    eibor: { overnight: 4.12, oneWeek: 4.14, oneMonth: 4.16, threeMonths: 4.18, sixMonths: 4.21, oneYear: 4.28 },
    updatedAt: dubaiToday(),
    source: 'CBUAE Reference Fixing',
    demoMode: inDemo(),
  }))

  app.get('/api/v1/live', async () => ({
    enabled: false,
  }))
}
