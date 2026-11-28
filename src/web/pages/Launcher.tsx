import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarCheck,
  GripVertical,
  LayoutDashboard,
  LineChart,
  MapPin,
  MessagesSquare,
  Navigation,
  Palette,
  PhoneCall,
  Pin,
  QrCode,
  Search,
  SlidersHorizontal,
  Star,
  Workflow,
  X,
} from 'lucide-react'
import { useMeta } from '../lib/meta'
import { get } from '../lib/api'
import { preloadRoute } from '../lib/prefetch'
import { useUiCustomization } from '../lib/uiCustomization'
import { launcherApps, recentItems, SWK_CORE_SUITE_KEYS, type LauncherApp } from '../swk/nav'
import { aed, num } from '../swk/ui'
import { isRestrictedStaffUser } from '@shared/swk-staff-access'
import { useSipClient } from '../lib/sipClient'
import {
  BracketLink,
  LiveStatusDot,
  SectionEyebrow,
  SWISS_EASE,
  SwissCarousel,
} from '../components/ui/SwissPrimitives'
import { LogoPresenceBadge } from '../components/ui/PremiumPrimitives'

let entrancePlayed = false

const PHOTOS = [
  'marina-sky-penthouse-1',
  'palm-garden-homes-1',
  'hills-estate-golf-mansion-1',
  'business-bay-executive-tower-2',
  'creek-harbour-waterside-townhouse-1',
  'jvc-boulevard-residences-2',
]
const photoFor = (id: number) => `/media/properties/${PHOTOS[Math.abs(id) % PHOTOS.length]}.webp`

