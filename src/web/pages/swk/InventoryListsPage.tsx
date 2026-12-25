import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Check, FileText, Pencil, Search, Trash2, TriangleAlert, Upload } from 'lucide-react'
import { BUSINESS_LINES, type BusinessLine } from '@shared/business-lines'
import { FIELD_LABEL, showValue, type ListCheck, type ListField, type ListPlan, type ListRow, type ListUnit, type Unread } from '@shared/inventory'
import { get, openAuthFile, post, upload } from '../../lib/api'
import { cls, fmtDate, fmtIsoStamp, todayIso } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { ModuleHeader } from '../../swk/ui'
import { ErrorBox, Loading, Modal, useDialogs } from '../../ui/kit'

/** Inventory lists: the Owner, Admin and Manager upload what a developer or management sends, check what could not be read, and take it into use. */
const TONE: Record<ListRow['status'], string> = { Reading: 'warn', 'To check': 'warn', 'In use': 'up', Replaced: '', Discarded: '', 'Not readable': 'down' }
const STATUSES = ['Available', 'Reserved', 'Under Offer', 'Sold', 'Rented', 'Blocked']
const Label = ({ text, children, className }: { text: string; children: React.ReactNode; className?: string }) => <label className={cls('grid content-start gap-1 text-[13.5px]', className)}><span className="font-semibold">{text}</span>{children}</label>

export default function InventoryListsPage() {
  const { id } = useParams()
  return id ? <CheckList key={id} id={Number(id)} /> : <Lists />
}

