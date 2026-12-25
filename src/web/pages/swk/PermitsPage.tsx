import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ExternalLink, Moon, Pencil, Plus, Search, ShieldCheck, TriangleAlert } from 'lucide-react'
import type { Night, PermitAlert, PermitRow, PermitsPage as Data, Stock } from '@shared/inventory'
import { get, post, put } from '../../lib/api'
import { cls, fmtDate, fmtIsoStamp, safeExternalUrl, todayIso } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { ModuleHeader } from '../../swk/ui'
import { EmptyState, ErrorBox, Loading, Modal, useDialogs } from '../../ui/kit'

/** Trakheesi permits: which unit each permit is for, where the adverts are, and what must be taken down. */
const KEY = ['list', 'trakheesi_permits']
const TONE: Record<string, string> = { Active: 'up', Expired: 'down', Closed: '', Cancelled: '' }
const nameOf = (p: PermitRow) => (p.unit_no ? `Unit ${p.unit_no}, ${p.project}` : p.unit_label || 'No unit chosen')
const Field = ({ text, children }: { text: string; children: React.ReactNode }) => <label className="grid content-start gap-1 text-[13.5px]"><span className="font-semibold">{text}</span>{children}</label>

function AlertCard({ a, canEdit, mark, onDone }: { a: PermitAlert; canEdit: boolean; mark: boolean; onDone: () => void }) {
  const toast = useToast(), dialogs = useDialogs(), [stay, setStay] = useState(false), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const answer = async (kind: 'removed' | 'available') => {
    if (kind === 'removed' && !(await dialogs.confirm({ title: 'Are all adverts for this unit taken down?', message: 'The OS then closes the permit and marks its adverts as removed, also on the SWK website. On Bayut, Property Finder and Dubizzle you remove them yourself.', ok: 'Yes, they are removed' }))) return
    setBusy(true)
    try { await post(`/api/permits/alerts/${a.id}`, { answer: kind, note }); toast.ok('Saved'); onDone() } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const open = a.status === 'Open'
  return (
    <article id={`alert-${a.id}`} className={cls('cbx-pane grid gap-2.5 p-4 text-[14px]', mark && 'outline outline-2 outline-[var(--cb-accent,#35658f)]')}>
      <div className="flex flex-wrap items-start gap-2"><TriangleAlert size={18} className={cls('mt-0.5 shrink-0', open ? 'text-[var(--cb-down)]' : 'opacity-50')} aria-hidden="true" /><b className="min-w-0 flex-1 text-[15.5px]">{a.title}</b>{!a.sure && <span className="cbx-chip warn">Possible match</span>}<span className={cls('cbx-chip', open && 'down')}>{open ? 'Not answered' : a.status}</span></div>
      <p className="m-0 whitespace-pre-line">{a.details}</p>
      <small className="cbx-muted">{[a.manager_alerted_at ? `Manager told ${fmtIsoStamp(a.manager_alerted_at)}` : 'Manager is told at 07:00', a.owner_alerted_at ? `Owner told ${fmtIsoStamp(a.owner_alerted_at)}` : '', a.answered_at ? `Answered ${fmtIsoStamp(a.answered_at)}${a.answered_name ? ` by ${a.answered_name}` : ''}` : ''].filter(Boolean).join('. ')}</small>
      {a.answer_note && <p className="m-0">Note: {a.answer_note}</p>}
      {open && canEdit && (stay ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void answer('available') }}><div className="min-w-[220px] flex-1"><Field text="Why may the adverts stay?"><input className="input" required minLength={3} autoFocus value={note} onChange={e => setNote(e.target.value)} /></Field></div><button type="submit" className="btn" disabled={busy}>Save</button><button type="button" className="btn outline" onClick={() => setStay(false)}>Back</button></form>
      ) : <div className="flex flex-wrap gap-2"><button type="button" className="btn" disabled={busy} onClick={() => void answer('removed')}><Check size={14} /> Adverts removed</button>{a.kind === 'Permit ended' ? a.permit_id && <Link className="btn outline no-underline" to={`/permits?edit=${a.permit_id}`}>Permit renewed</Link> : <button type="button" className="btn outline" disabled={busy} onClick={() => setStay(true)}>Unit is still available</button>}</div>)}
    </article>
  )
}

