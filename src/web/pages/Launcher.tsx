import { useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  Clock,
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
  MessagesSquare,
  Pin,
  Plus,
  Search,
  ShieldCheck,
  Star,
  StickyNote,
  Table,
  Target,
  Trash2,
  X,
  type LucideIcon,
  FileCheck,
  Upload,
} from 'lucide-react'
import { HomeBoard, HomeTeam } from '../components/HomeBoard'
import { HomeExpenseSheet } from '../components/HomeExpenseSheet'
import { HomeNotificationsCard } from '../components/HomeNotificationsCard'
import { MobileAppHomeCard } from '../components/MobileAppHomeCard'
import { MyWarningsBanner } from './swk/MyWarningsPage'
import { SovereignWelcomeBanner, type WelcomeMetricPill } from '../components/os/SovereignWelcomeBanner'
import { AppTileIcon3d } from '../components/Animated3dAppIcon'
import { CorporatePageTransition, SpotlightSurface, SWK_EASE } from '../components/ui/CorporatePrimitives21'
import { ownerDecisionLink, ownerDecisionSummary, type OwnerDecisionCounts } from '@/lib/ownerDecisions'
import { useMeta } from '../lib/meta'
import { get, post } from '../lib/api'
import { useToast } from '../lib/toast'
import { preloadRoute } from '../lib/prefetch'
import { useUiCustomization } from '../lib/uiCustomization'
import { LAUNCHER_CATEGORIES, launcherApps, recentItems, type LauncherApp } from '../swk/nav'
import { isRestrictedStaffUser, isOwnerSwkUser, isIndependentExecutiveUser, canUseSalesDesk } from '@shared/access'
import { canAddInventory } from '@shared/os-menu'
import { useNavLayout } from '@/lib/navLayout'
import { TOGGLE_SWK_PAGE_EDIT } from '../components/PageSectionEditor'
import { ActionButton, Modal, SectionCard } from '../ui/kit'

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
  { value: 'emerald', label: 'Institutional Sapphire' },
  { value: 'gold', label: 'Glacial Chrome' },
  { value: 'navy', label: 'Midnight Navy' },
  { value: 'slate', label: 'Executive Slate' },
  { value: 'rose', label: 'Alert Crimson' },
  { value: 'violet', label: 'Executive Indigo' },
]

function accentForTone(tone?: ModuleTone, catId?: string): string {
  if (tone === 'navy') return 'navy'
  if (tone === 'gold') return 'chrome'
  if (tone === 'rose') return 'crimson'
  if (tone === 'slate') return 'slate'
  if (catId === 'finance') return 'emerald'
  if (catId === 'owner') return 'navy'
  if (catId === 'marketing') return 'chrome'
  return 'sapphire'
}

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
  eyebrow: 'Workspaces',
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

