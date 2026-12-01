import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react'
import { BRAND } from '@/lib/brand'

/**
 * Matte Deep SWK Petrol Executive Feature Card
 * Keeps exported component name `GlossyBlackCard` for drop-in compatibility while delivering
 * a flat, authoritative institutional petrol surface with zero glossy sheen or radial spotlight gimmicks.
 */
export function GlossyBlackCard({
  children,
  className = '',
  spotlight: _spotlight = false,
  accent = 'gold',
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  children: ReactNode
  spotlight?: boolean
  accent?: 'gold' | 'emerald' | 'crimson' | 'tricolor'
}) {
  const topBorder =
    accent === 'emerald'
      ? 'border-t-2 border-t-[#166534]'
      : accent === 'crimson'
        ? 'border-t-2 border-t-[#9f1239]'
        : 'border-t-2 border-t-[#2f6d96]'

  return (
    <div
      className={`swk-gloss-black rounded-[10px] p-5 text-white ${topBorder} ${className}`}
      {...rest}
    >
      <div className="relative z-10 h-full flex flex-col justify-between">{children}</div>
    </div>
  )
}

/**
 * Flat Institutional Action Button (retains `ShineButton` export name for drop-in compatibility)
 */
export function ShineButton({
  variant = 'obsidian',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'obsidian' | 'gold' | 'emerald' | 'crimson' | 'white'
  size?: 'sm' | 'md' | 'lg'
  children: ReactNode
}) {
  const sizeCls =
    size === 'sm'
      ? 'min-h-[32px] px-3 py-1.5 text-xs'
      : size === 'lg'
        ? 'min-h-[42px] px-5 py-2 text-sm'
        : 'min-h-[36px] px-4 py-1.5 text-[13px]'

  const variantCls =
    variant === 'gold'
      ? 'bg-[#2f6d96] text-[#101823] border-[#2f6d96] hover:bg-[#8ec0e2]'
      : variant === 'emerald'
        ? 'bg-[#166534] text-white border-[#166534] hover:bg-[#14532d]'
        : variant === 'crimson'
          ? 'bg-[#9f1239] text-white border-[#9f1239] hover:bg-[#881337]'
          : variant === 'white'
            ? 'bg-card text-ink border-line-strong hover:bg-hover'
            : 'bg-[#101823] text-white border-[#101823] hover:bg-[#1c2a3a]'

  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-[7px] border font-semibold transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizeCls} ${variantCls} ${className}`}
    >
      <span className="inline-flex items-center gap-2">{children}</span>
    </button>
  )
}

/**
 * Institutional SWK Properties Crest & RERA ORN 51517 Identifier Badge
 */
export function LogoPresenceBadge({
  label = 'SWK PROPERTIES · ORN 51517',
  subtitle,
  dark = false,
}: {
  label?: string
  subtitle?: string
  dark?: boolean
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-[6px] border px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] ${
        dark
          ? 'border-white/20 bg-white/[0.06] text-[#8ec0e2]'
          : 'border-line bg-soft text-ink'
      }`}
    >
      <img src={BRAND.icon} alt="" className="h-3.5 w-3.5 object-contain" />
      <span>{label}</span>
      {subtitle && <span className={dark ? 'text-white/75 font-medium' : 'text-muted font-medium'}>· {subtitle}</span>}
    </span>
  )
}
