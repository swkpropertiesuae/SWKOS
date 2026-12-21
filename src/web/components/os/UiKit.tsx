import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, Building2, WalletCards } from 'lucide-react'
import { BRAND } from '../../lib/brand'

export function fmtAed(amount: number | string | null | undefined, compact = false): string {
  const n = Number(amount || 0)
  if (!Number.isFinite(n)) return 'AED 0'
  if (compact) {
    if (Math.abs(n) >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(2)}M`
    if (Math.abs(n) >= 1_000) return `AED ${(n / 1_000).toFixed(0)}K`
  }
  return `AED ${Math.round(n).toLocaleString('en-US')}`
}

export function StatusPill({
  label,
  tone = 'emerald',
  shine = false,
}: {
  label: string
  tone?: 'emerald' | 'gold' | 'navy' | 'red' | 'blue' | 'slate' | 'ongoing' | 'alert' | 'followup'
  shine?: boolean
}) {
  const cls: Record<string, string> = {
    emerald: 'bg-[#eaf2fa] text-[#0a2444] border-[#bdd4ec] dark:bg-[rgba(94,158,210,0.18)] dark:text-[#b8d8f4] dark:border-[rgba(94,158,210,0.34)]',
    gold: 'bg-[#eef5fc] text-[#184b7e] border-[#bfd7ee] dark:bg-[rgba(94,158,210,0.16)] dark:text-[#b8d8f4] dark:border-[rgba(94,158,210,0.34)]',
    navy: 'bg-[linear-gradient(135deg,#061428,#144272)] text-[#b8d8f4] border-[#5e9ed2]/45 dark:bg-[#0b2447] dark:text-[#b8d8f4] dark:border-[#5e9ed2]/40',
    red: 'bg-[#fdf0ef] text-[#9b1f1c] border-[#f3c6c3] dark:bg-[rgba(243,145,145,0.14)] dark:text-[#f39191] dark:border-[rgba(243,145,145,0.24)]',
    blue: 'bg-[var(--bw-info-tint)] text-[var(--bw-info)] border-[var(--bw-info-line)] dark:text-[var(--bw-info-soft)]',
    slate: 'bg-[#f4f7fb] text-[var(--bw-body)] border-[var(--bw-line)] dark:bg-white/[0.07] dark:border-white/10',
    ongoing: 'bw-pill-ongoing',
    alert: 'bw-pill-alert-red',
    followup: 'bw-pill-followup',
  }
  const shineOverride =
    shine && tone === 'emerald'
      ? 'bw-pill-ongoing'
      : shine && tone === 'red'
        ? 'bw-pill-alert-red'
        : shine && tone === 'gold'
          ? 'bw-pill-followup'
          : cls[tone] || cls.slate
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${shineOverride}`}>
      {(tone === 'ongoing' || (shine && tone === 'emerald')) && (
        <span className="size-1.5 rounded-full bg-white shadow-[0_0_6px_#ffffff]" aria-hidden />
      )}
      {(tone === 'alert' || (shine && tone === 'red')) && (
        <span className="size-1.5 rounded-full bg-white animate-pulse" aria-hidden />
      )}
      {label}
    </span>
  )
}

