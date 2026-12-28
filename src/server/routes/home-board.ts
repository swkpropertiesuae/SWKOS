import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, tableExists } from '../db'
import { HttpError, forbidden, fromCents, monthStart, nowIso, safeJson, todayStr, nowLocal } from '../util'
import { notify } from '../notify'
import { getDef, patchRecord } from '../engine'
import { canAccessSwkAdminLogic, canViewEmployeeRecords, hardcodedAccountFor, isIndependentExecutiveUser } from '../staff-access'
import { SWK_OS_TEAM_PROFILES } from '../team-profiles'
import { dubaiNowFrom, dueOccurrence, minutesBetween } from '../../shared/note-alarms'
import { isOwnerUser } from '../domain/owner-custom'
import { idOf } from './helpers'
import { dubaiTime } from '../../shared/dates'

/**
 * Home screen board: the three departments with every staff member's daily tasks, tasks completed
 * today and closings; the "assigned from → to" task feed; and sticky notes / alerts / alarms.
 */
export const DEPARTMENTS = [
  { key: 'OFFPLAN', label: 'Off-Plan Sales', match: /off.?plan/i },
  { key: 'SECONDARY', label: 'Secondary Sales', match: /secondary|resale/i },
  { key: 'LEASING', label: 'Leasing', match: /leas|rent/i },
] as const
type DeptKey = (typeof DEPARTMENTS)[number]['key'] | 'UNASSIGNED'
const ASSIGN_KEY = 'home_board_departments'

const staffOnly = (req: FastifyRequest) => {
  if (!req.user || req.user.party_id) throw new HttpError(403, 'Staff only')
  return req.user
}
const safeAll = <T = any>(table: string, sql: string, ...args: unknown[]): T[] => {
  try { return tableExists(table) ? q.all<T>(sql, ...args) : [] } catch { return [] }
}
const isLead = (u: any) => isOwnerUser(u) || canAccessSwkAdminLogic(u)

function readAssignments(): Record<string, DeptKey> {
  return safeJson<Record<string, DeptKey>>(q.val<string>(`SELECT value FROM settings WHERE key = ?`, ASSIGN_KEY) ?? '{}', {}) ?? {}
}