/** Betterway OS 4-column SpotlightSurface + 3D Lucide Tile Card in SWK Navy/Sapphire/Chrome */
function AppCard({
  app,
  catId,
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
  catId?: string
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
      className={`group relative h-full transition-opacity ${dragging ? 'opacity-45' : ''} ${app.isHidden ? 'opacity-55' : ''}`}
    >
      <SpotlightSurface
        lift
        className={`swk-tint-card swk-app-card bw-app-card rounded-2xl border border-[var(--bwos-border,#d4e4ee)] bg-[var(--bwos-surface-2,#f5fafe)] hover:bg-[var(--bwos-surface,#FFFFFF)] hover:border-[#35658f]/45 p-3.5 hover:shadow-md h-full ${
          highlighted ? 'swk-ui-highlighted' : ''
        }`}
      >
        <div className="flex items-start gap-3">
          {editMode && canCustomise && (
            <span className="mt-1 text-[var(--bw-muted)] cursor-grab shrink-0" title="Drag to reorder">
              <GripVertical size={14} />
            </span>
          )}
          <Link
            to={app.landing}
            draggable={false}
            title={app.blurb}
            data-pinned={pinned ? 'true' : undefined}
            onMouseEnter={() => preloadRoute(app.landing)}
            onFocus={() => preloadRoute(app.landing)}
            onTouchStart={() => preloadRoute(app.landing)}
            className="flex items-start gap-3 flex-1 min-w-0 no-underline pr-6"
          >
            <AppTileIcon3d icon={<app.icon className="w-5 h-5" strokeWidth={1.9} />} accent={accentForTone(app.tone, catId)} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-sm font-bold text-[var(--bwos-ink,#2f5f8f)] truncate group-hover:text-[#096ca3] dark:group-hover:text-[#4ab1ed] transition-colors">
                  {app.label}
                </span>
                {highlighted && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#2f5f8f] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-[#e7f5fe]">
                    <Star size={8} className="fill-current" /> VIP
                  </span>
                )}
                {app.isCustom && (
                  <span className="rounded-full bg-[#edf7fd] border border-[#bbdcf2] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#096ca3]">
                    Custom
                  </span>
                )}
                {app.isHidden && (
                  <span className="rounded-full bg-rose-500/12 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-700">
                    Hidden
                  </span>
                )}
                {badge}
              </div>
              <p className="m-0 text-[11px] text-[var(--bwos-muted,#445461)] mt-0.5 line-clamp-2 leading-snug">
                {app.blurb}
              </p>
            </div>
          </Link>

          {/* Pin / Highlight / Edit Controls */}
          {editMode && canCustomise ? (
            <div className="absolute right-2 top-2 z-20 flex items-center gap-0.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)]/95 p-0.5 shadow-md">
              <button type="button" onClick={onEditModule} title={`Edit ${app.label}`} aria-label={`Edit ${app.label}`} className="grid size-6 place-items-center rounded-full border-0 bg-transparent text-[var(--bw-ink)] hover:bg-[var(--bw-hover)] cursor-pointer">
                <Edit3 size={11} />
              </button>
              <button type="button" onClick={onTogglePin} title={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`} aria-label={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`} className={`grid size-6 place-items-center rounded-full border-0 bg-transparent hover:bg-[var(--bw-hover)] cursor-pointer ${pinned ? 'text-[#096ca3] dark:text-[#4ab1ed]' : 'text-[var(--bw-muted)]'}`}>
                <Pin size={11} />
              </button>
              <button type="button" onClick={onToggleHide} title={app.isHidden ? `Show ${app.label}` : `Hide ${app.label}`} aria-label={app.isHidden ? `Show ${app.label}` : `Hide ${app.label}`} className="grid size-6 place-items-center rounded-full border-0 bg-transparent text-[var(--bw-ink)] hover:bg-[var(--bw-hover)] cursor-pointer">
                {app.isHidden ? <EyeOff size={11} className="text-rose-600" /> : <Eye size={11} />}
              </button>
              {app.isCustom && (
                <button type="button" onClick={onDeleteCustom} title={`Delete ${app.label}`} aria-label={`Delete ${app.label}`} className="grid size-6 place-items-center rounded-full border-0 bg-transparent text-rose-600 hover:bg-rose-50 cursor-pointer">
                  <Trash2 size={11} />
                </button>
              )}
            </div>
          ) : (
            <div className="absolute right-2 top-2 z-20 flex flex-col gap-1 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={onTogglePin}
                title={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`}
                aria-label={pinned ? `Unpin ${app.label}` : `Pin ${app.label}`}
                className={`p-1 rounded-lg border-0 cursor-pointer transition-colors ${
                  pinned
                    ? 'bg-[#2f5f8f] text-[#e7f5fe]'
                    : 'bg-transparent text-[var(--bwos-muted,#445461)] hover:bg-black/5'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleHighlight}
                title={highlighted ? `Remove highlight on ${app.label}` : `Highlight ${app.label}`}
                aria-label={highlighted ? `Remove highlight on ${app.label}` : `Highlight ${app.label}`}
                className={`p-1 rounded-lg border-0 cursor-pointer transition-colors ${
                  highlighted
                    ? 'bg-[#2f5f8f] text-white'
                    : 'bg-transparent text-[var(--bwos-muted,#445461)] hover:bg-black/5'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${highlighted ? 'fill-current' : ''}`} />
              </button>
            </div>
          )}
        </div>
      </SpotlightSurface>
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
  const [showHidden, setShowHidden] = useState(false)
  const [dragAppKey, setDragAppKey] = useState<string | null>(null)
  const isStaff = Boolean(me?.id && !me?.party_id)
  const restricted = isRestrictedStaffUser(me)
  const isOwner = isOwnerSwkUser(me)
  const isIndependent = isIndependentExecutiveUser(me)
  const canCustomise = Boolean(meta?.canCustomise)

  // Owner Module Customiser state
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
    return [...builtIns, ...customs].filter(a => showHidden || editModules || !a.isHidden)
  }, [apps, modStore, hiddenNavSet, showHidden, editModules])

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

  const recents = useMemo(() => recentItems(can, 6, me), [can, me])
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
  const salesDesk = canUseSalesDesk(me)

  const heroMetrics: WelcomeMetricPill[] = restricted
    ? [
        { label: 'Numbers to call', value: 'My calls', sub: 'Lists given to you', tone: 'gold', href: '/my-calls' },
        salesDesk
          ? { label: 'My day', value: 'Today', sub: 'Calls, follow-ups and plan', tone: 'emerald', href: '/sales-desk' }
          : { label: 'Academy', value: 'Learn', sub: 'Courses & quizzes', tone: 'emerald', href: '/academy' },
        { label: 'My deals', value: dashQ.data?.role_data?.agent_desk?.assigned_vault_deals ?? '—', sub: 'Clients given to you', tone: 'neutral', href: '/my-deals' },
        { label: 'Attendance', value: 'Check in', sub: 'At the office or in the field', tone: 'emerald', href: '/reception-qr' },
      ]
    : [
        { label: 'Leads in progress', value: Number(kpis.ongoing_leads_count ?? 0), sub: 'Being worked on now', tone: 'emerald', href: '/crm' },
        { label: 'Open deals', value: Number(kpis.open_jobs ?? 0), sub: 'On the deals board', tone: 'gold', href: '/pipeline' },
        { label: 'Viewings', value: Number(kpis.viewings_week ?? 0), sub: 'Next 7 days', tone: 'neutral', href: '/e/viewings' },
        ownerDecisions
          ? { label: 'My approvals', value: ownerDecisions.total, sub: 'Waiting for you', tone: 'gold', href: ownerDecisionLink(ownerDecisions) }
          : { label: 'Offers', value: Number(kpis.offers_pending ?? 0), sub: 'Waiting for an answer', tone: 'gold', href: '/e/offers' },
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

  const renderCard = (a: DisplayApp, catId?: string) => (
    <AppCard
      key={a.key}
      app={a}
      catId={catId}
      badge={a.key === 'messages' && unread > 0 ? <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">{unread}</span> : undefined}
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

  const categoryBlocks = useMemo(() => {
    const byKey = new Map(shownApps.map(a => [a.key, a]))
    const assignedKeys = new Set<string>()
    const customOrder = modStore.order.length > 0 ? modStore.order : uiCustom.prefs.pinning.appOrder
    const orderIdx = new Map<string, number>(customOrder.map((k, idx) => [k, idx]))

    const blocks = LAUNCHER_CATEGORIES.map(c => {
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
    if (otherApps.length > 0) {
      blocks.push({
        id: 'assigned',
        title: 'My pages',
        shortLabel: 'My Apps',
        subtitle: 'Pages your role can open',
        keys: otherApps.map(x => x.key),
        items: otherApps,
      })
    }
    return blocks
  }, [shownApps, modStore.order, uiCustom.prefs.pinning.appOrder])

  const customModules = useMemo(() => shownApps.filter(a => a.isCustom), [shownApps])

  return (
    <CorporatePageTransition className="space-y-6 pb-8">
      {!isIndependent && <MyWarningsBanner />}

      <SovereignWelcomeBanner
        guideId="home-welcome"
        title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle={
          isIndependent
            ? 'Your leads, deals, properties and client documents.'
            : restricted
              ? 'Check in, work your day and learn.'
              : 'Here is your day.'
        }
        metrics={heroMetrics}
        actions={
          <>
            <Link
              to={isOwner ? '/owner' : restricted ? '/my-deals' : '/pipeline'}
              className="btn"
            >
              <KanbanSquare className="w-4 h-4" />
              {isOwner ? 'Owner home' : restricted ? 'My deals' : 'Deals board'}
            </Link>
            {!isIndependent && (
              <Link
                to="/get-inside"
                className="btn outline"
              >
                <MessagesSquare className="w-4 h-4" />
                SWK Inside
              </Link>
            )}
            <Link to="/nocs" className="btn outline">
              <FileCheck className="w-4 h-4" />
              Building NOCs
            </Link>
            <Link to="/available-inventory" className="btn outline">
              <Building2 className="w-4 h-4" />
              Available inventory
            </Link>
            {canAddInventory(me) && (
              <Link to="/inventory-lists" className="btn">
                <Upload className="w-4 h-4" />
                Add inventory list
              </Link>
            )}
          </>
        }
      />

      {/* Search & Customise Bar (Matches Betterway OS Launcher) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <form
            role="search"
            className="relative flex-1 max-w-md"
            onSubmit={e => {
              e.preventDefault()
              openFirst()
            }}
          >
            <Search className="w-4 h-4 text-[var(--bwos-muted,#445461)] absolute left-3 top-3 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') setQuery('')
              }}
              placeholder="Find a page or tool"
              aria-label="Search apps and features"
              autoComplete="off"
              className="w-full h-10 pl-9 pr-9 rounded-xl text-sm bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#d4e4ee)] text-[var(--bwos-ink,#2f5f8f)] focus:outline-none focus:border-[#35658f] transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full bg-[var(--bwos-surface-2,#e5f0f7)] text-[var(--bwos-ink,#2f5f8f)] border-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-2">
            {canCustomise && (
              <>
                {editModules && <ActionButton variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} onClick={openAddModule}>
                  Add tile
                </ActionButton>}
                <ActionButton
                  variant={editModules ? 'chrome' : 'secondary'}
                  size="sm"
                  icon={<Edit3 className="w-3.5 h-3.5" />}
                  onClick={() => setEditModules(v => !v)}
                >
                  {editModules ? 'Done' : 'Edit home page'}
                </ActionButton>
              </>
            )}
            {editModules && <ActionButton
              variant="secondary"
              size="sm"
              icon={showHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              onClick={() => setShowHidden(v => !v)}
            >
              {showHidden ? 'Hide hidden tiles' : 'Show hidden tiles'}
            </ActionButton>}
          </div>
        </div>

        {/* Instant Feature Search Matches */}
        {features.length > 0 && (
          <div className="rounded-2xl border border-[var(--bwos-border,#d4e4ee)] bg-[var(--bwos-surface,#FFFFFF)] p-3 shadow-sm">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#096ca3] dark:text-[#4ab1ed] mb-2 px-1">
              Press Enter to open the first one
            </div>
            <ul className="m-0 list-none p-0 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {features.map(f => (
                <li key={f.to}>
                  <Link
                    to={f.to}
                    className="group flex items-center gap-2.5 rounded-xl border border-[var(--bwos-border,#d4e4ee)] bg-[var(--bwos-surface-2,#f5fafe)] hover:border-[#35658f] hover:bg-[var(--bwos-surface,#FFFFFF)] px-3 py-2 text-[var(--bwos-ink,#2f5f8f)] no-underline transition"
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#35658f]/12 text-[#096ca3] dark:bg-[#4ab1ed]/20 dark:text-[#b9dcf2]">
                      <f.icon size={14} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block text-xs font-bold truncate">{f.label}</b>
                      <small className="block text-[10.5px] text-[var(--bwos-muted,#445461)] truncate">{f.desc ?? f.app}</small>
                    </span>
                    <ArrowUpRight size={13} className="text-[#096ca3] dark:text-[#4ab1ed] shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Recently Opened Quick Strip + Owner Decisions Alert */}
        {!needle && (recents.length > 0 || (ownerDecisions && ownerDecisions.total > 0)) && (
          <div className="flex flex-wrap items-center gap-2">
            {ownerDecisions && ownerDecisions.total > 0 && (
              <Link
                to={ownerDecisionLink(ownerDecisions)}
                data-testid="owner-decisions"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs font-bold text-rose-700 dark:text-rose-300 no-underline hover:bg-rose-500/18 transition"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{ownerDecisions.total} awaiting Owner decision</span>
                <span className="hidden sm:inline font-normal opacity-80">· {ownerDecisionSummary(ownerDecisions)}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Link>
            )}
            {recents.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--bwos-muted,#445461)] mr-1">
                  <Clock className="w-3.5 h-3.5" /> Recent:
                </span>
                {recents.slice(0, 5).map(r => (
                  <Link
                    key={r.to}
                    to={r.to}
                    onMouseEnter={() => preloadRoute(r.to)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#d4e4ee)] hover:border-[#35658f] text-xs font-semibold text-[var(--bwos-ink,#2f5f8f)] no-underline transition"
                  >
                    <r.icon className="w-3.5 h-3.5 text-[#096ca3] dark:text-[#4ab1ed]" />
                    <span>{r.label}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 6 Sovereign App Launcher Categories (Exact Betterway SectionCard + 4-Col SpotlightSurface Grid) */}
      <section aria-label="Apps" className="space-y-6">
        {shownApps.length === 0 ? (
          <SectionCard>
            <div className="py-8 text-center text-sm text-[var(--bwos-muted,#445461)]">
              No app or screen matches &ldquo;{query}&rdquo;.
            </div>
          </SectionCard>
        ) : needle ? (
          <SectionCard title="Matching pages" subtitle={`${shownApps.length} found`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {shownApps.map(a => renderCard(a))}
            </div>
          </SectionCard>
        ) : (
          <>
            {categoryBlocks.map((cat, catIdx) => (
              <motion.div
                key={cat.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: Math.min(catIdx * 0.04, 0.2), ease: SWK_EASE }}
              >
                <SectionCard title={cat.title} subtitle={cat.subtitle}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {cat.items.map((item, idx) => (
                      <motion.div
                        key={item.key}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.16), ease: SWK_EASE }}
                      >
                        {renderCard(item, cat.id)}
                      </motion.div>
                    ))}
                  </div>
                </SectionCard>
              </motion.div>
            ))}

            {(customModules.length > 0 || (editModules && canCustomise)) && (
              <SectionCard
                title="Your own tiles"
                subtitle="Pages your company added"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {customModules.map(item => renderCard(item, 'owner'))}
                  {editModules && canCustomise && (
                    <button
                      type="button"
                      onClick={openAddModule}
                      className="flex min-h-[82px] items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#35aded]/60 bg-[#edf7fd] dark:bg-[#172430]/40 p-4 text-xs font-bold text-[#096ca3] dark:text-[#b9dcf2] cursor-pointer"
                    >
                      <Plus size={16} /> Add tile
                    </button>
                  )}
                </div>
              </SectionCard>
            )}
          </>
        )}
      </section>

      {/* Personal Workspace Board */}
      {!needle && <HomeBoard />}

      {/* Betterway 3-Column Bottom Desk Row */}
      {!needle && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <HomeNotificationsCard />
          {!isIndependent && <HomeExpenseSheet mode="compact" />}
          <MobileAppHomeCard />
        </div>
      )}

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
    </CorporatePageTransition>
  )
}
