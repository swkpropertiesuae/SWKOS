import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, CalendarCheck, KanbanSquare, LayoutDashboard, MessagesSquare, QrCode, Search, ShieldCheck, UserPlus, Wallet, X, type LucideIcon } from 'lucide-react'
import { NumberTicker } from './ui/NumberTicker'
import { cls } from '../lib/format'
import { preloadRoute } from '../lib/prefetch'

/**
 * Phone version of the top of Home: greeting on brand petrol with today's figures counting up,
 * one-tap actions, the "carry on" shortcut, search and swipeable section filters.
 * Desktop keeps its own layout (pages/Launcher.tsx).
 */
export type PhoneHomeStat = { label: string; value: number | string }

export function PhoneHomeHero(props: {
  showWork?: boolean
  greeting: string
  dateLabel: string
  stats: PhoneHomeStat[]
  decisions?: { total: number; summary: string; to: string } | null
  unread: number
  dashboardTo: string
  dashboardLabel: string
  carryOn?: { to: string; label: string; icon: LucideIcon } | null
  query: string
  onQuery: (v: string) => void
  onSubmit: () => void
  categories: { id: string; label: string }[]
  activeCategory: string
  onCategory: (id: string) => void
}) {
  const reduce = useReducedMotion()
  const ease = [0.16, 1, 0.3, 1] as const
  const rise = (i: number) => (reduce ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.42, delay: 0.04 * i, ease } })

  const actions = [
    { key: 'checkin', label: 'Check-in', to: '/reception-qr', icon: QrCode },
    { key: 'inside', label: 'Inside', to: '/chat', icon: MessagesSquare, badge: props.unread },
    { key: 'dash', label: props.dashboardLabel, to: props.dashboardTo, icon: LayoutDashboard },
    { key: 'search', label: 'Find', to: '/utilities/search', icon: Search },
  ]
  // Second row: coloured app tiles for the daily pipeline (staff only).
  const work = props.showWork
    ? [
        { key: 'deals', label: 'Deals', to: '/pipeline', icon: KanbanSquare, tint: 'blue' },
        { key: 'leads', label: 'Leads', to: '/e/leads', icon: UserPlus, tint: 'green' },
        { key: 'viewings', label: 'Viewings', to: '/e/viewings', icon: CalendarCheck, tint: 'orange' },
        { key: 'expenses', label: 'Expenses', to: '/e/expenses', icon: Wallet, tint: 'purple' },
      ]
    : []

  return (
    <section className="swk-phome" aria-label="Today">
      <motion.div className="swk-phome-hero" {...rise(0)}>
        <div className="swk-phome-hero-glow" aria-hidden="true" />
        <div className="swk-phome-date">
          <span className="swk-phome-live" aria-hidden="true" />
          {props.dateLabel}
        </div>
        <h1 className="swk-phome-greeting">{props.greeting}</h1>
        <div className="swk-phome-stats" style={{ gridTemplateColumns: `repeat(${props.stats.length}, minmax(0, 1fr))` }}>
          {props.stats.map((s, i) => (
            <div key={s.label} className="swk-phome-stat">
              <div className="swk-phome-stat-value">
                {typeof s.value === 'number' ? <NumberTicker value={s.value} delay={0.15 + i * 0.08} /> : s.value}
              </div>
              <div className="swk-phome-stat-label">{s.label}</div>
            </div>
          ))}
        </div>
        {props.decisions && (
          <Link to={props.decisions.to} data-testid="owner-decisions" className={cls('swk-phome-decisions', props.decisions.total > 0 && 'urgent')}>
            <ShieldCheck size={17} />
            <span className="min-w-0 flex-1">
              <b>{props.decisions.total > 0 ? `${props.decisions.total} waiting for your decision` : 'You are all caught up'}</b>
              <small>{props.decisions.summary}</small>
            </span>
            {props.decisions.total > 0 && <ArrowRight size={15} />}
          </Link>
        )}
      </motion.div>

      <div className="swk-phome-actions">
        {actions.map((a, i) => (
          <motion.div key={a.key} {...rise(i + 1)}>
            <Link to={a.to} className="swk-phome-action" onTouchStart={() => preloadRoute(a.to)} data-haptic>
              <span className="swk-phome-action-icon">
                <a.icon size={21} strokeWidth={1.9} />
                {!!a.badge && a.badge > 0 && <span className="swk-phome-badge">{a.badge > 99 ? '99+' : a.badge}</span>}
              </span>
              <span className="swk-phome-action-label">{a.label}</span>
            </Link>
          </motion.div>
        ))}
      </div>

      {work.length > 0 && (
        <div className="swk-phome-actions swk-phome-work">
          {work.map((a, i) => (
            <motion.div key={a.key} {...rise(i + 2)}>
              <Link to={a.to} className="swk-phome-action" onTouchStart={() => preloadRoute(a.to)} data-haptic>
                <span className={cls('swk-phome-action-icon swk-app-tile', a.tint)}><a.icon size={22} strokeWidth={2} /></span>
                <span className="swk-phome-action-label">{a.label}</span>
              </Link>
            </motion.div>
          ))}
        </div>
      )}

      {props.carryOn && (
        <motion.div {...rise(5)}>
          <Link to={props.carryOn.to} className="swk-phome-carry" onTouchStart={() => preloadRoute(props.carryOn!.to)}>
            <span className="swk-phome-carry-icon"><props.carryOn.icon size={18} /></span>
            <span className="min-w-0 flex-1">
              <small>Carry on where you left off</small>
              <b>{props.carryOn.label}</b>
            </span>
            <ArrowRight size={16} className="swk-phome-carry-arrow" />
          </Link>
        </motion.div>
      )}

      <motion.form className="swk-phome-search" role="search" onSubmit={e => { e.preventDefault(); props.onSubmit() }} {...rise(6)}>
        <Search size={17} aria-hidden="true" />
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          value={props.query}
          onChange={e => props.onQuery(e.target.value)}
          placeholder="Search sections and screens"
          aria-label="Search apps and features"
          autoComplete="off"
        />
        {props.query && (
          <button type="button" onClick={() => props.onQuery('')} aria-label="Clear search"><X size={15} /></button>
        )}
      </motion.form>

      <div className="swk-phome-chips" role="tablist" aria-label="Filter sections">
        {props.categories.map(c => {
          const active = props.activeCategory === c.id && !props.query
          return (
            <button key={c.id} type="button" role="tab" aria-selected={active} className={cls('swk-phome-chip', active && 'active')} onClick={() => { props.onQuery(''); props.onCategory(c.id) }}>
              {active && !reduce && <motion.span layoutId="swk-phome-chip" className="swk-phome-chip-pill" transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }} />}
              {active && reduce && <span className="swk-phome-chip-pill" />}
              <span className="relative z-[1]">{c.label}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
