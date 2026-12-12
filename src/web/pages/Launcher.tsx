import { useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  GripVertical,
  HelpCircle,
  KanbanSquare,
  Landmark,
  Layers,
  LayoutDashboard,
  MessagesSquare,
  Palette,
  Pin,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  StickyNote,
  Table,
  Target,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { HomeBoard, HomeTeam } from '../components/HomeBoard'
import { HomeExpenseSheet } from '../components/HomeExpenseSheet'
import { HomeNotificationsCard } from '../components/HomeNotificationsCard'
import { MobileAppHomeCard } from '../components/MobileAppHomeCard'
import { MyWarningsBanner } from './swk/MyWarningsPage'
import { SovereignWelcomeBanner, type WelcomeMetricPill } from '../components/os/SovereignWelcomeBanner'
import { ownerDecisionLink, ownerDecisionSummary, type OwnerDecisionCounts } from '@/lib/ownerDecisions'
import { useMeta } from '../lib/meta'
import { get, post } from '../lib/api'
import { useToast } from '../lib/toast'
import { preloadRoute } from '../lib/prefetch'
import { useUiCustomization } from '../lib/uiCustomization'
import { LAUNCHER_CATEGORIES, launcherApps, recentItems, type LauncherApp } from '../swk/nav'
import { isRestrictedStaffUser, isOwnerSwkUser, isIndependentExecutiveUser, canUseSalesDesk } from '@shared/swk-staff-access'
import { useNavLayout } from '@/lib/navLayout'
import { TOGGLE_SWK_PAGE_EDIT } from '../components/PageSectionEditor'
import { Modal } from '../ui/kit'
import { toggleGuideMode, useGuideMode, type RoleProfile } from '../lib/guide'

function dubaiHour() {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', hour12: false }).format(new Date()))
}
function greeting() {
  const h = dubaiHour()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

const CUSTOM_ICON_MAP: Record<string, LucideIcon> = {
  Layers,
  Crown,
  FileSpreadsheet,
  Table,
  BarChart3,
  Globe,
  Building2,
  Briefcase,
  KanbanSquare,
  Target,
  Landmark,
  StickyNote,
}

type ModuleTone = 'navy' | 'gold' | 'emerald' | 'slate' | 'rose' | 'violet'

const TONE_OPTIONS: Array<{ value: ModuleTone; label: string }> = [
  { value: 'emerald', label: 'Sovereign Emerald' },
  { value: 'gold', label: 'Champagne Gold' },
  { value: 'navy', label: 'Midnight Banking Navy' },
  { value: 'slate', label: 'Executive Slate' },
  { value: 'rose', label: 'Alert Crimson' },
  { value: 'violet', label: 'Executive Plum' },
]

interface CustomModuleDef {
  key: string
  slug: string
  label: string
  blurb: string
  tone: ModuleTone
  iconName: string
  ownerOnly: boolean
}

interface CustomModulesStore {
  eyebrow: string
  heading: string
  modules: CustomModuleDef[]
  overrides: Record<string, { label?: string; blurb?: string; tone?: ModuleTone; hidden?: boolean }>
  order: string[]
}

const EMPTY_MOD_STORE: CustomModulesStore = {
  eyebrow: 'Sections',
  heading: 'All sections',
  modules: [],
  overrides: {},
  order: [],
}

type DisplayApp = Omit<LauncherApp, 'tone'> & {
  tone?: ModuleTone
  isCustom?: boolean
  isHidden?: boolean
  ownerOnly?: boolean
  customDef?: CustomModuleDef
}

function getStartHereButtons(role: RoleProfile, isOwner: boolean, salesDesk = false) {
  if (isOwner || role === 'owner') {
    return [
      { step: '01', title: 'Owner Decisions', sub: 'Approvals, seals & withdrawals', to: '/decisions' },
      { step: '02', title: 'Live Monitor & Dashboard', sub: 'Green Ongoing & Red Lost alerts', to: '/dashboard' },
      { step: '03', title: '12-Stage Deals Board', sub: 'Off-Plan, Secondary & Leasing', to: '/pipeline' },
      { step: '04', title: 'Shabib’s Corner', sub: 'Private vault, closings & VAT', to: '/shabibs-corner' },
    ]
  }
  if (role === 'manager' || role === 'admin') {
    return [
      { step: '01', title: 'Cold Calling & Follow-Ups', sub: 'Call sheet, remarks & Ref #', to: '/cold-calling' },
      { step: '02', title: 'CRM & Permanent Ref #', sub: 'Leads, Green Ongoing & Lost', to: '/crm' },
      { step: '03', title: '12-Stage Deals Board', sub: 'Deal Desk, Form F & DLD flow', to: '/pipeline' },
      { step: '04', title: 'Team Today Command', sub: 'Attendance, viewings & field GPS', to: '/command-center' },
    ]
  }
  if (role === 'independent') {
    return [
      { step: '01', title: 'Cold Calling & Follow-Ups', sub: 'Call sheet, remarks & Ref #', to: '/cold-calling' },
      { step: '02', title: 'CRM & Permanent Ref #', sub: 'Leads, contacts, WhatsApp & email', to: '/crm' },
      { step: '03', title: '12-Stage Deals Board', sub: 'Off-Plan, Secondary & Leasing deals', to: '/pipeline' },
      { step: '04', title: 'Off-Plan & Properties', sub: 'Launches, listings, portals & matching', to: '/offplan' },
    ]
  }
  if (role === 'hr') {
    return [
      { step: '01', title: 'Team Directory & HR', sub: 'SWK staff roster & profiles', to: '/team' },
      { step: '02', title: 'Attendance & QR Check-In', sub: 'Daily check-in & check-out log', to: '/e/attendance' },
      { step: '03', title: 'Visas & Emirates IDs', sub: 'Expiry alerts & renewals', to: '/e/immigration_cases' },
      { step: '04', title: 'Payroll (MOHRE WPS)', sub: 'Monthly salary slips & SIF', to: '/e/payslips' },
    ]
  }
  if (role === 'restricted' && salesDesk) {
    return [
      { step: '01', title: 'Office check-in', sub: 'Scan the reception QR each morning', to: '/reception-qr' },
      { step: '02', title: 'Sales Desk', sub: 'Deals, listings, viewings, NOCs and contacts', to: '/sales-desk' },
      { step: '03', title: 'My assigned deals', sub: 'Call your clients privately', to: '/my-deals' },
      { step: '04', title: 'Academy', sub: 'Short lessons and quizzes', to: '/academy' },
    ]
  }
  if (role === 'restricted') {
    return [
      { step: '01', title: 'Office QR Check-In', sub: 'Scan reception QR every morning', to: '/reception-qr' },
      { step: '02', title: 'My Assigned Deals', sub: 'Call assigned leads privately', to: '/my-deals' },
      { step: '03', title: 'Field Duty GPS', sub: 'Live viewing check-in & SOS', to: '/field-duty' },
      { step: '04', title: 'Market Pulse', sub: 'Dubai areas, yields & developers', to: '/market' },
    ]
  }
  return [
    { step: '01', title: 'Cold Calling Sheet', sub: 'Daily calls & Ref # conversion', to: '/cold-calling' },
    { step: '02', title: 'CRM & Permanent Ref #', sub: 'Buyer & tenant pipeline', to: '/crm' },
    { step: '03', title: '12-Stage Deals Board', sub: 'Viewings, offers, Form F & DLD', to: '/pipeline' },
    { step: '04', title: 'Expenses & Petty Cash', sub: 'Log receipts with 5% UAE VAT', to: '/expenses' },
  ]
}

/** BETTERWAYOS Horizontal Institutional Module Card */
function AppCard({
  app,
  badge,
  pinned,
  highlighted,
  dragging,
  editMode,
  canCustomise,
  onTogglePin,
  onToggleHighlight,
  onEditModule,
  onToggleHide,
  onDeleteCustom,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  app: DisplayApp
  badge?: ReactNode
  pinned: boolean
  highlighted: boolean
  dragging: boolean
  editMode: boolean
  canCustomise: boolean
  onTogglePin: () => void
  onToggleHighlight: () => void
  onEditModule: () => void
  onToggleHide: () => void
  onDeleteCustom: () => void
  onDragStart: (e: DragEvent) => void
  onDragOver: (e: DragEvent) => void
  onDrop: (e: DragEvent) => void
  onDragEnd: () => void
}) {
  return (
    <div
      draggable={editMode && canCustomise}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group relative h-full rounded-[18px] transition-opacity ${dragging ? 'opacity-45' : ''} ${app.isHidden ? 'opacity-55' : ''}`}
    >
      <Link
        to={app.landing}
        draggable={false}
        title={app.blurb}
        data-pinned={pinned ? 'true' : undefined}
        onMouseEnter={() => preloadRoute(app.landing)}
        onFocus={() => preloadRoute(app.landing)}
        onTouchStart={() => preloadRoute(app.landing)}
        data-tone={app.tone ?? 'emerald'}
        className={`swk-tone swk-tint-card swk-app-card bw-app-card flex h-full items-start gap-3 p-3.5 pr-10 text-left no-underline ${
          highlighted ? 'swk-ui-highlighted' : ''
        }`}
      >
        {editMode && canCustomise && (
          <span className="mt-1 text-[var(--bw-muted)] cursor-grab shrink-0" title="Drag to reorder">
            <GripVertical size={14} />
          </span>
        )}
        <div className="swk-tone-icon flex size-10 shrink-0 items-center justify-center rounded-[13px]">
          <app.icon size={19} strokeWidth={1.75} />
        </div>

        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="flex items-center gap-1.5 flex-wrap">
            <span className="truncate font-display text-[13.5px] font-bold tracking-[-0.015em] text-[var(--bw-ink)]">
              {app.label}
            </span>
            {highlighted && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-[#061428] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-[#b8d8f4]">
                <Star size={8} className="fill-current" /> VIP
              </span>
            )}
            {app.isCustom && (
              <span className="rounded-full bg-[var(--bw-gold-tint)] border border-[var(--bw-gold-line)] px-2 py-0.5 text-[9px] font-bold uppercase text-[var(--bw-gold-deep)]">
                Custom
              </span>
            )}
            {app.isHidden && (
              <span className="rounded-full bg-[var(--bw-danger-tint)] px-2 py-0.5 text-[9px] font-bold uppercase text-[var(--bw-danger)]">
                Hidden
              </span>
            )}
            {badge}
          </span>
          <span className="block text-[11.5px] leading-snug text-[var(--bw-muted)] line-clamp-2">
            {app.blurb}
          </span>
          <span className="inline-flex items-center gap-1 pt-0.5 font-mono text-[10px] font-semibold text-[var(--bw-primary)]">
            {app.items.length} {app.items.length === 1 ? 'screen' : 'screens'} <ArrowUpRight size={10} />
          </span>
        </span>
      </Link>

      {editMode && canCustomise ? (
        <div className="absolute right-2 top-2 z-20 flex items-center gap-0.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)]/95 p-0.5 shadow-md">
          <button type="button" onClick={onEditModule} title={`Edit ${app.label}`} aria-label={`Edit ${app.label}`} className="grid size-6 place-items-center rounded-full border-0 bg-transparent text-[var(--bw-ink)] hover:bg-[var(--bw-hover)] cursor-pointer">
            <Edit3 size={11} />
          </button>
          <button type="button" onClick={onTogglePin} title={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`} aria-label={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`} className={`grid size-6 place-items-center rounded-full border-0 bg-transparent hover:bg-[var(--bw-hover)] cursor-pointer ${pinned ? 'text-[var(--bw-primary)]' : 'text-[var(--bw-muted)]'}`}>
            <Pin size={11} />
          </button>
          <button type="button" onClick={onToggleHide} title={app.isHidden ? `Show ${app.label}` : `Hide ${app.label}`} aria-label={app.isHidden ? `Show ${app.label}` : `Hide ${app.label}`} className="grid size-6 place-items-center rounded-full border-0 bg-transparent text-[var(--bw-ink)] hover:bg-[var(--bw-hover)] cursor-pointer">
            {app.isHidden ? <EyeOff size={11} className="text-[var(--bw-danger)]" /> : <Eye size={11} />}
          </button>
          {app.isCustom && (
            <button type="button" onClick={onDeleteCustom} title={`Delete ${app.label}`} aria-label={`Delete ${app.label}`} className="grid size-6 place-items-center rounded-full border-0 bg-transparent text-[var(--bw-danger)] hover:bg-[var(--bw-danger-tint)] cursor-pointer">
              <Trash2 size={11} />
            </button>
          )}
        </div>
      ) : (
        <div className="absolute right-2 top-2 z-20 flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`}
            aria-label={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`}
            className={`grid size-6 place-items-center rounded-full border transition-colors cursor-pointer ${
              pinned
                ? 'border-[#061428] bg-[#061428] text-[#b8d8f4] opacity-100'
                : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)] opacity-0 max-md:opacity-90 group-hover:opacity-100 focus:opacity-100 hover:border-[#144272] hover:text-[#144272]'
            }`}
          >
            <Pin size={10} />
          </button>
          <button
            type="button"
            onClick={onToggleHighlight}
            title={highlighted ? `Remove highlight on ${app.label}` : `Highlight ${app.label}`}
            aria-label={highlighted ? `Remove highlight on ${app.label}` : `Highlight ${app.label}`}
            className={`grid size-6 place-items-center rounded-full border transition-colors cursor-pointer ${
              highlighted
                ? 'border-[#5e9ed2] bg-[#061428] text-[#b8d8f4] opacity-100'
                : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)] opacity-0 max-md:opacity-90 group-hover:opacity-100 focus:opacity-100 hover:border-[#5e9ed2] hover:text-[#144272]'
            }`}
          >
            <Star size={10} className={highlighted ? 'fill-current' : ''} />
          </button>
        </div>
      )}
    </div>
  )
}

export function Launcher() {
  const { me, meta, can } = useMeta()
  const uiCustom = useUiCustomization()
  const toast = useToast()
  const qc = useQueryClient()
  const nav = useNavigate()
  const loc = useLocation()
  const layoutVersion = useNavLayout()

  useEffect(() => {
    if (!loc.hash) return
    const id = loc.hash.replace(/^#/, '')
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [loc.hash])

  const [query, setQuery] = useState('')
  const [activeCat, setActiveCat] = useState('all')
  const [dragAppKey, setDragAppKey] = useState<string | null>(null)
  const isStaff = Boolean(me?.id && !me?.party_id)
  const restricted = isRestrictedStaffUser(me)
  const isOwner = isOwnerSwkUser(me)
  const isIndependent = isIndependentExecutiveUser(me)
  const guideOn = useGuideMode()
  const canCustomise = Boolean(meta?.canCustomise)

  // God-Level Module Customiser state
  const [editModules, setEditModules] = useState(false)
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [editingMod, setEditingMod] = useState<DisplayApp | null>(null)
  const [draftLabel, setDraftLabel] = useState('')
  const [draftBlurb, setDraftBlurb] = useState('')
  const [draftTone, setDraftTone] = useState<ModuleTone>('emerald')
  const [draftIcon, setDraftIcon] = useState('Layers')
  const [draftOwnerOnly, setDraftOwnerOnly] = useState(false)

  const modStoreQ = useQuery({
    queryKey: ['custom-modules'],
    enabled: isStaff,
    queryFn: () => get<{ store: CustomModulesStore }>('/api/owner/custom-modules'),
    staleTime: 60_000,
  })
  const modStore = modStoreQ.data?.store ?? EMPTY_MOD_STORE

  useEffect(() => {
    const onToggle = () => {
      if (canCustomise) setEditModules(v => !v)
    }
    window.addEventListener(TOGGLE_SWK_PAGE_EDIT, onToggle)
    return () => window.removeEventListener(TOGGLE_SWK_PAGE_EDIT, onToggle)
  }, [canCustomise])

  const mutateModules = useCallback(
    async (payload: Record<string, unknown>, okMsg?: string) => {
      try {
        const res = await post<{ ok: boolean; store: CustomModulesStore }>('/api/owner/custom-modules', payload)
        qc.setQueryData(['custom-modules'], { store: res.store })
        if (okMsg) toast.ok(okMsg)
        return true
      } catch (err: any) {
        toast.error(err?.message || 'Could not update modules')
        return false
      }
    },
    [qc, toast],
  )

  const apps = useMemo(() => launcherApps(can, me), [can, me, layoutVersion])
  const hiddenNavSet = useMemo(() => new Set(uiCustom.prefs.pinning.hiddenNav ?? []), [uiCustom.prefs.pinning.hiddenNav])

  const allDisplayApps = useMemo<DisplayApp[]>(() => {
    const builtIns: DisplayApp[] = apps.map(a => {
      const ov = modStore.overrides[a.key]
      const isHidden = Boolean(ov?.hidden) || hiddenNavSet.has(`app:${a.key}`)
      return {
        ...a,
        label: ov?.label || a.label,
        blurb: ov?.blurb || a.blurb,
        tone: ov?.tone || 'emerald',
        isHidden,
      }
    })
    const customs: DisplayApp[] = (modStore.modules ?? []).map(m => {
      const ov = modStore.overrides[m.key]
      const Icon = CUSTOM_ICON_MAP[m.iconName] ?? Layers
      return {
        key: m.key,
        label: ov?.label || m.label,
        blurb: ov?.blurb || m.blurb,
        icon: Icon,
        tone: ov?.tone || m.tone || 'emerald',
        items: [{ label: m.label, to: `/custom/${m.slug}`, icon: Icon, desc: m.blurb }],
        landing: `/custom/${m.slug}`,
        isCustom: true,
        isHidden: Boolean(ov?.hidden),
        ownerOnly: m.ownerOnly,
        customDef: m,
      }
    })
    return [...builtIns, ...customs].filter(a => canCustomise || !a.isHidden)
  }, [apps, modStore, hiddenNavSet, canCustomise])

  const handleReorderApp = (fromKey: string, toKey: string) => {
    if (!fromKey || !toKey || fromKey === toKey) return
    const keys = allDisplayApps.map(a => a.key)
    const fromIdx = keys.indexOf(fromKey)
    const toIdx = keys.indexOf(toKey)
    if (fromIdx < 0 || toIdx < 0) return
    const next = [...keys]
    const [moved] = next.splice(fromIdx, 1)
    if (!moved) return
    next.splice(toIdx, 0, moved)
    uiCustom.setAppOrder(next)
    if (canCustomise) void mutateModules({ action: 'reorder', order: next }, 'Module order saved across all devices')
  }

  const recents = useMemo(() => recentItems(can, 4, me), [can, me])
  const unread =
    useQuery({
      queryKey: ['chat-unread'],
      enabled: isStaff,
      queryFn: () => get<{ unread: number }>('/api/chat/unread'),
      refetchInterval: 30_000,
    }).data?.unread ?? 0

  const dashQ = useQuery({
    queryKey: ['launcher-dash'],
    enabled: isStaff && !restricted,
    queryFn: () => get<any>('/api/dashboard'),
    staleTime: 60_000,
  })

  const needle = query.trim().toLowerCase()
  const shownApps = useMemo(() => {
    if (!needle) return allDisplayApps
    return allDisplayApps.filter(
      a =>
        a.label.toLowerCase().includes(needle) ||
        a.blurb.toLowerCase().includes(needle) ||
        a.items.some(i => i.label.toLowerCase().includes(needle)),
    )
  }, [allDisplayApps, needle])

  const features = useMemo(() => {
    if (!needle) return []
    return apps
      .flatMap(a => a.items.map(i => ({ ...i, app: a.label })))
      .filter(i => i.label.toLowerCase().includes(needle) || (i.desc ?? '').toLowerCase().includes(needle))
      .slice(0, 8)
  }, [apps, needle])

  const openFirst = () => {
    const target = features[0]?.to ?? shownApps[0]?.landing
    if (target) nav(target)
  }

  const firstName = (me?.name || '').split(' ')[0]
  const kpis = dashQ.data?.kpis ?? {}
  const ownerDecisions: OwnerDecisionCounts | null =
    dashQ.data?.role_profile === 'owner' ? (dashQ.data?.role_data?.governance?.owner_decisions ?? null) : null
  const role: RoleProfile = restricted
    ? 'restricted'
    : isIndependent
      ? 'independent'
      : ((dashQ.data?.role_profile as RoleProfile) || 'agent')
  const salesDesk = canUseSalesDesk(me)
  const startButtons = getStartHereButtons(role, isOwner, salesDesk)

  const heroMetrics: WelcomeMetricPill[] = restricted
    ? [
        { label: 'My Apps', value: apps.length, sub: 'Permitted workspaces', tone: 'gold', href: '/sidebar' },
        salesDesk
          ? { label: 'Sales Desk', value: 'Today', sub: 'Your day in one place', tone: 'emerald', href: '/sales-desk' }
          : { label: 'Academy', value: 'Learn', sub: 'Courses & quizzes', tone: 'emerald', href: '/academy' },
        { label: 'My Deals', value: dashQ.data?.role_data?.agent_desk?.assigned_vault_deals ?? '—', sub: 'Assigned clients', tone: 'neutral', href: '/my-deals' },
        { label: 'Office Check-In', value: 'QR Live', sub: 'Al Saqr Tower SZR', tone: 'emerald', href: '/reception-qr' },
      ]
    : [
        { label: 'Ongoing Leads', value: Number(kpis.ongoing_leads_count ?? 0), sub: 'Green in-process files', tone: 'emerald', href: '/dashboard' },
        { label: 'Active Deals', value: Number(kpis.open_jobs ?? 0), sub: '12-stage deal board', tone: 'gold', href: '/pipeline' },
        { label: 'Viewings (7d)', value: Number(kpis.viewings_week ?? 0), sub: 'Scheduled site visits', tone: 'neutral', href: '/e/viewings' },
        ownerDecisions
          ? { label: 'Owner Decisions', value: ownerDecisions.total, sub: 'Waiting for your seal', tone: 'gold', href: ownerDecisionLink(ownerDecisions) }
          : { label: 'Offers Pending', value: Number(kpis.offers_pending ?? 0), sub: 'Negotiation & Form F', tone: 'gold', href: '/e/offers' },
      ]

  const pinnedToSet = useMemo(() => new Set(uiCustom.prefs.pinning.pinnedItems.map(p => p.to)), [uiCustom.prefs.pinning.pinnedItems])
  const highlightedSet = useMemo(() => new Set(uiCustom.prefs.pinning.highlightedAppKeys), [uiCustom.prefs.pinning.highlightedAppKeys])

  const openAddModule = () => {
    setDraftLabel('')
    setDraftBlurb('')
    setDraftTone('emerald')
    setDraftIcon('Layers')
    setDraftOwnerOnly(false)
    setAddModalOpen(true)
  }

  const openEditModule = (a: DisplayApp) => {
    setEditingMod(a)
    setDraftLabel(a.label)
    setDraftBlurb(a.blurb)
    setDraftTone(a.tone ?? 'emerald')
    setDraftIcon(a.customDef?.iconName ?? 'Layers')
    setDraftOwnerOnly(Boolean(a.ownerOnly))
  }

  const toggleHideModule = async (a: DisplayApp) => {
    const nextHidden = !a.isHidden
    await mutateModules(
      { action: 'override_module', key: a.key, hidden: nextHidden },
      nextHidden ? `Hidden "${a.label}" from staff` : `Restored "${a.label}"`,
    )
  }

  const renameAllSectionsHeader = () => {
    const nextHeading = window.prompt('Custom heading for the modules grid:', modStore.heading || 'All sections')
    if (!nextHeading?.trim()) return
    const nextEyebrow = window.prompt('Custom eyebrow label:', modStore.eyebrow || 'Sections') ?? modStore.eyebrow
    void mutateModules({ action: 'rename_header', heading: nextHeading.trim(), eyebrow: nextEyebrow?.trim() }, 'Section title saved')
  }

  const renderCard = (a: DisplayApp) => (
    <AppCard
      key={a.key}
      app={a}
      badge={a.key === 'messages' && unread > 0 ? <span className="rounded-full bg-[#dc2626] px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">{unread}</span> : undefined}
      pinned={pinnedToSet.has(a.landing)}
      highlighted={highlightedSet.has(a.key)}
      dragging={dragAppKey === a.key}
      editMode={editModules}
      canCustomise={canCustomise}
      onTogglePin={() => uiCustom.togglePinItem({ id: a.landing, label: a.label, to: a.landing })}
      onToggleHighlight={() => uiCustom.toggleAppHighlight(a.key)}
      onEditModule={() => openEditModule(a)}
      onToggleHide={() => void toggleHideModule(a)}
      onDeleteCustom={() =>
        window.confirm(`Delete custom module "${a.label}" permanently?`) &&
        void mutateModules({ action: 'delete_module', key: a.key }, `Deleted "${a.label}"`)
      }
      onDragStart={e => {
        setDragAppKey(a.key)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault()
        if (dragAppKey) handleReorderApp(dragAppKey, a.key)
        setDragAppKey(null)
      }}
      onDragEnd={() => setDragAppKey(null)}
    />
  )

  return (
    <div className="mx-auto max-w-[1360px] space-y-5 pb-10">
      {!isIndependent && <MyWarningsBanner />}

      {/* 12-COLUMN SWK OS HOME SPLIT: Left 8 Cols (Hero + Notifications + Start Here + Sections) | Right 4 Cols (Live Pulse -> Reminders -> Assigned Tasks -> Pinned Workflow) */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* LEFT COLUMN (8 COLS) */}
        <div className="lg:col-span-8 flex flex-col gap-5 min-w-0">
          <SovereignWelcomeBanner
            eyebrow={isIndependent ? 'SWK Properties LLC · Independent Advisory' : 'SWK Properties LLC · Dubai HQ'}
            title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
            accentText={isIndependent ? '— Independent Desk' : '— Real Estate Command'}
            roleBadge={me?.role || 'SWK Team'}
            subtitle={
              isIndependent
                ? 'Your leads, deals, properties and client documents in one place.'
                : restricted
                  ? 'Check in, work your day on the Sales Desk and learn in the Academy.'
                  : 'Your leads, deals, team and money in one calm place.'
            }
            metrics={heroMetrics}
            guideId="home-welcome"
            actions={
              <>
                <button
                  type="button"
                  onClick={toggleGuideMode}
                  aria-pressed={guideOn}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    guideOn
                      ? 'border-[#5e9ed2] bg-[#b8d8f4] text-[#061428]'
                      : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  <HelpCircle size={13} /> Guide {guideOn ? 'ON' : 'OFF'}
                </button>
                <Link
                  to={isOwner ? '/owner' : restricted ? '/my-deals' : '/pipeline'}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#b8d8f4] hover:bg-[#dcebfb] text-[#061428] px-4 py-2 text-xs font-extrabold no-underline transition"
                >
                  <KanbanSquare size={14} /> {isOwner ? 'Owner Home' : restricted ? 'My Deals' : 'Deals Board'} <ArrowUpRight size={13} />
                </Link>
              </>
            }
          >
            {/* Universal Instant Search Bar inside Hero */}
            <div className="space-y-2.5">
              <form className="relative flex items-center gap-2" role="search" onSubmit={e => { e.preventDefault(); openFirst() }}>
                <div className="relative flex-1 min-w-0">
                  <Search size={16} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#50647e]" />
                  <input
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Escape') setQuery('') }}
                    placeholder="Search apps, deals, leads…"
                    aria-label="Search apps and features"
                    autoComplete="off"
                    className="h-11 w-full rounded-full border border-white/25 bg-white pl-10 pr-10 text-[16px] sm:text-[13.5px] text-[#061428] outline-none placeholder:text-[#64748b] focus:ring-2 focus:ring-[#5e9ed2]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#eef2f7] text-[#061428] cursor-pointer border-0"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <Link
                  to="/utilities/search"
                  title="Unified Search across SWK OS, Website & Market"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-[#b8d8f4] no-underline transition hover:bg-white/20"
                >
                  <SlidersHorizontal size={16} />
                </Link>
              </form>

              {features.length > 0 && (
                <ul className="m-0 list-none p-0 grid gap-2 sm:grid-cols-2">
                  {features.map(f => (
                    <li key={f.to}>
                      <Link
                        to={f.to}
                        className="group flex items-center gap-3 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/10 px-3.5 py-2.5 text-white no-underline transition"
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#5e9ed2]/22 text-[#b8d8f4]">
                          <f.icon size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <b className="block text-[13px] font-bold text-white truncate">{f.label}</b>
                          <small className="block text-[11px] text-sky-100/75 truncate">{f.desc ?? f.app}</small>
                        </span>
                        <ArrowUpRight size={14} className="text-[#b8d8f4] shrink-0" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </SovereignWelcomeBanner>

          {/* HIGH-CONTRAST HOME NOTIFICATIONS & BRIEFINGS CARD — pinned above the fold on mobile, below Hero on desktop */}
          {!needle && (
            <div className="order-first lg:order-none">
              <HomeNotificationsCard />
            </div>
          )}

          {/* START HERE: 4 Role-Tailored Main Buttons for Today */}
          {!needle && (
            <section className="bw-card p-4 sm:p-5 space-y-3" data-bw-guide="home-start-here">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                    Start Here
                  </div>
                  <h2 className="m-0 font-display text-[16px] font-bold text-[var(--bw-ink)]">
                    Your 4 main buttons for today
                  </h2>
                </div>
                <Link to="/sidebar" className="text-xs font-bold text-[var(--bw-primary)] no-underline hover:underline">
                  Open Dedicated Sidebar →
                </Link>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {startButtons.map(btn => (
                  <Link
                    key={btn.step}
                    to={btn.to}
                    onMouseEnter={() => preloadRoute(btn.to)}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/60 hover:border-[var(--bw-primary)] hover:bg-[var(--bw-primary-tint)]/40 px-3.5 py-3 no-underline transition"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#061428,#144272)] text-[11px] font-mono font-bold text-[#b8d8f4]">
                        {btn.step}
                      </span>
                      <span className="min-w-0">
                        <b className="block truncate text-[13.5px] font-bold text-[var(--bw-ink)]">{btn.title}</b>
                        <small className="block truncate text-[11.5px] text-[var(--bw-muted)]">{btn.sub}</small>
                      </span>
                    </span>
                    <ArrowRight size={14} className="shrink-0 text-[var(--bw-primary)]" />
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Chat, WhatsApp and calling live in the separate SWK Inside app. */}
          {!needle && (
            <section aria-label="SWK Inside app" className="card p-5 flex items-center gap-4 flex-wrap">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#0A192F] text-[#b8d8f4]"><MessagesSquare size={20} /></span>
              <span className="min-w-0 flex-1">
                <b className="block text-[15px] text-[var(--bw-ink)]">SWK Inside</b>
                <span className="block text-[13px] text-[var(--bw-muted)] mt-0.5">Team chat, WhatsApp, Cloud PBX calls and your assigned leads now live in the SWK Inside app for Android and iPhone.</span>
              </span>
              <Link to="/get-inside" className="btn no-underline">Get the app</Link>
            </section>
          )}

          {/* ALL SECTIONS GROUPED INTO WORKFLOW-ORDERED LAUNCHER_CATEGORIES */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
                    {modStore.eyebrow || 'Workspaces'}
                  </div>
                  <h2 className="m-0 font-display text-[19px] font-bold tracking-[-0.025em] text-[var(--bw-ink)]">
                    {needle ? 'Matching sections' : (modStore.heading || 'All sections')}
                  </h2>
                </div>
                {canCustomise && editModules && (
                  <button type="button" onClick={renameAllSectionsHeader} className="btn outline sm">
                    <Edit3 size={11} /> Rename
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canCustomise && (
                  <>
                    <button type="button" onClick={openAddModule} className="bw-btn bw-btn-primary !min-h-[32px] !px-3 !text-xs">
                      <Plus size={13} /> Add Module
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditModules(v => !v)}
                      className={`bw-btn !min-h-[32px] !px-3 !text-xs ${editModules ? 'bw-btn-obsidian' : 'bw-btn-outline'}`}
                    >
                      <Edit3 size={12} /> {editModules ? 'Done Editing' : 'Edit Modules'}
                    </button>
                  </>
                )}
                <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--bw-muted)]">
                  {shownApps.length} modules
                </span>
              </div>
            </div>

            {(() => {
              if (shownApps.length === 0) {
                return <div className="bw-card p-8 text-center text-sm text-[var(--bw-muted)]">No app or screen matches &ldquo;{query}&rdquo;.</div>
              }
              if (needle) {
                return (
                  <section aria-label="Apps" className="swk-apps-grid grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {shownApps.map(renderCard)}
                  </section>
                )
              }

              const byKey = new Map(shownApps.map(a => [a.key, a]))
              const assignedKeys = new Set<string>()
              const customOrder = modStore.order.length > 0 ? modStore.order : uiCustom.prefs.pinning.appOrder
              const orderIdx = new Map<string, number>(customOrder.map((k, idx) => [k, idx]))

              const categoryBlocks = LAUNCHER_CATEGORIES.map(c => {
                const items = c.keys
                  .map(k => byKey.get(k))
                  .filter((x): x is DisplayApp => Boolean(x))
                items.forEach(x => assignedKeys.add(x.key))
                if (customOrder.length > 0) {
                  items.sort((a, b) => (orderIdx.get(a.key) ?? 999) - (orderIdx.get(b.key) ?? 999))
                }
                return { ...c, items }
              }).filter(c => c.items.length > 0)

              const otherApps = shownApps.filter(a => !assignedKeys.has(a.key) && !a.isCustom)
              const customModules = shownApps.filter(a => a.isCustom)

              if (otherApps.length > 0) {
                categoryBlocks.push({
                  id: 'assigned',
                  title: `${categoryBlocks.length + 1}. Permitted Staff Workspaces`,
                  shortLabel: 'My Apps',
                  subtitle: 'Workspaces assigned to your SWK Properties role',
                  keys: otherApps.map(x => x.key),
                  items: otherApps,
                })
              }

              const effectiveCat = activeCat === 'all' || categoryBlocks.some(c => c.id === activeCat) ? activeCat : 'all'
              const visibleCategories = effectiveCat === 'all' ? categoryBlocks : categoryBlocks.filter(c => c.id === effectiveCat)

              return (
                <section aria-label="Apps" className="space-y-4">
                  {categoryBlocks.length > 1 && (
                    <div role="tablist" aria-label="Filter workspaces by category" className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={effectiveCat === 'all'}
                        onClick={() => setActiveCat('all')}
                        className={`rounded-full px-3 py-1.5 text-[11.5px] font-bold cursor-pointer border transition ${
                          effectiveCat === 'all'
                            ? 'bg-[#061428] text-[#b8d8f4] border-[#061428]'
                            : 'bg-[var(--bw-card)] text-[var(--bw-muted)] border-[var(--bw-line)] hover:text-[var(--bw-ink)]'
                        }`}
                      >
                        All ({shownApps.length})
                      </button>
                      {categoryBlocks.map(c => (
                        <button
                          key={c.id}
                          type="button"
                          role="tab"
                          aria-selected={effectiveCat === c.id}
                          onClick={() => setActiveCat(c.id)}
                          className={`rounded-full px-3 py-1.5 text-[11.5px] font-bold cursor-pointer border transition ${
                            effectiveCat === c.id
                              ? 'bg-[#144272] text-white border-[#144272]'
                              : 'bg-[var(--bw-card)] text-[var(--bw-muted)] border-[var(--bw-line)] hover:text-[var(--bw-ink)]'
                          }`}
                        >
                          {c.shortLabel} ({c.items.length})
                        </button>
                      ))}
                    </div>
                  )}

                  {visibleCategories.map(c => (
                    <div key={c.id} data-bw-guide={`cat:${c.id}`} className="bw-card p-4 sm:p-5">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bw-line)] pb-2.5">
                        <div className="min-w-0">
                          <h3 className="m-0 font-display text-[14.5px] font-bold tracking-[-0.015em] text-[var(--bw-ink)]">
                            {c.title}
                          </h3>
                          <p className="m-0 mt-0.5 text-[11.5px] text-[var(--bw-muted)]">{c.subtitle}</p>
                        </div>
                        <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--bw-muted)] shrink-0">
                          {c.items.length} {c.items.length === 1 ? 'module' : 'modules'}
                        </span>
                      </div>
                      <div className="swk-apps-grid grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {c.items.map(renderCard)}
                      </div>
                    </div>
                  ))}

                  {effectiveCat === 'all' && (customModules.length > 0 || (editModules && canCustomise)) && (
                    <div className="bw-card p-4 sm:p-5">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bw-line)] pb-2.5">
                        <div className="min-w-0">
                          <h3 className="m-0 font-display text-[14.5px] font-bold text-[var(--bw-ink)]">
                            7. Owner Custom Modules
                          </h3>
                          <p className="m-0 mt-0.5 text-[11.5px] text-[var(--bw-muted)]">
                            Custom workspaces, sheets &amp; reference pages synced across all devices
                          </p>
                        </div>
                        <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--bw-muted)]">
                          {customModules.length} custom
                        </span>
                      </div>
                      <div className="swk-apps-grid grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {customModules.map(renderCard)}
                        {editModules && canCustomise && (
                          <button
                            type="button"
                            onClick={openAddModule}
                            className="flex min-h-[78px] items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] p-4 text-xs font-bold text-[var(--bw-primary-ink)] cursor-pointer"
                          >
                            <Plus size={16} /> Add New Custom Module
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )
            })()}
          </div>
        </div>

        {/* RIGHT SIDE BOX (4 COLS) — Exact BETTERWAYOS Order: 1. Today Live Pulse -> 2. Office Reminders -> 3. Assigned Tasks -> 4. Pinned Real Estate Workflow */}
        <aside aria-label="Today Pulse, Reminders, Tasks and Pinned Workflow" className="lg:col-span-4 space-y-4 min-w-0">
          {/* 1. Today · Live Pulse */}
          <div data-tone="emerald" data-bw-guide="home-live-pulse" className="swk-tone swk-tint-panel relative overflow-hidden p-4 sm:p-5 flex flex-col justify-between gap-4 border border-[var(--bw-line)]">
            <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[linear-gradient(90deg,var(--bw-primary),var(--bw-gold),var(--bw-panel))]" />
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                <span className="swk-tone-icon grid h-10 w-10 shrink-0 place-items-center rounded-[12px]">
                  <LayoutDashboard size={18} />
                </span>
                <div>
                  <div className="swk-tone-ink text-[10.5px] font-bold uppercase tracking-[0.14em] flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-[2px] rounded-full bg-[var(--bw-gold)]" aria-hidden />
                    Today · Live Pulse
                  </div>
                  <h2 className="m-0 mt-0.5 font-display text-[18px] font-bold tracking-[-0.025em] text-[var(--bw-ink)] leading-snug">
                    At a glance
                  </h2>
                </div>
              </div>
              <Link to={restricted ? '/reception-qr' : '/dashboard'} className="bw-btn bw-btn-primary !min-h-[30px] !px-3 !text-[11.5px] no-underline">
                {restricted ? 'Check-In' : 'Dashboard'} <ArrowRight size={12} />
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Ongoing', value: kpis.ongoing_leads_count ?? 0 },
                { label: 'Viewings', value: kpis.viewings_week ?? 0 },
                { label: 'Lost Alerts', value: kpis.cancelled_lost_leads_count ?? 0 },
              ].map(s => (
                <div key={s.label} className="swk-tint-row p-2.5 rounded-[14px] border border-[var(--bw-line)]/80">
                  <div className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--bw-muted)]">{s.label}</div>
                  <div className="mt-1.5 font-display font-mono-num text-[20px] font-bold tabular-nums leading-none swk-tone-ink">
                    {s.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Recently Visited Screens ("Carry on where you left off") */}
            {recents.length > 0 && (
              <div className="grid gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--bw-muted)]">Recently opened</span>
                {recents.slice(0, 3).map(r => (
                  <Link key={r.to} to={r.to} onMouseEnter={() => preloadRoute(r.to)} className="swk-tint-row flex items-center gap-2.5 rounded-[12px] px-3 py-2 no-underline hover:border-[var(--bw-primary)]">
                    <r.icon size={14} className="shrink-0 text-[var(--bw-primary)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-bold text-[var(--bw-ink)]">{r.label}</span>
                      <span className="block truncate text-[10.5px] text-[var(--bw-muted)]">{r.section}</span>
                    </span>
                    <ArrowRight size={12} className="shrink-0 text-[var(--bw-muted)]" />
                  </Link>
                ))}
              </div>
            )}

            {ownerDecisions && (
              <Link
                to={ownerDecisionLink(ownerDecisions)}
                data-testid="owner-decisions"
                className={`swk-tint-row flex items-center gap-3 px-3.5 py-2.5 rounded-[14px] border no-underline ${
                  ownerDecisions.total > 0
                    ? 'border-[#e11d48] bg-[#fff1f2] dark:bg-[#3b0d1b] text-[#061428] dark:text-white'
                    : 'border-[var(--bw-gold-line)]'
                }`}
              >
                <ShieldCheck size={17} className={ownerDecisions.total > 0 ? 'text-[#e11d48] dark:text-[#fda4af] shrink-0' : 'text-[#144272] dark:text-[#7fb8e8] shrink-0'} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-bold text-[var(--bw-ink)]">
                    {ownerDecisions.total > 0 ? `${ownerDecisions.total} waiting for your decision` : 'Owner Decisions'}
                  </span>
                  <span className="block truncate text-[11px] text-[var(--bw-muted)]">{ownerDecisionSummary(ownerDecisions)}</span>
                </span>
                <ArrowRight size={14} className="shrink-0 text-[var(--bw-gold-deep)]" />
              </Link>
            )}

            <div className="flex flex-wrap gap-1.5 pt-3 border-t border-[var(--bw-line)]">
              {!isIndependent && (
                <Link to="/reception-qr" className="btn outline sm no-underline"><QrCode size={13} /> Check in</Link>
              )}
              {!restricted && !isIndependent && can('finance', 'view') && (
                <Link to="/expenses" className="btn outline sm no-underline"><Receipt size={13} /> Expenses</Link>
              )}
              {salesDesk ? <Link to="/sales-desk" className="btn outline sm no-underline">Sales Desk</Link> : <Link to="/academy" className="btn outline sm no-underline">Academy</Link>}
              <button type="button" onClick={uiCustom.openDrawer} className="btn outline sm"><Palette size={13} /> Customise</button>
            </div>
          </div>

          {/* 2. Office Reminders -> 3. Assigned Tasks */}
          <HomeBoard layout="sidebox" />

          {/* 4. Pinned Real Estate Workflow */}
          {!restricted && (
            <section aria-label="Pinned Workflow" data-bw-guide="home-pinned-workflow" className="bw-card p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--bw-line)]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary-ink)]">
                    <Pin size={12} className="text-[var(--bw-primary)] shrink-0" />
                    Pinned Real Estate Workflow
                  </div>
                  <h3 className="m-0 mt-0.5 font-display text-[15px] font-bold text-[var(--bw-ink)]">
                    Step-by-Step Agency Order
                  </h3>
                </div>
                <Link to="/dashboard" className="text-[11px] font-bold text-[var(--bw-primary)] no-underline hover:underline shrink-0">
                  Live Monitor →
                </Link>
              </div>
              <div className="grid gap-2">
                {[
                  { step: '01', title: 'Cold Calling', sub: 'Numbers, Remarks & SIP Dial', to: '/cold-calling' },
                  { step: '02', title: 'Follow-Ups Queue', sub: 'Overdue & Scheduled Callbacks', to: '/cold-calling?tab=followups' },
                  { step: '03', title: 'CRM & Permanent Ref #', sub: 'Green Ongoing / Red Lost', to: '/crm' },
                  { step: '04', title: '12-Stage Deals Board', sub: 'Off-Plan, Secondary & Leasing', to: '/pipeline' },
                  { step: '05', title: 'Sales, Form F & DLD', sub: 'Viewings, Offers, NOC & Ejari', to: '/e/jobs' },
                  isIndependent
                    ? { step: '06', title: 'Client Documents & KYC', sub: 'Client Vault, Files & RERA Compliance', to: '/client-vault' }
                    : { step: '06', title: 'Expenses & Reports', sub: 'Petty Cash, 5% VAT & Print', to: '/expenses' },
                ].map(w => (
                  <Link
                    key={w.step}
                    to={w.to}
                    onMouseEnter={() => preloadRoute(w.to)}
                    className="flex items-center justify-between gap-2.5 rounded-[14px] border border-[var(--bw-line)] bg-[var(--bw-soft)]/55 hover:border-[var(--bw-primary)] px-3 py-2.5 no-underline transition"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#061428] text-[10.5px] font-mono font-bold text-[#b8d8f4]">
                        {w.step}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] font-bold text-[var(--bw-ink)]">{w.title}</span>
                        <span className="block truncate text-[10.5px] text-[var(--bw-muted)]">{w.sub}</span>
                      </span>
                    </span>
                    <ArrowRight size={13} className="shrink-0 text-[var(--bw-muted)]" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      {/* BOTTOM FULL-WIDTH SECTIONS: Mobile App Download Card + Expense & Petty Cash Hub + SWK Team Roster */}
      {!needle && <MobileAppHomeCard />}
      {!needle && !isIndependent && <HomeExpenseSheet mode="compact" />}
      {!needle && !isIndependent && <HomeTeam />}

      {/* Add Custom Module Modal */}
      <Modal open={addModalOpen} onClose={() => setAddModalOpen(false)} title="Add a New Module to All Sections" width={540}>
        <div className="grid gap-3">
          <label className="space-y-1 text-xs font-semibold">
            <span>Module Name</span>
            <input className="input" value={draftLabel} onChange={e => setDraftLabel(e.target.value)} maxLength={80} placeholder="e.g. Off-Plan VIP Tracker, Developer Commission Vault…" />
          </label>
          <label className="space-y-1 text-xs font-semibold">
            <span>Short Description</span>
            <input className="input" value={draftBlurb} onChange={e => setDraftBlurb(e.target.value)} maxLength={180} placeholder="What this module stores" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold">
              <span>Card Color Tone</span>
              <select className="select" value={draftTone} onChange={e => setDraftTone(e.target.value as ModuleTone)}>
                {TONE_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold">
              <span>Icon</span>
              <select className="select" value={draftIcon} onChange={e => setDraftIcon(e.target.value)}>
                {Object.keys(CUSTOM_ICON_MAP).map(ic => <option key={ic} value={ic}>{ic}</option>)}
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={draftOwnerOnly} onChange={e => setDraftOwnerOnly(e.target.checked)} />
            Owner-only private module
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn outline sm" onClick={() => setAddModalOpen(false)}>Cancel</button>
            <button
              type="button"
              className="btn sm"
              onClick={async () => {
                if (!draftLabel.trim()) return toast.error('Enter a module name')
                const ok = await mutateModules(
                  { action: 'add_module', label: draftLabel.trim(), blurb: draftBlurb.trim(), tone: draftTone, iconName: draftIcon, ownerOnly: draftOwnerOnly },
                  `Module "${draftLabel.trim()}" added!`,
                )
                if (ok) setAddModalOpen(false)
              }}
            >
              Create Module
            </button>
          </div>
        </div>
      </Modal>

      {/* Edit Existing / Custom Module Modal */}
      <Modal open={Boolean(editingMod)} onClose={() => setEditingMod(null)} title={`Customise Module · ${editingMod?.label ?? ''}`} width={540}>
        {editingMod && (
          <div className="grid gap-3">
            <label className="space-y-1 text-xs font-semibold">
              <span>Module Name</span>
              <input className="input" value={draftLabel} onChange={e => setDraftLabel(e.target.value)} maxLength={80} />
            </label>
            <label className="space-y-1 text-xs font-semibold">
              <span>Subtitle / Description</span>
              <input className="input" value={draftBlurb} onChange={e => setDraftBlurb(e.target.value)} maxLength={180} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold">
                <span>Card Color Tone</span>
                <select className="select" value={draftTone} onChange={e => setDraftTone(e.target.value as ModuleTone)}>
                  {TONE_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>
              {editingMod.isCustom && (
                <label className="space-y-1 text-xs font-semibold">
                  <span>Icon</span>
                  <select className="select" value={draftIcon} onChange={e => setDraftIcon(e.target.value)}>
                    {Object.keys(CUSTOM_ICON_MAP).map(ic => <option key={ic} value={ic}>{ic}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {!editingMod.isCustom ? (
                <button
                  type="button"
                  className="btn outline sm"
                  onClick={async () => {
                    const ok = await mutateModules({ action: 'override_module', key: editingMod.key, reset: true }, 'Restored default module style')
                    if (ok) setEditingMod(null)
                  }}
                >
                  Reset to Default
                </button>
              ) : <span />}
              <div className="flex gap-2">
                <button type="button" className="btn outline sm" onClick={() => setEditingMod(null)}>Cancel</button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={async () => {
                    if (!draftLabel.trim()) return toast.error('Module name cannot be empty')
                    const payload = editingMod.isCustom
                      ? { action: 'update_module', key: editingMod.key, label: draftLabel.trim(), blurb: draftBlurb.trim(), tone: draftTone, iconName: draftIcon, ownerOnly: draftOwnerOnly }
                      : { action: 'override_module', key: editingMod.key, label: draftLabel.trim(), blurb: draftBlurb.trim(), tone: draftTone }
                    const ok = await mutateModules(payload, 'Module updated across all devices')
                    if (ok) setEditingMod(null)
                  }}
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
