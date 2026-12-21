/**
 * Unified User-Scoped Document Visibility, Access Control & Upload Target Resolution.
 *
 * Ensures documents uploaded in Web OS (Documents Library, Employee HR records, User profiles,
 * Agent records, Deals/Cases, Leads, Tasks, Payslips, Leave Requests) are immediately visible
 * and downloadable in the Mobile App for the target user, while strictly blocking cross-user
 * PII leakage, IDOR uploads, and Owner-only workspace access.
 */
import { q, tableExists } from '../db'
import { bad, forbidden, nowIso } from '../util'
import {
  RESTRICTED_HR_PII_ENTITIES,
  canAccessShabibsCorner,
  canViewEmployeeRecords,
  isFullAccessSwkUser,
  isIndependentExecutiveUser,
  isRestrictedStaffUser,
} from '../../shared/swk-staff-access'
export const OWNER_ONLY_WORKSPACE_SCOPES = new Set([
  'closing_forensic_dossiers',
  'shabib_commission_expenses',
  'privacy_fast_track_jobs',
  'privacy_fast_track_invoices',
  'privacy_fast_track_docs',
])

export const SWK_DOCUMENT_CATEGORIES = [
  'Personal / ID',
  'HR & Visa',
  'KYC',
  'Sale Agreement',
  'Purchase Agreement',
  'Lease Agreement',
  'Contract',
  'Licence / Permit',
  'Invoice / Bill',
  'Receipt',
  'Photo',
  'General',
  'Other',
] as const

export type UserDocSection = 'personal' | 'deals' | 'tasks' | 'company' | 'uploads'

export interface UserDocIdentity {
  userId: number
  email: string
  isFull: boolean
  isIndependent: boolean
  isRestricted: boolean
  canViewHr: boolean
  canShabib: boolean
  employeeIds: Set<number>
  agentIds: Set<number>
  leadIds: Set<number>
  jobIds: Set<number>
  taskIds: Set<number>
  leaveIds: Set<number>
  payslipIds: Set<number>
  immigrationIds: Set<number>
  lifecycleIds: Set<number>
  partyIds: Set<number>
}

export interface MobileDocumentItem {
  id: string
  fileName: string
  category: string
  section: UserDocSection
  linkEntity: string | null
  linkId: number | null
  linkLabel: string
  size: number
  mime: string
  docVersion: number
  expiryDate: string | null
  note: string | null
  uploadedById: number | null
  uploadedByName: string
  uploadedByMe: boolean
  canDelete: boolean
  createdAt: string
  downloadUrl: string
  isImage: boolean
  isPdf: boolean
}

export interface MobileUploadTargetOption {
  scope: 'users' | 'jobs' | 'leads' | 'tasks' | 'company'
  entityId: string
  label: string
  sublabel: string
}

function safeIdSet(sql: string, ...args: any[]): Set<number> {
  try {
    const rows = q.all<{ id: number }>(sql, ...args)
    return new Set(rows.map(r => Number(r.id)).filter(n => Number.isInteger(n) && n > 0))
  } catch {
    return new Set()
  }
}