export function buildBoard(viewer: any) {
  const today = todayStr(), mStart = monthStart(today)
  const users = q.all<any>(`SELECT id, name, email, designation, work_phone FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL ORDER BY name`)
    .filter(u => !/^demo@|^admin@|^system@/i.test(String(u.email)) && !isIndependentExecutiveUser(u))
  const agents = safeAll<any>('agents', `SELECT a.id, a.name, lower(a.email) AS email, a.department_division, e.user_id FROM agents a LEFT JOIN employees e ON e.id = a.employee_id WHERE a.deleted_at IS NULL`)
  const assigned = readAssignments()
  const agentOf = (u: any) => agents.find(a => (a.user_id && Number(a.user_id) === Number(u.id)) || (a.email && a.email === String(u.email).toLowerCase()))
  const tasks = safeAll<any>('tasks', `SELECT assignee_id, status, due_date, completed_at FROM tasks WHERE deleted_at IS NULL AND assignee_id IS NOT NULL AND (status <> 'Done' OR dubai_day(completed_at) >= ?)`, today)
  const commissions = safeAll<any>('agent_commissions', `SELECT agent_id, gross_commission, transaction_date, status FROM agent_commissions WHERE deleted_at IS NULL AND status <> 'Cancelled' AND transaction_date >= ?`, mStart)
  const showMoney = isLead(viewer)
  // today's office attendance by user, so the Team section shows who is in
  const att = safeAll<any>('attendance', `SELECT e.user_id, a.status, a.check_in, a.check_out FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE a.deleted_at IS NULL AND a.att_date = ? AND e.user_id IS NOT NULL`, today)
  const waiting = new Set(safeAll<any>('attendance_events', `SELECT e.user_id FROM attendance_events v JOIN employees e ON e.id = v.employee_id WHERE v.deleted_at IS NULL AND v.work_date = ? AND v.field_review = 'Pending'`, today).map(r => Number(r.user_id)))
  const attOf = (id: number) => att.find(a => Number(a.user_id) === Number(id))
  const dayStatus = (a: any) => !a ? 'Not checked in' : a.check_out ? 'Checked out' : a.status === 'Late' ? 'Late' : a.status === 'On leave' || a.status === 'Public holiday' ? 'On leave' : a.status === 'Field Site Visit' || a.status === 'Remote' ? 'In the field' : a.status === 'Absent' ? 'Absent' : 'In office'
  const staff = users.map(u => {
    const ag = agentOf(u)
    let dept: DeptKey | 'MANAGEMENT' = assigned[String(u.id)] ?? 'UNASSIGNED'
    // the Owner, Admin and Manager (Haseeb) accounts are management, not department staff, unless the Owner places them in one
    const role = hardcodedAccountFor(u.email)?.roleName ?? null
    const lead = role === 'Owner' || role === 'Admin' || role === 'Manager'
    if (!assigned[String(u.id)] && (lead || /^(shabib|admin)@/i.test(String(u.email)))) dept = 'MANAGEMENT'
    else if (!assigned[String(u.id)] && ag?.department_division) dept = DEPARTMENTS.find(d => d.match.test(ag.department_division))?.key ?? 'UNASSIGNED'
    const mine = tasks.filter(t => Number(t.assignee_id) === Number(u.id))
    const dueToday = mine.filter(t => t.status !== 'Done' && t.due_date === today).length
    const overdue = mine.filter(t => t.status !== 'Done' && t.due_date && t.due_date < today).length
    const open = mine.filter(t => t.status !== 'Done').length
    const completedToday = mine.filter(t => t.status === 'Done' && t.completed_at && dubaiTime(t.completed_at).slice(0, 10) === today).length
    const closes = ag ? commissions.filter(c => Number(c.agent_id) === Number(ag.id)) : []
    return {
      user_id: u.id, name: u.name, designation: u.designation ?? null, dept, role: lead ? role : null,
      phone: u.work_phone || null, email: u.email, today_status: !attOf(u.id) && waiting.has(Number(u.id)) ? 'Waiting for approval' : dayStatus(attOf(u.id)),
      daily_tasks: dueToday + overdue, due_today: dueToday, overdue, open_tasks: open, completed_today: completedToday,
      closings_mtd: closes.length, closing_value_mtd: showMoney ? closes.reduce((s, c) => s + fromCents(c.gross_commission), 0) : null,
    }
  })
  const depts = [...DEPARTMENTS.map(d => ({ key: d.key as DeptKey, label: d.label })), { key: 'UNASSIGNED' as DeptKey, label: 'Not yet in a department' }].map(d => {
    const members = staff.filter(s => s.dept === d.key)
    return {
      ...d, staff: members,
      totals: {
        daily_tasks: members.reduce((s, m) => s + m.daily_tasks, 0),
        completed_today: members.reduce((s, m) => s + m.completed_today, 0),
        closings_mtd: members.reduce((s, m) => s + m.closings_mtd, 0),
        closing_value_mtd: showMoney ? members.reduce((s, m) => s + (m.closing_value_mtd ?? 0), 0) : null,
      },
    }
  }).filter(d => d.key !== 'UNASSIGNED' || d.staff.length)
  return { date: today, month_start: mStart, departments: depts, management: staff.filter(s => s.dept === 'MANAGEMENT'), can_assign: isOwnerUser(viewer), show_money: showMoney }
}

function taskFeed(viewer: any) {
  const lead = isLead(viewer)
  const today = todayStr()
  const rows = safeAll<any>('tasks', `
    SELECT t.id, t.title, t.status, t.priority, t.due_date, t.kind, t.completed_at, t.created_at, t.link_label,
      cu.id AS from_id, cu.name AS from_name, au.id AS to_id, au.name AS to_name
    FROM tasks t LEFT JOIN users cu ON cu.id = t.created_by LEFT JOIN users au ON au.id = t.assignee_id
    WHERE t.deleted_at IS NULL AND (t.status <> 'Done' OR dubai_day(t.completed_at) >= ?)
      ${lead ? '' : 'AND (t.assignee_id = ? OR t.created_by = ?)'}
    ORDER BY CASE WHEN t.status = 'Done' THEN 1 ELSE 0 END, COALESCE(t.due_date, '9999-12-31'), t.id DESC
    LIMIT 60`, today, ...(lead ? [] : [viewer.id, viewer.id]))
  return rows.map(r => ({ ...r, overdue: r.status !== 'Done' && r.due_date && r.due_date < today, mine: Number(r.to_id) === Number(viewer.id) }))
}

