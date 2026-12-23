import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  Award,
  Bath,
  BedDouble,
  Building2,
  Calculator,
  Calendar,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Expand,
  ExternalLink,
  Layers,
  MapPin,
  Maximize2,
  Phone,
  Printer,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { apiFetch, errorMessageFor, resolveApiUrl } from '../lib/api'
import { safeExternalUrl } from '../lib/format'
import { MediaTour3DEmbed } from '../components/AuthMedia'
import { Property3DViewer } from '../components/brochure/Property3DViewer'
import { PropertyVideoTour } from '../components/brochure/PropertyVideoTour'
import { LiveMap } from '../components/LiveMap'
import { googleMapsNavUrl, parseCoordPair, resolveCommunityCoords } from '@shared/geo'
import { BRAND } from '@/lib/brand'

type SharedAsset = { kind: string; title: string; category?: string; mime?: string; url: string }

type Item = {
  id?: number
  title: string
  subtitle?: string
  purpose: string
  status?: string
  type?: string
  location?: string
  community?: string
  building_name?: string
  developer?: string
  price?: number
  price_label: string
  price_per_sqft?: number | null
  beds?: number | null
  baths?: number | null
  area?: number | null
  furnishing?: string
  tenure?: string
  completion?: string
  year_built?: number | null
  floor_no?: string | null
  parking_slots?: number | null
  view?: string | null
  payment_plan?: string
  rera_permit_no?: string | null
  roi_percent?: number | null
  is_off_plan?: boolean
  watermarked?: boolean
  description: string[]
  features: string[]
  images: string[]
  reference?: string
  floor_plan?: string
  tour?: string
  model_3d_url?: string
  brochure_url?: string
  ppt_url?: string
  payment_plan_pdf_url?: string
  video_url?: string
  emirate?: string
  latitude?: number | null
  longitude?: number | null
  videos?: SharedAsset[]
  tours3d?: SharedAsset[]
  floor_plans?: SharedAsset[]
  brochures?: SharedAsset[]
}

type Data = {
  title: string | null
  client_name: string | null
  expires_at: string
  items: Item[]
  agent: { name: string; title: string; phone: string; email: string; photo: string | null } | null
  company: { name: string; orn: string; trade_license?: string; address: string; phone: string; website: string }
}

const wa = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
const fmtAed = (n: number) => `AED ${Math.round(n).toLocaleString('en-US')}`

function WatermarkedGallery({ images, title }: { images: string[]; title: string }) {
  const [i, setI] = useState(0)
  const [lightbox, setLightbox] = useState(false)
  const resolved = images.map(src => resolveApiUrl(src))

  if (!resolved.length) {
    return (
      <div className="grid aspect-[16/10] place-items-center rounded-2xl bg-[#2f5f8f] text-sm text-white">
        SWK Private Portfolio Photography Available Upon Request
      </div>
    )
  }

  return (
    <div className="grid gap-3">
      <div className="relative overflow-hidden rounded-2xl bg-[#2f5f8f] border border-[#58bbf0]/25 shadow-lg group">
        <img
          src={resolved[i]}
          alt={`${title} — watermarked photo ${i + 1} of ${resolved.length}`}
          className="aspect-[16/10] w-full object-cover cursor-zoom-in"
          onClick={() => setLightbox(true)}
          onContextMenu={e => e.preventDefault()}
        />
        <div className="pointer-events-none absolute top-3.5 right-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#2f5f8f]/92 border border-[#58bbf0]/45 px-3 py-1 text-[11px] font-bold text-white">
          <ShieldCheck size={13} /> SWK Logo &amp; Crest Watermarked
        </div>
        <button
          type="button"
          aria-label="Open fullscreen gallery"
          onClick={() => setLightbox(true)}
          className="absolute bottom-3.5 left-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#2f5f8f]/85 border border-white/20 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer hover:bg-[#58bbf0] hover:text-[#112332] transition-colors"
        >
          <Maximize2 size={13} /> Fullscreen ({i + 1}/{resolved.length})
        </button>
        {resolved.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => setI((i - 1 + resolved.length) % resolved.length)}
              className="absolute left-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-[#2f5f8f]/80 text-white shadow-lg cursor-pointer hover:bg-[#58bbf0] hover:text-[#112332] transition-colors"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => setI((i + 1) % resolved.length)}
              className="absolute right-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-[#2f5f8f]/80 text-white shadow-lg cursor-pointer hover:bg-[#58bbf0] hover:text-[#112332] transition-colors"
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>

      {resolved.length > 1 && (
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
          {resolved.map((src, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setI(idx)}
              className={`relative overflow-hidden rounded-xl border-2 p-0 cursor-pointer bg-transparent transition-all ${
                idx === i ? 'border-[#58bbf0] ring-2 ring-[#58bbf0]/30' : 'border-transparent opacity-70 hover:opacity-100'
              }`}
            >
              <img src={src} alt={`Thumbnail ${idx + 1}`} className="aspect-[16/10] w-full object-cover block" />
            </button>
          ))}
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 bg-[#2f5f8f]/96 backdrop-blur-xs flex flex-col items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close fullscreen gallery"
            onClick={() => setLightbox(false)}
            className="absolute top-5 right-5 grid size-11 place-items-center rounded-full bg-white/10 text-white border border-white/20 cursor-pointer hover:bg-white/20"
          >
            <X size={20} />
          </button>
          <img
            src={resolved[i]}
            alt={title}
            className="max-h-[82vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl border border-[#58bbf0]/30"
          />
          <div className="mt-4 flex items-center gap-4 text-white">
            <button type="button" onClick={() => setI((i - 1 + resolved.length) % resolved.length)} className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white border border-white/20 cursor-pointer">Previous</button>
            <span className="font-mono text-xs text-[#e7f5fe]">{i + 1} / {resolved.length} · SWK Watermarked</span>
            <button type="button" onClick={() => setI((i + 1) % resolved.length)} className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white border border-white/20 cursor-pointer">Next</button>
          </div>
        </div>
      )}
    </div>
  )
}

