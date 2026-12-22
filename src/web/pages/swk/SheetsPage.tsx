import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Download, Table2 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { downloadAuthFile, get } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { aed, Card, EmptyState, ModuleHeader, num } from '../../swk/ui'

interface SheetInfo { key: string; group: string; label: string; about: string }
interface Column { key: string; label: string; type?: 'num' | 'money' }
interface Sheet { key: string; label: string; about: string; columns: Column[]; rows: Record<string, unknown>[]; totals: Record<string, number>; people: { id: number; name: string }[]; count: number; page: number; pages: number }

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Dubai' })
const back = (days: number) => new Date(Date.parse(`${today()}T00:00:00Z`) - days * 86400_000).toISOString().slice(0, 10)
const monthEnd = () => { const [y, m] = today().split('-').map(Number); return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10) }
const RANGES: [string, () => [string, string]][] = [['Today', () => [today(), today()]], ['7 days', () => [back(6), today()]], ['This month', () => [`${today().slice(0, 7)}-01`, monthEnd()]], ['This year', () => [`${today().slice(0, 4)}-01-01`, `${today().slice(0, 4)}-12-31`]]]
const show = (c: Column, v: unknown) => (v === null || v === undefined || v === '' ? '' : c.type === 'money' ? aed(Number(v)) : c.type === 'num' ? num(Number(v), Number.isInteger(Number(v)) ? 0 : 1) : String(v))

/** Every kind of entry as its own sheet. Staff see their own rows, the Manager his team's, Owner and Admin everybody's. */
export default function SheetsPage() {
  const { key = 'daily-work' } = useParams()
  const go = useNavigate()
  const toast = useToast()
  const [[from, to], setRange] = useState<[string, string]>(RANGES[2]![1])
  const [user, setUser] = useState('')
  const [page, setPage] = useState(1)
  const params = { from, to, user, page }
  const list = useQuery({ queryKey: ['sheets'], queryFn: () => get<{ sheets: SheetInfo[] }>('/api/v1/sheets'), staleTime: Infinity })
  const { data, error } = useQuery({ queryKey: ['sheets', key, params], queryFn: () => get<Sheet>(`/api/v1/sheets/${key}`, params), placeholderData: keepPreviousData, enabled: from <= to })
  const set = (r: [string, string]) => { setRange(r); setPage(1) }
  const groups = [...new Set(list.data?.sheets.map(s => s.group))]

  return (
    <div className="mx-auto max-w-[1680px] grid gap-4 [&>*]:min-w-0">
      <ModuleHeader title="Sheets" subtitle="Everything entered in the system, one sheet per kind, in rows and columns." icon={<Table2 size={24} />}
        actions={<button type="button" className="btn outline" onClick={() => void downloadAuthFile(`/api/v1/sheets/${key}?${new URLSearchParams({ from, to, ...(user ? { user } : {}), format: 'xlsx' })}`, `${key}.xlsx`).catch(e => toast.error(e.message))}><Download size={15} /> Excel</button>} />
      <Card>
        <nav aria-label="Sheets" className="grid gap-2">
          {groups.map(g => (
            <div key={g} className="flex flex-wrap items-center gap-1.5">
              <span className="w-16 shrink-0 text-[12px] font-semibold text-muted">{g}</span>
              {list.data!.sheets.filter(s => s.group === g).map(s => <button key={s.key} type="button" title={s.about} aria-current={s.key === key ? 'page' : undefined} className={`btn sm ${s.key === key ? '' : 'outline'}`} onClick={() => { setPage(1); go(`/sheets/${s.key}`) }}>{s.label}</button>)}
            </div>
          ))}
        </nav>
      </Card>
      <div className="flex flex-wrap items-end gap-2">
        {RANGES.map(([label, r]) => <button key={label} type="button" className={`btn sm ${r().join() === [from, to].join() ? '' : 'outline'}`} onClick={() => set(r())}>{label}</button>)}
        <label className="grid gap-1 text-[12px] text-muted">From<input type="date" className="input !w-auto" value={from} max={to} onChange={e => e.target.value && set([e.target.value, to])} /></label>
        <label className="grid gap-1 text-[12px] text-muted">To<input type="date" className="input !w-auto" value={to} min={from} onChange={e => e.target.value && set([from, e.target.value])} /></label>
        {!!data?.people.length && <label className="grid gap-1 text-[12px] text-muted">Staff<select className="input !w-auto" value={user} onChange={e => { setUser(e.target.value); setPage(1) }}><option value="">Everyone</option>{data.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      </div>
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      {data && (
        <Card title={data.label} subtitle={`${data.about}. ${num(data.count)} ${data.count === 1 ? 'row' : 'rows'}.`}>
          {!data.rows.length ? <EmptyState title="Nothing entered in these dates" hint="Choose a longer period, or another sheet." /> : (
            <div className="max-h-[70vh] overflow-auto">
              <table className="swk-table text-[12.5px]">
                <thead className="sticky top-0 z-[2] bg-card"><tr><th>No.</th>{data.columns.map(c => <th key={c.key} className={`whitespace-nowrap ${c.type ? 'text-right' : ''}`}>{c.label}</th>)}</tr></thead>
                <tbody>{data.rows.map((r, i) => (
                  <tr key={i}><td className="text-muted tabular-nums">{(data.page - 1) * 200 + i + 1}</td>
                    {data.columns.map(c => { const v = show(c, r[c.key]); return <td key={c.key} title={v.length > 40 ? v : undefined} className={c.type ? 'whitespace-nowrap text-right tabular-nums' : v.length > 24 ? 'min-w-52 max-w-96 align-top' : 'whitespace-nowrap'}>{v}</td> })}
                  </tr>
                ))}</tbody>
                {!!Object.keys(data.totals).length && <tfoot><tr className="font-bold text-ink"><td />{data.columns.map((c, i) => <td key={c.key} className={`whitespace-nowrap ${c.type ? 'text-right tabular-nums' : ''}`}>{i ? (c.type ? show(c, data.totals[c.key]) : '') : 'Total'}</td>)}</tr></tfoot>}
              </table>
            </div>
          )}
          <Pages page={data.page} pages={data.pages} go={setPage} />
        </Card>
      )}
    </div>
  )
}

export function Pages({ page, pages, go }: { page: number; pages: number; go: (p: number) => void }) {
  if (pages < 2) return null
  return (
    <div className="mt-3 flex items-center gap-3 text-sm text-muted">
      <button type="button" className="btn outline sm" disabled={page <= 1} onClick={() => go(page - 1)}>Previous</button>Page {page} of {pages}
      <button type="button" className="btn outline sm" disabled={page >= pages} onClick={() => go(page + 1)}>Next</button>
    </div>
  )
}
