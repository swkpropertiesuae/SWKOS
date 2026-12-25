/**
 * Shared by the website and the mobile app:
 *  - the OS menu for the signed-in person (the app's Home), record screens for any list, and opening an OS page from the app;
 *  - the monthly attendance sheet with the salary deduction.
 */
import crypto from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { COOKIE } from '../app'
import { createSession, loadUser } from '../auth'
import { config } from '../config'
import { q, tx } from '../db'
import { attendanceMonth, refuseOwnDay, attendancePolicy, type MonthRow } from '../domain/attendance-month'
import { audit, can, createRecord, getDef, patchRecord } from '../engine'
import { getSetting, setSettings } from '../settings'
import { emitChange } from '../changefeed'
import { bad, forbidden, HttpError, toCsv, todayStr } from '../util'
import { launcherApps, setNavLayout } from '../../shared/os-menu'
import { explainControl, explainPage } from '../../shared/button-guide'
import { accessFlags, canViewEmployeeRecords, INDEPENDENT_EMAILS, isAdminSwkUser, isOwnerSwkUser, OWNER_EMAILS, recordVisibility } from '../staff-access'
import { canLookup } from './crud'
import { customListsFor, readLayout } from './layout'
import { applyEntityLayout, readEntityLayouts } from './owner-custom'

const LINK_TTL_MS = 60_000
type Link = { userId: number; deviceId: string | null; path: string; at: number }
/** shortcut: one-minute links live in memory, enough for the single server; move to the DB if there are ever two. */
const links = new Map<string, Link>()