export function buildUserDocIdentity(u: any): UserDocIdentity {
  const userId = Number(u?.id || 0)
  const email = String(u?.email || '').trim().toLowerCase()
  const isFull = isFullAccessSwkUser(u)
  const isIndependent = isIndependentExecutiveUser(u)
  const isRestricted = isRestrictedStaffUser(u)
  const canViewHr = canViewEmployeeRecords(u)
  const canShabib = canAccessShabibsCorner(u)

  const employeeIds = safeIdSet(
    `SELECT id FROM employees WHERE deleted_at IS NULL AND (user_id = ? OR (? != '' AND lower(email) = ? AND (user_id IS NULL OR user_id = ?)))`,
    userId,
    email,
    email,
    userId,
  )

  const empArr = [...employeeIds]
  const agentIds = empArr.length
    ? safeIdSet(
        `SELECT id FROM agents WHERE deleted_at IS NULL AND ((? != '' AND lower(email) = ?) OR employee_id IN (${empArr.map(() => '?').join(',')}))`,
        email,
        email,
        ...empArr,
      )
    : safeIdSet(`SELECT id FROM agents WHERE deleted_at IS NULL AND ? != '' AND lower(email) = ?`, email, email)

  const agArr = [...agentIds]

  const leadIds = safeIdSet(
    `SELECT id FROM leads WHERE deleted_at IS NULL AND (owner_id = ? OR promoter_id = ? OR created_by = ?)`,
    userId,
    userId,
    userId,
  )

  const jobIds = agArr.length
    ? safeIdSet(
        `SELECT id FROM jobs WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ? OR agent_id IN (${agArr.map(() => '?').join(',')}))`,
        userId,
        userId,
        ...agArr,
      )
    : safeIdSet(`SELECT id FROM jobs WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?)`, userId, userId)

  const taskIds = safeIdSet(
    `SELECT id FROM tasks WHERE deleted_at IS NULL AND (assignee_id = ? OR created_by = ?)`,
    userId,
    userId,
  )

  const leaveIds = empArr.length
    ? safeIdSet(`SELECT id FROM leave_requests WHERE deleted_at IS NULL AND employee_id IN (${empArr.map(() => '?').join(',')})`, ...empArr)
    : new Set<number>()

  const payslipIds = empArr.length
    ? safeIdSet(`SELECT id FROM payslips WHERE deleted_at IS NULL AND employee_id IN (${empArr.map(() => '?').join(',')})`, ...empArr)
    : new Set<number>()

  const immigrationIds =
    empArr.length && tableExists('immigration_cases')
      ? safeIdSet(`SELECT id FROM immigration_cases WHERE deleted_at IS NULL AND employee_id IN (${empArr.map(() => '?').join(',')})`, ...empArr)
      : new Set<number>()

  const lifecycleIds =
    empArr.length && tableExists('hr_lifecycle_cases')
      ? safeIdSet(`SELECT id FROM hr_lifecycle_cases WHERE deleted_at IS NULL AND employee_id IN (${empArr.map(() => '?').join(',')})`, ...empArr)
      : new Set<number>()

  const jobArr = [...jobIds]
  const partyIds = jobArr.length
    ? safeIdSet(`SELECT client_id AS id FROM jobs WHERE deleted_at IS NULL AND client_id IS NOT NULL AND id IN (${jobArr.map(() => '?').join(',')})`, ...jobArr)
    : new Set<number>()

  return {
    userId,
    email,
    isFull,
    isIndependent,
    isRestricted,
    canViewHr,
    canShabib,
    employeeIds,
    agentIds,
    leadIds,
    jobIds,
    taskIds,
    leaveIds,
    payslipIds,
    immigrationIds,
    lifecycleIds,
    partyIds,
  }
}

/** Checks whether a staff user is a participant of an `inside-chat` attachment label (e.g. `dm_4_9-173...` or `general-173...`). */
function canAccessInsideChatAttachment(linkLabel: string, id: UserDocIdentity): boolean {
  const clean = String(linkLabel || '').trim().toLowerCase()
  if (!clean) return id.isFull
  const dmMatch = /^dm[_:](\d+)[_:](\d+)(?:-\d+)?$/.exec(clean)
  if (dmMatch) {
    const p1 = Number(dmMatch[1])
    const p2 = Number(dmMatch[2])
    return id.isFull || id.userId === p1 || id.userId === p2
  }
  const baseChannel = clean.replace(/-\d{10,}$/, '')
  if (baseChannel === 'general' || baseChannel === 'announcements' || baseChannel === 'sales' || baseChannel === 'ops') {
    return true
  }
  try {
    const th = q.get<{ id: number }>(
      `SELECT id FROM chat_threads WHERE lower(replace(title, ':', '_')) = ? OR lower(title) = ? LIMIT 1`,
      baseChannel,
      baseChannel,
    )
    if (th) {
      const mem = q.val<number>(`SELECT 1 FROM chat_members WHERE thread_id = ? AND user_id = ? LIMIT 1`, th.id, id.userId)
      if (mem) return true
    }
  } catch {
    /* ignore */
  }
  return id.isFull
}

/**
 * Authoritative attachment visibility check for any staff user across both Web OS and Mobile App.
 * Guarantees:
 * - Zero access to Owner-only workspace scopes except Owner Shabib.
 * - Zero cross-user leakage of HR/personal/client/lead/deal/task documents.
 * - Full visibility for a user's OWN documents even when uploaded by Owner, Admin, HR, or Manager in Web OS.
 */
