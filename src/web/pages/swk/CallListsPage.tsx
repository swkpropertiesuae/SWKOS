import { Fragment, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { del, downloadAuthFile, get, post, uploadInParts } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Card, EmptyState, ModuleHeader, num } from '../../swk/ui'

interface List { id: number; name: string; fileName: string; status: string; error: string; by: string; date: string; total: number; noNumber: number; duplicates: number; free: number; assigned: number; called: number; interested: number }
interface Data { canUpload: boolean; lists: List[]; people: { id: number; name: string }[] }
interface Detail { staff: { id: number; name: string; assigned: number; called: number; left: number; interested: number; followUp: number }[]; record: { id: number; date: string; name: string; action: string; quantity: number; by: string }[] }

/** Upload a file of numbers of any size, hand the numbers to staff and see what became of them. */
export default function CallListsPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, error } = useQuery({ queryKey: ['call-lists'], queryFn: () => get<Data>('/api/v1/call-lists'), refetchInterval: s => (s.state.data?.lists.some(l => l.status === 'Reading') ? 1500 : false) })
  const [open, setOpen] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [share, setShare] = useState<number | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const refresh = () => void qc.invalidateQueries({ queryKey: ['call-lists'] })
  const send = async () => {
    const f = file.current?.files?.[0]
    if (!f) return toast.error('Choose the file first')
    setShare(0)
    try {
      const { id, chunk } = await post<{ id: number; chunk: number }>('/api/v1/call-lists', { name: name.trim() || f.name.replace(/\.\w+$/, '').padEnd(2, '.'), fileName: f.name })
      await uploadInParts(`/api/v1/call-lists/${id}/part`, f, chunk, setShare)
      await post(`/api/v1/call-lists/${id}/read`)
      toast.ok('Uploaded. The numbers are being read now.')
      setName('')
      file.current!.value = ''
    } catch (e: any) { toast.error(e.message) } finally { setShare(null); refresh() }
  }
  const remove = async (l: List) => {
    if (!window.confirm(`Remove “${l.name}”? Its numbers disappear from the sheets of the staff.`)) return
    try { await del(`/api/v1/call-lists/${l.id}`); refresh() } catch (e: any) { toast.error(e.message) }
  }
  return (
    <div className="mx-auto max-w-[1480px] grid gap-4 [&>*]:min-w-0">
      <ModuleHeader title="Calling lists" subtitle="Upload any Excel or CSV of phone numbers, then assign the numbers to staff." icon={<FileSpreadsheet size={24} />} />
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      {data?.canUpload && (
        <Card title="Upload numbers" subtitle="Excel (.xlsx, .xls) or CSV, any size, any number of rows and columns. The column with the phone numbers is found by itself, and repeated numbers are given out once.">
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-[13px] text-ink">File<input ref={file} type="file" className="input" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt" disabled={share !== null} /></label>
            <label className="grid gap-1 text-[13px] text-ink">Name of the list<input className="input" value={name} maxLength={160} placeholder="Marina owners" onChange={e => setName(e.target.value)} /></label>
            <button type="button" className="btn" disabled={share !== null} onClick={() => void send()}><Upload size={15} /> {share === null ? 'Upload' : `Uploading ${Math.round(share * 100)}%`}</button>
          </div>
          {share !== null && <progress className="mt-3 w-full" value={share} max={1} aria-label="Upload progress" />}
        </Card>
      )}
      {data && (
        <Card title="Lists">
          {!data.lists.length ? <EmptyState title="No calling lists yet" hint={data.canUpload ? 'Upload the first file above.' : 'The Owner or Admin uploads the first file.'} /> : (
            <div className="overflow-x-auto"><table className="swk-table text-[13px]">
              <thead><tr><th>List</th><th>Uploaded</th><th className="text-right">Rows</th><th className="text-right">Repeated</th><th className="text-right">No number</th><th className="text-right">Assigned</th><th className="text-right">Not assigned</th><th className="text-right">Called</th><th className="text-right">Interested</th><th /></tr></thead>
              <tbody>{data.lists.map(l => (
                <Fragment key={l.id}>
                  <tr>
                    <td className="min-w-44"><b className="block text-ink">{l.name}</b><span className="text-[12px] text-muted">{l.fileName}</span>{l.status !== 'Ready' && <span role="status" className={`block text-[12.5px] ${l.status === 'Failed' ? 'text-red-700' : 'text-muted'}`}>{l.status === 'Failed' ? l.error : l.status === 'Reading' ? 'Reading the numbers…' : 'Upload not finished'}</span>}</td>
                    <td className="whitespace-nowrap">{l.date}<span className="block text-[12px] text-muted">{l.by}</span></td>
                    {[l.total, l.duplicates, l.noNumber, l.assigned, l.free, l.called, l.interested].map((n, i) => <td key={i} className="text-right tabular-nums">{num(n)}</td>)}
                    <td><div className="flex flex-wrap gap-1.5">
                      {l.status === 'Ready' && <button type="button" className="btn sm" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>Assign</button>}
                      {data.canUpload && l.status === 'Ready' && <button type="button" className="btn outline sm" onClick={() => void downloadAuthFile(`/api/v1/call-lists/${l.id}/export`, `${l.name}.csv`).catch(e => toast.error(e.message))}>Download</button>}
                      {data.canUpload && l.status !== 'Reading' && <button type="button" className="btn outline sm" onClick={() => void remove(l)}>Remove</button>}
                    </div></td>
                  </tr>
                  {open === l.id && <tr><td colSpan={10}><Assign list={l} people={data.people} changed={refresh} /></td></tr>}
                </Fragment>
              ))}</tbody>
            </table></div>
          )}
        </Card>
      )}
    </div>
  )
}

