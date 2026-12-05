import { HomeBoard } from '../components/HomeBoard'
import { MyWarningsBanner } from './swk/MyWarningsPage'
import { useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  CalendarCheck,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  GripVertical,
  KanbanSquare,
  Landmark,
  Layers,
  LayoutDashboard,
  LineChart,
  MessagesSquare,
  Navigation,
  Palette,
  PhoneCall,
  Pin,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  StickyNote,
  Table,
  Target,
  Trash2,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react'
import { ownerDecisionLink, ownerDecisionSummary, type OwnerDecisionCounts } from '@/lib/ownerDecisions'
import { HomeExpenseSheet } from '../components/HomeExpenseSheet'
import { useMeta } from '../lib/meta'
import { get, post } from '../lib/api'
import { useToast } from '../lib/toast'
import { preloadRoute } from '../lib/prefetch'
import { useUiCustomization } from '../lib/uiCustomization'
import { launcherApps, recentItems, SWK_CORE_SUITE_KEYS, type LauncherApp } from '../swk/nav'
import { isRestrictedStaffUser } from '@shared/swk-staff-access'
import { useSipClient } from '../lib/sipClient'
import { LiveStatusDot, SWISS_EASE } from '../components/ui/SwissPrimitives'
import { TonePanel } from '../components/ui/TonePanel'
import { useNavLayout } from '@/lib/navLayout'
import { useIsPhone } from '../lib/useIsPhone'
import { PhoneHomeHero } from '../components/PhoneHomeHero'
import { TOGGLE_SWK_PAGE_EDIT } from '../components/PageSectionEditor'
import { Modal } from '../ui/kit'
import { BRAND } from '@/lib/brand'
import { StartHereCard } from '../components/StartHereCard'
import { toggleGuideMode, useGuideMode, type RoleProfile } from '../lib/guide'

let entrancePlayed = false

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
  { id: 'all', label: 'All', keys: [] },
  { id: 'deals', label: '1. CRM · Leads to Deals', keys: ['clients', 'pipeline', 'sales', 'mortgage_desk'] },
  { id: 'core', label: '2. Internal · Dashboard & Owner', keys: ['shabib_corner', 'dashboard', 'command', 'messages', 'work', 'phone'] },
  { id: 'finance', label: '3. ERP · Expenses, Accounts & Docs', keys: ['finance', 'master_log', 'vault', 'compliance'] },
  { id: 'hrm', label: '4. HRM · Team & Field', keys: ['team', 'field', 'attendance'] },
  { id: 'social', label: '5. Social Media & Website', keys: ['website'] },
  { id: 'tools', label: '6. Utility Tools, AI & Settings', keys: ['tools', 'ai_lab', 'admin', 'market_pulse', 'general'] },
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
  { value: 'navy', label: 'SWK Corporate Navy' },
  { value: 'gold', label: 'Brushed Bronze' },
  { value: 'emerald', label: 'UAE Emerald' },
  { value: 'slate', label: 'Executive Slate' },
  { value: 'rose', label: 'Crimson Accent' },
  { value: 'violet', label: 'Obsidian Graphite' },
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

/** Corporate Executive Launcher Tile (14px architectural card, 42px icon tile, inline Pin/Star/Edit controls) */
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
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group relative h-full rounded-[14px] transition-opacity ${dragging ? 'opacity-45' : ''} ${app.isHidden ? 'opacity-55' : ''}`}
    >
      <Link
        to={app.landing}
        draggable={false}
        title={app.blurb}
        onMouseEnter={() => preloadRoute(app.landing)}
        onFocus={() => preloadRoute(app.landing)}
        data-tone={app.tone ?? 'navy'}
        className={`swk-tone swk-tint-card swk-app-card flex h-full items-center gap-3.5 p-4 pr-12 no-underline ${highlighted ? 'swk-ui-highlighted' : ''}`}
      >
        {editMode && canCustomise && (
          <span className="relative z-10 text-muted cursor-grab shrink-0" title="Drag to reorder">
            <GripVertical size={15} />
          </span>
        )}
        <div className="swk-tone-icon relative z-10 flex size-[42px] shrink-0 items-center justify-center rounded-[10px] transition-colors duration-200">
          <app.icon size={19} strokeWidth={1.8} />
        </div>

        <span className="relative z-10 flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-display text-[14.5px] font-semibold tracking-[-0.015em] text-ink">
              {app.label}
            </span>
            {highlighted && (
              <span className="inline-flex items-center gap-0.5 rounded-[5px] bg-[#121c2b] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] text-[#e6d5b8]">
                <Star size={9} className="fill-current" /> Pin
              </span>
            )}
            {app.isCustom && (
              <span className="rounded-[5px] bg-[#f7f3eb] border border-[#e3d9c6] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-[#7a5f39]">
                Custom
              </span>
            )}
            {app.isHidden && (
              <span className="rounded-[5px] bg-[#fff1f2] px-2 py-0.5 text-[9px] font-bold uppercase text-[#9f1239]">
                Hidden
              </span>
            )}
            {badge}
          </span>
          <span className="line-clamp-1 text-[12px] text-muted">{app.blurb}</span>
          {app.items.length > 1 && (
            <span className="swk-tone-ink mt-0.5 inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em]">
              <span className="swk-tone-bar inline-block size-[4px] rounded-[1px]" aria-hidden />
              {app.items.length} screens
            </span>
          )}
        </span>
      </Link>

      {/* Edit Mode Floating Toolbar OR Standard Hover Pin / Star Controls */}
      {editMode && canCustomise ? (
        <div className="absolute right-2 top-2 z-20 flex items-center gap-0.5 rounded-[9px] border border-line-strong bg-card/95 p-1 shadow-md">
          <button
            type="button"
            onClick={onEditModule}
            title={`Rename or recolor ${app.label}`}
            aria-label={`Edit ${app.label}`}
            className="grid size-6 place-items-center rounded-[6px] border-0 bg-transparent text-ink hover:bg-hover cursor-pointer"
          >
            <Edit3 size={11} />
          </button>
          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`}
            aria-label={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`}
            className={`grid size-6 place-items-center rounded-[6px] border-0 bg-transparent hover:bg-hover cursor-pointer ${pinned ? 'text-[#9a7b4f]' : 'text-muted'}`}
          >
            <Pin size={11} />
          </button>
          <button
            type="button"
            onClick={onToggleHide}
            title={app.isHidden ? `Show ${app.label}` : `Hide ${app.label}`}
            aria-label={app.isHidden ? `Show ${app.label}` : `Hide ${app.label}`}
            className="grid size-6 place-items-center rounded-[6px] border-0 bg-transparent text-ink hover:bg-hover cursor-pointer"
          >
            {app.isHidden ? <EyeOff size={11} className="text-[#9f1239]" /> : <Eye size={11} />}
          </button>
          {app.isCustom && (
            <button
              type="button"
              onClick={onDeleteCustom}
              title={`Delete ${app.label} permanently`}
              aria-label={`Delete ${app.label}`}
              className="grid size-6 place-items-center rounded-[6px] border-0 bg-transparent text-[#9f1239] hover:bg-[#fff1f2] cursor-pointer"
            >
              <Trash2 size={11} />
            </button>
          )}
        </div>
      ) : (
        <div className="absolute right-2.5 top-1/2 z-20 -translate-y-1/2 flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? `Unpin ${app.label}` : `Pin ${app.label} to Quick-Launch Bar`}
            aria-label={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`}
            className={`grid size-6 place-items-center rounded-[7px] border transition-colors cursor-pointer ${
              pinned
                ? 'border-[#121c2b] bg-[#121c2b] text-[#e6d5b8] opacity-100'
                : 'border-line bg-card text-muted opacity-0 max-md:opacity-90 group-hover:opacity-100 focus:opacity-100 hover:border-[#121c2b] hover:bg-[#121c2b] hover:text-white'
            }`}
          >
            <Pin size={11} />
          </button>
          <button
            type="button"
            onClick={onToggleHighlight}
            title={highlighted ? `Remove highlight on ${app.label}` : `Highlight ${app.label}`}
            aria-label={highlighted ? `Remove highlight on ${app.label}` : `Highlight ${app.label}`}
            className={`grid size-6 place-items-center rounded-[7px] border transition-colors cursor-pointer ${
              highlighted
                ? 'border-[#9a7b4f] bg-[#121c2b] text-[#c8a870] opacity-100 dark:border-[#c8a870] dark:bg-[#c8a870] dark:text-[#111824]'
                : 'border-line bg-card text-muted opacity-0 max-md:opacity-90 group-hover:opacity-100 focus:opacity-100 hover:border-[#121c2b] hover:bg-[#121c2b] hover:text-white'
            }`}
          >
            <Star size={11} className={highlighted ? 'fill-current' : ''} />
          </button>
          <span
            aria-hidden="true"
            title="Drag card to reorder"
            className="grid size-5 place-items-center rounded text-[10px] text-muted cursor-grab opacity-0 group-hover:opacity-60"
          >
            <GripVertical size={12} />
          </span>
        </div>
      )}
    </div>
  )
}

