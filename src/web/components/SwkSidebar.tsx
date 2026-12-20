import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, Crown, LayoutGrid, Pin, Search, type LucideIcon } from 'lucide-react'
import { findNav, isNavItemVisible, navSections, type NavItem } from '../swk/nav'
import { useMeta } from '../lib/meta'
import { useUiCustomization } from '../lib/uiCustomization'
import { isOwnerSwkUser } from '@shared/swk-staff-access'
import { cls } from '../lib/format'

/** Desktop folder sidebar (layout ported from Betterway OS), fed by SWK's own nav, Owner menu layout and access rules. */
type Folder = { key: string; label: string; items: Array<NavItem & { section?: string }> }

/** Plain-language groups so a new starter sees a handful of folders, not every SWK section. Unlisted sections land in "More". */
const GROUPS: Array<{ key: string; label: string; sections: string[] }> = [
  { key: 'sales', label: 'Sales & clients', sections: ['sales_desk', 'cold_calling', 'clients', 'pipeline', 'sales', 'mortgage_desk'] },
  { key: 'team', label: 'Team & daily work', sections: ['work', 'command', 'messages', 'team', 'field'] },
  { key: 'money', label: 'Money', sections: ['expenses', 'finance'] },
  { key: 'records', label: 'Records & compliance', sections: ['master_log', 'vault', 'compliance'] },
  { key: 'marketing', label: 'Marketing & tools', sections: ['website', 'tools', 'ai_lab'] },
  { key: 'owner', label: 'Owner & settings', sections: ['shabib_corner', 'dashboard', 'admin'] },
]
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
      .map(sec => ({ ...sec, items: sec.items.filter(i => isNavItemVisible(i, can, me)) }))
      .filter(sec => sec.items.length > 0)
    const known = new Set(GROUPS.flatMap(g => g.sections))
    const groups = [...GROUPS, { key: 'more', label: 'More', sections: sections.filter(x => !known.has(x.key)).map(x => x.key) }]
      .map(g => {
        const seen = new Set<string>()
        const items = g.sections.flatMap(k => sections.find(x => x.key === k)?.items.map(i => ({ ...i, section: sections.find(x => x.key === k)!.label })) ?? [])
          .filter(i => !seen.has(i.to) && seen.add(i.to))
        return { key: g.key, label: g.label, items }
      })
      .filter(g => g.items.length > 0)
    return [{ key: 'pinned', label: 'Start here', items: pinned }, ...groups]
    // layoutVersion changes when the Owner edits the company menu
  }, [owner, ui.prefs.pinning.pinnedItems, can, me, layoutVersion])

  // Open the folder holding the current page.
  useEffect(() => {
    const f = folders.find(f => f.items.some(i => i.to === activeTo))
    if (f && !open[f.key]) setOpen(o => ({ ...o, [f.key]: true }))
  }, [activeTo, folders]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(OPEN_KEY, JSON.stringify(open)) } catch { /* private mode */ } }, [open])
  // Keep the current page visible in a long folder (after the open animation).
  useEffect(() => { const t = setTimeout(() => document.querySelector('.swk-sidebar-item.is-active')?.scrollIntoView({ block: 'nearest' }), 260); return () => clearTimeout(t) }, [activeTo])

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
                      {f.items.map((i, idx) => {
                        const active = i.to === activeTo
                        const heading = !q && i.section && i.section !== f.items[idx - 1]?.section ? <div className="swk-sidebar-sub">{i.section}</div> : null
                        return (<Fragment key={i.to}>{heading}
                          <Link to={i.to} title={i.desc || i.label} aria-current={active ? 'page' : undefined} className={cls('swk-sidebar-item', active && 'is-active')}>
                            <i.icon size={14} className="shrink-0" />
                            <span className="truncate flex-1">{i.label}</span>
                            {i.isNew && <span className="swk-sidebar-badge">New</span>}
                          </Link></Fragment>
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