export function canUserViewAttachment(f: Record<string, any>, u: any, prebuilt?: UserDocIdentity): boolean {
  if (!u || u.party_id || !f) return false
  const id = prebuilt ?? buildUserDocIdentity(u)
  const ent = String(f.link_entity || '').trim()
  const lid = Number(f.link_id || 0)
  const isCreator = Number(f.created_by || 0) === id.userId

  // 1. Owner-only workspace scopes (Shabib's Corner / Privacy Fast-Track)
  if (OWNER_ONLY_WORKSPACE_SCOPES.has(ent)) {
    return id.canShabib
  }

  // 2. Personal / user-assigned documents (`link_entity = 'users'`)
  if (ent === 'users') {
    if (lid === id.userId) return true
    return id.isFull || id.canViewHr || isCreator
  }

  // 3. Employee HR & Payroll records: user ALWAYS sees their OWN record docs; others strictly gated by canViewEmployeeRecords()
  if (ent === 'employees') {
    if (lid > 0 && id.employeeIds.has(lid)) return true
    return id.canViewHr
  }
  if (ent === 'payslips') {
    if (lid > 0 && id.payslipIds.has(lid)) return true
    return id.canViewHr
  }
  if (ent === 'immigration_cases') {
    if (lid > 0 && id.immigrationIds.has(lid)) return true
    return id.canViewHr
  }
  if (ent === 'hr_lifecycle_cases') {
    if (lid > 0 && id.lifecycleIds.has(lid)) return true
    return id.canViewHr
  }
  if (ent === 'employee_warnings' || ent === 'wps_batches') {
    return id.canViewHr
  }
  if (RESTRICTED_HR_PII_ENTITIES.has(ent)) {
    return id.canViewHr
  }
  if (ent === 'leave_requests') {
    if (lid > 0 && id.leaveIds.has(lid)) return true
    return id.canViewHr || id.isFull || isCreator
  }
  if (ent === 'agents') {
    if (lid > 0 && id.agentIds.has(lid)) return true
    return id.canViewHr || id.isFull || isCreator
  }

  // 4. Operational records (Deals/Cases, Leads, Tasks, Parties, Field Reports)
  if (ent === 'tasks' || ent === 'task') {
    if (lid > 0 && id.taskIds.has(lid)) return true
    return id.isFull || isCreator
  }
  if (ent === 'leads') {
    if (lid > 0 && id.leadIds.has(lid)) return true
    return id.isFull || isCreator
  }
  if (ent === 'jobs') {
    if (lid > 0 && id.jobIds.has(lid)) return true
    return id.isFull || id.isIndependent || isCreator
  }
  if (ent === 'parties') {
    if (lid > 0 && id.partyIds.has(lid)) return true
    return id.isFull || isCreator
  }
  if (ent === 'forensic_field_reports') {
    if (id.isFull || isCreator) return true
    if (lid > 0 && tableExists('forensic_field_reports')) {
      const rep = q.get<{ submitted_by_user_id: number }>(`SELECT submitted_by_user_id FROM forensic_field_reports WHERE id = ? AND deleted_at IS NULL`, lid)
      if (rep && Number(rep.submitted_by_user_id) === id.userId) return true
    }
    return false
  }
  if (ent === 'mortgage_desk_events') {
    return id.isFull || isCreator || (!id.isRestricted && !u.party_id)
  }

  // 5. Chat attachments (`inside-chat`)
  if (ent === 'inside-chat') {
    return isCreator || canAccessInsideChatAttachment(String(f.link_label || ''), id)
  }

  // 6. Social media & general company documents library (`link_entity IS NULL` or `''` or `'company'`)
  if (ent === 'social_media' || ent === '' || ent === 'company') {
    return true
  }

  // 7. Legacy `'mobile'` uploads: strictly creator or full leadership
  if (ent === 'mobile') {
    return isCreator || id.isFull
  }

  // 8. Properties / portal_listings / announcements / studio_documents / everything else
  if (ent === 'properties' || ent === 'portal_listings' || ent === 'announcements' || ent === 'knowledge_articles' || ent === 'studio_documents') {
    return isCreator || id.isFull || !id.isRestricted
  }

  return id.isFull || isCreator
}

export function canUserDeleteAttachment(f: Record<string, any>, u: any, prebuilt?: UserDocIdentity): boolean {
  if (!u || u.party_id || !f) return false
  const id = prebuilt ?? buildUserDocIdentity(u)
  if (!canUserViewAttachment(f, u, id)) return false
  if (OWNER_ONLY_WORKSPACE_SCOPES.has(String(f.link_entity || '').trim())) {
    return id.canShabib
  }
  return id.isFull || Number(f.created_by || 0) === id.userId
}