export function Launcher() {
  const { me, meta, can } = useMeta()
  const uiCustom = useUiCustomization()
  const sipSnap = useSipClient()
  const toast = useToast()
  const qc = useQueryClient()
  const nav = useNavigate()
  const reduce = useReducedMotion()
  const [animate] = useState(() => !entrancePlayed)
  const [dragAppKey, setDragAppKey] = useState<string | null>(null)
  useEffect(() => {
    entrancePlayed = true
  }, [])

  const [query, setQuery] = useState('')
  const isPhone = useIsPhone()
  const [cat, setCat] = useState('all')
  const isStaff = Boolean(me?.id && !me?.party_id)
  const restricted = isRestrictedStaffUser(me)
  const guideOn = useGuideMode()
  const canCustomise = Boolean(meta?.canCustomise)

  // God-Level Module Customiser state
  const [editModules, setEditModules] = useState(false)
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [editingMod, setEditingMod] = useState<DisplayApp | null>(null)
  const [draftLabel, setDraftLabel] = useState('')
  const [draftBlurb, setDraftBlurb] = useState('')
  const [draftTone, setDraftTone] = useState<ModuleTone>('navy')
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

  const layoutVersion = useNavLayout()
  const apps = useMemo(() => launcherApps(can, me), [can, me, layoutVersion])
  const coreSuiteApps = useMemo(() => {
    const order = ['messages', 'work', 'phone']
    return order
      .map(k => apps.find(a => a.key === k))
      .filter((a): a is LauncherApp => Boolean(a))
  }, [apps])

  const hiddenNavSet = useMemo(() => new Set(uiCustom.prefs.pinning.hiddenNav ?? []), [uiCustom.prefs.pinning.hiddenNav])

  const workspaceApps = useMemo<DisplayApp[]>(() => {
    const builtIns: DisplayApp[] = apps
      .filter(a => !SWK_CORE_SUITE_KEYS.has(a.key))
      .map(a => {
        const ov = modStore.overrides[a.key]
        const isHidden = Boolean(ov?.hidden) || hiddenNavSet.has(`app:${a.key}`)
        return {
          ...a,
          label: ov?.label || a.label,
          blurb: ov?.blurb || a.blurb,
          tone: ov?.tone || 'navy',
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
        tone: ov?.tone || m.tone || 'navy',
        items: [{ label: m.label, to: `/custom/${m.slug}`, icon: Icon, desc: m.blurb }],
        landing: `/custom/${m.slug}`,
        isCustom: true,
        isHidden: Boolean(ov?.hidden),
        ownerOnly: m.ownerOnly,
        customDef: m,
      }
    })

    const combined = [...builtIns, ...customs].filter(a => canCustomise || !a.isHidden)
    const customOrder = modStore.order.length > 0 ? modStore.order : uiCustom.prefs.pinning.appOrder
    if (!customOrder.length) return combined
    const rank = new Map(customOrder.map((k, i) => [k, i]))
    return [...combined].sort((a, b) => {
      const ra = rank.has(a.key) ? rank.get(a.key)! : 999
      const rb = rank.has(b.key) ? rank.get(b.key)! : 999
      return ra - rb
    })
  }, [apps, modStore, hiddenNavSet, canCustomise, uiCustom.prefs.pinning.appOrder])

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
    if (canCustomise) void mutateModules({ action: 'reorder', order: next }, 'Module order saved across all devices')
  }

  const openAddModule = () => {
    setDraftLabel('')
    setDraftBlurb('')
    setDraftTone('navy')
    setDraftIcon('Layers')
    setDraftOwnerOnly(false)
    setAddModalOpen(true)
  }

  const openEditModule = (a: DisplayApp) => {
    setEditingMod(a)
    setDraftLabel(a.label)
    setDraftBlurb(a.blurb)
    setDraftTone(a.tone ?? 'navy')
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

  const needle = query.trim().toLocaleLowerCase()
  const activeCat = CATEGORY_FILTERS.find(c => c.id === cat) ?? CATEGORY_FILTERS[0]!
  const shownApps = workspaceApps.filter(a => {
    const matchText = !needle || a.label.toLocaleLowerCase().includes(needle) || a.blurb.toLocaleLowerCase().includes(needle)
    const matchCat = Boolean(needle) || cat === 'all' || a.isCustom || activeCat.keys.includes(a.key)
    return matchText && matchCat
  })
  const shownSuiteApps = coreSuiteApps.filter(a => {
    if (!needle) return true
    const m = CORE_SUITE_META[a.key]
    return (
      a.label.toLocaleLowerCase().includes(needle) ||
      a.blurb.toLocaleLowerCase().includes(needle) ||
      (m?.brandName.toLocaleLowerCase().includes(needle) ?? false) ||
      (m?.tagline.toLocaleLowerCase().includes(needle) ?? false)
    )
  })
  const features = needle
    ? apps
        .flatMap(a => a.items.map(i => ({ ...i, app: a.label })))
        .filter(i => i.label.toLocaleLowerCase().includes(needle) || (i.desc ?? '').toLocaleLowerCase().includes(needle))
        .slice(0, 8)
    : []

  const firstName = (me?.name || '').split(' ')[0]
  const openFirst = () => {
    const target = features[0]?.to ?? shownApps[0]?.landing ?? shownSuiteApps[0]?.landing
    if (target) nav(target)
  }

  const kpis = dashQ.data?.kpis ?? {}
  const leadCount = Number(kpis.leads_today ?? 0)
  const ownerDecisions: OwnerDecisionCounts | null =
    dashQ.data?.role_profile === 'owner' ? (dashQ.data?.role_data?.governance?.owner_decisions ?? null) : null
  const viewingCount = Number(kpis.viewings_week ?? 0)
  const offerCount = Number(kpis.offers_pending ?? 0)
  const role: RoleProfile = restricted ? 'restricted' : ((dashQ.data?.role_profile as RoleProfile) || 'agent')
  const heroTiles: { label: string; value: number | string; hint: string; to: string }[] = restricted
    ? [
        { label: 'Unread', value: unread, hint: 'SWK Inside messages', to: '/chat' },
        { label: 'My apps', value: apps.length, hint: 'Screens you can open', to: '/home' },
      ]
    : [
        { label: 'Leads today', value: leadCount, hint: 'New enquiries', to: '/e/leads' },
        { label: 'Viewings 7 days', value: viewingCount, hint: 'Booked this week', to: '/e/viewings' },
        { label: 'Offers', value: offerCount, hint: 'Waiting for an answer', to: '/e/offers' },
        ownerDecisions
          ? { label: 'Decisions', value: ownerDecisions.total, hint: 'Waiting for you', to: ownerDecisionLink(ownerDecisions) }
          : { label: 'Unread', value: unread, hint: 'SWK Inside messages', to: '/chat' },
      ]

  const container = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.015, delayChildren: 0.01 } } }
  const rise = { hidden: reduce ? { opacity: 0 } : { opacity: 0, y: 6 }, show: { opacity: 1, y: 0, transition: { duration: 0.2, ease: SWISS_EASE } } }

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 pb-10">
      {/* ============================================================ 1. PHONE HERO OR DESKTOP 12-COL SPLIT HERO */}
      {isPhone ? (
        <PhoneHomeHero
          showWork={isStaff && !restricted}
          greeting={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
          dateLabel={todayLabel()}
          stats={restricted
            ? [{ label: 'Unread', value: unread }, { label: 'Apps', value: apps.length }, { label: 'Zone', value: 'GST +4' }]
            : [{ label: 'Leads today', value: leadCount }, { label: 'Viewings 7d', value: viewingCount }, { label: 'Offers', value: offerCount }]}
          decisions={ownerDecisions ? { total: ownerDecisions.total, summary: ownerDecisionSummary(ownerDecisions), to: ownerDecisionLink(ownerDecisions) } : null}
          unread={unread}
          dashboardTo={restricted ? '/my-deals' : '/dashboard'}
          dashboardLabel={restricted ? 'My deals' : 'Dashboard'}
          carryOn={lastVisit ? { to: lastVisit.to, label: lastVisit.label, icon: lastVisit.icon } : null}
          query={query}
          onQuery={setQuery}
          onSubmit={openFirst}
          categories={CATEGORY_FILTERS}
          activeCategory={cat}
          onCategory={setCat}
        />
      ) : (
        <motion.section
          className="grid gap-4 lg:grid-cols-12 items-stretch"
          initial={animate ? { opacity: 0, y: 6 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: SWISS_EASE }}
        >
          {/* Left 8 Cols: Executive Obsidian Hero Card with Subtle SWK Architectural Emblem & Inline Search */}
          <div className="swk-gloss-black relative lg:col-span-8 flex flex-col justify-between gap-5 p-6 sm:p-7">
            <img
              src={BRAND.monoWhite}
              alt=""
              aria-hidden
              className="pointer-events-none select-none absolute -right-6 -bottom-8 h-56 w-auto opacity-[0.045]"
            />
            <div className="relative z-[1] flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-2 rounded-[7px] bg-white/10 border border-[#c8a870]/25 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#e6d5b8]">
                  <span className="size-1.5 rounded-full bg-[#4ade80]" /> SWK Properties · Dubai · {todayLabel()}
                </span>
                <h1 className="mt-3.5 m-0 font-display text-[26px] sm:text-[32px] font-semibold tracking-[-0.035em] text-white leading-[1.08]">
                  {greeting()}
                  {firstName ? `, ${firstName}` : ''}
                </h1>
                <p className="mt-1.5 mb-0 text-[13.5px] text-white/75 leading-relaxed">
                  Pick a workspace, manage today&apos;s assigned tasks, or search for any screen.
                </p>
              </div>
              <span className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleGuideMode}
                aria-pressed={guideOn}
                className={`inline-flex items-center gap-1.5 rounded-[9px] border px-4 py-2 text-xs font-bold transition cursor-pointer ${guideOn ? 'border-[#c8a870] bg-[#c8a870] text-[#111824]' : 'border-white/20 bg-white/8 text-white/90 hover:bg-white/16'}`}
              >
                ? Guide {guideOn ? 'ON' : 'OFF'}
              </button>
              <Link
                to={lastVisit ? lastVisit.to : restricted ? '/my-deals' : '/pipeline'}
                onMouseEnter={() => preloadRoute(lastVisit ? lastVisit.to : restricted ? '/my-deals' : '/pipeline')}
                className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#c8a870]/16 hover:bg-[#c8a870]/28 border border-[#c8a870]/35 px-4 py-2 text-xs font-bold text-[#f3e6cc] no-underline transition shrink-0"
              >
                <KanbanSquare size={14} /> {lastVisit ? lastVisit.label : restricted ? 'My Deals' : 'Deals Board'} <ArrowUpRight size={13} />
              </Link>
              </span>
            </div>

            <div className={`relative z-[1] grid gap-2.5 grid-cols-2 ${heroTiles.length > 2 ? 'xl:grid-cols-4' : ''}`}>
              {heroTiles.map(t => (
                <Link key={t.label} to={t.to} onMouseEnter={() => preloadRoute(t.to)} className="group rounded-[12px] border border-white/14 bg-white/[0.06] px-3.5 py-3 no-underline transition hover:bg-white/12 hover:border-[#c8a870]/50">
                  <span className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.1em] text-[#e6d5b8]">{t.label}<ArrowUpRight size={12} className="opacity-60 group-hover:opacity-100" /></span>
                  <span className="mt-1 block font-mono text-[24px] font-semibold tabular-nums leading-none text-white">{t.value}</span>
                  <span className="mt-1 block truncate text-[11px] text-white/60">{t.hint}</span>
                </Link>
              ))}
            </div>

            <div className="relative z-[1] space-y-3">
              <form className="relative flex items-center gap-2" role="search" onSubmit={e => { e.preventDefault(); openFirst() }}>
                <div className="relative flex-1 min-w-0" data-keep-white="1">
                  <Search size={16} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6b7280]" />
                  <input
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Escape') setQuery('') }}
                    placeholder="Search apps and screens…"
                    aria-label="Search apps and features"
                    autoComplete="off"
                    data-keep-white="1"
                    className="h-11 w-full rounded-[10px] border border-white/20 bg-white pl-10 pr-10 text-[13.5px] text-[#111824] outline-none no-focus-outline placeholder:text-[#6b7280] focus:ring-2 focus:ring-[#c8a870]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-[7px] bg-[#f0eee8] text-[#111824] cursor-pointer border-0"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <Link
                  to="/utilities/search"
                  title="Advanced Unified Search"
                  className="flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-white/18 bg-white/12 text-[#e6d5b8] no-underline transition hover:bg-white/22"
                >
                  <SlidersHorizontal size={16} />
                </Link>
              </form>

              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORY_FILTERS.map(c => {
                  const active = cat === c.id && !needle
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-keep-white={active ? '1' : undefined}
                      onClick={() => { setQuery(''); setCat(c.id) }}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-[8px] px-3 py-1 text-[11.5px] font-semibold border cursor-pointer transition ${
                        active
                          ? 'border-[#c8a870] bg-[#c8a870] text-[#111824] shadow-sm'
                          : 'border-white/14 bg-white/8 text-white/85 hover:bg-white/16 hover:text-white'
                      }`}
                    >
                      {c.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Inline Matching Workflow Pages inside Hero Card */}
            {features.length > 0 && (
              <ul className="relative z-[1] m-0 list-none p-0 grid gap-2 sm:grid-cols-2">
                {features.map(f => (
                  <li key={f.to}>
                    <Link
                      to={f.to}
                      className="group flex items-center gap-3 rounded-[11px] bg-white/10 hover:bg-white/16 px-3.5 py-2.5 text-white no-underline transition"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-[#c8a870]/16 text-[#c8a870]">
                        <f.icon size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <b className="block text-[13.5px] font-semibold text-white truncate">{f.label}</b>
                        <small className="block text-[11.5px] text-white/70 truncate">{f.desc ?? f.app}</small>
                      </span>
                      <span className="rounded-[6px] bg-white/12 px-2 py-0.5 text-[10px] font-medium text-white/90 shrink-0">
                        {f.app}
                      </span>
                      <ArrowUpRight size={14} className="text-[#c8a870] shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Right 4 Cols: Today · At A Glance Corporate Panel */}
          <div data-tone="gold" className="swk-tone swk-tint-panel lg:col-span-4 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="swk-tone-icon grid h-10 w-10 shrink-0 place-items-center rounded-[10px]">
                  <LayoutDashboard size={18} />
                </span>
                <div>
                  <div className="swk-tone-ink inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em]">
                    <LiveStatusDot /> Today
                  </div>
                  <h2 className="m-0 mt-0.5 text-[18px] font-semibold tracking-[-0.02em] text-ink leading-snug">
                    At a glance
                  </h2>
                </div>
              </div>
              <Link to={restricted ? '/reception-qr' : '/dashboard'} className="btn sm no-underline">
                {restricted ? 'Check-In' : 'Dashboard'} <ArrowRight size={12} />
              </Link>
            </div>

            <div className="grid gap-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">Carry on where you left off</span>
              {recents.length === 0 ? (
                <p className="m-0 text-[12.5px] text-muted">Screens you open will appear here, so you can go back in one click.</p>
              ) : (
                recents.slice(0, 3).map(r => (
                  <Link key={r.to} to={r.to} onMouseEnter={() => preloadRoute(r.to)} className="swk-tint-row flex items-center gap-2.5 rounded-[10px] px-3 py-2 no-underline">
                    <r.icon size={15} className="shrink-0 text-[#9a7b4f]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-semibold text-ink">{r.label}</span>
                      <span className="block truncate text-[11px] text-muted">{r.section}</span>
                    </span>
                    <ArrowRight size={13} className="shrink-0 text-ink" />
                  </Link>
                ))
              )}
            </div>

            {ownerDecisions && (
              <Link
                to={ownerDecisionLink(ownerDecisions)}
                data-testid="owner-decisions"
                className={`swk-tint-row flex items-center gap-3 px-3.5 py-2.5 rounded-[10px] no-underline ${
                  ownerDecisions.total > 0 ? '!border-[#9f1239]/30 !bg-[#9f1239]/[0.06]' : ''
                }`}
              >
                <ShieldCheck size={17} className={ownerDecisions.total > 0 ? 'text-[#9f1239] shrink-0' : 'text-[#166534] shrink-0'} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-ink">
                    {ownerDecisions.total > 0 ? `${ownerDecisions.total} waiting for your decision` : 'Owner Decisions'}
                  </span>
                  <span className="block truncate text-[11.5px] text-muted">{ownerDecisionSummary(ownerDecisions)}</span>
                </span>
                <ArrowRight size={14} className="shrink-0 text-ink" />
              </Link>
            )}

            <div className="flex flex-wrap gap-1.5 pt-3 border-t border-line">
              <Link to="/reception-qr" className="btn outline sm no-underline">
                <QrCode size={13} /> Check in
              </Link>
              <Link to="/chat" className="btn outline sm no-underline">
                <MessagesSquare size={13} /> Inside {unread > 0 ? `(${unread})` : ''}
              </Link>
              <Link to="/mobile-apps" onMouseEnter={() => preloadRoute('/mobile-apps')} className="btn outline sm no-underline">
                <Navigation size={13} /> Mobile Apps
              </Link>
              <button type="button" onClick={uiCustom.openDrawer} className="btn outline sm">
                <Palette size={13} /> Customise
              </button>
            </div>
          </div>
        </motion.section>
      )}

      {/* ============================================================ 2. TODAY'S BOARD & STICKY WALL */}
      {!needle && isStaff && <StartHereCard role={role} />}
      <MyWarningsBanner />
      {!needle && <HomeBoard />}

      {/* ============================================================ 2B. PINNED SHORTCUTS STRIP */}
      {!needle && uiCustom.prefs.pinning.pinnedItems.length > 0 && uiCustom.prefs.pinning.dockPosition === 'hidden' && (
        <section aria-label="Pinned shortcuts" data-tone="gold" className="swk-tone swk-tint-panel px-4 py-3 flex flex-wrap items-center gap-2">
          <span className="swk-tone-ink inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] mr-1">
            <Pin size={12} /> Pinned
          </span>
          {uiCustom.prefs.pinning.pinnedItems.map(item => (
            <Link
              key={item.id}
              to={item.to}
              onMouseEnter={() => preloadRoute(item.to)}
              style={item.accentColor ? { borderColor: item.accentColor } : undefined}
              className={`inline-flex items-center gap-1.5 rounded-[8px] border border-line bg-card px-3 py-1 text-xs font-semibold text-ink no-underline hover:border-[#9a7b4f] ${
                item.highlighted ? 'swk-ui-highlighted' : ''
              }`}
            >
              {item.highlighted && <Star size={11} className="fill-[#9a7b4f] text-[#9a7b4f]" />}
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={uiCustom.openDrawer}
            className="ml-auto btn outline sm"
          >
            <Palette size={11} /> Manage Pins
          </button>
        </section>
      )}

      {/* ============================================================ 3. ALL SECTIONS MODULE DIRECTORY (GOD-LEVEL CUSTOMISABLE) */}
      {shownApps.length > 0 || editModules ? (
        <div>
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                  {modStore.eyebrow || 'Sections'}
                </div>
                <h2 className="m-0 mt-0.5 text-[18px] font-semibold tracking-[-0.025em] text-ink">
                  {needle ? 'Matching sections' : cat === 'all' ? (modStore.heading || 'All sections') : activeCat.label}
                </h2>
              </div>
              {canCustomise && editModules && (
                <button
                  type="button"
                  onClick={renameAllSectionsHeader}
                  className="btn outline sm"
                >
                  <Edit3 size={11} /> Rename heading
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canCustomise && (
                <>
                  <button type="button" onClick={openAddModule} className="btn sm">
                    <Plus size={13} /> Add Module
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditModules(v => !v)}
                    className={`btn sm ${editModules ? '' : 'outline'}`}
                  >
                    <Edit3 size={12} /> {editModules ? 'Done Editing Modules' : 'Edit Modules'}
                  </button>
                </>
              )}
              <span className="rounded-[7px] border border-line bg-card px-2.5 py-1 font-mono text-[11px] font-medium text-muted">
                {shownApps.length} {shownApps.length === 1 ? 'module' : 'modules'}
              </span>
            </div>
          </div>

          {editModules && canCustomise && (
            <div className="mb-3 rounded-[12px] border border-[#e3d9c6] bg-[#f7f3eb] px-4 py-2.5 text-xs text-[#111824] dark:border-[#c8a870]/25 dark:bg-[#c8a870]/12 dark:text-[#f4f3ef] flex flex-wrap items-center justify-between gap-2">
              <span>
                <b>Module Customiser Active:</b> Drag any module card onto another to reorder, click <b>Pencil</b> to rename/recolor, <b>Eye</b> to hide/show, <b>Pin</b> to lock at top, or <b>+ Add Module</b> to create your own persistent workspace.
              </span>
            </div>
          )}

          {/* Exact `section[aria-label="Apps"]` contract preserved for CI */}
          <motion.section
            aria-label="Apps"
            className="swk-apps-grid grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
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
                  editMode={editModules}
                  canCustomise={canCustomise}
                  onTogglePin={() =>
                    uiCustom.togglePinItem({
                      id: a.landing,
                      label: a.label,
                      to: a.landing,
                      highlighted: false,
                    })
                  }
                  onToggleHighlight={() => uiCustom.toggleAppHighlight(a.key)}
                  onEditModule={() => openEditModule(a)}
                  onToggleHide={() => void toggleHideModule(a)}
                  onDeleteCustom={() => {
                    if (window.confirm(`Delete custom module "${a.label}" permanently?`)) {
                      void mutateModules({ action: 'delete_module', key: a.key }, `Deleted "${a.label}"`)
                    }
                  }}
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
                      <span className="rounded-[5px] bg-[#121c2b] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#e6d5b8]">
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

            {editModules && canCustomise && (
              <button
                type="button"
                onClick={openAddModule}
                className="flex min-h-[82px] items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-[#9a7b4f]/45 bg-[#f7f3eb]/70 hover:bg-[#f7f3eb] p-4 text-xs font-bold text-[#7a5f39] dark:border-[#c8a870]/35 dark:bg-[#c8a870]/12 dark:hover:bg-[#c8a870]/20 dark:text-[#c8a870] cursor-pointer transition"
              >
                <Plus size={16} /> Add New Custom Module
              </button>
            )}
          </motion.section>
        </div>
      ) : (
        <div className="swk-tint-panel p-8 text-center text-sm text-muted">
          No app or screen matches &ldquo;{query}&rdquo;.
        </div>
      )}

      {/* ============================================================ 4. RESTRICTED STAFF QUICK STRIP */}
      {!needle && restricted && (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {[
            { to: '/reception-qr', icon: QrCode, title: 'Office QR Check-In', sub: 'Daily office attendance scan', tone: 'gold' },
            { to: '/field-duty', icon: CalendarCheck, title: 'Field Duty GPS', sub: 'Start property viewing tracking', tone: 'navy' },
            { to: '/market', icon: LineChart, title: 'Dubai Market Pulse', sub: 'Live PSF prices & rental yields', tone: 'emerald' },
          ].map(card => (
            <Link
              key={card.to}
              to={card.to}
              data-tone={card.tone}
              className="swk-tone swk-tint-card group p-4 no-underline flex items-center gap-3.5"
            >
              <span className="swk-tone-icon size-[44px] rounded-full grid place-items-center shrink-0">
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

      {/* ============================================================ 5. SWK CORE SUITE */}
      {shownSuiteApps.length > 0 && (
        <TonePanel
          ariaLabel="SWK Core Suite"
          tone="navy"
          icon={<MessagesSquare size={17} />}
          eyebrow="Communications & Productivity"
          title="SWK Inside · SWK Work · SWK Phone"
          actions={
            <span className="swk-tone-chip inline-flex items-center gap-2 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em]">
              <LiveStatusDot /> Dedicated SWK Suite
            </span>
          }
        >
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {shownSuiteApps.map(app => {
              const m = CORE_SUITE_META[app.key]
              if (!m) return null
              const SuiteIcon = m.icon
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
                  data-tone={app.key === 'messages' ? 'emerald' : app.key === 'work' ? 'navy' : 'gold'}
                  className={`swk-tone swk-tint-card group flex flex-col justify-between gap-4 p-5 no-underline ${
                    suiteHighlighted ? 'swk-ui-highlighted' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="swk-tone-icon flex size-[44px] shrink-0 items-center justify-center rounded-full">
                      <SuiteIcon size={18} strokeWidth={1.8} />
                    </span>
                    <span className="swk-tone-chip inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[10.5px] font-semibold">
                      {app.key === 'messages' && unread > 0 && <span className="swk-tone-bar size-1.5 rounded-full" />}
                      {statusText}
                    </span>
                  </div>

                  <div>
                    <div className="swk-tone-ink text-[10px] font-semibold uppercase tracking-[0.1em]">
                      {m.eyebrow}
                    </div>
                    <h3 className="m-0 mt-1 text-[16.5px] font-semibold tracking-[-0.02em] text-ink">
                      {m.brandName}
                    </h3>
                    <p className="m-0 mt-1 text-[12.5px] leading-relaxed text-body">
                      {m.tagline}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-line flex items-center justify-between text-[12px] font-semibold text-ink">
                    <span>{m.ctaLabel}</span>
                    <span className="swk-tone-icon inline-flex size-7 items-center justify-center rounded-full">
                      <ArrowRight size={13} />
                    </span>
                  </div>
                </Link>
              )
            })}
          </div>
        </TonePanel>
      )}

      {/* Expense sheet at the bottom of Home (BETTERWAYOS parity) */}
      {isStaff && !restricted && !query && <HomeExpenseSheet />}

      {/* ============================================================ ADD CUSTOM MODULE MODAL */}
      {addModalOpen && (
        <Modal open onClose={() => setAddModalOpen(false)} width={520} title="Add a New Module to All Sections">
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="label">Module Name *</span>
              <input
                className="input"
                maxLength={80}
                value={draftLabel}
                onChange={e => setDraftLabel(e.target.value)}
                placeholder="e.g. UAE Reference Hub, Private Tracker, Developer Vault…"
              />
            </label>
            <label className="block space-y-1">
              <span className="label">Short Description</span>
              <input
                className="input"
                maxLength={180}
                value={draftBlurb}
                onChange={e => setDraftBlurb(e.target.value)}
                placeholder="Sub-pages, Excel sheets, data tables, KPI dashboards…"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="label">Card Accent Tone</span>
                <select className="select" value={draftTone} onChange={e => setDraftTone(e.target.value as ModuleTone)}>
                  {TONE_OPTIONS.map(t => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="label">Icon</span>
                <select className="select" value={draftIcon} onChange={e => setDraftIcon(e.target.value)}>
                  {Object.keys(CUSTOM_ICON_MAP).map(ic => (
                    <option key={ic} value={ic}>{ic}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
              <input type="checkbox" checked={draftOwnerOnly} onChange={e => setDraftOwnerOnly(e.target.checked)} />
              Owner-only private module (hidden from non-Owner staff)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn outline" onClick={() => setAddModalOpen(false)}>Cancel</button>
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  if (!draftLabel.trim()) {
                    toast.error('Enter a module name')
                    return
                  }
                  const ok = await mutateModules(
                    {
                      action: 'add_module',
                      label: draftLabel.trim(),
                      blurb: draftBlurb.trim(),
                      tone: draftTone,
                      iconName: draftIcon,
                      ownerOnly: draftOwnerOnly,
                    },
                    `Module "${draftLabel.trim()}" added to All sections`,
                  )
                  if (ok) setAddModalOpen(false)
                }}
              >
                Create Module
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ============================================================ EDIT / RENAME / RECOLOR MODULE MODAL */}
      {editingMod && (
        <Modal open onClose={() => setEditingMod(null)} width={520} title={`Customise Module · ${editingMod.label}`}>
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="label">Module Name *</span>
              <input className="input" maxLength={80} value={draftLabel} onChange={e => setDraftLabel(e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="label">Subtitle / Description</span>
              <input className="input" maxLength={180} value={draftBlurb} onChange={e => setDraftBlurb(e.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="label">Card Accent Tone</span>
                <select className="select" value={draftTone} onChange={e => setDraftTone(e.target.value as ModuleTone)}>
                  {TONE_OPTIONS.map(t => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </label>
              {editingMod.isCustom && (
                <label className="block space-y-1">
                  <span className="label">Icon</span>
                  <select className="select" value={draftIcon} onChange={e => setDraftIcon(e.target.value)}>
                    {Object.keys(CUSTOM_ICON_MAP).map(ic => (
                      <option key={ic} value={ic}>{ic}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {editingMod.isCustom && (
              <label className="flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                <input type="checkbox" checked={draftOwnerOnly} onChange={e => setDraftOwnerOnly(e.target.checked)} />
                Owner-only private module
              </label>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {!editingMod.isCustom ? (
                <button
                  type="button"
                  className="btn outline"
                  onClick={async () => {
                    const ok = await mutateModules(
                      { action: 'override_module', key: editingMod.key, reset: true },
                      'Restored default module name & style',
                    )
                    if (ok) setEditingMod(null)
                  }}
                >
                  Reset to Default
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button type="button" className="btn outline" onClick={() => setEditingMod(null)}>Cancel</button>
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    if (!draftLabel.trim()) {
                      toast.error('Module name cannot be empty')
                      return
                    }
                    const payload = editingMod.isCustom
                      ? {
                          action: 'update_module',
                          key: editingMod.key,
                          label: draftLabel.trim(),
                          blurb: draftBlurb.trim(),
                          tone: draftTone,
                          iconName: draftIcon,
                          ownerOnly: draftOwnerOnly,
                        }
                      : {
                          action: 'override_module',
                          key: editingMod.key,
                          label: draftLabel.trim(),
                          blurb: draftBlurb.trim(),
                          tone: draftTone,
                        }
                    const ok = await mutateModules(payload, 'Module updated across all devices')
                    if (ok) setEditingMod(null)
                  }}
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
