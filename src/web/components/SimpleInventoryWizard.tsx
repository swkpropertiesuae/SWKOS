import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CheckCircle2, Globe, Home, KeyRound, Loader2, Plus, Sparkles, Trash2, Upload } from 'lucide-react'
import { get, post, upload } from '../lib/api'
import { cls } from '../lib/format'
import { Modal } from '../ui/kit'
import { RefSelect } from './RefSelect'
import { PermitFields, WebsiteDirectPublishButton, permitComplete, type Permit, type WebsiteEntity } from './WebsiteDirectPublishButton'

type Department = 'Off-Plan' | 'Secondary' | 'Leasing'
type Saved = { record: { entity: WebsiteEntity; id: number; title: string }; approval: unknown; website: { error?: string } | null }

const DEPARTMENTS = [
  { id: 'Off-Plan', label: 'Off-plan', sub: 'New project from a developer', icon: Sparkles },
  { id: 'Secondary', label: 'For sale', sub: 'Ready home', icon: Home },
  { id: 'Leasing', label: 'For rent', sub: 'Home or office', icon: KeyRound },
] as const
const PROPERTY_TYPES = ['Apartment', 'Villa', 'Townhouse', 'Penthouse', 'Studio', 'Duplex', 'Office', 'Retail', 'Warehouse', 'Plot']
const COMMUNITIES = [
  'Business Bay', 'Downtown Dubai', 'Dubai Marina', 'Palm Jumeirah', 'Dubai Hills Estate',
  'Dubai Creek Harbour', 'Jumeirah Village Circle (JVC)', 'Al Barsha', 'Sheikh Zayed Road',
  'JLT', 'Al Quoz', 'Deira', 'Bur Dubai', 'Mirdif', 'Dubai South',
]
const EMPTY = {
  unit_no: '', title: '', community: '', developer: '', property_type: 'Apartment', price: '', rent_frequency: 'Year', bedrooms: '', bathrooms: '', size_sqft: '',
  payment_plan: '', handover: '', building: '', emirate: 'Dubai', portal_ref: '', bayut_listing_id: '', description: '', followup_date: '', followup_notes: '',
}
const NO_PERMIT: Permit = { permit_no: '', permit_expiry: '', permit_verified: false }

export function useCanPublish() {
  return useQuery({ queryKey: ['website', 'access'], queryFn: () => get<{ canPublish: boolean }>('/api/website/access') }).data?.canPublish
}

