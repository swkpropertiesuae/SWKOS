import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { BRAND } from '../../lib/brand'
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
 * Glossy Corporate Midnight Navy & Institutional Sapphire Chrome matching the SWK official logo,
 * canonical 3D ribbon emblem medallion, Dubai GST clock, 4 frosted telemetry tiles, embedded slot,
 * and RERA ORN 51517 / DET Licence #1511391 footer.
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
  const [dubaiDateTime, setDubaiDateTime] = useState('Dubai · UAE GST')

  useEffect(() => {
    const updateClock = () => {
      const now = new Date()
      const dateStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
      }).format(now)
      const timeStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
        .format(now)
        .toUpperCase()
      setDubaiDateTime(`${dateStr} · ${timeStr} GST`)
    }
    updateClock()
    const id = setInterval(updateClock, 30_000)
    return () => clearInterval(id)
  }, [])

  return (
    <section className={`bw-welcome-hero p-6 sm:p-7 ${className}`} data-bw-guide={guideId}>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -right-14 -top-16 h-64 w-64 opacity-[0.15] bw-sovereign-arcs"
        viewBox="0 0 260 260"
        fill="none"
      >
        <circle cx="130" cy="130" r="112" stroke="#5e9ed2" strokeWidth="1" strokeDasharray="4 8" />
        <circle cx="130" cy="130" r="82" stroke="#246090" strokeWidth="0.9" strokeDasharray="2 7" />
        <circle cx="130" cy="130" r="52" stroke="#b8d8f4" strokeWidth="0.7" opacity="0.7" />
      </svg>

      <div className="relative z-10 flex flex-col justify-between gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-[min(100%,420px)] flex-1">
            <div
              className="hidden sm:grid relative overflow-hidden size-15 shrink-0 place-items-center rounded-[18px] border border-[#5e9ed2]/55 shadow-[inset_0_1px_0_rgba(184,216,244,0.45),0_14px_30px_-10px_rgba(3,11,24,0.78)]"
              style={{
                background:
                  'linear-gradient(160deg, rgba(255,255,255,0.22) 0%, rgba(184,216,244,0.04) 44%, transparent 50%), linear-gradient(145deg, #1b5288 0%, #0d2c54 58%, #041022 100%)',
              }}
            >
              <img
                src={BRAND.iconDark}
                alt="SWK Properties Emblem"
                className="relative z-10 size-10 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
              />
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#b8d8f4]">
                <span className="inline-block h-3 w-[2px] rounded-full bg-[#5e9ed2]" aria-hidden />
                <span>{eyebrow}</span>
                <span className="text-white/25" aria-hidden>|</span>
                <span className="font-mono-num text-[#9ec5e6]">{dubaiDateTime}</span>
                {roleBadge && (
                  <>
                    <span className="text-white/25 hidden md:inline" aria-hidden>|</span>
                    <span className="hidden md:inline text-sky-100/90 font-medium tracking-[0.08em]">{roleBadge}</span>
                  </>
                )}
              </div>

              <h1 className="m-0 font-display text-[26px] sm:text-[33px] font-semibold tracking-[-0.032em] text-white leading-[1.08]">
                {title}
                {accentText ? (
                  <>
                    {' '}
                    <span className="font-editorial italic font-normal text-[#b8d8f4]">{accentText}</span>
                  </>
                ) : null}
              </h1>

              <p className="m-0 text-[13.5px] text-slate-200/85 leading-relaxed max-w-2xl">
                {subtitle}
              </p>
            </div>
          </div>

          {actions && <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">{actions}</div>}
        </div>

        {metrics && metrics.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {metrics.map((m) => {
              const valColor =
                m.tone === 'gold'
                  ? 'text-[#b8d8f4]'
                  : m.tone === 'emerald'
                    ? 'text-[#7dd3fc]'
                    : 'text-white'
              const dotColor =
                m.tone === 'gold'
                  ? 'bg-[#5e9ed2]'
                  : m.tone === 'emerald'
                    ? 'bg-[#38bdf8]'
                    : 'bg-slate-400'

              const inner = (
                <div className="bw-welcome-kpi px-3.5 py-2.5 h-full flex flex-col justify-between gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.11em] text-slate-300/85 truncate">
                      {m.label}
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      <span className={`size-1.5 rounded-full ${dotColor}`} aria-hidden />
                      {m.href && <ArrowUpRight size={11} className="text-slate-400" />}
                    </span>
                  </div>
                  <div className={`font-display font-mono-num text-[20px] sm:text-[22px] font-bold tracking-[-0.025em] leading-tight ${valColor}`}>
                    {m.value}
                  </div>
                  {m.sub && <div className="text-[10.5px] text-slate-300/80 truncate">{m.sub}</div>}
                </div>
              )

              return m.href ? (
                <Link key={m.label} to={m.href} className="no-underline block">
                  {inner}
                </Link>
              ) : (
                <div key={m.label}>{inner}</div>
              )
            })}
          </div>
        )}

        {children}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-[10.5px] text-slate-300/85">
          <span className="inline-flex items-center gap-2">
            <img
              src={BRAND.logoDark}
              alt="SWK Properties"
              className="h-4.5 w-auto object-contain opacity-95"
            />
            <span className="hidden sm:inline text-white/25">·</span>
            <span className="hidden sm:inline">RERA ORN {SWK_RERA_ORN} · DET Licence #{SWK_TRADE_LICENSE}</span>
          </span>
          <span className="font-mono-num text-[#b8d8f4]/90">Al Saqr Business Tower, SZR · Dubai Real Estate OS</span>
        </div>
      </div>
    </section>
  )
}