function dubaiHour() {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', hour12: false }).format(new Date()))
}
function greeting() {
  const h = dubaiHour()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
const todayLabel = () =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

const CATEGORY_FILTERS: { id: string; label: string; keys: string[] }[] = [
  { id: 'all', label: 'All Apps', keys: [] },
  { id: 'core', label: 'Executive & CORE', keys: ['shabib_corner', 'command', 'dashboard', 'master_log'] },
  { id: 'deals', label: 'Sales, CRM & Mortgage', keys: ['pipeline', 'clients', 'mortgage_desk', 'sales', 'website'] },
  { id: 'finance', label: 'Vault, Finance & Legal', keys: ['vault', 'finance', 'compliance', 'admin'] },
  { id: 'field', label: 'Team, Field & AI', keys: ['team', 'field', 'attendance', 'ai_lab', 'tools', 'market_pulse', 'general'] },
]

const CORE_SUITE_META: Record<
  string,
  {
    brandName: string
    eyebrow: string
    tagline: string
    icon: typeof MessagesSquare
    ctaLabel: string
  }
> = {
  messages: {
    brandName: 'SWK Inside',
    eyebrow: 'Internal Messaging',
    tagline: 'Encrypted team channels, deal rooms, broadcasts & instant document share.',
    icon: MessagesSquare,
    ctaLabel: 'Open SWK Inside',
  },
  work: {
    brandName: 'SWK Work',
    eyebrow: 'Execution & Flows',
    tagline: 'Tasks, projects, team calendars, approvals & visual workflow automations.',
    icon: Workflow,
    ctaLabel: 'Open SWK Work',
  },
  phone: {
    brandName: 'SWK Phone',
    eyebrow: 'Voice & Privacy Vault',
    tagline: 'WebRTC SIP dialer, office directory & zero-leak Masked Vault calling.',
    icon: PhoneCall,
    ctaLabel: 'Open SWK Phone',
  },
}

/** Odoo / Zoho Enterprise App Tile with instant hover preload, Pin, Highlight Star & Drag-to-Reorder */
function AppCard({
  app,
  badge,
  pinned,
  highlighted,
  dragging,
  onTogglePin,
  onToggleHighlight,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  app: LauncherApp
  badge?: ReactNode
  pinned: boolean
  highlighted: boolean
  dragging: boolean
  onTogglePin: () => void
  onToggleHighlight: () => void
  onDragStart: (e: DragEvent) => void
  onDragOver: (e: DragEvent) => void
  onDrop: (e: DragEvent) => void
  onDragEnd: () => void
}) {
  const isOwnerApp = app.key === 'shabib_corner'
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group relative h-full rounded-[10px] transition-opacity ${dragging ? 'opacity-45' : ''}`}
    >
      <Link
        to={app.landing}
        draggable={false}
        title={app.blurb}
        onMouseEnter={() => preloadRoute(app.landing)}
        onFocus={() => preloadRoute(app.landing)}
        className={
          isOwnerApp
            ? `swk-gloss-black relative flex h-full items-center gap-3.5 overflow-hidden rounded-[10px] p-3.5 pr-12 no-underline transition-colors duration-150 ${highlighted ? 'swk-ui-highlighted' : ''}`
            : `relative flex h-full items-center gap-3.5 overflow-hidden rounded-[10px] border border-line bg-card p-3.5 pr-12 no-underline shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition-colors duration-150 hover:border-line-strong hover:bg-hover/45 ${highlighted ? 'swk-ui-highlighted' : ''}`
        }
      >
        <div
          className={`relative z-10 flex size-[42px] shrink-0 items-center justify-center rounded-[8px] border transition-colors duration-150 ${
            isOwnerApp
              ? 'border-white/15 bg-white/10 text-[#d4a752]'
              : 'border-line bg-soft text-ink group-hover:border-[#0f2a33] group-hover:bg-[#0f2a33] group-hover:text-[#d4a752]'
          }`}
        >
          <app.icon size={19} strokeWidth={1.8} />
        </div>

        <span className="relative z-10 flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-1.5">
            <span className={`truncate font-display text-[14.5px] font-semibold tracking-[-0.015em] ${isOwnerApp ? 'text-white' : 'text-ink'}`}>
              {app.label}
            </span>
            {highlighted && (
              <span className="inline-flex items-center gap-0.5 rounded bg-[#c89b3c] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-[#0f2a33]">
                <Star size={9} className="fill-current" /> Pin
              </span>
            )}
            {badge}
          </span>
          <span className={`line-clamp-1 text-[12px] ${isOwnerApp ? 'text-white/75' : 'text-muted'}`}>{app.blurb}</span>
          {app.items.length > 1 && (
            <span className={`mt-0.5 inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] ${isOwnerApp ? 'text-[#d4a752]' : 'text-[#166534]'}`}>
              <span className={`inline-block size-[4px] rounded-full ${isOwnerApp ? 'bg-[#d4a752]' : 'bg-[#166534]'}`} aria-hidden />
              {app.items.length} screens
            </span>
          )}
        </span>
      </Link>

      {/* Sibling Pin / Star / Drag Handle Controls (outside <a> for valid accessible HTML) */}
      <div className="absolute right-2 top-1/2 z-20 -translate-y-1/2 flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={onTogglePin}
          title={pinned ? `Unpin ${app.label}` : `Pin ${app.label} to Quick-Launch Bar`}
          aria-label={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`}
          className={`grid size-6 place-items-center rounded-md border transition-colors cursor-pointer ${
            pinned
              ? 'border-[#c89b3c] bg-[#c89b3c] text-[#0f2a33] opacity-100'
              : isOwnerApp
                ? 'border-white/20 bg-white/10 text-white/75 opacity-60 max-md:opacity-90 group-hover:opacity-100 hover:bg-[#c89b3c] hover:text-[#0f2a33]'
                : 'border-line bg-card text-muted opacity-0 max-md:opacity-90 group-hover:opacity-100 focus:opacity-100 hover:border-[#0f2a33] hover:bg-[#0f2a33] hover:text-white'
          }`}
        >
          <Pin size={11} />
        </button>
        <button
          type="button"
          onClick={onToggleHighlight}
          title={highlighted ? `Remove highlight on ${app.label}` : `Highlight ${app.label}`}
          aria-label={highlighted ? `Remove highlight on ${app.label}` : `Highlight ${app.label}`}
          className={`grid size-6 place-items-center rounded-md border transition-colors cursor-pointer ${
            highlighted
              ? 'border-[#0f2a33] bg-[#0f2a33] text-[#d4a752] opacity-100'
              : isOwnerApp
                ? 'border-white/20 bg-white/10 text-white/75 opacity-60 max-md:opacity-90 group-hover:opacity-100 hover:bg-[#c89b3c] hover:text-[#0f2a33]'
                : 'border-line bg-card text-muted opacity-0 max-md:opacity-90 group-hover:opacity-100 focus:opacity-100 hover:border-[#0f2a33] hover:bg-[#0f2a33] hover:text-white'
          }`}
        >
          <Star size={11} className={highlighted ? 'fill-current' : ''} />
        </button>
        <span
          aria-hidden="true"
          title="Drag card to reorder"
          className={`grid size-5 place-items-center rounded text-[10px] cursor-grab opacity-0 group-hover:opacity-60 ${
            isOwnerApp ? 'text-white' : 'text-muted'
          }`}
        >
          <GripVertical size={12} />
        </span>
      </div>
    </div>
  )
}

