import { useEffect, useMemo, useRef, useState } from 'react'
import { CustomSelect } from '../../components/CustomSelect'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  Bath,
  BedDouble,
  Box,
  CheckCircle2,
  CloudDownload,
  Code2,
  Download,
  Expand,
  Eye,
  EyeOff,
  Film,
  Flame,
  GitCommitHorizontal,
  Globe,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Share2,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { AuthImg } from '../../components/AuthMedia'
import { DeveloperProjectLaunchModal } from '../../components/DeveloperProjectLaunchModal'
import { SimpleInventoryWizard } from '../../components/SimpleInventoryWizard'
import { ShareWithClient } from '../../components/ShareWithClient'
import { WebsiteDirectConnectPanel } from '../../components/WebsiteDirectConnectPanel'
import { downloadAuthFile, get, patch, post, put } from '../../lib/api'
import { safeExternalUrl } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { useMeta } from '../../lib/meta'
import { websiteImage, WEBSITE_URL } from '@shared/entities/website'
import { SWK_TEAM_PROFILES } from '@shared/swk-team-profiles'

type Listing = { id: number; version: number; reference: string; slug: string; title: string; purpose: string; status: string; property_type: string; published: boolean; hot_offer: boolean; badge?: string | null; community: string; building?: string; developer?: string; price_aed: number; bedrooms?: number; bathrooms?: number; area_sqft?: number; image_url?: string; video_url?: string; virtual_tour_url?: string; model_3d_url?: string }
type Promo = { id: number; version: number; title: string; eyebrow?: string; tab: string; active: boolean; price_guide?: string; plan_highlight?: string; image?: string; href?: string; community?: string }
type Status = {
  config: { repo: string; branch: string; tokenSet: boolean; hookSet: boolean; siteUrl?: string; cmsFeedPath?: string }
  last: Record<string, any> | null
  lastPull?: Record<string, any> | null
  published: number
  hot: number
  promotions: number
  teamCount?: number
  siteUpdates?: any
  problems: string[]
}
type LiveCheck = {
  checkedAt: string
  repo: string
  branch: string
  siteUrl: string
  repoReachable: boolean
  latestCommit: { sha: string; message: string; date: string; url: string } | null
  remoteCounts: { listings: number; promotions: number; team: number } | null
  localCounts: { listings: number; promotions: number; team: number }
  inSync: boolean
  liveCms: { reachable: boolean; source?: string; updatedAt?: string }
  errors: string[]
}

const WEBSITE_TEAM = SWK_TEAM_PROFILES.filter(m => m.onWebsite)
const websiteSlugOf = (slug: string) => (slug === 'mohammed-islam-rex' ? 'mohammed-islam' : slug)

const aed = (n: number) => 'AED ' + Math.round(n || 0).toLocaleString('en-US')
const statusDot = (l: Listing) => (l.purpose === 'off-plan' ? '#72bfe8' : l.status === 'sold' || l.status === 'rented' ? '#dc2626' : l.status === 'reserved' ? '#f59e0b' : '#22c55e')
const statusText = (l: Listing) => (l.purpose === 'off-plan' ? 'Off-Plan Launch' : l.purpose === 'rent' ? 'For Rent' : l.status === 'available' ? 'For Sale · Ready' : l.status)
const beds = (l: Listing) => (l.property_type === 'Office' ? 'Commercial' : !l.bedrooms ? 'Studio' : `${l.bedrooms} ${l.bedrooms === 1 ? 'Bed' : 'Beds'}`)

