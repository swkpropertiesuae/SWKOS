import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, tx, inDemo } from '../db'
import { getDef, listRecords, assertCan, patchRecord, getRecord, can } from '../engine'
import { idOf } from './helpers'
import { bad, forbidden, nowIso } from '../util'
import { eligibleForActivity } from '../domain/enterprise'
import { isAdminSwkUser, isOwnerSwkUser } from '../../shared/swk-staff-access'

function isQueueManager(user: any): boolean {
  if (!user || user.party_id) return false
  if (isOwnerSwkUser(user) || isAdminSwkUser(user)) return true
  return inDemo() && user.permissions === '*'
}

export default async function (app: FastifyInstance) {
  app.get('/api/work/overview', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async req => {
    assertCan(req.ctx, 'projects', 'view')
    const reqPageSize = Number((req.query as any)?.pageSize)
    const pageSize = Number.isFinite(reqPageSize) && reqPageSize > 0 ? Math.min(Math.trunc(reqPageSize), 2000) : 500
    const items = listRecords(getDef('work_items'), { pageSize }, req.ctx).rows
    const team = isQueueManager(req.user)
    const userRows = team
      ? q.all(`SELECT id, name, email, department_id, work_capacity_points FROM users WHERE active = 1 AND party_id IS NULL AND deleted_at IS NULL`)
      : q.all(`SELECT id, name, email, department_id, work_capacity_points FROM users WHERE id = ? AND active = 1 AND deleted_at IS NULL`, req.user!.id)
    const canSales = can(req.ctx.user!, 'sales', 'view')
    const workload = userRows.map(u => {
      const assigned = items.filter(i => i.assignee_id === u.id && ['Open', 'In progress', 'Waiting'].includes(i.status))
      const uEmail = String(u.email || '').trim().toLowerCase()
      const jobs = canSales
        ? q.val<number>(
            `SELECT COUNT(*) FROM jobs
             WHERE agent_id IN (
               SELECT id FROM agents
                WHERE deleted_at IS NULL
                  AND (lower(email) = ? OR employee_id IN (SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL))
             )
               AND job_status NOT IN ('Completed','Cancelled') AND deleted_at IS NULL`,
            uEmail,
            u.id,
          ) ?? 0
        : 0
      const tasks = q.val<number>(`SELECT COUNT(*) FROM tasks WHERE assignee_id = ? AND status NOT IN ('Done','Cancelled') AND deleted_at IS NULL`, u.id) ?? 0
      const points = assigned.reduce((n, i) => n + (i.complexity || 1), 0) + jobs * 2 + tasks
      const capacity = u.work_capacity_points || 40
      return { id: u.id, name: u.name, department_id: u.department_id, work_capacity_points: u.work_capacity_points, work_items: assigned.length, jobs, tasks, overdue: assigned.filter(i => i.due_at && i.due_at < nowIso() && !i.paused_at).length, points, capacity, utilization: Math.round(points / capacity * 100) }
    })
    const departments = can(req.user, 'masters', 'view')
      ? q.all(`SELECT id, name FROM departments WHERE deleted_at IS NULL AND active = 1`)
      : (userRows[0]?.department_id ? q.all(`SELECT id, name FROM departments WHERE id = ? AND deleted_at IS NULL AND active = 1`, userRows[0].department_id) : [])
    return { items, workload, recommendations: [], can_manage: !!team, departments }
  })

  app.post('/api/work/items/:id/transition', async req => {
    assertCan(req.ctx, 'projects', 'edit')
    const team = isQueueManager(req.user)
    const b = z.object({ status: z.enum(['In progress', 'Waiting', 'Completed', 'Cancelled']), note: z.string().trim().max(2000).default('') }).parse(req.body)
    return tx(() => {
      const def = getDef('work_items')
      const r = getRecord(def, idOf((req.params as any).id), req.ctx, { children: false })
      if (!['Open', 'In progress', 'Waiting'].includes(r.status)) throw bad('Finished work cannot be transitioned')
      if (r.assignee_id !== req.user!.id && !team) throw forbidden('Only the owner or queue manager can change work state')
      if (b.status === r.status) throw bad('Work is already in this state')
      if (b.status === 'In progress' && r.assignee_id && !eligibleForActivity(r.assignee_id, r.activity, r.department_id)) throw bad('Owner no longer meets activity qualification rules')
      if (['Completed', 'Cancelled'].includes(b.status) && b.note.trim().length < 10) throw bad('Record a resolution of at least 10 characters')
      const patch: any = { status: b.status, resolution: b.note || r.resolution }
      if (b.status === 'Waiting' && !r.paused_at) patch.paused_at = nowIso()
      else if (r.paused_at && b.status !== 'Waiting') {
        patch.paused_at = null
        if (r.due_at) {
          const dueMs = Date.parse(String(r.due_at))
          const pausedMs = Date.parse(String(r.paused_at))
          if (Number.isFinite(dueMs) && Number.isFinite(pausedMs)) {
            patch.due_at = new Date(dueMs + Math.max(0, Date.now() - pausedMs)).toISOString()
          }
        }
      }
      if (!['Open', 'In progress', 'Waiting'].includes(b.status)) patch.completed_at = nowIso()
      return patchRecord(def, r.id, patch, req.ctx)
    })
  })
}