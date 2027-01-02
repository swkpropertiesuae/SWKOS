import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  Building2,
  CalendarCheck,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Crown,
  Database,
  Edit3,
  EyeOff,
  FileCheck,
  FileCheck2,
  FileSignature,
  HandCoins,
  KanbanSquare,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Contact,
  Megaphone,
  PhoneCall,
  Pin,
  Search,
  Shield,
  Sun,
  UserPlus,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { findNav, isNavItemVisible, navSections, type NavItem } from '../swk/nav'
import { useMeta } from '../lib/meta'
import { useUiCustomization } from '../lib/uiCustomization'
import { useUiCustomiser } from '../context/UiCustomiserContext'
import { isOwnerSwkUser } from '@shared/access'
import { cls } from '../lib/format'
import { get } from '../lib/api'
import { preloadRoute } from '../lib/prefetch'
import { SWK_EASE } from './ui/CorporatePrimitives21'

export type SidebarFolder = {
  key: string
  label: string
  icon: LucideIcon
  heading?: string
  items: Array<NavItem & { section?: string }>
}

/**
 * Sidebar folders in the order the work is done: first the deal pipeline step by step,
 * then the company's own operations. Each desk sits in exactly one folder (matched by path);
 * anything not listed here (custom sections, company lists) lands in "More".
 */
type GroupDef = { key: string; label: string; icon: LucideIcon; paths: string[]; heading?: string }
const GROUPS: GroupDef[] = [
  { heading: 'Leads to closing', key: 'my_day', label: 'My Day', icon: Sun, paths: ['/sales-desk', '/my-work', '/daily-work', '/my-calls', '/calendar', '/my-deals', '/sheets', '/expenses-claims'] },
  { key: 'my_team', label: 'My Team', icon: Users, paths: ['/my-team', '/command-center', '/staff-report', '/e/tasks', '/e/universal_approvals', '/e/daily_reports', '/e/projects'] },
  { key: 'step_leads', label: '1. Leads', icon: PhoneCall, paths: ['/enquiries', '/crm', '/call-lists', '/cold-calling', '/cold-calling?tab=followups', '/dubai-agency-hub', '/whatsapp', '/email', '/e/lead_routing_rules'] },
  { key: 'step_crm', label: '2. Clients', icon: UserPlus, paths: ['/e/parties', '/e/opportunities', '/crm-vault', '/partner-agents'] },
  { key: 'step_listings', label: '3. Listings', icon: Building2, paths: ['/share-projects', '/available-inventory', '/inventory-lists', '/permits', '/smart-search', '/offplan', '/secondary', '/e/secondary_listings', '/e/mandates', '/portal-listings', '/listings', '/ecosystem'] },
  { key: 'step_viewings', label: '4. Viewings & Offers', icon: CalendarCheck, paths: ['/e/viewings', '/nocs', '/field-duty', '/e/field_sessions', '/field-live', '/e/offers'] },
  { key: 'step_deals', label: '5. Deals', icon: KanbanSquare, paths: ['/pipeline', '/e/jobs'] },
  { key: 'step_contract', label: '6. Form F & Mortgage', icon: FileSignature, paths: ['/e/sales_contracts', '/mortgage-desk', '/e/mortgage_cases'] },
  { key: 'step_transfer', label: '7. NOC & DLD Transfer', icon: FileCheck, paths: ['/e/developer_requests', '/e/dld_filings'] },
  { key: 'step_leasing', label: '8. Leasing', icon: KeyRound, paths: ['/e/leases', '/e/rent_schedules', '/pdc', '/e/maintenance', '/owners'] },
  { key: 'step_close', label: '9. Commission', icon: HandCoins, paths: ['/commissions', '/e/invoices', '/e/receipts', '/withdrawals'] },
  {
    heading: 'Company',
    key: 'owner',
    label: 'Owner',
    icon: Crown,
    paths: ['/owner', '/decisions', '/shabibs-corner?tab=fast-track', '/shabibs-corner?tab=approvals', '/shabibs-corner?tab=legal-forms', '/shabibs-corner?tab=closings', '/shabibs-corner?tab=ledger', '/shabibs-corner?tab=bulk-ai'],
  },
  { key: 'management', label: 'Dashboard & Reports', icon: LayoutDashboard, paths: ['/dashboard', '/reports', '/market', '/open-data'] },
  { key: 'hr', label: 'HR & Salaries', icon: Contact, paths: ['/team', '/e/employees', '/reception-qr', '/check-ins', '/attendance-sheet', '/e/attendance', '/e/leave_requests', '/e/immigration_cases', '/e/payslips', '/warnings', '/agents'] },
  { key: 'accounts', label: 'Accounts', icon: Wallet, paths: ['/expenses', '/invoice-designer', '/e/bills', '/e/payments', '/e/bank_transactions', '/finance/statements'] },
  { key: 'docs', label: 'Documents & RERA', icon: FileCheck2, paths: ['/client-vault', '/documents', '/e/esign_requests', '/rera', '/e/kyc_checks', '/e/aml_reports', '/compliance', '/e/agent_authorisations', '/e/compliance_cases'] },
  { key: 'records', label: 'Company Records', icon: Database, paths: ['/e/properties', '/e/units', '/e/communities', '/e/developers', '/e/payment_plan_templates', '/e/fixed_assets', '/dld-import', '/master-log'] },
  { key: 'marketing', label: 'Marketing & Website', icon: Megaphone, paths: ['/digital-card', '/social-media', '/website'] },
  { key: 'tools', label: 'Tools & Training', icon: Wrench, paths: ['/ai', '/academy', '/toolkit', '/utilities/word', '/studio', '/document-tools', '/utilities/translator', '/utilities/uae-search', '/get-inside', '/mobile-apps'] },
  { key: 'admin', label: 'Settings', icon: Shield, paths: ['/admin/settings', '/e/branches', '/e/departments', '/admin/roles', '/admin/integrations', '/automations', '/admin/backup', '/admin/audit', '/e/audit_events', '/customise-ui', '/admin/sections', '/lists'] },
]