export function StaffAvatar({
  name,
  avatarUrl,
  initials,
  size = 'md',
}: {
  name: string
  avatarUrl?: string | null
  initials: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const dims = size === 'sm' ? 'size-8 text-xs' : size === 'lg' ? 'size-13 text-base' : 'size-10 text-xs'
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${dims} rounded-full object-cover object-top ring-2 ring-[var(--bw-gold-line)] shrink-0`}
      />
    )
  }
  return (
    <div
      className={`${dims} rounded-full bg-[linear-gradient(135deg,#061428,#144272)] text-[#b8d8f4] ring-2 ring-[var(--bw-gold-line)] font-bold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  )
}

/** Glossy Corporate Midnight Navy & Sapphire Executive Feature Panel */
export function GlossyBlackCard({
  children,
  className = '',
  accent = 'gold',
}: {
  children: React.ReactNode
  className?: string
  accent?: 'emerald' | 'gold' | 'dual'
}) {
  const topBorder =
    accent === 'gold'
      ? 'border-t-2 border-t-[var(--bw-gold)]'
      : accent === 'emerald'
        ? 'border-t-2 border-t-[var(--bw-primary-mid)]'
        : 'border-t-2 border-t-[var(--bw-gold)]'

  return (
    <div className={`bw-glossy-black ${topBorder} ${className}`}>
      <div className="relative z-10">{children}</div>
    </div>
  )
}

/** Corporate Action Link */
export function ShineLink({
  href,
  to,
  children,
  variant = 'obsidian',
  className = '',
  showArrow = true,
}: {
  href?: string
  to?: string
  children: React.ReactNode
  variant?: 'obsidian' | 'emerald' | 'gold' | 'outline'
  className?: string
  showArrow?: boolean
}) {
  const map = {
    obsidian: 'bw-btn bw-btn-obsidian',
    emerald: 'bw-btn bw-btn-primary',
    gold: 'bw-btn bw-btn-gold',
    outline: 'bw-btn bw-btn-outline',
  }
  return (
    <Link to={to ?? href ?? '/home'} className={`group ${map[variant]} ${className}`}>
      <span>{children}</span>
      {showArrow && <ArrowRight size={14} className="transition-transform duration-150 group-hover:translate-x-0.5" />}
    </Link>
  )
}

export function TonePanel({
  tone = 'alabaster',
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  tone?: 'alabaster' | 'emerald' | 'sapphire' | 'gold' | 'navy' | 'crimson'
  title?: React.ReactNode
  subtitle?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  const toneCls: Record<string, string> = {
    alabaster: 'bg-[var(--bw-card,#FFFFFF)] border-[var(--bw-line,#d6e0ec)] text-[var(--bw-ink,#061428)]',
    emerald: 'bg-[#ecfdf5] dark:bg-[#052e20]/60 border-[#a7f3d0] dark:border-[#059669]/40 text-[var(--bw-ink,#061428)]',
    sapphire: 'bg-[#eaf2fa] dark:bg-[#0b2447]/60 border-[#bdd4ec] dark:border-[#5e9ed2]/40 text-[var(--bw-ink,#061428)]',
    gold: 'bg-[#eef5fc] dark:bg-[#0f2544]/60 border-[#bfd7ee] dark:border-[#5e9ed2]/35 text-[var(--bw-ink,#061428)]',
    navy: 'bg-[#061428] border-[#5e9ed2]/35 text-white',
    crimson: 'bg-[#fdf0ef] dark:bg-rose-950/40 border-[#f3c6c3] dark:border-rose-500/35 text-[var(--bw-ink,#061428)]',
  }

  return (
    <section className={`rounded-2xl border p-4 sm:p-5 shadow-xs ${toneCls[tone] || toneCls.alabaster} ${className}`}>
      {(title || subtitle || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            {title && <h3 className="text-sm font-bold tracking-tight leading-snug m-0">{title}</h3>}
            {subtitle && <p className="text-xs opacity-75 mt-0.5 mb-0">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

export function SwissSectionHeader({
  eyebrow,
  title,
  count,
  rightSlot,
}: {
  eyebrow?: string
  title: string
  count?: number
  rightSlot?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2 pb-2.5 border-b border-[var(--bw-line,#d6e0ec)]">
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#144272] dark:text-[#5e9ed2]">
            {eyebrow}
          </div>
        )}
        <div className="flex items-center gap-2 mt-0.5">
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--bw-ink,#061428)] m-0">{title}</h2>
          {typeof count === 'number' && (
            <span className="font-mono-num px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#144272]/10 text-[#144272] dark:bg-[#5e9ed2]/18 dark:text-[#b8d8f4]">
              {count}
            </span>
          )}
        </div>
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  )
}

export function PageHeader({
  eyebrow,
  title,
  accent,
  subtitle,
  actions,
}: {
  eyebrow: string
  title: string
  accent?: string
  subtitle: string
  backHref?: string
  actions?: React.ReactNode
}) {
  return (
    <div className="bw-page-header-card p-4 sm:p-6">
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3.5 sm:gap-4">
        <div className="flex items-start gap-3.5 max-w-3xl min-w-0">
          <img
            src={BRAND.appIcon}
            alt="SWK Properties"
            className="hidden sm:block size-14 shrink-0 object-contain drop-shadow-[0_10px_18px_rgba(6,20,40,0.42)]"
          />
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.15em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
              <span className="inline-block h-3 w-[2px] rounded-full bg-[var(--bw-gold)] shrink-0" aria-hidden />
              <span className="min-w-0">{eyebrow}</span>
            </div>
            <h1 className="m-0 font-display text-2xl sm:text-[29px] font-bold tracking-[-0.032em] leading-[1.12] text-[var(--bw-ink)] break-words">
              {title}{' '}
              {accent && (
                <span className="font-editorial italic font-normal text-[var(--bw-primary)] dark:text-[var(--bw-gold-soft)]">
                  {accent}
                </span>
              )}
            </h1>
            <p className="m-0 text-[13px] text-[var(--bw-muted)] leading-relaxed">{subtitle}</p>
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 no-print min-w-0 max-w-full">{actions}</div>}
      </div>
    </div>
  )
}

/** Corporate Institutional KPI Stat Tile */
export function MetricTile({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: string | number
  hint?: string
  tone?: 'default' | 'navy' | 'sapphire' | 'emerald' | 'gold' | 'red'
}) {
  const styles: Record<string, { wrap: string; bar: string; dot: string; val: string; sub: string; lbl: string }> = {
    navy: {
      wrap: 'bw-glossy-black border-[rgba(94,158,210,0.38)]',
      bar: 'bg-[linear-gradient(90deg,#144272,#5e9ed2,#b8d8f4)]',
      dot: 'bg-[#5e9ed2]',
      lbl: 'text-[#b8d8f4]',
      val: 'text-white',
      sub: 'text-[#cbd5e1]',
    },
    sapphire: {
      wrap: 'bg-[var(--bw-tile-4)] border-[#bdd4ec] dark:bg-[var(--bw-tile-4)] dark:border-[var(--bw-primary-line)]',
      bar: 'bg-[var(--bw-primary)]',
      dot: 'bg-[var(--bw-primary)]',
      lbl: 'text-[#0a2444] dark:text-[#9ec5e6]',
      val: 'text-[#061428] dark:text-white',
      sub: 'text-[#395575] dark:text-[#9cb9d6]',
    },
    emerald: {
      wrap: 'bg-[#ecfdf5] border-[#a7f3d0] dark:bg-[#052e20]/60 dark:border-[#047857]/60',
      bar: 'bg-[linear-gradient(90deg,#047857,#059669,#34d399)]',
      dot: 'bg-[#059669]',
      lbl: 'text-[#065f46] dark:text-[#6ee7b7]',
      val: 'text-[#064e3b] dark:text-[#d1fae5]',
      sub: 'text-[#047857]/90 dark:text-[#a7f3d0]/85',
    },
    gold: {
      wrap: 'bg-[var(--bw-tile-3)] border-[#bfd7ee] dark:bg-[var(--bw-tile-3)] dark:border-[var(--bw-gold-line)]',
      bar: 'bg-[var(--bw-gold)]',
      dot: 'bg-[var(--bw-gold)]',
      lbl: 'text-[#184b7e] dark:text-[#b8d8f4]',
      val: 'text-[#061428] dark:text-white',
      sub: 'text-[#3b5978] dark:text-[#a6c4e0]',
    },
    red: {
      wrap: 'bg-[var(--bw-danger-tint)] border-[var(--bw-danger-line)]',
      bar: 'bg-[var(--bw-danger)]',
      dot: 'bg-[var(--bw-danger)]',
      lbl: 'text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]',
      val: 'text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]',
      sub: 'text-[var(--bw-danger)]/85',
    },
    default: {
      wrap: 'bg-[var(--bw-tile-1)] border-[var(--bw-line)] dark:bg-[var(--bw-card)] dark:border-[var(--bw-line)]',
      bar: 'bg-[var(--bw-panel)] dark:bg-[var(--bw-gold)]',
      dot: 'bg-[var(--bw-panel)] dark:bg-[var(--bw-gold)]',
      lbl: 'text-[var(--bw-muted)]',
      val: 'text-[var(--bw-ink)]',
      sub: 'text-[var(--bw-muted)]',
    },
  }
  const s = styles[tone] || styles.default

  return (
    <div
      className={`bw-metric-tile relative overflow-hidden rounded-[18px] border p-4 sm:p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_12px_28px_-20px_rgba(6,20,40,0.18)] dark:shadow-[0_14px_28px_-18px_rgba(0,0,0,0.68)] ${s.wrap}`}
    >
      <span aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 h-[2.5px] ${s.bar}`} />
      <div className="relative z-10 flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-[10.5px] font-bold uppercase tracking-[0.12em] ${s.lbl}`}>
            {label}
          </span>
          <span className={`size-2 rounded-full ${s.dot}`} aria-hidden />
        </div>
        <div className={`font-display text-2xl sm:text-[28px] font-bold font-mono-num tracking-[-0.03em] leading-none ${s.val}`}>
          {value}
        </div>
        {hint && (
          <div className={`text-[11.5px] font-medium truncate ${s.sub}`}>
            {hint}
          </div>
        )}
      </div>
    </div>
  )
}

/** Corporate Brokerage Portfolio / Commission Feature Card */
export function WalletPortfolioCard({
  label,
  amount,
  subLabel,
  footerLeft,
  footerHref,
  footerLinkLabel,
}: {
  label: string
  amount: string
  subLabel?: string
  footerLeft: string
  footerHref: string
  footerLinkLabel: string
}) {
  return (
    <section className="bw-cash-card">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-2 font-bold text-[var(--bw-gold-soft)]">
          <Building2 size={15} className="text-[var(--bw-gold)]" /> {label}
        </span>
        <div className="flex items-center gap-2">
          <img src={BRAND.iconDark} alt="" aria-hidden className="size-8 object-contain" />
          <WalletCards size={16} strokeWidth={1.6} className="text-[var(--bw-gold)]" />
        </div>
      </div>
      <div className="my-4">
        <div className="font-display text-2xl sm:text-[32px] font-extrabold tracking-[-0.03em] font-mono-num leading-none text-white">
          {amount}
        </div>
        {subLabel && <div className="text-xs text-[var(--bw-reverse-muted)] mt-1.5 font-medium">{subLabel}</div>}
      </div>
      <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/12 text-[11px] text-[var(--bw-reverse-muted)]">
        <span className="font-semibold">{footerLeft}</span>
        <Link
          to={footerHref}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#5e9ed2]/20 hover:bg-[#5e9ed2]/32 text-[#b8d8f4] border border-[#5e9ed2]/45 font-bold transition"
        >
          {footerLinkLabel} <ArrowUpRight size={13} />
        </Link>
      </div>
    </section>
  )
}