function PermitForm({ permit, unitId, data, onClose, onSaved }: { permit: PermitRow | null; unitId: number | null; data: Data; onClose: () => void; onSaved: (id: number) => void }) {
  const toast = useToast(), [busy, setBusy] = useState(false), [text, setText] = useState(''), [find, setFind] = useState('')
  const [f, setF] = useState({ permit_no: permit?.permit_no ?? '', unit_id: permit?.unit_id ?? unitId, unit_label: permit?.unit_label ?? '', purpose: permit?.purpose ?? 'Sale', issue_date: permit?.issue_date ?? '', expiry_date: permit?.expiry_date ?? '', status: permit?.status === 'Closed' || permit?.status === 'Cancelled' ? permit.status : 'Active', agent_id: permit?.agent_id ?? null, notes: permit?.notes ?? '' })
  const [picked, setPicked] = useState(permit?.unit_id ? nameOf(permit) : '')
  const units = useQuery({ queryKey: ['permit-units', find], queryFn: () => get<Stock>('/api/available-inventory', { q: find }), enabled: find.length > 0 })
  // Coming from a unit: its name and whether it is for sale or rent are known.
  const given = useQuery({ queryKey: ['permit-unit', unitId], queryFn: () => get<any>(`/api/e/units/${unitId}`), enabled: !!unitId && !permit })
  useEffect(() => { const u = given.data; if (u) { setPicked(`Unit ${u.unit_no}, ${u._labels?.property_id ?? ''}`.replace(/, $/, '')); if (Number(u.rent_annual) > 0 && !Number(u.sale_price)) setF(p => ({ ...p, purpose: 'Rent' })) } }, [given.data])
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }))
  const save = async (e: { preventDefault: () => void }) => {
    e.preventDefault(); setBusy(true)
    const body = { ...f, unit_label: f.unit_label ?? '', issue_date: f.issue_date || null, expiry_date: f.expiry_date || null, notes: f.notes ?? '' }
    try { const r = permit ? await put<{ id: number }>(`/api/permits/${permit.id}`, body) : await post<{ id: number }>('/api/permits', body); toast.ok('Permit saved'); onSaved(r.id) } catch (err: any) { toast.error(err.message) } finally { setBusy(false) }
  }
  return (
    <Modal open persistent onClose={onClose} width={680} title={permit ? `Permit ${permit.permit_no}` : 'Add a Trakheesi permit'}>
      <form className="grid gap-4" onSubmit={save}>
        <div className="grid gap-2 rounded-[14px] bg-[var(--cb-well)] p-4 text-[14px]"><b>Unit</b>
          {f.unit_id ? <div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1">{picked || `Unit #${f.unit_id}`}</span><button type="button" className="btn outline sm" onClick={() => { setF(p => ({ ...p, unit_id: null })); setPicked('') }}>Choose another unit</button></div> : <>
            <div className="flex gap-2"><input className="input" type="search" aria-label="Find the unit" placeholder="Unit number and building" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setFind(text.trim()) } }} /><button type="button" className="btn" onClick={() => setFind(text.trim())}><Search size={14} /> Find</button></div>
            {units.isFetching ? <Loading /> : units.data?.units.slice(0, 12).map(u => <button key={u.id} type="button" className="btn outline justify-start" onClick={() => { setF(p => ({ ...p, unit_id: u.id, purpose: u.offered })); setPicked(`Unit ${u.unit_no}, ${u.project}`) }}>Unit {u.unit_no}, {u.project}</button>)}
            {find && units.data?.total === 0 && <span>No open unit found. Add its inventory list first, or save the permit without a unit: the OS cannot watch it then.</span>}
          </>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field text="Permit number *"><input className="input" required value={f.permit_no} onChange={set('permit_no')} inputMode="numeric" /></Field>
          <Field text="For"><select className="input" value={f.purpose} onChange={set('purpose')}><option>Sale</option><option>Rent</option></select></Field>
          <Field text="Issued on"><input className="input" type="date" value={f.issue_date} onChange={set('issue_date')} /></Field>
          <Field text="Valid until"><input className="input" type="date" value={f.expiry_date} onChange={set('expiry_date')} /></Field>
          <Field text="Agent"><select className="input" value={f.agent_id ?? ''} onChange={e => setF(p => ({ ...p, agent_id: Number(e.target.value) || null }))}><option value="">Not chosen</option>{data.agents?.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
          {permit && <Field text="Status"><select className="input" value={f.status} onChange={set('status')}><option>Active</option><option>Closed</option><option>Cancelled</option></select></Field>}
        </div>
        <Field text="Notes"><textarea className="input min-h-20" value={f.notes ?? ''} onChange={set('notes')} /></Field>
        <div className="flex gap-2"><button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn outline" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  )
}