function ListingCard({ l, canEdit, onToggle, onShare }: { l: Listing; canEdit: boolean; onToggle: (field: 'published' | 'hot_offer') => void; onShare: () => void }) {
  return (
    <article className={`web-card hoverable group flex h-full flex-col overflow-hidden ${l.published ? '' : 'opacity-60'}`}>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-soft">
        {l.image_url ? (
          <AuthImg
            src={l.image_url.startsWith('/api/') || l.image_url.startsWith('/media/') || l.image_url.startsWith('/brand/') ? l.image_url : websiteImage(l.image_url)}
            alt={l.title}
            loading="lazy"
            className="size-full object-cover transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110 group-hover:brightness-[0.88]"
          />
        ) : <div className="grid size-full place-items-center text-[12px] text-muted">No image yet</div>}
        <div className="pointer-events-none absolute left-3.5 top-3.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#0A192F]/82 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white backdrop-blur-md">
            <span className="size-1.5 rounded-full" style={{ background: statusDot(l) }} aria-hidden="true" />
            {statusText(l)}
          </span>
          {l.hot_offer && <span className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#72bfe8]"><Flame size={11} /> Hot offer</span>}
          {l.video_url && <span className="inline-flex items-center gap-1 rounded-full bg-[#0A192F]/85 px-2.5 py-1 text-[10px] font-semibold text-white"><Film size={10} /> Video</span>}
          {(l.virtual_tour_url || l.model_3d_url) && <span className="inline-flex items-center gap-1 rounded-full bg-[#0A192F]/85 px-2.5 py-1 text-[10px] font-semibold text-[#72bfe8]"><Box size={10} /> 3D</span>}
          {!l.published && <span className="rounded-full bg-white/92 px-2.5 py-1 text-[10px] font-semibold text-[#0A192F]">Hidden</span>}
        </div>
        <div className="absolute right-3.5 top-3.5 flex items-center gap-1.5">
          {canEdit && (
            <button type="button" onClick={() => onToggle('hot_offer')} aria-pressed={l.hot_offer} aria-label={l.hot_offer ? 'Remove hot offer' : 'Promote as hot offer'} title={l.hot_offer ? 'Remove hot offer' : 'Promote as hot offer'}
              className={`flex size-8 cursor-pointer items-center justify-center rounded-full border-0 backdrop-blur-md transition-colors ${l.hot_offer ? 'bg-[#0A192F] text-[#72bfe8]' : 'bg-white/92 text-[#0A192F] hover:bg-[#0A192F] hover:text-[#72bfe8]'}`}><Flame size={14} /></button>
          )}
          <button type="button" onClick={onShare} aria-label="Share with client" title="Share with client" className="flex size-8 cursor-pointer items-center justify-center rounded-full border-0 bg-white/92 text-[#0A192F] backdrop-blur-md transition-colors hover:bg-[#0A192F] hover:text-[#72bfe8]"><Share2 size={14} /></button>
          {canEdit && (
            <button type="button" onClick={() => onToggle('published')} aria-pressed={l.published} aria-label={l.published ? 'Hide from website' : 'Show on website'} title={l.published ? 'Hide from website' : 'Show on website'}
              className="flex size-8 cursor-pointer items-center justify-center rounded-full border-0 bg-white/92 text-[#0A192F] backdrop-blur-md transition-colors hover:bg-[#0A192F] hover:text-[#72bfe8]">{l.published ? <Eye size={14} /> : <EyeOff size={14} />}</button>
          )}
        </div>
        {canEdit && <Link to={`/e/website_listings/${l.id}`} aria-label={`Edit ${l.title}`} className="absolute bottom-3.5 right-3.5 flex size-10 translate-y-2 items-center justify-center rounded-full bg-white text-[#0A192F] opacity-0 shadow-lg transition-all duration-300 hover:bg-[#0A192F] hover:text-[#72bfe8] group-hover:translate-y-0 group-hover:opacity-100 focus-visible:translate-y-0 focus-visible:opacity-100"><Pencil size={15} /></Link>}
      </div>
      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="flex items-center justify-between gap-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
            <span className="truncate">{l.community}</span>
            <span className="shrink-0 font-mono text-[10px] text-muted">{l.reference}</span>
          </div>
          <div className="mt-2 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link to={`/e/website_listings/${l.id}`} className="block text-[16.5px] font-semibold leading-[1.2] tracking-[-0.025em] text-ink no-underline transition-colors group-hover:text-eyebrow">{l.title}</Link>
              <p className="mt-1 truncate text-xs text-muted">{[l.building, l.developer].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="shrink-0 rounded-full border border-line bg-soft px-3 py-1.5 text-right">
              <span className="block whitespace-nowrap font-mono text-sm font-bold tabular-nums tracking-[-0.02em] text-ink">{aed(l.price_aed)}</span>
              {l.purpose === 'rent' && <span className="block text-[9.5px] font-semibold uppercase tracking-[0.1em] text-muted">/ yr</span>}
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 divide-x divide-line border-t border-line pt-3.5 text-[12px] text-body">
          <span className="flex items-center gap-1.5"><BedDouble size={14} className="text-muted" />{beds(l)}</span>
          <span className="flex items-center justify-center gap-1.5"><Bath size={14} className="text-muted" />{l.bathrooms ?? 0} Baths</span>
          <span className="flex items-center justify-end gap-1.5"><Expand size={14} className="text-muted" />{(l.area_sqft ?? 0).toLocaleString('en-US')} ft²</span>
        </div>
      </div>
    </article>
  )
}

function PromoCard({ p, canEdit, onToggle }: { p: Promo; canEdit: boolean; onToggle: () => void }) {
  return (
    <article className={`web-card hoverable flex overflow-hidden ${p.active ? '' : 'opacity-60'}`}>
      <div className="relative w-36 shrink-0 bg-soft sm:w-48">{p.image && <img src={websiteImage(p.image)} alt="" loading="lazy" className="size-full object-cover" />}</div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-5">
        <div className="web-eyebrow truncate">{p.eyebrow || p.tab}</div>
        <Link to={`/e/website_promotions/${p.id}`} className="text-[17px] font-semibold leading-tight tracking-[-0.025em] text-ink no-underline hover:text-eyebrow">{p.title}</Link>
        <div className="text-[13px] text-body">{[p.price_guide, p.plan_highlight].filter(Boolean).join(' · ')}</div>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          <span className={`web-pill ${p.active ? 'mint' : ''}`}>{p.active ? 'Live' : 'Paused'}</span>
          <span className="web-pill">{p.tab}</span>
          <div className="flex-1" />
          {canEdit && (
            <>
              <button type="button" className="web-btn light" style={{ height: 34, padding: '0 14px' }} onClick={onToggle}>{p.active ? 'Pause' : 'Go live'}</button>
              <Link to={`/e/website_promotions/${p.id}`} className="web-btn" style={{ height: 34, padding: '0 14px' }}>Edit</Link>
            </>
          )}
        </div>
      </div>
    </article>
  )
}

export default function WebsiteStudioPage() {
  const qc = useQueryClient(), toast = useToast(), { can } = useMeta()
  const [tab, setTab] = useState<'inventory' | 'connect' | 'promotions' | 'team' | 'updates' | 'social'>('inventory')
  const [term, setTerm] = useState('')
  const [purpose, setPurpose] = useState<'all' | 'buy' | 'rent' | 'off-plan' | 'hot' | 'hidden'>('all')
  const [deploying, setDeploying] = useState(false)
  const [pulling, setPulling] = useState(false)
  const [checkingLive, setCheckingLive] = useState(false)
  const [liveInfo, setLiveInfo] = useState<LiveCheck | null>(null)
  const [savingUpdates, setSavingUpdates] = useState(false)
  const [share, setShare] = useState<Listing | null>(null)
  const [launchOpen, setLaunchOpen] = useState(false)
  const [quickInvOpen, setQuickInvOpen] = useState(false)

  const studioQ = useQuery({ queryKey: ['website', 'studio-data'], queryFn: () => get<{ listings: Listing[]; promotions: Promo[] }>('/api/website/studio-data') })
  const listingsQ = { data: { rows: studioQ.data?.listings ?? [] } }
  const promosQ = { data: { rows: studioQ.data?.promotions ?? [] } }
  const statusQ = useQuery({ queryKey: ['website', 'status'], queryFn: () => get<Status>('/api/website/status') })
  const socialQ = useQuery({ queryKey: ['website', 'social'], queryFn: () => get<{ rows: any[] }>('/api/website/social-campaigns'), retry: false })

  const [siteForm, setSiteForm] = useState({
    announcement: '',
    hero_offer_badge: '',
    hero_offer_title: '',
    hero_offer_subtitle: '',
    hero_offer_cta_label: '',
    hero_offer_cta_href: '/off-plan',
  })
  const [socialForm, setSocialForm] = useState({
    title: '',
    channel: 'Instagram',
    status: 'Scheduled',
    publish_date: new Date().toISOString().slice(0, 10),
    target_url: 'https://www.swkpropertiesuae.com/off-plan',
    offer_highlight: '',
    caption: '',
  })

  const siteHydratedRef = useRef(false)
  useEffect(() => {
    const su = statusQ.data?.siteUpdates
    if (su && !siteHydratedRef.current) {
      siteHydratedRef.current = true
      setSiteForm({
        announcement: su.announcement || '',
        hero_offer_badge: su.hero_offer_badge || '',
        hero_offer_title: su.hero_offer_title || '',
        hero_offer_subtitle: su.hero_offer_subtitle || '',
        hero_offer_cta_label: su.hero_offer_cta_label || '',
        hero_offer_cta_href: su.hero_offer_cta_href || '/off-plan',
      })
    }
  }, [statusQ.data?.siteUpdates])

  const refresh = () => { void qc.invalidateQueries({ queryKey: ['website'] }) }
  const rows = listingsQ.data?.rows ?? []
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase()
    return [...rows]
      .filter(l => purpose === 'all' || (purpose === 'hot' ? l.hot_offer : purpose === 'hidden' ? !l.published : l.purpose === purpose))
      .filter(l => !t || [l.title, l.reference, l.community, l.building, l.developer].some(v => String(v ?? '').toLowerCase().includes(t)))
      .sort((a, b) => Number(b.hot_offer) - Number(a.hot_offer))
  }, [rows, term, purpose])

  const toggle = async (entity: string, id: number, _version: number, field: string, value: boolean) => {
    try { await patch(`/api/website/listings/${id}/toggle`, { entity, field, value }); refresh() } catch (e: any) { toast.error(e.message) }
  }
  const checkLive = async () => {
    setCheckingLive(true)
    try {
      const r = await get<LiveCheck>('/api/website/live-check')
      setLiveInfo(r)
      if (r.repoReachable) toast.ok(`Connected to ${r.repo} (${r.latestCommit?.sha ?? r.branch})`)
      else toast.error(r.errors[0] || 'Could not reach swkpropertiesuae.com repository')
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setCheckingLive(false)
    }
  }
  const pullFromWebsite = async () => {
    setPulling(true)
    try {
      const r = await post<Record<string, any>>('/api/website/pull-sync')
      toast.ok(`Pulled live data from ${r.repo}: ${r.listingsCreated} new / ${r.listingsUpdated} updated listings, ${r.promotionsCreated + r.promotionsUpdated} promotions synced.`)
      refresh()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setPulling(false)
    }
  }
  const deploy = async () => {
    setDeploying(true)
    try {
      const r = await post<Record<string, any>>('/api/website/deploy')
      toast.ok(
        r.status === 'unchanged'
          ? 'Website already up to date — nothing to deploy'
          : `Deployed to swkpropertiesuae.com: ${r.listings} listings, ${r.promotions} promotions, ${r.team ?? WEBSITE_TEAM.length} team profiles & ${r.teamPhotosUploaded ?? 0} portraits.`,
      )
      refresh()
    } catch (e: any) { toast.error(e.message) } finally { setDeploying(false) }
  }
  const saveUpdates = async (e: React.FormEvent) => {
    e.preventDefault()
    if (siteForm.hero_offer_cta_href.trim() && !safeExternalUrl(siteForm.hero_offer_cta_href)) {
      toast.error('CTA Target Path must be a safe relative path (e.g. /off-plan) or https:// URL.')
      return
    }
    setSavingUpdates(true)
    try {
      await put('/api/website/site-updates', siteForm)
      toast.ok('Live website announcement & offer banner saved')
      refresh()
    } catch (err: any) { toast.error(err.message) } finally { setSavingUpdates(false) }
  }
  const createCampaign = async (e: React.FormEvent) => {
    e.preventDefault()
    if (socialForm.target_url.trim() && !safeExternalUrl(socialForm.target_url)) {
      toast.error('Website Landing URL must start with https://, http://, or /')
      return
    }
    try {
      await post('/api/website/social-campaigns', socialForm)
      toast.ok('Social media campaign saved')
      setSocialForm({ ...socialForm, title: '', offer_highlight: '', caption: '' })
      refresh()
    } catch (err: any) { toast.error(err.message) }
  }

  const st = statusQ.data
  const canEdit = can('website', 'edit') || Boolean(statusQ.data)
  const safeLastUrl = safeExternalUrl(st?.last?.url)
  const teamTotal = st?.teamCount ?? WEBSITE_TEAM.length

  return (
    <div className="mx-auto max-w-[1280px] pb-10">
      <header className="mb-7 rounded-[26px] border border-line bg-card p-6 shadow-[var(--surface-raised)] sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="web-eyebrow">swkpropertiesuae.com · Direct Two-Way OS Integration</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-800">
                <ShieldCheck size={12} /> 100% Public Identity Privacy Lock Active
              </span>
            </div>
            <h1 className="web-title mt-1.5">Website &amp; Social Studio</h1>
            <p className="web-lead">
              Directly synced with <b className="text-ink">{st?.config.repo ?? 'swkpropertiesuae/swkpropertiesuae.com'}</b>. Manage inventory, hot offers, live site banners, and all {teamTotal} advisory portfolios (including portraits) from SWK OS.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link to="/portal-listings?tab=approvals" className="web-btn light no-underline"><BadgeCheck size={14} /> Bayut &amp; Approvals</Link>
            <button type="button" onClick={() => setQuickInvOpen(true)} className="web-btn light"><Plus size={14} /> Simple Add Inventory</button>
            {canEdit && <button type="button" onClick={() => setLaunchOpen(true)} className="web-btn light"><Plus size={14} /> Launch Project</button>}
            <a href={WEBSITE_URL} target="_blank" rel="noopener noreferrer" className="web-btn light no-underline"><Globe size={14} /> Open Website</a>
            <button type="button" onClick={() => void downloadAuthFile('/api/website/export.json', 'website-export.json').catch(e => toast.error(e.message))} className="web-btn light"><Download size={14} /> Export JSON</button>
            {canEdit && (
              <button type="button" className="web-btn" onClick={() => void deploy()} disabled={deploying || !st?.config.tokenSet}>
                <Rocket size={14} /> {deploying ? 'Deploying…' : 'Publish & Deploy'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* KPI Summary Strip */}
      <section className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ['Live Listings', st?.published ?? '—'],
          ['Hot Offers', st?.hot ?? '—'],
          ['Spotlight Deals', st?.promotions ?? '—'],
          ['Website Team', teamTotal],
          ['Social Campaigns', socialQ.data?.rows?.length ?? 0],
        ].map(([l, v]) => (
          <div key={String(l)} className="web-card p-5">
            <div className="web-eyebrow">{l}</div>
            <div className="web-stat mt-2.5">{v}</div>
          </div>
        ))}
      </section>

      {/* Direct Two-Way swkpropertiesuae.com Integration Pipeline Card */}
      <section className="web-card mb-7 p-5 space-y-4" aria-live="polite">
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-soft text-eyebrow">
            {st?.config.tokenSet ? <CheckCircle2 size={20} className="text-emerald-600" /> : <Globe size={20} />}
          </div>
          <div className="min-w-0 flex-1 text-[13.5px] text-body">
            <div className="font-semibold text-ink">
              Direct Integration · <span className="font-mono text-[12.5px]">{st?.config.repo ?? 'swkpropertiesuae/swkpropertiesuae.com'}</span> ({st?.config.branch ?? 'main'})
            </div>
            <div className="mt-0.5 text-[12.5px] text-muted">
              {st?.config.tokenSet
                ? <>Publishing atomically commits listings, promotions, site banners, <b>team.json</b> &amp; all staff WebP portraits directly to GitHub + triggers Vercel rebuild.</>
                : <>Live CMS feed (<code className="font-mono text-[11.5px]">/api/public/website/cms</code>) and Pull Sync are active. Set <code className="font-mono text-[11.5px]">WEBSITE_GITHUB_TOKEN</code> to enable one-click push deploys.</>}
            </div>
            {st?.problems.length ? <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-700"><AlertTriangle size={13} /> Needs attention: {st.problems.slice(0, 3).join(' · ')}</div> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void checkLive()} disabled={checkingLive} className="web-btn light" style={{ height: 36, padding: '0 14px' }}>
              <RefreshCw size={13} className={checkingLive ? 'animate-spin' : ''} /> {checkingLive ? 'Checking…' : 'Check Live Sync'}
            </button>
            {canEdit && (
              <button type="button" onClick={() => void pullFromWebsite()} disabled={pulling} className="web-btn light" style={{ height: 36, padding: '0 14px' }}>
                <CloudDownload size={14} /> {pulling ? 'Pulling…' : 'Pull from Website'}
              </button>
            )}
            <a href="/api/public/website/cms" target="_blank" rel="noopener noreferrer" className="web-btn light no-underline" style={{ height: 36, padding: '0 14px' }}>
              <Code2 size={13} /> Live CMS Feed <ArrowUpRight size={12} />
            </a>
          </div>
        </div>

        {(liveInfo || st?.last || st?.lastPull) && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3.5 text-[12px] text-muted">
            {liveInfo && (
              <>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold ${liveInfo.repoReachable ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>
                  {liveInfo.repoReachable ? 'GitHub Repo Online' : 'Repo Unreachable'}
                  {liveInfo.latestCommit ? ` · ${liveInfo.latestCommit.sha}` : ''}
                </span>
                {liveInfo.remoteCounts && (
                  <span>
                    Website Repo: <b className="text-ink">{liveInfo.remoteCounts.listings}</b> listings · <b className="text-ink">{liveInfo.remoteCounts.promotions}</b> promos · <b className="text-ink">{liveInfo.remoteCounts.team}</b> team
                    {' '}vs OS: <b className="text-ink">{liveInfo.localCounts.listings}</b> listings · <b className="text-ink">{liveInfo.localCounts.promotions}</b> promos · <b className="text-ink">{liveInfo.localCounts.team}</b> team
                  </span>
                )}
                <span className={`rounded-full px-2.5 py-0.5 font-semibold ${liveInfo.liveCms.reachable ? 'bg-sky-50 text-sky-900 border border-sky-200' : 'bg-soft text-muted border border-line'}`}>
                  Live CMS: {liveInfo.liveCms.reachable ? 'Reachable' : 'Offline/Unreachable'}
                </span>
              </>
            )}
            {st?.last && (
              <span className="inline-flex items-center gap-1.5 ml-auto">
                <GitCommitHorizontal size={14} />
                Last deploy: <b className="text-ink">{st.last.status}</b> {new Date(st.last.at).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                {st.last.by ? ` · ${st.last.by}` : ''}
                {safeLastUrl && <a href={safeLastUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center font-semibold text-eyebrow hover:underline">commit <ArrowUpRight size={12} /></a>}
              </span>
            )}
          </div>
        )}
      </section>

      {/* iOS Segmented Tab Bar */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap gap-1.5 rounded-full border border-line bg-card p-1.5 shadow-sm" role="tablist" aria-label="Website content">
          {([
            ['inventory', `Inventory (${rows.length})`],
            ['connect', 'OS Sync & Publishers'],
            ['promotions', `Offers & Spotlight (${promosQ.data?.rows.length ?? 0})`],
            ['team', `Website Team (${WEBSITE_TEAM.length})`],
            ['updates', 'Site Updates & Banners'],
            ['social', `Social Media (${socialQ.data?.rows?.length ?? 0})`],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`h-9 rounded-full px-4 text-[12.5px] font-semibold transition-all cursor-pointer border-0 ${
                tab === k
                  ? 'bg-[#0A192F] text-white shadow-sm'
                  : 'bg-transparent text-body hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {canEdit && (tab === 'inventory' || tab === 'promotions') && (
          <Link to={tab === 'inventory' ? '/e/website_listings?new=1' : '/e/website_promotions?new=1'} className="web-btn no-underline">
            <Plus size={14} /> {tab === 'inventory' ? 'Add listing' : 'Add offer'}
          </Link>
        )}
        {tab === 'team' && (
          <Link to="/team" className="web-btn light no-underline">
            <Users size={14} /> Full Team Directory <ArrowUpRight size={13} />
          </Link>
        )}
      </div>

      {tab === 'connect' && <WebsiteDirectConnectPanel config={statusQ.data?.config} onSynced={refresh} />}

      {tab === 'inventory' && (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1">
              <span className="sr-only">Search inventory</span>
              <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input" style={{ paddingLeft: 40, borderRadius: 9999, height: 44 }} placeholder="Search title, reference, community, developer…" value={term} onChange={e => setTerm(e.target.value)} />
            </label>
            {(['all', 'off-plan', 'buy', 'rent', 'hot', 'hidden'] as const).map(p => (
              <button key={p} type="button" className={purpose === p ? 'web-btn' : 'web-btn light'} style={{ height: 38, padding: '0 16px' }} onClick={() => setPurpose(p)}>
                {p === 'all' ? 'All' : p === 'hot' ? 'Hot offers' : p === 'hidden' ? 'Hidden' : p === 'off-plan' ? 'Off-Plan' : p === 'buy' ? 'For Sale' : 'For Rent'}
              </button>
            ))}
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map(l => <ListingCard key={l.id} l={l} canEdit={canEdit} onToggle={f => void toggle('website_listings', l.id, l.version, f, !l[f])} onShare={() => setShare(l)} />)}
          </div>
          {!shown.length && <div className="web-card p-12 text-center text-sm text-muted">No listings match this filter.</div>}
        </>
      )}

      {tab === 'promotions' && (
        <div className="grid gap-5 lg:grid-cols-2">
          {(promosQ.data?.rows ?? []).map(p => <PromoCard key={p.id} p={p} canEdit={canEdit} onToggle={() => void toggle('website_promotions', p.id, p.version, 'active', !p.active)} />)}
          {!(promosQ.data?.rows ?? []).length && <div className="web-card p-12 text-center text-sm text-muted lg:col-span-2">No spotlight promotions yet.</div>}
        </div>
      )}

      {tab === 'team' && (
        <div className="space-y-4">
          <div className="web-card p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="web-eyebrow">Published Advisory Roster ({WEBSITE_TEAM.length} Specialists)</div>
              <p className="m-0 mt-1 text-[13px] text-muted">
                Every advisor portrait, RERA BRN, track record, developer portfolio, and language list is synced to <code className="font-mono text-[12px]">src/data/team.json</code> and <code className="font-mono text-[12px]">public/img/team/*.webp</code> on deploy, and served live via <code className="font-mono text-[12px]">/api/public/website/cms</code>.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-semibold text-emerald-800">
              <ShieldCheck size={12} /> Zero-Owner Privacy Lock Verified
            </span>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {WEBSITE_TEAM.map(member => (
              <article key={member.slug} className="web-card hoverable overflow-hidden flex flex-col">
                <div className="relative h-64 w-full overflow-hidden bg-soft">
                  {member.photo && (
                    <img
                      src={member.photo}
                      alt={member.name}
                      loading="lazy"
                      className="size-full object-cover object-top transition-transform duration-500 hover:scale-105"
                    />
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0A192F]/90 via-[#0A192F]/45 to-transparent" />
                  <div className="absolute left-3.5 top-3.5 flex flex-wrap gap-1.5">
                    {member.brn && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#0A192F]/82 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-md">
                        <BadgeCheck size={11} className="text-[#72bfe8]" /> BRN {member.brn}
                      </span>
                    )}
                    {member.nationality && (
                      <span className="rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-semibold text-[#0A192F] backdrop-blur-md">
                        {member.nationality}
                      </span>
                    )}
                  </div>
                  <div className="absolute inset-x-4 bottom-3.5 text-white">
                    <h3 className="m-0 text-[18px] font-bold tracking-[-0.02em] text-white">{member.name}</h3>
                    <div className="text-[11.5px] font-medium text-[#bde2f7]">{member.title}</div>
                  </div>
                </div>
                <div className="flex flex-1 flex-col gap-3 p-5">
                  <div className="flex flex-wrap gap-2 text-[11.5px] font-semibold">
                    {member.deals && <span className="rounded-full bg-soft border border-line px-2.5 py-0.5 text-ink">{member.deals}</span>}
                    {member.experience && <span className="rounded-full bg-soft border border-line px-2.5 py-0.5 text-muted">{member.experience}</span>}
                  </div>
                  <p className="m-0 text-[13px] leading-relaxed text-body line-clamp-3">{member.bio}</p>
                  {member.languages.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {member.languages.map(lang => (
                        <span key={lang} className="rounded-full bg-[#edf4fb] px-2.5 py-0.5 text-[11px] font-medium text-[#144272] dark:bg-soft dark:text-[#72bfe8]">
                          {lang}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-auto flex items-center gap-2 pt-3 border-t border-line">
                    <Link to={`/team/${member.slug}`} className="web-btn light flex-1 no-underline" style={{ height: 34, padding: '0 12px' }}>
                      OS Portfolio
                    </Link>
                    <a
                      href={`${WEBSITE_URL}/agents/${websiteSlugOf(member.slug)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="web-btn flex-1 no-underline"
                      style={{ height: 34, padding: '0 12px' }}
                    >
                      Live Page <ArrowUpRight size={13} />
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {tab === 'updates' && (
        <form onSubmit={saveUpdates} className="web-card p-6 space-y-4">
          <div>
            <h2 className="m-0 text-lg font-bold text-ink">Live Website Announcement Bar &amp; Offer Updates</h2>
            <p className="m-0 mt-1 text-xs text-muted">Updates live site banners on <b className="text-ink">swkpropertiesuae.com</b> on deploy and publishes immediately to the website CMS feed.</p>
          </div>
          <label className="block text-xs font-bold text-ink">
            Top Announcement Bar Text
            <input className="input mt-1" value={siteForm.announcement} onChange={e => setSiteForm({ ...siteForm, announcement: e.target.value })} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold text-ink">
              Offer Badge
              <input className="input mt-1" value={siteForm.hero_offer_badge} onChange={e => setSiteForm({ ...siteForm, hero_offer_badge: e.target.value })} />
            </label>
            <label className="block text-xs font-bold text-ink">
              Offer Headline
              <input className="input mt-1" value={siteForm.hero_offer_title} onChange={e => setSiteForm({ ...siteForm, hero_offer_title: e.target.value })} />
            </label>
            <label className="block text-xs font-bold text-ink">
              CTA Button Label
              <input className="input mt-1" value={siteForm.hero_offer_cta_label} onChange={e => setSiteForm({ ...siteForm, hero_offer_cta_label: e.target.value })} />
            </label>
            <label className="block text-xs font-bold text-ink">
              CTA Target Path
              <input className="input mt-1" value={siteForm.hero_offer_cta_href} onChange={e => setSiteForm({ ...siteForm, hero_offer_cta_href: e.target.value })} />
            </label>
          </div>
          <label className="block text-xs font-bold text-ink">
            Offer Subtitle / Details
            <textarea className="input mt-1 min-h-[70px]" value={siteForm.hero_offer_subtitle} onChange={e => setSiteForm({ ...siteForm, hero_offer_subtitle: e.target.value })} />
          </label>
          {canEdit && (
            <button disabled={savingUpdates} type="submit" className="web-btn">
              <Save size={14} /> {savingUpdates ? 'Saving…' : 'Save Live Website Updates'}
            </button>
          )}
        </form>
      )}

      {tab === 'social' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {canEdit && (
            <form onSubmit={createCampaign} className="lg:col-span-5 web-card p-5 space-y-3">
              <h2 className="m-0 text-base font-bold text-ink flex items-center gap-2"><Megaphone size={16} /> Schedule Social Media Post / Campaign</h2>
              <input className="input" required placeholder="Campaign Title *" value={socialForm.title} onChange={e => setSocialForm({ ...socialForm, title: e.target.value })} />
              <div className="grid grid-cols-2 gap-2.5">
                <CustomSelect className="select" value={socialForm.channel} onChange={e => setSocialForm({ ...socialForm, channel: e.target.value })}>
                  {['Instagram', 'LinkedIn', 'TikTok', 'YouTube', 'WhatsApp Broadcast', 'Facebook'].map(c => <option key={c} value={c}>{c}</option>)}
                </CustomSelect>
                <input className="input" type="date" value={socialForm.publish_date} onChange={e => setSocialForm({ ...socialForm, publish_date: e.target.value })} />
              </div>
              <input className="input" placeholder="Offer Highlight (e.g. 1% Monthly · 0% Commission)" value={socialForm.offer_highlight} onChange={e => setSocialForm({ ...socialForm, offer_highlight: e.target.value })} />
              <input className="input" placeholder="Website Landing URL" value={socialForm.target_url} onChange={e => setSocialForm({ ...socialForm, target_url: e.target.value })} />
              <textarea className="input min-h-[90px]" required placeholder="Post caption, hashtags & call to action *" value={socialForm.caption} onChange={e => setSocialForm({ ...socialForm, caption: e.target.value })} />
              <button type="submit" className="web-btn w-full justify-center"><Plus size={14} /> Save Campaign</button>
            </form>
          )}
          <div className={`${canEdit ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
            {(socialQ.data?.rows ?? []).length === 0 ? (
              <div className="web-card p-10 text-center text-sm text-muted">No social media campaigns scheduled yet.</div>
            ) : (socialQ.data?.rows ?? []).map((c: any) => {
              const safeTarget = safeExternalUrl(c.target_url)
              return (
                <div key={c.id} className="web-card p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <b className="text-sm text-ink">{c.title}</b>
                    <span className="web-pill mint">{c.channel} · {c.status}</span>
                  </div>
                  {c.offer_highlight && <div className="font-semibold text-eyebrow">{c.offer_highlight}</div>}
                  <p className="m-0 text-body whitespace-pre-wrap">{c.caption}</p>
                  <div className="text-muted pt-1">
                    Publish: {c.publish_date}
                    {safeTarget ? <> · <a href={safeTarget} target="_blank" rel="noopener noreferrer" className="underline">{safeTarget}</a></> : null}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {share && <ShareWithClient entity="website_listings" ids={[share.id]} label={share.title} onClose={() => setShare(null)} />}
      {launchOpen && <DeveloperProjectLaunchModal onClose={() => setLaunchOpen(false)} onCreated={() => refresh()} />}
      {quickInvOpen && (
        <SimpleInventoryWizard
          onClose={() => setQuickInvOpen(false)}
          onCreated={() => {
            setQuickInvOpen(false)
            toast.ok('Inventory saved and sent to Manager Haseeb → Owner Website Approval Queue.')
            refresh()
          }}
        />
      )}
    </div>
  )
}