// ------------------------------------------------------------------ upload and earlier lists
function Lists() {
  const nav = useNavigate(), toast = useToast(), qc = useQueryClient(), input = useRef<HTMLInputElement>(null)
  const q = useQuery({ queryKey: ['list', 'inventory_lists'], queryFn: () => get<{ accept: string; senders: string[]; lists: ListRow[] }>('/api/inventory-lists'), refetchInterval: x => (x.state.data?.lists.some(l => l.status === 'Reading') ? 3000 : false) })
  const [files, setFiles] = useState<File[]>([])
  const [f, setF] = useState({ source_name: '', source_kind: 'Developer', offered: 'Sale', received_date: todayIso(), full_list: 'yes', message: '' })
  const [busy, setBusy] = useState(false), [paste, setPaste] = useState(false), [over, setOver] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }))
  const senders = useMemo(() => [...new Map((q.data?.lists ?? []).map(l => [l.source_name.toLowerCase(), l])).values()], [q.data])
  // A known sender brings its kind and whether it lets or sells.
  const sender = (name: string) => { const known = senders.find(s => s.source_name.toLowerCase() === name.trim().toLowerCase()); setF(p => ({ ...p, source_name: name, ...(known ? { source_kind: known.source_kind, offered: known.offered } : {}) })) }
  const send = async (e: { preventDefault: () => void }) => {
    e.preventDefault()
    if (!files.length && !f.message.trim()) return toast.error('Choose the file of the list, or paste the message')
    setBusy(true)
    try { const r = await upload(files, f, '/api/inventory-lists'); void qc.invalidateQueries({ queryKey: ['list', 'inventory_lists'] }); nav(`/inventory-lists/${r.id}`) } catch (err: any) { toast.error(err.message) } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto grid max-w-[1100px] gap-4 pb-10">
      <ModuleHeader title="Inventory lists" subtitle="Upload the list a developer or property management sends you. The OS reads it and shows you what it could not read." icon={<Upload size={22} />} actions={<Link to="/available-inventory" className="btn outline no-underline"><Building2 size={15} /> Available inventory</Link>} />
      {q.error ? <ErrorBox error={q.error} /> : !q.data ? <Loading /> : <>
        <form className="cbx-pane grid gap-4 p-4" onSubmit={send}>
          <label className={cls('grid cursor-pointer gap-1.5 rounded-[14px] border-2 border-dashed p-5 text-center', over ? 'border-[var(--cb-accent,#35658f)] bg-[var(--cb-well)]' : 'border-[var(--bw-line)]')} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); setFiles([...e.dataTransfer.files]) }}>
            <Upload size={24} className="mx-auto" aria-hidden="true" />
            <b className="text-[16px]">{files.length ? files.map(x => x.name).join(', ') : 'Choose the list'}</b>
            <span className="cbx-muted text-[13.5px]">Excel, PDF, photo, CSV, Word or PowerPoint. Several files or photos of one list together are fine.</span>
            <input ref={input} type="file" multiple accept={q.data.accept} className="sr-only" onChange={e => setFiles([...(e.target.files ?? [])])} />
          </label>
          {paste ? <Label text="Message from WhatsApp or email"><textarea className="input min-h-32" value={f.message} onChange={set('message')} placeholder={'Sky Canal\nUnit 1502, 1 bed, 780 sq ft, AED 1,200,000, available'} /></Label> : <button type="button" className="btn outline sm justify-self-start" onClick={() => setPaste(true)}><FileText size={14} /> Paste a message instead</button>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Label text="Sent by *"><input className="input" list="list-senders" required minLength={2} value={f.source_name} onChange={e => sender(e.target.value)} placeholder="Name of the developer or company" /><datalist id="list-senders">{senders.map(s => <option key={s.id} value={s.source_name} />)}</datalist></Label>
            <Label text="They are"><select className="input" value={f.source_kind} onChange={set('source_kind')}>{q.data.senders.map(s => <option key={s}>{s}</option>)}</select></Label>
            <Label text="Units are for"><select className="input" value={f.offered} onChange={set('offered')}><option>Sale</option><option>Rent</option></select></Label>
            <Label text="Date of the list"><input className="input" type="date" required max={todayIso()} value={f.received_date} onChange={set('received_date')} /></Label>
          </div>
          <fieldset className="m-0 grid gap-2 border-0 p-0 text-[14px]"><legend className="mb-1 p-0 text-[13.5px] font-semibold">What does this list show?</legend>
            <label className="flex items-start gap-2"><input type="radio" name="full" className="mt-1" checked={f.full_list === 'yes'} onChange={() => setF(p => ({ ...p, full_list: 'yes' }))} /><span>All units they have open now. Units that are not on it any more are closed.</span></label>
            <label className="flex items-start gap-2"><input type="radio" name="full" className="mt-1" checked={f.full_list === 'no'} onChange={() => setF(p => ({ ...p, full_list: 'no' }))} /><span>Only some units. Nothing is closed.</span></label>
          </fieldset>
          <button type="submit" className="btn justify-self-start" disabled={busy}>{busy ? 'Uploading…' : 'Upload and read'}</button>
        </form>
        <section className="grid gap-2" aria-label="Earlier lists">
          <h2 className="m-0 text-[17px] font-semibold">Lists</h2>
          {!q.data.lists.length && <p className="cbx-muted m-0">No list has been added yet.</p>}
          {q.data.lists.map(l => (
            <Link key={l.id} to={`/inventory-lists/${l.id}`} className="cbx-pane flex flex-wrap items-center gap-x-4 gap-y-1 p-3.5 text-inherit no-underline">
              <span className="min-w-0 flex-1"><b className="block text-[15px]">{l.source_name}</b><small className="cbx-muted">{l.offered}, list of {fmtDate(l.received_date)}{l.uploaded_name ? `, added by ${l.uploaded_name}` : ''}</small></span>
              <span className="text-[13.5px]">{l.status === 'In use' || l.status === 'Replaced' ? `${l.units_read} units: ${l.units_new ?? 0} new, ${l.units_changed ?? 0} changed, ${l.units_closed ?? 0} closed` : l.status === 'To check' ? `${l.units_read} units, ${l.not_read_count} to check` : ''}</span>
              <span className={cls('cbx-chip', TONE[l.status])}>{l.status}</span>
            </Link>
          ))}
        </section>
      </>}
    </div>
  )
}

// ------------------------------------------------------------------ one list
type Answer = { kind: 'ok' } | { kind: 'value'; value: string } | { kind: 'empty' } | { kind: 'not_unit' } | { kind: 'unit'; unit: NewUnit }
interface NewUnit { unit_no: string; project?: string; bedrooms?: string; area_sqft?: string; price?: string; status?: string }
interface Place { property_id: number | null; new_title: string; line: BusinessLine }

