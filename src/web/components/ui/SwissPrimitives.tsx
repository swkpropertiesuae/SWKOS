/**
 * SWK OS — Apple iOS 26 / iPadOS / macOS Liquid Glass UI Primitives.
 * Continuous pill controls, elevated glass panels, and refined Apple typography.
 */
import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cls, safeExternalUrl } from '../../lib/format'

export const SWISS_EASE = [0.22, 1, 0.36, 1] as const

type BracketVariant = 'light' | 'dark' | 'white'
type BracketSize = 'sm' | 'md' | 'lg'

const BUTTON_STYLES: Record<BracketVariant, string> = {
  light: 'bg-card text-ink border border-line-strong shadow-[0_1px_2px_rgba(10,25,47,0.04)] hover:bg-hover hover:border-ink/40',
  dark: 'bg-gradient-to-b from-[#132d52] to-[#0A192F] text-white border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_4px_12px_-4px_rgba(10,25,47,0.45)] hover:brightness-110 dark:from-[#87ccf0] dark:to-[#5bb2e0] dark:text-[#0A192F] dark:border-white/20',
  white: 'bg-white/95 text-[#0A192F] border border-[#cbd5e1] shadow-sm hover:bg-[#f8f9fb]',
}

const BUTTON_SIZES: Record<BracketSize, string> = {
  sm: 'h-[34px] px-3.5 text-[12px]',
  md: 'h-[38px] px-4.5 text-[13px]',
  lg: 'h-[44px] px-6 text-[14px]',
}

export function BracketLink({
  to,
  children,
  variant = 'light',
  size = 'md',
  className,
  external,
}: {
  to: string
  children: ReactNode
  variant?: BracketVariant
  size?: BracketSize
  className?: string
  external?: boolean
}) {
  const classes = cls(
    'inline-flex items-center justify-center gap-1.5 font-semibold leading-none whitespace-nowrap rounded-full transition-all duration-150 active:scale-[0.97] no-underline cursor-pointer',
    BUTTON_STYLES[variant],
    BUTTON_SIZES[size],
    className,
  )
  if (external) {
    const safeHref = safeExternalUrl(to)
    if (!safeHref) return null
    return (
      <a href={safeHref} target="_blank" rel="noopener noreferrer" className={classes}>
        <span className="inline-flex items-center gap-1.5">{children}</span>
      </a>
    )
  }
  return (
    <Link to={to} className={classes}>
      <span className="inline-flex items-center gap-1.5">{children}</span>
    </Link>
  )
}

