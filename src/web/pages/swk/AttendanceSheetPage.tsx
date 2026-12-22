import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { downloadAuthFile, get, post, put } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { aed, Card, EmptyState, ModuleHeader, num, StatTile } from '../../swk/ui'

interface Day { date: string; code: string; in: string; out: string; lateMinutes: number; hours: number }
interface PersonRow {
  employeeId: number; name: string; empNo: string; designation: string; days: Day[]; present: number; late: number; lateMinutes: number; half: number; absent: number; paidLeave: number; unpaidLeave: number; hours: number
  noRecord: boolean; gross: number; dayPay: number; deductionDays: number; deduction: number; net: number
}
interface Sheet { month: string; today: string; scope: 'team' | 'self'; canEdit: boolean; canSetPolicy: boolean; policy: { latesPerDay: number; holidays: string[] }; rows: PersonRow[]; totals: Record<string, number> }

const CODES: Record<string, { label: string; cls: string }> = {
  P: { label: 'Present', cls: 'bg-emerald-50 text-emerald-800' }, L: { label: 'Late', cls: 'bg-amber-100 text-amber-900' }, H: { label: 'Half day', cls: 'bg-orange-100 text-orange-900' },
  A: { label: 'Absent', cls: 'bg-red-100 text-red-800' }, U: { label: 'Unpaid leave', cls: 'bg-red-50 text-red-800' }, V: { label: 'Paid leave', cls: 'bg-sky-50 text-sky-900' },
  F: { label: 'Field visit', cls: 'bg-emerald-50 text-emerald-800' }, R: { label: 'Remote', cls: 'bg-emerald-50 text-emerald-800' }, PH: { label: 'Public holiday', cls: 'bg-slate-100 text-slate-700' }, O: { label: 'Weekly off', cls: 'bg-slate-50 text-slate-500' },
}
const MARKS = ['Present', 'Half day', 'Remote', 'Field Site Visit', 'On leave', 'Absent'] as const
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shift = (m: string, by: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7) }
const TOTALS: { label: string; get: (r: PersonRow) => string }[] = [
  { label: 'Present', get: r => num(r.present) }, { label: 'Late', get: r => (r.late ? `${r.late} (${r.lateMinutes} min)` : '0') }, { label: 'Half', get: r => num(r.half) }, { label: 'Absent', get: r => num(r.absent) },
  { label: 'Paid leave', get: r => num(r.paidLeave) }, { label: 'Unpaid leave', get: r => num(r.unpaidLeave) }, { label: 'Hours', get: r => num(r.hours, 1) }, { label: 'Salary', get: r => aed(r.gross) },
  { label: 'Day’s pay', get: r => aed(r.dayPay) }, { label: 'Days deducted', get: r => num(r.deductionDays, 1) }, { label: 'Deduction', get: r => aed(r.deduction) }, { label: 'Salary to pay', get: r => aed(r.net) },
]

