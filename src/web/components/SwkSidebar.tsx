import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  Briefcase,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Crown,
  Edit3,
  EyeOff,
  FileCheck2,
  Layers,
  LayoutGrid,
  Pin,
  Search,
  Shield,
  Sparkles,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { findNav, isNavItemVisible, navSections, type NavItem } from '../swk/nav'
import { useMeta } from '../lib/meta'
import { useUiCustomization } from '../lib/uiCustomization'
import { useUiCustomiser } from '../context/UiCustomiserContext'
import { isOwnerSwkUser } from '@shared/swk-staff-access'
import { cls } from '../lib/format'
import { preloadRoute } from '../lib/prefetch'
import { SWK_EASE } from './ui/CorporatePrimitives21'

export type SidebarFolder = {
  key: string
  label: string
  icon: LucideIcon
  items: Array<NavItem & { section?: string }>
}

/** Plain-language corporate folders matching Betterway OS's collapsible sub-folder sidebar, powered by SWK's own nav & RBAC. */
const GROUPS: Array<{ key: string; label: string; icon: LucideIcon; sections: string[] }> = [
  { key: 'sales', label: 'Sales & Clients', icon: Briefcase, sections: ['sales_desk', 'cold_calling', 'clients', 'pipeline', 'sales', 'mortgage_desk'] },
  { key: 'team', label: 'Team & Daily Work', icon: Users, sections: ['work', 'command', 'messages', 'team', 'field'] },
  { key: 'money', label: 'Finance & Accounts', icon: Wallet, sections: ['expenses', 'finance'] },
  { key: 'records', label: 'Records & Compliance', icon: FileCheck2, sections: ['master_log', 'vault', 'compliance'] },
  { key: 'marketing', label: 'Marketing & Tools', icon: Sparkles, sections: ['website', 'tools', 'ai_lab'] },
  { key: 'owner', label: 'Owner & Settings', icon: Shield, sections: ['shabib_corner', 'dashboard', 'admin'] },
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
      ...(owner ? [{ label: 'Owner Home', to: '/owner', icon: Crown }] : []),
      { label: 'All Apps', to: '/home', icon: LayoutGrid },
      ...(ui.prefs.pinning.pinnedItems ?? []).map(p => ({ label: p.label, to: p.to, icon: Pin as LucideIcon })),
    ]
    const sections = navSections()
      .map(sec => ({ ...sec, items: sec.items.filter(i => isNavItemVisible(i, can, me)) }))
      .filter(sec => sec.items.length > 0)
    const known = new Set(GROUPS.flatMap(g => g.sections))
    const unlisted = sections.filter(x => !known.has(x.key)).map(x => x.key)
    const groupDefs = unlisted.length > 0
      ? [...GROUPS, { key: 'more', label: 'More Desks', icon: Layers, sections: unlisted }]
      : GROUPS

    const groups: SidebarFolder[] = groupDefs
      .filter(g => !customiser.isFolderHidden(g.key))
      .map(g => {
        const seen = new Set<string>()
        const items = g.sections
          .flatMap(k => {
            const sec = sections.find(x => x.key === k)
            return sec ? sec.items.map(i => ({ ...i, section: sec.label })) : []
          })
          .filter(i => !seen.has(i.to) && seen.add(i.to))
          .filter(i => !customiser.isNavItemHidden(i.to))
          .map(i => ({ ...i, label: customiser.getNavItemLabel(i.to, i.label) }))
        return {
          key: g.key,
          label: customiser.getFolderLabel(g.key, g.label),
          icon: g.icon,
          items,
        }
      })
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
    owner,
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
}: {
  folders: SidebarFolder[]
  activeTo: string
  filter: string
  openMap: Record<string, boolean>
  onToggleFolder: (key: string) => void
  variant?: 'desktop' | 'mobile'
  onNavigate?: () => void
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
                        ? 'text-[#144272] dark:text-[#5e9ed2]'
                        : 'text-[var(--bwos-muted,#50647e)]'
                    }`}
                  />
                  <span className="truncate">{f.label}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="bw-sidebar-folder-count">{f.items.length}</span>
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
                    className="p-1 rounded-lg text-[#144272] dark:text-[#5e9ed2] hover:bg-[var(--bw-hover)] bg-transparent border-0 cursor-pointer"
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
                    {f.items.map((item, idx) => {
                      const active = item.to === activeTo
                      const Icon = item.icon
                      const heading =
                        !q && item.section && item.section !== f.items[idx - 1]?.section ? (
                          <div className="swk-sidebar-sub">{item.section}</div>
                        ) : null
                      return (
                        <Fragment key={item.to}>
                          {heading}
                          <Link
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
                                active ? 'text-[#b8d8f4]' : 'text-[#144272] dark:text-[#5e9ed2]'
                              }`}
                            />
                            <span className="truncate flex-1 relative z-10">{item.label}</span>
                            {item.isNew && (
                              <span
                                className={`relative z-10 text-[9.5px] px-1.5 py-0.5 rounded-full font-semibold font-mono-num shrink-0 ${
                                  active
                                    ? 'bg-white/20 text-[#dcebfb]'
                                    : 'bg-[#5e9ed2]/20 text-[#144272] dark:text-[#b8d8f4]'
                                }`}
                              >
                                New
                              </span>
                            )}
                          </Link>
                        </Fragment>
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
        <div className="px-3 py-4 text-center text-[11px] text-[var(--bwos-muted,#50647e)]">
          No folders or desks match &ldquo;{filter}&rdquo;.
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
  const { folders, activeTo, owner } = useSwkSidebarFolders(layoutVersion)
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
        'swk-sidebar no-print hidden md:flex flex-col shrink-0 border-r border-[var(--bwos-border,#d6e0ec)] bg-[var(--bwos-surface,#FFFFFF)]/92 backdrop-blur-md transition-all duration-200',
        collapsed && 'is-collapsed',
      )}
    >
      {!collapsed && (
        <div className="p-2.5 pb-1.5 space-y-2 border-b border-[var(--bwos-border,#d6e0ec)]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--bwos-muted,#50647e)] absolute left-2.5 top-2.5 pointer-events-none" />
            <input
              type="search"
              value={filter}
              onChange={e => setFilter(e.target.value)}
              placeholder="Filter folders & desks…"
              aria-label="Filter sidebar folders"
              className="w-full h-8 pl-8 pr-2.5 rounded-xl text-xs bg-[var(--bwos-surface-2,#e6edf6)] border border-[var(--bwos-border,#d6e0ec)] text-[var(--bwos-ink,#061428)] focus:outline-none focus:border-[#144272]"
            />
          </div>
          <div className="flex items-center justify-between px-0.5 text-[10px]">
            <span className="font-semibold uppercase tracking-[0.12em] text-[var(--bwos-muted,#50647e)]">
              {folders.length} {folders.length === 1 ? 'Folder' : 'Folders'}
            </span>
            <button
              type="button"
              onClick={toggleAll}
              className="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-semibold text-[#144272] dark:text-[#5e9ed2] hover:underline cursor-pointer"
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
        {owner && !collapsed && pendingDecisions > 0 && (
          <Link
            to="/decisions"
            className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#5e9ed2]/16 border border-[#5e9ed2]/40 text-xs font-bold text-[#061428] dark:text-[#b8d8f4] no-underline hover:bg-[#5e9ed2]/24 transition"
          >
            <span>Owner Decisions</span>
            <span className="font-mono-num px-2 py-0.5 rounded-full bg-[#061428] text-[#b8d8f4] text-[10px]">
              {pendingDecisions}
            </span>
          </Link>
        )}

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
                      ? 'bg-gradient-to-br from-[#061428] to-[#144272] text-[#b8d8f4] shadow-xs border border-[#5e9ed2]/45'
                      : 'text-[#144272] dark:text-[#5e9ed2] hover:bg-[var(--bwos-surface-2,#e6edf6)]',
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
          />
        )}
      </div>
    </aside>
  )
}
