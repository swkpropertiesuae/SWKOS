import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Sparkles } from 'lucide-react'
import { SwkLogo } from '../SwkBrand'
import { Animated3dAppIcon } from '../Animated3dAppIcon'
import { AnimatedNumber, BorderBeam } from '../ui/CorporatePrimitives21'
import { StaffPhoto } from '../ui/staff-photo'
import { useMeta } from '../../lib/meta'
import { EditableUiBlock } from '../../context/UiCustomiserContext'
import { SWK_RERA_ORN, SWK_TRADE_LICENSE } from '@shared/corporate-footer'

export interface WelcomeMetricPill {
  label: string
  value: string | number
  sub?: string
  tone?: 'gold' | 'emerald' | 'neutral'
  href?: string
}

/**
 * Corporate Al Saqr Welcome Hero Card for SWK Properties L.L.C.
 * Matches Betterway OS's SovereignWelcomeBanner layout & motion polish
 * in SWK's Midnight Navy · Institutional Sapphire · Glacial Chrome palette.
 */
export function SovereignWelcomeBanner({
  eyebrow,
  title,
  accentText,
  subtitle,
  roleBadge,
  metrics,
  actions,
  children,
  className = '',
  guideId,
}: {
  eyebrow: string
  title: string
  accentText?: string
  subtitle: React.ReactNode
  roleBadge?: string
  metrics?: WelcomeMetricPill[]
  actions?: React.ReactNode
  children?: React.ReactNode
  className?: string
  guideId?: string
}) {
  const { me } = useMeta()
  const [dubaiDateTime, setDubaiDateTime] = useState('Dubai · UAE GST')

  useEffect(() => {
    const updateClock = () => {
      const now = new Date()
      const dateStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        weekday: 'short',
        day: '2-digit',
        month: '2-digit', year: 'numeric',
      }).format(now)
      const timeStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now)
      setDubaiDateTime(`${dateStr} · ${timeStr} GST`)
    }
    updateClock()
    const id = setInterval(updateClock, 15_000)
    return () => clearInterval(id)
  }, [])

  const initials = (me?.name || me?.email || 'SW')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(s => s[0]!.toUpperCase())
    .join('')

  return (
    <EditableUiBlock
      id={guideId || 'welcome-banner'}
      defaultTitle={title}
      defaultSubtitle={typeof subtitle === 'string' ? subtitle : undefined}
    >
      {({ title: customHeading, subtitle: customSubtitle }) => (
        <section className={`bw-welcome-hero relative overflow-hidden p-5 sm:p-6 space-y-4 ${className}`} data-bw-guide={guideId}>
          <BorderBeam className="opacity-45" />

          <div
            aria-hidden="true"
            className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-[#5e9ed2]/14 blur-2xl pointer-events-none"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              {me?.email ? (
                <div className="relative shrink-0">
                  <div className="w-14 h-14 rounded-2xl overflow-hidden ring-2 ring-[#5e9ed2]/55 bg-[#061428] shadow-lg grid place-items-center text-white font-bold text-base">
                    <StaffPhoto email={me.email} name={me.name} className="size-full object-cover object-top" fallback={initials} />
                  </div>
                  <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#10b981] border-2 border-[#061428]" aria-hidden="true" />
                </div>
              ) : (
                <Animated3dAppIcon size={58} priority alt="SWK Properties Emblem" className="hidden sm:inline-flex" />
              )}

              <div className="min-w-0">
                <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#5e9ed2]/18 border border-[#5e9ed2]/38 text-[#b8d8f4] text-[10px] font-semibold uppercase tracking-[0.14em] mb-1.5">
                  <Sparkles className="w-3 h-3 shrink-0 text-[#5e9ed2]" />
                  <span className="truncate">{roleBadge ? `${eyebrow} · ${roleBadge}` : eyebrow}</span>
                </div>

                <h1
                  className="m-0 font-display text-xl sm:text-2xl lg:text-[28px] font-bold tracking-[-0.03em] text-white leading-tight"
                  style={{ color: '#FFFFFF' }}
                >
                  {customHeading}
                  {accentText ? (
                    <>
                      {' '}
                      <span className="font-editorial italic font-normal text-[#b8d8f4]" style={{ color: '#B8D8F4' }}>
                        {accentText}
                      </span>
                    </>
                  ) : null}
                </h1>

                <p className="m-0 text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed max-w-2xl font-mono-num">
                  {dubaiDateTime} · {typeof subtitle === 'string' ? customSubtitle || subtitle : subtitle}
                </p>
              </div>
            </div>

            {actions && <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">{actions}</div>}
          </div>

          {metrics && metrics.length > 0 && (
            <div className={`relative z-10 grid grid-cols-2 ${metrics.length >= 4 ? 'lg:grid-cols-4' : metrics.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'} gap-2.5 sm:gap-3`}>
              {metrics.map(m => {
                const valColor =
                  m.tone === 'gold'
                    ? 'text-[#b8d8f4]'
                    : m.tone === 'emerald'
                      ? 'text-[#7dd3fc]'
                      : 'text-white'
                const valHex = m.tone === 'gold' ? '#B8D8F4' : m.tone === 'emerald' ? '#7DD3FC' : '#FFFFFF'
                const dotColor =
                  m.tone === 'gold'
                    ? 'bg-[#5e9ed2]'
                    : m.tone === 'emerald'
                      ? 'bg-[#10b981]'
                      : 'bg-slate-400'

                const inner = (
                  <div className="bw-welcome-kpi p-3 sm:p-3.5 h-full flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-[0.11em] text-slate-300 truncate">
                        {m.label}
                      </span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <span className={`size-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
                        {m.href && <ArrowUpRight size={11} className="text-slate-300" />}
                      </span>
                    </div>
                    <div
                      className={`font-display text-xl sm:text-2xl font-bold tracking-[-0.025em] leading-none ${valColor}`}
                      style={{ color: valHex }}
                    >
                      {typeof m.value === 'number' ? <AnimatedNumber value={m.value} /> : <span className="font-mono-num">{m.value}</span>}
                    </div>
                    {m.sub && <div className="text-[10.5px] text-slate-300/90 truncate">{m.sub}</div>}
                  </div>
                )

                return m.href ? (
                  <Link key={m.label} to={m.href} className="no-underline block min-w-0 h-full">
                    {inner}
                  </Link>
                ) : (
                  <div key={m.label} className="min-w-0 h-full">{inner}</div>
                )
              })}
            </div>
          )}

          {children && <div className="relative z-10">{children}</div>}

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-[10.5px] text-slate-300/85">
            <span className="inline-flex items-center gap-2.5">
              <SwkLogo tone="dark" variant="nav" className="h-7 sm:h-8 w-auto opacity-95" />
              <span className="hidden sm:inline text-white/25">·</span>
              <span className="hidden sm:inline">RERA ORN {SWK_RERA_ORN} · DET Licence #{SWK_TRADE_LICENSE}</span>
            </span>
            <span className="font-mono-num text-[#b8d8f4]/90">Al Saqr Business Tower, SZR · Dubai Real Estate OS</span>
          </div>
        </section>
      )}
    </EditableUiBlock>
  )
}