function PermitCard({ p, data, mark, onEdit, onDone }: { p: PermitRow; data: Data; mark: boolean; onEdit: () => void; onDone: () => void }) {
  const toast = useToast(), [add, setAdd] = useState(mark && !p.adverts.length && data.can_edit && p.status === 'Active'), [portal, setPortal] = useState('Bayut'), [url, setUrl] = useState(''), [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast.ok(ok); onDone(); return true } catch (e: any) { toast.error(e.message); return false } finally { setBusy(false) } }
  const left = p.expiry_date ? Math.round((Date.parse(p.expiry_date) - Date.parse(todayIso())) / 86400000) : null
  return (
    <article className={cls('cbx-pane grid content-start gap-2.5 p-4 text-[14px]', mark && 'outline outline-2 outline-[var(--cb-accent,#35658f)]')}>
      <div className="flex items-start gap-2"><span className="min-w-0 flex-1"><b className="block text-[15.5px] leading-snug">{nameOf(p)}</b>Permit {p.permit_no}</span><span className={cls('cbx-chip', TONE[p.status])}>{p.status}</span></div>
      <span className="cbx-muted">{[p.purpose, p.expiry_date ? `valid until ${fmtDate(p.expiry_date)}` : 'no end date entered', p.status === 'Active' && left !== null && left >= 0 && left <= 14 ? (left === 0 ? 'last day today' : `${left} day${left === 1 ? '' : 's'} left`) : '', p.agent_name ?? ''].filter(Boolean).join(' · ')}</span>
      {p.unit_id && p.unit_status && p.unit_status !== 'Available' && <span className="cbx-chip warn justify-self-start">Unit is {p.unit_status}</span>}
      {!p.unit_id && p.status === 'Active' && <span className="flex items-start gap-1.5"><TriangleAlert size={15} className="mt-0.5 shrink-0 text-[var(--cb-warn)]" /> Choose the unit, so the OS can watch it.</span>}
      {p.dld_status && <span>At DLD: {p.dld_status}{p.dld_checked_at ? ` (${fmtIsoStamp(p.dld_checked_at)})` : ''}</span>}
      <div className="grid gap-1.5"><b>Adverts</b>
        {!p.adverts.length && <span className="cbx-muted">No advert written down yet.</span>}
        {p.adverts.map(a => { const link = a.website ? null : safeExternalUrl(a.url); return (
          <div key={`${a.website}${a.id}`} className="flex flex-wrap items-center gap-2">
            {link ? <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold"><ExternalLink size={14} /> {a.portal}</a> : <b>{a.portal}</b>}
            <span className={cls('cbx-chip', a.status === 'Live' && 'up')}>{a.status}</span>
            {a.link_check && a.status === 'Live' && <small className={a.link_check === 'Online' ? 'cbx-muted' : 'text-[var(--cb-warn)]'}>{a.link_check}, {fmtIsoStamp(a.link_checked_at)}</small>}
            {data.can_edit && a.status === 'Live' && !a.website && <button type="button" className="btn outline sm" disabled={busy} onClick={() => void run(() => post(`/api/permits/adverts/${a.id}/removed`, {}), 'Advert marked as removed')}>Mark removed</button>}
          </div>) })}
      </div>
      {data.can_edit && (add ? (
        <form className="grid gap-2 rounded-[12px] bg-[var(--cb-well)] p-3" onSubmit={e => { e.preventDefault(); void run(() => post(`/api/permits/${p.id}/adverts`, { portal, listing_url: url }), 'Advert saved').then(ok => { if (ok) { setUrl(''); setAdd(false) } }) }}>
          <Field text="Platform"><select className="input" value={portal} onChange={e => setPortal(e.target.value)}>{data.portals.map(x => <option key={x}>{x}</option>)}</select></Field>
          <Field text="Link to the advert"><input className="input" type="url" required placeholder="https://" value={url} onChange={e => setUrl(e.target.value)} /></Field>
          <div className="flex gap-2"><button type="submit" className="btn sm" disabled={busy}>Save advert</button><button type="button" className="btn outline sm" onClick={() => setAdd(false)}>Cancel</button></div>
        </form>
      ) : <div className="flex flex-wrap gap-2">{p.status === 'Active' && <button type="button" className="btn sm" onClick={() => setAdd(true)}><Plus size={14} /> Add advert</button>}<button type="button" className="btn outline sm" onClick={onEdit}><Pencil size={13} /> Change permit</button></div>)}
    </article>
  )
}