function CheckList({ id }: { id: number }) {
  const q = useQuery({ queryKey: ['list', 'inventory_lists', id], queryFn: () => get<ListCheck>(`/api/inventory-lists/${id}`), refetchInterval: x => (x.state.data?.list.status === 'Reading' ? 2000 : false), refetchOnWindowFocus: false })
  const nav = useNavigate(), toast = useToast(), dialogs = useDialogs(), qc = useQueryClient()
  const d = q.data
  const discard = async () => {
    if (!(await dialogs.confirm({ title: 'Put this list away?', message: 'It will not be used. The units in the OS stay as they are.', ok: 'Put away' }))) return
    try { await post(`/api/inventory-lists/${id}/discard`, {}); void qc.invalidateQueries({ queryKey: ['list', 'inventory_lists'] }); nav('/inventory-lists') } catch (e: any) { toast.error(e.message) }
  }
  const open = ['Reading', 'To check', 'Not readable'].includes(d?.list.status ?? '')
  return (
    <div className="mx-auto grid max-w-[1200px] gap-4 pb-32">
      <ModuleHeader title={d ? `List of ${d.list.source_name}` : 'Inventory list'} subtitle={d ? `${d.list.offered}, ${fmtDate(d.list.received_date)}. ${d.list.full_list ? 'Shows all open units.' : 'Shows only some units.'}` : undefined} icon={<Upload size={22} />}
        actions={<><Link to="/inventory-lists" className="btn outline no-underline">All lists</Link>{open && <button type="button" className="btn outline" onClick={() => void discard()}><Trash2 size={14} /> Put away</button>}</>} />
      {q.error ? <ErrorBox error={q.error} /> : !d ? <Loading /> : <>
        <div className="flex flex-wrap gap-2">{d.files.map(f => <button key={f.id} type="button" className="btn outline sm" onClick={() => void openAuthFile(`/api/inventory-lists/files/${f.id}`, f.name).catch(e => toast.error(e.message))}><FileText size={14} /> {f.name}</button>)}</div>
        {d.list.status === 'Reading' && <div className="cbx-pane p-5"><Loading label="Reading the list…" /><p className="cbx-muted m-0 text-[14px]">Excel and PDF take seconds. Photos and scans take up to a minute for each page. You can leave this page, the OS keeps reading.</p></div>}
        {d.list.status === 'Not readable' && <div role="alert" className="cbx-pane flex items-start gap-3 p-4 text-[15px]"><TriangleAlert size={20} className="mt-0.5 shrink-0 text-[var(--cb-down)]" /><span><b className="block">This list could not be read</b>{d.list.error}</span></div>}
        {['In use', 'Replaced', 'Discarded'].includes(d.list.status) && <div className="cbx-pane grid gap-1 p-4 text-[15px]"><span className={cls('cbx-chip justify-self-start', TONE[d.list.status])}>{d.list.status}</span>{d.list.status !== 'Discarded' && <span>{d.list.units_read} units read: {d.list.units_new ?? 0} new, {d.list.units_changed ?? 0} changed, {d.list.units_closed ?? 0} closed.{d.list.applied_name ? ` Checked by ${d.list.applied_name}, ${fmtIsoStamp(d.list.applied_at)}.` : ''}</span>}</div>}
        {d.list.status === 'To check' && d.read && <Checker d={d} />}
      </>}
    </div>
  )
}

const isPrice = (f?: string) => /price|rent|charge/.test(f ?? '')
function ValueInput({ field, value, onChange, label }: { field?: string; value: string; onChange: (v: string) => void; label: string }) {
  if (field === 'status') return <select className="input" aria-label={label} value={value} onChange={e => onChange(e.target.value)}><option value="">Choose</option>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
  return <input className="input" aria-label={label} value={value} onChange={e => onChange(e.target.value)} inputMode={isPrice(field) || field === 'area_sqft' ? 'decimal' : undefined} placeholder={isPrice(field) ? 'AED' : field === 'bedrooms' ? 'Studio, 1, 2…' : field === 'area_sqft' ? 'sq ft' : ''} />
}

