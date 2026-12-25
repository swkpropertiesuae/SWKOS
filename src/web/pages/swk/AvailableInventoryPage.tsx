import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Building2, ExternalLink, Search, ShieldCheck, Upload } from 'lucide-react'
import { beds, priceOf, type Stock, type StockUnit } from '@shared/inventory'
import { get } from '../../lib/api'
import { cls, fmtDate, safeExternalUrl } from '../../lib/format'
import { ModuleHeader } from '../../swk/ui'
import { EmptyState, ErrorBox, Loading, Modal } from '../../ui/kit'

/** Every open unit SWK can offer, from the newest lists of developers and management. All staff see it. */
const facts = (u: StockUnit) => [beds(u.bedrooms) || u.unit_type, u.area_sqft ? `${Number(u.area_sqft).toLocaleString('en-US')} sq ft` : '', u.floor_no !== null && u.floor_no !== undefined ? `Floor ${u.floor_no}` : '', u.view ? `${u.view} view` : ''].filter(Boolean).join(' · ')
const TONE: Record<string, string> = { Available: 'up', Reserved: 'warn', 'Under Offer': 'warn' }

function UnitView({ u, canEdit, onClose }: { u: StockUnit; canEdit: boolean; onClose: () => void }) {
  const rows: [string, string][] = [['Building', u.project], ['For', u.offered === 'Rent' ? 'Rent' : 'Sale'], ['Service charge', u.service_charge_annual ? `AED ${u.service_charge_annual.toLocaleString('en-US')} a year` : ''], ['Furnishing', u.furnishing ?? ''], ['Parking', u.parking ?? ''], ['From', u.source ? `${u.source}, list of ${fmtDate(u.list_date)}` : ''], ...Object.entries(u.details)]
  const contacts = Object.entries(u.contacts ?? {})
  return (
    <Modal open onClose={onClose} width={640} title={`Unit ${u.unit_no}, ${u.project}`} footer={canEdit ? <><Link className="btn outline no-underline" to={`/e/units/${u.id}`}>Open the unit record</Link>{!u.permits.length && <Link className="btn no-underline" to={`/permits?new=${u.id}`}><ShieldCheck size={15} /> Add its permit</Link>}</> : undefined}>
      <div className="grid gap-4 text-[14px]">
        <div className="flex flex-wrap items-center gap-2"><b className="text-[20px]">{priceOf(u)}</b><span className={cls('cbx-chip', TONE[u.status])}>{u.status}</span></div>
        <p className="m-0">{facts(u)}</p>
        <dl className="m-0 grid gap-3 sm:grid-cols-2">{rows.filter(r => r[1]).map(([k, v]) => <div key={k}><dt className="cbx-faint text-[12.5px] font-semibold">{k}</dt><dd className="m-0 break-words">{v}</dd></div>)}</dl>
        {contacts.length > 0 && <div className="rounded-[12px] bg-[var(--cb-well)] p-3"><b>Contacts on the list (Owner, Admin and Manager only)</b>{contacts.map(([k, v]) => <div key={k}>{k}: {v}</div>)}</div>}
        <div className="grid gap-1.5"><b>Permit and adverts</b>
          {u.permits.length ? u.permits.map(p => <span key={p.id}>Trakheesi permit {p.permit_no}{p.expiry_date ? `, valid until ${fmtDate(p.expiry_date)}` : ''}</span>) : <span className="cbx-muted">No Trakheesi permit yet. Do not advertise this unit before it has one.</span>}
          {u.adverts.map((a, i) => { const url = safeExternalUrl(a.url); return url ? <a key={i} href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5"><ExternalLink size={14} /> Advert on {a.portal}</a> : <span key={i}>Advert on {a.portal}</span> })}
        </div>
      </div>
    </Modal>
  )
}

export default function AvailableInventoryPage() {
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(params.get('q') ?? '')
  const [open, setOpen] = useState<StockUnit | null>(null)
  const f = Object.fromEntries(['q', 'offered', 'beds', 'project', 'permit', 'sort', 'offset'].map(k => [k, params.get(k) ?? ''])) as Record<string, string>
  const set = (patch: Record<string, string>) => setParams(p => { const n = new URLSearchParams(p); n.delete('offset'); for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k); return n }, { replace: true })
  const q = useQuery({ queryKey: ['list', 'units', 'stock', f], queryFn: () => get<Stock>('/api/available-inventory', f), placeholderData: keepPreviousData })
  const d = q.data, from = d?.offset ?? 0
  const pick = (k: string, label: string, options: [string, string][]) => <label className="grid gap-1 text-[13px]"><span className="font-semibold">{label}</span><select className="input" value={f[k]} onChange={e => set({ [k]: e.target.value })}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  return (
    <div className="mx-auto grid max-w-[1200px] gap-4 pb-10">
      <ModuleHeader title="Available inventory" subtitle="Units we can offer now, from the newest lists of developers and property management." icon={<Building2 size={22} />}
        actions={d?.can_edit ? <><Link to="/inventory-lists" className="btn no-underline"><Upload size={15} /> Add inventory list</Link><Link to="/permits" className="btn outline no-underline"><ShieldCheck size={15} /> Permits</Link></> : <Link to="/permits" className="btn outline no-underline"><ShieldCheck size={15} /> Permits</Link>} />
      {!!d?.waiting && <Link to="/inventory-lists" className="cbx-pane flex items-center gap-2 p-3 text-[14px] text-inherit"><b>{d.waiting} list{d.waiting === 1 ? '' : 's'}</b> waiting for your check</Link>}
      <form className="relative" role="search" onSubmit={e => { e.preventDefault(); set({ q: text.trim() }) }}>
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60" aria-hidden="true" />
        <input className="input !h-12 !pl-11 !text-[16px]" type="search" aria-label="Search units" placeholder="Building, unit number, area or developer" value={text} onChange={e => { setText(e.target.value); if (!e.target.value) set({ q: '' }) }} onBlur={() => text.trim() !== f.q && set({ q: text.trim() })} />
      </form>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {pick('offered', 'For', [['', 'Sale and rent'], ['Sale', 'Sale'], ['Rent', 'Rent']])}
        {pick('beds', 'Bedrooms', [['', 'Any'], ['0', 'Studio'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4 or more']])}
        {pick('project', 'Building', [['', 'All buildings'], ...(d?.projects ?? []).map(p => [String(p.id), `${p.name} (${p.units})`] as [string, string])])}
        {pick('permit', 'Permit', [['', 'With or without'], ['yes', 'With permit'], ['no', 'Without permit']])}
        {pick('sort', 'Order', [['', 'Newest list first'], ['price', 'Lowest price first'], ['price_desc', 'Highest price first']])}
      </div>
      {q.error ? <ErrorBox error={q.error} /> : !d ? <Loading /> : (
        <>
          <p className="cbx-muted m-0 text-[14px]" aria-live="polite">{d.total.toLocaleString('en-US')} unit{d.total === 1 ? '' : 's'}</p>
          {!d.units.length && <EmptyState icon={<Building2 size={20} />} title="No units found" description={Object.values(f).some(Boolean) ? 'Change the search or the filters.' : 'Units appear here when the Owner, Admin or Manager adds an inventory list.'} />}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {d.units.map(u => (
              <button key={u.id} type="button" onClick={() => setOpen(u)} className="cbx-pane grid cursor-pointer content-start gap-1.5 border-0 p-4 text-left text-inherit">
                <span className="flex items-start gap-2"><b className="min-w-0 flex-1 text-[16px] leading-snug">{u.project}</b><span className={cls('cbx-chip shrink-0', TONE[u.status])}>{u.status}</span></span>
                <span className="text-[14px]">Unit {u.unit_no}</span>
                <b className="text-[17px]">{priceOf(u)}</b>
                <span className="cbx-muted text-[13.5px]">{facts(u) || 'No size on the list'}</span>
                {(u.permits.length > 0 || u.adverts.length > 0) && <span className="flex flex-wrap gap-1.5">{u.permits.length > 0 && <span className="cbx-chip up">Permit</span>}{u.adverts.map((a, i) => <span key={i} className="cbx-chip">{a.portal}</span>)}</span>}
                {u.source && <small className="cbx-faint">{u.source}, {fmtDate(u.list_date)}</small>}
              </button>
            ))}
          </div>
          {d.total > 60 && <nav className="flex items-center justify-between gap-3" aria-label="Pages">
            <button type="button" className="btn outline" disabled={!from} onClick={() => set({ offset: String(Math.max(0, from - 60) || '') })}>Back</button>
            <span className="cbx-muted text-[13.5px]">{from + 1} to {Math.min(from + 60, d.total)} of {d.total.toLocaleString('en-US')}</span>
            <button type="button" className="btn outline" disabled={from + 60 >= d.total} onClick={() => set({ offset: String(from + 60) })}>Next</button>
          </nav>}
        </>
      )}
      {open && <UnitView u={open} canEdit={!!d?.can_edit} onClose={() => setOpen(null)} />}
    </div>
  )
}
