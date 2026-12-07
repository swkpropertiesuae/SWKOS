import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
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
 * Dedicated Sidebar Page (`/sidebar`) — 100% BETTERWAYOS parity:
 * Full-page searchable workspace directory so any section sidebar or the entire OS
 * can be browsed cleanly on its own screen with live Green/Red pulse & prominent Back button.
 */
export default function SidebarPage() {
  const { me, can } = useMeta()
  const layoutVersion = useNavLayout()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const activeSectionKey = sp.get('section') || ''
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

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx
    if (typeof idx === 'number' && idx > 0) nav(-1)
    else nav('/home')
  }

  return (
    <div className="mx-auto max-w-[1360px] space-y-5 pb-10">
      <section className="bw-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={goBack}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] hover:border-[var(--bw-primary)] px-3.5 h-9 text-xs font-bold text-[var(--bw-ink)] cursor-pointer shrink-0"
            >
              <ArrowLeft size={14} /> Back
            </button>
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)] flex items-center gap-1.5">
                <PanelLeft size={12} /> Dedicated Sidebar Navigation
              </div>
              <h1 className="m-0 font-display text-lg sm:text-xl font-bold text-[var(--bw-ink)] truncate">
                {focusedSection ? `${focusedSection.label} — Dedicated Sidebar` : 'All Workspaces & Dedicated Sidebar'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Search pages or sections…"
                aria-label="Filter sidebar pages"
                className="h-9 w-full rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] ps-9 pe-8 text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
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
              className="inline-flex items-center gap-1.5 rounded-full bg-[#144272] hover:bg-[#0b2a4d] text-white px-3.5 h-9 text-xs font-bold no-underline transition"
            >
              <LayoutGrid size={13} /> Home
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <Link to="/dashboard" className="bw-shine-green rounded-2xl px-3.5 py-2.5 no-underline block">
            <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">
              <span>Ongoing / In Process</span>
              <CheckCircle2 size={13} />
            </div>
            <div className="font-display font-mono-num text-xl font-extrabold text-white mt-0.5">
              {pulse.ongoingLeadsCount}
            </div>
          </Link>

          <Link
            to="/dashboard"
            className={`rounded-2xl px-3.5 py-2.5 no-underline block ${
              pulse.cancelledLostCount > 0
                ? 'bw-shine-red'
                : 'border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)]'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold uppercase tracking-wider">
              <span>Cancelled / Lost</span>
              <AlertTriangle size={13} />
            </div>
            <div className="font-display font-mono-num text-xl font-extrabold mt-0.5">
              {pulse.cancelledLostCount}
            </div>
          </Link>

          <Link
            to="/pipeline"
            className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3.5 py-2.5 no-underline block text-[var(--bw-ink)]"
          >
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--bw-primary)]">Active Deals</div>
            <div className="font-display font-mono-num text-xl font-extrabold mt-0.5">{pulse.openDealsCount}</div>
          </Link>

          <Link
            to="/home#assigned-tasks"
            className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3.5 py-2.5 no-underline block text-[var(--bw-ink)]"
          >
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
              Assigned Tasks
            </div>
            <div className="font-display font-mono-num text-xl font-extrabold mt-0.5">{pulse.openTasksCount}</div>
          </Link>
        </div>
      </section>

      {focusedSection && !needle && (
        <section className="bw-card border-[var(--bw-primary-line)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--bw-line)]">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-[var(--bw-primary-tint)] text-[var(--bw-primary)]">
                <focusedSection.icon size={17} />
              </span>
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Current Section Pages
                </div>
                <h2 className="m-0 font-display text-base font-bold text-[var(--bw-ink)]">
                  {focusedSection.label} ({focusedSection.items.length})
                </h2>
              </div>
            </div>
            <Link
              to="/sidebar"
              className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-1 text-[11px] font-bold text-[var(--bw-ink)] no-underline"
            >
              Show All Sections
            </Link>
          </div>

          <div className="space-y-4">
            {groupItems(focusedSection.items, focusedSection.label).map(grp => (
              <div key={grp.groupLabel} className="space-y-2">
                {focusedSection.items.some(i => Boolean(i.group)) && (
                  <div className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-primary)]">
                    {grp.groupLabel}
                  </div>
                )}
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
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

      <div className="space-y-5">
        {categories.map(cat => (
          <section key={cat.id} className="bw-card p-4 sm:p-5 space-y-4">
            <div className="pb-2.5 border-b border-[var(--bw-line)]">
              <h2 className="m-0 font-display text-[15px] font-bold text-[var(--bw-ink)]">{cat.title}</h2>
              <p className="m-0 mt-0.5 text-xs text-[var(--bw-muted)]">{cat.subtitle}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {cat.sections.map(sec => (
                <div
                  key={sec.key}
                  className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/55 p-3.5 space-y-2.5"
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
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-2 text-xs no-underline hover:border-[var(--bw-primary)] transition"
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

        {categories.length === 0 && (
          <div className="bw-card p-8 text-center text-sm text-[var(--bw-muted)]">
            No sidebar section or page matches &ldquo;{q}&rdquo;.
          </div>
        )}
      </div>
    </div>
  )
}