function Problem({ p, unit, answer, onAnswer }: { p: Unread; unit?: ListUnit; answer?: Answer; onAnswer: (a: Answer | null) => void }) {
  const now = p.field ? (p.field === 'building' ? unit?.project : (unit as any)?.[p.field]) : undefined
  const has = now !== undefined && now !== null && now !== ''
  const [v, setV] = useState(has ? String(now) : ''), [form, setForm] = useState<NewUnit | null>(null)
  if (answer) return (
    <div className="cbx-pane flex flex-wrap items-center gap-3 p-3 text-[14px]"><Check size={16} className="text-[var(--cb-up)]" aria-hidden="true" />
      <span className="min-w-0 flex-1">{p.unit_no ? `Unit ${p.unit_no}, ` : ''}{p.column}: <b>{answer.kind === 'ok' ? (p.field ? showValue(p.field, now) : 'seen') : answer.kind === 'value' ? answer.value : answer.kind === 'empty' ? 'left empty' : answer.kind === 'unit' ? `added unit ${answer.unit.unit_no}` : 'not a unit'}</b></span>
      <button type="button" className="btn outline sm" onClick={() => onAnswer(null)}>Change</button></div>
  )
  return (
    <div className="cbx-pane grid gap-2.5 p-4 text-[14px]">
      <div><b className="text-[15px]">{p.unit_no ? `Unit ${p.unit_no}: ` : ''}{p.column}</b><span className="cbx-muted block text-[13px]">{p.at}</span></div>
      {p.pic && <img src={p.pic} alt={`${p.column} in the picture`} className="max-h-24 max-w-full justify-self-start rounded-[8px] border border-[var(--bw-line)] bg-white" />}
      {p.value && <div>{p.pic ? 'The OS reads' : 'The file shows'}: <b className="break-words">{p.value}</b></div>}
      <div className="flex items-start gap-1.5"><TriangleAlert size={15} className="mt-0.5 shrink-0 text-[var(--cb-warn)]" aria-hidden="true" /> {p.why}</div>
      {p.unit !== null && p.field ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[160px] flex-1"><ValueInput field={p.field} value={v} onChange={setV} label={`Right value for ${p.column}`} /></div>
          <button type="button" className="btn" disabled={!v.trim()} onClick={() => onAnswer(has && v === String(now) ? { kind: 'ok' } : { kind: 'value', value: v.trim() })}><Check size={14} /> {has && v === String(now) ? 'This is right' : 'Save'}</button>
          {p.field !== 'unit_no' && <button type="button" className="btn outline" onClick={() => onAnswer({ kind: 'empty' })}>Leave empty</button>}
        </div>
      ) : p.column === 'File' ? <button type="button" className="btn outline justify-self-start" onClick={() => onAnswer({ kind: 'ok' })}>Go on without it</button> : form ? (
        <div className="grid gap-2 sm:grid-cols-3">
          {([['unit_no', 'Unit number *'], ['project', 'Building'], ['bedrooms', 'Bedrooms'], ['area_sqft', 'Size (sq ft)'], ['price', 'Price (AED)']] as const).map(([k, l]) => <Label key={k} text={l}><input className="input" value={form[k] ?? ''} onChange={e => setForm({ ...form, [k]: e.target.value })} /></Label>)}
          <Label text="Status"><ValueInput field="status" value={form.status ?? 'Available'} onChange={s => setForm({ ...form, status: s })} label="Status" /></Label>
          <div className="flex gap-2 sm:col-span-3"><button type="button" className="btn" disabled={!form.unit_no.trim()} onClick={() => onAnswer({ kind: 'unit', unit: form })}>Add this unit</button><button type="button" className="btn outline" onClick={() => setForm(null)}>Back</button></div>
        </div>
      ) : <div className="flex flex-wrap gap-2"><button type="button" className="btn" onClick={() => setForm({ unit_no: p.unit_no ?? '', status: 'Available' })}>Add it as a unit</button><button type="button" className="btn outline" onClick={() => onAnswer({ kind: 'not_unit' })}>It is not a unit</button></div>}
    </div>
  )
}

