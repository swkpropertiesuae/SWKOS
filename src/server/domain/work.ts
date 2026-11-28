import { q } from '../db'
import { nowIso } from '../util'
import { getDef,createRecord,patchRecord,SYSTEM_CTX,type Ctx,type Rec } from '../engine'
import { WORK_SOURCES } from '../../shared/entities/work'
import { eligibleForActivity } from './enterprise'

const entityActivity: Record<string, string> = {
  jobs: 'Deal update', leads: 'New lead', opportunities: 'Opportunity', activities: 'Activity',
  invoices: 'Invoice', bills: 'Bill', receipts: 'Receipt', payments: 'Payment',
  contracts: 'Contract', tickets: 'Ticket', claims: 'Claim', tasks: 'Task',
  leases: 'Lease', viewings: 'Viewing', handovers: 'Handover', maintenance: 'Maintenance',
}

const doneByEntity: Record<string, string> = { jobs: 'Completed', leads: 'Converted', opportunities: 'Won', activities: 'Done',
  invoices: 'Paid', bills: 'Paid', receipts: 'Posted', payments: 'Posted',
  contracts: 'Signed', tickets: 'Closed', claims: 'Settled', tasks: 'Done',
  leases: 'Active', viewings: 'Completed', handovers: 'Completed', maintenance: 'Completed' }

const active = (s: string) => !['Done', 'Completed', 'Closed', 'Paid', 'Cancelled', 'Settled', 'Won', 'Lost'].some(d => s.includes(d))

function resolveAgentUserId(agentId: unknown): number | null {
  const id = Number(agentId)
  if (!Number.isInteger(id) || id <= 0) return null
  return q.val<number>(
    `SELECT e.user_id FROM agents a JOIN employees e ON e.id = a.employee_id WHERE a.id = ? AND a.deleted_at IS NULL AND e.deleted_at IS NULL AND e.user_id IS NOT NULL`,
    id,
  ) ?? null
}

function resolveInternalUser(userId: unknown): { id: number; department_id: number | null } | null {
  const id = Number(userId)
  if (!Number.isInteger(id) || id <= 0) return null
  const u = q.get<{ id: number; department_id: number | null; party_id: number | null; active: number }>(
    `SELECT id, department_id, party_id, active FROM users WHERE id = ? AND deleted_at IS NULL`,
    id,
  )
  if (!u || !u.active || u.party_id != null) return null
  return { id: u.id, department_id: u.department_id }
}

export function createWorkItemFrom(entity: string, rec: Rec, _ctx: Ctx) {
  if (!WORK_SOURCES.includes(entity)) return
  const activity = entityActivity[entity] ?? entity
  const doneTarget = doneByEntity[entity] ?? 'Done'
  const rawOwner = rec.assignee_id ?? rec.operator_id ?? resolveAgentUserId(rec.agent_id) ?? rec.created_by
  const u = resolveInternalUser(rawOwner)
  const owner = u?.id ?? null
  const department = u?.department_id ?? q.val<number>(`SELECT id FROM departments WHERE deleted_at IS NULL ORDER BY id LIMIT 1`)
  const key = `${entity}:${rec.id}`
  const existing = q.get<{ id: number; status: string }>(`SELECT id, status FROM work_items WHERE dedupe_key = ? AND deleted_at IS NULL`, key)
  const isDone = sourceDone(entity, rec) !== null || rec.status === doneTarget || rec.job_status === doneTarget
  if (existing) {
    if (isDone && active(existing.status)) patchRecord(getDef('work_items'), existing.id, { status: 'Completed', completed_at: nowIso(), resolution: 'Source workflow completed automatically', paused_at: null }, SYSTEM_CTX)
    return
  }
  if (isDone || !department) return
  const label = rec._title || rec.title || rec.job_no || rec.invoice_no || rec.bill_no || rec.ticket_no || `#${rec.id}`
  createRecord(getDef('work_items'), { title: `${activity}: ${label}`, source_entity: entity, source_id: rec.id, activity, department_id: department, assignee_id: owner, complexity: 1, dedupe_key: key }, SYSTEM_CTX)
}