export function Launcher() {
  const { me, can } = useMeta()
  const uiCustom = useUiCustomization()
  const sipSnap = useSipClient()
  const nav = useNavigate()
  const reduce = useReducedMotion()
  const [animate] = useState(() => !entrancePlayed)
  const [dragAppKey, setDragAppKey] = useState<string | null>(null)
  useEffect(() => {
    entrancePlayed = true
  }, [])

  const [query, setQuery] = useState('')
  const [cat, setCat] = useState('all')
  const isStaff = Boolean(me?.id && !me?.party_id)
  const restricted = isRestrictedStaffUser(me)

  const apps = useMemo(() => launcherApps(can, me), [can, me])
  const coreSuiteApps = useMemo(() => {
    const order = ['messages', 'work', 'phone']
    return order
      .map(k => apps.find(a => a.key === k))
      .filter((a): a is LauncherApp => Boolean(a))
  }, [apps])
  const workspaceApps = useMemo(() => {
    const raw = apps.filter(a => !SWK_CORE_SUITE_KEYS.has(a.key))
    const customOrder = uiCustom.prefs.pinning.appOrder
    if (!customOrder.length) return raw
    const rank = new Map(customOrder.map((k, i) => [k, i]))
    return [...raw].sort((a, b) => {
      const ra = rank.has(a.key) ? rank.get(a.key)! : 999
      const rb = rank.has(b.key) ? rank.get(b.key)! : 999
      return ra - rb
    })
  }, [apps, uiCustom.prefs.pinning.appOrder])

  const handleReorderApp = (fromKey: string, toKey: string) => {
    if (!fromKey || !toKey || fromKey === toKey) return
    const keys = workspaceApps.map(a => a.key)
    const fromIdx = keys.indexOf(fromKey)
    const toIdx = keys.indexOf(toKey)
    if (fromIdx < 0 || toIdx < 0) return
    const next = [...keys]
    const [moved] = next.splice(fromIdx, 1)
    if (!moved) return
    next.splice(toIdx, 0, moved)
    uiCustom.setAppOrder(next)
  }
  const recents = useMemo(() => recentItems(can, 4, me), [can, me])
  const lastVisit = recents[0] ?? null

  const unread =
    useQuery({
      queryKey: ['chat-unread'],
      enabled: isStaff,
      queryFn: () => get<{ unread: number }>('/api/chat/unread'),
      refetchInterval: 30000,
    }).data?.unread ?? 0

  const dashQ = useQuery({
    queryKey: ['launcher-dash'],
    enabled: isStaff && !restricted,
    queryFn: () => get<any>('/api/dashboard'),
    staleTime: 60000,
  })
  const propsQ = useQuery({
    queryKey: ['launcher-props'],
    enabled: isStaff && !restricted && can('properties', 'view'),
    queryFn: () => get<any>('/api/e/properties', { pageSize: 8, sort: 'listed_date', dir: 'desc' }),
    staleTime: 60000,
  })

  const needle = query.trim().toLocaleLowerCase()
  const activeCat = CATEGORY_FILTERS.find(c => c.id === cat) ?? CATEGORY_FILTERS[0]!
  const shownApps = workspaceApps.filter(a => {
    const matchText = !needle || a.label.toLocaleLowerCase().includes(needle) || a.blurb.toLocaleLowerCase().includes(needle)
    const matchCat = Boolean(needle) || cat === 'all' || activeCat.keys.includes(a.key)
    return matchText && matchCat
  })
  const shownSuiteApps = coreSuiteApps.filter(a => {
    if (!needle) return true
    const meta = CORE_SUITE_META[a.key]
    return (
      a.label.toLocaleLowerCase().includes(needle) ||
      a.blurb.toLocaleLowerCase().includes(needle) ||
      (meta?.brandName.toLocaleLowerCase().includes(needle) ?? false) ||
      (meta?.tagline.toLocaleLowerCase().includes(needle) ?? false)
    )
  })
  const features = needle
    ? apps
        .flatMap(a => a.items.map(i => ({ ...i, app: a.label })))
        .filter(i => i.label.toLocaleLowerCase().includes(needle) || (i.desc ?? '').toLocaleLowerCase().includes(needle))
    : []

  const firstName = (me?.name || '').split(' ')[0]
  const openFirst = () => {
    const target = features[0]?.to ?? shownApps[0]?.landing ?? shownSuiteApps[0]?.landing
    if (target) nav(target)
  }

  const kpis = dashQ.data?.kpis ?? {}
  const leadCount = Number(kpis.leads_today ?? 0)
  const viewingCount = Number(kpis.viewings_week ?? 0)
  const offerCount = Number(kpis.offers_pending ?? 0)
  const listings: any[] = propsQ.data?.rows ?? []

  const container = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.015, delayChildren: 0.01 } } }
  const rise = { hidden: reduce ? { opacity: 0 } : { opacity: 0, y: 6 }, show: { opacity: 1, y: 0, transition: { duration: 0.2, ease: SWISS_EASE } } }

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 pb-10">
      {/* ============================================================ 1. ENTERPRISE WORKSPACE HEADER & LIVE OPERATIONS */}
      <motion.section
        className="grid gap-4 lg:grid-cols-12 items-stretch"
        initial={animate ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: SWISS_EASE }}
      >
        {/* Left 8 Cols: Clean Greeting, Search & Category Filter Deck */}
        <div className="lg:col-span-8 flex flex-col justify-between gap-4 rounded-[10px] border border-line bg-card p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.05)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <LogoPresenceBadge subtitle={todayLabel()} />
              </div>
              <h1 className="mt-3 m-0 font-display text-[24px] sm:text-[30px] font-semibold tracking-[-0.03em] text-ink leading-[1.1]">
                {greeting()}
                {firstName ? `, ${firstName}` : ''}
              </h1>
              <p className="mt-1.5 mb-0 text-[13.5px] text-muted leading-relaxed">
                Select an operating module, filter workflows, or return directly to your last active screen.
              </p>
            </div>

            {/* Resume Last Visited Card */}
            <div className="flex items-center gap-3 rounded-[8px] border border-line bg-soft px-3.5 py-2.5 shrink-0 max-w-full">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[7px] bg-[#0f2a33] text-[#d4a752]">
                {lastVisit ? <lastVisit.icon size={16} /> : <LayoutDashboard size={16} />}
              </span>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  {lastVisit ? 'Resume Last Screen' : 'Quick Start'}
                </div>
                {lastVisit ? (
                  <Link
                    to={lastVisit.to}
                    onMouseEnter={() => preloadRoute(lastVisit.to)}
                    className="block truncate text-[13px] font-semibold text-ink no-underline hover:text-[#8a621c] max-w-[180px]"
                  >
                    {lastVisit.label}
                  </Link>
                ) : (
                  <Link
                    to={restricted ? '/my-deals' : '/dashboard'}
                    onMouseEnter={() => preloadRoute(restricted ? '/my-deals' : '/dashboard')}
                    className="block truncate text-[13px] font-semibold text-ink no-underline hover:text-[#8a621c]"
                  >
                    {restricted ? 'My Assigned Deals' : 'Executive Dashboard'}
                  </Link>
                )}
              </div>
              <Link
                to={lastVisit ? lastVisit.to : restricted ? '/my-deals' : '/dashboard'}
                onMouseEnter={() => preloadRoute(lastVisit ? lastVisit.to : restricted ? '/my-deals' : '/dashboard')}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] bg-[#0f2a33] text-white no-underline transition-colors hover:bg-[#163a45]"
                aria-label={lastVisit ? `Resume ${lastVisit.label}` : 'Open primary desk'}
              >
                <ArrowRight size={13} />
              </Link>
            </div>
          </div>

          {/* Search Bar & Category Filter Tabs */}
          <div className="space-y-3 pt-1">
            <form className="relative flex items-center gap-2" role="search" onSubmit={e => { e.preventDefault(); openFirst() }}>
              <div className="relative flex-1 min-w-0">
                <Search size={16} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Escape') setQuery('') }}
                  placeholder="Search apps, workflows, leases, deals or pages…"
                  aria-label="Search apps and features"
                  autoComplete="off"
                  className="h-10 w-full rounded-[7px] border border-line-strong bg-card pl-10 pr-10 text-[13.5px] text-ink outline-none no-focus-outline transition-colors placeholder:text-muted focus:border-[#0f2a33]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded bg-soft text-ink hover:bg-[#0f2a33] hover:text-white cursor-pointer border-0"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <Link
                to="/utilities/search"
                title="Advanced Unified Search"
                className="flex size-10 shrink-0 items-center justify-center rounded-[7px] border border-line-strong bg-card text-ink no-underline transition-colors hover:border-[#0f2a33] hover:bg-[#0f2a33] hover:text-white"
              >
                <SlidersHorizontal size={16} />
              </Link>
            </form>

            <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
              {CATEGORY_FILTERS.map(c => {
                const active = cat === c.id && !needle
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => { setQuery(''); setCat(c.id) }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-[12px] font-semibold border cursor-pointer transition-colors ${
                      active
                        ? 'border-[#0f2a33] bg-[#0f2a33] text-white'
                        : 'border-line bg-soft text-body hover:border-line-strong hover:text-ink'
                    }`}
                  >
                    <span>{c.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Matte Deep Petrol Daily Operations Summary (Real Live Figures Only) */}
        <div className="lg:col-span-4 rounded-[10px] border border-[#1e424f] bg-[#0f2a33] p-5 text-white flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.08)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d4a752]">
                <LiveStatusDot onDark /> Live Operations
              </div>
              <h2 className="m-0 mt-1 font-display text-[18px] font-semibold tracking-[-0.02em] text-white">
                Daily Brokerage Pulse
              </h2>
            </div>
            <Link
              to={restricted ? '/reception-qr' : '/dashboard'}
              onMouseEnter={() => preloadRoute(restricted ? '/reception-qr' : '/dashboard')}
              className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#c89b3c] px-3 py-1.5 text-[11.5px] font-semibold text-[#0f2a33] no-underline transition-colors hover:bg-[#d4a752]"
            >
              {restricted ? 'Check-In' : 'Dashboard'} <ArrowRight size={12} />
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {restricted ? (
              <>
                <div className="rounded-[7px] border border-white/12 bg-white/[0.05] p-3">
                  <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-white/70">Unread</div>
                  <div className="mt-1 font-mono text-[22px] font-semibold text-[#d4a752] tabular-nums leading-none">{unread}</div>
                </div>
                <div className="rounded-[7px] border border-white/12 bg-white/[0.05] p-3">
                  <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-white/70">Apps</div>
                  <div className="mt-1 font-mono text-[22px] font-semibold text-white tabular-nums leading-none">{apps.length}</div>
                </div>
                <div className="rounded-[7px] border border-white/12 bg-white/[0.05] p-3">
                  <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-white/70">Zone</div>
                  <div className="mt-1.5 font-mono text-[14px] font-semibold text-white leading-none">GST +4</div>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-[7px] border border-white/12 bg-white/[0.05] p-3">
                  <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-white/70">Leads Today</div>
                  <div className="mt-1 font-mono text-[22px] font-semibold text-[#d4a752] tabular-nums leading-none">{leadCount}</div>
                </div>
                <div className="rounded-[7px] border border-white/12 bg-white/[0.05] p-3">
                  <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-white/70">Viewings 7d</div>
                  <div className="mt-1 font-mono text-[22px] font-semibold text-white tabular-nums leading-none">{viewingCount}</div>
                </div>
                <div className="rounded-[7px] border border-white/12 bg-white/[0.05] p-3">
                  <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-white/70">Offers</div>
                  <div className="mt-1 font-mono text-[22px] font-semibold text-white tabular-nums leading-none">{offerCount}</div>
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 pt-3 border-t border-white/12">
            <Link to="/reception-qr" className="inline-flex items-center gap-1.5 rounded-[6px] border border-white/15 bg-white/[0.07] px-2.5 py-1.5 text-[11.5px] font-medium text-white no-underline transition-colors hover:bg-white/15">
              <QrCode size={12} /> QR Check-In
            </Link>
            <Link to="/chat" className="inline-flex items-center gap-1.5 rounded-[6px] border border-white/15 bg-white/[0.07] px-2.5 py-1.5 text-[11.5px] font-medium text-white no-underline transition-colors hover:bg-white/15">
              <MessagesSquare size={12} /> Inside {unread > 0 ? `(${unread})` : ''}
            </Link>
            <Link to="/mobile-apps" onMouseEnter={() => preloadRoute('/mobile-apps')} className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#c89b3c]/40 bg-[#c89b3c]/15 px-2.5 py-1.5 text-[11.5px] font-medium text-[#d4a752] no-underline transition-colors hover:bg-[#c89b3c] hover:text-[#0f2a33]">
              <Navigation size={12} /> Mobile Apps
            </Link>
            <button
              type="button"
              onClick={uiCustom.openDrawer}
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-white/15 bg-white/[0.07] px-2.5 py-1.5 text-[11.5px] font-medium text-white cursor-pointer transition-colors hover:bg-white/15"
            >
              <Palette size={12} /> Customise UI
            </button>
          </div>
        </div>
      </motion.section>

      {/* ============================================================ 2. SEARCH MATCHING WORKFLOW PAGES */}
      {features.length > 0 && (
        <section aria-label="Matching pages" className="rounded-[10px] border border-line bg-card p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05)]">
          <div className="px-2 pt-1 pb-2.5">
            <SectionEyebrow>Matching Workflow Pages ({features.length})</SectionEyebrow>
          </div>
          <ul className="m-0 list-none p-0 grid gap-1.5 sm:grid-cols-2">
            {features.map(f => (
              <li key={f.to}>
                <Link to={f.to} className="group flex items-center gap-3 rounded-[8px] border border-transparent px-3 py-2 no-underline hover:border-line hover:bg-hover transition-colors">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-[7px] bg-[#0f2a33] text-[#d4a752]">
                    <f.icon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block text-[13.5px] font-semibold text-ink truncate">{f.label}</b>
                    <small className="block text-[12px] text-muted truncate">{f.desc ?? f.app}</small>
                  </span>
                  <span className="rounded border border-line bg-soft px-2 py-0.5 text-[10.5px] font-medium text-body shrink-0">
                    {f.app}
                  </span>
                  <ArrowUpRight size={14} className="text-muted group-hover:text-ink shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ============================================================ 2B. PINNED SHORTCUTS STRIP */}
      {!needle && uiCustom.prefs.pinning.pinnedItems.length > 0 && uiCustom.prefs.pinning.dockPosition === 'hidden' && (
        <section aria-label="Pinned shortcuts" className="rounded-[10px] border border-line bg-card px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.05)] flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8a621c] mr-1">
            <Pin size={12} /> Pinned
          </span>
          {uiCustom.prefs.pinning.pinnedItems.map(item => (
            <Link
              key={item.id}
              to={item.to}
              onMouseEnter={() => preloadRoute(item.to)}
              style={item.accentColor ? { borderColor: item.accentColor } : undefined}
              className={`inline-flex items-center gap-1.5 rounded-[6px] border border-line bg-soft px-2.5 py-1 text-xs font-medium text-ink no-underline hover:border-[#0f2a33] ${
                item.highlighted ? 'swk-ui-highlighted' : ''
              }`}
            >
              {item.highlighted && <Star size={11} className="fill-[#c89b3c] text-[#c89b3c]" />}
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={uiCustom.openDrawer}
            className="ml-auto inline-flex items-center gap-1 rounded-[6px] border border-line bg-card px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink cursor-pointer"
          >
            <Palette size={11} /> Manage Pins
          </button>
        </section>
      )}

      {/* ============================================================ 3. SWK WORKSPACE APPS DIRECTORY (PRIMARY ODOO/ZOHO LAUNCHPAD) */}
      {shownApps.length > 0 && (
        <div>
          <div className="flex flex-wrap items-end justify-between gap-2 mb-3.5">
            <div>
              <SectionEyebrow>Operating Modules</SectionEyebrow>
              <h2 className="m-0 mt-1 text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] text-ink">
                {cat === 'all' || needle ? 'SWK Workspace Apps' : activeCat.label}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden md:inline-flex items-center gap-1 text-[11.5px] text-muted">
                <GripVertical size={12} /> Drag tiles to reorder · Hover to Pin
              </span>
              <span className="shrink-0 whitespace-nowrap rounded-[6px] border border-line bg-card px-2.5 py-1 font-mono text-[11px] font-medium text-body">
                {shownApps.length} {shownApps.length === 1 ? 'module' : 'modules'}
              </span>
            </div>
          </div>

          {/* Exact `section[aria-label="Apps"]` contract preserved for CI */}
          <motion.section
            aria-label="Apps"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
            variants={container}
            initial={animate || needle ? 'hidden' : false}
            animate="show"
            key={`${needle ? 'f' : 'all'}-${cat}`}
          >
            {shownApps.map(a => (
              <motion.div key={a.key} variants={rise} className="h-full">
                <AppCard
                  app={a}
                  pinned={uiCustom.isPinned(a.landing)}
                  highlighted={uiCustom.prefs.pinning.highlightedAppKeys.includes(a.key)}
                  dragging={dragAppKey === a.key}
                  onTogglePin={() =>
                    uiCustom.togglePinItem({
                      id: a.landing,
                      label: a.label,
                      to: a.landing,
                      highlighted: false,
                    })
                  }
                  onToggleHighlight={() => uiCustom.toggleAppHighlight(a.key)}
                  onDragStart={e => {
                    setDragAppKey(a.key)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', a.key)
                  }}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => {
                    e.preventDefault()
                    const fromKey = dragAppKey || e.dataTransfer.getData('text/plain')
                    handleReorderApp(fromKey, a.key)
                    setDragAppKey(null)
                  }}
                  onDragEnd={() => setDragAppKey(null)}
                  badge={
                    a.key === 'shabib_corner' ? (
                      <span className="rounded bg-[#c89b3c] px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#0f2a33]">
                        Owner
                      </span>
                    ) : a.key === 'messages' && unread > 0 ? (
                      <span
                        className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#9f1239] px-1.5 text-[10px] font-bold text-white"
                        aria-label={`${unread} unread messages`}
                      >
                        {unread > 99 ? '99+' : unread}
                      </span>
                    ) : undefined
                  }
                />
              </motion.div>
            ))}
          </motion.section>
        </div>
      )}

      {/* ============================================================ 4. FEATURED DUBAI PORTFOLIO */}
      {!needle && listings.length > 0 && (
        <section aria-label="Featured inventory">
          <div className="flex flex-wrap items-end justify-between gap-3 mb-3.5">
            <div>
              <SectionEyebrow>Verified Dubai Portfolio</SectionEyebrow>
              <h2 className="m-0 mt-1 text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] text-ink">
                Featured Inventory <span className="text-muted font-normal">({listings.length})</span>
              </h2>
            </div>
            <BracketLink to="/e/properties" variant="light" size="sm">
              All Inventory <ArrowRight size={12} />
            </BracketLink>
          </div>

          <SwissCarousel ariaLabel="Featured inventory carousel" hint="DRAG OR CLICK ARROWS">
            {listings.slice(0, 8).map((p: any) => (
              <div
                key={p.id}
                className="w-[82vw] max-w-[310px] sm:w-[320px] sm:max-w-none shrink-0 snap-start"
              >
                <Link
                  to={`/e/properties/${p.id}`}
                  className="group relative flex h-[304px] w-full flex-col overflow-hidden rounded-[10px] border border-line bg-card shadow-[0_1px_2px_rgba(15,23,42,0.05)] no-underline transition-colors hover:border-line-strong"
                >
                  <div className="relative h-[54%] w-full overflow-hidden bg-soft">
                    <div
                      className="h-full w-full bg-cover bg-center transition-transform duration-500 ease-out group-hover:scale-103"
                      style={{ backgroundImage: `url(${photoFor(p.id)})` }}
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0f2a33]/50 via-transparent to-transparent" />
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-[5px] bg-[#0f2a33]/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-white">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#d4a752]" aria-hidden />
                        {p.is_off_plan ? 'Off-Plan' : 'Ready'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[5px] bg-white/95 px-2 py-0.5 text-[10.5px] font-medium text-[#0f2a33]">
                        {p.bedrooms ? `${p.bedrooms} BR` : 'Studio'} · {num(p.area_sqft)} sf
                        {p.rera_permit_no && <BadgeCheck size={12} className="text-[#166534]" />}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#166534] truncate">
                        <MapPin size={11} className="shrink-0" />
                        <span className="truncate">{p.address || p.property_type || 'Dubai, UAE'}</span>
                      </div>
                      <h3 className="m-0 mt-1 text-[15px] font-semibold leading-snug tracking-[-0.015em] text-ink line-clamp-1">
                        {p.title}
                      </h3>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-line">
                      <div className="font-mono text-[14.5px] font-semibold text-ink tabular-nums">
                        {p.price ? aed(p.price, { compact: true }) : p.rent_annual ? `${aed(p.rent_annual, { compact: true })}/yr` : 'On request'}
                      </div>
                      <span
                        aria-hidden
                        className="inline-flex size-7 items-center justify-center rounded-[6px] border border-line bg-soft text-ink transition-colors group-hover:border-[#0f2a33] group-hover:bg-[#0f2a33] group-hover:text-white"
                      >
                        <ArrowRight size={13} />
                      </span>
                    </div>
                  </div>
                </Link>
              </div>
            ))}
          </SwissCarousel>
        </section>
      )}

      {/* ============================================================ 5. RESTRICTED STAFF QUICK STRIP */}
      {!needle && restricted && (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {[
            { to: '/reception-qr', icon: QrCode, title: 'Office QR Check-In', sub: 'Daily office attendance scan' },
            { to: '/field-duty', icon: CalendarCheck, title: 'Field Duty GPS', sub: 'Start property viewing tracking' },
            { to: '/market', icon: LineChart, title: 'Dubai Market Pulse', sub: 'Live PSF prices & rental yields' },
          ].map(card => (
            <Link
              key={card.to}
              to={card.to}
              className="group rounded-[10px] border border-line bg-card p-4 no-underline shadow-[0_1px_2px_rgba(15,23,42,0.05)] flex items-center gap-3.5 transition-colors hover:border-line-strong hover:bg-hover/40"
            >
              <span className="size-10 rounded-[8px] bg-[#0f2a33] text-[#d4a752] grid place-items-center shrink-0">
                <card.icon size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <b className="block text-[14.5px] font-semibold tracking-[-0.015em] text-ink">{card.title}</b>
                <span className="text-[12px] text-muted">{card.sub}</span>
              </div>
              <ArrowUpRight size={15} className="text-muted group-hover:text-ink shrink-0" />
            </Link>
          ))}
        </section>
      )}

      {/* ============================================================ 6. SWK CORE SUITE */}
      {shownSuiteApps.length > 0 && (
        <section
          aria-label="SWK Core Suite"
          className="rounded-[10px] border border-line bg-card p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
        >
          <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
            <div>
              <SectionEyebrow>Communications &amp; Productivity</SectionEyebrow>
              <h2 className="m-0 mt-1 text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] text-ink">
                SWK Inside · SWK Work · SWK Phone
              </h2>
            </div>
            <span className="inline-flex items-center gap-2 rounded-[6px] border border-line bg-soft px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink">
              <LiveStatusDot /> Dedicated SWK Suite
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {shownSuiteApps.map(app => {
              const meta = CORE_SUITE_META[app.key]
              if (!meta) return null
              const SuiteIcon = meta.icon
              const suiteHighlighted = uiCustom.prefs.pinning.highlightedAppKeys.includes(app.key)
              const statusText =
                app.key === 'messages'
                  ? unread > 0
                    ? `${unread} unread message${unread === 1 ? '' : 's'}`
                    : 'Encrypted Team Messenger'
                  : app.key === 'work'
                    ? Number(kpis.my_tasks ?? 0) > 0
                      ? `${kpis.my_tasks} open task${Number(kpis.my_tasks) === 1 ? '' : 's'}`
                      : `${app.items.length} execution tools`
                    : sipSnap.configured
                      ? `Ext ${sipSnap.extensionNo} · ${sipSnap.registration === 'registered' ? 'Online' : 'Ready'}`
                      : 'WebRTC SIP & Masked Vault'
              return (
                <Link
                  key={app.key}
                  to={app.landing}
                  className={`group relative flex flex-col justify-between gap-4 overflow-hidden rounded-[9px] border border-line bg-soft/45 p-4 no-underline transition-colors hover:border-line-strong hover:bg-card ${
                    suiteHighlighted ? 'swk-ui-highlighted' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-[8px] bg-[#0f2a33] text-[#d4a752]">
                      <SuiteIcon size={18} strokeWidth={1.75} />
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#bbf7d0] bg-[#f0fdf4] px-2 py-0.5 text-[10.5px] font-semibold text-[#166534]">
                      {app.key === 'messages' && unread > 0 && <span className="size-1.5 rounded-full bg-[#166534]" />}
                      {statusText}
                    </span>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                      {meta.eyebrow}
                    </div>
                    <h3 className="m-0 mt-1 text-[16.5px] font-semibold tracking-[-0.02em] text-ink">
                      {meta.brandName}
                    </h3>
                    <p className="m-0 mt-1 text-[12.5px] leading-relaxed text-body">
                      {meta.tagline}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-line flex items-center justify-between text-[12px] font-semibold text-ink">
                    <span>{meta.ctaLabel}</span>
                    <span className="inline-flex size-7 items-center justify-center rounded-[6px] border border-line bg-card text-ink transition-colors group-hover:border-[#0f2a33] group-hover:bg-[#0f2a33] group-hover:text-white">
                      <ArrowRight size={13} />
                    </span>
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {/* ============================================================ 7. EMPTY SEARCH STATE */}
      {needle && !shownApps.length && !shownSuiteApps.length && !features.length && (
        <div className="rounded-[10px] border border-line bg-card p-9 text-center shadow-[0_1px_2px_rgba(15,23,42,0.05)]">
          <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-[8px] bg-[#0f2a33] text-[#d4a752]">
            <Building2 size={19} />
          </div>
          <b className="text-[15.5px] font-semibold text-ink">No app or page matches “{query.trim()}”</b>
          <p className="mt-1 text-[13px] text-muted">Try a simpler word, or press Ctrl + K to search properties, leads, and deals.</p>
          <button type="button" className="btn outline mt-3" onClick={() => setQuery('')}>
            Clear search
          </button>
        </div>
      )}
    </div>
  )
}