function classifyDocumentSection(f: Record<string, any>, id: UserDocIdentity): UserDocSection {
  const ent = String(f.link_entity || '').trim()
  const lid = Number(f.link_id || 0)
  if (
    (ent === 'users' && lid === id.userId) ||
    ent === 'employees' ||
    ent === 'agents' ||
    ent === 'payslips' ||
    ent === 'leave_requests' ||
    ent === 'immigration_cases' ||
    ent === 'hr_lifecycle_cases'
  ) {
    return 'personal'
  }
  if (ent === 'jobs' || ent === 'leads' || ent === 'parties' || ent === 'properties' || ent === 'portal_listings' || ent === 'mortgage_desk_events') {
    return 'deals'
  }
  if (ent === 'tasks' || ent === 'task') {
    return 'tasks'
  }
  if (ent === '' || ent === 'company' || ent === 'announcements' || ent === 'knowledge_articles' || ent === 'studio_documents') {
    return 'company'
  }
  return Number(f.created_by || 0) === id.userId ? 'uploads' : 'company'
}

function humanLinkLabel(f: Record<string, any>, id: UserDocIdentity): string {
  const ent = String(f.link_entity || '').trim()
  const lid = Number(f.link_id || 0)
  const raw = String(f.link_label || '').trim()
  if (ent === 'users') return lid === id.userId ? 'My Personal Vault' : (raw ? `Staff · ${raw}` : 'Staff Document')
  if (ent === 'employees') return raw ? `HR · ${raw}` : 'Employee HR File'
  if (ent === 'agents') return raw ? `RERA · ${raw}` : 'Broker Licence File'
  if (ent === 'payslips') return raw ? `Payslip · ${raw}` : 'Payroll Document'
  if (ent === 'leave_requests') return raw ? `Leave · ${raw}` : 'Leave Document'
  if (ent === 'jobs') return raw ? `Deal · ${raw}` : `Deal #${lid}`
  if (ent === 'leads') return raw ? `Lead · ${raw}` : `Lead #${lid}`
  if (ent === 'tasks' || ent === 'task') return raw ? `Task · ${raw}` : `Task #${lid}`
  if (ent === 'properties') return raw ? `Property · ${raw}` : `Property #${lid}`
  if (ent === '' || ent === 'company') return 'Company Library'
  if (ent === 'mobile') return 'My Uploaded File'
  return raw || ent.replace(/_/g, ' ')
}

/**
 * Resolves the target staff `user_id` who should receive a real-time notification when
 * someone else uploads a document linked to their profile, HR record, task, lead, or deal.
 */
export function resolveTargetUserForNotification(linkEntity: string | null | undefined, linkId: number | null | undefined, actorUserId: number): number | null {
  const ent = String(linkEntity || '').trim()
  const lid = Number(linkId || 0)
  if (!ent || !lid) return null
  try {
    let target: number | null = null
    if (ent === 'users') {
      target = lid
    } else if (ent === 'employees') {
      const emp = q.get<{ user_id: number | null; email: string | null }>(`SELECT user_id, email FROM employees WHERE id = ? AND deleted_at IS NULL`, lid)
      if (emp?.user_id) target = Number(emp.user_id)
      else if (emp?.email) target = q.val<number>(`SELECT id FROM users WHERE lower(email) = lower(?) AND deleted_at IS NULL LIMIT 1`, emp.email) ?? null
    } else if (ent === 'agents') {
      const ag = q.get<{ employee_id: number | null; email: string | null }>(`SELECT employee_id, email FROM agents WHERE id = ? AND deleted_at IS NULL`, lid)
      if (ag?.employee_id) {
        const uid = q.val<number>(`SELECT user_id FROM employees WHERE id = ? AND deleted_at IS NULL`, ag.employee_id)
        if (uid) target = Number(uid)
      }
      if (!target && ag?.email) target = q.val<number>(`SELECT id FROM users WHERE lower(email) = lower(?) AND deleted_at IS NULL LIMIT 1`, ag.email) ?? null
    } else if (ent === 'payslips' || ent === 'leave_requests') {
      const empId = q.val<number>(`SELECT employee_id FROM ${ent} WHERE id = ? AND deleted_at IS NULL`, lid)
      if (empId) target = resolveTargetUserForNotification('employees', empId, actorUserId)
    } else if (ent === 'tasks' || ent === 'task') {
      target = q.val<number>(`SELECT assignee_id FROM tasks WHERE id = ? AND deleted_at IS NULL`, lid) ?? null
    } else if (ent === 'leads') {
      target = q.val<number>(`SELECT owner_id FROM leads WHERE id = ? AND deleted_at IS NULL`, lid) ?? null
    } else if (ent === 'jobs') {
      const j = q.get<{ owner_id: number | null; agent_id: number | null }>(`SELECT owner_id, agent_id FROM jobs WHERE id = ? AND deleted_at IS NULL`, lid)
      if (j?.owner_id) target = Number(j.owner_id)
      else if (j?.agent_id) target = resolveTargetUserForNotification('agents', j.agent_id, actorUserId)
    }
    if (target && Number(target) > 0 && Number(target) !== Number(actorUserId)) return Number(target)
  } catch {
    /* ignore */
  }
  return null
}

