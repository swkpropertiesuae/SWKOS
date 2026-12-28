/**
 * My team, on the website and in the app: who is in which team and their day, one person's complete activity record
 * (sign-ins, attendance, calls, follow-ups, daily work, leads given, every change they made), the team builder,
 * and reports from a leader to the Owner, who asks for an explanation, issues a warning or closes them.
 */
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { emitChange } from '../changefeed'
import { q, tx } from '../db'
import { addDaysIso, normalizeDailyActivities, parseStaffReport } from '../domain/daily-plan-audit'
import { activityPeople, canBuildTeams, seesClientsOf } from '../domain/team'
import { can, createRecord, getDef, patchRecord } from '../engine'
import { notify } from '../notify'
import { canViewEmployeeRecords, isAdminSwkUser, isExemptFromOperationalTracking, isManagerSwkUser, isOwnerSwkUser, MANAGER_EMAILS, OWNER_EMAILS, recordVisibility } from '../staff-access'
import { bad, forbidden, HttpError, notFound, nowIso, safeJson, todayStr } from '../util'
import { RESTRICTED_HR_PII_ENTITIES } from '../../shared/access'
import { attendanceClock } from './chat'
import { isFieldDuty } from './field-gps'
import { idOf } from './helpers'
import { describeBrowser } from './qr-login'

const KINDS = { login: 'Sign-ins', attendance: 'Attendance', call: 'Calls', followup: 'Follow-ups', work: 'Daily work', lead: 'Leads given', field: 'Site visits', change: 'Changes made' } as const
type Kind = keyof typeof KINDS
interface TeamEvent { id: string; at: string; day: string; time: string; kind: Kind; title: string; detail: string }

