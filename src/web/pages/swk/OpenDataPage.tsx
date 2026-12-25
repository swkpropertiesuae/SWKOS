import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Database, Download, KeyRound, Plus, Search } from 'lucide-react'
import { get, post } from '../../lib/api'
import { cls, fmtDate, fmtIsoStamp } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { ModuleHeader } from '../../swk/ui'
import { EmptyState, ErrorBox, Loading } from '../../ui/kit'

interface SetRow { path: string; label: string; what: string; use: 'market' | 'keep' | 'ask'; added: boolean; rows_kept: number; columns: string[]; tried_at: string | null; fetched_at: string | null; note: string }
interface Page { can_fetch: boolean; can_connect: boolean; connected: boolean; busy: string[]; sets: SetRow[]; market: { rows_total: number; newest: string | null } | null }
type Row = Record<string, unknown>
const USE = { market: 'Newest rows are added every night', keep: 'Copied every night', ask: 'Asked live when you search' }
const nice = (k: string) => { const s = k.replace(/_en$/, '').replace(/_/g, ' '); return s[0]!.toUpperCase() + s.slice(1) }

function Rows({ rows }: { rows: { set?: string; row: Row }[] }) {
  if (!rows.length) return <EmptyState icon={<Search size={20} />} title="Nothing found" description="Try one word less, or another data set." />
  return <div className="grid gap-3 md:grid-cols-2">{rows.map((r, i) => <dl key={i} className="cbx-pane m-0 grid gap-1 p-4 text-[13.5px]">{r.set && <b className="text-[14.5px]">{r.set}</b>}{Object.entries(r.row).filter(([k, v]) => v !== null && v !== '' && !/_ar$/.test(k)).map(([k, v]) => <div key={k} className="flex gap-2"><dt className="cbx-muted w-[45%] shrink-0">{nice(k)}</dt><dd className="m-0 min-w-0 break-words">{String(v)}</dd></div>)}</dl>)}</div>
}

