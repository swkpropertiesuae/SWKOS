/**
 * One month of attendance per person: a code for every day, the hours, and the salary deduction that follows from it.
 * The monthly attendance sheet and payroll generation both use this, so the slip always matches the sheet.
 *
 * Rules: Monday to Saturday are working days. An absent day or an approved unpaid leave day costs one day of pay,
 * a half day costs half. Paid leave, public holidays, remote and field days cost nothing. Late arrivals are listed and
 * cost nothing unless the Owner sets "N late days = 1 day of pay". One day of pay = gross salary / working days in the month.
 */
import { q } from '../db'
import { getSetting } from '../settings'
import { forbidden, r2, todayStr } from '../util'
import { isAdminSwkUser, isExemptFromOperationalTracking, isOwnerSwkUser } from '../staff-access'

/** Nobody writes their own attendance by hand, HR and the Manager included: it comes from the check-in. Only the Owner and the Admin may. */
export function refuseOwnDay(u: { id: number; email: string; role_name?: string | null } | null | undefined, employeeId: unknown) {
  if (!u || isOwnerSwkUser(u) || isAdminSwkUser(u)) return
  if (q.get(`SELECT 1 FROM employees WHERE id = ? AND (user_id = ? OR lower(email) = lower(?))`, Number(employeeId), u.id, u.email)) throw forbidden('Your own attendance comes from the check-in. The Owner or the Admin corrects it for you.')
}

/** P present, L late, F field visit, R remote, H half day, A absent, V paid leave, U unpaid leave, O weekly off, PH public holiday, '' not counted. */
export type DayCode = 'P' | 'L' | 'F' | 'R' | 'H' | 'A' | 'V' | 'U' | 'O' | 'PH' | ''
export interface MonthDay { date: string; code: DayCode; in: string; out: string; lateMinutes: number; hours: number }
export interface MonthRow {
  employeeId: number; userId: number | null; name: string; empNo: string; designation: string
  days: MonthDay[]
  present: number; late: number; lateMinutes: number; half: number; absent: number; paidLeave: number; unpaidLeave: number; hours: number
  /** No check-in at all this month: absences are not charged until HR confirms, because the person may not use check-in. */
  noRecord: boolean
  gross: number; dayPay: number; deductionDays: number; deduction: number; net: number
}
export interface AttendancePolicy { latesPerDay: number; holidays: string[] }

export const attendancePolicy = (): AttendancePolicy => {
  const p = getSetting<any>('attendance_policy') ?? {}
  return { latesPerDay: Math.max(0, Math.trunc(Number(p.latesPerDay)) || 0), holidays: Array.isArray(p.holidays) ? p.holidays.filter((d: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(d))) : [] }
}

/** "09:58" in Dubai time from a stored check-in (local "2026-12-01T09:58" or a UTC instant). */
export function clock24(s: unknown): string {
  const v = String(s ?? '').trim()
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(v) && v.includes('T')) {
    const d = new Date(v)
    if (!Number.isNaN(d.getTime())) return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
  }
  return /(\d{2}:\d{2})/.exec(v.includes('T') ? v.split('T')[1]! : v)?.[1] ?? ''
}
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