const dubaiIso = (day: string) => new Date(`${day}T00:00:00+04:00`).toISOString()
/** Stored times are UTC with a Z, or Dubai wall-clock without one. */
const stamp = (v: unknown) => {
  const s = String(v ?? '')
  const d = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s.length <= 10 ? `${s}T00:00` : s.replace(' ', 'T')}+04:00`)
  const iso = Number.isNaN(d.getTime()) ? s : d.toISOString()
  return { at: iso, day: Number.isNaN(d.getTime()) ? s.slice(0, 10) : todayStr(d), time: s.length <= 10 ? '' : attendanceClock(s) }
}
const join = (...parts: unknown[]) => parts.map(p => String(p || '').trim()).filter(Boolean).join(' · ')
const device = (ua: unknown) => { const s = String(ua ?? ''); return !s ? '' : /okhttp|Expo|SWK/i.test(s) ? 'SWK app' : describeBrowser(s) }

const Range = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })
const Report = z.object({ userId: z.coerce.number().int().positive(), category: z.string(), details: z.string().trim().min(5, 'Write what happened.').max(4000), eventIds: z.array(z.string().max(80)).max(50).default([]), from: Range.shape.from, to: Range.shape.to })
const Decision = z.object({ action: z.enum(['explain', 'warn', 'close']), note: z.string().trim().max(4000).default(''), level: z.string().optional() })

export default async function (app: FastifyInstance) {
  const staff = (req: any) => {
    const u = req.user
    if (!u) throw new HttpError(401, 'Please sign in')
    if (u.party_id || u.apiKey) throw forbidden('Company staff access required')
    return u
  }
  const employeeOf = (userId: number) => q.get<any>(`SELECT * FROM employees WHERE user_id = ? AND deleted_at IS NULL ORDER BY id LIMIT 1`, userId)
  const categories = () => (getDef('employee_warnings').fields.find(f => f.name === 'category')!.options ?? []).map((o: any) => String(o.value ?? o))
  const levels = () => (getDef('employee_warnings').fields.find(f => f.name === 'level')!.options ?? []).map((o: any) => String(o.value ?? o))
  const personFor = (me: any, id: number) => {
    const p = activityPeople(me).find(x => x.id === id)
    if (!p) throw forbidden('You can open only your own team.')
    return p
  }
  const n = (sql: string, ...a: unknown[]) => Number(q.val(sql, ...a) ?? 0)

  /** Everyone whose activity I may open, with their leader and today's numbers. */
  app.get('/api/v1/team/people', async req => {
    const me = staff(req), today = todayStr(), start = dubaiIso(today)
    const people = activityPeople(me), ids = new Set(people.map(p => p.id))
    const emps = new Map(q.all<any>(`SELECT e.id, e.user_id, e.designation, e.manager_id, d.name AS department FROM employees e LEFT JOIN departments d ON d.id = e.department_id WHERE e.deleted_at IS NULL AND e.user_id IS NOT NULL ORDER BY e.id DESC`).map(e => [Number(e.user_id), e]))
    const userOfEmp = new Map([...emps.values()].map(e => [Number(e.id), Number(e.user_id)]))
    return {
      today, me: Number(me.id), canBuild: canBuildTeams(me), decides: isOwnerSwkUser(me) || isAdminSwkUser(me), categories: categories(), levels: levels(),
      people: people.map(p => {
        const e = emps.get(p.id), leader = e?.manager_id ? userOfEmp.get(Number(e.manager_id)) ?? null : null
        const att = e ? q.get<any>(`SELECT check_in, check_out, status FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL LIMIT 1`, e.id, today) : null
        const report = q.get<any>(`SELECT system_snapshot FROM daily_reports WHERE user_id = ? AND report_date = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`, p.id, today)
        const work = normalizeDailyActivities(parseStaffReport(report).activities)
        return {
          id: p.id, name: p.name, designation: String(e?.designation ?? ''), department: String(e?.department ?? ''),
          leaderId: leader, leaderName: leader && !ids.has(leader) ? String(q.val(`SELECT name FROM users WHERE id = ?`, leader) ?? '') : '',
          // the Owner, Admin, the Operations Manager and the Independent advisor keep their place when teams are built
          fixed: isExemptFromOperationalTracking({ email: p.email }) || isManagerSwkUser({ email: p.email }),
          canLead: !!e && !isExemptFromOperationalTracking({ email: p.email }),
          checkIn: att?.check_in ? attendanceClock(String(att.check_in)) : null, checkOut: att?.check_out ? attendanceClock(String(att.check_out)) : null, attendance: String(att?.status ?? ''),
          calls: n(`SELECT COUNT(*) FROM call_logs WHERE user_id = ? AND called_at >= ?`, p.id, start) + n(`SELECT COUNT(*) FROM pbx_calls WHERE user_id = ? AND started_at >= ?`, p.id, start) + work.filter(w => w.category === 'Call').reduce((s, w) => s + w.qty, 0),
          work: work.length,
          followUpsDue: n(`SELECT COUNT(*) FROM leads WHERE deleted_at IS NULL AND owner_id = ? AND next_follow_up IS NOT NULL AND next_follow_up <> '' AND next_follow_up <= ? AND status NOT IN ('Converted','Lost','Unqualified','Cancelled')`, p.id, today),
          leads: n(`SELECT COUNT(*) FROM leads WHERE deleted_at IS NULL AND owner_id = ? AND status NOT IN ('Converted','Lost','Unqualified','Cancelled')`, p.id),
          numbersLeft: n(`SELECT COUNT(*) FROM call_numbers n JOIN call_lists l ON l.id = n.list_id WHERE l.deleted_at IS NULL AND n.assigned_to = ? AND n.last_called_at IS NULL`, p.id),
          lastSeen: q.val<string>(`SELECT MAX(last_seen) FROM sessions WHERE user_id = ?`, p.id) ?? q.val<string>(`SELECT last_login_at FROM users WHERE id = ?`, p.id) ?? null,
        }
      }),
    }
  })

  /** One person's record between two dates, newest first. */
  function activity(me: any, userId: number, from: string, to: string): TeamEvent[] {
    const a = dubaiIso(from), b = dubaiIso(addDaysIso(to, 1)), named = seesClientsOf(me, userId), emp = employeeOf(userId)
    const out: TeamEvent[] = []
    const add = (id: string, kind: Kind, when: unknown, title: string, detail = '') => { out.push({ id, kind, ...stamp(when), title, detail }) }
    const who = (...v: unknown[]) => (named ? join(...v) : 'Client details are hidden')
    const seeIp = recordVisibility(me) === 'all' || canViewEmployeeRecords(me)

    for (const r of q.all<any>(`SELECT * FROM login_events WHERE user_id = ? AND at >= ? AND at < ? ORDER BY id DESC LIMIT 200`, userId, a, b))
      add(`login:${r.id}`, 'login', r.at, Number(r.success) ? 'Signed in' : 'Sign-in failed', join(device(r.user_agent), !Number(r.success) && r.reason, seeIp && r.ip && `IP ${r.ip}`))
    if (emp) {
      for (const r of q.all<any>(`SELECT * FROM attendance WHERE employee_id = ? AND att_date >= ? AND att_date <= ? AND deleted_at IS NULL`, emp.id, from, to)) {
        if (r.check_in) add(`in:${r.id}`, 'attendance', r.check_in, 'Checked in', join(r.status, r.checkin_mode, Number(r.late_minutes) > 0 && `${r.late_minutes} minutes late`))
        if (r.check_out) add(`out:${r.id}`, 'attendance', r.check_out, 'Checked out', join(r.hours && `${r.hours} hours`, r.note))
        if (!r.check_in) add(`day:${r.id}`, 'attendance', r.att_date, String(r.status), String(r.note ?? ''))
      }
      for (const r of q.all<any>(`SELECT * FROM field_sessions WHERE employee_id = ? AND duty_date >= ? AND duty_date <= ? AND deleted_at IS NULL`, emp.id, from, to))
        add(`field:${r.id}`, 'field', r.started_at || r.scheduled_start || r.duty_date, isFieldDuty(r) ? 'Field duty, live location on' : 'Site visit', join(r.assigned_location, r.status, r.ended_at && `ended ${attendanceClock(String(r.ended_at))}`))
    }
    for (const r of q.all<any>(`SELECT * FROM pbx_calls WHERE user_id = ? AND started_at >= ? AND started_at < ? ORDER BY id DESC LIMIT 500`, userId, a, b))
      add(`pbx:${r.id}`, 'call', r.started_at, r.direction === 'in' ? 'Incoming call' : 'Outgoing call', join(who(r.contact_name, Number(r.is_vault_masked) ? '' : r.direction === 'in' ? r.caller_id : r.destination), Number(r.duration_sec) ? `${Math.floor(r.duration_sec / 60)} min ${r.duration_sec % 60} sec` : 'Not answered', r.disposition))
    for (const r of q.all<any>(`SELECT g.*, c.name, c.phone, l.name AS list_name FROM call_logs g JOIN call_numbers c ON c.id = g.number_id JOIN call_lists l ON l.id = g.list_id WHERE g.user_id = ? AND g.called_at >= ? AND g.called_at < ? ORDER BY g.id DESC LIMIT 1000`, userId, a, b)) {
      add(`list:${r.id}`, 'call', r.called_at, `Called from ${r.list_name}: ${r.status}`, join(who(r.name, r.phone), named && r.remark))
      if (r.follow_up_date) add(`next:${r.id}`, 'followup', r.called_at, `Set a follow-up for ${r.follow_up_date.split('-').reverse().join('/')}`, who(r.name, r.phone))
    }
    for (const r of q.all<any>(`SELECT * FROM cold_calls WHERE deleted_at IS NULL AND owner_id = ? AND last_called_at >= ? AND last_called_at < ? AND id NOT IN (SELECT cold_call_id FROM call_numbers WHERE cold_call_id IS NOT NULL) ORDER BY id DESC LIMIT 500`, userId, a, b))
      add(`cold:${r.id}`, 'call', r.last_called_at, `Cold call: ${r.status}`, join(who(r.contact_name, r.phone), named && r.remarks))
    for (const r of q.all<any>(`SELECT * FROM activities WHERE deleted_at IS NULL AND (owner_id = ? OR created_by = ?) AND substr(COALESCE(start_at, created_at), 1, 10) >= ? AND substr(COALESCE(start_at, created_at), 1, 10) <= ? ORDER BY id DESC LIMIT 500`, userId, userId, from, to))
      add(`act:${r.id}`, ['Call', 'Video call', 'WhatsApp'].includes(r.type) ? 'call' : 'followup', r.start_at || r.created_at, join(r.type, r.outcome), join(who(r.contact_name, r.phone), named && r.subject, named && r.notes))
    for (const r of q.all<any>(`SELECT id, report_date, status, submitted_at, updated_at, system_snapshot FROM daily_reports WHERE deleted_at IS NULL AND user_id = ? AND report_date >= ? AND report_date <= ?`, userId, from, to)) {
      for (const w of normalizeDailyActivities(parseStaffReport(r).activities))
        add(`work:${r.id}:${w.id}`, w.category === 'Follow-up' ? 'followup' : 'work', `${r.report_date}${/^\d{1,2}:\d{2}$/.test(w.time) ? `T${w.time.padStart(5, '0')}` : ''}`, join(w.category, w.qty > 1 && `${w.qty}`, w.outcome !== 'Completed' && w.outcome), join(who(w.clientOrProject, w.phone), named && w.details))
      if (!/draft/i.test(String(r.status))) add(`report:${r.id}`, 'work', r.submitted_at || r.updated_at, 'Submitted the daily report', String(r.status))
    }
    for (const r of q.all<any>(`SELECT a.*, l.name AS list_name, u.name AS by_name FROM call_assignments a JOIN call_lists l ON l.id = a.list_id LEFT JOIN users u ON u.id = a.by_user_id WHERE a.user_id = ? AND a.created_at >= ? AND a.created_at < ?`, userId, a, b))
      add(`given:${r.id}`, 'lead', r.created_at, `${r.action}: ${r.quantity} numbers from ${r.list_name}`, `By ${r.by_name ?? 'the office'}`)
    for (const r of q.all<any>(`SELECT g.id, g.assigned_at, g.created_at, g.assignment_mode, g.reason, l.lead_no, l.contact_name FROM lead_assignment_logs g LEFT JOIN leads l ON l.id = g.lead_id WHERE g.to_user_id = ? AND g.created_at >= ? AND g.created_at < ? AND g.deleted_at IS NULL`, userId, a, b))
      add(`lead:${r.id}`, 'lead', r.created_at, `Given lead ${r.lead_no ?? ''}`.trim(), join(who(r.contact_name), r.assignment_mode))
    // Given by hand: a lead created for them, or its owner changed to them (stored as [before, after]).
    for (const r of q.all<any>(`SELECT x.id, x.at, x.user_name, x.changes, l.lead_no, l.contact_name, l.owner_id, l.created_at FROM audit_log x JOIN leads l ON l.id = x.record_id WHERE x.entity = 'leads' AND x.at >= ? AND x.at < ? AND (x.action = 'create' OR x.changes LIKE '%"owner_id"%') AND (x.user_id IS NULL OR x.user_id <> ?) ORDER BY x.id DESC LIMIT 2000`, a, b, userId)) {
      const owner = safeJson<any>(r.changes, {})?.owner_id
      if (Number(Array.isArray(owner) ? owner[1] : r.owner_id) === userId) add(`leadby:${r.id}`, 'lead', r.at, `Given lead ${r.lead_no ?? ''}`.trim(), join(who(r.contact_name), `By ${r.user_name}`))
    }
    for (const r of q.all<any>(`SELECT * FROM audit_log WHERE user_id = ? AND at >= ? AND at < ? ORDER BY id DESC LIMIT 1000`, userId, a, b)) {
      const def = (() => { try { return getDef(r.entity) } catch { return null } })()
      const open = def && can(me, def.module, 'view') && (!RESTRICTED_HR_PII_ENTITIES.has(def.key) || canViewEmployeeRecords(me)) && named
      const changes = Object.entries(safeJson<Record<string, unknown>>(r.changes, {})).filter(([k]) => !k.startsWith('_'))
      const label = (k: string) => def?.fields.find(f => f.name === k)?.label ?? k.replace(/_/g, ' ')
      const val = (v: unknown) => { const s = v === null || v === undefined || v === '' ? 'empty' : typeof v === 'object' ? JSON.stringify(v) : String(v); return s.length > 60 ? `${s.slice(0, 60)}…` : s }
      const verb = r.action === 'create' ? 'Added' : r.action === 'update' ? 'Changed' : r.action === 'delete' ? 'Deleted' : String(r.action).replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase())
      add(`log:${r.id}`, 'change', r.at, `${verb} ${(def?.label ?? String(r.entity).replace(/_/g, ' ')).toLowerCase()}`,
        !open ? (changes.length ? `${changes.length} fields` : '') : join(r.record_label, changes.slice(0, 5).map(([k, v]) => Array.isArray(v) && v.length === 2 ? `${label(k)}: ${val(v[0])} → ${val(v[1])}` : label(k)).join('; '), changes.length > 5 && `${changes.length - 5} more`))
    }
    return out.sort((x, y) => y.at.localeCompare(x.at))
  }
  const range = (query: unknown) => {
    const r = Range.parse(query), today = todayStr(), to = r.to && r.to <= today ? r.to : today
    const from = r.from && r.from <= to ? r.from : to
    if (from < addDaysIso(to, -92)) throw bad('Choose three months or less.')
    return { from, to }
  }

  app.get('/api/v1/team/activity/:userId', async req => {
    const me = staff(req), id = idOf((req.params as any).userId), p = personFor(me, id), { from, to } = range(req.query)
    const all = activity(me, id, from, to), kind = String((req.query as any).kind ?? '')
    const counts = Object.fromEntries(Object.keys(KINDS).map(k => [k, all.filter(e => e.kind === k).length]))
    const shown = kind in KINDS ? all.filter(e => e.kind === kind) : all
    return {
      userId: id, name: p.name, from, to, clientsHidden: !seesClientsOf(me, id), canReport: id !== Number(me.id) && !isExemptFromOperationalTracking({ email: p.email }),
      kinds: Object.entries(KINDS).map(([key, label]) => ({ key, label, count: counts[key] })), total: shown.length, events: shown.slice(0, 500),
    }
  })

  /** Team builder: the leader and everyone under them, in one save. People taken out go back to the Operations Manager. */
  app.post('/api/v1/team/build', async req => {
    const me = staff(req)
    if (!canBuildTeams(me)) throw forbidden('Only the Owner, Admin and HR set up teams.')
    const b = z.object({ leaderId: z.coerce.number().int().positive(), memberIds: z.array(z.coerce.number().int().positive()).max(200) }).parse(req.body)
    const emailOf = (id: number) => String(q.val(`SELECT email FROM users WHERE id = ? AND deleted_at IS NULL AND active = 1 AND party_id IS NULL`, id) ?? '')
    const leaderEmail = emailOf(b.leaderId), leader = employeeOf(b.leaderId)
    if (!leader || !leaderEmail || isExemptFromOperationalTracking({ email: leaderEmail })) throw bad('Choose a leader from the staff list.')
    const members = [...new Set(b.memberIds)].filter(id => id !== b.leaderId).map(id => {
      const e = employeeOf(id), email = emailOf(id)
      if (!e || !email || isExemptFromOperationalTracking({ email }) || isManagerSwkUser({ email })) throw bad('One of the people chosen cannot be put in a team.')
      return e
    })
    const head = (emails: ReadonlySet<string>) => q.val<number>(`SELECT id FROM employees WHERE deleted_at IS NULL AND lower(email) IN (${[...emails].map(() => '?').join(',')}) ORDER BY id LIMIT 1`, ...emails)
    const fallback = head(MANAGER_EMAILS) ?? head(OWNER_EMAILS) ?? null, leaderIsManager = Number(leader.id) === Number(fallback)
    const chosen = new Set(members.map(m => Number(m.id)))
    const ctx = { ...req.ctx, system: true }, def = getDef('employees')
    // putting a person's own leader under them would close a circle, so the new leader moves up first
    let up = Number(leader.manager_id) || 0
    for (const seen = new Set<number>(); up && !seen.has(up);) { if (chosen.has(up)) break; seen.add(up); up = Number(q.val(`SELECT manager_id FROM employees WHERE id = ? AND deleted_at IS NULL`, up)) || 0 }
    const joined = members.filter(m => Number(m.manager_id) !== Number(leader.id))
    const left = leaderIsManager ? [] : q.all<any>(`SELECT id, user_id FROM employees WHERE manager_id = ? AND deleted_at IS NULL`, leader.id).filter(e => !chosen.has(Number(e.id)))
    tx(() => {
      if (chosen.has(up)) patchRecord(def, Number(leader.id), { manager_id: fallback }, ctx)
      for (const m of joined) patchRecord(def, Number(m.id), { manager_id: leader.id }, ctx)
      for (const e of left) patchRecord(def, Number(e.id), { manager_id: fallback }, ctx)
    })
    for (const m of joined) notify(Number(m.user_id), 'Your team changed', `You now report to ${leader.name}.`, '/my-team', 'info')
    if ((joined.length || left.length) && b.leaderId !== Number(me.id)) notify(b.leaderId, 'Your team changed', `You lead ${members.length} ${members.length === 1 ? 'person' : 'people'} now.`, '/my-team', 'info')
    return { ok: true, members: members.length, joined: joined.length, left: left.length }
  })

  // ── Reports to the Owner ──
  const decides = (u: any) => isOwnerSwkUser(u) || isAdminSwkUser(u)
  const REPORTS = `SELECT r.*, s.name AS staff_name, b.name AS by_name FROM team_reports r LEFT JOIN users s ON s.id = r.staff_user_id LEFT JOIN users b ON b.id = r.reported_by`
  const ownersAndAdmins = () => q.all<any>(`SELECT id, email FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL`).filter(u => OWNER_EMAILS.has(String(u.email).toLowerCase()) || isAdminSwkUser(u)).map(u => Number(u.id))
  const link = (id: number) => `/my-team?tab=reports&report=${id}`
  const touch = (id: number, uid: number) => emitChange('team_reports', 'hr', id, 'update', uid)

  /** Owner and Admin see every report; a leader the ones they sent; the person reported only what they must explain. */
  app.get('/api/v1/team/reports', async req => {
    const me = staff(req), all = decides(me), uid = Number(me.id)
    const rows = q.all<any>(`${REPORTS} ${all ? '' : `WHERE r.reported_by = ? OR (r.staff_user_id = ? AND r.status <> 'With Owner' AND r.owner_note <> '')`} ORDER BY r.id DESC LIMIT 200`, ...(all ? [] : [uid, uid]))
    return {
      decides: all, canWarn: isOwnerSwkUser(me), levels: levels(),
      reports: rows.map(r => {
        const about = Number(r.staff_user_id) === uid && !all && Number(r.reported_by) !== uid
        return {
          id: Number(r.id), staffId: Number(r.staff_user_id), staff: r.staff_name ?? '', by: about ? '' : r.by_name ?? '', category: r.category, status: r.status, createdAt: r.created_at,
          details: about ? '' : r.details, events: about ? [] : safeJson<TeamEvent[]>(r.events_json, []), ownerNote: r.owner_note, reply: r.staff_reply, warningId: r.warning_id ? Number(r.warning_id) : null,
          canReply: Number(r.staff_user_id) === uid && r.status === 'Explanation asked',
        }
      }),
    }
  })

  app.post('/api/v1/team/reports', async req => {
    const me = staff(req), b = Report.parse(req.body), p = personFor(me, b.userId)
    if (b.userId === Number(me.id) || isExemptFromOperationalTracking({ email: p.email })) throw bad('Choose a person from your team.')
    if (!categories().includes(b.category)) throw bad('Choose a reason.')
    const { from, to } = range(b), pick = new Set(b.eventIds)
    // the events are copied from the server's own record, never from what the browser sent
    const events = pick.size ? activity(me, b.userId, from, to).filter(e => pick.has(e.id)) : []
    const now = nowIso()
    const id = q.insert(`INSERT INTO team_reports (staff_user_id, reported_by, category, details, events_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`, b.userId, me.id, b.category, b.details, JSON.stringify(events), now, now)
    for (const o of ownersAndAdmins()) if (o !== Number(me.id)) notify(o, `${me.name} reported ${p.name}`, `${b.category}: ${b.details.slice(0, 160)}`, link(Number(id)), 'approval')
    touch(Number(id), Number(me.id))
    return { id: Number(id) }
  })

  app.post('/api/v1/team/reports/:id/decision', async req => {
    const me = staff(req), b = Decision.parse(req.body), r = q.get<any>(`${REPORTS} WHERE r.id = ?`, idOf((req.params as any).id))
    if (!decides(me)) throw forbidden('Only the Owner and Admin decide on reports.')
    if (!r) throw notFound('Report not found')
    if (['Closed', 'Warning issued'].includes(r.status)) throw bad(`This report is already ${String(r.status).toLowerCase()}.`)
    if (b.action !== 'close' && b.note.length < 3) throw bad(b.action === 'explain' ? 'Write what the person must explain.' : 'Write the warning.')
    let warningId: number | null = null
    if (b.action === 'warn') {
      if (!isOwnerSwkUser(me)) throw forbidden('Only the Owner issues warnings.')
      const emp = employeeOf(Number(r.staff_user_id))
      if (!emp) throw bad('This person has no employee record.')
      // the warning register notifies the employee and lets them acknowledge or dispute it
      warningId = createRecord(getDef('employee_warnings'), { employee_id: emp.id, employee_name: emp.name, category: r.category, level: b.level && levels().includes(b.level) ? b.level : undefined, incident_date: String(r.created_at).slice(0, 10), description: b.note, owner_notes: `From report ${r.id} by ${r.by_name}: ${r.details}` }, req.ctx).id
    }
    const status = b.action === 'explain' ? 'Explanation asked' : b.action === 'warn' ? 'Warning issued' : 'Closed', now = nowIso()
    q.run(`UPDATE team_reports SET status = ?, owner_note = CASE WHEN ? <> '' THEN ? ELSE owner_note END, warning_id = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?`, status, b.note, b.note, warningId, me.id, now, now, r.id)
    if (b.action === 'explain') notify(Number(r.staff_user_id), 'The Owner asks for an explanation', b.note.slice(0, 200), link(Number(r.id)), 'approval')
    if (Number(r.reported_by) !== Number(me.id)) notify(Number(r.reported_by), `Your report about ${r.staff_name}: ${status.toLowerCase()}`, b.note.slice(0, 200), link(Number(r.id)), 'info')
    touch(Number(r.id), Number(me.id))
    return { ok: true, status, warningId }
  })

  app.post('/api/v1/team/reports/:id/reply', async req => {
    const me = staff(req), reply = z.object({ reply: z.string().trim().min(3, 'Write your explanation.').max(4000) }).parse(req.body).reply
    const id = idOf((req.params as any).id), now = nowIso()
    const r = q.get<any>(`SELECT * FROM team_reports WHERE id = ? AND staff_user_id = ? AND status = 'Explanation asked'`, id, me.id)
    if (!r) throw notFound('There is nothing to explain here.')
    q.run(`UPDATE team_reports SET status = 'Explained', staff_reply = ?, replied_at = ?, updated_at = ? WHERE id = ?`, reply, now, now, id)
    for (const o of ownersAndAdmins()) notify(o, `${me.name} sent an explanation`, reply.slice(0, 200), link(id), 'approval')
    touch(id, Number(me.id))
    return { ok: true }
  })
}
