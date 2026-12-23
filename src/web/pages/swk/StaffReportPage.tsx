import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart3, Download } from 'lucide-react'
import { get } from '../../lib/api'
import { aed, Card, EmptyState, ModuleHeader, num, Segmented } from '../../swk/ui'
import { ItemText, type WorkItem } from './DailyWorkPage'

type Range = 'today' | 'week' | 'month'
interface ReportRow {
  userId: string; name: string; designation: string; checkIn: string | null
  calls: number; followUpsDone: number; meetings: number; viewings: number; enquiries: number; offers: number; closed: number; lost: number; conversionPct: number | null
  logged: number; planDone: number; planTotal: number; tomorrowPlanned: number; dueToday: number; overdueFollowUps: number
  commission: number | null; commissionPaid: number | null
}
interface Report { from: string; to: string; rows: ReportRow[]; totals: Record<string, number> }
interface Person {
  name: string; from: string; to: string; planNote: string; planToday: WorkItem[]; planTomorrow: WorkItem[]
  work: { date: string; closed: boolean; entries: WorkItem[] }[]
  followUps: { id: number; client: string; phone: string; status: string; date: string }[]
  closed: { id: number; ref: string; name: string; status: string; date: string }[]
  commissions: { id: number; date: string; gross: number; share: number; status: string }[]
}

const MEASURES = [
  { key: 'calls', label: 'Calls' }, { key: 'viewings', label: 'Viewings' }, { key: 'followUpsDone', label: 'Follow-ups done' }, { key: 'closed', label: 'Closed' }, { key: 'commission', label: 'Commission' },
] as const
type Measure = (typeof MEASURES)[number]['key']

const COLS: { label: string; get: (r: ReportRow) => string | number }[] = [
  { label: 'Check-in', get: r => r.checkIn ?? '' },
  { label: 'Plan today', get: r => (r.planTotal ? `${r.planDone}/${r.planTotal}` : '') },
  { label: 'Work logged today', get: r => r.logged },
  { label: 'Planned tomorrow', get: r => r.tomorrowPlanned },
  { label: 'Calls', get: r => r.calls }, { label: 'Follow-ups done', get: r => r.followUpsDone }, { label: 'Due today', get: r => r.dueToday }, { label: 'Overdue', get: r => r.overdueFollowUps },
  { label: 'Meetings', get: r => r.meetings }, { label: 'Viewings', get: r => r.viewings }, { label: 'Enquiries', get: r => r.enquiries }, { label: 'Offers', get: r => r.offers },
  { label: 'Closed', get: r => r.closed }, { label: 'Lost', get: r => r.lost }, { label: 'Conversion', get: r => (r.conversionPct === null ? '' : `${r.conversionPct}%`) },
  { label: 'Commission (AED)', get: r => (r.commission === null ? '' : num(r.commission)) }, { label: 'Paid (AED)', get: r => (r.commissionPaid === null ? '' : num(r.commissionPaid)) },
]