/** The month as a sheet: one row per person, one column per day, then the totals and the salary deduction. */
export default function AttendanceSheetPage() {
  const [month, setMonth] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Dubai' }).slice(0, 7))
  const [sel, setSel] = useState<{ row: PersonRow; day: Day } | null>(null)
  const qc = useQueryClient()
  const toast = useToast()
  const { data, error } = useQuery({ queryKey: ['attendance-sheet', month], queryFn: () => get<Sheet>('/api/v1/attendance/month', { month }) })
  const save = async (fn: () => Promise<unknown>) => {
    try { await fn(); setSel(null); await qc.invalidateQueries({ queryKey: ['attendance-sheet'] }) } catch (e: any) { toast.error(e.message) }
  }
  const team = data?.scope === 'team'
  const isHoliday = (d: string) => Boolean(data?.policy.holidays.includes(d))

  return (
    <div className="mx-auto max-w-[1680px] grid gap-4 [&>*]:min-w-0">
      <ModuleHeader title={team ? 'Monthly attendance' : 'My attendance'} subtitle="Every day of the month, with what it takes off the salary. Payroll uses the same figures." icon={<CalendarDays size={24} />}
        actions={<>
          <button type="button" className="btn outline" aria-label="Previous month" onClick={() => { setSel(null); setMonth(shift(month, -1)) }}><ChevronLeft size={16} /></button>
          <b className="min-w-36 text-center text-ink">{monthLabel(month)}</b>
          <button type="button" className="btn outline" aria-label="Next month" disabled={Boolean(data && month >= data.today.slice(0, 7))} onClick={() => { setSel(null); setMonth(shift(month, 1)) }}><ChevronRight size={16} /></button>
          <button type="button" className="btn outline" onClick={() => void downloadAuthFile(`/api/v1/attendance/month?month=${month}&format=csv`, `attendance-${month}.csv`).catch(e => toast.error(e.message))}><Download size={15} /> Excel (CSV)</button>
        </>} />
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      {data && (
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
          <StatTile label="Late arrivals" value={data.totals.late!} /><StatTile label="Absent days" value={data.totals.absent!} />
          <StatTile label="Total deduction" value={data.totals.deduction!} format={v => aed(v)} /><StatTile label="Salary to pay" value={data.totals.net!} format={v => aed(v)} />
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-muted">{Object.entries(CODES).map(([k, c]) => <span key={k} className="inline-flex items-center gap-1.5"><span className={`inline-grid h-5 min-w-6 place-items-center rounded px-1 text-[11px] font-bold ${c.cls}`}>{k}</span>{c.label}</span>)}</div>

      {sel && (
        <Card title={`${sel.row.name} · ${sel.day.date}`} actions={<button type="button" className="btn outline sm" onClick={() => setSel(null)}>Close</button>}
          subtitle={[CODES[sel.day.code]?.label ?? 'No record', sel.day.in && `in ${sel.day.in}`, sel.day.out && `out ${sel.day.out}`, sel.day.lateMinutes && `${sel.day.lateMinutes} min late`, sel.day.hours && `${sel.day.hours} hours`].filter(Boolean).join(' · ')}>
          {data?.canEdit && (
            <div className="flex flex-wrap gap-2">
              {MARKS.map(s => <button key={s} type="button" className="btn outline sm" onClick={() => void save(() => post('/api/v1/attendance/month/mark', { date: sel.day.date, employeeId: sel.row.employeeId, status: s }))}>{s === 'Field Site Visit' ? 'Field visit' : s}</button>)}
              <button type="button" className="btn outline sm" onClick={() => void save(() => post('/api/v1/attendance/month/mark', { date: sel.day.date, status: isHoliday(sel.day.date) ? 'Working day' : 'Public holiday' }))}>{isHoliday(sel.day.date) ? 'Not a holiday' : 'Public holiday for everyone'}</button>
            </div>
          )}
        </Card>
      )}

      <Card>
        {data && !data.rows.length && <EmptyState title="No attendance to show" hint={team ? 'Add staff under Staff & HR Records.' : 'Ask HR to link your account to your employee record.'} />}
        {!!data?.rows.length && (
          <div className="overflow-x-auto">
            <table className="swk-table text-[12.5px]">
              <thead>
                <tr>
                  <th className="sticky left-0 z-[2] bg-card min-w-40">Staff</th>
                  {data.rows[0]!.days.map(d => <th key={d.date} className="!px-1 text-center"><span className="block">{Number(d.date.slice(8))}</span><span className="block text-[10px] font-normal text-muted">{'SMTWTFS'[new Date(`${d.date}T00:00:00Z`).getUTCDay()]}</span></th>)}
                  {TOTALS.map(c => <th key={c.label} className="whitespace-nowrap">{c.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.rows.map(r => (
                  <tr key={r.employeeId}>
                    <td className="sticky left-0 z-[1] bg-card"><b className="block text-ink">{r.name}</b><span className="text-[11.5px] text-muted">{r.noRecord ? 'No check-in this month' : r.designation}</span></td>
                    {r.days.map(d => (
                      <td key={d.date} className="!px-0.5 text-center">
                        <button type="button" onClick={() => setSel({ row: r, day: d })} disabled={d.date > data.today}
                          title={[CODES[d.code]?.label, d.in, d.out].filter(Boolean).join(' · ') || undefined} aria-label={`${r.name}, ${d.date}: ${CODES[d.code]?.label ?? 'no record'}`}
                          className={`h-7 min-w-7 rounded border-0 px-1 text-[11px] font-bold ${CODES[d.code]?.cls ?? 'bg-transparent text-muted'} ${d.date > data.today ? '' : 'cursor-pointer'} ${sel?.row.employeeId === r.employeeId && sel.day.date === d.date ? 'outline outline-2 outline-[#1b6aa7]' : ''}`}>{d.code || '·'}</button>
                      </td>
                    ))}
                    {TOTALS.map(c => <td key={c.label} className="whitespace-nowrap tabular-nums">{c.get(r)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {data && (
        <Card title="How the deduction works">
          <p className="m-0 text-sm text-muted">Absent and unpaid leave days cost one day’s pay, a half day costs half. One day’s pay is the monthly salary divided by the working days (Monday to Saturday). {data.policy.latesPerDay ? `Every ${data.policy.latesPerDay} late arrivals (after 10:05) cost one more day.` : 'Late arrivals (after 10:05) are listed but cost nothing.'} Someone with no check-in at all in the month is not charged until a day is marked Absent.</p>
          {data.canSetPolicy && (
            <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink">Late arrivals that cost one day’s pay
              <select className="input !w-auto" value={data.policy.latesPerDay} onChange={e => void save(() => put('/api/v1/attendance/policy', { latesPerDay: Number(e.target.value) }))}>
                <option value={0}>Never</option>{[...new Set([1, 2, 3, 4, 5, 6, 10, data.policy.latesPerDay])].filter(Boolean).sort((a, b) => a - b).map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          )}
        </Card>
      )}
    </div>
  )
}
