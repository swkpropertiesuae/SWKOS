import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, FileCheck, FileText, Pencil, Phone, Plus, Search, Trash2, TriangleAlert, Upload } from 'lucide-react'
import { findNocs, lines, nocsForPlace, nocAreas, nocStatus, type Noc, type NocFile, type NocList, type NocState } from '@shared/nocs'
import { del, downloadAuthFile, get, openAuthFile, post, put, upload, useAuthObjectUrl } from '../../lib/api'
import { cls, fmtDate } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { ModuleHeader } from '../../swk/ui'
import { EmptyState, ErrorBox, Loading, Modal, useDialogs } from '../../ui/kit'

/** Building NOCs: staff find the paper by building or area, show it at the building, and the office replaces it when a new one comes. */
const useNocs = () => useQuery({ queryKey: ['list', 'property_nocs'], queryFn: () => get<NocList>('/api/nocs'), staleTime: 60_000 })
const CHIP: Record<NocState, string> = { expired: 'down', soon: 'warn', valid: 'up', open: 'up' }

export function StatusChip({ noc }: { noc: Noc }) {
  const s = nocStatus(noc.expiry_date)
  return <span className={cls('cbx-chip', CHIP[s.state])}>{s.label}</span>
}

/** On the site visit page: the NOCs that fit the place of the visit. */
export function SiteNocs({ place }: { place: string }) {
  const { data } = useNocs()
  const fit = useMemo(() => (data ? nocsForPlace(data.nocs, place).slice(0, 5) : []), [data, place])
  return (
    <section className="cbx-pane grid gap-2 p-4" aria-label="Building NOCs">
      <div className="flex flex-wrap items-center gap-2">
        <FileCheck size={18} aria-hidden="true" /><b className="min-w-0 flex-1">{fit.length ? 'NOCs for this place' : 'Building NOCs'}</b>
        <Link to="/nocs" className="btn sm no-underline"><Search size={14} /> Find a NOC</Link>
      </div>
      {fit.length ? fit.map(n => (
        <Link key={n.id} to={`/nocs?id=${n.id}`} className="flex flex-wrap items-center gap-2 rounded-[12px] bg-[var(--cb-well)] px-3 py-2.5 text-inherit no-underline">
          <span className="min-w-0 flex-1"><b className="block text-[14px]">{n.name}</b><small className="cbx-muted">{n.areas}</small></span><StatusChip noc={n} />
        </Link>
      )) : <p className="cbx-muted m-0 text-[13.5px]">Open the landlord’s letter and show it to building security.</p>}
    </section>
  )
}

function PagePicture({ file, page }: { file: NocFile; page: number }) {
  const [failed, setFailed] = useState(false)
  const src = useAuthObjectUrl(`/api/nocs/files/${file.id}/page/${page}`, () => setFailed(true))
  if (failed) return <p className="cbx-pane m-0 p-4 text-[13.5px]">This page did not load. Use “Open the file”.</p>
  return <img src={src} alt={`${file.name}, page ${page}`} className="block w-full rounded-[12px] border border-[var(--bw-line)] bg-white" onError={() => src && setFailed(true)} />
}

function Papers({ files }: { files: NocFile[] }) {
  const toast = useToast()
  const open = (f: NocFile, save: boolean) => void (save ? downloadAuthFile : openAuthFile)(`/api/nocs/files/${f.id}`, f.name).catch(e => toast.error(e.message))
  return <>{files.map(f => (
    <div key={f.id} className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="cbx-muted min-w-0 flex-1 truncate text-[13px]">{f.name}</span>
        <button type="button" className="btn outline sm" onClick={() => open(f, false)}><FileText size={14} /> Open the file</button>
        <button type="button" className="btn outline sm" onClick={() => open(f, true)}><Download size={14} /> Download</button>
      </div>
      {Array.from({ length: f.pages }, (_, i) => <PagePicture key={i} file={f} page={i + 1} />)}
    </div>
  ))}</>
}