function NightReport({ canEdit }: { canEdit: boolean }) {
  const toast = useToast(), q = useQuery({ queryKey: ['permit-night'], queryFn: () => get<Night>('/api/permits/night'), refetchInterval: x => (x.state.data?.running ? 4000 : false) })
  const run = q.data?.last
  return (
    <details className="cbx-pane p-4 text-[14px]"><summary className="cursor-pointer font-semibold"><Moon size={15} className="mr-1.5 inline" aria-hidden="true" />Night check: {q.data?.running ? 'running now' : run ? fmtIsoStamp(run.at) : 'not done yet'}</summary>
      <div className="mt-3 grid gap-3"><p className="m-0">Every night between 01:00 and 06:00 the OS compares DLD with these units and opens every advert link once.</p>
        {run?.steps.map(s => <div key={s.name}><b>{s.ok ? '' : 'Look here: '}{s.name}</b>: {s.text}{!!s.list?.length && <ul className="m-0 mt-1 grid list-disc gap-0.5 pl-5">{s.list.map(l => <li key={l}>{l}</li>)}</ul>}</div>)}
        {canEdit && <button type="button" className="btn outline sm justify-self-start" disabled={q.data?.running} onClick={() => void post('/api/permits/night', {}).then(() => { toast.ok('The check has started'); void q.refetch() }).catch(e => toast.error(e.message))}>Check now</button>}
      </div></details>
  )
}