export function monthDates(period: string): string[] {
  const [y, m] = period.split('-').map(Number) as [number, number]
  return Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${period}-${String(i + 1).padStart(2, '0')}`)
}
const isSunday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0

export const grossOf = (e: any) => {
  const commissionOnly = e.compensation_model === 'Commission Only (50/50 Company Visa – 0 Basic)' && !(Number(e.basic_salary) > 0)
  const basic = commissionOnly ? 0 : Number(e.basic_salary ?? 0) / 100
  const allowances = (Number(e.housing_allowance ?? 0) + Number(e.transport_allowance ?? 0) + Number(e.other_allowance ?? 0)) / 100
  return { basic, allowances, gross: r2(basic + allowances) }
}

export function attendanceMonth(period: string, today = todayStr()): MonthRow[] {
  const dates = monthDates(period)
  const first = dates[0]!, last = dates.at(-1)!
  const policy = attendancePolicy()
  const holidays = new Set(policy.holidays)
  const workingDays = dates.filter(d => !isSunday(d)).length
  // Before the office started using check-in nobody was "absent".
  const started = q.val<string>(`SELECT MIN(att_date) FROM attendance WHERE deleted_at IS NULL AND check_in IS NOT NULL`) ?? '9999-12-31'
  const staff = q.all<any>(`SELECT * FROM employees WHERE deleted_at IS NULL AND status IN ('Active','On leave','Probation') ORDER BY name`)
  const users = new Map(q.all<any>(`SELECT u.id, u.email, r.name AS role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id`).map(u => [Number(u.id), u]))
  const att = new Map(q.all<any>(`SELECT * FROM attendance WHERE deleted_at IS NULL AND att_date >= ? AND att_date <= ? ORDER BY id`, first, last).map(a => [`${a.employee_id}|${a.att_date}`, a]))
  const leave = q.all<any>(`SELECT employee_id, type, from_date, to_date FROM leave_requests WHERE status = 'Approved' AND deleted_at IS NULL AND from_date <= ? AND to_date >= ?`, last, first)

  return staff
    .filter(e => !isExemptFromOperationalTracking({ ...users.get(Number(e.user_id)), ...e, email: e.email || users.get(Number(e.user_id))?.email }))
    .map(e => {
      const days = dates.map((date): MonthDay => {
        const a = att.get(`${e.id}|${date}`)
        const day: MonthDay = { date, code: '', in: clock24(a?.check_in), out: clock24(a?.check_out), lateMinutes: 0, hours: r2(Number(a?.hours) || 0) }
        const away = leave.find(l => Number(l.employee_id) === Number(e.id) && l.from_date <= date && l.to_date >= date)
        const status = String(a?.status ?? '')
        if (status === 'Half day') day.code = 'H'
        else if (status === 'Absent') day.code = 'A'
        else if (status === 'Public holiday') day.code = 'PH'
        else if (status === 'On leave') day.code = away?.type === 'Unpaid' ? 'U' : 'V'
        else if (a && (day.in || status === 'Remote' || status === 'Field Site Visit')) {
          const late = day.in && !isSunday(date) && !Number(a.client_variable_hours) && status !== 'Field Site Visit' && status !== 'Remote' && minutes(day.in) > 605 ? minutes(day.in) - 600 : 0
          day.lateMinutes = late
          day.code = status === 'Remote' ? 'R' : status === 'Field Site Visit' ? 'F' : late || status === 'Late' ? 'L' : 'P'
        } else if (isSunday(date)) day.code = 'O'
        else if (holidays.has(date)) day.code = 'PH'
        else if (away) day.code = away.type === 'Unpaid' ? 'U' : 'V'
        else if (a) day.code = 'P' // entered by hand without a time
        else if (date < today && date >= started && (!e.join_date || date >= String(e.join_date).slice(0, 10))) day.code = 'A'
        // Sundays never cost pay, even inside a leave.
        if (isSunday(date) && ['A', 'U', 'V', 'H'].includes(day.code)) day.code = 'O'
        return day
      })
      const n = (...codes: DayCode[]) => days.filter(d => codes.includes(d.code)).length
      const noRecord = !days.some(d => d.in)
      const marked = days.filter(d => d.code === 'A' && att.has(`${e.id}|${d.date}`)).length
      const late = n('L')
      const { gross } = grossOf(e)
      const dayPay = r2(gross / workingDays)
      const deductionDays = (noRecord ? marked : n('A')) + n('U') + n('H') * 0.5 + (policy.latesPerDay ? Math.floor(late / policy.latesPerDay) : 0)
      const deduction = Math.min(gross, r2((gross / workingDays) * deductionDays))
      return {
        employeeId: Number(e.id), userId: e.user_id ? Number(e.user_id) : null, name: String(e.name || ''), empNo: String(e.emp_no || ''), designation: String(e.designation || ''),
        days, present: n('P', 'L', 'F', 'R', 'H'), late, lateMinutes: days.reduce((s, d) => s + d.lateMinutes, 0), half: n('H'), absent: n('A'), paidLeave: n('V'), unpaidLeave: n('U'),
        hours: r2(days.reduce((s, d) => s + d.hours, 0)), noRecord, gross, dayPay, deductionDays, deduction, net: r2(gross - deduction),
      }
    })
}