/**
 * Lists all documents visible to the signed-in user across OS + Mobile App, plus structured upload targets.
 */
export function listUserDocuments(
  u: any,
  opts?: { section?: string; category?: string; q?: string; linkEntity?: string; linkId?: number; limit?: number },
) {
  const id = buildUserDocIdentity(u)
  const limit = Math.min(Math.max(Number(opts?.limit) || 200, 1), 400)

  // Exclude raw ephemeral chat media from the main Documents Library unless explicitly requested by linkEntity
  const includeChat = opts?.linkEntity === 'inside-chat'
  const rawRows = q.all<any>(
    `SELECT a.*, u.name AS uploader_name
     FROM attachments a
     LEFT JOIN users u ON u.id = a.created_by
     WHERE a.deleted_at IS NULL
       AND (? = 1 OR COALESCE(a.link_entity, '') != 'inside-chat')
       AND (? = '' OR a.link_entity = ? OR (? = 'tasks' AND a.link_entity = 'task'))
       AND (? = 0 OR a.link_id = ?)
     ORDER BY a.id DESC
     LIMIT 600`,
    includeChat ? 1 : 0,
    opts?.linkEntity || '',
    opts?.linkEntity || '',
    opts?.linkEntity || '',
    opts?.linkId || 0,
    opts?.linkId || 0,
  )

  const visible = rawRows.filter(r => canUserViewAttachment(r, u, id))

  const mapped: MobileDocumentItem[] = visible.map(r => {
    const mime = String(r.mime || 'application/octet-stream')
    const fileName = String(r.file_name || 'document')
    const ext = fileName.split('.').pop()?.toLowerCase() || ''
    const section = classifyDocumentSection(r, id)
    const isImage = mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(ext)
    const isPdf = mime === 'application/pdf' || ext === 'pdf'
    const rawEntity = String(r.link_entity || '').trim()
    return {
      id: String(r.id),
      fileName,
      category: String(r.category || 'General'),
      section,
      linkEntity: rawEntity || null,
      linkId: r.link_id ? Number(r.link_id) : null,
      linkLabel: humanLinkLabel(r, id),
      size: Number(r.size || 0),
      mime,
      docVersion: Number(r.doc_version || 1),
      expiryDate: r.expiry_date ? String(r.expiry_date) : null,
      note: r.note ? String(r.note) : null,
      uploadedById: r.created_by ? Number(r.created_by) : null,
      uploadedByName: String(r.uploader_name || 'SWK OS'),
      uploadedByMe: Number(r.created_by || 0) === id.userId,
      canDelete: canUserDeleteAttachment(r, u, id),
      createdAt: String(r.created_at || nowIso()),
      downloadUrl: `/api/v1/attachments/${r.id}/download`,
      isImage,
      isPdf,
    }
  })

  const counts = {
    all: mapped.length,
    personal: mapped.filter(d => d.section === 'personal').length,
    deals: mapped.filter(d => d.section === 'deals').length,
    tasks: mapped.filter(d => d.section === 'tasks').length,
    company: mapped.filter(d => d.section === 'company').length,
    myUploads: mapped.filter(d => d.uploadedByMe).length,
  }

  const term = String(opts?.q || '').trim().toLowerCase()
  const sec = String(opts?.section || 'all').trim().toLowerCase()
  const cat = String(opts?.category || '').trim().toLowerCase()

  const filtered = mapped
    .filter(d => {
      if (sec && sec !== 'all') {
        if (sec === 'myuploads' || sec === 'uploads') {
          if (!d.uploadedByMe) return false
        } else if (d.section !== sec) {
          return false
        }
      }
      if (cat && cat !== 'all' && d.category.toLowerCase() !== cat) return false
      if (term) {
        const hay = `${d.fileName} ${d.category} ${d.linkLabel} ${d.note || ''} ${d.uploadedByName}`.toLowerCase()
        if (!hay.includes(term)) return false
      }
      return true
    })
    .slice(0, limit)

  // Build upload destination options strictly scoped to this user's own records (+ staff targets for leadership/HR)
  const uploadTargets: MobileUploadTargetOption[] = [
    {
      scope: 'users',
      entityId: String(id.userId),
      label: 'My Personal Vault',
      sublabel: 'Visible to you & SWK HR / Leadership in Web OS',
    },
  ]

  if (id.isFull || id.canViewHr) {
    uploadTargets.push({
      scope: 'company',
      entityId: '0',
      label: 'Company Documents Library',
      sublabel: 'Shared with all SWK staff in OS & Mobile App',
    })
  }

  const myDeals = id.jobIds.size
    ? q.all<any>(
        `SELECT id, job_no, deal_name FROM jobs WHERE deleted_at IS NULL AND id IN (${[...id.jobIds].slice(0, 20).map(() => '?').join(',')}) ORDER BY updated_at DESC LIMIT 12`,
        ...[...id.jobIds].slice(0, 20),
      )
    : []
  for (const d of myDeals) {
    uploadTargets.push({
      scope: 'jobs',
      entityId: String(d.id),
      label: `${d.job_no || `DEAL-${d.id}`} · ${d.deal_name || 'Deal File'}`,
      sublabel: 'Client Deal File',
    })
  }

  const myLeads = id.leadIds.size
    ? q.all<any>(
        `SELECT id, lead_no, contact_name, company FROM leads WHERE deleted_at IS NULL AND id IN (${[...id.leadIds].slice(0, 20).map(() => '?').join(',')}) ORDER BY updated_at DESC LIMIT 12`,
        ...[...id.leadIds].slice(0, 20),
      )
    : []
  for (const l of myLeads) {
    uploadTargets.push({
      scope: 'leads',
      entityId: String(l.id),
      label: `${l.lead_no || `LEAD-${l.id}`} · ${l.contact_name || l.company || 'Client Enquiry'}`,
      sublabel: 'Private Lead / Enquiry',
    })
  }

  const myTasks = id.taskIds.size
    ? q.all<any>(
        `SELECT id, title FROM tasks WHERE deleted_at IS NULL AND status != 'Done' AND id IN (${[...id.taskIds].slice(0, 20).map(() => '?').join(',')}) ORDER BY id DESC LIMIT 10`,
        ...[...id.taskIds].slice(0, 20),
      )
    : []
  for (const tk of myTasks) {
    uploadTargets.push({
      scope: 'tasks',
      entityId: String(tk.id),
      label: String(tk.title || `Task #${tk.id}`),
      sublabel: 'Assigned Task',
    })
  }

  const staffTargets =
    id.isFull || id.canViewHr
      ? q
          .all<{ id: number; name: string; designation: string | null }>(
            `SELECT id, name, designation FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL ORDER BY name ASC LIMIT 60`,
          )
          .filter(s => Number(s.id) !== id.userId)
          .map(s => ({
            userId: String(s.id),
            name: String(s.name || 'Staff'),
            designation: String(s.designation || 'SWK Team'),
          }))
      : []

  return {
    documents: filtered,
    counts,
    categories: [...SWK_DOCUMENT_CATEGORIES],
    uploadTargets,
    staffTargets,
  }
}

