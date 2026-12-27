import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Globe, Loader2, Plus, Rocket, Share2, Trash2, Upload } from 'lucide-react'
import { Modal } from '../ui/kit'
import { RefSelect } from './RefSelect'
import { ShareWithClient } from './ShareWithClient'
import { useCanPublish } from './SimpleInventoryWizard'
import { WebsiteDirectPublishButton } from './WebsiteDirectPublishButton'
import { post, upload } from '../lib/api'
import { cls } from '../lib/format'

const PLANS = ['60/40', '70/30', '80/20', '50/50', '1% monthly', 'Post-handover 2y', 'Post-handover 3y', '100% on completion']
const PROPERTY_TYPES = ['Apartment', 'Office', 'Villa', 'Townhouse', 'Studio', 'Penthouse', 'Duplex', 'Compound', 'Bulk']
const FILES = [
  { kind: 'photo', label: 'Photos', accept: 'image/*', category: 'Exterior' },
  { kind: 'floorplan', label: 'Floor plans', accept: 'image/*,.pdf', category: 'Typical Floor Plate' },
  { kind: 'brochure', label: 'Brochure', accept: '.pdf,.pptx,.xlsx', category: 'Official Brochure' },
  { kind: 'video', label: 'Videos', accept: 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov', category: 'Project Launch Film' },
  { kind: 'tour3d', label: '3D model', accept: '.glb,.gltf,.usdz', category: 'Interactive 3D Model' },
] as const
type FileKind = (typeof FILES)[number]['kind']
const NO_FILES: Record<FileKind, File[]> = { photo: [], floorplan: [], brochure: [], video: [], tour3d: [] }

const EMPTY = {
  name: '', starting_price: '', bedrooms: '', payment_plan: '', handover_label: '', property_type: 'Apartment', emirate: 'Dubai', building_name: '', subtitle: '', description: '', features: '', amenities: '',
  furnishing: '', down_payment_pct: '', roi_percent: '', rera_permit_no: '', video_url: '', virtual_tour_url: '', model_3d_url: '', floor_plan_url: '', brochure_url: '', photo_links: '',
}
const UNIT = { unit_no: '', bedrooms: '', area_sqft: '', sale_price: '' }
const num = (v: string) => (v.trim() ? Number(v) : undefined)

/** An off-plan project on one screen. Saved first, then its files, then the website: a step that fails never loses the one before. */
export function DeveloperProjectLaunchModal({ onClose, onCreated }: { onClose: () => void; onCreated?: (res: { property: any; websiteListing?: any }) => void }) {
  const qc = useQueryClient()
  const canPublish = useCanPublish()
  const [f, setF] = useState(EMPTY)
  const [developer, setDeveloper] = useState<{ id: number | null; name: string }>({ id: null, name: '' })
  const [community, setCommunity] = useState<{ id: number | null; name: string }>({ id: null, name: '' })
  const [units, setUnits] = useState<(typeof UNIT)[]>([])
  const [files, setFiles] = useState(NO_FILES)
  const [spotlight, setSpotlight] = useState(true)
  const [toWebsite, setToWebsite] = useState(true)
  const [hotOffer, setHotOffer] = useState(true)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [launched, setLaunched] = useState<{ property: any; note: string } | null>(null)
  const [shareOpen, setShareOpen] = useState(false)

  const set = (k: keyof typeof EMPTY, extra: Record<string, unknown> = {}) => ({ className: 'input', value: f[k], onChange: (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value })), ...extra })
  const photoLinks = f.photo_links.split(/\s+/).filter(s => /^https:\/\//i.test(s))
  const publish = !!canPublish && toWebsite
  const missing = publish && !files.photo.length && !photoLinks.length ? 'Add a photo' : ''

  const launch = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    setBusy('Saving the project…')
    const { name, photo_links, starting_price, bedrooms, down_payment_pct, roi_percent, ...text } = f
    const developerShort = developer.name.replace(/\s+(Properties|Developments?|Realty|Holding|Group|Real Estate).*$/i, '').trim()
    const title = developerShort && !name.toLowerCase().includes(developerShort.toLowerCase()) ? `${name.trim()} by ${developerShort}` : name.trim()
    let res: { property: any; websiteListing?: any }
    try {
      res = await post('/api/projects/launch', {
        ...Object.fromEntries(Object.entries(text).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)),
        title,
        project_name: name.replace(/\s+by\s+.+$/i, '').trim(),
        developer_id: developer.id,
        developer_name: developer.name || undefined,
        community_id: community.id,
        community_name: community.name || undefined,
        starting_price: num(starting_price),
        bedrooms: num(bedrooms),
        down_payment_pct: num(down_payment_pct),
        roi_percent: num(roi_percent),
        completion_year: num(f.handover_label.match(/20(2[4-9]|3[0-5])/)?.[0] ?? ''),
        is_exclusive: spotlight,
        media_links: photoLinks.map((url, i) => ({ kind: 'photo', url, title: `${title}, photo ${i + 1}` })),
        units: units.filter(u => u.unit_no.trim()).map(u => ({ unit_no: u.unit_no.trim(), unit_type: f.property_type === 'Office' ? 'Office' : 'Residential', bedrooms: num(u.bedrooms), area_sqft: num(u.area_sqft), sale_price: num(u.sale_price) })),
        publish_to_website: publish,
        hot_offer: publish && hotOffer,
      })
    } catch (e: any) {
      setErr(e.message)
      setBusy('')
      return
    }

    // The project exists from here on: a problem below is told on the next screen, never answered by launching it a second time.
    let note = ''
    for (const { kind, label, category } of FILES) {
      if (!files[kind].length) continue
      setBusy(`Uploading: ${label.toLowerCase()} (${files[kind].length})…`)
      await upload(files[kind], { kind, category }, `/api/media/properties/${res.property.id}/upload`).catch((e: any) => { note += `${label} not uploaded: ${e.message} Add them on the project's Media tab. ` })
    }
    if (publish) {
      setBusy('Sending it to the website…')
      // The button on the next screen says how it went; what fails here is sent again by itself.
      await post('/api/website/publish-record', { entity: 'properties', record_id: res.property.id }).catch(() => null)
    }
    for (const queryKey of [['swk-op'], ['swk-ls'], ['website'], ['list', 'properties']]) void qc.invalidateQueries({ queryKey })
    setLaunched({ property: res.property, note })
    setBusy('')
    onCreated?.(res)
  }

  if (launched) {
    return (
      <>
        <Modal open onClose={onClose} title="Project saved" footer={<>
          <button type="button" className="btn outline" onClick={() => setShareOpen(true)}><Share2 size={14} /> Share with a client</button>
          <Link className="btn outline" to={`/e/properties/${launched.property.id}?tab=media`} onClick={onClose}>Open the project</Link>
          <button type="button" className="btn green" onClick={onClose}>Done</button>
        </>}>
          <div className="flex items-start gap-3">
            <CheckCircle2 size={26} className="shrink-0 text-emerald-700" />
            <div className="min-w-0">
              <p className="m-0 font-semibold text-ink">{launched.property.title} is in Off-Plan and Listing Studio.</p>
              {launched.note && <p role="alert" className="m-0 mt-1 text-sm font-medium text-amber-800">{launched.note}</p>}
              {canPublish === false && <p className="m-0 mt-1 text-sm text-muted">It is not on the website yet. The Owner, Admin or website staff can publish it from the project page.</p>}
              <div className="mt-3"><WebsiteDirectPublishButton entity="properties" recordId={launched.property.id} detail /></div>
            </div>
          </div>
        </Modal>
        {shareOpen && <ShareWithClient entity="properties" ids={[launched.property.id]} label={launched.property.title} onClose={() => setShareOpen(false)} />}
      </>
    )
  }

  return (
    <Modal open persistent onClose={onClose} width={800} title="Launch off-plan project" footer={<>
      <button type="button" className="btn outline" disabled={!!busy} onClick={onClose}>Cancel</button>
      <button type="submit" form="launch-project" className="btn green" disabled={!!busy || !!missing}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : publish ? <Globe size={15} /> : <Rocket size={15} />} {busy || missing || (publish ? 'Launch and publish' : 'Launch in SWK OS')}
      </button>
    </>}>
      <form id="launch-project" onSubmit={launch} className="grid gap-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Project name *"><input {...set('name', { required: true, minLength: 2, placeholder: 'e.g. Shahrukhz' })} /></Field>
          <div>
            <span className="label">Developer</span>
            <RefSelect entity="developers" value={developer.id} label={developer.name} placeholder="Pick or type a new one" onChange={(id, name) => setDeveloper({ id, name: name ?? '' })} />
          </div>
          <div>
            <span className="label">Community</span>
            <RefSelect entity="communities" value={community.id} label={community.name} placeholder="Pick or type a new one" onChange={(id, name) => setCommunity({ id, name: name ?? '' })} />
          </div>
          <Field label="Type"><select {...set('property_type', { className: 'select' })}>{PROPERTY_TYPES.map(t => <option key={t}>{t}</option>)}</select></Field>
          <Field label={publish ? 'Price from, in AED *' : 'Price from, in AED'}><input {...set('starting_price', { required: publish, type: 'number', min: 1, inputMode: 'numeric' })} /></Field>
          <Field label="Payment plan">
            <input {...set('payment_plan', { list: 'launch-plans', placeholder: 'e.g. 60/40' })} />
            <datalist id="launch-plans">{PLANS.map(p => <option key={p} value={p} />)}</datalist>
          </Field>
          <Field label={publish && !['Office', 'Studio'].includes(f.property_type) ? 'Bedrooms from *' : 'Bedrooms from'}><input {...set('bedrooms', { required: publish && !['Office', 'Studio'].includes(f.property_type), type: 'number', min: 0, max: 20, placeholder: '0 = studio' })} /></Field>
          <Field label="Handover"><input {...set('handover_label', { placeholder: 'e.g. Q4 2029' })} /></Field>
        </div>

        <FilePick {...FILES[0]} hint="The first one is the cover" files={files.photo} onChange={photo => setFiles(v => ({ ...v, photo }))} />

        {canPublish ? (
          <div className="grid gap-2 text-sm text-ink">
            <label className="flex items-start gap-2.5"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#35658f]" checked={toWebsite} onChange={e => setToWebsite(e.target.checked)} /><b>Show it on swkpropertiesuae.com</b></label>
            {toWebsite && <label className="flex items-start gap-2.5 pl-6"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#35658f]" checked={hotOffer} onChange={e => setHotOffer(e.target.checked)} /><span>Show it first, as a hot offer</span></label>}
          </div>
        ) : canPublish === false && <p className="m-0 text-sm text-muted">It is saved in SWK OS. The Owner, Admin or website staff can then publish it from the project page.</p>}

        <details>
          <summary className="cursor-pointer text-sm font-semibold text-ink">Unit types ({units.length}, optional)</summary>
          <div className="mt-3 grid gap-2">
            {units.map((u, i) => {
              const cell = (k: keyof typeof UNIT, label: string, extra: Record<string, unknown> = {}) => (
                <Field label={label}><input className="input" value={u[k]} onChange={e => setUnits(list => list.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} {...extra} /></Field>
              )
              return (
                <div key={i} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[2fr_1fr_1fr_1.4fr_auto]">
                  {cell('unit_no', 'Name', { placeholder: 'e.g. 1 bedroom, type A' })}
                  {cell('bedrooms', 'Bedrooms', { type: 'number', min: 0 })}
                  {cell('area_sqft', 'Sq ft', { type: 'number', min: 0 })}
                  {cell('sale_price', 'Price from', { type: 'number', min: 0 })}
                  <button type="button" className="btn ghost icon sm mb-1" aria-label={`Remove unit type ${i + 1}`} onClick={() => setUnits(list => list.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
                </div>
              )
            })}
            <button type="button" className="btn outline sm justify-self-start" onClick={() => setUnits(list => [...list, UNIT])}><Plus size={14} /> Add unit type</button>
          </div>
        </details>

        <details>
          <summary className="cursor-pointer text-sm font-semibold text-ink">Brochure, floor plans, video and more details (optional)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {FILES.slice(1).map(p => <FilePick key={p.kind} {...p} files={files[p.kind]} onChange={list => setFiles(v => ({ ...v, [p.kind]: list }))} />)}
            <Field label="Video link"><input {...set('video_url', { type: 'url', placeholder: 'https://youtu.be/…' })} /></Field>
            <Field label="360° tour link"><input {...set('virtual_tour_url', { type: 'url' })} /></Field>
            <Field label="Brochure link"><input {...set('brochure_url', { type: 'url' })} /></Field>
            <Field label="Floor plan link"><input {...set('floor_plan_url', { type: 'url' })} /></Field>
            <Field label="3D model link"><input {...set('model_3d_url', { type: 'url' })} /></Field>
            <Field label="Photo links, one per line"><textarea {...set('photo_links', { className: 'textarea', rows: 2 })} /></Field>
            <Field label="Description" wide><textarea {...set('description', { className: 'textarea', rows: 3 })} /></Field>
            <Field label="Short line under the name" wide><input {...set('subtitle')} /></Field>
            <Field label="Features, one per line"><textarea {...set('features', { className: 'textarea', rows: 2 })} /></Field>
            <Field label="Amenities, one per line"><textarea {...set('amenities', { className: 'textarea', rows: 2 })} /></Field>
            <Field label="Building name"><input {...set('building_name')} /></Field>
            <Field label="Emirate"><select {...set('emirate', { className: 'select' })}><option>Dubai</option><option>Abu Dhabi</option></select></Field>
            <Field label="Furnishing"><select {...set('furnishing', { className: 'select' })}><option value="">Not known</option>{['Fully Furnished', 'Semi-Furnished', 'Unfurnished'].map(x => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Down payment %"><input {...set('down_payment_pct', { type: 'number', min: 0, max: 100 })} /></Field>
            <Field label="Our commission % (5 if empty, never public)"><input {...set('roi_percent', { type: 'number', min: 0, max: 20, step: 0.5 })} /></Field>
            <Field label="Trakheesi permit number"><input {...set('rera_permit_no')} /></Field>
            <label className="flex items-start gap-2.5 text-sm text-ink sm:col-span-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#35658f]" checked={spotlight} onChange={e => setSpotlight(e.target.checked)} /><span>Show it at the top of the Off-Plan page in SWK OS</span></label>
          </div>
        </details>
        {err && <p role="alert" className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800">{err}</p>}
      </form>
    </Modal>
  )
}

const Field = ({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) => (
  <label className={cls('block', wide && 'sm:col-span-2')}><span className="label">{label}</span>{children}</label>
)

function FilePick({ label, accept, hint, files, onChange }: { label: string; accept: string; hint?: string; files: File[]; onChange: (files: File[]) => void }) {
  return (
    <div>
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong p-3 text-sm font-semibold text-ink hover:bg-hover">
        <input type="file" multiple accept={accept} className="sr-only" onChange={e => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; onChange([...files, ...picked]) }} />
        <Upload size={16} /> {label}{hint && <span className="font-normal text-muted">({hint.toLowerCase()})</span>}
      </label>
      {files.length > 0 && (
        <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0">
          {files.map((file, i) => (
            <li key={`${file.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-soft px-2.5 py-1 text-xs text-ink">
              {file.name.slice(0, 26)}
              <button type="button" className="cursor-pointer border-0 bg-transparent p-0 font-bold text-signal" aria-label={`Remove ${file.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