// ------------------------------------------------------------------ sticky notes
const COLORS = ['yellow', 'pink', 'blue', 'green', 'purple', 'orange'] as const
const noteSchema = z.object({
  title: z.string().trim().max(120).default(''),
  body: z.string().trim().max(2000).default(''),
  color: z.enum(COLORS).default('yellow'),
  kind: z.enum(['note', 'alert', 'alarm']).default('note'),
  remind_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable().optional(),
  repeat: z.enum(['none', 'daily', 'weekdays', 'weekly']).default('none'),
  pinned: z.boolean().default(false),
  for_user_id: z.number().int().positive().nullable().optional(),
  broadcast: z.boolean().default(false),
}).strict()

function noteOut(r: any, uid: number) {
  const doneBy = safeJson<number[]>(r.done_by, []) ?? []
  return {
    id: r.id, title: r.title, body: r.body, color: r.color, kind: r.kind, remind_at: r.remind_at, repeat: r.repeat, pinned: !!r.pinned,
    broadcast: !!r.broadcast, for_user_id: r.for_user_id, for_name: r.for_name ?? null, owner_id: r.owner_id, owner_name: r.owner_name,
    done: doneBy.includes(uid), mine: Number(r.owner_id) === uid, created_at: r.created_at, updated_at: r.updated_at,
  }
}
function visibleNote(id: number, uid: number) {
  const r = q.get<any>(`SELECT n.*, fu.name AS for_name FROM sticky_notes n LEFT JOIN users fu ON fu.id = n.for_user_id WHERE n.id = ? AND n.deleted_at IS NULL`, id)
  if (!r || !(Number(r.owner_id) === uid || Number(r.for_user_id) === uid || r.broadcast)) throw new HttpError(404, 'Note not found')
  return r
}

// ------------------------------------------------------------------ my warnings (staff see and acknowledge only their own)
function myWarnings(user: any) {
  if (!tableExists('employee_warnings')) return []
  return q.all<any>(`SELECT w.id, w.warning_no, w.level, w.category, w.incident_date, w.issue_date, w.description, w.policy_reference, w.expected_improvement,
      w.consequence, w.review_date, w.status, w.acknowledged_at, w.employee_response, w.issued_by_name, w.employee_name, w.designation, w.department
    FROM employee_warnings w WHERE w.deleted_at IS NULL AND w.status <> 'Withdrawn'
      AND w.employee_id IN (SELECT id FROM employees WHERE deleted_at IS NULL AND (user_id = ? OR lower(email) = lower(?)))
    ORDER BY w.issue_date DESC, w.id DESC`, user.id, String(user.email ?? ''))
}