/** Returns real uploaded documents for a given Deal (`jobs`) record for the Mobile Case Detail Docs tab. */
export function listDealCaseDocuments(dealId: number, u: any) {
  const id = buildUserDocIdentity(u)
  const rows = q.all<any>(
    `SELECT a.*, u.name AS uploader_name
     FROM attachments a
     LEFT JOIN users u ON u.id = a.created_by
     WHERE a.deleted_at IS NULL AND a.link_entity = 'jobs' AND a.link_id = ?
     ORDER BY a.id DESC
     LIMIT 60`,
    dealId,
  )
  return rows
    .filter(r => canUserViewAttachment(r, u, id))
    .map(r => ({
      id: String(r.id),
      doc_name: String(r.file_name || 'Document'),
      status: 'Uploaded',
      mandatory: false,
      category: String(r.category || 'General'),
      size: Number(r.size || 0),
      mime: String(r.mime || 'application/octet-stream'),
      expiry_date: r.expiry_date ? String(r.expiry_date) : null,
      note: r.note ? String(r.note) : null,
      uploaded_by: String(r.uploader_name || 'SWK OS'),
      created_at: String(r.created_at || ''),
      download_url: `/api/v1/attachments/${r.id}/download`,
    }))
}

/**
 * Validates and normalizes mobile attachment upload targets — eliminating IDOR uploads
 * and ensuring every mobile upload maps cleanly to Web OS entity links & human-readable labels.
 */
