import React from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { AnimatedNumber } from '../ui/CorporatePrimitives21'
import { StaffPhoto } from '../ui/staff-photo'
import { useMeta } from '../../lib/meta'
import { EditableUiBlock } from '../../context/UiCustomiserContext'

export interface WelcomeMetricPill {
  label: string
  value: string | number
  sub?: string
  tone?: 'gold' | 'emerald' | 'neutral'
  href?: string
}

/** First card on Home, Dashboard and Owner home: who you are, today's date and the figures that open their page. */
export function SovereignWelcomeBanner({
  title,
  accentText,
  subtitle,
  metrics,
  actions,
  children,
  className = '',
  guideId,
}: {
  title: string
  accentText?: string
  subtitle: React.ReactNode
  metrics?: WelcomeMetricPill[]
  actions?: React.ReactNode
  children?: React.ReactNode
  className?: string
  guideId?: string
}) {
  const { me } = useMeta()
  const today = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date())
  const initials = (me?.name || me?.email || 'SW').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(s => s[0]!.toUpperCase()).join('')

  return (
    <EditableUiBlock id={guideId || 'welcome-banner'} defaultTitle={title} defaultSubtitle={typeof subtitle === 'string' ? subtitle : undefined}>
      {({ title: customHeading, subtitle: customSubtitle }) => (
        <section className={`bw-welcome-hero grid gap-5 p-5 sm:p-6 ${className}`} data-bw-guide={guideId}>
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex min-w-0 items-center gap-4">
              <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--bw-primary-tint)] text-base font-semibold text-[var(--bw-primary)]">
                <StaffPhoto email={me?.email} name={me?.name} className="size-full object-cover object-top" fallback={initials} />
              </div>
              <div className="min-w-0">
                <h1 className="m-0 font-display text-2xl font-semibold leading-tight tracking-[-0.02em] text-[var(--bw-ink)] lg:text-[28px]">
                  {customHeading}{accentText ? ` ${accentText}` : ''}
                </h1>
                <p className="m-0 mt-1 max-w-2xl text-sm text-[var(--bw-muted)]">
                  {today}. {typeof subtitle === 'string' ? customSubtitle || subtitle : subtitle}
                </p>
              </div>
            </div>
            {actions && <div className="no-print flex flex-wrap items-center gap-2 lg:max-w-[60%] lg:shrink-0 lg:justify-end">{actions}</div>}
          </div>

          {metrics && metrics.length > 0 && (
            <div className={`grid grid-cols-2 gap-3 ${metrics.length >= 4 ? 'lg:grid-cols-4' : metrics.length === 3 ? 'lg:grid-cols-3' : ''}`}>
              {metrics.map(m => {
                const inner = (
                  <div className="bw-welcome-kpi grid h-full content-between gap-1 p-4">
                    <span className="flex items-center justify-between gap-1 text-[13px] text-[var(--bw-muted)]">{m.label}{m.href && <ChevronRight size={15} aria-hidden="true" />}</span>
                    <span className="font-display text-2xl font-semibold leading-tight tracking-[-0.02em] text-[var(--bw-ink)] tabular-nums">
                      {typeof m.value === 'number' ? <AnimatedNumber value={m.value} /> : m.value}
                    </span>
                    {m.sub && <span className="truncate text-xs text-[var(--bw-muted)]">{m.sub}</span>}
                  </div>
                )
                return m.href
                  ? <Link key={m.label} to={m.href} className="block h-full min-w-0 no-underline">{inner}</Link>
                  : <div key={m.label} className="h-full min-w-0">{inner}</div>
              })}
            </div>
          )}
          {children}
        </section>
      )}
    </EditableUiBlock>
  )
}
