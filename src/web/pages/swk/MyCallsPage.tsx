import { useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { PhoneCall } from 'lucide-react'
import { get, post } from '../../lib/api'
import { fmtDate, fmtIsoStamp } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { Card, EmptyState, ModuleHeader, num, StatTile } from '../../swk/ui'
import { Pages } from './SheetsPage'

interface Row { id: number; phone: string; name: string; list: string; staff: string; status: string; remark: string; followUp: string | null; calls: number; lastCalled: string | null; details: { label: string; value: string }[] }
interface Data { userId: number | 'team'; canCall: boolean; people: { id: number; name: string }[]; lists: { id: number; name: string; count: number }[]; results: string[]; counts: Record<View | 'interested', number>; count: number; page: number; pages: number; rows: Row[] }
type View = 'todo' | 'followups' | 'today' | 'all'
const VIEWS: [View, string][] = [['todo', 'To call'], ['followups', 'Follow-ups due'], ['today', 'Called today'], ['all', 'All numbers']]

/** The numbers assigned to one person: call, pick the result, save. Every call is kept with its time. */
export default function MyCallsPage() {
  const [view, setView] = useState<View>('todo')
  const [user, setUser] = useState(useSearchParams()[0].get('user') ?? '')
  const [list, setList] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const params = { view, user, list, q, page }
  const qc = useQueryClient()
  const { data, error } = useQuery({ queryKey: ['my-calls', params], queryFn: () => get<Data>('/api/v1/my-calls', params), placeholderData: keepPreviousData })
  const reset = (fn: () => void) => { fn(); setPage(1) }
  return (
    <div className="mx-auto max-w-[1680px] grid gap-4 [&>*]:min-w-0">
      <ModuleHeader title="My numbers to call" subtitle="Call a number, choose the result and save. The Owner and your manager see the same sheet." icon={<PhoneCall size={24} />}
        actions={data && data.people.length > 1 ? <label className="flex items-center gap-2 text-[12.5px] text-muted">Staff<select className="input !w-auto" value={user || data.userId} onChange={e => reset(() => { setUser(e.target.value); setList('') })}><option value="team">Whole team</option>{data.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label> : undefined} />
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      {data && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatTile label="To call" value={data.counts.todo} /><StatTile label="Follow-ups due" value={data.counts.followups} /><StatTile label="Called today" value={data.counts.today} /><StatTile label="Interested" value={data.counts.interested} /></div>
        <div className="flex flex-wrap items-center gap-2">
          {VIEWS.map(([k, label]) => <button key={k} type="button" className={`btn sm ${view === k ? '' : 'outline'}`} onClick={() => reset(() => setView(k))}>{label} ({num(data.counts[k])})</button>)}
          {data.lists.length > 1 && <select className="input !w-auto" aria-label="List" value={list} onChange={e => reset(() => setList(e.target.value))}><option value="">All lists</option>{data.lists.map(l => <option key={l.id} value={l.id}>{l.name} ({num(l.count)})</option>)}</select>}
          <input className="input !w-60" type="search" aria-label="Search" placeholder="Name, phone or any detail" value={q} onChange={e => reset(() => setQ(e.target.value))} />
        </div>
        <Card>
          {!data.rows.length ? <EmptyState title={data.counts.all ? 'Nothing here' : 'No numbers assigned yet'} hint={data.counts.all ? 'Choose another view above.' : 'The Owner, Admin or HR assigns numbers from a calling list.'} /> : (
            <div className="overflow-x-auto"><table className="swk-table text-[13px]">
              <thead><tr>{data.userId === 'team' && <th>Assigned to</th>}<th>Name</th><th>Phone</th><th>Result</th><th>Remark</th><th>Follow-up</th>{data.canCall && <th />}<th>Calls</th><th>Last called</th><th>List</th></tr></thead>
              <tbody>{data.rows.map(r => <CallRow key={`${r.id}-${r.calls}`} r={r} team={data.userId === 'team'} results={data.results} canCall={data.canCall} saved={() => void qc.invalidateQueries({ queryKey: ['my-calls'] })} />)}</tbody>
            </table></div>
          )}
          <Pages page={data.page} pages={data.pages} go={setPage} />
        </Card>
      </>}
    </div>
  )
}

function CallRow({ r, team, results, canCall, saved }: { r: Row; team: boolean; results: string[]; canCall: boolean; saved: () => void }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState('')
  const [remark, setRemark] = useState(r.remark)
  const [followUp, setFollowUp] = useState(r.followUp ?? '')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!status) return toast.error('Choose the result of the call')
    setBusy(true)
    try { await post(`/api/v1/my-calls/${r.id}`, { status, remark, followUp }); toast.ok('Saved'); saved() } catch (e: any) { toast.error(e.message); setBusy(false) }
  }
  return <>
    <tr>
      {team && <td className="whitespace-nowrap">{r.staff}</td>}
      <td className="min-w-36"><b className="block text-ink">{r.name || 'No name'}</b>{!!r.details.length && <button type="button" className="border-0 bg-transparent p-0 text-[12px] text-[#0a74b0] underline" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'All details'}</button>}</td>
      <td className="whitespace-nowrap"><a href={`tel:${r.phone}`} className="font-semibold tabular-nums">{r.phone}</a><a href={`https://wa.me/${r.phone.slice(1)}`} target="_blank" rel="noreferrer" className="block text-[12px]">WhatsApp</a></td>
      <td>{canCall ? <select className="input !w-44" aria-label={`Result for ${r.name || r.phone}`} value={status} onChange={e => setStatus(e.target.value)}><option value="">{r.status === 'New' ? 'Choose result' : r.status}</option>{results.map(s => <option key={s}>{s}</option>)}</select> : r.status}</td>
      <td>{canCall ? <input className="input !w-44" aria-label="Remark" value={remark} maxLength={2000} onChange={e => setRemark(e.target.value)} /> : r.remark}</td>
      <td>{canCall ? <input type="date" className="input !w-40" aria-label="Follow-up date" value={followUp} onChange={e => setFollowUp(e.target.value)} /> : r.followUp && fmtDate(r.followUp)}</td>
      {canCall && <td><button type="button" className="btn sm" disabled={busy} onClick={() => void save()}>Save</button></td>}
      <td className="tabular-nums">{r.calls}</td><td className="whitespace-nowrap">{r.lastCalled && fmtIsoStamp(r.lastCalled)}</td><td className="whitespace-nowrap">{r.list}</td>
    </tr>
    {open && <tr><td colSpan={9}><dl className="m-0 grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-4">{r.details.map((d, i) => <div key={i}><dt className="text-[11.5px] text-muted">{d.label}</dt><dd className="m-0 break-words">{d.value}</dd></div>)}</dl></td></tr>}
  </>
}