function NocView({ noc, canEdit, onClose, onEdit }: { noc: Noc; canEdit: boolean; onClose: () => void; onEdit: () => void }) {
  const expired = nocStatus(noc.expiry_date).state === 'expired', rules = lines(noc.notes), contact = lines(noc.contact), buildings = lines(noc.buildings)
  return (
    <Modal open onClose={onClose} width={860} title={noc.name} footer={canEdit ? <button type="button" className="btn" onClick={onEdit}><Pencil size={14} /> Replace or edit this NOC</button> : undefined}>
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2"><StatusChip noc={noc} /><span className="cbx-chip">{noc.allowed_for}</span>{nocAreas(noc).map(a => <span key={a} className="cbx-chip">{a}</span>)}</div>
        {expired && <p role="alert" className="m-0 flex items-start gap-2 rounded-[12px] bg-[var(--cb-down-soft)] p-3 text-[14px] text-[var(--cb-down)]"><TriangleAlert size={18} className="mt-0.5 shrink-0" /> This NOC has ended. Do not advertise or show with it. Ask the office for the new one.</p>}
        {rules.length > 0 && <div className="rounded-[12px] bg-[var(--cb-warn-soft)] p-3 text-[14px]"><b>Rules for this building</b><ul className="m-0 mt-1 grid list-disc gap-1 pl-5">{rules.map(r => <li key={r}>{r}</li>)}</ul></div>}
        {noc.files.length ? <Papers files={noc.files} /> : <p className="cbx-muted m-0">No file has been added to this NOC yet.</p>}
        <dl className="m-0 grid gap-3 text-[14px] sm:grid-cols-2">
          <div><dt className="cbx-faint text-[12.5px] font-semibold">Company that gave the NOC</dt><dd className="m-0">{noc.company}</dd></div>
          <div><dt className="cbx-faint text-[12.5px] font-semibold">Dates</dt><dd className="m-0">{noc.issue_date ? `Issued ${fmtDate(noc.issue_date)}. ` : ''}{noc.validity}</dd></div>
          {noc.reference && <div><dt className="cbx-faint text-[12.5px] font-semibold">NOC number</dt><dd className="m-0">{noc.reference}</dd></div>}
        </dl>
        {buildings.length > 0 && <div className="text-[14px]"><b>Buildings on this NOC ({buildings.length})</b><ul className="m-0 mt-1 grid list-disc gap-1 pl-5 sm:grid-cols-2">{buildings.map(b => <li key={b}>{b}</li>)}</ul></div>}
        {contact.length > 0 && <div className="text-[14px]"><b className="flex items-center gap-1.5"><Phone size={14} /> Who to contact</b><ul className="m-0 mt-1 grid list-disc gap-1 pl-5">{contact.map(c => <li key={c}>{c}</li>)}</ul></div>}
        {noc.old_files.length > 0 && <details><summary className="cursor-pointer text-[14px] font-semibold">Older papers ({noc.old_files.length}), seen by the office only</summary><div className="mt-3 grid gap-3"><Papers files={noc.old_files} /></div></details>}
      </div>
    </Modal>
  )
}

type Form = Record<'name' | 'company' | 'buildings' | 'areas' | 'allowed_for' | 'reference' | 'issue_date' | 'expiry_date' | 'validity' | 'notes' | 'contact', string>
const FORM_KEYS = ['name', 'company', 'buildings', 'areas', 'allowed_for', 'reference', 'issue_date', 'expiry_date', 'validity', 'notes', 'contact'] as const

