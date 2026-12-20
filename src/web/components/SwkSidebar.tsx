import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, Crown, LayoutGrid, Pin, Search, type LucideIcon } from 'lucide-react'
import { findNav, isNavItemVisible, navSections, type NavItem } from '../swk/nav'
import { useMeta } from '../lib/meta'
import { useUiCustomization } from '../lib/uiCustomization'
import { isOwnerSwkUser } from '@shared/swk-staff-access'
import { cls } from '../lib/format'

/** Desktop folder sidebar (layout ported from Betterway OS), fed by SWK's own nav, Owner menu layout and access rules. */
type Folder = { key: string; label: string; items: NavItem[] }
const OPEN_KEY = 'swk:sidebar-folders:v1'
const readOpen = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}') } catch { return {} } }

export function SwkSidebar({ collapsed, layoutVersion }: { collapsed: boolean; layoutVersion?: unknown }) {
  const { me, can } = useMeta()
  const loc = useLocation()
  const ui = useUiCustomization()
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>(readOpen)
  const owner = isOwnerSwkUser(me)
  const activeTo = findNav(loc.pathname, loc.search)?.item.to ?? loc.pathname

  const folders = useMemo<Folder[]>(() => {
    const pinned: NavItem[] = [
      ...(owner ? [{ label: 'Owner Home', to: '/owner', icon: Crown }] : []),
      { label: 'All apps', to: '/home', icon: LayoutGrid },
      ...(ui.prefs.pinning.pinnedItems ?? []).map(p => ({ label: p.label, to: p.to, icon: Pin as LucideIcon })),
    ]
    const sections = navSections()
      .map(s => ({ key: s.key, label: s.label, items: s.items.filter(i => isNavItemVisible(i, can, me)) }))
      .filter(s => s.items.length > 0)
    return [{ key: 'pinned', label: 'Pinned', items: pinned }, ...sections]
    // layoutVersion changes when the Owner edits the company menu
  }, [owner, ui.prefs.pinning.pinnedItems, can, me, layoutVersion])

  // Open the folder holding the current page.
  useEffect(() => {
    const f = folders.find(f => f.items.some(i => i.to === activeTo))
    if (f && !open[f.key]) setOpen(o => ({ ...o, [f.key]: true }))
  }, [activeTo, folders]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(OPEN_KEY, JSON.stringify(open)) } catch { /* private mode */ } }, [open])

  const q = filter.trim().toLowerCase()
  const shown = q ? folders.map(f => ({ ...f, items: f.items.filter(i => i.label.toLowerCase().includes(q) || f.label.toLowerCase().includes(q)) })).filter(f => f.items.length) : folders
  const isOpen = (k: string) => (q ? true : open[k] ?? k === 'pinned')
  const allOpen = folders.every(f => isOpen(f.key))
  const toggleAll = () => setOpen(Object.fromEntries(folders.map(f => [f.key, !allOpen])))

  if (collapsed) {
    return (
      <aside aria-label="SWK OS folders" className="swk-sidebar is-collapsed no-print">
        {folders[0]!.items.map(i => (
          <Link key={i.to} to={i.to} title={i.label} aria-label={i.label} className={cls('swk-sidebar-icon', activeTo === i.to && 'is-active')}>
            <i.icon size={16} />
          </Link>
        ))}
      </aside>
    )
  }

  return (
    <aside aria-label="SWK OS folders" className="swk-sidebar no-print">
      <div className="swk-sidebar-head">
        <label className="relative block">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--bw-muted)] pointer-events-none" />
          <input type="search" value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter folders & pages…" aria-label="Filter folders and pages" className="swk-sidebar-filter" />
        </label>
        <div className="flex items-center justify-between px-0.5 text-[10px]">
          <span className="font-bold uppercase tracking-[0.12em] text-[var(--bw-muted)]">{folders.length} folders</span>
          <button type="button" onClick={toggleAll} className="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-semibold text-[var(--bw-primary)] cursor-pointer hover:underline">
            {allOpen ? <><ChevronsDownUp size={12} /> Collapse all</> : <><ChevronsUpDown size={12} /> Expand all</>}
          </button>
        </div>
      </div>
      <nav className="swk-sidebar-body">
        {shown.map(f => {
          const o = isOpen(f.key)
          const hasActive = f.items.some(i => i.to === activeTo)
          return (
            <div key={f.key}>
              <button type="button" aria-expanded={o} onClick={() => setOpen(s => ({ ...s, [f.key]: !o }))} className={cls('swk-sidebar-folder', hasActive && 'has-active')}>
                <span className="truncate">{f.label}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="swk-sidebar-count">{f.items.length}</span>
                  <ChevronDown size={14} className={cls('opacity-70 transition-transform', !o && '-rotate-90')} />
                </span>
              </button>
              <AnimatePresence initial={false}>
                {o && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                    <div className="swk-sidebar-rail">
                      {f.items.map(i => {
                        const active = i.to === activeTo
                        return (
                          <Link key={i.to} to={i.to} title={i.desc || i.label} aria-current={active ? 'page' : undefined} className={cls('swk-sidebar-item', active && 'is-active')}>
                            <i.icon size={14} className="shrink-0" />
                            <span className="truncate flex-1">{i.label}</span>
                            {i.isNew && <span className="swk-sidebar-badge">New</span>}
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
        {shown.length === 0 && <p className="px-3 py-4 text-center text-[11px] text-[var(--bw-muted)]">No folders or pages match “{filter}”.</p>}
      </nav>
    </aside>
  )
}
