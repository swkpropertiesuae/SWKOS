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
    emerald: 'bg-[#edf6f7] text-[#102f33] border-[#c6e0e3] dark:bg-[rgba(100,171,180,0.18)] dark:text-[#c3e4e9] dark:border-[rgba(100,171,180,0.34)]',
    gold: 'bg-[#f1f8f9] text-[#215960] border-[#c8e2e5] dark:bg-[rgba(100,171,180,0.16)] dark:text-[#c3e4e9] dark:border-[rgba(100,171,180,0.34)]',
    navy: 'bg-[linear-gradient(135deg,#113236,#1d5057)] text-[#c3e4e9] border-[#64abb4]/45 dark:bg-[#113236] dark:text-[#c3e4e9] dark:border-[#64abb4]/40',
    red: 'bg-[#fdf0ef] text-[#9b1f1c] border-[#f3c6c3] dark:bg-[rgba(243,145,145,0.14)] dark:text-[#f39191] dark:border-[rgba(243,145,145,0.24)]',
    blue: 'bg-[var(--bw-info-tint)] text-[var(--bw-info)] border-[var(--bw-info-line)] dark:text-[var(--bw-info-soft)]',
    slate: 'bg-[#f5f9fa] text-[var(--bw-body)] border-[var(--bw-line)] dark:bg-white/[0.07] dark:border-white/10',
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
      className={`${dims} rounded-full bg-[linear-gradient(135deg,#113236,#1d5057)] text-[#c3e4e9] ring-2 ring-[var(--bw-gold-line)] font-bold flex items-center justify-center shrink-0`}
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
    alabaster: 'bg-[var(--bw-card,#FFFFFF)] border-[var(--bw-line,#dae6e8)] text-[var(--bw-ink,#113236)]',
    emerald: 'bg-[#ecfdf5] dark:bg-[#052e20]/60 border-[#a7f3d0] dark:border-[#059669]/40 text-[var(--bw-ink,#113236)]',
    sapphire: 'bg-[#edf6f7] dark:bg-[#113236]/60 border-[#c6e0e3] dark:border-[#64abb4]/40 text-[var(--bw-ink,#113236)]',
    gold: 'bg-[#f1f8f9] dark:bg-[#133034]/60 border-[#c8e2e5] dark:border-[#64abb4]/35 text-[var(--bw-ink,#113236)]',
    navy: 'bg-[#113236] border-[#64abb4]/35 text-white',
    crimson: 'bg-[#fdf0ef] dark:bg-rose-950/40 border-[#f3c6c3] dark:border-rose-500/35 text-[var(--bw-ink,#113236)]',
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
    <div className="flex flex-wrap items-end justify-between gap-2 pb-2.5 border-b border-[var(--bw-line,#dae6e8)]">
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#1d5057] dark:text-[#64abb4]">
            {eyebrow}
          </div>
        )}
        <div className="flex items-center gap-2 mt-0.5">
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--bw-ink,#113236)] m-0">{title}</h2>
          {typeof count === 'number' && (
            <span className="font-mono-num px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#1d5057]/10 text-[#1d5057] dark:bg-[#64abb4]/18 dark:text-[#c3e4e9]">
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
  title,
  accent,
  subtitle,
  actions,
}: {
  eyebrow?: string
  title: string
  accent?: string
  subtitle: string
  backHref?: string
  actions?: React.ReactNode
}) {
  return (
    <header className="bw-page-header-card flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
      <div className="min-w-0 max-w-3xl">
        <h1 className="m-0 break-words font-display text-2xl font-semibold leading-tight tracking-[-0.02em] text-[var(--bw-ink)] sm:text-[28px]">
          {title}{accent ? ` ${accent}` : ''}
        </h1>
        <p className="m-0 mt-1 text-sm text-[var(--bw-muted)]">{subtitle}</p>
      </div>
      {actions && <div className="no-print flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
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
  const plain = { wrap: 'bg-[var(--bw-card)] shadow-[0_10px_30px_-22px_rgba(16,45,49,0.35)]', lbl: 'text-[var(--bw-muted)]', val: 'text-[var(--bw-ink)]', sub: 'text-[var(--bw-muted)]' }
  const styles: Record<string, typeof plain> = {
    default: plain,
    navy: plain,
    sapphire: { ...plain, wrap: 'bg-[var(--bw-primary-tint)]' },
    gold: { ...plain, wrap: 'bg-[var(--bw-primary-tint)]' },
    emerald: { wrap: 'bg-[#ecfdf5] dark:bg-[#052e20]/60', lbl: 'text-[#065f46] dark:text-[#6ee7b7]', val: 'text-[#064e3b] dark:text-[#d1fae5]', sub: 'text-[#047857] dark:text-[#a7f3d0]' },
    red: { wrap: 'bg-[var(--bw-danger-tint)]', lbl: 'text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]', val: 'text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]', sub: 'text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]' },
  }
  const s = styles[tone] || styles.default

  return (
    <div
      className={`bw-metric-tile rounded-[20px] p-4 sm:p-5 ${s.wrap}`}
    >
      <div className="grid gap-1.5">
        <span className={`text-[13px] ${s.lbl}`}>{label}</span>
        <div className={`font-display text-2xl font-semibold leading-tight tracking-[-0.02em] tabular-nums ${s.val}`}>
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
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#64abb4]/20 hover:bg-[#64abb4]/32 text-[#c3e4e9] border border-[#64abb4]/45 font-bold transition"
        >
          {footerLinkLabel} <ArrowUpRight size={13} />
        </Link>
      </div>
    </section>
  )
}
