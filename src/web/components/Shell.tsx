import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  Edit3,
  Languages,
  LayoutGrid,
  LifeBuoy,
  Lock,
  LogOut,
  MapPinned,
  Menu,
  MessagesSquare,
  Mic,
  MicOff,
  Moon,
  Navigation,
  Palette,
  Phone,
  PhoneCall,
  GraduationCap,
  ClipboardList,
  PhoneOff,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  UserRound,
  Users,
  Wrench,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import { SwkSidebar } from './SwkSidebar'
import { clearClientSessionCaches, useMeta } from '../lib/meta'
import { get, post } from '../lib/api'
import { cls, fmtIsoStamp } from '../lib/format'
import { useToast } from '../lib/toast'
import { Modal } from '../ui/kit'
import { CommandPalette } from './CommandPalette'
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
import { GuideLayer, GuideSwitch, PageGuideBar } from './GuideOverlay'
import { PageSectionEditor, TOGGLE_SWK_PAGE_EDIT } from './PageSectionEditor'
import { PinnedQuickDock } from './PinnedQuickDock'
import { FloatingQuickPad } from './FloatingQuickPad'
import { MobileTabBar } from './MobileTabBar'
import { clearAllUiPrefsCache, useUiCustomization } from '../lib/uiCustomization'
import { isColorDark } from '@shared/ui-customization'
import { clearFastQueryCache, preloadRoute } from '../lib/prefetch'
import { clearMobileSession, lockScreenNow, openManageLockPin, registerNativePush, stopNativeFieldDuty, unregisterNativePush } from '../lib/mobileBridge'
import { sipClient, useSipClient } from '../lib/sipClient'
import { Animated3dAppIcon } from './Animated3dAppIcon'
import { QUICK_CREATE, findNav, isNavItemVisible, launcherApps, rememberVisit, type NavItem } from '../swk/nav'
import { canAccessFieldLiveMap, canPrintReceptionQr, isAllowedPathForRestrictedStaff, isIndependentExecutiveUser, isRestrictedStaffUser, isOwnerSwkUser, canUseSalesDesk } from '@shared/swk-staff-access'
import { SwkEmblem, SwkLogo } from './SwkBrand'
import { SWK_COMPANY_ADDRESS_LINE1, SWK_COMPANY_NAME, SWK_COMPANY_PRIMARY_WEBSITE, SWK_RERA_ORN, SWK_TRADE_LICENSE } from '@shared/corporate-footer'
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
          transition={{ duration: 0.16 }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Live Dubai time (Gulf Standard Time). */
function DubaiClock() {
  const [t, setT] = useState(new Date())
  useEffect(() => {
    const i = setInterval(() => setT(new Date()), 20000)
    return () => clearInterval(i)
  }, [])
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hour12: true }).format(t).toUpperCase()
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: '2-digit', month: 'short' }).format(t)
  return (
    <span className="swk-chip swk-hide-md" title={`Dubai · ${time} · ${day} (GST, UTC+4)`}>
      <span className="dot" />
      Dubai <b>{time}</b>
      <span className="hidden 2xl:inline text-[var(--bw-muted)]">· {day}</span>
    </span>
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
          'swk-tbtn',
          unread > 0 && '!border-[#e11d48]/55 !bg-[#fff1f2] dark:!bg-[#3b0d1b] !text-[#be123c] dark:!text-[#fda4af]',
        )}
        onClick={() => setOpen(o => !o)}
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open}
      >
        <Bell size={17} />
        {unread > 0 && <span className="count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      <HeaderMenuPortal
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={triggerRef}
        fullWidthMobile
        className="swk-notif-menu !p-0 !overflow-hidden border-2 border-[#144272]/45 dark:border-[#5e9ed2]/55"
      >
        <div className="flex items-center gap-2 px-4 py-3 bg-[linear-gradient(135deg,#061428_0%,#144272_100%)] text-white">
          <Bell size={15} className="text-[#fbbf24] shrink-0" />
          <b className="font-display text-[14px] text-white truncate">Corporate Alerts &amp; Briefings</b>
          {unread > 0 && (
            <span className="rounded-full bg-[#e11d48] px-2 py-0.5 text-[10.5px] font-extrabold text-white shrink-0">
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
            <div className="p-8 text-center text-[var(--bw-muted)] text-sm">You&apos;re all caught up.</div>
          ) : (
            q.data.rows.map(n => (
              <button
                type="button"
                key={n.id}
                className={cls(
                  'w-full text-start px-4 py-3 border-0 bg-transparent cursor-pointer transition-colors hover:bg-[var(--bw-soft)]',
                  !n.read_at && '!bg-[#eff6ff] dark:!bg-[#0e2646] border-l-4 border-l-[#e11d48]',
                )}
                onClick={() => {
                  void read([n.id])
                  setOpen(false)
                  if (n.link) nav(n.link)
                }}
              >
                <div className="flex gap-2.5 items-start">
                  {!n.read_at && <span className="w-2.5 h-2.5 rounded-full bg-[#e11d48] mt-1.5 flex-none" />}
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-bold text-[var(--bw-ink)] break-words">{n.title}</div>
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
      <button type="button" className="swk-create" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Quick Add">
        <Plus size={16} />
        <span className="hidden xl:inline">Quick Add</span>
        <ChevronDown size={14} className="opacity-75 hidden xl:inline" />
      </button>
      <HeaderMenuPortal open={open} onClose={() => setOpen(false)} triggerRef={triggerRef} role="menu" style={{ minWidth: 276 }}>
        {items.map((i, idx) => (
          <motion.div key={i.to} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * 0.02 }}>
            <Link role="menuitem" to={i.to} onClick={() => setOpen(false)}>
              <span className="ic">
                <i.icon size={16} />
              </span>
              <span>
                <b className="font-semibold text-[var(--bw-ink)]">{i.label}</b>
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
 * Floating Workspace Navigator Popup — 100% BETTERWAYOS Architecture.
 * Replaces the docked left sidebar so every page opens full-width with live Green/Red status,
 * grouped dedicated pages in the open section, Dedicated Sidebar link, and instant workspace jump.
 */
function WorkspaceNavigatorPopup({
  open,
  onClose,
  sectionKey,
  sectionLabel,
  pageTitle,
  items,
  activeTo,
  numbered,
  pulse,
}: {
  open: boolean
  onClose: () => void
  sectionKey?: string
  sectionLabel: string
  pageTitle: string
  items: NavItem[]
  activeTo: string
  numbered: boolean
  pulse: LivePulseSummary
}) {
  const { me, can } = useMeta()
  const layoutVersion = useNavLayout()
  const [filterQ, setFilterQ] = useState('')
  const allSections = useMemo(() => launcherApps(can, me), [can, me, layoutVersion])

  if (!open) return null

  const hasGroups = items.some(i => Boolean(i.group))
  const groupedSections: Array<{ groupLabel: string; entries: Array<{ item: NavItem; idx: number }> }> = []
  if (items.length > 0) {
    if (hasGroups) {
      items.forEach((item, idx) => {
        const g = item.group || sectionLabel
        const existing = groupedSections.find(s => s.groupLabel === g)
        if (existing) existing.entries.push({ item, idx })
        else groupedSections.push({ groupLabel: g, entries: [{ item, idx }] })
      })
    } else {
      groupedSections.push({ groupLabel: sectionLabel, entries: items.map((item, idx) => ({ item, idx })) })
    }
  }

  const needle = filterQ.trim().toLowerCase()
  const filteredApps = needle
    ? allSections.filter(a =>
        [a.label, a.blurb, ...a.items.map(x => `${x.label} ${x.desc ?? ''}`)].join(' ').toLowerCase().includes(needle),
      )
    : allSections

  const dedicatedSidebarHref = sectionKey ? `/sidebar?section=${encodeURIComponent(sectionKey)}` : '/sidebar'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Navigator & Live Activity Popup"
      className="fixed inset-0 z-[105] bg-[#070e1a]/55 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 overflow-hidden no-print"
      onClick={onClose}
    >
      <div
        className="bw-workspace-popup w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-[24px] border border-[var(--bw-gold)]/55 bg-[var(--bw-card)] shadow-[0_28px_72px_-18px_rgba(4,24,18,0.65)] flex flex-col overflow-hidden"
        style={{
          paddingTop: 'var(--swk-safe-top, env(safe-area-inset-top, 0px))',
          paddingBottom: 'var(--swk-safe-bottom, env(safe-area-inset-bottom, 0px))',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Pinned Glossy Corporate Midnight Navy Header & Live Results Strip */}
        <div className="shrink-0 p-4 sm:p-5 bg-[linear-gradient(135deg,#061428_0%,#0c284e_52%,#144272_100%)] text-white border-b border-[#5e9ed2]/42 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onClose}
                aria-label="Back and close workspace navigator"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/12 hover:bg-white/22 px-3 h-8 text-xs font-bold text-white cursor-pointer shrink-0 transition"
              >
                <ArrowLeft size={13} /> Back
              </button>
              <SwkEmblem tone="dark" detail="nav" label="" className="size-10 shrink-0 hidden sm:block" />
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#b8d8f4] truncate">
                  Live Workspace Popup · Currently Open Dedicated Page
                </div>
                <div className="font-display text-base sm:text-lg font-extrabold text-white truncate">
                  {sectionLabel} — <span className="text-[#b8d8f4]">{pageTitle}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Link
                to={dedicatedSidebarHref}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#5e9ed2]/55 bg-[#5e9ed2]/20 hover:bg-[#5e9ed2]/32 px-3 h-8 text-xs font-bold text-[#b8d8f4] no-underline transition"
              >
                <LayoutGrid size={12} /> <span className="hidden sm:inline">Dedicated Sidebar</span>
              </Link>
              <Link
                to="/home"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 px-3 h-8 text-xs font-bold text-white no-underline transition"
              >
                Home
              </Link>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close workspace popup"
                className="grid size-8 place-items-center rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <Link to="/dashboard" onClick={onClose} className="bw-shine-green rounded-2xl px-3.5 py-2 no-underline block">
              <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">
                <span>Ongoing / In Process</span>
                <CheckCircle2 size={13} />
              </div>
              <div className="font-display font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {pulse.ongoingLeadsCount}
              </div>
              <div className="text-[10.5px] text-emerald-50/90">Highlighted green leads →</div>
            </Link>

            <Link
              to="/dashboard"
              onClick={onClose}
              className={cls(
                'rounded-2xl px-3.5 py-2 no-underline block',
                pulse.cancelledLostCount > 0
                  ? 'bw-shine-red'
                  : 'border border-white/15 bg-white/10 text-white',
              )}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold uppercase tracking-wider text-red-100">
                <span>Cancelled / Lost</span>
                <AlertTriangle size={13} />
              </div>
              <div className="font-display font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {pulse.cancelledLostCount}
              </div>
              <div className="text-[10.5px] text-red-50/90">
                {pulse.cancelledLostCount > 0 ? 'Red alerts with reasons →' : 'No red alerts right now'}
              </div>
            </Link>

            <Link to="/pipeline" onClick={onClose} className="rounded-2xl border border-[#5e9ed2]/45 bg-white/10 px-3.5 py-2 no-underline block">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#b8d8f4]">Active Deals</div>
              <div className="font-display font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {pulse.openDealsCount}
              </div>
              <div className="text-[10.5px] text-sky-100/85">12-stage brokerage board →</div>
            </Link>

            <Link to="/home#assigned-tasks" onClick={onClose} className="rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2 no-underline block">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#b8d8f4]">Assigned Tasks</div>
              <div className="font-display font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {pulse.openTasksCount}
              </div>
              <div className="text-[10.5px] text-sky-100/85">Open follow-ups &amp; actions →</div>
            </Link>
          </div>
        </div>

        {/* Scrollable Workspace Directory */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
          {groupedSections.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-primary)]">
                  Dedicated Pages in {sectionLabel}
                </span>
                <span className="text-[11px] text-[var(--bw-muted)]">Click any page to open full-width</span>
              </div>
              {groupedSections.map(sec => (
                <div key={sec.groupLabel} className="swk-sidebar-group space-y-2">
                  {hasGroups && (
                    <div className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-primary)] px-1">
                      {sec.groupLabel}
                    </div>
                  )}
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {sec.entries.map(({ item: i, idx }) => {
                      const active = i.to === activeTo
                      return (
                        <Link
                          key={i.to}
                          to={i.to}
                          onClick={onClose}
                          onMouseEnter={() => preloadRoute(i.to)}
                          aria-current={active ? 'page' : undefined}
                          className={cls(
                            'flex items-start gap-2.5 rounded-2xl border p-3 no-underline transition',
                            active
                              ? 'bw-pill-ongoing border-[#34d399]'
                              : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/70 hover:border-[var(--bw-primary)]',
                          )}
                        >
                          <span
                            className={cls(
                              'grid size-8 shrink-0 place-items-center rounded-xl',
                              active ? 'bg-white/20 text-white' : 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary)]',
                            )}
                          >
                            <i.icon size={15} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-1.5">
                              <b className={cls('text-xs font-bold truncate', active ? 'text-white' : 'text-[var(--bw-ink)]')}>
                                {i.label}
                              </b>
                              {active ? (
                                <span className="rounded-full bg-white/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white">
                                  Live
                                </span>
                              ) : numbered && !hasGroups ? (
                                <span className="font-mono text-[10px] font-bold text-[var(--bw-muted)]">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                              ) : null}
                            </span>
                            {i.desc && (
                              <span className={cls('block text-[11px] line-clamp-1 mt-0.5', active ? 'text-emerald-50/90' : 'text-[var(--bw-muted)]')}>
                                {i.desc}
                              </span>
                            )}
                          </span>
                        </Link>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 border-t border-[var(--bw-line)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-muted)]">
                Jump to Any Dedicated Page (Workflow Pinned)
              </span>
              <div className="relative w-full sm:w-64">
                <Search size={13} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
                <input
                  value={filterQ}
                  onChange={e => setFilterQ(e.target.value)}
                  placeholder="Filter pages…"
                  className="h-8 w-full rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] ps-8 pe-3 text-xs outline-none focus:border-[var(--bw-primary)]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {filteredApps.map(app => {
                const isCurSection = app.label === sectionLabel
                return (
                  <Link
                    key={app.key}
                    to={app.landing}
                    onClick={onClose}
                    onMouseEnter={() => preloadRoute(app.landing)}
                    className={cls(
                      'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold no-underline transition',
                      isCurSection
                        ? 'border-[var(--bw-primary)] bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]'
                        : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-ink)] hover:border-[var(--bw-primary)]',
                    )}
                  >
                    <app.icon size={14} className="shrink-0 text-[var(--bw-primary)]" />
                    <span className="truncate">{app.label}</span>
                  </Link>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Pill Sequential Workflow Stepper (BETTERWAYOS parity + full accessible `<nav aria-label="${label} pages">` contract).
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
    <button type="button" className="btn outline sm shrink-0 swk-back-btn" onClick={goBack} aria-label="Back to the previous page" title="Back (Alt + Left arrow)" data-testid="back-button">
      <ArrowLeft size={15} /> <span className="swk-hide-sm">Back</span>
    </button>
  )
}

export function Shell() {
  const { me, setMe, meta, can } = useMeta()
  const layoutVersion = useNavLayout()
  const uiCustom = useUiCustomization()
  const toast = useToast()
  const qc = useQueryClient()
  const nav = useNavigate()
  const loc = useLocation()
  const sipSnap = useSipClient()
  const isStaff = Boolean(me?.id && !me?.party_id)
  const isIndependent = isIndependentExecutiveUser(me)
  const mustChangePw = Boolean(me?.mustChangePassword)
  const canFieldLive = canAccessFieldLiveMap(me)
  const canAi = isStaff && can('ai', 'view')

  const [palette, setPalette] = useState(false)
  const [guide, setGuide] = useState(false)
  const [userMenu, setUserMenu] = useState(false)
  const [navPopupOpen, setNavPopupOpen] = useState(false)
  const [opsSheet, setOpsSheet] = useState(false)
  const [activeDock, setActiveDock] = useState<'sip' | 'chat' | null>(null)
  const [sideCollapsed, setSideCollapsed] = useState(() => { try { return localStorage.getItem('swk:sidebar-collapsed') === '1' } catch { return false } })
  const toggleSidebar = () => setSideCollapsed(c => { try { localStorage.setItem('swk:sidebar-collapsed', c ? '0' : '1') } catch { /* private mode */ } return !c })
  useEffect(() => {
    setNavPopupOpen(false)
    setOpsSheet(false)
    setUserMenu(false)
  }, [loc.pathname, loc.search])

  useEffect(() => {
    const onOpenPopup = () => setNavPopupOpen(true)
    window.addEventListener('swk:open-workspace-popup', onOpenPopup)
    return () => window.removeEventListener('swk:open-workspace-popup', onOpenPopup)
  }, [])

  const userRef = useRef<HTMLDivElement>(null)

  const isPrint = loc.pathname.startsWith('/print')
  const chatUnread =
    useQuery({
      queryKey: ['chat-unread'],
      enabled: isStaff && !mustChangePw && !isPrint,
      queryFn: () => get<{ unread: number }>('/api/chat/unread'),
      refetchInterval: 60000,
    }).data?.unread ?? 0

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
        setPalette(true)
      }
      if (e.key === 'Escape') {
        setOpsSheet(false)
        setNavPopupOpen(false)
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
      if (target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\')) nav(target, { replace: detail?.replace === true })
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
    const onSipWake = () => { void sipClient.init(true) }
    const onSipCallEnded = () => { void sipClient.hangup() }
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
  const startPage = isOwnerSwkUser(me) ? '/owner' : '/home'
  const pageTitle = isHome ? 'All apps' : isSidebarPage ? 'Dedicated Sidebar' : here?.item.label ?? titleFromPath(loc.pathname)
  const sectionLabel = isHome || isSidebarPage ? 'SWK OS' : here?.section.label ?? 'Workspace'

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
  const isFieldOrVoicePath = loc.pathname === '/reception-qr' || loc.pathname.startsWith('/field-duty') || loc.pathname === '/field-live' || loc.pathname.startsWith('/phone') || loc.pathname.startsWith('/utilities')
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
  const sessionLabel = sessionSec >= 3600
    ? `${Math.floor(sessionSec / 3600)}h ${Math.floor((sessionSec % 3600) / 60)}m`
    : `${Math.floor(sessionSec / 60)}m`

  const darkHeader =
    (uiCustom.isCustomDomActive
      ? isColorDark(uiCustom.prefs.colors.headerBg)
      : uiCustom.darkMode) ||
    (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark')

  return (
    <div className="swk-app">
      <LogoAmbientBackground variant="os" enabled={uiCustom.prefs.layout.ambientMotion !== false} />
      <div className="swk-main-col">
        <header className="swk-top no-print">
          {isStaff && (
            <button
              type="button"
              className="swk-tbtn hidden lg:grid"
              onClick={toggleSidebar}
              aria-label={sideCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sideCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sideCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          )}
          {/* SWK OS Live Status & Floating Workspace Navigator Trigger */}
          {isStaff && !isSidebarPage && (
            <button
              type="button"
              className={`bw-nav-popup-trigger ${isHome ? 'hidden md:inline-flex' : ''}`}
              onClick={() => setNavPopupOpen(o => !o)}
              aria-label="Open Workspace Navigator & Live Activity Popup"
              aria-expanded={navPopupOpen}
              title="Open Dedicated Pages & Live Status Popup"
            >
              <Menu size={15} />
              <span className="hidden lg:inline max-w-[120px] truncate">{here ? here.section.label : 'Workspaces'}</span>
              {pulse.ongoingLeadsCount > 0 && (
                <span className="hidden min-[420px]:inline-flex items-center gap-1 rounded-full bg-[#10b981] px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold text-white shadow-xs">
                  {pulse.ongoingLeadsCount}
                </span>
              )}
              {pulse.cancelledLostCount > 0 && (
                <span className="hidden min-[420px]:inline-flex items-center gap-1 rounded-full bg-[#dc2626] px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold text-white shadow-xs">
                  !{pulse.cancelledLostCount}
                </span>
              )}
            </button>
          )}

          <BackButton startPage={startPage} />
          <Link to={startPage} className="swk-top-brand" aria-label="SWK Properties OS, start page">
            <Animated3dAppIcon
              size={34}
              glow={false}
              className={cls('md:hidden', !isHome && 'hidden sm:inline-flex')}
              alt="SWK Properties OS"
            />
            <SwkLogo className="word swk-hide-sm" tone={darkHeader ? 'dark' : 'light'} variant="nav" />
          </Link>

          <div className="swk-mtitle md:hidden" aria-hidden="true">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={loc.pathname}
                className="swk-mtitle-inner"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <span className="swk-mtitle-eyebrow">{isHome ? 'SWK Properties' : here?.section.label || 'SWK OS'}</span>
                <span className="swk-mtitle-text">{isHome ? 'Home' : pageTitle}</span>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="swk-top-title">
            <div className="crumb">
              <Link to="/home">SWK OS</Link>
              {here && (
                <>
                  <ChevronRight size={12} className="shrink-0" />
                  <button
                    type="button"
                    onClick={() => setNavPopupOpen(true)}
                    className="truncate border-0 bg-transparent p-0 text-inherit cursor-pointer hover:text-[var(--bw-primary)] font-semibold"
                  >
                    {here.section.label}
                  </button>
                </>
              )}
              <ChevronRight size={12} className="shrink-0" />
              <b className="truncate">{pageTitle}</b>
            </div>
          </div>

          <div className="hidden md:block flex-1 min-w-2" />
          <DubaiClock />
          {isStaff && !mustChangePw && (
            <button
              type="button"
              className="swk-tbtn hidden 2xl:inline-flex items-center !w-auto px-2.5 gap-1.5"
              onClick={() => lockScreenNow('manual')}
              title="Active session timer — click to lock screen"
              aria-label="Lock SWK OS screen"
            >
              <Timer size={14} className="text-[var(--bw-primary)]" />
              <span className="font-mono-num text-[11.5px] font-bold">{sessionLabel}</span>
              <Lock size={12} className="opacity-70" />
            </button>
          )}
          {isStaff && !mustChangePw && (
            <span className="hidden 2xl:inline-flex shrink-0">
              <GuideSwitch />
            </span>
          )}
          <button type="button" className="swk-search-pill" onClick={() => setPalette(true)} aria-label="Search (Ctrl K)">
            <Search size={15} />
            <span className="swk-hide-sm">Search OS…</span>
            <kbd>Ctrl K</kbd>
          </button>
          {!mustChangePw && (
            <button
              type="button"
              className="swk-tbtn hidden lg:inline-flex items-center !w-auto px-2.5 gap-1.5"
              onClick={uiCustom.toggleDrawer}
              aria-label="Customise UI (Alt+U)"
              title="Customise UI Studio — Themes, Colors, Fonts, Highlights, Pin & Drag (Alt+U)"
            >
              <Palette size={15} />
              <span className="hidden 2xl:inline text-[11.5px] font-semibold">Customise UI</span>
            </button>
          )}
          {!mustChangePw && canCustomise && (
            <button
              type="button"
              className="swk-tbtn hidden xl:inline-flex items-center !w-auto px-2.5 gap-1.5"
              onClick={() => window.dispatchEvent(new Event(TOGGLE_SWK_PAGE_EDIT))}
              aria-label="Edit page"
              title="Edit UI — hide/rename sections, add sheets, tables, dashboards & draggable sticky notes"
            >
              <Edit3 size={15} />
              <span className="hidden 2xl:inline text-[11.5px] font-semibold">Edit UI</span>
            </button>
          )}
          {!mustChangePw && (
            <button
              type="button"
              className="swk-tbtn hidden lg:grid"
              onClick={uiCustom.toggleDarkQuick}
              title={uiCustom.darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle theme"
            >
              {uiCustom.darkMode ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          )}
          {!mustChangePw && <ChatNotifier />}
          {!mustChangePw && <NotificationBell />}
          <span className="hidden md:inline-flex shrink-0">
            <QuickCreate />
          </span>
          <div className="relative shrink-0" ref={userRef}>
            <button type="button" className="swk-avatar cursor-pointer" onClick={() => setUserMenu(o => !o)} aria-label="Account menu" aria-expanded={userMenu}>
              <StaffPhoto email={me?.email} name={me?.name} className="size-full object-cover object-top" fallback={initials} />
            </button>
            <HeaderMenuPortal
              open={userMenu}
              onClose={() => setUserMenu(false)}
              triggerRef={userRef}
              style={{ minWidth: 268 }}
              role="menu"
            >
              <div className="px-3 py-2.5">
                <div className="font-semibold text-[var(--bw-ink)] text-[14px] truncate">{me?.name}</div>
                <div className="text-xs text-[var(--bw-muted)] truncate">{me?.email}</div>
              </div>
              <div className="sep" />
              {isStaff && (
                <Link to="/sidebar" onClick={() => setUserMenu(false)}>
                  <span className="ic"><LayoutGrid size={16} /></span>Dedicated Sidebar Page
                </Link>
              )}
              {isStaff && can('finance', 'view') && !isRestrictedStaffUser(me) && (
                <Link to="/expenses" onClick={() => setUserMenu(false)}>
                  <span className="ic"><Receipt size={16} /></span>Expenses &amp; All-Time Reports
                </Link>
              )}
              {canPrintReceptionQr(me) ? (
                <Link to="/reception-display" onClick={() => setUserMenu(false)}>
                  <span className="ic"><QrCode size={16} /></span>Reception check-in code screen
                </Link>
              ) : isStaff && !isIndependent ? (
                <Link to="/reception-qr" onClick={() => setUserMenu(false)}>
                  <span className="ic"><Camera size={16} /></span>Scan &amp; Check-In Attendance
                </Link>
              ) : null}
              {isStaff && (
                <>
                  <button type="button" className="item" onClick={() => { setUserMenu(false); lockScreenNow('manual') }}>
                    <span className="ic"><Lock size={16} /></span>Lock screen ({sessionLabel})
                  </button>
                  <button type="button" className="item" onClick={() => { setUserMenu(false); openManageLockPin() }}>
                    <span className="ic"><ShieldCheck size={16} /></span>Local lock PIN
                  </button>
                </>
              )}
              {isStaff && (
                <Link to="/team" onClick={() => setUserMenu(false)}>
                  <span className="ic"><Users size={16} /></span>Team directory
                </Link>
              )}
              <Link to="/profile" onClick={() => setUserMenu(false)}>
                <span className="ic"><UserRound size={16} /></span>My profile &amp; password
              </Link>
              <Link to="/workspace-tools" onClick={() => setUserMenu(false)}>
                <span className="ic"><Languages size={16} /></span>Language &amp; preferences
              </Link>
              {!mustChangePw && (
                <button type="button" className="item" onClick={() => { setUserMenu(false); uiCustom.toggleDarkQuick() }}>
                  <span className="ic">{uiCustom.darkMode ? <Sun size={16} /> : <Moon size={16} />}</span>{uiCustom.darkMode ? 'Light mode' : 'Dark mode'}
                </button>
              )}
              {!mustChangePw && (
                <button type="button" className="item" onClick={() => { setUserMenu(false); uiCustom.openDrawer() }}>
                  <span className="ic"><Palette size={16} /></span>Customise UI (Colors, Fonts &amp; Pins)
                </button>
              )}
              {!mustChangePw && canCustomise && (
                <button type="button" className="item" onClick={() => { setUserMenu(false); window.dispatchEvent(new Event(TOGGLE_SWK_PAGE_EDIT)) }}>
                  <span className="ic"><Edit3 size={16} /></span>Edit this page (Page Builder)
                </button>
              )}
              <Link to="/mobile-apps" onClick={() => setUserMenu(false)} onMouseEnter={() => preloadRoute('/mobile-apps')}>
                <span className="ic"><QrCode size={16} /></span>Mobile Apps (Android &amp; iOS)
              </Link>
              <Link to="/home" onClick={() => setUserMenu(false)}>
                <span className="ic"><LayoutGrid size={16} /></span>All apps
              </Link>
              <button type="button" className="item" onClick={() => { setUserMenu(false); setGuide(true) }}>
                <span className="ic"><LifeBuoy size={16} /></span>Help guide
              </button>
              <div className="sep" />
              <button type="button" className="item" onClick={() => void logout()}>
                <span className="ic"><LogOut size={16} /></span>Sign out
              </button>
            </HeaderMenuPortal>
          </div>
        </header>

        {!mustChangePw && <PinnedQuickDock />}

        {isStaff && activeCall && (
          <div className="md:hidden no-print px-4 py-2 bg-[#061428] text-white flex items-center justify-between gap-2 border-b border-[#5e9ed2]/35">
            <Link to="/phone" className="flex items-center gap-2 min-w-0 flex-1 no-underline text-white">
              <span className="size-2 rounded-full bg-[#10b981] shrink-0" />
              <span className="truncate text-xs font-semibold">
                {activeCall.isMaskedVault ? 'Masked Vault Call' : activeCall.remoteDisplay} · {activeCall.state === 'connected' ? `${Math.floor(activeCall.durationSec / 60)}:${String(activeCall.durationSec % 60).padStart(2, '0')}` : 'Ringing…'}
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
                <button type="button" onClick={() => sipClient.toggleMute()} className="size-7 rounded-full bg-white/15 text-white grid place-items-center border-0 cursor-pointer" aria-label={activeCall.muted ? 'Unmute' : 'Mute'}>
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
              <span className="px-2 py-0.5 rounded-full bg-[#5e9ed2] text-[#061428] font-extrabold text-[10px] uppercase tracking-wider">Demo Sandbox</span>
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

        {/* Full-Width Dedicated Page Body (Zero Fixed Left Sidebar — Clean Header & Footer Fit) */}
        <div className="swk-body-row">
        {isStaff && !mustChangePw && <SwkSidebar collapsed={sideCollapsed} layoutVersion={layoutVersion} />}
        <div className="swk-body">
          <main className="swk-main" id="main">
            <GuideLayer>
              {!isHome && !isSidebarPage && <WorkflowStepper pathname={loc.pathname} search={loc.search} />}
              {!isHome && !isSidebarPage && here && isOwnerWorkspace && sectionItems.length > 1 && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--bw-gold-line)] bg-[var(--bw-card)] px-4 py-2.5 shadow-xs no-print">
                  <div className="flex items-center gap-2 text-xs">
                    <Crown size={15} className="text-[var(--bw-gold-deep)]" />
                    <span className="font-bold text-[var(--bw-ink)]">Owner Dedicated Page:</span>
                    <span className="bw-pill-ongoing rounded-full border px-2.5 py-0.5 text-[11px] font-bold">{pageTitle}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to="/home"
                      className="bw-btn bw-btn-outline text-xs min-h-[32px] px-3 py-1 no-underline"
                    >
                      All apps
                    </Link>
                    <Link
                      to="/sidebar?section=shabib_corner"
                      className="bw-btn bw-btn-outline text-xs min-h-[32px] px-3 py-1 no-underline"
                    >
                      Dedicated Sidebar
                    </Link>
                    <button
                      type="button"
                      onClick={() => setNavPopupOpen(true)}
                      className="bw-btn bw-btn-obsidian text-xs min-h-[32px] px-3 py-1"
                    >
                      <LayoutGrid size={13} /> Switch Owner Page ({sectionItems.length})
                    </button>
                  </div>
                </div>
              )}
              <div className="w-full max-w-[1380px] mx-auto">
                {(isHome || loc.pathname === '/owner') && isStaff && <InstallAppBanner appName="SWK OS" />}
                {!isHome && !isSidebarPage && isStaff && <PageGuideBar />}
                <motion.div key={loc.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}>
                  <PageSectionEditor>
                    <Outlet context={{ openGuide: () => setGuide(true), openSearch: () => setPalette(true), logout }} />
                  </PageSectionEditor>
                </motion.div>

                <footer className="no-print mt-10 border-t border-[var(--line)] pt-5 pb-6 flex flex-wrap items-center justify-between gap-4 text-[11.5px] text-[var(--muted)]">
                  <div className="flex flex-wrap items-center gap-4">
                    <Link to={startPage} className="inline-flex items-center no-underline" aria-label={SWK_COMPANY_NAME}>
                      <SwkLogo
                        tone={uiCustom.darkMode ? 'dark' : 'light'}
                        variant="nav"
                        label={SWK_COMPANY_NAME}
                        className="h-12 sm:h-14 w-auto"
                      />
                    </Link>
                    <span className="hidden sm:inline-block h-7 w-[1px] bg-[var(--line)]" aria-hidden="true" />
                    <div className="space-y-0.5 leading-snug">
                      <div className="font-semibold text-[var(--ink)]">{SWK_COMPANY_NAME}</div>
                      <div className="text-[11px]">{SWK_COMPANY_ADDRESS_LINE1} · Dubai, UAE</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium">
                    <span>RERA ORN {SWK_RERA_ORN}</span>
                    <span aria-hidden="true">·</span>
                    <span>DET Licence #{SWK_TRADE_LICENSE}</span>
                    <span aria-hidden="true">·</span>
                    <a
                      href={`https://${SWK_COMPANY_PRIMARY_WEBSITE}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-[var(--bw-primary)] hover:underline no-underline"
                    >
                      {SWK_COMPANY_PRIMARY_WEBSITE}
                    </a>
                  </div>
                </footer>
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

      {/* Floating Workspace Navigator Popup */}
      <WorkspaceNavigatorPopup
        open={navPopupOpen}
        onClose={() => setNavPopupOpen(false)}
        sectionKey={here?.section.key}
        sectionLabel={sectionLabel}
        pageTitle={pageTitle}
        items={sectionItems}
        activeTo={here?.item.to ?? '/home'}
        numbered={!isOwnerWorkspace && sectionItems.length >= 3}
        pulse={pulse}
      />

      {/* Mobile Field / QR / SIP + Full Role-Scoped Company Ops Drawer */}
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

      {/* Chat and calling live in the SWK Inside app. The softphone stays only where SWK OS still dials (cold calling) or while a call is live. */}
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
          <div><b className="font-display text-[var(--bw-ink)]">Full-width pages &amp; Live Workspace Popup</b> — Click the Corporate Midnight Navy workspace button at the top-left anytime to see live Green Ongoing &amp; Red Cancelled/Lost counts, open Dedicated Sidebar, or jump to any section.</div>
          <div><b className="font-display text-[var(--bw-ink)]">Step-by-step workflow bar</b> — Inside any section, click numbered pills or Prev/Next to move smoothly through the agency chain without hunting through menus.</div>
          <div><b className="font-display text-[var(--bw-ink)]">Real Estate Agency Flow</b> — 01 Cold Calling &amp; Follow-Ups → 02 Permanent Ref # CRM → 03 12-Step Deals Board &amp; Property Matching → 04 Form A/F, Viewings, Offers, NOC &amp; DLD Transfer → 05 Expenses &amp; Commission Split.</div>
          <div><b className="font-display text-[var(--bw-ink)]">Quick search</b> — Press <kbd className="border border-[var(--bw-line)] rounded px-1.5">Ctrl</kbd> + <kbd className="border border-[var(--bw-line)] rounded px-1.5">K</kbd> anytime to search properties, leads, deals, leases, cheques, and invoices.</div>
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