const OPEN_KEY = 'swk:sidebar-folders:v1'
const readOpen = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}')
  } catch {
    return {}
  }
}

export function useSwkSidebarFolders(layoutVersion?: unknown): {
  folders: SidebarFolder[]
  activeTo: string
  owner: boolean
} {
  const { me, can } = useMeta()
  const loc = useLocation()
  const ui = useUiCustomization()
  const customiser = useUiCustomiser()
  const owner = isOwnerSwkUser(me)
  const activeTo = findNav(loc.pathname, loc.search)?.item.to ?? loc.pathname

  const folders = useMemo<SidebarFolder[]>(() => {
    const pinned: NavItem[] = [
      { label: 'All Apps', to: '/home', icon: LayoutGrid },
      ...(ui.prefs.pinning.pinnedItems ?? []).map(p => ({ label: p.label, to: p.to, icon: Pin as LucideIcon })),
    ]
    const visible = navSections().flatMap(sec =>
      sec.items.filter(i => isNavItemVisible(i, can, me)).map(i => ({ ...i, section: sec.label })),
    )
    const byPath = new Map<string, (typeof visible)[number]>()
    for (const i of visible) if (!byPath.has(i.to)) byPath.set(i.to, i)
    const placed = new Set(GROUPS.flatMap(g => g.paths))
    const more = [...byPath.values()].filter(i => !placed.has(i.to)).map(i => i.to)
    const groupDefs: GroupDef[] = more.length ? [...GROUPS, { key: 'more', label: 'More', icon: Layers, paths: more }] : GROUPS

    const groups: SidebarFolder[] = groupDefs
      .filter(g => !customiser.isFolderHidden(g.key))
      .map(g => ({
        key: g.key,
        label: customiser.getFolderLabel(g.key, g.label),
        icon: g.icon,
        heading: g.heading,
        items: g.paths
          .map(p => byPath.get(p))
          .filter((i): i is (typeof visible)[number] => Boolean(i) && !customiser.isNavItemHidden(i!.to))
          .map(i => ({ ...i, label: customiser.getNavItemLabel(i.to, i.label) })),
      }))
      .filter(g => g.items.length > 0)

    const pinnedFolder: SidebarFolder = {
      key: 'pinned',
      label: customiser.getFolderLabel('pinned', 'Pinned & Quick Launch'),
      icon: Pin,
      items: pinned.map(i => ({ ...i, label: customiser.getNavItemLabel(i.to, i.label) })),
    }
    return [pinnedFolder, ...groups]
    // layoutVersion triggers recomputation when the Owner updates company nav layout
  }, [
    ui.prefs.pinning.pinnedItems,
    can,
    me,
    layoutVersion,
    customiser.isFolderHidden,
    customiser.getFolderLabel,
    customiser.isNavItemHidden,
    customiser.getNavItemLabel,
  ])

  return { folders, activeTo, owner }
}