export default function PermitsPage() {
  const [params, setParams] = useSearchParams(), qc = useQueryClient()
  const q = useQuery({ queryKey: KEY, queryFn: () => get<Data>('/api/permits') })
  const [text, setText] = useState(''), [tab, setTab] = useState<'Active' | 'all'>('Active'), [old, setOld] = useState(false)
  const d = q.data, go = (p: Record<string, string>) => setParams(p, { replace: true })
  const done = () => void qc.invalidateQueries({ queryKey: ['list'] })
  const alertId = Number(params.get('alert')), permitId = Number(params.get('id'))
  const open = d?.alerts.filter(a => a.status === 'Open') ?? [], past = d?.alerts.filter(a => a.status !== 'Open') ?? []
  const list = useMemo(() => { const w = text.toLowerCase().split(/\s+/).filter(Boolean); return (d?.permits ?? []).filter(p => (tab === 'all' || p.status === 'Active' || p.id === permitId) && w.every(x => [nameOf(p), p.permit_no, p.agent_name, ...p.adverts.map(a => a.portal)].join(' ').toLowerCase().includes(x))).sort((a, b) => Number(b.id === permitId) - Number(a.id === permitId)) }, [d, text, tab, permitId])
  useEffect(() => { if (alertId && d) document.getElementById(`alert-${alertId}`)?.scrollIntoView({ block: 'center' }) }, [alertId, d])
  const edit = params.get('edit'), fresh = params.get('new')
  const editing = d?.can_edit ? (fresh ? null : edit ? d.permits.find(p => p.id === Number(edit)) : undefined) : undefined
  return (
    <div className="mx-auto grid max-w-[1200px] gap-4 pb-10">
      <ModuleHeader title="Trakheesi permits" subtitle="Each permit with its unit and its adverts. When a unit is gone, the Manager is told to remove the adverts, and the Owner after 3 hours without an answer." icon={<ShieldCheck size={22} />} actions={d?.can_edit ? <button type="button" className="btn" onClick={() => go({ new: 'yes' })}><Plus size={15} /> Add permit</button> : undefined} />
      {q.error ? <ErrorBox error={q.error} /> : !d ? <Loading /> : <>
        {(open.length > 0 || alertId > 0) && <section className="grid gap-3" aria-label="Adverts to remove"><h2 className="m-0 text-[17px] font-semibold">Needs an answer ({open.length})</h2>{[...open, ...past.filter(a => a.id === alertId)].map(a => <AlertCard key={a.id} a={a} canEdit={d.can_edit} mark={a.id === alertId} onDone={done} />)}</section>}
        <NightReport canEdit={d.can_edit} />
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-[220px] flex-1"><span className="sr-only">Search permits</span><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60" /><input className="input !pl-10" type="search" placeholder="Permit number, unit, building, agent or platform" value={text} onChange={e => setText(e.target.value)} /></label>
          <div className="flex gap-2" role="group" aria-label="Which permits">{([['Active', 'Active'], ['all', 'All']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} className={cls('btn sm', tab !== k && 'outline')} onClick={() => setTab(k)}>{l} ({k === 'all' ? d.permits.length : d.permits.filter(p => p.status === 'Active').length})</button>)}</div>
        </div>
        {!list.length && <EmptyState icon={<ShieldCheck size={20} />} title={d.permits.length ? 'No permit found' : 'No permits yet'} description={d.can_edit ? 'Add the permit number from Trakheesi, choose its unit, then add the links of the adverts.' : 'The Owner, Admin or Manager adds permits here.'} />}
        <div className="grid gap-3 md:grid-cols-2">{list.slice(0, 200).map(p => <PermitCard key={p.id} p={p} data={d} mark={p.id === permitId} onEdit={() => go({ edit: String(p.id) })} onDone={done} />)}</div>
        {list.length > 200 && <p className="cbx-muted m-0">The first 200 are shown. Use the search to find others.</p>}
        {past.length > 0 && <section className="grid gap-3"><button type="button" className="btn outline justify-self-start" aria-expanded={old} onClick={() => setOld(!old)}>Answered alerts ({past.length})</button>{old && past.map(a => <AlertCard key={a.id} a={a} canEdit={false} mark={false} onDone={done} />)}</section>}
        {editing !== undefined && <PermitForm key={edit ?? fresh} permit={editing} unitId={Number(fresh) || null} data={d} onClose={() => go({})} onSaved={id => { done(); go({ id: String(id) }) }} />}
      </>}
    </div>
  )
}