function DubaiInvestmentCalculator({ price, purpose, roiPercent, emirate }: { price: number; purpose: string; roiPercent?: number | null; emirate?: string }) {
  const [downPct, setDownPct] = useState(20)
  const [ratePct, setRatePct] = useState(4.25)
  const [years, setYears] = useState(25)

  const isRent = /rent/i.test(purpose)
  if (!price || price <= 0 || isRent) return null

  const isAbuDhabi = /abu\s*dhabi/i.test(String(emirate || ''))
  const downPayment = (price * downPct) / 100
  const loan = Math.max(0, price - downPayment)
  const r = ratePct / 100 / 12
  const n = years * 12
  const monthly = r > 0 ? (loan * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1) : loan / n
  const regFeePct = isAbuDhabi ? 2 : 4
  const dldFee = price * (regFeePct / 100)
  const trusteeFee = isAbuDhabi ? 0 : (price >= 500_000 ? 4200 : 2100)
  const estYield = roiPercent && roiPercent > 0 ? roiPercent : 7.0
  const estAnnualRent = price * (estYield / 100)
  const goldenVisa = price >= 2_000_000

  return (
    <div className="rounded-2xl border border-[#e3d9c6] bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#2f5f8f] text-[#e7f5fe]">
            <Calculator size={17} />
          </span>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#096ca3]">{isAbuDhabi ? 'ABU DHABI' : 'DUBAI'} FINANCIAL ADVISORY</div>
            <h3 className="m-0 text-[17px] font-bold text-[#112332]">UAE Mortgage, {isAbuDhabi ? 'ADM 2%' : 'DLD 4%'} Fee &amp; Yield Estimator</h3>
          </div>
        </div>
        {goldenVisa && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 px-3 py-1 text-xs font-bold text-amber-900">
            <Award size={14} className="text-amber-600" /> 10-Year UAE Golden Visa Eligible
          </span>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-3 mb-5">
        <div>
          <div className="flex justify-between text-xs font-semibold text-[#303c45] mb-1">
            <span>Down Payment</span><span className="font-mono">{downPct}% ({fmtAed(downPayment)})</span>
          </div>
          <input type="range" min={15} max={80} step={5} value={downPct} onChange={e => setDownPct(Number(e.target.value))} className="w-full accent-[#2f5f8f]" />
        </div>
        <div>
          <div className="flex justify-between text-xs font-semibold text-[#303c45] mb-1">
            <span>Interest Rate</span><span className="font-mono">{ratePct.toFixed(2)}% p.a.</span>
          </div>
          <input type="range" min={3.25} max={7.5} step={0.25} value={ratePct} onChange={e => setRatePct(Number(e.target.value))} className="w-full accent-[#2f5f8f]" />
        </div>
        <div>
          <div className="flex justify-between text-xs font-semibold text-[#303c45] mb-1">
            <span>Mortgage Tenure</span><span className="font-mono">{years} Years</span>
          </div>
          <input type="range" min={5} max={25} step={5} value={years} onChange={e => setYears(Number(e.target.value))} className="w-full accent-[#2f5f8f]" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-[#2f5f8f] p-4 text-white">
          <div className="text-[11px] uppercase tracking-wider text-slate-300 font-semibold">Est. Monthly Payment</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#e7f5fe]">{fmtAed(monthly)}</div>
          <div className="text-[11px] text-slate-300 mt-0.5">Loan {fmtAed(loan)}</div>
        </div>
        <div className="rounded-2xl bg-[#f4f9fc] border border-[#dbe8f1] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#5a7082] font-semibold">{isAbuDhabi ? 'ADM Registration (2%)' : 'DLD Transfer (4%)'}</div>
          <div className="mt-1 font-mono text-lg font-bold text-[#112332]">{fmtAed(dldFee)}</div>
          <div className="text-[11px] text-[#5a7082] mt-0.5">{isAbuDhabi ? 'Abu Dhabi DMT / ADM Fee' : `+ Trustee fee ${fmtAed(trusteeFee)}`}</div>
        </div>
        <div className="rounded-2xl bg-[#f4f9fc] border border-[#dbe8f1] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#5a7082] font-semibold">Est. Gross Rental Yield</div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-700">{estYield.toFixed(1)}% / yr</div>
          <div className="text-[11px] text-[#5a7082] mt-0.5">~{fmtAed(estAnnualRent)} annual rent</div>
        </div>
        <div className="rounded-2xl bg-[#f4f9fc] border border-[#dbe8f1] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#5a7082] font-semibold">Total Upfront Cash</div>
          <div className="mt-1 font-mono text-lg font-bold text-[#112332]">{fmtAed(downPayment + dldFee + trusteeFee)}</div>
          <div className="text-[11px] text-[#5a7082] mt-0.5">Down payment + DLD + Trustee</div>
        </div>
      </div>
    </div>
  )
}

/**
 * World-Class SWK Luxury Property Brochure (/l/<token>).
 * Every image is strictly server-watermarked with BOTH SWK Logo & App Icon.
 * Includes interactive 3D Architectural Viewer, Guided Voice-Narrated Cinema Video Tour,
 * UAE Mortgage/DLD/Golden Visa Calculator, and Private Office Concierge.
 */
export function PublicListing() {
  const { token = '' } = useParams()
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [form, setForm] = useState({ name: '', phone: '', email: '', message: '', item: '' })
  const [enquiryErr, setEnquiryErr] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const ac = new AbortController()
    apiFetch(resolveApiUrl(`/api/public/share/${encodeURIComponent(token)}`), { signal: ac.signal })
      .then(async r => {
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(errorMessageFor(r.status, j))
        setData(j)
        document.title = `${j.title || 'Private property file'} | SWK Properties Dubai`
      })
      .catch(e => { if (e?.name !== 'AbortError') setErr(e?.message || 'Brochure link not found') })
    return () => ac.abort()
  }, [token])

  const enquire = async (e: React.FormEvent) => {
    e.preventDefault()
    setEnquiryErr('')
    setBusy(true)
    try {
      const r = await apiFetch(resolveApiUrl(`/api/public/share/${encodeURIComponent(token)}/enquiry`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...form, consent: true }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(errorMessageFor(r.status, j))
      setSent(true)
    } catch (er: any) {
      setEnquiryErr(er?.message || 'Could not submit enquiry. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const pageBg = { background: 'linear-gradient(180deg, #faf7f0 0%, #f2ece0 55%, #f9f6ef 100%)' }

  if (err) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center" style={pageBg}>
        <div className="max-w-md rounded-2xl border border-[#d3e4f0] bg-white p-10 shadow-xl">
          <img src={BRAND.appIcon} alt="SWK Properties" className="mx-auto h-20 w-20 object-contain drop-shadow-[0_10px_20px_rgba(18,37,53,0.4)] mb-4" />
          <h1 className="m-0 text-2xl font-bold text-[#172b3c]">Brochure Link Unavailable</h1>
          <p className="mt-2 text-sm text-[#3b4954]">{err}</p>
          <a className="btn green mt-5 no-underline" href="https://www.swkpropertiesuae.com">Visit SWK Properties Dubai</a>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#2f5f8f] text-white">
        <div className="text-center">
          <img src={BRAND.appIcon} alt="" className="mx-auto h-20 w-20 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.55)] mb-4 animate-pulse" />
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#55baf0]">PREPARING SWK LUXURY BROCHURE…</div>
        </div>
      </div>
    )
  }

  const a = data.agent
  const leadItem = data.items[0]
  const heroBg = leadItem?.images?.[0] ? resolveApiUrl(leadItem.images[0]) : '/brand/web/uae-skyline-flagship.webp'
  const totalPortfolioValue = data.items.reduce((s, it) => s + (Number(it.price) || 0), 0)

  return (
    <div className="min-h-screen text-[#172b3c]" style={pageBg}>
      {/* Sticky Luxury Concierge Header */}
      <header className="no-print sticky top-0 z-30 border-b border-[#35658f]/40 bg-[#2f5f8f] text-white">
        <div className="mx-auto flex h-[84px] max-w-[1320px] items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <img src={BRAND.logoDark} alt="SWK Properties" className="h-12 object-contain block" />
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#55baf0] mt-0.5">
                PRIVATE OFFICE · RERA ORN {data.company.orn}
              </div>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-1.5 text-xs font-semibold">
            <a href="#portfolio" className="rounded-full px-3 py-1.5 text-white/85 no-underline hover:bg-white/10">Portfolio</a>
            <a href="#model-3d-0" className="rounded-full px-3 py-1.5 text-white/85 no-underline hover:bg-white/10">3D Model</a>
            <a href="#video-tour-0" className="rounded-full px-3 py-1.5 text-white/85 no-underline hover:bg-white/10">Video Tour</a>
            <a href="#enquire" className="rounded-full px-3 py-1.5 text-white/85 no-underline hover:bg-white/10">Private Viewing</a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer hover:bg-white/20"
            >
              <Printer size={14} /> Print PDF
            </button>
            {a && (
              <a
                href={wa(a.phone, `Hello ${a.name}, I am reviewing the SWK Private Brochure (${data.title || 'Selected Properties'}).`)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#58bbf0] px-4 py-2 text-xs font-extrabold text-[#112332] no-underline hover:bg-[#e5be6d]"
              >
                WhatsApp {a.name.split(' ')[0]}
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Full-Bleed Architectural Cover Hero */}
      <section className="relative overflow-hidden bg-[#2f5f8f] text-white">
        <img src={heroBg} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-40 scale-[1.02]" />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: 'linear-gradient(180deg, rgba(22,37,50,0.72) 0%, rgba(22,37,50,0.62) 45%, rgba(22,37,50,0.96) 100%)' }}
        />
        <div className="relative z-10 mx-auto max-w-[1320px] px-4 sm:px-8 py-14 sm:py-20">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#58bbf0]/50 bg-[#58bbf0]/15 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#e7f5fe]">
            <Sparkles size={13} />
            {data.client_name ? `PRIVATELY CURATED FOR ${data.client_name.toUpperCase()}` : 'SWK PRIVATE CLIENT BROCHURE'}
          </div>
          <h1 className="mt-4 max-w-4xl text-3xl sm:text-5xl font-bold tracking-[-0.03em] text-white leading-[1.08]">
            {data.title || leadItem?.title || 'Curated Dubai Luxury Residences'}
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] sm:text-[16px] text-slate-200 leading-relaxed">
            Exclusive portfolio presentation featuring verified watermarked photography, interactive 3D architectural representation, guided voice-narrated cinema tour, and live DLD financial projections.
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-3 max-w-2xl">
            <div className="rounded-xl border border-white/15 bg-[#2f5f8f]/85 px-4 py-3">
              <div className="text-[10.5px] uppercase tracking-[0.16em] text-[#c9e9fb] font-bold">Curated Residences</div>
              <div className="mt-1 font-mono text-2xl font-bold">{data.items.length} {data.items.length === 1 ? 'Property' : 'Properties'}</div>
            </div>
            {totalPortfolioValue > 0 && (
              <div className="rounded-xl border border-white/15 bg-[#2f5f8f]/85 px-4 py-3">
                <div className="text-[10.5px] uppercase tracking-[0.16em] text-[#c9e9fb] font-bold">Portfolio Value</div>
                <div className="mt-1 font-mono text-2xl font-bold">{fmtAed(totalPortfolioValue)}</div>
              </div>
            )}
            <div className="rounded-xl border border-white/15 bg-[#2f5f8f]/85 px-4 py-3">
              <div className="text-[10.5px] uppercase tracking-[0.16em] text-[#c9e9fb] font-bold">Brokerage Assurance</div>
              <div className="mt-1 font-mono text-lg font-bold">RERA ORN {data.company.orn}</div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Brochure Content + Sticky Advisor Concierge */}
      <main id="portfolio" className="mx-auto max-w-[1320px] px-4 sm:px-8 py-10 sm:py-14">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_350px] items-start">
          <div className="flex flex-col gap-12 min-w-0">
            {data.items.map((it, idx) => {
              const sqm = it.area ? Math.round(Number(it.area) * 0.092903) : null
              return (
                <article key={idx} className="rounded-2xl border border-[#e3d9c6] bg-white p-5 sm:p-8 shadow-[0_18px_48px_-28px_rgba(28,48,65,0.18)] flex flex-col gap-7">
                  {/* Top Title & Price Bar */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#ece5d8] pb-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#2f5f8f] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#e7f5fe]">{it.purpose}</span>
                        {it.type && <span className="rounded-full bg-[#f4efe4] border border-[#e3d9c6] px-3 py-1 text-[11px] font-bold text-[#112332]">{it.type}</span>}
                        {it.reference && <span className="rounded-full bg-[#f4f9fc] border border-[#e3d9c6] px-3 py-1 font-mono text-[11px] font-semibold text-[#3a4853]">REF {it.reference}</span>}
                        {it.rera_permit_no && <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-800">Trakheesi {it.rera_permit_no}</span>}
                      </div>
                      <h2 className="m-0 mt-3 text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#112332]">{it.title}</h2>
                      {it.location && (
                        <p className="m-0 mt-1.5 flex items-center gap-1.5 text-[14.5px] text-[#3a4853]">
                          <MapPin size={15} className="text-[#2f5f8f] shrink-0" />
                          <span>{it.location}{it.developer ? ` · Developed by ${it.developer}` : ''}</span>
                        </p>
                      )}
                    </div>
                    {it.price_label && (
                      <div className="rounded-2xl border border-[#58bbf0]/40 bg-gradient-to-br from-[#2f5f8f] to-[#2f5f8f] px-5 py-3 text-right text-white shadow-md">
                        <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#e7f5fe]">Asking Price</div>
                        <div className="font-mono text-2xl font-bold tracking-tight mt-0.5">{it.price_label}</div>
                        {it.price_per_sqft && (
                          <div className="font-mono text-[11.5px] text-slate-300 mt-0.5">AED {it.price_per_sqft.toLocaleString('en-US')} / sq ft</div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 1. Server-Watermarked Gallery */}
                  <WatermarkedGallery images={it.images} title={it.title} />

                  {/* 2. Complete Architectural Specs Matrix */}
                  {it.purpose === 'Developer Profile' || it.purpose === 'Community Guide' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <SpecBox icon={<Building2 size={16} />} label="Portfolio Type" value={it.type || it.purpose} />
                      <SpecBox icon={<MapPin size={16} />} label="Emirate / Corridor" value={it.emirate || it.location || 'UAE'} />
                      <SpecBox icon={<Award size={16} />} label="Status / Segment" value={it.status || 'Verified'} />
                      <SpecBox icon={<Calendar size={16} />} label="Reference" value={it.reference || 'SWK Master'} />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <SpecBox icon={<BedDouble size={16} />} label="Bedrooms" value={it.type === 'Office' ? 'Commercial' : it.beds ? `${it.beds} Bedrooms` : 'Studio'} />
                      <SpecBox icon={<Bath size={16} />} label="Bathrooms" value={it.baths ? `${it.baths} Bathrooms` : 'En-suite'} />
                      <SpecBox icon={<Expand size={16} />} label="Built-Up Area" value={it.area ? `${Number(it.area).toLocaleString('en-US')} ft²${sqm ? ` (${sqm} m²)` : ''}` : 'On Request'} />
                      <SpecBox icon={<Building2 size={16} />} label="Tenure & Status" value={[it.tenure || 'Freehold', it.completion ? `Handover ${it.completion}` : it.status].filter(Boolean).join(' · ')} />
                      {it.furnishing && <SpecBox icon={<Layers size={16} />} label="Furnishing" value={it.furnishing} />}
                      {it.floor_no && <SpecBox icon={<Compass size={16} />} label="Floor Level" value={`Floor ${it.floor_no}`} />}
                      {it.parking_slots && <SpecBox icon={<Car size={16} />} label="Parking" value={`${it.parking_slots} Covered Bay${it.parking_slots > 1 ? 's' : ''}`} />}
                      {it.payment_plan && <SpecBox icon={<Calendar size={16} />} label="Payment Plan" value={it.payment_plan} />}
                    </div>
                  )}

                  {/* 3. Architectural Editorial & Features */}
                  {(it.description.length > 0 || it.features.length > 0) && (
                    <div className="grid gap-6 md:grid-cols-12">
                      {it.description.length > 0 && (
                        <div className={it.features.length > 0 ? 'md:col-span-7' : 'md:col-span-12'}>
                          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#096ca3] mb-2">RESIDENCE NARRATIVE</div>
                          <div className="space-y-3 text-[15px] leading-[1.7] text-[#303c45]">
                            {it.description.map((para, k) => <p key={k} className="m-0">{para}</p>)}
                          </div>
                        </div>
                      )}
                      {it.features.length > 0 && (
                        <div className={it.description.length > 0 ? 'md:col-span-5' : 'md:col-span-12'}>
                          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#096ca3] mb-2.5">SIGNATURE AMENITIES &amp; HIGHLIGHTS</div>
                          <ul className="m-0 p-0 list-none grid gap-2">
                            {it.features.map(f => (
                              <li key={f} className="flex items-center gap-2.5 rounded-xl bg-[#f4f9fc] border border-[#ebe3d3] px-3 py-2 text-[13.5px] font-medium text-[#112332]">
                                <CheckCircle2 size={15} className="text-[#047857] dark:text-[#34d399] shrink-0" />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 4. Interactive 3D & 360° Experience (Live Developer 3D Tour + SWK Architectural Cutaway) */}
                  <div id={`model-3d-${idx}`} className="flex flex-col gap-4">
                    {(it.tour || it.model_3d_url) && (
                      <div className="rounded-2xl overflow-hidden border border-[#58bbf0]/35 bg-[#2f5f8f] p-3 shadow-lg">
                        <div className="px-2 pb-2.5 flex items-center justify-between gap-2 text-white">
                          <div>
                            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#e7f5fe]">INTERACTIVE 360° / 3D PROJECT TOUR</div>
                            <div className="text-sm font-semibold">{it.title}</div>
                          </div>
                        </div>
                        <MediaTour3DEmbed url={resolveApiUrl((it.tour || it.model_3d_url)!)} title={it.title} />
                      </div>
                    )}
                    <Property3DViewer
                      title={it.title}
                      type={it.type}
                      beds={it.beds}
                      baths={it.baths}
                      area={it.area}
                      floorNo={it.floor_no}
                      location={it.location}
                    />
                  </div>

                  {/* 5. Guided Cinema Video & Voice Narration Tour */}
                  <div id={`video-tour-${idx}`}>
                    <PropertyVideoTour
                      title={it.title}
                      purpose={it.purpose}
                      location={it.location}
                      developer={it.developer}
                      priceLabel={it.price_label}
                      price={it.price}
                      beds={it.beds}
                      baths={it.baths}
                      area={it.area}
                      paymentPlan={it.payment_plan}
                      features={it.features}
                      images={it.images.map(src => resolveApiUrl(src))}
                      videoUrl={it.video_url ? resolveApiUrl(it.video_url) : undefined}
                      advisorName={a?.name}
                    />
                  </div>

                  {/* 5b. Live Interactive Location & Neighborhood Map */}
                  {(() => {
                    const pos = parseCoordPair(it.latitude, it.longitude) ?? resolveCommunityCoords(it.community || it.building_name || it.location || it.title, it.emirate || 'Dubai')
                    if (!pos) return null
                    return (
                      <div className="no-print rounded-2xl overflow-hidden border border-[#e3d9c6] bg-[#faf7f0]">
                        <div className="px-4 py-3 border-b border-[#e3d9c6] flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#096ca3]">LOCATION &amp; NEIGHBORHOOD MAP</div>
                            <div className="text-sm font-bold text-[#112332]">{it.location || it.community || it.emirate || 'Dubai, UAE'}</div>
                          </div>
                          <a
                            href={googleMapsNavUrl(pos.lat, pos.lng)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn outline !py-1 !px-3 text-xs no-underline"
                          >
                            <MapPin size={13} /> Open Directions <ExternalLink size={11} />
                          </a>
                        </div>
                        <LiveMap
                          center={[pos.lat, pos.lng]}
                          zoom={parseCoordPair(it.latitude, it.longitude) ? 16 : 13}
                          heightClass="h-[300px]"
                          defaultStyle="hybrid"
                          showLocate={false}
                          markers={[
                            {
                              id: `pub-${idx}`,
                              lat: pos.lat,
                              lng: pos.lng,
                              kind: 'property',
                              badge: 'SWK',
                              label: it.title,
                              sublabel: it.location || it.community || 'UAE',
                              selected: true,
                            },
                          ]}
                          ariaLabel={`Location map for ${it.title}`}
                        />
                      </div>
                    )
                  })()}

                  {/* 6. Live UAE Mortgage, DLD 4% / ADM 2% Fee & Yield Estimator */}
                  {it.price && <DubaiInvestmentCalculator price={it.price} purpose={it.purpose} roiPercent={it.roi_percent} emirate={it.emirate || it.location} />}

                  {/* Action Buttons */}
                  <div className="no-print flex flex-wrap items-center gap-3 pt-2 border-t border-[#ece5d8]">
                    <button
                      type="button"
                      onClick={() => {
                        setForm(f => ({ ...f, item: it.title }))
                        document.getElementById('enquire')?.scrollIntoView({ behavior: 'smooth' })
                      }}
                      className="btn green"
                    >
                      Book Private Viewing
                    </button>
                    {safeExternalUrl(resolveApiUrl(it.floor_plan ?? '')) && (
                      <a href={safeExternalUrl(resolveApiUrl(it.floor_plan ?? ''))!} target="_blank" rel="noopener noreferrer" className="btn outline no-underline">
                        <ExternalLink size={14} /> Official Floor Plan
                      </a>
                    )}
                    {safeExternalUrl(resolveApiUrl(it.brochure_url ?? '')) && (
                      <a href={safeExternalUrl(resolveApiUrl(it.brochure_url ?? ''))!} target="_blank" rel="noopener noreferrer" className="btn outline no-underline">
                        <ExternalLink size={14} /> Official Brochure PDF
                      </a>
                    )}
                    {safeExternalUrl(resolveApiUrl(it.payment_plan_pdf_url ?? '')) && (
                      <a href={safeExternalUrl(resolveApiUrl(it.payment_plan_pdf_url ?? ''))!} target="_blank" rel="noopener noreferrer" className="btn outline no-underline">
                        <ExternalLink size={14} /> Payment Plan PDF
                      </a>
                    )}
                    {safeExternalUrl(resolveApiUrl(it.ppt_url ?? '')) && (
                      <a href={safeExternalUrl(resolveApiUrl(it.ppt_url ?? ''))!} target="_blank" rel="noopener noreferrer" className="btn outline no-underline">
                        <ExternalLink size={14} /> Presentation Deck (.PPTX)
                      </a>
                    )}
                    {safeExternalUrl(resolveApiUrl(it.tour ?? '')) && (
                      <a href={safeExternalUrl(resolveApiUrl(it.tour ?? ''))!} target="_blank" rel="noopener noreferrer" className="btn outline no-underline">
                        <ExternalLink size={14} /> Open 360° / 3D Tour
                      </a>
                    )}
                    {safeExternalUrl(resolveApiUrl(it.model_3d_url ?? '')) && (
                      <a href={safeExternalUrl(resolveApiUrl(it.model_3d_url ?? ''))!} target="_blank" rel="noopener noreferrer" className="btn outline no-underline">
                        <ExternalLink size={14} /> Download 3D Model (.glb)
                      </a>
                    )}
                  </div>
                </article>
              )
            })}
          </div>

          {/* Sticky Private Client Advisor Concierge Sidebar */}
          <aside className="no-print flex flex-col gap-6 lg:sticky lg:top-24">
            {a && (
              <div className="rounded-2xl border border-[#58bbf0]/35 bg-[#2f5f8f] p-6 text-center text-white shadow-lg">
                <div className="mx-auto flex size-24 items-center justify-center overflow-hidden rounded-full border-2 border-[#58bbf0] bg-[#2f5f8f] text-2xl font-bold text-[#e7f5fe] shadow-lg">
                  {a.photo ? <img src={a.photo} alt={a.name} className="size-full object-cover object-top" /> : a.name.split(' ').map(x => x[0]).slice(0, 2).join('')}
                </div>
                <div className="mt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-[#e7f5fe]">DEDICATED PRIVATE ADVISOR</div>
                <div className="mt-1 text-xl font-bold text-white">{a.name}</div>
                <div className="text-xs text-slate-300 mt-0.5">{a.title}</div>
                <div className="mt-5 grid gap-2.5">
                  <a
                    href={wa(a.phone, `Hello ${a.name}, I would like to arrange a private viewing for ${data.title || 'the SWK portfolio'}.`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-[#58bbf0] px-4 py-2.5 text-sm font-extrabold text-[#112332] no-underline hover:bg-[#e5be6d]"
                  >
                    WhatsApp Direct
                  </a>
                  <a
                    href={`tel:${a.phone.replace(/\s/g, '')}`}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white no-underline hover:bg-white/20"
                  >
                    <Phone size={15} /> {a.phone}
                  </a>
                </div>
              </div>
            )}

            <form id="enquire" onSubmit={e => void enquire(e)} className="rounded-2xl border border-[#e3d9c6] bg-white p-6 shadow-md grid gap-3.5">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#096ca3]">PRIVATE CONCIERGE</div>
                <h3 className="m-0 mt-1 text-lg font-bold text-[#112332]">Request Private Viewing or Offer Pack</h3>
              </div>
              {sent ? (
                <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-sm font-medium text-emerald-900">
                  Thank you. {a?.name.split(' ')[0] ?? 'Your SWK Private Advisor'} has received your confidential enquiry and will respond shortly.
                </div>
              ) : (
                <>
                  <input className="input" required minLength={2} placeholder="Full Name" aria-label="Your name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                  <input className="input" required type="tel" placeholder="Mobile / WhatsApp (+971 ...)" aria-label="Phone" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
                  <input className="input" type="email" placeholder="Email Address (optional)" aria-label="E-mail" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
                  {form.item && (
                    <div className="rounded-xl bg-[#f4f9fc] px-3 py-2 text-xs text-[#303c45]">
                      Selected Residence: <strong>{form.item}</strong>
                    </div>
                  )}
                  <textarea className="textarea" rows={3} placeholder="Preferred viewing date, financing query, or offer note…" aria-label="Message" value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} />
                  {enquiryErr && <div role="alert" className="rounded-xl border border-[#f2bcc3] bg-blush px-3 py-2 text-xs font-semibold text-[#8f1325]">{enquiryErr}</div>}
                  <button type="submit" className="btn green w-full justify-center" disabled={busy}>
                    {busy ? 'Sending…' : 'Confirm Private Enquiry'}
                  </button>
                  <p className="m-0 text-[11px] text-[#5a7082] leading-relaxed">
                    All property photography is strictly watermarked and copyrighted to SWK Properties LLC (RERA ORN {data.company.orn}).
                  </p>
                </>
              )}
            </form>
          </aside>
        </div>
      </main>

      {/* SWK Corporate Footer */}
      <footer className="border-t border-[#35658f]/40 bg-[#2f5f8f] py-10 px-4 text-center text-white">
        <div className="mx-auto max-w-[1100px] flex flex-col items-center gap-3">
          <img src={BRAND.logoDark} alt="SWK Properties" className="h-16 object-contain" />
          <div className="text-xs text-slate-300 leading-relaxed">
            {data.company.name} · RERA ORN {data.company.orn} · DET Licence {data.company.trade_license || '1511391'}<br />
            {data.company.address} · {data.company.phone} ·{' '}
            {safeExternalUrl(data.company.website) ? (
              <a href={safeExternalUrl(data.company.website)!} target="_blank" rel="noopener noreferrer" className="text-[#55baf0] font-semibold">www.swkpropertiesuae.com</a>
            ) : (
              <span className="text-[#55baf0] font-semibold">www.swkpropertiesuae.com</span>
            )}
          </div>
        </div>
      </footer>
    </div>
  )
}

function SpecBox({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#ebe3d3] bg-[#faf7f1] px-4 py-3">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#5a7082]">
        <span className="text-[#096ca3]">{icon}</span>
        <span>{label}</span>
      </div>
      <div className="mt-1.5 text-[14.5px] font-bold text-[#112332]">{value}</div>
    </div>
  )
}