export function resolveMobileUploadTarget(
  u: any,
  rawScope: string,
  rawEntityId: string,
  rawTargetUserId?: string,
): { linkEntity: string | null; linkId: number | null; linkLabel: string | null; notifyUserId: number | null } {
  const id = buildUserDocIdentity(u)
  const scopeRaw = String(rawScope || 'personal').trim().toLowerCase()
  const aliasMap: Record<string, string> = {
    personal: 'users',
    me: 'users',
    user: 'users',
    users: 'users',
    employee: 'employees',
    employees: 'employees',
    task: 'tasks',
    tasks: 'tasks',
    lead: 'leads',
    leads: 'leads',
    job: 'jobs',
    jobs: 'jobs',
    deal: 'jobs',
    case: 'jobs',
    property: 'properties',
    properties: 'properties',
    company: 'company',
    library: 'company',
    general: 'company',
    mobile: 'users',
    'inside-chat': 'inside-chat',
    social_media: 'social_media',
  }
  const normalized = aliasMap[scopeRaw] ?? scopeRaw

  if (OWNER_ONLY_WORKSPACE_SCOPES.has(normalized) && !id.canShabib) {
    throw forbidden('This workspace section is restricted to Owner Shabib Siraj.')
  }

  // Personal / User-Targeted Upload
  if (normalized === 'users') {
    const requestedUid = Number(rawTargetUserId || rawEntityId || 0)
    const targetUid = requestedUid > 0 ? requestedUid : id.userId
    if (targetUid !== id.userId && !id.isFull && !id.canViewHr) {
      throw forbidden('You can only upload personal documents to your own account.')
    }
    const targetUser = q.get<{ id: number; name: string }>(`SELECT id, name FROM users WHERE id = ? AND deleted_at IS NULL`, targetUid)
    if (!targetUser) throw bad('Target staff member not found')
    return {
      linkEntity: 'users',
      linkId: targetUser.id,
      linkLabel: String(targetUser.name || `User #${targetUser.id}`),
      notifyUserId: targetUser.id !== id.userId ? targetUser.id : null,
    }
  }

  // Employee HR Upload (self allowed on own employee record, others strictly HR/Leadership)
  if (normalized === 'employees') {
    const empId = Number(rawEntityId || 0) || [...id.employeeIds][0] || 0
    if (empId <= 0) throw bad('Employee record not found')
    if (!id.employeeIds.has(empId) && !id.canViewHr) {
      throw forbidden('HR and staff PII attachments are restricted to leadership and HR.')
    }
    const emp = q.get<{ id: number; name: string; emp_no: string | null }>(`SELECT id, name, emp_no FROM employees WHERE id = ? AND deleted_at IS NULL`, empId)
    if (!emp) throw bad('Employee record not found')
    return {
      linkEntity: 'employees',
      linkId: emp.id,
      linkLabel: [emp.emp_no, emp.name].filter(Boolean).join(' – ') || `Employee #${emp.id}`,
      notifyUserId: resolveTargetUserForNotification('employees', emp.id, id.userId),
    }
  }

  if (RESTRICTED_HR_PII_ENTITIES.has(normalized) && !id.canViewHr) {
    throw forbidden('HR and staff PII attachments are restricted to leadership and HR.')
  }

  // Company Library (`link_entity = null`, visible across all staff in OS & Mobile)
  if (normalized === 'company') {
    if (!id.isFull && !id.canViewHr && id.isRestricted) {
      // Restricted staff default safely into their own personal folder so they can upload anytime without cluttering global SOP library
      return {
        linkEntity: 'users',
        linkId: id.userId,
        linkLabel: String(u.name || `User #${id.userId}`),
        notifyUserId: null,
      }
    }
    return {
      linkEntity: null,
      linkId: null,
      linkLabel: null,
      notifyUserId: null,
    }
  }

  // Tasks
  if (normalized === 'tasks') {
    const taskId = Number(rawEntityId || 0)
    if (!Number.isInteger(taskId) || taskId <= 0) throw bad('Invalid task id')
    const tk = q.get<{ id: number; title: string; assignee_id: number | null; created_by: number | null }>(
      `SELECT id, title, assignee_id, created_by FROM tasks WHERE id = ? AND deleted_at IS NULL`,
      taskId,
    )
    if (!tk) throw bad('Task not found')
    if (!id.isFull && Number(tk.assignee_id) !== id.userId && Number(tk.created_by) !== id.userId) {
      throw forbidden('You do not have permission to attach files to this task.')
    }
    return {
      linkEntity: 'tasks',
      linkId: tk.id,
      linkLabel: String(tk.title || `Task #${tk.id}`),
      notifyUserId: tk.assignee_id && Number(tk.assignee_id) !== id.userId ? Number(tk.assignee_id) : null,
    }
  }

  // Leads
  if (normalized === 'leads') {
    const leadId = Number(rawEntityId || 0)
    if (!Number.isInteger(leadId) || leadId <= 0) throw bad('Invalid lead id')
    const ld = q.get<{ id: number; lead_no: string | null; contact_name: string | null; company: string | null; owner_id: number | null; created_by: number | null }>(
      `SELECT id, lead_no, contact_name, company, owner_id, created_by FROM leads WHERE id = ? AND deleted_at IS NULL`,
      leadId,
    )
    if (!ld) throw bad('Lead not found')
    if (!id.isFull && !id.leadIds.has(ld.id)) {
      throw forbidden('You do not have permission to attach files to this lead.')
    }
    return {
      linkEntity: 'leads',
      linkId: ld.id,
      linkLabel: [ld.lead_no, ld.contact_name || ld.company].filter(Boolean).join(' – ') || `Lead #${ld.id}`,
      notifyUserId: ld.owner_id && Number(ld.owner_id) !== id.userId ? Number(ld.owner_id) : null,
    }
  }

  // Deals / Cases (`jobs`)
  if (normalized === 'jobs') {
    const jobId = Number(rawEntityId || 0)
    if (!Number.isInteger(jobId) || jobId <= 0) throw bad('Invalid deal id')
    const jb = q.get<{ id: number; job_no: string | null; deal_name: string | null }>(
      `SELECT id, job_no, deal_name FROM jobs WHERE id = ? AND deleted_at IS NULL`,
      jobId,
    )
    if (!jb) throw bad('Deal file not found')
    if (!id.isFull && !id.isIndependent && !id.jobIds.has(jb.id)) {
      throw forbidden('You do not have permission to attach files to this deal file.')
    }
    return {
      linkEntity: 'jobs',
      linkId: jb.id,
      linkLabel: [jb.job_no, jb.deal_name].filter(Boolean).join(' – ') || `Deal #${jb.id}`,
      notifyUserId: resolveTargetUserForNotification('jobs', jb.id, id.userId),
    }
  }

  // Chat attachments (`inside-chat`)
  if (normalized === 'inside-chat') {
    const cleanLabel = String(rawEntityId || '').trim().slice(0, 140)
    if (!cleanLabel || !canAccessInsideChatAttachment(cleanLabel, id)) {
      throw forbidden('You are not a participant in this chat channel.')
    }
    return {
      linkEntity: 'inside-chat',
      linkId: 0,
      linkLabel: cleanLabel,
      notifyUserId: null,
    }
  }

  // Social media
  if (normalized === 'social_media') {
    return {
      linkEntity: 'social_media',
      linkId: Number(rawEntityId) || 0,
      linkLabel: String(rawEntityId || 'Social Media').slice(0, 120),
      notifyUserId: null,
    }
  }

  // Fallback for unknown scopes: reject rather than storing corrupt link_entity
  throw bad(`Unsupported document upload target: ${rawScope}`)
}