const COLS: ListField[] = ['project', 'bedrooms', 'area_sqft', 'sale_price', 'rent_annual', 'status', 'floor_no', 'view']
function Checker({ d }: { d: ListCheck }) {
  const read = d.read!, id = d.list.id, nav = useNavigate(), toast = useToast(), dialogs = useDialogs(), qc = useQueryClient()
  const [answers, setAnswers] = useState<Record<number, Answer>>({})
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [drop, setDrop] = useState<number[]>([])
  const [places, setPlaces] = useState<Record<string, Place>>(() => Object.fromEntries(d.buildings!.map(b => [b.name, { property_id: b.property_id, new_title: b.new_title, line: d.list.offered === 'Rent' ? 'Leasing' : 'Off-Plan' }])))
  const [gone, setGone] = useState<'Sold' | 'Rented' | 'Blocked' | 'keep'>(d.list.offered === 'Rent' ? 'Rented' : 'Sold')
  const [keepUnits, setKeepUnits] = useState<number[]>([]), [absent, setAbsent] = useState<Record<string, 'closed' | 'keep'>>({})
  const [editing, setEditing] = useState<number | null>(null), [text, setText] = useState(''), [shown, setShown] = useState(50), [busy, setBusy] = useState(false)
  const open = read.not_read.map((_, i) => i).filter(i => !answers[i])
  const [many, setMany] = useState(20)

  const body = useMemo(() => {
    const list = Object.entries(answers).map(([i, a]) => ({ i: Number(i), a, p: read.not_read[Number(i)]! })), e: { unit: number; field: ListField; value: string | null }[] = []
    for (const { a, p } of list) if (p.unit !== null && p.field && (a.kind === 'value' || a.kind === 'empty')) e.push({ unit: p.unit, field: p.field, value: a.kind === 'value' ? a.value : null })
    for (const [k, v] of Object.entries(edits)) { const [u, field] = k.split('|'); e.push({ unit: Number(u), field: field as ListField, value: v }) }
    return { checked: list.map(x => x.i), edits: e, drop, add: list.flatMap(x => (x.a.kind === 'unit' ? [x.a.unit] : [])), buildings: Object.entries(places).map(([name, p]) => ({ name, property_id: p.property_id, new_title: p.new_title, line: p.line })), gone, keep_units: keepUnits, absent }
  }, [answers, edits, drop, places, gone, keepUnits, absent, read])
  // What changes is only worked out once everything has been read and checked.
  const plan = useQuery({ queryKey: ['inventory-plan', id, body.edits, body.drop, body.add, body.buildings], queryFn: () => post<ListPlan>(`/api/inventory-lists/${id}/preview`, body), enabled: !open.length, retry: false })
  // A building typed in by the person needs its project too.
  const unitNow = (i: number, f: ListField) => edits[`${i}|${f}`] ?? (Object.entries(answers).reduce<unknown>((v, [k, a]) => { const p = read.not_read[Number(k)]!; return p.unit === i && (p.field === f || (p.field === 'building' && f === 'project')) ? (a.kind === 'value' ? a.value : a.kind === 'empty' ? '' : v) : v }, (read.units[i] as any)[f]) as string | number | undefined)
  const names = useMemo(() => { const n = new Map<string, number>(); read.units.forEach((_, i) => { if (!drop.includes(i)) { const k = String(unitNow(i, 'project') ?? ''); n.set(k, (n.get(k) ?? 0) + 1) } }); for (const a of body.add) n.set(a.project ?? '', (n.get(a.project ?? '') ?? 0) + 1); return [...n] }, [answers, edits, drop, body.add]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPlaces(p => { const missing = names.filter(([n]) => !p[n]); return missing.length ? { ...p, ...Object.fromEntries(missing.map(([n]) => [n, { property_id: null, new_title: n || d.list.source_name, line: d.list.offered === 'Rent' ? 'Leasing' as const : 'Off-Plan' as const }])) } : p }) }, [names]) // eslint-disable-line react-hooks/exhaustive-deps

  const cols = COLS.filter(c => read.units.some(u => (u as any)[c] !== undefined && (u as any)[c] !== null) || Object.keys(edits).some(k => k.endsWith(`|${c}`)))
  const rows = read.units.map((u, i) => ({ u, i })).filter(({ u, i }) => !drop.includes(i) && (!text.trim() || [u.unit_no, u.project, u.at].join(' ').toLowerCase().includes(text.trim().toLowerCase())))
  const sureOnes = open.filter(i => { const p = read.not_read[i]!; return p.unit !== null && p.field && (read.units[p.unit] as any)[p.field === 'building' ? 'project' : p.field] !== undefined })
  const waitingBuildings = (plan.data?.absent ?? []).filter(a => !absent[String(a.property_id)])
  const blocked = open.length ? `${open.length} place${open.length === 1 ? '' : 's'} still to check` : waitingBuildings.length ? `Answer for ${waitingBuildings.map(w => w.project).join(', ')}` : plan.isLoading ? 'Comparing with the OS…' : plan.error ? (plan.error as Error).message : ''
  const use = async () => {
    const closing = plan.data?.gone.filter(g => gone !== 'keep' && !keepUnits.includes(g.id)).length ?? 0
    if (closing && !(await dialogs.confirm({ title: 'Use this list?', message: `${closing} unit${closing === 1 ? '' : 's'} will be marked ${gone}. All staff see the new inventory at once.`, ok: 'Use this list' }))) return
    setBusy(true)
    try {
      const r = await post<{ created: number; changed: number; closed: number; alerts: number }>(`/api/inventory-lists/${id}/apply`, body)
      toast.ok(`In use: ${r.created} new, ${r.changed} changed, ${r.closed} closed${r.alerts ? `. ${r.alerts} advert alert${r.alerts === 1 ? '' : 's'} sent to the Manager` : ''}`)
      void qc.invalidateQueries({ queryKey: ['list'] }); nav(r.alerts ? '/permits' : '/available-inventory')
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }

  return <>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[['Units read', read.units.length], ['Could not be read', read.not_read.length], ['Still to check', open.length], ['Rows in the file', read.lines_total]].map(([l, n]) => <div key={l} className="cbx-pane p-3.5"><b className={cls('block text-[24px] leading-tight', l === 'Still to check' && Number(n) > 0 && 'text-[var(--cb-warn)]')}>{Number(n).toLocaleString('en-US')}</b><span className="cbx-muted text-[13.5px]">{l}</span></div>)}
    </div>
    {read.notes.length > 0 && <ul className="cbx-pane m-0 grid list-disc gap-1 p-4 pl-8 text-[14px]">{read.notes.map(n => <li key={n}>{n}</li>)}</ul>}

    {read.not_read.length > 0 && <section className="grid gap-3" aria-label="Could not be read">
      <div className="flex flex-wrap items-center gap-2"><h2 className="m-0 min-w-0 flex-1 text-[17px] font-semibold">Could not be read with certainty</h2>{sureOnes.length > 1 && <button type="button" className="btn outline sm" onClick={async () => { if (await dialogs.confirm({ title: `Accept ${sureOnes.length} values as shown?`, message: 'Do this only after you compared them with the file.', ok: 'They are right' })) setAnswers(a => ({ ...a, ...Object.fromEntries(sureOnes.map(i => [i, { kind: 'ok' } as Answer])) })) }}>All {sureOnes.length} shown values are right</button>}</div>
      <div className="grid gap-3 md:grid-cols-2">{[...open, ...read.not_read.map((_, i) => i).filter(i => answers[i])].slice(0, many).map(i => <Problem key={i} p={read.not_read[i]!} unit={read.not_read[i]!.unit === null ? undefined : read.units[read.not_read[i]!.unit!]} answer={answers[i]} onAnswer={a => setAnswers(x => { const n = { ...x }; if (a) n[i] = a; else delete n[i]; return n })} />)}</div>
      {read.not_read.length > many && <button type="button" className="btn outline justify-self-start" onClick={() => setMany(many + 40)}>Show more ({read.not_read.length - many})</button>}
    </section>}

    <section className="grid gap-3" aria-label="Buildings">
      <h2 className="m-0 text-[17px] font-semibold">Buildings</h2>
      {names.map(([name, n]) => { const p = places[name]; if (!p) return null; const put = (x: Partial<Place>) => setPlaces(a => ({ ...a, [name]: { ...p, ...x } })); return (
        <div key={name} className="cbx-pane grid items-end gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div><b className="block text-[15px]">{name || 'No building on the list'}</b><span className="cbx-muted text-[13.5px]">{n} unit{n === 1 ? '' : 's'}</span></div>
          <Label text="Project in the OS"><select className="input" value={p.property_id ?? ''} onChange={e => put({ property_id: Number(e.target.value) || null })}><option value="">New project</option>{d.projects!.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Label>
          {!p.property_id && <><Label text="Name of the new project"><input className="input" value={p.new_title} onChange={e => put({ new_title: e.target.value })} /></Label><Label text="Department"><select className="input" value={p.line} onChange={e => put({ line: e.target.value as BusinessLine })}>{BUSINESS_LINES.map(l => <option key={l}>{l}</option>)}</select></Label></>}
        </div>) })}
    </section>

    <section className="grid gap-3" aria-label="Units">
      <div className="flex flex-wrap items-center gap-3"><h2 className="m-0 min-w-0 flex-1 text-[17px] font-semibold">All units on the list</h2><label className="relative"><span className="sr-only">Find a unit</span><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60" /><input className="input !pl-9" type="search" placeholder="Find a unit" value={text} onChange={e => setText(e.target.value)} /></label></div>
      <div className="cbx-pane overflow-x-auto"><table className="w-full text-[13.5px]"><thead><tr className="text-left">{['Unit', ...cols.map(c => FIELD_LABEL[c]!), 'Where', ''].map((h, i) => <th key={i} scope="col" className="whitespace-nowrap p-2.5">{h || <span className="sr-only">Change</span>}</th>)}</tr></thead>
        <tbody>{rows.slice(0, shown).map(({ u, i }) => <tr key={i} className="border-t border-[var(--bw-line)]"><td className="whitespace-nowrap p-2.5"><b>{unitNow(i, 'unit_no')}</b></td>{cols.map(c => { const v = unitNow(i, c); return <td key={c} className="whitespace-nowrap p-2.5">{v === undefined || v === '' || v === null ? <span className="cbx-faint">{c === 'status' ? 'Available' : 'none'}</span> : showValue(c, isNaN(Number(v)) ? v : c === 'project' || c === 'view' ? v : Number(v))}</td> })}<td className="cbx-faint whitespace-nowrap p-2.5">{u.at}</td><td className="p-2.5"><button type="button" className="btn outline sm" aria-label={`Change unit ${u.unit_no}`} onClick={() => setEditing(i)}><Pencil size={13} /></button></td></tr>)}</tbody></table></div>
      {rows.length > shown && <button type="button" className="btn outline justify-self-start" onClick={() => setShown(shown + 200)}>Show more ({(rows.length - shown).toLocaleString('en-US')})</button>}
      {drop.length > 0 && <p className="m-0 text-[14px]">{drop.length} row{drop.length === 1 ? '' : 's'} removed. <button type="button" className="btn outline sm" onClick={() => setDrop([])}>Bring back</button></p>}
      {read.left_out.length > 0 && <details className="cbx-pane p-4 text-[14px]"><summary className="cursor-pointer font-semibold">Rows that are not units ({read.left_out.length})</summary><ul className="m-0 mt-3 grid list-none gap-2 p-0">{read.left_out.slice(0, 300).map((l, i) => <li key={i}><b>{l.at}</b>: {l.text || 'empty'} <span className="cbx-muted">({l.why})</span></li>)}</ul></details>}
      <details className="cbx-pane p-4 text-[14px]"><summary className="cursor-pointer font-semibold">How the columns were understood ({read.columns.length})</summary><ul className="m-0 mt-3 grid list-none gap-1 p-0 sm:grid-cols-2">{read.columns.map((c, i) => <li key={i}><b>{c.name || 'No name'}</b>: {c.as}</li>)}</ul></details>
    </section>

    {!open.length && plan.data && <section className="grid gap-3" aria-label="What changes">
      <h2 className="m-0 text-[17px] font-semibold">What changes in the OS</h2>
      <p className="m-0 text-[14.5px]">{plan.data.new_units} new, {plan.data.changed.length} changed, {plan.data.same} the same{d.list.full_list ? `, ${plan.data.gone.length} not on the list any more` : ''}.</p>
      {plan.data.changed.length > 0 && <details className="cbx-pane p-4 text-[14px]"><summary className="cursor-pointer font-semibold">Changed units ({plan.data.changed.length})</summary><ul className="m-0 mt-3 grid list-none gap-1.5 p-0">{plan.data.changed.slice(0, 300).map(c => <li key={c.id}><b>{c.unit_no}</b> {c.project}: {Object.entries(c.changes).map(([f, [a, b]]) => `${FIELD_LABEL[f] ?? f} ${showValue(f, a)} to ${showValue(f, b)}`).join('; ')}</li>)}</ul></details>}
      {plan.data.gone.length > 0 && <div className="cbx-pane grid gap-3 p-4 text-[14px]">
        <Label text="Units that are not on the list any more become" className="max-w-[340px]"><select className="input" value={gone} onChange={e => setGone(e.target.value as typeof gone)}><option>Sold</option><option>Rented</option><option value="Blocked">Blocked (not available)</option><option value="keep">Keep them open</option></select></Label>
        <ul className="m-0 grid list-none gap-1.5 p-0 sm:grid-cols-2">{plan.data.gone.map(g => <li key={g.id}><label className="flex items-start gap-2"><input type="checkbox" className="mt-1" disabled={gone === 'keep'} checked={gone !== 'keep' && !keepUnits.includes(g.id)} onChange={e => setKeepUnits(k => (e.target.checked ? k.filter(x => x !== g.id) : [...k, g.id]))} /><span><b>{g.unit_no}</b> {g.project}{g.permits.length > 0 && <span className="cbx-chip down ml-2">Has permit {g.permits.join(', ')}</span>}</span></label></li>)}</ul>
        {plan.data.gone.some(g => g.permits.length) && gone !== 'keep' && <p className="m-0 flex items-start gap-1.5"><TriangleAlert size={16} className="mt-0.5 shrink-0 text-[var(--cb-down)]" /> For units with a permit the Manager gets an alert to remove the adverts.</p>}
      </div>}
      {plan.data.absent.map(a => <fieldset key={a.property_id} className="cbx-pane m-0 grid gap-2 border-0 p-4 text-[14px]"><legend className="contents"><b>{a.project} is not on this list. Its last list had {a.units} open unit{a.units === 1 ? '' : 's'}.</b></legend>
        <label className="flex items-center gap-2"><input type="radio" name={`a${a.property_id}`} checked={absent[String(a.property_id)] === 'closed'} onChange={() => setAbsent(x => ({ ...x, [a.property_id]: 'closed' }))} /> Nothing is left there. Close them.</label>
        <label className="flex items-center gap-2"><input type="radio" name={`a${a.property_id}`} checked={absent[String(a.property_id)] === 'keep'} onChange={() => setAbsent(x => ({ ...x, [a.property_id]: 'keep' }))} /> This list does not cover it. Keep them open.</label></fieldset>)}
    </section>}

    <div className="cbx-pane sticky bottom-0 z-10 flex flex-wrap items-center gap-3 p-3.5 shadow-lg md:-bottom-24" style={{ background: 'var(--bwos-surface, #fff)' }}>
      <span className="min-w-0 flex-1 text-[14.5px]" aria-live="polite">{blocked || `Ready: ${plan.data?.units ?? read.units.length} units`}</span>
      <button type="button" className="btn" disabled={!!blocked || busy || !plan.data} onClick={() => void use()}>{busy ? 'Saving…' : 'Use this list'}</button>
    </div>
    {editing !== null && <EditUnit unit={read.units[editing]!} now={f => unitNow(editing, f)} onClose={() => setEditing(null)} onDrop={() => { setDrop(x => [...x, editing]); setEditing(null) }} onSave={v => { setEdits(e => ({ ...e, ...Object.fromEntries(Object.entries(v).map(([f, x]) => [`${editing}|${f}`, x])) })); setEditing(null) }} />}
  </>
}

