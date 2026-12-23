import { useRef, useState } from 'react'
import { Building2, CalendarClock, CheckCircle2, Globe, Home, ImagePlus, KeyRound, Loader2, Plus, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { api, post } from '../lib/api'
import { cls } from '../lib/format'

export interface SimpleInventoryWizardProps {
  defaultDepartment?: 'Off-Plan' | 'Secondary' | 'Leasing'
  onClose: () => void
  onCreated: () => void
}

const DEPARTMENTS: Array<{ id: 'Off-Plan' | 'Secondary' | 'Leasing'; label: string; sub: string; icon: typeof Building2 }> = [
  { id: 'Off-Plan', label: 'Off-Plan', sub: 'New launch / developer allocation', icon: Sparkles },
  { id: 'Secondary', label: 'Secondary', sub: 'Ready resale villa or apartment', icon: Home },
  { id: 'Leasing', label: 'Leasing', sub: 'Annual or commercial rental', icon: KeyRound },
]

const PROPERTY_TYPES = ['Apartment', 'Villa', 'Townhouse', 'Penthouse', 'Studio', 'Duplex', 'Office', 'Retail', 'Warehouse', 'Plot']

const POPULAR_COMMUNITIES = [
  'Business Bay', 'Downtown Dubai', 'Dubai Marina', 'Palm Jumeirah', 'Dubai Hills Estate',
  'Dubai Creek Harbour', 'Jumeirah Village Circle (JVC)', 'Al Barsha', 'Sheikh Zayed Road',
  'JLT', 'Al Quoz', 'Deira', 'Bur Dubai', 'Mirdif', 'Dubai South',
]

export function SimpleInventoryWizard({ defaultDepartment = 'Off-Plan', onClose, onCreated }: SimpleInventoryWizardProps) {
  const [department, setDepartment] = useState<'Off-Plan' | 'Secondary' | 'Leasing'>(defaultDepartment)
  const [propertyType, setPropertyType] = useState('Apartment')
  const [title, setTitle] = useState('')
  const [community, setCommunity] = useState('')
  const [building, setBuilding] = useState('')
  const [emirate, setEmirate] = useState('Dubai')
  const [bedrooms, setBedrooms] = useState('2')
  const [bathrooms, setBathrooms] = useState('2')
  const [sizeSqft, setSizeSqft] = useState('')
  const [price, setPrice] = useState('')
  const [rentFrequency, setRentFrequency] = useState<'Year' | 'Month' | 'Week' | 'Day'>('Year')
  const [paymentPlan, setPaymentPlan] = useState('60/40')
  const [handover, setHandover] = useState('Q4 2027')
  const [permitNo, setPermitNo] = useState('')
  const [portalRef, setPortalRef] = useState('')
  const [bayutId, setBayutId] = useState('')
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [photoInput, setPhotoInput] = useState('')
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const [followupDate, setFollowupDate] = useState(() => new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10))
  const [followupNotes, setFollowupNotes] = useState('')
  const [submitForWebsite, setSubmitForWebsite] = useState(true)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  async function uploadFiles(files: FileList | null) {
    if (!files?.length) return
    setUploadingPhotos(true)
    setErr('')
    try {
      const fd = new FormData()
      for (const f of Array.from(files)) fd.append('file', f)
      const res = await api<{ ok: boolean; urls: string[] }>('POST', '/api/website/upload-listing-photo', fd)
      if (res.urls?.length) setPhotos(prev => [...new Set([...prev, ...res.urls])])
    } catch (e: any) {
      setErr(e?.message || 'Could not upload photos')
    } finally {
      setUploadingPhotos(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function addPhotoUrl() {
    const clean = photoInput.trim()
    if (!clean) return
    if (!/^https?:\/\/|^\//i.test(clean)) {
      setErr('Enter a full image link starting with https://')
      return
    }
    setPhotos(prev => [...new Set([...prev, clean])])
    setPhotoInput('')
    setErr('')
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !community.trim() || !price.trim()) {
      setErr('Please fill in Title, Community, and Price (AED).')
      return
    }
    setSaving(true)
    setErr('')
    try {
      await post('/api/website/quick-inventory', {
        department,
        property_type: propertyType,
        title: title.trim(),
        community: community.trim(),
        building: building.trim() || undefined,
        emirate,
        bedrooms: Number(bedrooms) || 0,
        bathrooms: Number(bathrooms) || 0,
        size_sqft: Number(sizeSqft) || 0,
        price: Number(price.replace(/[^0-9.]/g, '')) || 0,
        rent_frequency: department === 'Leasing' ? rentFrequency : 'Year',
        payment_plan: department === 'Off-Plan' ? paymentPlan.trim() || undefined : undefined,
        handover: department === 'Off-Plan' ? handover.trim() || undefined : undefined,
        permit_no: permitNo.trim() || undefined,
        portal_ref: portalRef.trim() || undefined,
        bayut_listing_id: bayutId.trim() || undefined,
        description: description.trim() || undefined,
        photos: photos.length ? photos : undefined,
        followup_date: followupDate || undefined,
        followup_notes: followupNotes.trim() || undefined,
        submit_for_website: submitForWebsite,
      })
      onCreated()
    } catch (e: any) {
      setErr(e?.message || 'Could not save inventory')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#113236]/60 p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-label="Simple Inventory Quick-Add">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#1d5057]/20 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#153a3f]">
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-slate-200/80 bg-[#113236] px-5 py-4 text-white dark:border-slate-800">
          <div>
            <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C3E4E9]">All-Department Quick Inventory</p>
            <h2 className="m-0 mt-0.5 text-[17px] font-bold tracking-tight text-white">Add Property in 60 Seconds</h2>
          </div>
          <button type="button" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20" aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="grid flex-1 gap-5 overflow-y-auto p-5">
          {err && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-[13px] font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
              {err}
            </div>
          )}

          {/* Step 1: Pick Department */}
          <section className="grid gap-2">
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#1d5057] dark:text-[#9FD2D8]">1. Choose Department</span>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {DEPARTMENTS.map(d => {
                const Icon = d.icon
                const active = department === d.id
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDepartment(d.id)}
                    className={cls(
                      'flex items-center gap-3 rounded-xl border p-3.5 text-left transition',
                      active
                        ? 'border-[#1d5057] bg-[#1d5057]/10 ring-2 ring-[#31757E]/30 dark:border-[#64ABB4] dark:bg-[#1d5057]/35'
                        : 'border-slate-200 bg-slate-50/70 hover:border-[#31757E]/50 dark:border-slate-700 dark:bg-slate-900/40',
                    )}
                  >
                    <span className={cls('grid h-10 w-10 shrink-0 place-items-center rounded-lg', active ? 'bg-[#1d5057] text-white' : 'bg-white text-[#1d5057] dark:bg-slate-800 dark:text-[#9FD2D8]')}>
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-bold text-slate-900 dark:text-white">{d.label}</div>
                      <div className="truncate text-[11.5px] text-slate-500 dark:text-slate-400">{d.sub}</div>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          {/* Step 2: Essential Property Details */}
          <section className="grid gap-3">
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#1d5057] dark:text-[#9FD2D8]">2. Property Details</span>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 sm:col-span-2">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Listing Title *</span>
                <input
                  className="input"
                  required
                  placeholder={department === 'Off-Plan' ? 'e.g. 2 BR Lagoon View Residence — Binghatti Hills' : department === 'Secondary' ? 'e.g. Upgraded 3 BR Villa in Dubai Hills Maple' : 'e.g. Spacious 2 BR Apartment in Zee Zee Tower, Al Barsha'}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                />
              </label>

              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Property Type</span>
                <select className="input" value={propertyType} onChange={e => setPropertyType(e.target.value)}>
                  {PROPERTY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>

              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Community / Area *</span>
                <input
                  className="input"
                  list="swk-communities-datalist"
                  required
                  placeholder="e.g. Business Bay, Al Barsha, Dubai Marina"
                  value={community}
                  onChange={e => setCommunity(e.target.value)}
                />
                <datalist id="swk-communities-datalist">
                  {POPULAR_COMMUNITIES.map(c => <option key={c} value={c} />)}
                </datalist>
              </label>

              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Building / Project Name</span>
                <input className="input" placeholder="Tower or project name" value={building} onChange={e => setBuilding(e.target.value)} />
              </label>

              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Emirate</span>
                <select className="input" value={emirate} onChange={e => setEmirate(e.target.value)}>
                  {['Dubai', 'Abu Dhabi', 'Sharjah', 'Ras Al Khaimah', 'Ajman'].map(em => <option key={em} value={em}>{em}</option>)}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">{department === 'Leasing' ? 'Rent (AED) *' : 'Price (AED) *'}</span>
                <input className="input" type="number" min="0" required placeholder="e.g. 1450000" value={price} onChange={e => setPrice(e.target.value)} />
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Bedrooms (0=Studio)</span>
                <input className="input" type="number" min="0" max="20" value={bedrooms} onChange={e => setBedrooms(e.target.value)} />
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Bathrooms</span>
                <input className="input" type="number" min="0" max="20" value={bathrooms} onChange={e => setBathrooms(e.target.value)} />
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Size (sq ft)</span>
                <input className="input" type="number" min="0" placeholder="e.g. 1245" value={sizeSqft} onChange={e => setSizeSqft(e.target.value)} />
              </label>
            </div>

            {department === 'Off-Plan' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#31757E]/20 bg-[#F0F5F5]/70 p-3 dark:border-slate-700 dark:bg-slate-900/50">
                <label className="grid gap-1">
                  <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Payment Plan</span>
                  <input className="input" placeholder="e.g. 60/40 or 1% Monthly" value={paymentPlan} onChange={e => setPaymentPlan(e.target.value)} />
                </label>
                <label className="grid gap-1">
                  <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Expected Handover</span>
                  <input className="input" placeholder="e.g. Q4 2027" value={handover} onChange={e => setHandover(e.target.value)} />
                </label>
              </div>
            )}

            {department === 'Leasing' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1">
                  <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Rent Frequency</span>
                  <select className="input" value={rentFrequency} onChange={e => setRentFrequency(e.target.value as any)}>
                    <option value="Year">Per Year</option>
                    <option value="Month">Per Month</option>
                    <option value="Week">Per Week</option>
                    <option value="Day">Per Day</option>
                  </select>
                </label>
                <label className="grid gap-1">
                  <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Trakheesi Permit No.</span>
                  <input className="input" placeholder="Optional permit ref" value={permitNo} onChange={e => setPermitNo(e.target.value)} />
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Reference Code</span>
                <input className="input" placeholder="Auto-generated if blank" value={portalRef} onChange={e => setPortalRef(e.target.value)} />
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Bayut Listing ID (optional)</span>
                <input className="input" placeholder="e.g. 17185173" value={bayutId} onChange={e => setBayutId(e.target.value)} />
              </label>
              {department !== 'Leasing' && (
                <label className="grid gap-1">
                  <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">DLD / Trakheesi Permit</span>
                  <input className="input" placeholder="Optional permit no." value={permitNo} onChange={e => setPermitNo(e.target.value)} />
                </label>
              )}
            </div>

            <label className="grid gap-1">
              <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Short Highlights / Description</span>
              <textarea className="input min-h-[72px]" placeholder="Key selling points, view, chiller-free, metro proximity, cheques..." value={description} onChange={e => setDescription(e.target.value)} />
            </label>
          </section>

          {/* Step 3: Photos + Follow-Up + 2-Gate Website Approval */}
          <section className="grid gap-3">
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#1d5057] dark:text-[#9FD2D8]">3. Photos &amp; Follow-Up</span>
            <div className="grid gap-2.5 rounded-xl border border-dashed border-[#31757E]/40 bg-[#F0F5F5]/50 p-3.5 dark:border-slate-700 dark:bg-slate-900/40">
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={e => uploadFiles(e.target.files)} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploadingPhotos} className="btn outline sm">
                  {uploadingPhotos ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  {uploadingPhotos ? 'Uploading...' : 'Upload Property Photos'}
                </button>
                <div className="flex flex-1 items-center gap-1.5 min-w-[200px]">
                  <input
                    className="input h-9 text-[12.5px]"
                    placeholder="Or paste Bayut / photo URL (https://...)"
                    value={photoInput}
                    onChange={e => setPhotoInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addPhotoUrl() } }}
                  />
                  <button type="button" onClick={addPhotoUrl} className="btn outline sm shrink-0"><ImagePlus size={14} /> Add</button>
                </div>
              </div>
              {photos.length > 0 && (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {photos.map((url, idx) => (
                    <div key={url} className="group relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                      <img src={url} alt="" className="h-full w-full object-cover" />
                      {idx === 0 && <span className="absolute bottom-1 left-1 rounded bg-[#113236]/85 px-1.5 py-0.5 text-[9px] font-bold text-white">COVER</span>}
                      <button type="button" onClick={() => setPhotos(p => p.filter(x => x !== url))} className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-white opacity-0 transition group-hover:opacity-100">
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {photos.length === 0 && (
                <p className="m-0 text-[12px] text-slate-500 dark:text-slate-400">Upload photos from your phone/PC or paste Bayut image URLs. If left blank, a matching Dubai community gallery is assigned automatically and you can add photos anytime.</p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-700 dark:text-slate-300"><CalendarClock size={13} /> Follow-Up Date</span>
                <input className="input" type="date" value={followupDate} onChange={e => setFollowupDate(e.target.value)} />
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Landlord / Developer Follow-Up Note</span>
                <input className="input" placeholder="e.g. Keys available with security, verify updated rent" value={followupNotes} onChange={e => setFollowupNotes(e.target.value)} />
              </label>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#1d5057]/25 bg-[#1d5057]/5 p-3.5 dark:border-[#64ABB4]/30 dark:bg-[#1d5057]/20">
              <input type="checkbox" checked={submitForWebsite} onChange={e => setSubmitForWebsite(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#1d5057]" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[13.5px] font-bold text-[#113236] dark:text-white">
                  <Globe size={15} className="text-[#31757E]" /> Submit to Website Approval Queue
                </div>
                <p className="m-0 mt-0.5 text-[12px] text-slate-600 dark:text-slate-300">
                  Sends immediately to <b>Manager (Mohammad Haseeb)</b> for Stage 1 review → then <b>Owner (Shabib Siraj)</b> for final sign-off → goes <b>LIVE on swkpropertiesuae.com</b> automatically!
                </p>
              </div>
            </label>
          </section>
        </form>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/80 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-[#113236]/70">
          <button type="button" onClick={onClose} className="btn outline">Cancel</button>
          <button type="button" onClick={handleSubmit as any} disabled={saving} className="btn bg-[#1d5057] text-white hover:bg-[#153e44]">
            {saving ? <Loader2 size={15} className="animate-spin" /> : submitForWebsite ? <CheckCircle2 size={15} /> : <Plus size={15} />}
            {saving ? 'Saving...' : submitForWebsite ? 'Save & Submit for Website Approval' : 'Save to SWK Inventory'}
          </button>
        </footer>
      </div>
    </div>
  )
}