/** A property, or a unit in a project SWK OS already has: one short form, then live on the website or on its way to approval. */
export function SimpleInventoryWizard({ defaultDepartment = 'Off-Plan', onClose, onCreated }: { defaultDepartment?: Department; onClose: () => void; onCreated: () => void }) {
  const qc = useQueryClient()
  const canPublish = useCanPublish()
  const [department, setDepartment] = useState<Department>(defaultDepartment)
  const [f, setF] = useState(EMPTY)
  const [project, setProject] = useState<{ id: number; label: string } | null>(null)
  const [permit, setPermit] = useState(NO_PERMIT)
  const [photos, setPhotos] = useState<string[]>([])
  const [toWebsite, setToWebsite] = useState(true)
  const [busy, setBusy] = useState<'' | 'photos' | 'save'>('')
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState<Saved | null>(null)
  const files = useRef<HTMLInputElement>(null)

  const set = (k: keyof typeof EMPTY, extra: Record<string, unknown> = {}) => ({ className: 'input', value: f[k], onChange: (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value })), ...extra })
  const offPlan = department === 'Off-Plan'
  const noBedrooms = !f.bedrooms && !project && !['Studio', 'Office', 'Retail', 'Warehouse', 'Plot'].includes(f.property_type)
  const missing = !toWebsite || !canPublish ? '' : noBedrooms ? 'Enter the bedrooms' : !photos.length ? 'Add a photo' : !offPlan && !permitComplete(permit) ? 'Enter and check the permit' : ''

  const addPhotos = async (picked: File[]) => {
    if (!picked.length) return
    setBusy('photos')
    setErr('')
    try {
      const { urls } = await upload(picked, {}, '/api/website/upload-listing-photo') as { urls: string[] }
      setPhotos(prev => [...new Set([...prev, ...urls])].slice(0, 20))
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy('')
    }
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy('save')
    setErr('')
    try {
      const text = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v))
      const res = await post<Saved>('/api/website/quick-inventory', {
        ...text,
        department,
        ...(project ? { project_id: project.id } : { unit_no: undefined }),
        ...(offPlan ? {} : { payment_plan: undefined, handover: undefined, developer: undefined, permit_no: permit.permit_no.trim() || undefined, permit_expiry: permit.permit_expiry || undefined, permit_verified: permit.permit_verified }),
        photos,
        submit_for_website: toWebsite,
      })
      for (const queryKey of [['website'], ['swk-op'], ['swk-ls'], ['list', res.record.entity]]) void qc.invalidateQueries({ queryKey })
      setSaved(res)
      onCreated()
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy('')
    }
  }
  const another = () => { setSaved(null); setF(v => ({ ...EMPTY, community: v.community, developer: v.developer })); setPermit(NO_PERMIT); setPhotos([]); setErr('') }

  if (saved) {
    const note = saved.website ? saved.website.error : saved.approval ? 'It is with the Manager now, then the Owner. After both approve, it goes on the website.' : 'It is not on the website.'
    return (
      <Modal open onClose={onClose} title="Saved" footer={<>
        <button type="button" className="btn outline" onClick={another}><Plus size={14} /> Add another</button>
        <Link className="btn outline" to={`/e/${saved.record.entity}/${saved.record.id}`} onClick={onClose}>Open the record</Link>
        <button type="button" className="btn green" onClick={onClose}>Done</button>
      </>}>
        <div className="flex items-start gap-3">
          <CheckCircle2 size={26} className="shrink-0 text-emerald-700" />
          <div className="min-w-0">
            <p className="m-0 font-semibold text-ink">{saved.record.title} is saved in SWK OS.</p>
            {note && <p className="m-0 mt-1 text-sm text-muted">{note}</p>}
            <div className="mt-3"><WebsiteDirectPublishButton entity={saved.record.entity} recordId={saved.record.id} detail /></div>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal open persistent onClose={onClose} width={760} title="Add property or unit" footer={<>
      <button type="button" className="btn outline" onClick={onClose}>Cancel</button>
      <button type="submit" form="quick-add" className="btn green" disabled={!!busy || !!missing}>
        {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : toWebsite ? <Globe size={15} /> : <Plus size={15} />}
        {busy === 'save' ? 'Saving…' : missing || (!toWebsite ? 'Save in SWK OS' : canPublish ? 'Publish to website' : 'Save and send for approval')}
      </button>
    </>}>
      <form id="quick-add" onSubmit={save} className="grid gap-5">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="What are you adding?">
          {DEPARTMENTS.map(({ id, label, sub, icon: Icon }) => (
            <button key={id} type="button" role="radio" aria-checked={department === id} onClick={() => setDepartment(id)} className={cls('flex flex-col items-start gap-1 rounded-xl border p-3 text-left', department === id ? 'border-[#35658f] bg-[#35658f] text-white' : 'border-line bg-soft/60 text-ink')}>
              <Icon size={18} />
              <span className="text-sm font-bold">{label}</span>
              <span className={cls('hidden text-xs sm:block', department === id ? 'text-white/90' : 'text-muted')}>{sub}</span>
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className={project ? '' : 'sm:col-span-2'}>
            <span className="label">Unit in a project SWK OS already has? (optional)</span>
            <RefSelect entity="properties" value={project?.id} label={project?.label} allowCustom={false} placeholder="Search the project, or leave empty for a new property" onChange={(id, label) => setProject(id ? { id, label: label ?? '' } : null)} />
          </div>
          {project && <Field label="Unit number *"><input {...set('unit_no', { required: true, placeholder: 'e.g. 1204' })} /></Field>}
          {!project && <>
            <Field label={offPlan ? 'Project name *' : 'Title *'} wide><input {...set('title', { required: true, minLength: 3, placeholder: offPlan ? 'e.g. Binghatti Hills' : department === 'Leasing' ? 'e.g. 2 bedroom apartment near the metro' : 'e.g. 3 bedroom villa with a pool' })} /></Field>
            {offPlan && <Field label="Developer"><input {...set('developer', { placeholder: 'e.g. Danube Properties' })} /></Field>}
            <Field label="Community *">
              <input {...set('community', { required: true, minLength: 2, list: 'quick-add-communities', placeholder: 'e.g. Business Bay' })} />
              <datalist id="quick-add-communities">{COMMUNITIES.map(c => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="Type"><select {...set('property_type', { className: 'select' })}>{PROPERTY_TYPES.map(t => <option key={t}>{t}</option>)}</select></Field>
          </>}
          <Field label={department === 'Leasing' ? 'Rent in AED *' : offPlan && !project ? 'Price from, in AED *' : 'Price in AED *'}>
            <div className="flex gap-2">
              <input {...set('price', { className: 'input min-w-0', required: true, type: 'number', min: 1, inputMode: 'numeric' })} />
              {department === 'Leasing' && <select {...set('rent_frequency', { className: 'select !w-40 shrink-0', 'aria-label': 'Rent paid per' })}>{['Year', 'Month', 'Week', 'Day'].map(p => <option key={p} value={p}>per {p.toLowerCase()}</option>)}</select>}
            </div>
          </Field>
          {offPlan && !project && <>
            <Field label="Payment plan"><input {...set('payment_plan', { placeholder: 'e.g. 60/40' })} /></Field>
            <Field label="Handover"><input {...set('handover', { placeholder: 'e.g. Q4 2029' })} /></Field>
          </>}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Bedrooms"><input {...set('bedrooms', { type: 'number', min: 0, max: 30, placeholder: '0 = studio' })} /></Field>
          <Field label="Bathrooms"><input {...set('bathrooms', { type: 'number', min: 0, max: 30 })} /></Field>
          <Field label="Size in sq ft"><input {...set('size_sqft', { type: 'number', min: 0 })} /></Field>
        </div>

        <div>
          <span className="label">Photos (the first one is the cover)</span>
          <input ref={files} type="file" accept="image/*" multiple hidden onChange={e => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; void addPhotos(picked) }} />
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {photos.map((url, i) => (
              <div key={url} className="relative aspect-square overflow-hidden rounded-lg border border-line">
                <img src={url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos(p => p.filter(x => x !== url))} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/70 text-white"><Trash2 size={13} /></button>
              </div>
            ))}
            <button type="button" disabled={!!busy} onClick={() => files.current?.click()} className="grid aspect-square place-items-center content-center gap-1 rounded-lg border-2 border-dashed border-line-strong text-xs font-semibold text-ink hover:bg-hover">
              {busy === 'photos' ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />} {busy === 'photos' ? 'Uploading…' : 'Add photos'}
            </button>
          </div>
        </div>

        {!offPlan && <PermitFields value={permit} onChange={setPermit} />}

        <details>
          <summary className="cursor-pointer text-sm font-semibold text-ink">More details (optional)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Description" wide><textarea {...set('description', { className: 'textarea', rows: 3, placeholder: 'View, parking, distance to the metro…' })} /></Field>
            {!project && <Field label="Building"><input {...set('building')} /></Field>}
            {!project && <Field label="Emirate"><select {...set('emirate', { className: 'select' })}>{['Dubai', 'Abu Dhabi', 'Sharjah', 'Ras Al Khaimah', 'Ajman'].map(x => <option key={x}>{x}</option>)}</select></Field>}
            <Field label="Reference"><input {...set('portal_ref', { placeholder: 'Made for you if empty' })} /></Field>
            <Field label="Bayut listing number"><input {...set('bayut_listing_id')} /></Field>
            <Field label="Follow up on"><input {...set('followup_date', { type: 'date' })} /></Field>
            <Field label="Follow-up note"><input {...set('followup_notes')} /></Field>
          </div>
        </details>

        <label className="flex items-start gap-2.5 text-sm text-ink">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#35658f]" checked={toWebsite} onChange={e => setToWebsite(e.target.checked)} />
          <span><b>Show it on swkpropertiesuae.com</b>{canPublish === false && '. The Manager and the Owner approve it first.'}</span>
        </label>
        {err && <p role="alert" className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800">{err}</p>}
      </form>
    </Modal>
  )
}

const Field = ({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) => (
  <label className={cls('block', wide && 'sm:col-span-2')}><span className="label">{label}</span>{children}</label>
)