function EditUnit({ unit, now, onClose, onSave, onDrop }: { unit: ListUnit; now: (f: ListField) => unknown; onClose: () => void; onSave: (v: Record<string, string>) => void; onDrop: () => void }) {
  const all: ListField[] = ['unit_no', ...COLS, 'service_charge_annual']
  const start = Object.fromEntries(all.map(f => [f, String(now(f) ?? '')])), [v, setV] = useState(start)
  return (
    <Modal open onClose={onClose} width={640} title={`Unit ${unit.unit_no}`} footer={<><button type="button" className="btn outline" onClick={onDrop}><Trash2 size={14} /> Remove this row</button><button type="button" className="btn" onClick={() => onSave(Object.fromEntries(Object.entries(v).filter(([f, x]) => x !== start[f])))}>Save</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">{all.map(f => <Label key={f} text={FIELD_LABEL[f]!}><ValueInput field={f} value={v[f]!} onChange={x => setV(p => ({ ...p, [f]: x }))} label={FIELD_LABEL[f]!} /></Label>)}</div>
      {Object.keys(unit.more ?? {}).length > 0 && <dl className="m-0 mt-4 grid gap-2 text-[13.5px] sm:grid-cols-2">{Object.entries(unit.more!).map(([k, x]) => <div key={k}><dt className="cbx-faint font-semibold">{k}</dt><dd className="m-0">{x}</dd></div>)}</dl>}
      <p className="cbx-muted m-0 mt-3 text-[13px]">Place in the file: {unit.at}</p>
    </Modal>
  )
}