export function BracketButton({
  children,
  variant = 'dark',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BracketVariant
  size?: BracketSize
}) {
  return (
    <button
      type={type}
      {...rest}
      className={cls(
        'inline-flex items-center justify-center gap-1.5 font-semibold leading-none whitespace-nowrap rounded-full transition-all duration-150 active:scale-[0.97] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
        BUTTON_STYLES[variant],
        BUTTON_SIZES[size],
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5">{children}</span>
    </button>
  )
}

/** Refined iOS section eyebrow */
export function SectionEyebrow({
  children,
  className,
  accent = 'obsidian',
}: {
  children: ReactNode
  className?: string
  accent?: 'obsidian' | 'emerald' | 'mint' | 'gold'
}) {
  const dot =
    accent === 'emerald'
      ? 'bg-[#16a34a]'
      : accent === 'mint' || accent === 'gold'
        ? 'bg-[#2f6d96]'
        : 'bg-[#0A192F] dark:bg-[#72bfe8]'
  return (
    <div
      className={cls(
        'inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted',
        className,
      )}
    >
      <span className={cls('inline-block h-[6px] w-[6px] rounded-full shrink-0', dot)} aria-hidden="true" />
      <span>{children}</span>
    </div>
  )
}

/** Live status dot */
export function LiveStatusDot({
  onDark = false,
  className,
}: {
  onDark?: boolean
  className?: string
}) {
  const color = onDark ? 'bg-[#72bfe8]' : 'bg-[#16a34a]'
  return (
    <span className={cls('inline-flex h-2 w-2 shrink-0 rounded-full shadow-[0_0_0_3px_rgba(22,163,74,0.18)]', color, className)} aria-hidden="true" />
  )
}

/** Elevated iOS grouped panel */
export function GlassPanel({
  children,
  className,
  id,
}: {
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <section
      id={id}
      className={cls(
        'relative rounded-[22px] border border-line bg-card shadow-[var(--surface-raised)]',
        className,
      )}
    >
      {children}
    </section>
  )
}

/**
 * Authoritative Odoo / Zoho Enterprise Page Header Bar
 */
export function SwissHeroHeader({
  eyebrow,
  badge,
  title,
  mutedTitle,
  subtitle,
  actions,
  children,
  className,
}: {
  eyebrow: ReactNode
  badge?: ReactNode
  title: ReactNode
  mutedTitle?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <section
      className={cls(
        'relative overflow-hidden rounded-[10px] border border-line bg-card p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.05)]',
        className,
      )}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <SectionEyebrow>{eyebrow}</SectionEyebrow>
            {badge}
          </div>
          <h1 className="mt-1.5 m-0 font-display text-[22px] sm:text-[26px] font-semibold tracking-[-0.025em] text-ink leading-[1.15]">
            {title}
            {mutedTitle && <span className="font-normal text-muted"> {mutedTitle}</span>}
          </h1>
          {subtitle && (
            <p className="mt-1.5 mb-0 max-w-3xl text-[13.5px] leading-relaxed text-body">
              {subtitle}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {actions}
          </div>
        )}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  )
}

/**
 * Clean Horizontal Card Deck with keyboard-accessible Prev / Next buttons
 */
export function SwissCarousel({
  ariaLabel,
  hint = 'SCROLL OR USE ARROWS',
  headerLeft,
  headerRight,
  children,
  className,
  trackClassName,
}: {
  ariaLabel: string
  hint?: string
  headerLeft?: ReactNode
  headerRight?: ReactNode
  children: ReactNode
  className?: string
  trackClassName?: string
}) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(true)
  const [progress, setProgress] = useState(0)

  const updateScroll = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    const maxScroll = Math.max(el.scrollWidth - el.clientWidth, 1)
    setCanPrev(el.scrollLeft > 8)
    setCanNext(el.scrollLeft < maxScroll - 8)
    setProgress(Math.min(1, Math.max(0, el.scrollLeft / maxScroll)))
  }, [])

  useEffect(() => {
    updateScroll()
    const el = scrollerRef.current
    if (!el) return
    const ro = new ResizeObserver(updateScroll)
    ro.observe(el)
    window.addEventListener('resize', updateScroll)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', updateScroll)
    }
  }, [updateScroll, children])

  const scrollByStep = (dir: -1 | 1) => {
    const el = scrollerRef.current
    if (!el) return
    const step = Math.max(260, Math.floor(el.clientWidth * 0.78))
    el.scrollBy({ left: dir * step, behavior: 'smooth' })
  }

  return (
    <div className={cls('relative min-w-0', className)} role="region" aria-label={ariaLabel}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {headerLeft}
          <div className="hidden sm:flex items-center gap-2.5 flex-1 max-w-[220px]">
            <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-[#0A192F] dark:bg-[#72bfe8] transition-all duration-200"
                style={{ width: `${Math.max(22, Math.round(progress * 100))}%` }}
              />
            </div>
            <span className="font-mono text-[10px] font-medium text-muted tracking-[0.08em] uppercase whitespace-nowrap">
              {hint}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerRight}
          <button
            type="button"
            onClick={() => scrollByStep(-1)}
            disabled={!canPrev}
            aria-label={`Previous ${ariaLabel}`}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] border border-line bg-card text-ink transition-colors hover:border-ink hover:bg-[#0A192F] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByStep(1)}
            disabled={!canNext}
            aria-label={`Next ${ariaLabel}`}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] border border-line bg-card text-ink transition-colors hover:border-ink hover:bg-[#0A192F] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        onScroll={updateScroll}
        className={cls(
          'flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          trackClassName,
        )}
      >
        {children}
      </div>
    </div>
  )
}
