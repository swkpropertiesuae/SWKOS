import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Inbox, Mail, MessageCircle, Phone, Send } from 'lucide-react'
import { get, post } from '../../lib/api'
import { fmtIsoStamp } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { Card, EmptyState, ModuleHeader, num, Pill } from '../../swk/ui'
import { Pages } from './SheetsPage'

interface Enquiry { id: number; ref: string; source: string; name: string; phone: string; email: string; page: string; leadId: number | null; leadNo: string; status: string; waitingSince: string | null; assignedTo: number | null; assignee: string; lastMessage: string; createdAt: string; updatedAt: string }
interface List { canAssign: boolean; people: { id: number; name: string }[]; answeredBy: string[]; counts: Record<View, number>; sources: { source: string; count: number }[]; page: number; pages: number; rows: Enquiry[] }
interface Detail extends Enquiry { live: boolean; canEmail: boolean; canAssign: boolean; messages: { id: number; from: 'visitor' | 'staff' | 'system'; by: string; body: string; at: string }[] }
type View = 'waiting' | 'open' | 'closed' | 'all'
const VIEWS: [View, string][] = [['waiting', 'Waiting for an answer'], ['open', 'Open'], ['closed', 'Closed'], ['all', 'All']]

const waited = (since: string) => {
  const min = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 60_000))
  return min < 60 ? `${min} min` : min < 2880 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} days`
}
const Waiting = ({ e }: { e: Enquiry }) => e.waitingSince
  ? <Pill tone={Date.now() - new Date(e.waitingSince).getTime() > 3600_000 ? 'dune' : 'sky'}>Waiting {waited(e.waitingSince)}</Pill>
  : <Pill tone={e.status === 'Closed' ? 'grey' : 'oasis'}>{e.status}</Pill>

/** Website forms, live chat, portals, ads, partners and the client portal in one list, next to the lead each one became. */
export default function EnquiriesPage() {
  const [sp, setSp] = useSearchParams()
  const id = Number(sp.get('id')) || null
  const [view, setView] = useState<View>('open')
  const [source, setSource] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const params = { view, source, q, page }
  const { data, error } = useQuery({ queryKey: ['enquiries', params], queryFn: () => get<List>('/api/v1/enquiries', params), placeholderData: keepPreviousData, refetchInterval: 60_000 })
  const reset = (fn: () => void) => { fn(); setPage(1) }
  return (
    <div className="mx-auto max-w-[1280px] grid gap-4 [&>*]:min-w-0">
      <ModuleHeader title="New enquiries" subtitle="Everyone who wrote to us from the website, live chat, portals or a partner. Answer within one hour." icon={<Inbox size={24} />} />
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      <div className={`grid gap-4 ${id ? 'lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]' : ''}`}>
        <div className={`grid content-start gap-3 ${id ? 'max-lg:hidden' : ''}`}>
          <div className="flex flex-wrap gap-2">
            {VIEWS.map(([k, label]) => <button key={k} type="button" aria-pressed={view === k} className={`btn sm ${view === k ? '' : 'outline'}`} onClick={() => reset(() => setView(k))}>{label} {data ? num(data.counts[k]) : ''}</button>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <input className="input !w-56 flex-1" type="search" aria-label="Search" placeholder="Name, phone or email" value={q} onChange={e => reset(() => setQ(e.target.value))} />
            {data && data.sources.length > 1 && <select className="input !w-auto" aria-label="Where it came from" value={source} onChange={e => reset(() => setSource(e.target.value))}><option value="">From everywhere</option>{data.sources.map(s => <option key={s.source} value={s.source}>{s.source} ({num(s.count)})</option>)}</select>}
          </div>
          <Card>
            {data && !data.rows.length ? <EmptyState title={view === 'waiting' ? 'Everyone has been answered' : 'No enquiries here'} hint="New enquiries appear by themselves, and you get a pop-up." /> : (
              <ul className="m-0 grid list-none gap-0 p-0">{data?.rows.map(e => (
                <li key={e.id} className="border-b border-line last:border-0">
                  <button type="button" aria-current={e.id === id || undefined} className="grid w-full cursor-pointer gap-1 rounded-xl border-0 bg-transparent px-2 py-3 text-left hover:bg-[var(--hover)] aria-[current]:bg-[var(--soft)]" onClick={() => setSp({ id: String(e.id) })}>
                    <span className="flex items-center justify-between gap-2"><b className="truncate text-[14px] text-ink">{e.name}</b><Waiting e={e} /></span>
                    <span className="truncate text-[13px] text-body">{e.lastMessage || 'No message'}</span>
                    <span className="truncate text-xs text-muted">{[e.source, fmtIsoStamp(e.updatedAt), e.assignee ? `With ${e.assignee}` : 'Not given to anyone'].join(' · ')}</span>
                  </button>
                </li>
              ))}</ul>
            )}
            {data && <Pages page={data.page} pages={data.pages} go={setPage} />}
          </Card>
        </div>
        {id && <Conversation key={id} id={id} people={data?.people ?? []} answeredBy={data?.answeredBy ?? []} back={() => setSp({})} />}
      </div>
    </div>
  )
}

function Conversation({ id, people, answeredBy, back }: { id: number; people: List['people']; answeredBy: string[]; back: () => void }) {
  const qc = useQueryClient(), toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const { data: e, error } = useQuery({ queryKey: ['enquiry', id], queryFn: () => get<Detail>(`/api/v1/enquiries/${id}`), refetchInterval: 20_000 })
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [e?.messages.length])
  const run = async (path: string, body: object, done: string) => {
    setBusy(true)
    try {
      await post(`/api/v1/enquiries/${id}/${path}`, body)
      toast.ok(done)
      await Promise.all([qc.invalidateQueries({ queryKey: ['enquiry', id] }), qc.invalidateQueries({ queryKey: ['enquiries'] })])
      return true
    } catch (x: any) { toast.error(x.message); return false } finally { setBusy(false) }
  }
  const send = async () => { if (text.trim() && await run('reply', { body: text }, 'Reply sent')) setText('') }
  if (error) return <Card><p role="alert" className="text-sm text-red-700">{(error as Error).message}</p></Card>
  if (!e) return <Card><p className="text-sm text-muted">Loading…</p></Card>
  const wa = e.phone.replace(/\D/g, '')
  const canWrite = e.live || e.canEmail
  return (
    <Card title={e.name} subtitle={`${e.ref} · ${e.source} · ${fmtIsoStamp(e.createdAt)}`} actions={<><Waiting e={e} /><button type="button" className="btn outline sm lg:hidden" onClick={back}><ArrowLeft size={15} /> Back</button></>}>
      <div className="flex flex-wrap gap-2">
        {e.phone && <a className="btn outline sm" href={`tel:${e.phone}`}><Phone size={15} /> Call {e.phone}</a>}
        {wa && <a className="btn outline sm" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><MessageCircle size={15} /> WhatsApp</a>}
        {e.email && <a className="btn outline sm" href={`mailto:${e.email}`}><Mail size={15} /> {e.email}</a>}
        {e.leadId && <Link className="btn outline sm" to={`/e/leads/${e.leadId}`}>Open lead {e.leadNo}</Link>}
      </div>
      <div className="my-4 grid max-h-[46vh] gap-2 overflow-y-auto rounded-2xl bg-[var(--soft)] p-3" aria-live="polite">
        {!e.messages.length && <p className="m-0 text-sm text-muted">No message was written.</p>}
        {e.messages.map(m => m.from === 'system'
          ? <p key={m.id} className="m-0 text-center text-xs text-muted">{m.body} · {m.by} · {fmtIsoStamp(m.at)}</p>
          : <div key={m.id} className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[14px] whitespace-pre-wrap break-words ${m.from === 'staff' ? 'justify-self-end bg-[var(--bw-primary)] text-white' : 'justify-self-start bg-[var(--card)] text-ink'}`}>
              {m.body}<span className={`mt-1 block text-[11px] ${m.from === 'staff' ? 'text-white/75' : 'text-muted'}`}>{m.from === 'staff' ? `${m.by} · ` : ''}{fmtIsoStamp(m.at)}</span>
            </div>)}
        <div ref={end} />
      </div>
      {canWrite && (
        <form className="grid gap-2" onSubmit={x => { x.preventDefault(); void send() }}>
          <label className="grid gap-1 text-[13px] text-ink">{e.live ? 'Your reply (they see it on the page they wrote from)' : `Your reply (sent by email to ${e.email})`}
            <textarea className="input min-h-20" value={text} maxLength={4000} onChange={x => setText(x.target.value)} onKeyDown={x => { if (x.key === 'Enter' && (x.metaKey || x.ctrlKey)) { x.preventDefault(); void send() } }} />
          </label>
          <button type="submit" className="btn w-fit" disabled={busy || !text.trim()}><Send size={15} /> Send reply</button>
        </form>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <span className="text-[13px] text-muted">I answered by</span>
        {answeredBy.map(how => <button key={how} type="button" className="btn outline sm" disabled={busy} onClick={() => void run('answered', { how }, 'Saved. The one-hour reminder stops.')}>{how}</button>)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {e.canAssign && <label className="flex items-center gap-2 text-[13px] text-muted">Give to<select className="input !w-auto" value={e.assignedTo ?? ''} disabled={busy} onChange={x => { if (x.target.value) void run('assign', { userId: Number(x.target.value) }, 'Given. They are told now, and the lead moves with it.') }}><option value="">Choose a person</option>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        {e.status !== 'Closed' && <button type="button" className="btn outline sm" disabled={busy} onClick={() => void run('close', {}, 'Enquiry closed')}>Close enquiry</button>}
      </div>
    </Card>
  )
}
