import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  LayoutGrid,
  PanelLeft,
  Search,
  X,
} from 'lucide-react'
import { useMeta } from '../../lib/meta'
import { get } from '../../lib/api'
import { LAUNCHER_CATEGORIES, launcherApps, type NavItem } from '../../swk/nav'
import { useNavLayout } from '../../lib/navLayout'

/**
 * Dedicated Sidebar Page (`/sidebar`):
 * Separate full-page structured sidebar navigation designed to fit cleanly between
 * the sticky header and footer with zero overlap on desktop, tablet, and mobile.
 * Desktop renders a sticky left category rail bounded cleanly inside its column alongside
 * the full section directory; mobile renders horizontal category jump pills + full-width cards.
 */
export default function SidebarPage() {
  const { me, can } = useMeta()
  const layoutVersion = useNavLayout()
  const [sp, setSp] = useSearchParams()
  const activeSectionKey = sp.get('section') || ''
  const [activeCatId, setActiveCatId] = useState<string>('all')
  const [q, setQ] = useState('')

  const dashQ = useQuery({
    queryKey: ['dashboard-live-pulse'],
    enabled: Boolean(me && !me.party_id),
    queryFn: () => get<any>('/api/dashboard'),
    staleTime: 30_000,
  })

  const pulse = useMemo(
    () => ({
      ongoingLeadsCount: Number(dashQ.data?.kpis?.ongoing_leads_count ?? 0),
      cancelledLostCount: Number(dashQ.data?.kpis?.cancelled_lost_leads_count ?? 0),
      openDealsCount: Number(dashQ.data?.kpis?.open_jobs ?? 0),
      openTasksCount: Number(dashQ.data?.kpis?.open_tasks_count ?? dashQ.data?.kpis?.my_tasks ?? 0),
    }),
    [dashQ.data],
  )

  const apps = useMemo(() => launcherApps(can, me), [can, me, layoutVersion])
  const focusedSection = useMemo(
    () => (activeSectionKey ? apps.find(a => a.key === activeSectionKey) ?? null : null),
    [apps, activeSectionKey],
  )

  const needle = q.trim().toLowerCase()
  const filteredApps = useMemo(() => {
    if (!needle) return apps
    return apps
      .map(app => {
        const appMatches =
          app.label.toLowerCase().includes(needle) || app.blurb.toLowerCase().includes(needle)
        const matchingItems = app.items.filter(
          i =>
            i.label.toLowerCase().includes(needle) ||
            (i.desc ?? '').toLowerCase().includes(needle) ||
            (i.group ?? '').toLowerCase().includes(needle),
        )
        if (!appMatches && matchingItems.length === 0) return null
        return { ...app, items: appMatches ? app.items : matchingItems }
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
  }, [apps, needle])

  const byKey = useMemo(() => new Map(filteredApps.map(a => [a.key, a])), [filteredApps])
  const categorizedKeys = useMemo(() => new Set(LAUNCHER_CATEGORIES.flatMap(c => c.keys)), [])
  const extraSections = useMemo(
    () => filteredApps.filter(a => !categorizedKeys.has(a.key)),
    [filteredApps, categorizedKeys],
  )

  const categories = useMemo(() => {
    const base = LAUNCHER_CATEGORIES.map(cat => ({
      ...cat,
      sections: cat.keys
        .map(key => byKey.get(key))
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    })).filter(c => c.sections.length > 0)
    if (extraSections.length > 0) {
      base.push({
        id: 'other',
        title: `${base.length + 1}. Custom & Role-Specific Workspaces`,
        shortLabel: 'Custom',
        subtitle: 'Assigned workspaces and company custom sections',
        keys: extraSections.map(s => s.key),
        sections: extraSections,
      })
    }
    return base
  }, [byKey, extraSections])

  const visibleCategories = useMemo(() => {
    if (needle || activeCatId === 'all') return categories
    return categories.filter(c => c.id === activeCatId)
  }, [categories, activeCatId, needle])

  const groupItems = (items: NavItem[], fallbackLabel: string) => {
    const hasGroups = items.some(i => Boolean(i.group))
    if (!hasGroups) return [{ groupLabel: fallbackLabel, entries: items }]
    const out: Array<{ groupLabel: string; entries: NavItem[] }> = []
    for (const item of items) {
      const g = item.group || fallbackLabel
      const existing = out.find(s => s.groupLabel === g)
      if (existing) existing.entries.push(item)
      else out.push({ groupLabel: g, entries: [item] })
    }
    return out
  }

  return (
    <div className="mx-auto max-w-[1360px] space-y-4 pb-6" data-testid="dedicated-sidebar-page">
      {/* Top Toolbar Card — fits cleanly below header, zero duplicate Back button */}
      <section className="bw-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)] flex items-center gap-1.5">
              <PanelLeft size={12} className="shrink-0" /> Dedicated Sidebar Navigation
            </div>
            <h1 className="m-0 mt-0.5 font-display text-lg sm:text-xl font-bold text-[var(--bw-ink)] break-words">
              {focusedSection ? `${focusedSection.label} — Sidebar` : 'All Workspaces & Sidebar'}
            </h1>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64 min-w-0">
              <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Search pages or sections…"
                aria-label="Filter sidebar pages"
                className="h-10 sm:h-9 w-full rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] ps-9 pe-8 text-[16px] sm:text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Clear filter"
                  className="absolute end-2 top-1/2 -translate-y-1/2 grid size-6 place-items-center rounded-full border-0 bg-transparent text-[var(--bw-muted)] cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <Link
              to="/home"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#144272] hover:bg-[#0b2a4d] text-white px-3.5 h-10 sm:h-9 text-xs font-bold no-underline transition shrink-0"
            >
              <LayoutGrid size={13} /> Home
            </Link>
          </div>
        </div>

        {/* Live Telemetry Pulse Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <Link to="/dashboard" className="bw-shine-green rounded-2xl px-3.5 py-2.5 no-underline block text-white">
            <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">
              <span className="truncate">Ongoing / In Process</span>
              <CheckCircle2 size={13} className="shrink-0" />
            </div>
            <div className="font-display font-mono-num text-xl font-extrabold text-white mt-0.5">
              {pulse.ongoingLeadsCount}
            </div>
          </Link>

          <Link
            to="/crm"
            className={`rounded-2xl px-3.5 py-2.5 no-underline block ${
              pulse.cancelledLostCount > 0
                ? 'bw-shine-red text-white'
                : 'border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)]'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold uppercase tracking-wider">
              <span className="truncate">Cancelled / Lost</span>
              <AlertTriangle size={13} className="shrink-0" />
            </div>
            <div className={`font-display font-mono-num text-xl font-extrabold mt-0.5 ${pulse.cancelledLostCount > 0 ? 'text-white' : 'text-[var(--bw-ink)]'}`}>
              {pulse.cancelledLostCount}
            </div>
          </Link>

          <Link
            to="/pipeline"
            className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3.5 py-2.5 no-underline block text-[var(--bw-ink)]"
          >
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--bw-primary)] truncate">Active Deals</div>
            <div className="font-display font-mono-num text-xl font-extrabold mt-0.5 text-[var(--bw-ink)]">{pulse.openDealsCount}</div>
          </Link>

          <Link
            to="/home#assigned-tasks"
            className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3.5 py-2.5 no-underline block text-[var(--bw-ink)]"
          >
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)] truncate">
              Assigned Tasks
            </div>
            <div className="font-display font-mono-num text-xl font-extrabold mt-0.5 text-[var(--bw-ink)]">{pulse.openTasksCount}</div>
          </Link>
        </div>

        {/* Mobile / Tablet Wrapping Category Selector Pills (zero horizontal clipping) */}
        {!needle && categories.length > 1 && (
          <div className="flex lg:hidden flex-wrap items-center gap-1.5" role="tablist" aria-label="Sidebar categories">
            <button
              type="button"
              role="tab"
              aria-selected={activeCatId === 'all' && !focusedSection}
              onClick={() => {
                setActiveCatId('all')
                if (activeSectionKey) setSp({})
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-bold border cursor-pointer transition ${
                activeCatId === 'all' && !focusedSection
                  ? 'bg-[#061428] text-white border-[#061428]'
                  : 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]'
              }`}
            >
              All ({apps.length})
            </button>
            {categories.map(cat => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={activeCatId === cat.id && !focusedSection}
                onClick={() => {
                  setActiveCatId(cat.id)
                  if (activeSectionKey) setSp({})
                }}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-bold border cursor-pointer transition ${
                  activeCatId === cat.id && !focusedSection
                    ? 'bg-[#144272] text-white border-[#144272]'
                    : 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]'
                }`}
              >
                {cat.shortLabel} ({cat.sections.length})
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Main Two-Pane Sidebar Layout — Bounded strictly between Header & Footer */}
      <div className="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)] items-start">
        {/* Desktop Sticky Left Sidebar Rail (never overlaps sticky header or footer) */}
        <aside
          aria-label="Workspace sidebar categories"
          className="hidden lg:flex flex-col bw-card p-3 space-y-3 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-160px)] overflow-y-auto"
        >
          <div className="px-2 pt-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-muted)]">
            Workspace Directory
          </div>
          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setActiveCatId('all')
                if (activeSectionKey) setSp({})
              }}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold border-0 cursor-pointer text-left transition ${
                activeCatId === 'all' && !focusedSection
                  ? 'bg-[#061428] text-white'
                  : 'bg-transparent text-[var(--bw-ink)] hover:bg-[var(--bw-soft)]'
              }`}
            >
              <span className="truncate">All Categories</span>
              <span className="font-mono text-[10.5px] opacity-80">{apps.length}</span>
            </button>

            {categories.map(cat => {
              const selected = activeCatId === cat.id && !focusedSection
              return (
                <div key={cat.id} className="space-y-0.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCatId(cat.id)
                      if (activeSectionKey) setSp({})
                    }}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold border-0 cursor-pointer text-left transition ${
                      selected
                        ? 'bg-[#144272] text-white'
                        : 'bg-transparent text-[var(--bw-ink)] hover:bg-[var(--bw-soft)]'
                    }`}
                  >
                    <span className="truncate">{cat.shortLabel}</span>
                    <span className="font-mono text-[10.5px] opacity-75">{cat.sections.length}</span>
                  </button>
                  <div className="pl-2 space-y-0.5">
                    {cat.sections.map(sec => {
                      const isFocused = focusedSection?.key === sec.key
                      return (
                        <button
                          key={sec.key}
                          type="button"
                          onClick={() => {
                            setSp({ section: sec.key })
                            setActiveCatId(cat.id)
                          }}
                          className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium border-0 cursor-pointer text-left transition ${
                            isFocused
                              ? 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] font-bold'
                              : 'bg-transparent text-[var(--bw-muted)] hover:bg-[var(--bw-soft)] hover:text-[var(--bw-ink)]'
                          }`}
                        >
                          <sec.icon size={13} className="shrink-0 opacity-80" />
                          <span className="truncate flex-1">{sec.label}</span>
                          <ChevronRight size={11} className="shrink-0 opacity-50" />
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </nav>
        </aside>

        {/* Right Directory Pane */}
        <div className="space-y-4 min-w-0">
          {focusedSection && !needle && (
            <section className="bw-card border-[var(--bw-primary-line)] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--bw-line)]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--bw-primary-tint)] text-[var(--bw-primary)]">
                    <focusedSection.icon size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                      Selected Section Pages
                    </div>
                    <h2 className="m-0 font-display text-base font-bold text-[var(--bw-ink)] truncate">
                      {focusedSection.label} ({focusedSection.items.length})
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSp({})}
                  className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-1.5 text-[11px] font-bold text-[var(--bw-ink)] cursor-pointer shrink-0"
                >
                  Show All Sections
                </button>
              </div>

              <div className="space-y-4">
                {groupItems(focusedSection.items, focusedSection.label).map(grp => (
                  <div key={grp.groupLabel} className="space-y-2">
                    {focusedSection.items.some(i => Boolean(i.group)) && (
                      <div className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-primary)]">
                        {grp.groupLabel}
                      </div>
                    )}
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {grp.entries.map(item => (
                        <Link
                          key={item.to}
                          to={item.to}
                          className="bw-card flex items-start gap-3 p-3.5 no-underline hover:border-[var(--bw-primary)] transition"
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--bw-primary-tint)] text-[var(--bw-primary)]">
                            <item.icon size={16} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-1">
                              <b className="text-[13px] font-bold text-[var(--bw-ink)] truncate">{item.label}</b>
                              <ArrowUpRight size={13} className="text-[var(--bw-muted)] shrink-0" />
                            </span>
                            {item.desc && (
                              <span className="mt-0.5 block text-[11.5px] text-[var(--bw-muted)] line-clamp-2">
                                {item.desc}
                              </span>
                            )}
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {visibleCategories.map(cat => (
            <section key={cat.id} className="bw-card p-4 sm:p-5 space-y-4">
              <div className="pb-2.5 border-b border-[var(--bw-line)]">
                <h2 className="m-0 font-display text-[15px] font-bold text-[var(--bw-ink)]">{cat.title}</h2>
                <p className="m-0 mt-0.5 text-xs text-[var(--bw-muted)]">{cat.subtitle}</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {cat.sections.map(sec => (
                  <div
                    key={sec.key}
                    className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/55 p-3.5 space-y-2.5 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--bw-line)]">
                      <Link to={sec.landing} className="flex items-center gap-2 no-underline min-w-0">
                        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--bw-primary-tint)] text-[var(--bw-primary)]">
                          <sec.icon size={15} />
                        </span>
                        <span className="font-display text-sm font-bold text-[var(--bw-ink)] truncate">{sec.label}</span>
                      </Link>
                      <span className="font-mono text-[10.5px] font-semibold text-[var(--bw-muted)] shrink-0">
                        {sec.items.length} {sec.items.length === 1 ? 'page' : 'pages'}
                      </span>
                    </div>
                    <div className="grid gap-1.5">
                      {sec.items.map(item => (
                        <Link
                          key={item.to}
                          to={item.to}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-2 text-xs no-underline hover:border-[var(--bw-primary)] transition min-w-0"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <item.icon size={13} className="shrink-0 text-[var(--bw-primary)]" />
                            <span className="min-w-0">
                              <span className="block font-bold text-[var(--bw-ink)] truncate">{item.label}</span>
                              {item.desc && (
                                <span className="block text-[10.5px] text-[var(--bw-muted)] truncate">{item.desc}</span>
                              )}
                            </span>
                          </span>
                          <ArrowUpRight size={13} className="shrink-0 text-[var(--bw-muted)]" />
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}

          {visibleCategories.length === 0 && (
            <div className="bw-card p-8 text-center text-sm text-[var(--bw-muted)]">
              No sidebar section or page matches &ldquo;{q}&rdquo;.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
