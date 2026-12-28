import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, tx, inDemo } from '../db'
import { getDef, listRecords, assertCan, createRecord, patchRecord, getRecord, can, SYSTEM_CTX } from '../engine'
import { idOf } from './helpers'
import { bad, forbidden, notFound, nowIso, nowLocal } from '../util'
import { notify } from '../notify'
import { eligibleForActivity } from '../domain/enterprise'
import { isAdminSwkUser, isOwnerSwkUser } from '../staff-access'
import { momentOf } from '../../shared/dates'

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
      return { id: u.id, name: u.name, department_id: u.department_id, work_capacity_points: u.work_capacity_points, work_items: assigned.length, jobs, tasks, overdue: assigned.filter(i => i.due_at && i.due_at < nowLocal() && !i.paused_at).length, points, capacity, utilization: Math.round(points / capacity * 100) }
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
          const dueMs = momentOf(String(r.due_at)).getTime()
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

  app.get('/api/work/recipients', async req => {
    assertCan(req.ctx, 'projects', 'view')
    return q.all<{ id: number; name: string; designation: string | null }>(
      `SELECT id, name, designation FROM users WHERE active = 1 AND party_id IS NULL AND deleted_at IS NULL AND id <> ? ORDER BY name ASC`,
      req.user!.id,
    )
  })

  app.get('/api/work/handovers', async req => {
    assertCan(req.ctx, 'projects', 'view')
    return listRecords(getDef('shift_handovers'), { pageSize: 100 }, req.ctx)
  })

  app.post('/api/work/handovers', async req => {
    assertCan(req.ctx, 'projects', 'create')
    const b = z.object({
      to_user_id: z.coerce.number().int().positive(),
      note: z.string().trim().min(10, 'Shift notes must be at least 10 characters').max(2000),
    }).parse(req.body ?? {})
    const me = req.user!
    if (b.to_user_id === me.id) throw bad('Choose a colleague to receive the handover')
    const recipient = q.get<{ id: number; name: string; email: string }>(
      `SELECT id, name, email FROM users WHERE id = ? AND active = 1 AND party_id IS NULL AND deleted_at IS NULL`,
      b.to_user_id,
    )
    if (!recipient) throw notFound('Recipient not found')

    return tx(() => {
      const myItems = listRecords(getDef('work_items'), { pageSize: 200 }, req.ctx).rows.filter(
        (i: any) => i.assignee_id === me.id && ['Open', 'In progress', 'Waiting'].includes(i.status),
      )
      const myTasks = q.all<any>(
        `SELECT id, title, status, priority, due_date AS due_at FROM tasks WHERE assignee_id = ? AND status NOT IN ('Done','Cancelled') AND deleted_at IS NULL ORDER BY due_date ASC LIMIT 50`,
        me.id,
      )
      const uEmail = String(me.email || '').trim().toLowerCase()
      const myJobs = can(me, 'sales', 'view')
        ? q.all<any>(
            `SELECT id, job_no, deal_name AS title, job_status, target_close AS due_at FROM jobs
             WHERE deleted_at IS NULL AND job_status NOT IN ('Completed','Cancelled')
               AND (created_by = ? OR agent_id IN (
                 SELECT id FROM agents WHERE deleted_at IS NULL AND (lower(email) = ? OR employee_id IN (SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL))
               ))
             ORDER BY id DESC LIMIT 40`,
            me.id,
            uEmail,
            me.id,
          )
        : []
      const criticalIssues = myItems.filter((i: any) => i.priority === 'Critical' || Boolean(i.breached_at))
      const snapshot = {
        items: myItems.map((i: any) => ({
          id: i.id,
          title: i.title,
          status: i.status,
          due_at: i.due_at,
          source_entity: i.source_entity,
          source_link: i.source_link,
        })),
        jobs: myJobs,
        tasks: myTasks.map(t => ({ ...t, source_link: `/e/tasks/${t.id}` })),
        critical_issues: criticalIssues.map((i: any) => ({
          id: i.id,
          title: i.title,
          status: i.status,
          due_at: i.due_at,
          source_entity: i.source_entity,
          source_link: i.source_link,
        })),
        pending_communications: [],
      }
      const sentAt = nowIso()
      const title = `${me.name} → ${recipient.name} (${sentAt.slice(0, 10)})`
      const created = createRecord(
        getDef('shift_handovers'),
        {
          title,
          from_user_id: me.id,
          to_user_id: recipient.id,
          status: 'Awaiting acknowledgement',
          note: b.note,
          sent_at: sentAt,
          snapshot,
        },
        { ...SYSTEM_CTX, user: me, ip: req.ip },
      )
      notify(recipient.id, `Shift handover from ${me.name}`, b.note.slice(0, 180), '/work/handovers', 'info')
      return created
    })
  })

  app.post('/api/work/handovers/:id/acknowledge', async req => {
    assertCan(req.ctx, 'projects', 'edit')
    const id = idOf((req.params as any).id)
    const b = z.object({
      note: z.string().trim().min(10, 'Acknowledgement note must be at least 10 characters').max(2000),
    }).parse(req.body ?? {})
    return tx(() => {
      const def = getDef('shift_handovers')
      const rec = getRecord(def, id, req.ctx, { children: false })
      if (rec.to_user_id !== req.user!.id) throw forbidden('Only the named recipient can acknowledge this handover')
      if (rec.status !== 'Awaiting acknowledgement') throw bad('This handover has already been acknowledged')
      const updated = patchRecord(
        def,
        id,
        { status: 'Acknowledged', acknowledged_at: nowIso(), acknowledgement: b.note },
        { ...SYSTEM_CTX, user: req.user, ip: req.ip },
      )
      if (rec.from_user_id) {
        notify(Number(rec.from_user_id), `Shift handover acknowledged by ${req.user!.name}`, b.note.slice(0, 180), '/work/handovers', 'info')
      }
      return updated
    })
  })
}