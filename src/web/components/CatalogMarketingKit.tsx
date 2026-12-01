import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Box,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Film,
  Globe,
  Megaphone,
  MessageCircle,
  Presentation,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { downloadAuthFile, get, openAuthFile, post } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'
import { canAccessSwkAdminLogic } from '@shared/swk-staff-access'
import { BROCHURE_PRESETS, type BrochureCoverLayout, type BrochurePresetKey, type BrochureThemeConfig } from '@shared/brochure-theme'
import type { SocialKitBundle, SocialPlatformDraft } from '@shared/social-templates'
import { MediaTour3DEmbed } from './AuthMedia'
import { Property3DViewer } from './brochure/Property3DViewer'
import { PropertyVideoTour } from './brochure/PropertyVideoTour'

type KitEntity = 'properties' | 'developers' | 'communities'

interface CatalogKitManifest {
  entity: KitEntity
  id: number
  title: string
  subtitle: string
  emirate: string
  developerName: string
  communityName: string
  isOffPlan: boolean
  price: number
  priceLabel: string
  handover: string
  yieldPct: number
  unitMix: string
  amenities: string[]
  features: string[]
  images: string[]
  brochureUrl: string
  generatedBrochureUrl?: string
  paymentPlanUrl: string | null
  generatedPaymentPlanUrl?: string | null
  pptUrl: string
  generatedPptUrl?: string
  socialUrl: string
  theme?: BrochureThemeConfig
  videoUrl: string | null
  virtualTourUrl: string | null
  model3dUrl: string | null
  floorPlanUrl: string | null
  promo: { badge: string; headline: string; benefits: string[] }
  paymentBreakdown: { planLabel: string; rows: { stage: string; timing: string; pct: number; amountAed: number }[] }
  emirateFeeSummary: {
    emirate: string
    authority: string
    registrationFeePct: number
    registrationFeeAed: number
    adminFeeAed: number
    trusteeFeeAed: number
    totalClosingFeesAed: number
    goldenVisaEligible: boolean
  }
  social: SocialKitBundle
}

interface KitExportCustomization {
  preset: BrochurePresetKey | ''
  layout: BrochureCoverLayout | ''
  clientName: string
  customTitle: string
  customSubtitle: string
  headerTagline: string
  customPromoHeadline: string
  footerNote: string
  showOverview: boolean
  showAmenities: boolean
  showSpecs: boolean
  showPromo: boolean
  showPaymentPlan: boolean
  showFees: boolean
  showMortgage: boolean
}

const DEFAULT_KIT_CUSTOM: KitExportCustomization = {
  preset: '',
  layout: '',
  clientName: '',
  customTitle: '',
  customSubtitle: '',
  headerTagline: '',
  customPromoHeadline: '',
  footerNote: '',
  showOverview: true,
  showAmenities: true,
  showSpecs: true,
  showPromo: true,
  showPaymentPlan: true,
  showFees: true,
  showMortgage: true,
}

const fmtAed = (n: number) => `AED ${Math.round(n).toLocaleString('en-US')}`