function saveCsv(name: string, rows: (string | number)[][]) {
  // A leading = + - @ would run as a formula in Excel.
  const cell = (v: string | number) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Every person's plan, work, follow-ups, closings and commission: a chart, a sheet, and the detail behind each row. */
export default function StaffReportPage() {
  const [range, setRange] = useState<Range>('today')
  const [measure, setMeasure] = useState<Measure>('calls')
  const [open, setOpen] = useState<string | null>(null)
  const { data, error } = useQuery({ queryKey: ['staff-report', range], queryFn: () => get<Report>('/api/v1/team/workflow', { range }) })
  const value = (r: ReportRow) => Number(r[measure] ?? 0)
  const show = (n: number) => (measure === 'commission' ? aed(n) : num(n))
  const chart = [...(data?.rows ?? [])].sort((a, b) => value(b) - value(a))
  const max = Math.max(1, ...chart.map(value))
  const label = MEASURES.find(m => m.key === measure)!.label

  return (
    <div className="mx-auto max-w-[1440px] grid gap-4 [&>*]:min-w-0">
      <ModuleHeader title="Staff report" subtitle={data ? `${data.from === data.to ? data.to : `${data.from} to ${data.to}`}. Choose a name for everything they entered.` : 'Work, plans, follow-ups, closings and commission'} icon={<BarChart3 size={24} />}
        actions={<>
          <Segmented value={range} onChange={setRange} layoutId="staff-report" options={[{ value: 'today', label: 'Today' }, { value: 'week', label: '7 days' }, { value: 'month', label: 'This month' }]} />
          <button type="button" className="btn outline" disabled={!data} onClick={() => saveCsv(`staff-report-${data!.from}-${data!.to}.csv`, [['Name', 'Designation', ...COLS.map(c => c.label)], ...data!.rows.map(r => [r.name, r.designation, ...COLS.map(c => c.get(r))])])}><Download size={15} /> Excel (CSV)</button>
        </>} />
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}

      <Card title={`${label} by person`} actions={
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="What to compare">
          {MEASURES.map(m => <button key={m.key} type="button" aria-pressed={measure === m.key} className={`btn sm ${measure === m.key ? 'primary' : 'outline'}`} onClick={() => setMeasure(m.key)}>{m.label}</button>)}
        </div>}>
        <div className="grid gap-2">
          {chart.map(r => (
            <button key={r.userId} type="button" title={`${r.name}: ${show(value(r))}`} onClick={() => setOpen(r.userId)}
              className="grid grid-cols-[minmax(90px,170px)_1fr_auto] items-center gap-3 border-0 bg-transparent p-0 text-left cursor-pointer hover:opacity-80">
              <span className="truncate text-[13px] text-ink">{r.name}</span>
              <span className="h-4"><span className="block h-full rounded-r-[4px] bg-[#256d76]" style={{ width: `${(value(r) / max) * 100}%`, minWidth: value(r) ? 3 : 0 }} /></span>
              <span className="min-w-10 text-right text-[13px] font-semibold tabular-nums text-ink">{show(value(r))}</span>
            </button>
          ))}
        </div>
      </Card>

      <Card title="Report sheet">
        <div className="overflow-x-auto">
          <table className="swk-table min-w-[1500px]">
            <thead><tr><th className="sticky left-0 z-[1] bg-card">Staff</th>{COLS.map(c => <th key={c.label}>{c.label}</th>)}</tr></thead>
            <tbody>
              {data?.rows.map(r => (
                <tr key={r.userId}>
                  <td className="sticky left-0 z-[1] bg-card"><button type="button" className="border-0 bg-transparent p-0 text-left cursor-pointer" onClick={() => setOpen(r.userId)}><b className="text-ink underline underline-offset-2">{r.name}</b><span className="block text-xs text-muted">{r.designation}</span></button></td>
                  {COLS.map(c => <td key={c.label} className="tabular-nums whitespace-nowrap">{c.get(r) === '' ? '–' : c.get(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {open && <PersonDetail key={open} userId={open} range={range} onClose={() => setOpen(null)} />}
    </div>
  )
}

function PersonDetail({ userId, range, onClose }: { userId: string; range: Range; onClose: () => void }) {
  const { data, error } = useQuery({ queryKey: ['staff-report-person', userId, range], queryFn: () => get<Person>(`/api/v1/team/workflow/${userId}`, { range }) })
  const list = (items: WorkItem[], empty: string) => items.length
    ? <ul className="m-0 grid gap-2 p-0 list-none">{items.map(i => <li key={i.id} className="flex items-start justify-between gap-2"><ItemText i={i} />{i.status && <span className="text-xs font-semibold text-muted whitespace-nowrap">{i.status === 'done' ? 'Done' : 'Open'}</span>}</li>)}</ul>
    : <p className="m-0 text-sm text-muted">{empty}</p>
  return (
    <section ref={el => el?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="scroll-mt-20 grid gap-4 [&>*]:min-w-0" aria-label="Staff detail">
      <div className="flex items-center justify-between gap-3"><h2 className="m-0 text-lg font-bold text-ink">{data?.name ?? 'Loading…'}</h2><button type="button" className="btn outline sm" onClick={onClose}>Close</button></div>
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      {data && (
        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <Card title="Plan for today">{list(data.planToday, 'No plan was made for today.')}</Card>
          <Card title="Next-day plan">{data.planNote && <p className="mt-0 text-sm">{data.planNote}</p>}{list(data.planTomorrow, 'Tomorrow is not planned yet.')}</Card>
          <Card title="Daily work">{data.work.some(w => w.entries.length) ? data.work.filter(w => w.entries.length).map(w => <div key={w.date} className="mb-3"><h3 className="m-0 mb-1.5 text-[13px] font-semibold text-muted">{w.date}{w.closed ? ' · report submitted' : ''}</h3>{list(w.entries, '')}</div>) : <EmptyState title="Nothing logged" />}</Card>
          <Card title={`Follow-ups · ${data.followUps.length}`}>
            <Rows empty="No open follow-ups." rows={data.followUps.map(f => ({ id: f.id, a: f.client, b: [f.phone, f.status].filter(Boolean).join(' · '), c: f.date }))} />
          </Card>
          <Card title={`Closed · ${data.closed.length}`}><Rows empty="Nothing closed in this period." rows={data.closed.map(c => ({ id: c.id, a: c.name || c.ref, b: c.status, c: c.date }))} /></Card>
          <Card title={`Commission · ${aed(data.commissions.reduce((s, c) => s + c.share, 0))}`}><Rows empty="No commission in this period." rows={data.commissions.map(c => ({ id: c.id, a: aed(c.share), b: `${c.status} · deal commission ${aed(c.gross)}`, c: c.date }))} /></Card>
        </div>
      )}
    </section>
  )
}

const Rows = ({ rows, empty }: { rows: { id: number; a: string; b: string; c: string }[]; empty: string }) => rows.length
  ? <ul className="m-0 grid gap-2 p-0 list-none">{rows.map(r => <li key={r.id} className="flex justify-between gap-3 text-[13px]"><span className="min-w-0"><b className="block truncate text-ink">{r.a}</b><span className="text-muted">{r.b}</span></span><span className="whitespace-nowrap text-muted">{r.c}</span></li>)}</ul>
  : <p className="m-0 text-sm text-muted">{empty}</p>
