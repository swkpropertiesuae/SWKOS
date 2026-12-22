import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  Clock,
  Crown,
  Edit3,
  GraduationCap,
  HelpCircle,
  Languages,
  LayoutGrid,
  LifeBuoy,
  Lock,
  LogOut,
  MapPinned,
  Menu,
  Mic,
  MicOff,
  Moon,
  Navigation,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  PhoneOff,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  UserRound,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import { SwkSidebar, SwkSidebarFolderList, useSwkSidebarFolders } from './SwkSidebar'
import { clearClientSessionCaches, useMeta } from '../lib/meta'
import { get, post } from '../lib/api'
import { cls, fmtIsoStamp } from '../lib/format'
import { lang, setLang } from '../lib/i18n'
import { useToast } from '../lib/toast'
import { CorporateFooterBar, Modal } from '../ui/kit'
import { CommandPalette } from './CommandPalette'
import { UaeSearchBar } from './UaeSearchBar'
import { clearRefCache } from './RefSelect'
import { LiveNotifications } from './LiveNotifications'
import { AlarmCenter } from './AlarmCenter'
import { ChatNotifier } from './ChatNotifier'
import { InstallAppBanner } from './InstallGuide'
import { SipSoftphoneDock } from './SipSoftphoneDock'
import { BiometricLockOverlay } from './BiometricLockOverlay'
import { LiveKitCallOverlay } from './LiveKitCallOverlay'
import { StaffPhoto } from './ui/staff-photo'
import { LogoAmbientBackground } from './os/LogoAmbientBackground'
import { CustomiseUiDrawer } from './CustomiseUiDrawer'
import { GuideLayer } from './GuideOverlay'
import { PageSectionEditor, TOGGLE_SWK_PAGE_EDIT } from './PageSectionEditor'
import { PinnedQuickDock } from './PinnedQuickDock'
import { FloatingQuickPad } from './FloatingQuickPad'
import { MobileTabBar } from './MobileTabBar'
import { clearAllUiPrefsCache, useUiCustomization } from '../lib/uiCustomization'
import { useUiCustomiser } from '../context/UiCustomiserContext'
import { isColorDark } from '@shared/ui-customization'
import { clearFastQueryCache, preloadRoute } from '../lib/prefetch'
import { clearMobileSession, lockScreenNow, openManageLockPin, registerNativePush, stopNativeFieldDuty, unregisterNativePush } from '../lib/mobileBridge'
import { sipClient, useSipClient } from '../lib/sipClient'
import { Animated3dAppIcon } from './Animated3dAppIcon'
import { QUICK_CREATE, findNav, isNavItemVisible, launcherApps, rememberVisit } from '../swk/nav'
import { canAccessFieldLiveMap, canPrintReceptionQr, isAllowedPathForRestrictedStaff, isIndependentExecutiveUser, isRestrictedStaffUser, isOwnerSwkUser, canUseSalesDesk } from '@shared/swk-staff-access'
import { SwkLogo } from './SwkBrand'
import { SWK_EASE } from './ui/CorporatePrimitives21'
import { useNavLayout } from '../lib/navLayout'

type LivePulseSummary = {
  ongoingLeadsCount: number
  cancelledLostCount: number
  openDealsCount: number
  openTasksCount: number
}

/**
 * Portals a header popover menu to document.body so it escapes `.swk-top`'s backdrop-filter
 * containing block and clamps strictly within the mobile/desktop viewport (zero off-screen clipping).
 */
function HeaderMenuPortal({
  open,
  onClose,
  triggerRef,
  fullWidthMobile = false,
  className = '',
  style,
  role,
  children,
}: {
  open: boolean
  onClose: () => void
  triggerRef: RefObject<HTMLElement | null>
  fullWidthMobile?: boolean
  className?: string
  style?: React.CSSProperties
  role?: string
  children: ReactNode
}) {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('touchstart', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('touchstart', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, triggerRef])

  if (typeof document === 'undefined') return null
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          role={role}
          className={cls(
            'swk-menu no-print',
            fullWidthMobile
              ? 'left-3 right-3 sm:left-auto sm:right-4 sm:w-[min(400px,calc(100vw-32px))]'
              : 'right-3 sm:right-4',
            className,
          )}
          style={{
            top: 'calc(64px + var(--swk-safe-top, env(safe-area-inset-top, 0px)))',
            ...style,
          }}
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.16, ease: SWK_EASE }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Live Dubai GST clock chip matching Betterway OS's topbar clock pill. */
function DubaiClockPill() {
  const [t, setT] = useState(() => new Date())
  useEffect(() => {
    const i = setInterval(() => setT(new Date()), 10_000)
    return () => clearInterval(i)
  }, [])
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hour12: false }).format(t)
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).format(t)
  return (
    <div
      className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] text-[11px] font-mono-num text-[var(--bwos-ink,#061428)] shrink-0"
      title={`Dubai GST · ${day} · ${time} (UTC+4)`}
    >
      <Clock className="w-3.5 h-3.5 text-[#144272] dark:text-[#5e9ed2]" />
      <span>{time}</span>
      <span className="opacity-55">GST</span>
    </div>
  )
}