export function CatalogMarketingKit({ entity, id, compact = false }: { entity: KitEntity; id: number; compact?: boolean }) {
  const toast = useToast()
  const { can, me } = useMeta()
  const canWebsite = can('website', 'edit')
  const canScheduleSocial = canAccessSwkAdminLogic(me)

  const q = useQuery({
    queryKey: ['catalog-kit', entity, id],
    queryFn: () => get<CatalogKitManifest>(`/api/catalog-kit/${entity}/${id}`),
    enabled: id > 0,
  })

  const [section, setSection] = useState<'assets' | '3d' | 'video' | 'social'>('assets')
  const [platformIdx, setPlatformIdx] = useState(0)
  const [lang, setLang] = useState<'english' | 'arabic'>('english')
  const [copiedKey, setCopiedKey] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [showCustomize, setShowCustomize] = useState(false)
  const [custom, setCustom] = useState<KitExportCustomization>(DEFAULT_KIT_CUSTOM)
  const [draftEdits, setDraftEdits] = useState<Record<string, { headline: string; body: string }>>({})

  if (q.isLoading) {
    return <div className="p-6 text-sm text-muted">Generating branded brochure, PPTX deck, 3D tour &amp; 8-platform social media kit…</div>
  }
  if (q.error || !q.data) {
    return <div className="p-4 rounded-xl bg-red-50 text-red-700 text-sm">Could not load marketing kit: {(q.error as Error)?.message || 'Not available'}</div>
  }

  const kit = q.data
  const slug = (custom.customTitle || kit.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'swk'
  const activeDraft: SocialPlatformDraft | undefined = kit.social.platforms[platformIdx] ?? kit.social.platforms[0]
  const activeVariant = activeDraft ? activeDraft[lang] : null
  const draftKey = activeDraft ? `${activeDraft.platform}-${lang}` : ''
  const editedHeadline = draftKey && draftEdits[draftKey] ? draftEdits[draftKey]!.headline : (activeVariant?.headline ?? '')
  const editedBody = draftKey && draftEdits[draftKey] ? draftEdits[draftKey]!.body : (activeVariant?.body ?? '')

  const hasCustomOverrides =
    Boolean(
      custom.preset ||
      custom.layout ||
      custom.clientName.trim() ||
      custom.customTitle.trim() ||
      custom.customSubtitle.trim() ||
      custom.headerTagline.trim() ||
      custom.customPromoHeadline.trim() ||
      custom.footerNote.trim() ||
      !custom.showOverview ||
      !custom.showAmenities ||
      !custom.showSpecs ||
      !custom.showPromo ||
      !custom.showPaymentPlan ||
      !custom.showFees ||
      !custom.showMortgage,
    )

  const buildDownloadUrl = (baseUrl: string, generatedFallback?: string | null) => {
    if (!hasCustomOverrides) return baseUrl
    const target = generatedFallback || baseUrl
    const params = new URLSearchParams()
    if (custom.preset) params.set('preset', custom.preset)
    if (custom.layout) params.set('layout', custom.layout)
    if (custom.clientName.trim()) params.set('clientName', custom.clientName.trim())
    if (custom.customTitle.trim()) params.set('title', custom.customTitle.trim())
    if (custom.customSubtitle.trim()) params.set('subtitle', custom.customSubtitle.trim())
    if (custom.headerTagline.trim()) params.set('tagline', custom.headerTagline.trim())
    if (custom.customPromoHeadline.trim()) params.set('promoHeadline', custom.customPromoHeadline.trim())
    if (custom.footerNote.trim()) params.set('footerNote', custom.footerNote.trim())
    if (!custom.showOverview) params.set('showOverview', '0')
    if (!custom.showAmenities) params.set('showAmenities', '0')
    if (!custom.showSpecs) params.set('showSpecs', '0')
    if (!custom.showPromo) params.set('showPromo', '0')
    if (!custom.showPaymentPlan) params.set('showPaymentPlan', '0')
    if (!custom.showFees) params.set('showFees', '0')
    if (!custom.showMortgage) params.set('showMortgage', '0')
    const qs = params.toString()
    return qs ? `${target}${target.includes('?') ? '&' : '?'}${qs}` : target
  }

  const runDownload = async (kind: string, url: string, filename: string, openInTab = false) => {
    setBusyAction(kind)
    try {
      if (openInTab) await openAuthFile(url, filename)
      else await downloadAuthFile(url, filename)
      toast.ok(`Downloaded ${filename}`)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const copyDraft = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      toast.ok('Social media draft copied to clipboard')
      setTimeout(() => setCopiedKey(''), 1800)
    } catch {
      toast.error('Clipboard copy blocked by browser')
    }
  }

  const downloadAllSocialTxt = () => {
    const content = kit.social.platforms
      .map(p => {
        const en = draftEdits[`${p.platform}-english`] ?? p.english
        const ar = draftEdits[`${p.platform}-arabic`] ?? p.arabic
        return [
          `================================================================`,
          `PLATFORM: ${p.label} (${p.channel})`,
          `================================================================`,
          `[ENGLISH HEADLINE] ${en.headline}`,
          en.body,
          ``,
          `[ARABIC HEADLINE] ${ar.headline}`,
          ar.body,
          ``,
        ].join('\n')
      })
      .join('\n')
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${slug}-social-media-kit.txt`
    document.body.append(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    toast.ok('Downloaded 8-platform EN/AR social media drafts (.txt)')
  }

  const promoteWebsiteDraft = async () => {
    if (entity !== 'properties') return
    setBusyAction('promote')
    try {
      const r = await post<{ draftNotice: string }>(`/api/catalog-kit/offplan/${id}/promote-website`, {})
      toast.ok(r.draftNotice || 'Saved as Website Studio draft (not auto-published)')
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const scheduleToSocialStudio = async () => {
    if (!activeDraft || !activeVariant) return
    setBusyAction('schedule')
    try {
      await post('/api/website/social-campaigns', {
        title: `${custom.customTitle || kit.title} — ${activeDraft.channel} (${lang === 'arabic' ? 'AR' : 'EN'})`,
        channel: activeDraft.channel,
        status: 'Scheduled',
        target_url: kit.social.targetUrl,
        caption: `${editedHeadline}\n\n${editedBody}`,
        offer_highlight: kit.social.offerHighlight,
      })
      toast.ok(`Scheduled ${activeDraft.channel} draft in Website & Social Studio`)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusyAction('')
    }
  }

  const toggleFlags: [keyof KitExportCustomization, string][] = [
    ['showOverview', 'Executive Overview'],
    ['showAmenities', 'Signature Amenities'],
    ['showSpecs', 'Key Specifications'],
    ['showPromo', 'Promo & Investor Box'],
    ['showPaymentPlan', 'Payment Schedule'],
    ['showFees', 'DLD / ADM Fees'],
    ['showMortgage', 'Mortgage Benchmark'],
  ]

  return (
    <div className="flex flex-col gap-5">
      {/* Corporate SWK Header + Instant Document Downloads */}
      <div className="rounded-2xl p-5 text-white shadow-md" style={{ background: 'linear-gradient(135deg, #101823 0%, #1d3951 62%, #235576 100%)', border: '1px solid rgba(123,181,219,0.35)' }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider" style={{ background: 'rgba(255,255,255,0.12)', color: '#cfe6f7' }}>
              <Sparkles size={12} /> {kit.promo.badge || `${kit.emirate} Marketing Kit`}
            </div>
            <h3 className="m-0 mt-2 text-xl font-bold text-white">{custom.customTitle || kit.title}</h3>
            <p className="m-0 mt-1 text-[13px] text-white/80">{custom.customPromoHeadline || kit.promo.headline || kit.subtitle}</p>
            {custom.clientName.trim() && (
              <div className="mt-1.5 text-[11.5px] font-semibold text-[#cfe6f7]">Prepared for: {custom.clientName.trim()}</div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowCustomize(v => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer border"
              style={{
                background: showCustomize || hasCustomOverrides ? '#ffffff' : 'rgba(255,255,255,0.14)',
                color: showCustomize || hasCustomOverrides ? '#101823' : '#ffffff',
                borderColor: 'rgba(255,255,255,0.3)',
              }}
            >
              <SlidersHorizontal size={14} /> {showCustomize ? 'Hide Editor' : `View / Hide / Edit${hasCustomOverrides ? ' (Active)' : ''}`}
            </button>
            <button
              type="button"
              disabled={busyAction === 'brochure'}
              onClick={() => void runDownload('brochure', buildDownloadUrl(kit.brochureUrl, kit.generatedBrochureUrl), `${slug}-brochure.pdf`, true)}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer border-0"
              style={{ background: '#ffffff', color: '#101823' }}
            >
              <FileText size={14} /> {busyAction === 'brochure' ? 'Building PDF…' : 'Brochure PDF'}
            </button>
            {kit.paymentPlanUrl && (
              <button
                type="button"
                disabled={busyAction === 'payplan'}
                onClick={() => void runDownload('payplan', buildDownloadUrl(kit.paymentPlanUrl!, kit.generatedPaymentPlanUrl), `${slug}-payment-plan.pdf`, true)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer bg-white/15 text-white border border-white/25 hover:bg-white/25"
              >
                <FileSpreadsheet size={14} /> {busyAction === 'payplan' ? 'Building…' : 'Payment Plan PDF'}
              </button>
            )}
            <button
              type="button"
              disabled={busyAction === 'ppt'}
              onClick={() => void runDownload('ppt', buildDownloadUrl(kit.pptUrl, kit.generatedPptUrl), `${slug}-presentation.pptx`, false)}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer bg-white/15 text-white border border-white/25 hover:bg-white/25"
            >
              <Presentation size={14} /> {busyAction === 'ppt' ? 'Building PPTX…' : 'PowerPoint (.PPTX)'}
            </button>
            {entity === 'properties' && canWebsite && (
              <button
                type="button"
                disabled={busyAction === 'promote'}
                onClick={() => void promoteWebsiteDraft()}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer bg-emerald-500/25 text-emerald-100 border border-emerald-400/40 hover:bg-emerald-500/35"
              >
                <Globe size={14} /> {busyAction === 'promote' ? 'Saving Draft…' : 'Promote to Website Draft'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible View / Hide / Edit Customizer for Brochure PDF, Payment Plan PDF & PPTX */}
      {showCustomize && (
        <div className="rounded-2xl border border-[#d6dee6] bg-[#f4f7fa] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#101823]">
                Customize Brochure, Payment Plan &amp; Deck Before Download
              </div>
              <div className="text-[11.5px] text-[#4a5568]">
                Hide or show any section and override headings, client name, or footer note before exporting the final client file.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCustom(DEFAULT_KIT_CUSTOM)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#d6dee6] bg-white px-2.5 py-1 text-xs font-semibold text-[#101823] cursor-pointer hover:bg-[#eef3f8]"
            >
              <RotateCcw size={12} /> Reset
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {toggleFlags.map(([key, label]) => {
              const on = Boolean(custom[key])
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCustom(c => ({ ...c, [key]: !c[key] }))}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border cursor-pointer transition-colors ${
                    on
                      ? 'bg-[#101823] text-white border-[#101823]'
                      : 'bg-white text-[#4a5568] border-[#d6dee6] line-through opacity-75'
                  }`}
                >
                  {on ? <Eye size={12} /> : <EyeOff size={12} />} {label}
                </button>
              )
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-[#101823]">Prepared For (Client Name)</span>
              <input
                className="input bg-white"
                value={custom.clientName}
                onChange={e => setCustom(c => ({ ...c, clientName: e.target.value }))}
                placeholder="e.g. Mr. Ahmed Al Mansoori"
                maxLength={100}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-[#101823]">Custom Brochure / Deck Title</span>
              <input
                className="input bg-white"
                value={custom.customTitle}
                onChange={e => setCustom(c => ({ ...c, customTitle: e.target.value }))}
                placeholder={kit.title}
                maxLength={140}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-[#101823]">Custom Subtitle</span>
              <input
                className="input bg-white"
                value={custom.customSubtitle}
                onChange={e => setCustom(c => ({ ...c, customSubtitle: e.target.value }))}
                placeholder={kit.subtitle}
                maxLength={200}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-[#101823]">Header Tagline</span>
              <input
                className="input bg-white"
                value={custom.headerTagline}
                onChange={e => setCustom(c => ({ ...c, headerTagline: e.target.value }))}
                placeholder="SWK PROPERTIES PRIVATE CLIENT EDITION"
                maxLength={120}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-[#101823]">Promo Headline Override</span>
              <input
                className="input bg-white"
                value={custom.customPromoHeadline}
                onChange={e => setCustom(c => ({ ...c, customPromoHeadline: e.target.value }))}
                placeholder={kit.promo.headline || 'Custom investor offer headline'}
                maxLength={220}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-[#101823]">Footer Note Override</span>
              <input
                className="input bg-white"
                value={custom.footerNote}
                onChange={e => setCustom(c => ({ ...c, footerNote: e.target.value }))}
                placeholder="e.g. Exclusive Offer Valid 7 Days"
                maxLength={180}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-[#101823]">Color Theme Preset</span>
              <select
                className="select bg-white"
                value={custom.preset}
                onChange={e => setCustom(c => ({ ...c, preset: e.target.value as any }))}
              >
                <option value="">Default (SWK Corporate Navy &amp; Blue)</option>
                {BROCHURE_PRESETS.map(p => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-[#101823]">Cover Layout</span>
              <select
                className="select bg-white"
                value={custom.layout}
                onChange={e => setCustom(c => ({ ...c, layout: e.target.value as any }))}
              >
                <option value="">Default (Executive Letterhead Band)</option>
                <option value="executive_band">Executive Band</option>
                <option value="editorial_split">Editorial Split</option>
                <option value="minimal_frame">Minimal Architectural Frame</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2">
        {[
          { k: 'assets' as const, label: 'Amenities, Payment Plan & Fees', icon: FileText },
          { k: '3d' as const, label: '3D Floor Plan & Masterplan', icon: Box },
          { k: 'video' as const, label: 'Narrated Video Tour', icon: Film },
          { k: 'social' as const, label: `Social Media Studio (${kit.social.platforms.length} Platforms EN+AR)`, icon: Megaphone },
        ].map(t => {
          const Icon = t.icon
          const active = section === t.k
          return (
            <button
              key={t.k}
              type="button"
              onClick={() => setSection(t.k)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border cursor-pointer transition-colors ${
                active ? 'bg-[#101823] text-white border-[#101823]' : 'bg-white text-ink border-line hover:bg-soft'
              }`}
            >
              <Icon size={13} /> {t.label}
            </button>
          )
        })}
      </div>

      {/* SECTION 1: Amenities, Promo Benefits & Emirate Payment/Fee Schedule */}
      {section === 'assets' && (
        <div className={`grid gap-4 ${compact ? 'grid-cols-1' : 'lg:grid-cols-2'}`}>
          <div className="rounded-2xl border border-line bg-white p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-muted">Signature Amenities &amp; Lifestyle</div>
              {!custom.showAmenities && <span className="rounded-full bg-[#f4f7fa] px-2 py-0.5 text-[10px] font-bold text-[#4a5568]">Hidden in Export</span>}
            </div>
            <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${!custom.showAmenities ? 'opacity-45' : ''}`}>
              {kit.amenities.map((a, i) => (
                <div key={i} className="flex items-center gap-2 rounded-xl bg-soft border border-line/60 px-3 py-2 text-xs font-medium text-ink">
                  <CheckCircle2 size={14} className="text-[#235576] shrink-0" />
                  <span>{a}</span>
                </div>
              ))}
            </div>
            {kit.promo.benefits.length > 0 && (
              <>
                <div className="flex items-center justify-between gap-2 mt-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-muted">Promotion &amp; Investor Highlights</div>
                  {!custom.showPromo && <span className="rounded-full bg-[#f4f7fa] px-2 py-0.5 text-[10px] font-bold text-[#4a5568]">Hidden in Export</span>}
                </div>
                <ul className={`m-0 p-0 list-none flex flex-col gap-1.5 ${!custom.showPromo ? 'opacity-45' : ''}`}>
                  {kit.promo.benefits.map((b, i) => (
                    <li key={i} className="text-xs text-body flex items-start gap-2">
                      <span className="text-[#235576] font-bold">▸</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-white p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-muted">
                {kit.emirate} Government Fees &amp; Payment Milestones
              </div>
              <span className="rounded-full bg-[#f4f7fa] border border-[#d6dee6] px-2.5 py-0.5 text-[11px] font-bold text-[#101823]">
                {kit.emirateFeeSummary.registrationFeePct}% {kit.emirate === 'Abu Dhabi' ? 'ADM' : 'DLD'}
              </span>
            </div>
            <div className="text-xs text-muted">{kit.paymentBreakdown.planLabel}</div>
            {kit.paymentBreakdown.rows.length > 0 && (
              <div className={`rounded-xl border border-line overflow-hidden ${!custom.showPaymentPlan ? 'opacity-45' : ''}`}>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-soft text-left text-muted">
                      <th className="p-2 font-bold">Milestone</th>
                      <th className="p-2 font-bold">Timing</th>
                      <th className="p-2 font-bold text-right">%</th>
                      <th className="p-2 font-bold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {kit.paymentBreakdown.rows.map((r, idx) => (
                      <tr key={idx} className="border-t border-line/60">
                        <td className="p-2 font-medium text-ink">{r.stage}</td>
                        <td className="p-2 text-muted">{r.timing}</td>
                        <td className="p-2 text-right font-bold">{r.pct}%</td>
                        <td className="p-2 text-right font-mono font-semibold">{fmtAed(r.amountAed)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className={`grid grid-cols-2 gap-2 pt-1 text-xs ${!custom.showFees ? 'opacity-45' : ''}`}>
              <div className="rounded-xl bg-soft p-2.5">
                <div className="text-[10.5px] uppercase text-muted font-bold">{kit.emirateFeeSummary.authority.split('(')[0].trim()}</div>
                <div className="font-mono font-bold text-ink mt-0.5">{fmtAed(kit.emirateFeeSummary.totalClosingFeesAed)} total closing</div>
              </div>
              <div className="rounded-xl bg-soft p-2.5">
                <div className="text-[10.5px] uppercase text-muted font-bold">UAE Golden Visa</div>
                <div className="font-bold text-[#235576] mt-0.5">{kit.emirateFeeSummary.goldenVisaEligible ? '10-Year Visa Eligible' : 'AED 2M+ Portfolio Eligible'}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: Interactive 3D Floor Plan & Satellite Masterplan */}
      {section === '3d' && (
        <div className="flex flex-col gap-4">
          <Property3DViewer
            title={custom.customTitle || kit.title}
            type={entity === 'developers' ? 'Master Portfolio' : entity === 'communities' ? 'Master Community' : kit.unitMix}
            location={`${kit.communityName}, ${kit.emirate}`}
          />
          {(kit.virtualTourUrl || kit.model3dUrl) && (
            <MediaTour3DEmbed url={(kit.virtualTourUrl || kit.model3dUrl)!} title={`${kit.title} — 3D Satellite & Virtual Tour`} />
          )}
        </div>
      )}

      {/* SECTION 3: Voice-Narrated Cinema Video Tour */}
      {section === 'video' && (
        <PropertyVideoTour
          title={custom.customTitle || kit.title}
          purpose={kit.isOffPlan ? 'Off-Plan Launch' : 'Signature UAE Portfolio'}
          location={`${kit.communityName}, ${kit.emirate}`}
          developer={kit.developerName}
          priceLabel={kit.priceLabel}
          price={kit.price}
          paymentPlan={kit.paymentBreakdown.planLabel}
          features={kit.amenities}
          images={kit.images.length ? kit.images : ['/media/communities/downtown-dubai.webp']}
          videoUrl={kit.videoUrl || undefined}
        />
      )}

      {/* SECTION 4: 8-Platform Social Media Templates & Messaging Drafts (EN + AR, editable before sending) */}
      {section === 'social' && activeDraft && activeVariant && (
        <div className="rounded-2xl border border-line bg-white p-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {kit.social.platforms.map((p, idx) => (
                <button
                  key={p.platform}
                  type="button"
                  onClick={() => setPlatformIdx(idx)}
                  className={`rounded-full px-3 py-1 text-xs font-bold border cursor-pointer ${
                    idx === platformIdx ? 'bg-[#101823] text-white border-[#101823]' : 'bg-soft text-ink border-line hover:bg-white'
                  }`}
                >
                  {p.channel}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLang('english')}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold border cursor-pointer ${lang === 'english' ? 'bg-[#235576] text-white border-[#235576]' : 'bg-white text-ink border-line'}`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang('arabic')}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold border cursor-pointer ${lang === 'arabic' ? 'bg-[#235576] text-white border-[#235576]' : 'bg-white text-ink border-line'}`}
              >
                العربية
              </button>
            </div>
          </div>

          <div dir={lang === 'arabic' ? 'rtl' : 'ltr'} className="rounded-xl border border-[#d6dee6] bg-[#f4f7fa] p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#235576]">{activeDraft.label}</div>
              {draftEdits[draftKey] && (
                <button
                  type="button"
                  onClick={() => setDraftEdits(prev => { const next = { ...prev }; delete next[draftKey]; return next })}
                  className="text-[11px] font-semibold text-[#235576] underline bg-transparent border-0 cursor-pointer"
                >
                  Reset draft
                </button>
              )}
            </div>
            <input
              className="input bg-white text-sm font-bold text-[#101823]"
              value={editedHeadline}
              onChange={e => setDraftEdits(prev => ({ ...prev, [draftKey]: { headline: e.target.value, body: editedBody } }))}
              aria-label="Draft headline"
            />
            <textarea
              className="input bg-white font-sans text-[13px] leading-relaxed text-[#1a202c] min-h-[150px]"
              value={editedBody}
              onChange={e => setDraftEdits(prev => ({ ...prev, [draftKey]: { headline: editedHeadline, body: e.target.value } }))}
              aria-label="Draft body"
            />
            <div className="text-xs font-semibold text-[#235576] pt-1">CTA: {activeVariant.cta}</div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copyDraft(`${editedHeadline}\n\n${editedBody}`, draftKey)}
              className="btn green"
            >
              {copiedKey === draftKey ? <Check size={14} /> : <Copy size={14} />}
              {copiedKey === draftKey ? 'Copied!' : `Copy ${activeDraft.channel} Draft`}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`${editedHeadline}\n\n${editedBody}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn outline no-underline"
            >
              <MessageCircle size={14} /> Send on WhatsApp
            </a>
            <button type="button" onClick={downloadAllSocialTxt} className="btn outline">
              <Download size={14} /> Download All 8 Platforms (.TXT)
            </button>
            {canScheduleSocial && (
              <button
                type="button"
                disabled={busyAction === 'schedule'}
                onClick={() => void scheduleToSocialStudio()}
                className="btn outline"
              >
                {busyAction === 'schedule' ? <CalendarClock size={14} /> : <Send size={14} />}
                {busyAction === 'schedule' ? 'Scheduling…' : 'Schedule in Social Studio'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