export const workHooks = {
  beforeSave({ rec, old, isNew }: any) {
    if (isNew) rec.status = 'Open'
    if (!isNew && old?.status !== rec.status && rec.status === 'Completed' && !rec.completed_at) rec.completed_at = nowIso()
  },
}

export const slaHooks = {}

// ---------------------------------------------------------------- syncWorkQueues for Real Estate

function sourceDone(entity: string, rec: Rec): 'Completed' | null {
  if (entity === 'jobs') return rec.job_status === 'Completed' || rec.job_status === 'Cancelled' ? 'Completed' : null
  if (entity === 'leases') return rec.status === 'Active' || rec.status === 'Terminated' || rec.status === 'Cancelled' ? 'Completed' : null
  if (entity === 'mandates') return rec.status === 'Completed' || rec.status === 'Cancelled' ? 'Completed' : null
  if (entity === 'invoices') return rec.status === 'Paid' || rec.status === 'Void' ? 'Completed' : null
  if (entity === 'bills') return rec.status === 'Paid' || rec.status === 'Void' ? 'Completed' : null
  if (entity === 'tickets') return rec.status === 'Closed' || rec.status === 'Resolved' ? 'Completed' : null
  if (entity === 'tasks') return rec.status === 'Done' || rec.status === 'Cancelled' ? 'Completed' : null
  return null
}

export function syncWorkQueues(entity: string, rec: Rec) {
  let activity = '', code = 'OPS', owner: number | null = null
  if (entity === 'jobs') { activity = 'Deal update'; code = 'SAL'; owner = resolveAgentUserId(rec.agent_id) ?? rec.created_by ?? null }
  else if (entity === 'mandates') { activity = 'Mandate update'; code = 'SAL'; owner = resolveAgentUserId(rec.agent_id) ?? rec.created_by ?? null }
  else if (entity === 'leases') { activity = 'Lease update'; code = 'PM'; owner = resolveAgentUserId(rec.agent_id) ?? rec.created_by ?? null }
  else if (entity === 'invoices') { activity = 'Invoice'; code = 'ACC'; owner = rec.created_by ?? null }
  else if (entity === 'bills') { activity = 'Bill'; code = 'ACC'; owner = rec.created_by ?? null }
  else if (entity === 'tickets') { activity = 'Ticket'; code = 'SUP'; owner = rec.assigned_to ?? rec.created_by ?? null }
  else if (entity === 'tasks') { activity = 'Task'; code = 'PRJ'; owner = rec.assignee_id ?? rec.created_by ?? null }
  else return
  
  const key = `${entity}:${rec.id}:${activity}`
  const existing = q.get<{ id: number; status: string }>(`SELECT id, status FROM work_items WHERE dedupe_key = ? AND deleted_at IS NULL`, key)
  const done = sourceDone(entity, rec)
  if (existing) {
    if (done && active(existing.status)) patchRecord(getDef('work_items'), existing.id, { status: done, completed_at: nowIso(), resolution: 'Source workflow completed automatically', paused_at: null }, SYSTEM_CTX)
    return
  }
  if (done || !WORK_SOURCES.includes(entity)) return
  const department = q.val<number>(`SELECT id FROM departments WHERE code = ? AND deleted_at IS NULL`, code) ?? q.val<number>(`SELECT id FROM departments WHERE deleted_at IS NULL ORDER BY id LIMIT 1`)
  if (!department) return
  const u = resolveInternalUser(owner)
  owner = u ? u.id : null
  if (owner && !eligibleForActivity(owner, activity, department)) owner = null
  const label = rec._title || rec.title || rec.job_no || rec.invoice_no || rec.bill_no || rec.ticket_no || `#${rec.id}`
  createRecord(getDef('work_items'), { title: `${activity}: ${label}`, source_entity: entity, source_id: rec.id, activity, department_id: department, assignee_id: owner, complexity: 1, dedupe_key: key }, SYSTEM_CTX)
}