function NotificationBell() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLDivElement>(null)
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => get<{ unread: number; rows: any[] }>('/api/notifications'), refetchInterval: 60000 })
  const unread = q.data?.unread ?? 0
  const read = async (ids?: number[]) => {
    await post('/api/notifications/read', ids ? { ids } : { all: true })
    void qc.invalidateQueries({ queryKey: ['notifications'] })
  }
  return (
    <div className="relative" ref={triggerRef}>
      <button
        type="button"
        className={cls(
          'relative p-2 rounded-xl hover:bg-[var(--bwos-surface-2,#e6edf6)] text-[var(--bwos-ink,#061428)] cursor-pointer border-0 bg-transparent transition-colors',
          unread > 0 && 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
        )}
        onClick={() => setOpen(o => !o)}
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open}
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full grid place-items-center text-[9.5px] font-extrabold text-white bg-rose-600 border-2 border-[var(--bwos-surface,#FFFFFF)]">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <HeaderMenuPortal
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={triggerRef}
        fullWidthMobile
        className="swk-notif-menu !p-0 !overflow-hidden border border-[#144272]/35 dark:border-[#5e9ed2]/45"
      >
        <div className="flex items-center gap-2 px-4 py-3 bg-[linear-gradient(135deg,#061428_0%,#144272_100%)] text-white">
          <Bell size={15} className="text-[#b8d8f4] shrink-0" />
          <b className="font-display text-[13.5px] text-white truncate">Corporate Alerts &amp; Briefings</b>
          {unread > 0 && (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white shrink-0">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
          <div className="flex-1" />
          {unread > 0 && (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-white text-[#061428] hover:bg-slate-100 px-2.5 py-1 text-[11px] font-extrabold border-0 cursor-pointer shrink-0"
              onClick={() => void read()}
            >
              <Check size={12} /> Read all
            </button>
          )}
        </div>
        <div className="max-h-[60dvh] overflow-y-auto divide-y divide-[var(--bw-line)]">
          {!q.data?.rows.length ? (
            <div className="p-8 text-center text-[var(--bw-muted)] text-xs">You&apos;re all caught up.</div>
          ) : (
            q.data.rows.map(n => (
              <button
                type="button"
                key={n.id}
                className={cls(
                  'w-full text-start px-4 py-3 border-0 bg-transparent cursor-pointer transition-colors hover:bg-[var(--bw-soft)]',
                  !n.read_at && '!bg-[#eff6ff] dark:!bg-[#0e2646] border-l-4 border-l-rose-600',
                )}
                onClick={() => {
                  void read([n.id])
                  setOpen(false)
                  if (n.link) nav(n.link)
                }}
              >
                <div className="flex gap-2.5 items-start">
                  {!n.read_at && <span className="w-2 h-2 rounded-full bg-rose-600 mt-1.5 flex-none" />}
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-bold text-[var(--bw-ink)] break-words">{n.title}</div>
                    {n.body && <div className="text-xs text-[var(--bw-body)] line-clamp-2 mt-0.5 break-words">{n.body}</div>}
                    <div className="text-[11px] font-medium text-[var(--bw-muted)] mt-1">{fmtIsoStamp(n.created_at)}</div>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </HeaderMenuPortal>
    </div>
  )
}

function QuickCreate() {
  const { me, can } = useMeta()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLDivElement>(null)
  if (!me || me.party_id) return null
  const restricted = isRestrictedStaffUser(me)
  const items = QUICK_CREATE.filter(i => can(i.module, 'create') && (!restricted || isAllowedPathForRestrictedStaff(i.to.split('?')[0]!)))
  if (!items.length) return null
  return (
    <div className="relative" ref={triggerRef}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Quick Create"
        className="h-8 px-2 sm:px-2.5 rounded-xl bg-[#144272] hover:bg-[#0b2a4d] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer border-0 shadow-xs transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">New</span>
      </button>
      <HeaderMenuPortal open={open} onClose={() => setOpen(false)} triggerRef={triggerRef} role="menu" style={{ minWidth: 264 }}>
        <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--bwos-muted,#50647e)]">
          Quick Create
        </div>
        {items.map((i, idx) => (
          <motion.div key={i.to} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * 0.015 }}>
            <Link role="menuitem" to={i.to} onClick={() => setOpen(false)}>
              <span className="ic">
                <i.icon size={15} />
              </span>
              <span>
                <b className="font-semibold text-[var(--bw-ink)] text-xs">{i.label}</b>
                <small>{i.desc}</small>
              </span>
            </Link>
          </motion.div>
        ))}
      </HeaderMenuPortal>
    </div>
  )
}

/**
 * Pill Sequential Workflow Stepper (Accessible `<nav aria-label="${label} pages">` contract with Prev/Next & All apps).
 */
function WorkflowStepper({ pathname, search }: { pathname: string; search: string }) {
  const { me, can } = useMeta()
  const nav = useNavigate()
  const activeRef = useRef<HTMLAnchorElement | null>(null)
  const here = findNav(pathname, search)
  const items = useMemo(() => (here?.section.items ?? []).filter(i => isNavItemVisible(i, can, me)), [here, can, me])
  const currentIdx = items.findIndex(i => i.to === here?.item.to)

  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }, [pathname, search])

  if (!here || here.section.key === 'shabib_corner' || items.length < 2 || pathname.startsWith('/chat') || pathname === '/dashboard') return null
  const prev = currentIdx > 0 ? items[currentIdx - 1] : null
  const next = currentIdx >= 0 && currentIdx < items.length - 1 ? items[currentIdx + 1] : null

  return (
    <nav className="swk-workflow-bar no-print" aria-label={`${here.section.label} pages`} data-bw-guide="workflow-stepper">
      <div className="swk-workflow-steps">
        <Link
          to="/home"
          className="swk-wf-pill !border-[var(--bw-line)] !bg-[var(--bw-soft)]/80"
          title="Return to All apps launcher"
        >
          <LayoutGrid size={13} className="text-[var(--bw-primary)]" />
          <span>All apps</span>
        </Link>
        {items.map((step, idx) => {
          const active = idx === currentIdx
          return (
            <Link
              key={step.to}
              ref={active ? activeRef : undefined}
              to={step.to}
              onMouseEnter={() => preloadRoute(step.to)}
              onFocus={() => preloadRoute(step.to)}
              className={cls('swk-wf-pill', active && 'active')}
              aria-current={active ? 'step' : undefined}
              title={step.desc || step.label}
            >
              <span className="swk-wf-num">{idx + 1}</span>
              <span>{step.label}</span>
            </Link>
          )
        })}
      </div>
      <div className="swk-wf-nav">
        <button
          type="button"
          className="btn outline sm"
          disabled={!prev}
          onClick={() => prev && nav(prev.to)}
          title={prev ? `Previous: ${prev.label}` : 'First step'}
        >
          <ChevronLeft size={14} /> Prev
        </button>
        <button
          type="button"
          className="btn green sm"
          disabled={!next}
          onClick={() => next && nav(next.to)}
          title={next ? `Next: ${next.label}` : 'Final step'}
        >
          {next ? `Next: ${next.label}` : 'Final step'} <ArrowRight size={14} />
        </button>
      </div>
    </nav>
  )
}

export function parentPath(pathname: string, startPage: string): string {
  const parts = pathname.split('/').filter(Boolean)
  if (parts[0] === 'e' && parts.length >= 3) return `/e/${parts[1]}`
  if (['studio', 'inspect', 'team', 'workspace', 'jobs'].includes(parts[0] ?? '') && parts.length >= 2) return `/${parts[0]}`
  if (parts[0] === 'utilities' && parts.length >= 2) return '/utilities'
  return startPage
}

function BackButton({ startPage }: { startPage: string }) {
  const nav = useNavigate()
  const loc = useLocation()
  if (loc.pathname === startPage || loc.pathname === '/home') return null
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx
    if (typeof idx === 'number' && idx > 0) nav(-1)
    else nav(parentPath(loc.pathname, startPage))
  }
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 h-8 px-2 rounded-xl border border-[var(--bwos-border,#d6e0ec)] bg-[var(--bwos-surface,#FFFFFF)] hover:bg-[var(--bwos-surface-2,#e6edf6)] text-xs font-semibold text-[var(--bwos-ink,#061428)] cursor-pointer shrink-0 swk-back-btn"
      onClick={goBack}
      aria-label="Back to the previous page"
      title="Back (Alt + Left arrow)"
      data-testid="back-button"
    >
      <ArrowLeft size={14} /> <span className="hidden xl:inline">Back</span>
    </button>
  )
}

export function Shell() {
  const { me, setMe, meta, can } = useMeta()
  const layoutVersion = useNavLayout()
  const uiCustom = useUiCustomization()
  const uiCustomiser = useUiCustomiser()
  const toast = useToast()
  const qc = useQueryClient()
  const nav = useNavigate()
  const loc = useLocation()
  const sipSnap = useSipClient()
  const isStaff = Boolean(me?.id && !me?.party_id)
  const isOwner = isOwnerSwkUser(me)
  const isIndependent = isIndependentExecutiveUser(me)
  const mustChangePw = Boolean(me?.mustChangePassword)
  const canFieldLive = canAccessFieldLiveMap(me)
  const canAi = isStaff && can('ai', 'view')

  const [palette, setPalette] = useState(false)
  const [guide, setGuide] = useState(false)
  const [userMenu, setUserMenu] = useState(false)
  const [navigatorOpen, setNavigatorOpen] = useState(false)
  const [navigatorCoords, setNavigatorCoords] = useState<{ top: number; left: number }>({ top: 64, left: 16 })
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [mobileSidebarFilter, setMobileSidebarFilter] = useState('')
  const [mobileOpenFolders, setMobileOpenFolders] = useState<Record<string, boolean>>({ pinned: true })
  const [opsSheet, setOpsSheet] = useState(false)
  const [activeDock, setActiveDock] = useState<'sip' | 'chat' | null>(null)
  const [sideCollapsed, setSideCollapsed] = useState(() => {
    try {
      return localStorage.getItem('swk:sidebar-collapsed') === '1'
    } catch {
      return false
    }
  })

  const toggleSidebar = () =>
    setSideCollapsed(c => {
      try {
        localStorage.setItem('swk:sidebar-collapsed', c ? '0' : '1')
      } catch {
        /* private mode */
      }
      return !c
    })

  const navTriggerRef = useRef<HTMLButtonElement>(null)
  const navPopupRef = useRef<HTMLDivElement>(null)
  const userRef = useRef<HTMLDivElement>(null)

  const { folders, activeTo } = useSwkSidebarFolders(layoutVersion)

  useEffect(() => {
    setNavigatorOpen(false)
    setMobileMenuOpen(false)
    setOpsSheet(false)
    setUserMenu(false)
  }, [loc.pathname, loc.search])

  useEffect(() => {
    const onOpenPopup = () => setNavigatorOpen(true)
    window.addEventListener('swk:open-workspace-popup', onOpenPopup)
    return () => window.removeEventListener('swk:open-workspace-popup', onOpenPopup)
  }, [])

  const updateNavigatorCoords = useCallback(() => {
    if (!navTriggerRef.current) return
    const rect = navTriggerRef.current.getBoundingClientRect()
    const maxW = Math.min(680, window.innerWidth - 24)
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - maxW - 12))
    setNavigatorCoords({ top: rect.bottom + 8, left })
  }, [])

  useEffect(() => {
    if (!navigatorOpen) return
    updateNavigatorCoords()
    window.addEventListener('resize', updateNavigatorCoords)
    window.addEventListener('scroll', updateNavigatorCoords, true)
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        navPopupRef.current &&
        !navPopupRef.current.contains(target) &&
        navTriggerRef.current &&
        !navTriggerRef.current.contains(target)
      ) {
        setNavigatorOpen(false)
      }
    }
    document.addEventListener('mousedown', onOutside)
    return () => {
      window.removeEventListener('resize', updateNavigatorCoords)
      window.removeEventListener('scroll', updateNavigatorCoords, true)
      document.removeEventListener('mousedown', onOutside)
    }
  }, [navigatorOpen, updateNavigatorCoords])

  const isPrint = loc.pathname.startsWith('/print')

  const ownerHomeQ = useQuery({
    queryKey: ['owner-home'],
    enabled: isOwner && !mustChangePw && !isPrint,
    queryFn: () => get<{ decisions?: any[]; counts?: { total?: number } }>('/api/owner/home'),
    staleTime: 60_000,
    refetchInterval: 90_000,
  })
  const pendingDecisions = ownerHomeQ.data?.counts?.total ?? ownerHomeQ.data?.decisions?.length ?? 0

  const dashPulseQ = useQuery({
    queryKey: ['dashboard-live-pulse'],
    enabled: isStaff && !mustChangePw && !isPrint,
    queryFn: () => get<any>('/api/dashboard'),
    staleTime: 45_000,
    refetchInterval: 90_000,
  })

  const pulse: LivePulseSummary = useMemo(
    () => ({
      ongoingLeadsCount: Number(dashPulseQ.data?.kpis?.ongoing_leads_count ?? 0),
      cancelledLostCount: Number(dashPulseQ.data?.kpis?.cancelled_lost_leads_count ?? 0),
      openDealsCount: Number(dashPulseQ.data?.kpis?.open_jobs ?? 0),
      openTasksCount: Number(dashPulseQ.data?.kpis?.open_tasks_count ?? dashPulseQ.data?.kpis?.my_tasks ?? 0),
    }),
    [dashPulseQ.data],
  )

  const mobileApps = useMemo(() => (isStaff ? launcherApps(can, me) : []), [isStaff, can, me, layoutVersion])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette(v => !v)
      }
      if (e.key === 'Escape') {
        setOpsSheet(false)
        setNavigatorOpen(false)
        setMobileMenuOpen(false)
        setUserMenu(false)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  useEffect(() => {
    rememberVisit(loc.pathname, loc.search)
  }, [loc.pathname, loc.search])

  useEffect(() => {
    const onNavigate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ url?: string; replace?: boolean }>)?.detail
      const target = String(detail?.url || '').trim()
      if (target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\')) {
        nav(target, { replace: detail?.replace === true })
      }
    }
    window.addEventListener('swk:navigate', onNavigate)
    return () => window.removeEventListener('swk:navigate', onNavigate)
  }, [nav])

  useEffect(() => {
    if (!isStaff) return
    let disposed = false
    let disposePush: (() => void) | undefined
    void registerNativePush().then(fn => {
      if (disposed) fn()
      else disposePush = fn
    })
    const onSipWake = () => {
      void sipClient.init(true)
    }
    const onSipCallEnded = () => {
      void sipClient.hangup()
    }
    window.addEventListener('swk:sip-wake', onSipWake)
    window.addEventListener('swk:sip-call-ended', onSipCallEnded)
    return () => {
      disposed = true
      window.removeEventListener('swk:sip-wake', onSipWake)
      window.removeEventListener('swk:sip-call-ended', onSipCallEnded)
      disposePush?.()
    }
  }, [isStaff, nav, me?.id])

  const logout = async () => {
    try { await unregisterNativePush() } catch { /* ignore */ }
    try { await stopNativeFieldDuty() } catch { /* ignore */ }
    try { await sipClient.disconnect() } catch { /* ignore */ }
    try { await post('/api/auth/logout') } catch { /* ignore */ }
    await clearMobileSession()
    clearRefCache()
    clearClientSessionCaches()
    clearFastQueryCache(qc)
    clearAllUiPrefsCache()
    setMe(null)
    nav('/login')
  }

  const isHome = loc.pathname === '/home'
  const isSidebarPage = loc.pathname === '/sidebar'
  const here = isHome || isSidebarPage ? null : findNav(loc.pathname, loc.search)
  const sectionItems = useMemo(() => (here?.section.items ?? []).filter(i => isNavItemVisible(i, can, me)), [here, can, me])
  const isOwnerWorkspace = here?.section.key === 'shabib_corner'
  const startPage = isOwner ? '/owner' : '/home'
  const pageTitle = isHome ? 'All Apps' : isSidebarPage ? 'Dedicated Sidebar' : here?.item.label ?? titleFromPath(loc.pathname)

  if (isPrint) {
    return (
      <main id="main">
        <Outlet context={{ openGuide: () => setGuide(true), openSearch: () => setPalette(true), logout }} />
      </main>
    )
  }

  const initials = (me?.name || me?.email || 'S')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(s => s[0]!.toUpperCase())
    .join('')
  const isFieldOrVoicePath =
    loc.pathname === '/reception-qr' ||
    loc.pathname.startsWith('/field-duty') ||
    loc.pathname === '/field-live' ||
    loc.pathname.startsWith('/phone') ||
    loc.pathname.startsWith('/utilities')
  const activeCall = sipSnap.activeCall
  const canCustomise = Boolean(meta?.canCustomise)

  const [sessionSec, setSessionSec] = useState(0)
  useEffect(() => {
    if (!isStaff || mustChangePw) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setSessionSec(s => s + 30)
    }, 30_000)
    return () => window.clearInterval(id)
  }, [isStaff, mustChangePw])
  const sessionLabel =
    sessionSec >= 3600
      ? `${Math.floor(sessionSec / 3600)}h ${Math.floor((sessionSec % 3600) / 60)}m`
      : `${Math.floor(sessionSec / 60)}m`

  const darkHeader =
    (uiCustom.isCustomDomActive ? isColorDark(uiCustom.prefs.colors.headerBg) : uiCustom.darkMode) ||
    (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark')

  const mobileAllExpanded = folders.length > 0 && folders.every(f => Boolean(mobileOpenFolders[f.key] ?? f.key === 'pinned'))
  const toggleAllMobileFolders = () => setMobileOpenFolders(Object.fromEntries(folders.map(f => [f.key, !mobileAllExpanded])))

  return (
    <div className={cls('swk-app min-h-screen w-full overflow-x-hidden flex flex-col', isStaff && !mustChangePw && !sideCollapsed && 'swk-has-sidebar')}>
      <LogoAmbientBackground variant="os" enabled={uiCustom.prefs.layout.ambientMotion !== false} />

      <div className="swk-main-col">
        {/* 58px Executive Top Bar — Betterway OS Feature Placement in SWK Navy/Sapphire/Chrome */}
        <header className="swk-top justify-between no-print">
          {/* Left Cluster: Mobile Menu · Desktop Sidebar Toggle · Logo · Portaled Workspace Navigator */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            {isStaff && !mustChangePw && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(v => !v)}
                className="md:hidden p-2 rounded-xl hover:bg-[var(--bwos-surface-2,#e6edf6)] text-[var(--bwos-ink,#061428)] cursor-pointer border-0 bg-transparent shrink-0"
                aria-label="Toggle Menu"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            )}

            {isStaff && !mustChangePw && (
              <button
                type="button"
                onClick={toggleSidebar}
                className="hidden md:inline-flex p-2 rounded-xl hover:bg-[var(--bwos-surface-2,#e6edf6)] text-[var(--bwos-ink,#061428)] cursor-pointer border-0 bg-transparent shrink-0"
                aria-label={sideCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
                title={sideCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              >
                {sideCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
              </button>
            )}

            <BackButton startPage={startPage} />

            <Link to={startPage} className="swk-top-brand" aria-label="SWK Properties OS, start page">
              <Animated3dAppIcon
                size={32}
                glow={false}
                className="sm:hidden"
                alt="SWK Properties OS"
              />
              <SwkLogo className="hidden sm:inline-flex h-7 w-auto" tone={darkHeader ? 'dark' : 'light'} variant="nav" />
            </Link>

            {/* Portaled Workspace Navigator Trigger (Betterway placement — desktop & tablet) */}
            {isStaff && !mustChangePw && (
              <button
                ref={navTriggerRef}
                type="button"
                onClick={() => {
                  updateNavigatorCoords()
                  setNavigatorOpen(v => !v)
                }}
                aria-expanded={navigatorOpen}
                aria-haspopup="dialog"
                className="hidden sm:inline-flex items-center gap-2 h-8 px-2.5 rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] hover:bg-[var(--bw-hover,#edf3fa)] border border-[var(--bwos-border,#d6e0ec)] text-xs font-semibold text-[var(--bwos-ink,#061428)] cursor-pointer transition-colors shrink-0"
              >
                <span className="bw-status-pulse-dot is-live" title="SWK OS Workspace Live" />
                <LayoutGrid className="w-3.5 h-3.5 text-[#144272] dark:text-[#5e9ed2]" />
                <span className="max-w-36 truncate">{here?.section.label || pageTitle || 'Workspace'}</span>
                <ChevronDown className={cls('w-3.5 h-3.5 opacity-60 transition-transform', navigatorOpen && 'rotate-180')} />
              </button>
            )}

            <div className="swk-mtitle sm:hidden" aria-hidden="true">
              <div className="swk-mtitle-inner">
                <span className="swk-mtitle-eyebrow">{isHome ? 'SWK Properties' : here?.section.label || 'SWK OS'}</span>
                <span className="swk-mtitle-text">{isHome ? 'Home' : pageTitle}</span>
              </div>
            </div>
          </div>

          {/* Right Action Cluster — Betterway Order & Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <DubaiClockPill />

            <button
              type="button"
              onClick={() => setPalette(true)}
              className="inline-flex items-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] hover:bg-[var(--bw-hover,#edf3fa)] border border-[var(--bwos-border,#d6e0ec)] text-xs text-[var(--bwos-ink,#061428)] cursor-pointer transition-colors"
              title="Jump Search (Ctrl+K)"
              aria-label="Search Workspace"
            >
              <Search className="w-3.5 h-3.5 text-[#144272] dark:text-[#5e9ed2]" />
              <span className="hidden lg:inline text-[var(--bwos-muted,#50647e)]">Search</span>
              <kbd className="hidden xl:inline text-[10px] px-1.5 py-0.5 rounded bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#d6e0ec)] font-mono">
                Ctrl+K
              </kbd>
            </button>

            <span className="hidden md:inline-flex shrink-0">
              <QuickCreate />
            </span>

            {!mustChangePw && <ChatNotifier />}
            {!mustChangePw && <NotificationBell />}

            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="hidden sm:inline-flex items-center gap-1 h-8 px-2 rounded-xl hover:bg-[var(--bwos-surface-2,#e6edf6)] text-[11px] font-bold text-[var(--bwos-ink,#061428)] cursor-pointer border-0 bg-transparent transition-colors"
              title="Toggle English / Arabic RTL"
              aria-label="Toggle Language"
            >
              <Languages className="w-3.5 h-3.5 text-[#144272] dark:text-[#5e9ed2]" />
              <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
            </button>

            {!mustChangePw && (
              <button
                type="button"
                onClick={() => uiCustom.toggleDarkQuick()}
                className="p-2 rounded-xl hover:bg-[var(--bwos-surface-2,#e6edf6)] text-[var(--bwos-ink,#061428)] cursor-pointer border-0 bg-transparent transition-colors"
                title={uiCustom.darkMode ? 'Switch to Light Mode' : 'Switch to Midnight Navy Dark'}
                aria-label="Toggle Light or Dark Theme"
              >
                {uiCustom.darkMode ? <Sun className="w-4 h-4 text-[#5e9ed2]" /> : <Moon className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setGuide(true)}
              className="hidden md:inline-flex p-2 rounded-xl hover:bg-[var(--bwos-surface-2,#e6edf6)] text-[var(--bwos-ink,#061428)] cursor-pointer border-0 bg-transparent transition-colors"
              title="Desk Guide"
              aria-label="Open Guide"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            {!mustChangePw && uiCustomiser.canEdit && (
              <button
                type="button"
                onClick={uiCustomiser.toggleEditMode}
                data-testid="topbar-edit-ui-btn"
                className={cls(
                  'hidden md:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl text-[11px] font-bold border cursor-pointer transition',
                  uiCustomiser.editMode
                    ? 'bg-[#061428] text-[#b8d8f4] border-[#5e9ed2]'
                    : 'bg-[var(--bwos-surface-2,#e6edf6)] hover:bg-[var(--bw-hover,#edf3fa)] border-[var(--bwos-border,#d6e0ec)] text-[var(--bwos-ink,#061428)]',
                )}
                title="Toggle Live Inline Edit UI Mode"
                aria-label="Toggle Edit UI Mode"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#144272] dark:text-[#5e9ed2]" />
                <span className="hidden xl:inline">{uiCustomiser.editMode ? 'Editing UI' : 'Edit UI'}</span>
              </button>
            )}

            {!mustChangePw && (
              <button
                type="button"
                onClick={() => uiCustom.openDrawer()}
                className="hidden md:inline-flex p-2 rounded-xl hover:bg-[var(--bwos-surface-2,#e6edf6)] text-[var(--bwos-ink,#061428)] cursor-pointer border-0 bg-transparent transition-colors"
                title="Customise UI Studio"
                aria-label="Customise UI"
              >
                <Palette className="w-4 h-4" />
              </button>
            )}

            {/* Profile Pill & Account Menu (Preserves exact "Account menu" & "Customise UI (Colors..." test contract) */}
            <div className="relative shrink-0" ref={userRef}>
              <button
                type="button"
                className="flex items-center gap-2 pl-1 pr-1.5 py-1 rounded-full hover:bg-[var(--bwos-surface-2,#e6edf6)] cursor-pointer border-0 bg-transparent transition-colors"
                onClick={() => setUserMenu(o => !o)}
                aria-label="Account menu"
                aria-expanded={userMenu}
              >
                <span className="w-7 h-7 rounded-full overflow-hidden ring-1 ring-[var(--bw-line-strong)] bg-[#061428] text-white grid place-items-center text-[11px] font-bold shrink-0">
                  <StaffPhoto email={me?.email} name={me?.name} className="size-full object-cover object-top" fallback={initials} />
                </span>
                <span className="hidden lg:inline text-xs font-semibold text-[var(--bwos-ink,#061428)] max-w-28 truncate">
                  {me?.name?.split(' ')[0] || 'Account'}
                </span>
              </button>
              <HeaderMenuPortal
                open={userMenu}
                onClose={() => setUserMenu(false)}
                triggerRef={userRef}
                style={{ minWidth: 268 }}
                role="menu"
              >
                <div className="px-3 py-2.5">
                  <div className="font-semibold text-[var(--bw-ink)] text-[13.5px] truncate">{me?.name}</div>
                  <div className="text-[11px] text-[var(--bw-muted)] truncate">{me?.email}</div>
                  {me?.role && (
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#144272] dark:text-[#5e9ed2] mt-0.5">
                      {me.role}
                    </div>
                  )}
                </div>
                <div className="sep" />
                {isStaff && (
                  <Link to="/sidebar" onClick={() => setUserMenu(false)}>
                    <span className="ic"><LayoutGrid size={15} /></span>Dedicated Sidebar Page
                  </Link>
                )}
                {isStaff && can('finance', 'view') && !isRestrictedStaffUser(me) && (
                  <Link to="/expenses" onClick={() => setUserMenu(false)}>
                    <span className="ic"><Receipt size={15} /></span>Expenses &amp; All-Time Reports
                  </Link>
                )}
                {canPrintReceptionQr(me) ? (
                  <Link to="/reception-display" onClick={() => setUserMenu(false)}>
                    <span className="ic"><QrCode size={15} /></span>Reception check-in code screen
                  </Link>
                ) : isStaff && !isIndependent ? (
                  <Link to="/reception-qr" onClick={() => setUserMenu(false)}>
                    <span className="ic"><Camera size={15} /></span>Scan &amp; Check-In Attendance
                  </Link>
                ) : null}
                {isStaff && (
                  <>
                    <button type="button" className="item" onClick={() => { setUserMenu(false); lockScreenNow('manual') }}>
                      <span className="ic"><Lock size={15} /></span>Lock screen ({sessionLabel})
                    </button>
                    <button type="button" className="item" onClick={() => { setUserMenu(false); openManageLockPin() }}>
                      <span className="ic"><ShieldCheck size={15} /></span>Local lock PIN
                    </button>
                  </>
                )}
                {isStaff && (
                  <Link to="/team" onClick={() => setUserMenu(false)}>
                    <span className="ic"><Users size={15} /></span>Team directory
                  </Link>
                )}
                <Link to="/profile" onClick={() => setUserMenu(false)}>
                  <span className="ic"><UserRound size={15} /></span>My profile &amp; password
                </Link>
                <Link to="/workspace-tools" onClick={() => setUserMenu(false)}>
                  <span className="ic"><Languages size={15} /></span>Language &amp; preferences
                </Link>
                {!mustChangePw && (
                  <button type="button" className="item" onClick={() => { setUserMenu(false); uiCustom.toggleDarkQuick() }}>
                    <span className="ic">{uiCustom.darkMode ? <Sun size={15} /> : <Moon size={15} />}</span>{uiCustom.darkMode ? 'Light mode' : 'Dark mode'}
                  </button>
                )}
                {!mustChangePw && (
                  <button type="button" className="item" onClick={() => { setUserMenu(false); uiCustom.openDrawer() }}>
                    <span className="ic"><Palette size={15} /></span>Customise UI (Colors, Fonts &amp; Pins)
                  </button>
                )}
                {!mustChangePw && canCustomise && (
                  <button type="button" className="item" onClick={() => { setUserMenu(false); window.dispatchEvent(new Event(TOGGLE_SWK_PAGE_EDIT)) }}>
                    <span className="ic"><Edit3 size={15} /></span>Edit this page (Page Builder)
                  </button>
                )}
                <Link to="/mobile-apps" onClick={() => setUserMenu(false)} onMouseEnter={() => preloadRoute('/mobile-apps')}>
                  <span className="ic"><QrCode size={15} /></span>Mobile Apps (Android &amp; iOS)
                </Link>
                <Link to="/home" onClick={() => setUserMenu(false)}>
                  <span className="ic"><LayoutGrid size={15} /></span>All apps
                </Link>
                <button type="button" className="item" onClick={() => { setUserMenu(false); setGuide(true) }}>
                  <span className="ic"><LifeBuoy size={15} /></span>Help guide
                </button>
                <div className="sep" />
                <button type="button" className="item !text-rose-600" onClick={() => void logout()}>
                  <span className="ic"><LogOut size={15} /></span>Sign out
                </button>
              </HeaderMenuPortal>
            </div>
          </div>
        </header>

        {/* Anchored Portaled Header Workspace Navigator Popup (680px Betterway grid) */}
        {navigatorOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={navPopupRef}
              role="dialog"
              aria-label="SWK Workspace Navigator"
              style={{ top: `${navigatorCoords.top}px`, left: `${navigatorCoords.left}px` }}
              className="bw-workspace-popup fixed z-[140] w-[680px] max-w-[calc(100vw-24px)] rounded-2xl bg-[var(--bwos-surface,#FFFFFF)] text-[var(--bwos-ink,#061428)] border border-[var(--bwos-border,#d6e0ec)] shadow-2xl p-4 no-print"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[var(--bwos-border,#d6e0ec)]">
                <div className="flex items-center gap-2">
                  <span className="bw-status-pulse-dot is-live" />
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--bwos-muted,#50647e)]">
                    SWK Workspace Navigator
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num">
                  <Link
                    to="/dashboard"
                    onClick={() => setNavigatorOpen(false)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold no-underline"
                  >
                    <span className="bw-status-pulse-dot is-live" />
                    Ongoing: {pulse.ongoingLeadsCount}
                  </Link>
                  <Link
                    to="/pipeline"
                    onClick={() => setNavigatorOpen(false)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#144272]/12 text-[#144272] dark:bg-[#5e9ed2]/20 dark:text-[#b8d8f4] font-semibold no-underline"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#5e9ed2]" />
                    Deals: {pulse.openDealsCount}
                  </Link>
                  {pulse.cancelledLostCount > 0 && (
                    <Link
                      to="/dashboard"
                      onClick={() => setNavigatorOpen(false)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/12 text-rose-700 dark:text-rose-300 font-semibold no-underline"
                    >
                      <span className="bw-status-pulse-dot is-alert" />
                      Alerts: {pulse.cancelledLostCount}
                    </Link>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[62vh] overflow-y-auto pr-1">
                {folders.map(folder => {
                  const FolderIcon = folder.icon
                  return (
                    <div key={folder.key} className="space-y-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#144272] dark:text-[#5e9ed2] px-1">
                        <FolderIcon className="w-3 h-3 shrink-0" />
                        <span className="truncate">{folder.label}</span>
                      </div>
                      {folder.items.slice(0, 6).map(item => {
                        const Icon = item.icon
                        const active = item.to === activeTo
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            onMouseEnter={() => preloadRoute(item.to)}
                            onClick={() => setNavigatorOpen(false)}
                            className={cls(
                              'flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors no-underline',
                              active
                                ? 'bg-[#144272] text-white font-semibold'
                                : 'hover:bg-[var(--bwos-surface-2,#e6edf6)] text-[var(--bwos-ink,#061428)]',
                            )}
                          >
                            <Icon className={cls('w-3.5 h-3.5 shrink-0', active ? 'text-[#b8d8f4]' : 'text-[#144272] dark:text-[#5e9ed2]')} />
                            <span className="truncate">{item.label}</span>
                          </Link>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
              <div className="mt-3 pt-2.5 border-t border-[var(--bwos-border,#d6e0ec)] flex items-center justify-between text-[11px]">
                <Link to="/sidebar" onClick={() => setNavigatorOpen(false)} className="font-semibold text-[#144272] dark:text-[#5e9ed2] hover:underline no-underline">
                  Open Full Dedicated Sidebar →
                </Link>
                <Link to="/home" onClick={() => setNavigatorOpen(false)} className="font-semibold text-[var(--bwos-muted,#50647e)] hover:text-[var(--bwos-ink,#061428)] no-underline">
                  All Apps Launcher
                </Link>
              </div>
            </div>,
            document.body,
          )}

        {!mustChangePw && <PinnedQuickDock />}

        {isStaff && activeCall && (
          <div className="md:hidden no-print px-4 py-2 bg-[#061428] text-white flex items-center justify-between gap-2 border-b border-[#5e9ed2]/35">
            <Link to="/phone" className="flex items-center gap-2 min-w-0 flex-1 no-underline text-white">
              <span className="size-2 rounded-full bg-[#10b981] shrink-0" />
              <span className="truncate text-xs font-semibold">
                {activeCall.isMaskedVault ? 'Masked Vault Call' : activeCall.remoteDisplay} ·{' '}
                {activeCall.state === 'connected'
                  ? `${Math.floor(activeCall.durationSec / 60)}:${String(activeCall.durationSec % 60).padStart(2, '0')}`
                  : 'Ringing…'}
              </span>
            </Link>
            <div className="flex items-center gap-1.5 shrink-0">
              {activeCall.state === 'ringing_in' ? (
                <button
                  type="button"
                  onClick={() => void sipClient.answer().catch((e: any) => toast.error(e?.message || 'Could not answer call'))}
                  className="rounded-full bg-[#059669] px-3 py-1 text-[11px] font-semibold text-white border-0 cursor-pointer inline-flex items-center gap-1"
                >
                  <Phone size={12} /> Answer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => sipClient.toggleMute()}
                  className="size-7 rounded-full bg-white/15 text-white grid place-items-center border-0 cursor-pointer"
                  aria-label={activeCall.muted ? 'Unmute' : 'Mute'}
                >
                  {activeCall.muted ? <MicOff size={13} /> : <Mic size={13} />}
                </button>
              )}
              <button
                type="button"
                onClick={() => void sipClient.hangup().catch((e: any) => toast.error(e?.message || 'Could not end call'))}
                className="size-7 rounded-full bg-[#dc2626] text-white grid place-items-center border-0 cursor-pointer"
                aria-label="End call"
              >
                <PhoneOff size={13} />
              </button>
            </div>
          </div>
        )}

        {me?.demo && (
          <div className="no-print bg-[#061428] text-white border-b border-[#5e9ed2]/40 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[#5e9ed2] text-[#061428] font-extrabold text-[10px] uppercase tracking-wider">
                Demo Sandbox
              </span>
              <span>Sample real estate data · external email &amp; WhatsApp switched off</span>
            </span>
            <button
              type="button"
              className="rounded-full border border-white/25 bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
              onClick={async () => {
                if (confirm('Restore the demo to its original state and sign out?')) {
                  await post('/api/demo/reset')
                  window.location.href = '/login'
                }
              }}
            >
              Reset demo
            </button>
          </div>
        )}
        {me?.defaultPassword && !me?.demo && (
          <div className="no-print bg-[#eef5fc] text-[#144272] border-b border-[#bfd7ee] dark:bg-[#144272]/25 dark:text-[#dcebfb] dark:border-[#5e9ed2]/35 px-5 py-2 text-sm font-semibold flex items-center gap-3 flex-wrap">
            You are signed in with a temporary demo password. Please reset it to your own personal password.{' '}
            <Link to="/profile" className="underline text-[#061428] dark:text-white">
              Reset demo password now
            </Link>
          </div>
        )}

        {/* Body Layout: Desktop Collapsible Sub-Folder Sidebar + Full-Width Main Scroll Area */}
        <div className="swk-body-row relative z-10 flex flex-1 min-w-0">
          {isStaff && !mustChangePw && (
            <SwkSidebar collapsed={sideCollapsed} layoutVersion={layoutVersion} pendingDecisions={pendingDecisions} />
          )}

          {/* Mobile Collapsible Folder Drawer (matching Betterway OS) */}
          {isStaff && !mustChangePw && mobileMenuOpen && (
            <div className="md:hidden fixed inset-0 z-[135] flex bg-slate-950/60 no-print" onClick={() => setMobileMenuOpen(false)}>
              <aside
                className="w-72 max-w-[86vw] h-full bg-[var(--bwos-surface,#FFFFFF)] p-3.5 overflow-y-auto shadow-2xl space-y-3"
                onClick={e => e.stopPropagation()}
              >
                <div className="flex items-center justify-between pb-2 border-b border-[var(--bwos-border,#d6e0ec)]">
                  <SwkLogo variant="nav" className="h-6 w-auto" tone={uiCustom.darkMode ? 'dark' : 'light'} />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 rounded-lg bg-transparent border-0 text-[var(--bwos-ink,#061428)] cursor-pointer"
                    aria-label="Close Menu"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] text-xs font-semibold text-[var(--bwos-ink,#061428)] border-0 cursor-pointer"
                  >
                    {lang === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      uiCustom.openDrawer()
                    }}
                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] text-xs font-semibold text-[var(--bwos-ink,#061428)] border-0 cursor-pointer"
                  >
                    Theme / UI
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--bwos-muted,#50647e)] absolute left-2.5 top-2.5 pointer-events-none" />
                  <input
                    type="search"
                    value={mobileSidebarFilter}
                    onChange={e => setMobileSidebarFilter(e.target.value)}
                    placeholder="Filter folders & desks…"
                    className="w-full h-8 pl-8 pr-2.5 rounded-xl text-xs bg-[var(--bwos-surface-2,#e6edf6)] border border-[var(--bwos-border,#d6e0ec)] text-[var(--bwos-ink,#061428)]"
                  />
                </div>

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={toggleAllMobileFolders}
                    className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#144272] dark:text-[#5e9ed2] bg-transparent border-0 cursor-pointer"
                  >
                    {mobileAllExpanded ? (
                      <>
                        <ChevronsDownUp className="w-3 h-3" /> Collapse all
                      </>
                    ) : (
                      <>
                        <ChevronsUpDown className="w-3 h-3" /> Expand all
                      </>
                    )}
                  </button>
                </div>

                <SwkSidebarFolderList
                  folders={folders}
                  activeTo={activeTo}
                  filter={mobileSidebarFilter}
                  openMap={mobileOpenFolders}
                  onToggleFolder={k => setMobileOpenFolders(prev => ({ ...prev, [k]: !(prev[k] ?? k === 'pinned') }))}
                  variant="mobile"
                  onNavigate={() => setMobileMenuOpen(false)}
                />
              </aside>
            </div>
          )}

          <div className="swk-body">
            <main className="swk-main flex-1 min-w-0 flex flex-col" id="main">
              <GuideLayer>
                {!isHome && !isSidebarPage && <WorkflowStepper pathname={loc.pathname} search={loc.search} />}
                {!isHome && !isSidebarPage && here && isOwnerWorkspace && sectionItems.length > 1 && (
                  <div className="swk-owner-bar mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--bw-gold-line)] bg-[var(--bw-card)] px-4 py-2.5 shadow-xs no-print">
                    <div className="flex items-center gap-2 text-xs">
                      <Crown size={15} className="text-[var(--bw-gold-deep)]" />
                      <span className="font-bold text-[var(--bw-ink)]">Owner Dedicated Page:</span>
                      <span className="bw-pill-ongoing rounded-full border px-2.5 py-0.5 text-[11px] font-bold">{pageTitle}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to="/home" className="bw-btn bw-btn-outline text-xs min-h-[32px] px-3 py-1 no-underline">
                        All apps
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          updateNavigatorCoords()
                          setNavigatorOpen(true)
                        }}
                        className="bw-btn bw-btn-obsidian text-xs min-h-[32px] px-3 py-1"
                      >
                        <LayoutGrid size={13} /> Switch Owner Page ({sectionItems.length})
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex-1 min-w-0 max-w-[1600px] w-full mx-auto swk-print-flow">
                  {(isHome || loc.pathname === '/owner') && isStaff && <InstallAppBanner appName="SWK OS" />}
                  {(isHome || loc.pathname === '/owner') && isStaff && <UaeSearchBar />}
                  <motion.div
                    key={loc.pathname}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: SWK_EASE }}
                    className="swk-print-flow"
                  >
                    <PageSectionEditor>
                      <Outlet context={{ openGuide: () => setGuide(true), openSearch: () => setPalette(true), logout }} />
                    </PageSectionEditor>
                  </motion.div>

                  <div className="no-print">
                    <CorporateFooterBar />
                  </div>
                </div>
              </GuideLayer>
            </main>
          </div>
        </div>

        {isStaff ? (
          <MobileTabBar
            label="Mobile quick navigation"
            tabs={[
              { key: 'home', label: 'Home', icon: <LayoutGrid size={20} />, to: startPage, active: !opsSheet && (loc.pathname === startPage || loc.pathname === '/home') },
              canUseSalesDesk(me)
                ? { key: 'desk', label: 'Desk', icon: <ClipboardList size={20} />, to: '/sales-desk', active: !opsSheet && loc.pathname.startsWith('/sales-desk'), ariaLabel: 'Sales Desk' }
                : { key: 'academy', label: 'Academy', icon: <GraduationCap size={20} />, to: '/academy', active: !opsSheet && loc.pathname.startsWith('/academy'), ariaLabel: 'SWK Real Estate Academy' },
              isIndependent
                ? { key: 'crm', label: 'CRM', icon: <Users size={20} />, to: '/crm', active: !opsSheet && (loc.pathname.startsWith('/crm') || loc.pathname.startsWith('/pipeline')), ariaLabel: 'CRM & Deals' }
                : { key: 'checkin', label: 'Check-in', icon: <QrCode size={20} />, to: '/reception-qr', active: !opsSheet && (loc.pathname.startsWith('/reception-qr') || loc.pathname.startsWith('/qr-checkin')), ariaLabel: 'Office QR Check-In' },
              { key: 'ai', label: canAi ? 'AI' : 'Calendar', icon: <Sparkles size={20} />, to: canAi ? '/ai' : '/calendar', active: !opsSheet && loc.pathname.startsWith(canAi ? '/ai' : '/calendar') },
              { key: 'apps', label: 'Apps', icon: <Wrench size={20} />, onClick: () => setOpsSheet(o => !o), active: opsSheet || (isFieldOrVoicePath && !loc.pathname.startsWith('/reception-qr')), dot: sipSnap.activeCall ? 'green' : sipSnap.registration === 'registered' ? 'gold' : null, ariaLabel: 'Field, Calling and All Company Ops' },
            ]}
          />
        ) : (
          <MobileTabBar
            label="Portal quick navigation"
            tabs={[
              { key: 'portal', label: 'Service Portal', icon: <LayoutGrid size={20} />, to: '/portal', active: loc.pathname.startsWith('/portal') },
              { key: 'search', label: 'Search', icon: <Search size={20} />, onClick: () => setPalette(true), active: palette },
            ]}
          />
        )}
      </div>

      {/* Mobile Field / QR / SIP + Full Role-Scoped Company Ops Drawer (Preserves .swk-ops-sheet contract) */}
      <AnimatePresence>
        {isStaff && opsSheet && (
          <motion.div
            className="fixed inset-0 z-[130] md:hidden no-print flex flex-col justify-end bg-[#061428]/55"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={e => {
              if (e.target === e.currentTarget) setOpsSheet(false)
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Field, Calling and Company Operations"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', bounce: 0.12, duration: 0.36 }}
              className="swk-ops-sheet max-h-[84dvh] overflow-y-auto overscroll-contain rounded-t-[22px] border-t border-[var(--bw-line)] bg-[var(--bw-card)] px-5 pt-3 pb-[calc(96px+var(--swk-safe-bottom,env(safe-area-inset-bottom,0px)))] shadow-xl space-y-4"
            >
              <div className="mx-auto h-1.5 w-11 rounded-full bg-[var(--bw-line-strong)]" aria-hidden="true" />
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--bw-gold-deep)]">
                    <span className="inline-block size-[5px] bg-[#5e9ed2]" />
                    {isIndependent ? 'SWK Voice · Advisory Apps' : 'SWK Field · Voice · All Ops'}
                  </div>
                  <h2 className="m-0 mt-1 text-base font-semibold tracking-[-0.02em] text-[var(--bw-ink)]">Quick Actions &amp; Apps</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpsSheet(false)}
                  aria-label="Close drawer"
                  className="size-8 rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)] grid place-items-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {!isIndependent && (
                  <>
                    <Link to="/reception-qr" onClick={() => setOpsSheet(false)} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 flex items-center gap-2.5 no-underline text-[var(--bw-ink)]">
                      <span className="size-9 rounded-xl bg-[#061428] text-[#b8d8f4] grid place-items-center shrink-0"><QrCode size={17} /></span>
                      <span className="min-w-0"><b className="block text-xs truncate">Office QR Scan</b><small className="text-[11px] text-[var(--bw-muted)]">Attendance check-in</small></span>
                    </Link>
                    <Link to="/field-duty" onClick={() => setOpsSheet(false)} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 flex items-center gap-2.5 no-underline text-[var(--bw-ink)]">
                      <span className="size-9 rounded-xl bg-[#061428] text-[#b8d8f4] grid place-items-center shrink-0"><Navigation size={17} /></span>
                      <span className="min-w-0"><b className="block text-xs truncate">Field Duty GPS</b><small className="text-[11px] text-[var(--bw-muted)]">Viewing tracking &amp; SOS</small></span>
                    </Link>
                  </>
                )}
                <Link to="/academy" onClick={() => setOpsSheet(false)} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 flex items-center gap-2.5 no-underline text-[var(--bw-ink)]">
                  <span className="size-9 rounded-xl bg-[#061428] text-[#b8d8f4] grid place-items-center shrink-0"><GraduationCap size={17} /></span>
                  <span className="min-w-0"><b className="block text-xs truncate">Academy</b><small className="text-[11px] text-[var(--bw-muted)]">Courses &amp; scripts</small></span>
                </Link>
                <Link to="/sidebar" onClick={() => setOpsSheet(false)} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 flex items-center gap-2.5 no-underline text-[var(--bw-ink)]">
                  <span className="size-9 rounded-xl bg-[#061428] text-[#b8d8f4] grid place-items-center shrink-0"><LayoutGrid size={17} /></span>
                  <span className="min-w-0"><b className="block text-xs truncate">Dedicated Sidebar</b><small className="text-[11px] text-[var(--bw-muted)]">Full directory &amp; live pulse</small></span>
                </Link>
                {canFieldLive && (
                  <Link to="/field-live" onClick={() => setOpsSheet(false)} className="col-span-2 rounded-xl border border-[#bdd4ec] bg-[#eaf2fa] dark:border-[#5e9ed2]/40 dark:bg-[#144272]/25 p-3 flex items-center gap-2.5 no-underline text-[#061428] dark:text-[#eef5fc]">
                    <span className="size-9 rounded-xl bg-[#061428] text-[#b8d8f4] grid place-items-center shrink-0"><MapPinned size={17} /></span>
                    <span className="min-w-0"><b className="block text-xs truncate">Leadership Live Field GPS Map</b><small className="text-[11px] text-[#144272] dark:text-[#9ec5e6]">Real-time Dubai team pins &amp; route trails</small></span>
                  </Link>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setOpsSheet(false); setPalette(true) }} className="btn outline sm flex-1 justify-center">
                  <Search size={14} /> Quick Search
                </button>
                <button type="button" onClick={() => { setOpsSheet(false); uiCustom.openDrawer() }} className="btn outline sm flex-1 justify-center">
                  <Palette size={14} /> Customise UI
                </button>
                <button type="button" onClick={() => { setOpsSheet(false); lockScreenNow('manual') }} className="btn outline sm flex-1 justify-center">
                  <Lock size={14} /> Lock
                </button>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--bw-muted)]">All Permitted Company Ops</div>
                {mobileApps.map(app => (
                  <div key={app.key} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={app.landing} onClick={() => setOpsSheet(false)} className="flex items-center gap-2 text-xs font-semibold text-[var(--bw-ink)] no-underline">
                        <app.icon size={15} className="text-[var(--bw-primary)]" /> {app.label}
                      </Link>
                      <span className="text-[10.5px] font-mono text-[var(--bw-muted)]">
                        {app.items.length} {app.items.length === 1 ? 'step' : 'steps'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {app.items.map(item => (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setOpsSheet(false)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--bw-ink)] no-underline hover:border-[var(--bw-primary)]"
                        >
                          <item.icon size={12} className="text-[var(--bw-primary)]" />
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Softphone stays active on cold calling or during live calls */}
      {isStaff && !mustChangePw && (activeCall || loc.pathname.startsWith('/cold-calling')) && (
        <div className="swk-dock-rail no-print">
          <SipSoftphoneDock
            docked
            open={activeDock === 'sip'}
            onOpenChange={v => setActiveDock(prev => (v ? 'sip' : prev === 'sip' ? null : prev))}
          />
        </div>
      )}

      {isStaff && <BiometricLockOverlay onLogout={logout} />}
      {isStaff && !mustChangePw && <LiveKitCallOverlay />}
      {!mustChangePw && <LiveNotifications />}
      {!mustChangePw && <AlarmCenter />}
      {!mustChangePw && <FloatingQuickPad />}
      {!mustChangePw && <CustomiseUiDrawer />}
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
      <Modal open={guide} onClose={() => setGuide(false)} title="How to use SWK OS" width={660}>
        <div className="grid gap-4 text-sm text-[var(--bw-body)]">
          <div><b className="font-display text-[var(--bw-ink)]">Collapsible Sub-Folder Sidebar &amp; Workspace Navigator</b> — Use the left folder sidebar or the top-left Workspace Navigator button to see live Ongoing/Deal counts and jump cleanly to any desk.</div>
          <div><b className="font-display text-[var(--bw-ink)]">Step-by-step workflow bar</b> — Inside any section, click numbered pills or Prev/Next to move smoothly through the agency chain without hunting through menus.</div>
          <div><b className="font-display text-[var(--bw-ink)]">Real Estate Agency Flow</b> — 01 Cold Calling &amp; Follow-Ups → 02 Permanent Ref # CRM → 03 12-Step Deals Board &amp; Property Matching → 04 Form A/F, Viewings, Offers, NOC &amp; DLD Transfer → 05 Expenses &amp; Commission Split.</div>
          <div><b className="font-display text-[var(--bw-ink)]">Quick search &amp; Live Edit UI</b> — Press <kbd className="border border-[var(--bw-line)] rounded px-1.5">Ctrl</kbd> + <kbd className="border border-[var(--bw-line)] rounded px-1.5">K</kbd> anytime to search properties, leads, deals, leases, cheques, and invoices.</div>
          <div className="text-[var(--bw-muted)] text-xs">{meta?.settings.company_name} · Al Saqr Business Tower, SZR · Dubai, UAE · Gulf Standard Time</div>
        </div>
      </Modal>
    </div>
  )
}
export type { ReactNode }

function titleFromPath(p: string) {
  if (p.startsWith('/e/')) return p.split('/')[2]?.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) ?? 'Records'
  const seg = p.split('/').filter(Boolean)[0] ?? 'Dashboard'
  return seg.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}