export default async function (app: FastifyInstance) {
  const staff = (req: any) => {
    const u = req.user
    if (!u) throw new HttpError(401, 'Please sign in')
    if (u.party_id || u.apiKey) throw forbidden('Company staff access required')
    return u
  }

  // Plain-word explanation of one button for the phone app; the web OS uses the same texts directly.
  app.get('/api/v1/guide/explain', async req => {
    const { label = '', to = '', kind = 'button' } = req.query as Record<string, string>
    const u = staff(req)
    // Only pages this person has in the menu.
    for (const app of to ? launcherApps(m => can(u, m, 'view'), { ...u, access: accessFlags(u) }) : []) {
      const item = app.items.find(i => i.to === to)
      if (item) return explainPage({ label: item.label, desc: item.desc, section: app.key, to: item.to }, label.trim().slice(0, 80) || item.label)
    }
    return explainControl({ label, kind: kind === 'field' || kind === 'tab' ? kind : 'button' })
  })

  /** Every OS option this person has, grouped as on the website. */
  app.get('/api/v1/launcher', async req => {
    const u = staff(req)
    setNavLayout(readLayout(), customListsFor(u))
    return { apps: launcherApps(m => can(u, m, 'view'), { ...u, access: accessFlags(u) }).map(({ key, label, blurb, icon, items }) => ({ key, label, blurb, icon, items: items.map(i => ({ label: i.label, to: i.to, icon: i.icon, desc: i.desc ?? '' })) })) }
  })

  /** Labels and columns of one list, for the app's record screens. The records themselves come from /api/e. */
  app.get('/api/v1/entity/:key', async req => {
    const u = staff(req)
    const def = getDef(String((req.params as any).key))
    if (def.child || !canLookup(u, def) || !can(u, def.module, 'view')) throw forbidden('You do not have access to this list.')
    const d = applyEntityLayout(def, readEntityLayouts()[def.key])
    return {
      key: d.key, label: d.label, plural: d.plural, description: d.description ?? '', statusField: d.statusField ?? null,
      canCreate: !d.readonlyApi && can(u, d.module, 'create'),
      fields: d.fields.filter(f => !f.secret && !f.hidden && f.type !== 'json').map(f => ({ name: f.name, label: f.label, type: f.type, list: !!f.list, section: f.section ?? '' })),
    }
  })

  // ── Open an OS page from the app: a one-minute, single-use link that signs the phone's browser in as the same person ──
  app.post('/api/v1/os-link', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const u = staff(req)
    if ((req as any).isDemo) throw forbidden('Not available in the demo workspace.')
    const { path } = z.object({ path: z.string().max(300).regex(/^\/(?![/\\])(?!api\/)[^\\\s]*$/, 'Unknown page') }).parse(req.body)
    const now = Date.now()
    for (const [k, l] of links) if (now - l.at > LINK_TTL_MS) links.delete(k)
    const code = crypto.randomBytes(32).toString('base64url')
    links.set(crypto.createHash('sha256').update(code).digest('hex'), { userId: u.id, deviceId: req.sessionDeviceId ?? null, path, at: now })
    reply.header('cache-control', 'no-store')
    return { url: `/api/public/app-open/${code}` }
  })
  app.get('/api/public/app-open/:code', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const key = crypto.createHash('sha256').update(String((req.params as any).code)).digest('hex')
    const l = links.get(key)
    links.delete(key)
    const user = l && Date.now() - l.at <= LINK_TTL_MS ? loadUser(l.userId) : null
    reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer')
    if (!l || !user || user.party_id) return reply.redirect('/login')
    const s = createSession(user.id, req.ip, String(req.headers['user-agent'] ?? ''), l.deviceId)
    const secure = config.cookieSecure ?? (config.isProd && (req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https'))
    reply.setCookie(COOKIE, s.token, { httpOnly: true, sameSite: 'lax', secure: !!secure, path: '/', expires: s.expires })
    audit({ user, ip: req.ip } as any, getDef('users'), user.id, 'app-open-os-page', { path: l.path }, user.name)
    return reply.redirect(l.path)
  })

  // ── Monthly attendance: a row per person, a column per day, then totals and the deduction ──
  const canEditMonth = (u: any) => canViewEmployeeRecords(u) && can(u, 'hr', 'edit')
  app.get('/api/v1/attendance/month', async (req, reply) => {
    const u = staff(req)
    const qs = req.query as Record<string, string | undefined>
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(qs.month ?? '') ? qs.month! : todayStr().slice(0, 7)
    const all = canViewEmployeeRecords(u)
    const outside = recordVisibility(u) === 'team' ? new Set(q.all<any>(`SELECT id, email FROM users`).filter(x => OWNER_EMAILS.has(String(x.email).toLowerCase()) || INDEPENDENT_EMAILS.has(String(x.email).toLowerCase())).map(x => Number(x.id))) : null
    // Owner, Admin, HR and the Manager see the staff; everyone else sees their own month.
    const rows = attendanceMonth(month).filter(r => (all ? !outside?.has(Number(r.userId)) : r.userId === Number(u.id)))
    if (qs.format === 'csv') {
      const dates = rows[0]?.days.map(d => d.date) ?? []
      reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="attendance-${month}.csv"`)
      return toCsv(
        ['Emp no.', 'Name', 'Designation', ...dates.map(d => d.slice(8)), 'Present', 'Late', 'Late minutes', 'Half days', 'Absent', 'Paid leave', 'Unpaid leave', 'Hours', 'Gross salary (AED)', 'Deduction days', 'Deduction (AED)', 'Pay after deduction (AED)'],
        rows.map(r => [r.empNo, r.name, r.designation, ...r.days.map(d => (d.in ? `${d.code} ${d.in}${d.out ? `-${d.out}` : ''}` : d.code)), r.present, r.late, r.lateMinutes, r.half, r.absent, r.paidLeave, r.unpaidLeave, r.hours, r.gross, r.deductionDays, r.deduction, r.net]),
      )
    }
    const sum = (k: keyof MonthRow) => Math.round(rows.reduce((s, r) => s + Number(r[k]), 0) * 100) / 100
    return {
      month, today: todayStr(), scope: all ? 'team' : 'self', canEdit: all && canEditMonth(u), canSetPolicy: isOwnerSwkUser(u) || isAdminSwkUser(u), policy: attendancePolicy(), rows,
      totals: { present: sum('present'), late: sum('late'), absent: sum('absent'), paidLeave: sum('paidLeave'), unpaidLeave: sum('unpaidLeave'), hours: sum('hours'), gross: sum('gross'), deduction: sum('deduction'), net: sum('net') },
    }
  })

  /** Correct one day for one person, or make the day a public holiday for everybody. */
  app.post('/api/v1/attendance/month/mark', async req => {
    const u = staff(req)
    if (!canEditMonth(u)) throw forbidden('Only the Owner, Admin, Manager and HR can change attendance.')
    const b = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), employeeId: z.number().int().positive().optional(), status: z.enum(['Present', 'Half day', 'Remote', 'Field Site Visit', 'On leave', 'Absent', 'Public holiday', 'Working day']) }).parse(req.body)
    if (b.status === 'Public holiday' || b.status === 'Working day') {
      const p = attendancePolicy()
      setSettings({ attendance_policy: { ...p, holidays: [...p.holidays.filter(d => d !== b.date), ...(b.status === 'Public holiday' ? [b.date] : [])].sort() } })
      audit(req.ctx, getDef('attendance'), 0, b.status === 'Public holiday' ? 'holiday-set' : 'holiday-removed', { date: b.date }, b.date)
      emitChange('attendance', 'hr', 0, 'update')
      return { ok: true }
    }
    if (!b.employeeId) throw bad('Choose the staff member.')
    if (b.date > todayStr()) throw bad('This day has not come yet.')
    refuseOwnDay(u, b.employeeId)
    if (!attendanceMonth(b.date.slice(0, 7)).some(r => r.employeeId === b.employeeId)) throw bad('Staff member not found.')
    tx(() => {
      const row = q.get<any>(`SELECT id, note FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL`, b.employeeId, b.date)
      const ctx = { ...req.ctx, system: true }
      const patch = { status: b.status, checkin_mode: 'Manager Override', note: `${row?.note ? `${row.note}\n` : ''}Set to ${b.status} by ${u.name}` }
      if (row) patchRecord(getDef('attendance'), row.id, patch, ctx)
      else createRecord(getDef('attendance'), { employee_id: b.employeeId, att_date: b.date, ...patch }, ctx)
    })
    return { ok: true }
  })

  app.put('/api/v1/attendance/policy', async req => {
    const u = staff(req)
    if (!isOwnerSwkUser(u) && !isAdminSwkUser(u)) throw forbidden('Only the Owner and Admin can change the deduction rule.')
    const { latesPerDay } = z.object({ latesPerDay: z.number().int().min(0).max(31) }).parse(req.body)
    const before = getSetting('attendance_policy') ?? null
    setSettings({ attendance_policy: { ...attendancePolicy(), latesPerDay } })
    audit(req.ctx, getDef('attendance'), 0, 'late-rule', { before, latesPerDay }, 'Late rule')
    emitChange('attendance', 'hr', 0, 'update')
    return { policy: attendancePolicy() }
  })
}