function NocForm({ noc, onClose, onSaved }: { noc: Noc | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast(), dialogs = useDialogs()
  const [f, setF] = useState(() => Object.fromEntries(FORM_KEYS.map(k => [k, noc?.[k] ?? (k === 'allowed_for' ? 'Marketing' : '')])) as Form)
  const [fresh, setFresh] = useState<File[]>([])
  const [keep, setKeep] = useState<number[]>([])
  // Kept so that a second try after a failed upload continues with the same record.
  const [id, setId] = useState(noc?.id ?? 0)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }))
  const input = (k: keyof Form, label: string, o: { type?: string; required?: boolean; hint?: string; wide?: boolean } = {}) => (
    <label className={cls('grid content-start gap-1 text-[13.5px]', o.wide && 'sm:col-span-2')}><span className="font-semibold">{label}{o.required ? ' *' : ''}</span><input className="input" type={o.type ?? 'text'} required={o.required} value={f[k]} onChange={set(k)} />{o.hint && <small className="cbx-muted">{o.hint}</small>}</label>
  )
  const area = (k: keyof Form, label: string) => <label className="grid gap-1 text-[13.5px] sm:col-span-2"><span className="font-semibold">{label}</span><textarea className="input min-h-24" value={f[k]} onChange={set(k)} /></label>

  const save = async (e: { preventDefault: () => void }) => {
    e.preventDefault()
    if (!noc && !fresh.length) return toast.error('Add the NOC file first')
    if (f.issue_date && f.expiry_date && f.expiry_date < f.issue_date) return toast.error('“Valid until” is before the issue date. Check the dates.')
    setBusy(true)
    try {
      const fields = Object.fromEntries(FORM_KEYS.map(k => [k, f[k].trim() || null]))
      let target = id
      if (!target) { target = (await post<{ id: number }>('/api/e/property_nocs', fields)).id; setId(target) }
      if (fresh.length) {
        const up: { id: number }[] = await upload(fresh, { link_entity: 'property_nocs', link_id: target, category: 'NOC draft' })
        await post(`/api/nocs/${target}/publish`, { fields, file_ids: [...keep, ...up.map(x => x.id)] })
        toast.ok('Saved. All staff see the new NOC now and get an alert.')
      } else {
        await put(`/api/e/property_nocs/${target}`, fields)
        toast.ok('Saved')
      }
      onSaved()
    } catch (err: any) { toast.error(err.message) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!noc || !(await dialogs.confirm({ title: `Delete “${noc.name}”?`, message: 'Staff will no longer see it. It goes to the recycle bin, where the Owner or Admin can bring it back.', danger: true, ok: 'Delete' }))) return
    setBusy(true)
    try { await del(`/api/e/property_nocs/${noc.id}?recycle=1`); toast.ok('Deleted'); onSaved() } catch (err: any) { toast.error(err.message) } finally { setBusy(false) }
  }
  return (
    <Modal open persistent onClose={onClose} width={760} title={noc ? `Replace or edit: ${noc.name}` : 'Add a NOC'}>
      <form className="grid gap-4" onSubmit={save}>
        <div className="grid gap-2 rounded-[14px] bg-[var(--cb-well)] p-4">
          <label className="grid gap-1.5 text-[14px]"><span className="flex items-center gap-1.5 font-semibold"><Upload size={15} /> {noc ? 'New NOC file (leave empty to change only the details)' : 'NOC file *'}</span><input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp" className="file:mr-3 file:cursor-pointer file:rounded-[10px] file:border-0 file:bg-[#35658f] file:px-3 file:py-2 file:font-semibold file:text-white" onChange={e => setFresh(Array.from(e.target.files ?? []))} /><small className="cbx-muted">PDF or photo.{noc ? ' The old paper is kept for the office, and staff see only the new one.' : ''}</small></label>
          {fresh.length > 0 && noc?.files.map(x => <label key={x.id} className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" checked={keep.includes(x.id)} onChange={e => setKeep(k => e.target.checked ? [...k, x.id] : k.filter(i => i !== x.id))} /> Also keep showing “{x.name}”</label>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {input('issue_date', 'Issued on', { type: 'date' })}{input('expiry_date', 'Valid until', { type: 'date', hint: 'Leave empty when the NOC has no end date' })}
          {input('validity', 'What the NOC says about its dates', { wide: true, hint: 'For example: 3 months from the issue date' })}
          {input('name', 'Building or project', { required: true, wide: true })}{input('company', 'Company that gave the NOC', { required: true })}
          <label className="grid content-start gap-1 text-[13.5px]"><span className="font-semibold">Allowed for</span><select className="input" value={f.allowed_for} onChange={set('allowed_for')}>{['Rent', 'Sale', 'Rent & sale', 'Marketing'].map(o => <option key={o}>{o}</option>)}</select></label>
          {input('areas', 'Areas, separated by commas', { hint: 'For example: JVC, Al Barsha' })}{input('reference', 'NOC number')}
          {area('buildings', 'Buildings on the NOC, one per line')}{area('notes', 'Rules for staff at the building, one per line')}{area('contact', 'Who to contact, one per line')}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn outline" disabled={busy} onClick={onClose}>Cancel</button>
          {noc && <button type="button" className="btn outline ml-auto text-[var(--cb-down)]" disabled={busy} onClick={() => void remove()}><Trash2 size={14} /> Delete</button>}
        </div>
      </form>
    </Modal>
  )
}

export default function NocsPage() {
  const q = useNocs(), qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(params.get('q') ?? '')
  const [area, setArea] = useState('')
  const all = q.data?.nocs ?? [], canEdit = q.data?.can_edit ?? false
  const go = (next: Record<string, string>) => setParams(next, { replace: true })
  const areas = useMemo(() => {
    const count = new Map<string, number>()
    for (const n of all) for (const a of nocAreas(n)) count.set(a, (count.get(a) ?? 0) + 1)
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [all])
  const found = useMemo(() => {
    const r = findNocs(area ? all.filter(n => nocAreas(n).includes(area)) : all, text)
    const ended = (n: Noc) => Number(nocStatus(n.expiry_date).state === 'expired')
    // NOCs that ended go last, unless the list is a "closest match" order.
    return r.exact ? { ...r, nocs: [...r.nocs].sort((a, b) => ended(a) - ended(b)) } : r
  }, [all, area, text])
  const open = all.find(n => String(n.id) === params.get('id')), edit = params.get('edit')
  const editing = canEdit && edit ? (edit === 'new' ? null : all.find(n => String(n.id) === edit)) : undefined
  return (
    <div className="mx-auto grid max-w-[1200px] gap-4 pb-10">
      <ModuleHeader title="Building NOCs" subtitle="Letters from landlords and developers. Find the building, open the NOC and show it at the site." icon={<FileCheck size={22} />} actions={canEdit ? <button type="button" className="btn" onClick={() => go({ edit: 'new' })}><Plus size={15} /> Add a NOC</button> : undefined} />
      <label className="relative block">
        <span className="sr-only">Search by building, area or company</span>
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60" aria-hidden="true" />
        <input className="input !h-12 !pl-11 !text-[16px]" type="search" placeholder="Building, area or company" value={text} onChange={e => setText(e.target.value)} />
      </label>
      <div className="flex gap-2 max-sm:-mx-3 max-sm:overflow-x-auto max-sm:px-3 max-sm:pb-1 sm:flex-wrap" role="group" aria-label="Area">
        {[['', all.length] as [string, number], ...areas].map(([a, n]) => <button key={a} type="button" aria-pressed={area === a} className={cls('btn sm shrink-0', area !== a && 'outline')} onClick={() => setArea(a)}>{a || 'All areas'} ({n})</button>)}
      </div>
      {q.error ? <ErrorBox error={q.error} /> : q.isLoading ? <Loading /> : (
        <>
          {!found.exact && found.nocs.length > 0 && <p className="cbx-muted m-0 text-[14px]">No NOC has all these words. These are the closest.</p>}
          {!found.nocs.length && <EmptyState icon={<FileCheck size={20} />} title="No NOC found for this" description="Try the building name alone, or the area. If it is not here, SWK has no NOC for it: ask the office before you advertise or show." />}
          <div className="grid gap-3 md:grid-cols-2">
            {found.nocs.map(n => {
              const buildings = lines(n.buildings), words = text.toLowerCase().split(/\s+/).filter(Boolean)
              const shown = words.length ? [...buildings].sort((a, b) => Number(words.every(w => b.toLowerCase().includes(w))) - Number(words.every(w => a.toLowerCase().includes(w)))) : buildings
              return (
                <button key={n.id} type="button" onClick={() => go({ id: String(n.id) })} className="cbx-pane grid cursor-pointer content-start gap-2 border-0 p-4 text-left text-inherit">
                  <b className="text-[16px] leading-snug">{n.name}</b>
                  <span className="cbx-muted text-[13.5px]">{n.company}</span>
                  <span className="flex flex-wrap gap-1.5"><StatusChip noc={n} /><span className="cbx-chip">{n.allowed_for}</span></span>
                  <span className="text-[13.5px]"><b>{n.areas}</b></span>
                  <span className="cbx-muted text-[13.5px]">{shown.slice(0, 3).join(' · ')}{shown.length > 3 ? ` and ${shown.length - 3} more` : ''}</span>
                </button>
              )
            })}
          </div>
        </>
      )}
      {open && !edit && <NocView noc={open} canEdit={canEdit} onClose={() => go({})} onEdit={() => go({ edit: String(open.id) })} />}
      {editing !== undefined && <NocForm key={edit} noc={editing} onClose={() => go(editing ? { id: String(editing.id) } : {})} onSaved={() => { void qc.invalidateQueries({ queryKey: ['list', 'property_nocs'] }); go({}) }} />}
    </div>
  )
}