/** DLD and other Dubai open data: connected with one free key, fetched every night, searchable for all staff. */
export default function OpenDataPage() {
  const toast = useToast()
  const q = useQuery({ queryKey: ['open-data'], queryFn: () => get<Page>('/api/open-data'), refetchInterval: x => (x.state.data?.busy.length ? 4000 : false) })
  const [key, setKey] = useState(''), [change, setChange] = useState(false), [busy, setBusy] = useState(false), [code, setCode] = useState(''), [label, setLabel] = useState('')
  const [text, setText] = useState(''), [path, setPath] = useState(''), [column, setColumn] = useState(''), [ask, setAsk] = useState<Record<string, string> | null>(null)
  const d = q.data, set = d?.sets.find(s => s.path === path), live = set?.use === 'ask' || set?.use === 'market'
  const found = useQuery({ queryKey: ['open-data-find', ask], enabled: !!ask, retry: false, queryFn: async () => ask!.column ? (await get<{ rows: Row[] }>('/api/open-data/lookup', { path: ask!.path, column: ask!.column, value: ask!.q })).rows.map(row => ({ set: undefined, row })) : (await get<{ rows: { set: string; row: Row }[] }>('/api/open-data/search', { q: ask!.q, path: ask!.path })).rows })
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast.ok(ok); await q.refetch(); return true } catch (e: any) { toast.error(e.message); return false } finally { setBusy(false) } }
  return (
    <div className="mx-auto grid max-w-[1200px] gap-4 pb-10">
      <ModuleHeader title="DLD & Dubai open data" subtitle="Official data of the Dubai Land Department and Data.Dubai inside the OS." icon={<Database size={22} />} actions={d?.can_fetch ? <Link to="/dld-import" className="btn outline no-underline">Upload a DLD file</Link> : undefined} />
      {q.error ? <ErrorBox error={q.error} /> : !d ? <Loading /> : <>
        <section className="cbx-pane grid gap-3 p-4 text-[14px]" aria-label="Connection">
          <div className="flex flex-wrap items-center gap-2"><KeyRound size={18} aria-hidden="true" /><b className="min-w-0 flex-1 text-[15.5px]">{d.connected ? 'Connected to Data.Dubai' : 'Not connected yet'}</b><span className={cls('cbx-chip', d.connected ? 'up' : 'warn')}>{d.connected ? 'Connected' : 'Key needed'}</span></div>
          {!d.connected && <p className="m-0">The key is free. Sign in at <a href="https://data.dubai" target="_blank" rel="noreferrer" className="font-semibold underline">data.dubai</a> with UAE Pass, ask for API access to the Dubai Land Department data sets, and enter the key here. Until then only the DLD files you upload are used.</p>}
          {d.can_connect && (!d.connected || change ? <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void run(() => post('/api/open-data/key', { key }), key ? 'The key works and is saved' : 'The key was removed').then(ok => { if (ok) { setKey(''); setChange(false) } }) }}><label className="grid min-w-[240px] flex-1 gap-1"><span className="font-semibold">Data.Dubai key</span><input className="input" type="password" autoComplete="off" required={!d.connected} value={key} onChange={e => setKey(e.target.value)} /></label><button type="submit" className="btn" disabled={busy}>{busy ? 'Testing…' : key || !d.connected ? 'Test and save' : 'Remove the key'}</button></form> : <button type="button" className="btn outline sm justify-self-start" onClick={() => setChange(true)}>Change the key</button>)}
          {d.connected && d.can_fetch && <button type="button" className="btn justify-self-start" disabled={busy || d.busy.length > 0} onClick={() => void run(() => post('/api/open-data/fetch', {}), 'Fetching has started. It takes some minutes.')}><Download size={15} /> {d.busy.length ? 'Fetching…' : 'Fetch everything now'}</button>}
          <span className="cbx-muted">{Number(d.market?.rows_total ?? 0).toLocaleString('en-US')} DLD transactions in the OS{d.market?.newest ? `, the newest from ${fmtDate(d.market.newest)}` : ''}. <Link to="/market" className="font-semibold underline">Open Dubai market prices</Link></span>
        </section>
        <section className="grid gap-3" aria-label="Search">
          <h2 className="m-0 text-[17px] font-semibold">Search</h2>
          <form className="cbx-pane grid items-end gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={e => { e.preventDefault(); setAsk({ q: text.trim(), path, column: live ? column : '' }) }}>
            <label className="grid gap-1 text-[13.5px]"><span className="font-semibold">Data set</span><select className="input" value={path} onChange={e => { setPath(e.target.value); setColumn(d.sets.find(s => s.path === e.target.value)?.columns[0] ?? ''); setAsk(null) }}><option value="">All copied sets</option>{d.sets.map(s => <option key={s.path} value={s.path}>{s.label}</option>)}</select></label>
            {live && <label className="grid gap-1 text-[13.5px]"><span className="font-semibold">Look in</span><select className="input" value={column} onChange={e => setColumn(e.target.value)}>{!set!.columns.length && <option value="">Fetch this set once first</option>}{set!.columns.map(c => <option key={c} value={c}>{nice(c)}</option>)}</select></label>}
            <label className="grid gap-1 text-[13.5px]"><span className="font-semibold">{live ? 'Exact value' : 'Words'}</span><input className="input" required value={text} onChange={e => setText(e.target.value)} placeholder={live ? 'As DLD writes it' : 'Developer, project, broker…'} /></label>
            <button type="submit" className="btn" disabled={found.isFetching || (live && !column)}><Search size={14} /> {found.isFetching ? 'Searching…' : 'Search'}</button>
          </form>
          {ask && (found.error ? <ErrorBox error={found.error} /> : found.data && <Rows rows={found.data} />)}
        </section>
        <section className="grid gap-3" aria-label="Data sets">
          <h2 className="m-0 text-[17px] font-semibold">Data sets ({d.sets.length})</h2>
          <div className="grid gap-3 md:grid-cols-2">{d.sets.map(s => <article key={s.path} className="cbx-pane grid content-start gap-1.5 p-4 text-[14px]">
            <div className="flex items-start gap-2"><b className="min-w-0 flex-1 text-[15px]">{s.label}</b><span className={cls('cbx-chip', s.note && s.tried_at !== s.fetched_at ? 'down' : s.fetched_at ? 'up' : '')}>{d.busy.includes(s.path) ? 'Fetching…' : s.note && s.tried_at !== s.fetched_at ? 'Failed' : s.fetched_at ? 'Connected' : 'Waiting for the key'}</span></div>
            <span className="cbx-muted">{s.what}</span><span>{USE[s.use]}{s.rows_kept ? `: ${s.rows_kept.toLocaleString('en-US')} rows` : ''}{s.fetched_at ? `. Last fetched ${fmtIsoStamp(s.fetched_at)}` : ''}</span>
            {s.note && <span className="text-[var(--cb-warn)]">{s.note}</span>}
            {d.can_fetch && d.connected && <div className="flex flex-wrap gap-2"><button type="button" className="btn outline sm" disabled={busy || d.busy.includes(s.path)} onClick={() => void run(() => post('/api/open-data/fetch', { path: s.path }), 'Fetching has started')}>Fetch now</button>{s.added && <button type="button" className="btn outline sm" disabled={busy} onClick={() => void run(() => post('/api/open-data/sets/remove', { path: s.path }), 'Removed')}>Remove</button>}</div>}
          </article>)}</div>
          {d.can_fetch && d.connected && <form className="cbx-pane grid items-end gap-3 p-4 sm:grid-cols-3" onSubmit={e => { e.preventDefault(); void run(() => post('/api/open-data/sets', { code, label }), 'Connected').then(ok => { if (ok) { setCode(''); setLabel('') } }) }}>
            <label className="grid gap-1 text-[13.5px]"><span className="font-semibold">Another Data.Dubai data set: code or API link</span><input className="input" required value={code} onChange={e => setCode(e.target.value)} placeholder="organisation/data-set-open-api" /></label><label className="grid gap-1 text-[13.5px]"><span className="font-semibold">Name in the OS</span><input className="input" value={label} onChange={e => setLabel(e.target.value)} /></label><button type="submit" className="btn" disabled={busy}><Plus size={14} /> Connect it</button></form>}
        </section>
      </>}
    </div>
  )
}