export function SwkSidebarFolderList({
  folders,
  activeTo,
  filter,
  openMap,
  onToggleFolder,
  variant = 'desktop',
  onNavigate,
  badges,
}: {
  folders: SidebarFolder[]
  activeTo: string
  filter: string
  openMap: Record<string, boolean>
  onToggleFolder: (key: string) => void
  variant?: 'desktop' | 'mobile'
  onNavigate?: () => void
  /** Count shown on an item, keyed by its path (e.g. pending Owner decisions). */
  badges?: Record<string, number>
}) {
  const customiser = useUiCustomiser()
  const q = filter.trim().toLowerCase()
  const shown = q
    ? folders
        .map(f => ({
          ...f,
          items: f.label.toLowerCase().includes(q)
            ? f.items
            : f.items.filter(i => `${i.label} ${i.desc ?? ''} ${i.section ?? ''}`.toLowerCase().includes(q)),
        }))
        .filter(f => f.items.length > 0)
    : folders

  const pillLayoutId = variant === 'desktop' ? 'bw-sidebar-active-pill' : 'bw-mobile-sidebar-active-pill'

  return (
    <div className="space-y-1.5">
      {shown.map(f => {
        const FolderIcon = f.icon
        const isOpen = q ? true : (openMap[f.key] ?? f.key === 'pinned')
        const hasActive = f.items.some(i => i.to === activeTo)

        return (
          <div key={f.key} className="space-y-1">
            {!q && f.heading && <div className="swk-sidebar-sub pt-2">{f.heading}</div>}
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-folder-id={f.key}
                aria-expanded={isOpen}
                onClick={() => onToggleFolder(f.key)}
                className="bw-sidebar-folder-btn flex-1"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <FolderIcon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      hasActive || isOpen
                        ? 'text-[#096ca3] dark:text-[#4ab1ed]'
                        : 'text-[var(--bwos-muted,#445461)]'
                    }`}
                  />
                  <span className="truncate">{f.label}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {!isOpen && f.items.some(i => (badges?.[i.to] ?? 0) > 0) && <span className="size-2 rounded-full bg-[#dc2626]" aria-label="Something is waiting" />}
                  <ChevronDown
                    className={`w-3.5 h-3.5 opacity-70 transition-transform duration-200 ${
                      isOpen ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </span>
              </button>
              {customiser.editMode && f.key !== 'pinned' && (
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    title={`Rename folder ${f.label}`}
                    onClick={() => {
                      const next = window.prompt('Rename sidebar folder:', f.label)
                      if (next !== null) customiser.renameFolder(f.key, next)
                    }}
                    className="p-1 rounded-lg text-[#096ca3] dark:text-[#4ab1ed] hover:bg-[var(--bw-hover)] bg-transparent border-0 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title={`Hide folder ${f.label}`}
                    onClick={() => customiser.toggleFolderHidden(f.key)}
                    className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/10 bg-transparent border-0 cursor-pointer"
                  >
                    <EyeOff className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  key={`${f.key}-panel`}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: SWK_EASE }}
                  className="overflow-hidden"
                >
                  <div className="bw-sidebar-subrail space-y-0.5 py-0.5">
                    {f.items.map(item => {
                      const active = item.to === activeTo
                      const Icon = item.icon
                      return (
                          <Link
                            key={item.to}
                            to={item.to}
                            onClick={onNavigate}
                            onMouseEnter={() => preloadRoute(item.to)}
                            title={item.desc || item.label}
                            aria-current={active ? 'page' : undefined}
                            className={`bw-sidebar-item no-underline ${active ? 'is-active' : ''}`}
                          >
                            {active && (
                              <motion.span
                                layoutId={pillLayoutId}
                                transition={{ duration: 0.22, ease: SWK_EASE }}
                                className="bw-sidebar-active-pill"
                                aria-hidden="true"
                              />
                            )}
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 relative z-10 ${
                                active ? 'text-[var(--bw-ink)]' : 'text-[#096ca3] dark:text-[#4ab1ed]'
                              }`}
                            />
                            <span className="truncate flex-1 relative z-10">{item.label}</span>
                            {(badges?.[item.to] ?? 0) > 0 && (
                              <span className="relative z-10 font-mono-num px-1.5 py-0.5 rounded-full bg-[#2f5f8f] text-[#e7f5fe] text-[10px] shrink-0">
                                {badges![item.to]}
                              </span>
                            )}
                          </Link>
                      )
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )
      })}

      {shown.length === 0 && (
        <div className="px-3 py-4 text-center text-[11px] text-[var(--bwos-muted,#445461)]">
          No page matches &ldquo;{filter}&rdquo;.
        </div>
      )}
    </div>
  )
}

export function SwkSidebar({
  collapsed,
  layoutVersion,
  pendingDecisions = 0,
}: {
  collapsed: boolean
  layoutVersion?: unknown
  pendingDecisions?: number
}) {
  const { folders, activeTo } = useSwkSidebarFolders(layoutVersion)
  const waiting = useQuery({ queryKey: ['enquiries-waiting'], queryFn: () => get<{ counts: { waiting: number } }>('/api/v1/enquiries', { view: 'waiting' }), refetchInterval: 60_000 }).data?.counts.waiting ?? 0
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>(readOpen)

  // Auto-open the folder holding the active route
  useEffect(() => {
    const f = folders.find(folder => folder.items.some(i => i.to === activeTo))
    if (f && !open[f.key]) setOpen(o => ({ ...o, [f.key]: true }))
  }, [activeTo, folders]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify(open))
    } catch {
      /* private mode */
    }
  }, [open])

  useEffect(() => {
    const t = setTimeout(() => {
      document.querySelector('.bw-sidebar-item.is-active')?.scrollIntoView({ block: 'nearest' })
    }, 260)
    return () => clearTimeout(t)
  }, [activeTo])

  const toggleFolder = useCallback((key: string) => {
    setOpen(prev => ({ ...prev, [key]: !(prev[key] ?? key === 'pinned') }))
  }, [])

  const allExpanded = useMemo(
    () => folders.length > 0 && folders.every(f => Boolean(open[f.key] ?? f.key === 'pinned')),
    [folders, open],
  )

  const toggleAll = useCallback(() => {
    setOpen(Object.fromEntries(folders.map(f => [f.key, !allExpanded])))
  }, [folders, allExpanded])

  return (
    <aside
      aria-label="Primary Workspace Sidebar"
      className={cls(
        'swk-sidebar no-print hidden md:flex flex-col shrink-0 border-r border-[var(--bwos-border,#d4e4ee)] bg-[var(--bwos-surface,#FFFFFF)]/92 backdrop-blur-md transition-all duration-200',
        collapsed && 'is-collapsed',
      )}
    >
      {!collapsed && (
        <div className="p-2.5 pb-1.5 space-y-2 border-b border-[var(--bwos-border,#d4e4ee)]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--bwos-muted,#445461)] absolute left-2.5 top-2.5 pointer-events-none" />
            <input
              type="search"
              value={filter}
              onChange={e => setFilter(e.target.value)}
              placeholder="Find a page"
              aria-label="Filter sidebar folders"
              className="w-full h-8 pl-8 pr-2.5 rounded-xl text-xs bg-[var(--bwos-surface-2,#e5f0f7)] border border-[var(--bwos-border,#d4e4ee)] text-[var(--bwos-ink,#2f5f8f)] focus:outline-none focus:border-[#35658f]"
            />
          </div>
          <div className="flex justify-end px-0.5 text-[11px]">
            <button
              type="button"
              onClick={toggleAll}
              className="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-semibold text-[#096ca3] dark:text-[#4ab1ed] hover:underline cursor-pointer"
            >
              {allExpanded ? (
                <>
                  <ChevronsDownUp className="w-3 h-3" />
                  Collapse all
                </>
              ) : (
                <>
                  <ChevronsUpDown className="w-3 h-3" />
                  Expand all
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <div className={cls('flex-1 overflow-y-auto', collapsed ? 'p-2 space-y-1' : 'p-2.5 space-y-2.5')}>
        {collapsed ? (
          <div className="space-y-1 flex flex-col items-center">
            {(folders[0]?.items || []).map(item => {
              const Icon = item.icon
              const active = item.to === activeTo
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onMouseEnter={() => preloadRoute(item.to)}
                  title={item.label}
                  aria-label={item.label}
                  className={cls(
                    'flex items-center justify-center w-10 h-10 rounded-xl transition-colors no-underline',
                    active
                      ? 'bg-gradient-to-br from-[#2f5f8f] to-[#35658f] text-[#e7f5fe] shadow-xs border border-[#35aded]/45'
                      : 'text-[#096ca3] dark:text-[#4ab1ed] hover:bg-[var(--bwos-surface-2,#e5f0f7)]',
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                </Link>
              )
            })}
          </div>
        ) : (
          <SwkSidebarFolderList
            folders={folders}
            activeTo={activeTo}
            filter={filter}
            openMap={open}
            onToggleFolder={toggleFolder}
            variant="desktop"
            badges={{ '/decisions': pendingDecisions, '/enquiries': waiting }}
          />
        )}
      </div>
    </aside>
  )
}
