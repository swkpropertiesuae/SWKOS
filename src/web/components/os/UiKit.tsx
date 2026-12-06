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
    emerald: 'bg-[#edf7f4] text-[#0a4a3e] border-[#c5e4da] dark:bg-[rgba(23,147,115,0.18)] dark:text-[#8adbc4] dark:border-[rgba(82,184,154,0.28)]',
    gold: 'bg-[#faf5e8] text-[#8a6518] border-[#e6d6aa] dark:bg-[rgba(215,177,88,0.16)] dark:text-[#ecd9a2] dark:border-[rgba(215,177,88,0.30)]',
    navy: 'bg-[linear-gradient(135deg,#053429,#0c5d49)] text-[#ecd9a2] border-[#d7b158]/40 dark:bg-[#073f31] dark:text-[#ecd9a2] dark:border-[#d7b158]/35',
    red: 'bg-[#fdf0ef] text-[#9b1f1c] border-[#f3c6c3] dark:bg-[rgba(243,145,145,0.14)] dark:text-[#f39191] dark:border-[rgba(243,145,145,0.24)]',
    blue: 'bg-[var(--bw-info-tint)] text-[var(--bw-info)] border-[var(--bw-info-line)] dark:text-[var(--bw-info-soft)]',
    slate: 'bg-[#f7f8fa] text-[var(--bw-body)] border-[var(--bw-line)] dark:bg-white/[0.07] dark:border-white/10',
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
      className={`${dims} rounded-full bg-[linear-gradient(135deg,#053529,#0e6954)] text-[#ecd9a2] ring-2 ring-[var(--bw-gold-line)] font-bold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  )
}

/** Glossy Institutional Emerald Executive Feature Panel */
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

/** Sovereign Action Link */
export function ShineLink({
  href,
  children,
  variant = 'obsidian',
  className = '',
  showArrow = true,
}: {
  href: string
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
    <Link to={href} className={`group ${map[variant]} ${className}`}>
      <span>{children}</span>
      {showArrow && <ArrowRight size={14} className="transition-transform duration-150 group-hover:translate-x-0.5" />}
    </Link>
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
    <div className="bw-page-header-card p-5 sm:p-6">
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 max-w-3xl min-w-0">
          <div
            className="hidden sm:grid size-12 shrink-0 place-items-center rounded-[14px] border border-[#d7b158]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_10px_22px_-10px_rgba(4,44,34,0.55)]"
            style={{
              background:
                'linear-gradient(160deg, rgba(255,255,255,0.18) 0%, transparent 48%), linear-gradient(145deg, #10765e 0%, #074435 58%, #04281f 100%)',
            }}
          >
            <img
              src={BRAND.iconDark}
              alt="SWK Properties"
              className="size-8 object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.4)]"
            />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.15em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
              <span className="inline-block h-3 w-[2px] rounded-full bg-[var(--bw-gold)]" aria-hidden />
              {eyebrow}
            </div>
            <h1 className="m-0 font-display text-2xl sm:text-[29px] font-bold tracking-[-0.032em] leading-[1.12] text-[var(--bw-ink)]">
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
        {actions && <div className="flex flex-wrap items-center gap-2 no-print shrink-0">{actions}</div>}
      </div>
    </div>
  )
}

/** Sovereign DIFC Institutional KPI Stat Tile */
export function MetricTile({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: string | number
  hint?: string
  tone?: 'default' | 'navy' | 'emerald' | 'gold' | 'red'
}) {
  const styles: Record<string, { wrap: string; bar: string; dot: string; val: string; sub: string; lbl: string }> = {
    navy: {
      wrap: 'bw-glossy-black border-[rgba(215,177,88,0.34)]',
      bar: 'bg-[linear-gradient(90deg,#0e6954,#d7b158)]',
      dot: 'bg-[#d7b158]',
      lbl: 'text-[#ecd9a2]',
      val: 'text-white',
      sub: 'text-[#cbd5e1]',
    },
    emerald: {
      wrap: 'bg-[var(--bw-tile-4)] border-[#c5e4da] dark:bg-[var(--bw-tile-4)] dark:border-[var(--bw-primary-line)]',
      bar: 'bg-[var(--bw-primary)]',
      dot: 'bg-[var(--bw-primary)]',
      lbl: 'text-[#0a4a3e] dark:text-[#8adbc4]',
      val: 'text-[#0b1320] dark:text-white',
      sub: 'text-[#39574f] dark:text-[#9cb9b0]',
    },
    gold: {
      wrap: 'bg-[var(--bw-tile-3)] border-[#e6d6aa] dark:bg-[var(--bw-tile-3)] dark:border-[var(--bw-gold-line)]',
      bar: 'bg-[var(--bw-gold)]',
      dot: 'bg-[var(--bw-gold)]',
      lbl: 'text-[#8a6518] dark:text-[#ecd9a2]',
      val: 'text-[#0b1320] dark:text-white',
      sub: 'text-[#5b4d2a] dark:text-[#d0c197]',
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
      className={`bw-metric-tile relative overflow-hidden rounded-[18px] border p-4 sm:p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_12px_28px_-20px_rgba(7,14,26,0.18)] dark:shadow-[0_14px_28px_-18px_rgba(0,0,0,0.68)] ${s.wrap}`}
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

/** Sovereign DIFC Brokerage Portfolio / Commission Feature Card */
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
          <img src={BRAND.iconDark} alt="" aria-hidden className="size-6 object-contain" />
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
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#d7b158]/20 hover:bg-[#d7b158]/30 text-[#ecd9a2] border border-[#d7b158]/40 font-bold transition"
        >
          {footerLinkLabel} <ArrowUpRight size={13} />
        </Link>
      </div>
    </section>
  )
}