export default async function (app: FastifyInstance) {
  /** Team page. Contact details only for HR, management and the person themselves. */
  app.get('/api/team/directory', async req => {
    const u = staffOnly(req)
    const all = canViewEmployeeRecords(u)
    return SWK_OS_TEAM_PROFILES.map(({ email, phone, ...p }) => {
      const acc = hardcodedAccountFor(email)
      const contact = acc && (all || email!.toLowerCase() === u.email.toLowerCase())
      return {
        ...p,
        phone: p.onWebsite ? phone : undefined,
        role: acc?.roleName ?? null,
        designation: acc?.designation ?? null,
        contact: contact ? { email: acc.displayEmail, emp_no: acc.empNo, phone: q.val<string>(`SELECT work_phone FROM users WHERE lower(email) = ? AND deleted_at IS NULL`, acc.email) ?? null } : null,
      }
    })
  })

  app.get('/api/my/warnings', async req => ({ warnings: myWarnings(staffOnly(req)) }))
  app.post('/api/my/warnings/:id/acknowledge', async req => {
    const user = staffOnly(req)
    const id = idOf((req.params as any).id)
    const b = z.object({ response: z.string().trim().max(4000).default(''), dispute: z.boolean().default(false) }).parse(req.body ?? {})
    const w = myWarnings(user).find(x => x.id === id)
    if (!w) throw new HttpError(404, 'Warning not found')
    if (w.acknowledged_at && !b.dispute) throw new HttpError(400, 'You have already acknowledged this warning')
    if (b.dispute && b.response.length < 10) throw new HttpError(400, 'Explain why you dispute the warning (at least 10 characters)')
    const status = b.dispute ? 'Employee disputes' : 'Acknowledged by employee'
    const at = nowLocal()
    patchRecord(getDef('employee_warnings'), id, { status, acknowledged_at: at, employee_response: b.response || w.employee_response || null }, { user, system: true, auditReason: `${user.name} ${b.dispute ? 'disputed' : 'acknowledged'} the warning` })
    for (const o of q.all<{ id: number }>(`SELECT id FROM users WHERE deleted_at IS NULL AND active = 1 AND lower(email) IN ('shabib@swk.properties', 'demo@swkpropertiesuae.com')`)) {
      notify(o.id, `${user.name} ${b.dispute ? 'disputes' : 'acknowledged'} warning ${w.warning_no}`, b.response.slice(0, 200), '/warnings', 'approval')
    }
    return { warnings: myWarnings(user) }
  })

  app.get('/api/home/board', async req => buildBoard(staffOnly(req)))

  app.put('/api/home/board/assign', async req => {
    const user = staffOnly(req)
    if (!isOwnerUser(user)) throw forbidden('Only the Owner can move staff between departments')
    const b = z.object({ user_id: z.number().int().positive(), dept: z.enum(['OFFPLAN', 'SECONDARY', 'LEASING', 'UNASSIGNED']) }).parse(req.body ?? {})
    const all = readAssignments()
    if (b.dept === 'UNASSIGNED') delete all[String(b.user_id)]; else all[String(b.user_id)] = b.dept
    q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, ASSIGN_KEY, JSON.stringify(all), nowIso())
    return buildBoard(user)
  })

  app.get('/api/home/tasks', async req => ({ tasks: taskFeed(staffOnly(req)) }))

  app.get('/api/home/notes', async req => {
    const user = staffOnly(req)
    const rows = q.all<any>(`SELECT n.*, fu.name AS for_name FROM sticky_notes n LEFT JOIN users fu ON fu.id = n.for_user_id
      WHERE n.deleted_at IS NULL AND (n.owner_id = ? OR n.for_user_id = ? OR n.broadcast = 1) ORDER BY n.pinned DESC, n.id DESC LIMIT 200`, user.id, user.id)
    return { notes: rows.map(r => noteOut(r, user.id)), can_broadcast: isLead(user), people: isLead(user) ? q.all(`SELECT id, name FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL ORDER BY name`) : [] }
  })

  app.post('/api/home/notes', async (req, reply) => {
    const user = staffOnly(req)
    const b = noteSchema.parse(req.body ?? {})
    if (!b.title && !b.body) throw new HttpError(400, 'Write something on the note')
    if ((b.broadcast || (b.for_user_id && b.for_user_id !== user.id)) && !isLead(user)) throw forbidden('Only the Owner and management can send a note to someone else')
    if (b.kind !== 'note' && !b.remind_at) throw new HttpError(400, 'Choose when the alert or alarm should go off')
    const now = nowIso()
    const id = q.insert(`INSERT INTO sticky_notes(owner_id, owner_name, for_user_id, broadcast, title, body, color, kind, remind_at, repeat, pinned, done_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      user.id, user.name, b.broadcast ? null : (b.for_user_id ?? user.id), b.broadcast ? 1 : 0, b.title, b.body, b.color, b.kind, b.remind_at ?? null, b.repeat, b.pinned ? 1 : 0, '[]', now, now)
    const target = b.broadcast ? null : b.for_user_id
    if (target && target !== user.id) notify(target, `${user.name} left you a ${b.kind === 'note' ? 'note' : b.kind}`, b.title || b.body.slice(0, 120), '/home', 'info')
    reply.status(201)
    return noteOut(visibleNote(id, user.id), user.id)
  })

  app.put('/api/home/notes/:id', async req => {
    const user = staffOnly(req)
    const cur = visibleNote(idOf((req.params as any).id), user.id)
    const raw = (req.body ?? {}) as Record<string, unknown>
    const now = nowIso()
    // Anyone who can see the note can tick it done (for themselves) or undo that.
    if (typeof raw.done === 'boolean' && Object.keys(raw).length === 1) {
      const set = new Set(safeJson<number[]>(cur.done_by, []) ?? [])
      raw.done ? set.add(user.id) : set.delete(user.id)
      q.run(`UPDATE sticky_notes SET done_by = ?, updated_at = ? WHERE id = ?`, JSON.stringify([...set]), now, cur.id)
      return noteOut(visibleNote(cur.id, user.id), user.id)
    }
    if (Number(cur.owner_id) !== user.id) throw forbidden('Only the person who wrote this note can change it')
    const b = noteSchema.partial().parse(raw)
    const next = { ...cur, ...b, pinned: b.pinned === undefined ? cur.pinned : b.pinned ? 1 : 0 }
    q.run(`UPDATE sticky_notes SET title = ?, body = ?, color = ?, kind = ?, remind_at = ?, repeat = ?, pinned = ?, done_by = ?, updated_at = ? WHERE id = ?`,
      next.title, next.body, next.color, next.kind, next.remind_at ?? null, next.repeat, next.pinned, b.remind_at !== undefined ? '[]' : cur.done_by, now, cur.id)
    return noteOut(visibleNote(cur.id, user.id), user.id)
  })

  app.delete('/api/home/notes/:id', async req => {
    const user = staffOnly(req)
    const cur = visibleNote(idOf((req.params as any).id), user.id)
    if (Number(cur.owner_id) !== user.id && !isOwnerUser(user)) throw forbidden('Only the person who wrote this note can delete it')
    q.run(`UPDATE sticky_notes SET deleted_at = ? WHERE id = ?`, nowIso(), cur.id)
    return { ok: true }
  })
}

/**
 * Phone / browser push for sticky-note alerts and alarms, so they ring even when SWK OS is closed.
 * Runs every minute; each occurrence is sent once per person (notification dedupe key), within 15 minutes of its time.
 */
export function stickyAlarmTick(now = new Date()) {
  if (!tableExists('sticky_notes')) return 0
  const nowLocal = dubaiNowFrom(now)
  const notes = q.all<any>(`SELECT * FROM sticky_notes WHERE deleted_at IS NULL AND kind IN ('alert', 'alarm') AND remind_at IS NOT NULL`)
  let sent = 0
  let everyone: number[] | null = null
  for (const n of notes) {
    const occ = dueOccurrence({ kind: n.kind, remind_at: n.remind_at, repeat: n.repeat }, nowLocal)
    if (!occ || minutesBetween(occ, nowLocal) > 15) continue
    const doneBy = new Set(safeJson<number[]>(n.done_by, []) ?? [])
    everyone ??= q.all<{ id: number }>(`SELECT id FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL`).map(u => u.id)
    const recipients = n.broadcast ? everyone : [n.for_user_id ?? n.owner_id]
    for (const uid of recipients) {
      if (!uid || doneBy.has(uid)) continue
      const title = `${n.kind === 'alarm' ? '⏰ Alarm' : '🔔 Alert'} · ${occ.slice(11)} — ${n.title || 'Reminder'}`
      notify(uid, title, n.body || (n.owner_id !== uid ? `From ${n.owner_name}` : ''), '/home', n.kind === 'alarm' ? 'alarm' : 'info', `note:${n.id}:${occ}`, { pushTag: `swk-note-${n.id}` })
      sent++
    }
  }
  return sent
}