function Assign({ list, people, changed }: { list: List; people: Data['people']; changed: () => void }) {
  const toast = useToast()
  const { data, refetch } = useQuery({ queryKey: ['call-lists', list.id], queryFn: () => get<Detail>(`/api/v1/call-lists/${list.id}`) })
  const [give, setGive] = useState<Record<number, string>>({})
  const [each, setEach] = useState('')
  const [busy, setBusy] = useState(false)
  const chosen = Object.keys(give).map(Number)
  const total = chosen.reduce((s, id) => s + (Number(give[id]) || 0), 0)
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast.ok(ok); setGive({}); changed(); await refetch() } catch (e: any) { toast.error(e.message) } finally { setBusy(false) } }
  const split = () => setGive(Object.fromEntries(chosen.map((id, i) => [id, String(Math.floor(list.free / chosen.length) + (i < list.free % chosen.length ? 1 : 0))])))
  const toggle = (id: number) => setGive(g => { const { [id]: had, ...rest } = g; return had === undefined ? { ...g, [id]: each } : rest })
  return (
    <div className="grid gap-4 py-2 xl:grid-cols-2 [&>*]:min-w-0">
      <section className="grid content-start gap-2">
        <h3 className="m-0 text-[15px] text-ink">Give numbers to staff</h3>
        <p className="m-0 text-[13px] text-muted">{num(list.free)} numbers not assigned yet. Tick the people and write how many each one gets.</p>
        <div className="flex flex-wrap items-center gap-2">
          <input className="input !w-36" type="number" min={1} placeholder="Numbers each" aria-label="Numbers each" value={each} onChange={e => { setEach(e.target.value); setGive(g => Object.fromEntries(Object.keys(g).map(id => [id, e.target.value]))) }} />
          <button type="button" className="btn outline sm" disabled={!chosen.length} onClick={split}>Share all equally</button>
        </div>
        <div className="grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2">
          {people.map(p => (
            <div key={p.id} className="flex items-center gap-2 text-[13px]">
              <label className="flex min-w-0 flex-1 items-center gap-2 text-ink"><input type="checkbox" checked={give[p.id] !== undefined} onChange={() => toggle(p.id)} /><span className="truncate">{p.name}</span></label>
              {give[p.id] !== undefined && <input className="input !w-24" type="number" min={1} aria-label={`Numbers for ${p.name}`} value={give[p.id]} onChange={e => setGive({ ...give, [p.id]: e.target.value })} />}
            </div>
          ))}
        </div>
        <div><button type="button" className="btn" disabled={busy || !total || total > list.free} onClick={() => void run(() => post(`/api/v1/call-lists/${list.id}/assign`, { people: chosen.filter(id => Number(give[id]) > 0).map(id => ({ userId: id, count: Number(give[id]) })) }), `${num(total)} numbers assigned`)}>Assign {total ? num(total) : ''} numbers</button>{total > list.free && <span role="alert" className="ml-2 text-[13px] text-red-700">Only {num(list.free)} are left</span>}</div>
      </section>
      <section className="grid content-start gap-3">
        <h3 className="m-0 text-[15px] text-ink">Who has numbers</h3>
        {!data?.staff.length ? <p className="m-0 text-[13px] text-muted">Nobody yet.</p> : (
          <div className="overflow-x-auto"><table className="swk-table text-[12.5px]"><thead><tr><th>Staff</th><th /><th>Given</th><th>Called</th><th>Left</th><th>Interested</th><th>Follow-up</th></tr></thead>
            <tbody>{data.staff.map(s => <tr key={s.id}><td>{s.name}</td><td>{s.left > 0 && <button type="button" className="btn outline sm" disabled={busy} onClick={() => window.confirm(`Take back the ${num(s.left)} numbers ${s.name} has not called?`) && void run(() => post(`/api/v1/call-lists/${list.id}/take-back`, { userId: s.id }), 'Taken back')}>Take back</button>}</td><td>{num(s.assigned)}</td><td>{num(s.called)}</td><td>{num(s.left)}</td><td>{num(s.interested)}</td><td>{num(s.followUp)}</td></tr>)}</tbody></table></div>
        )}
        <h3 className="m-0 text-[15px] text-ink">Record</h3>
        {!data?.record.length ? <p className="m-0 text-[13px] text-muted">No numbers assigned yet.</p> : (
          <div className="max-h-60 overflow-y-auto"><table className="swk-table text-[12.5px]"><thead><tr><th>When</th><th>Staff</th><th>What</th><th>Numbers</th><th>By</th></tr></thead>
            <tbody>{data.record.map(r => <tr key={r.id}><td className="whitespace-nowrap">{r.date}</td><td>{r.name}</td><td>{r.action}</td><td>{num(r.quantity)}</td><td>{r.by}</td></tr>)}</tbody></table></div>
        )}
      </section>
    </div>
  )
}
