import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AlertCircle, Check, CheckCircle2, Sparkles } from 'lucide-react'
import { BRAND } from '@/lib/brand'

const CORP_EASE = [0.22, 1, 0.36, 1] as const

/* ----------------------------------------------------------------------------
 * 1. BorderBeam (21st.dev style subtle architectural metallic border trace)
 * -------------------------------------------------------------------------- */
export function BorderBeam({
  colorFrom = '#5e9ed2',
  colorVia = '#144272',
  colorTo = 'rgba(18, 28, 43, 0.12)',
  durationSec = 11,
  className = '',
}: {
  colorFrom?: string
  colorVia?: string
  colorTo?: string
  durationSec?: number
  className?: string
}) {
  const reduced = useReducedMotion()
  if (reduced) return null
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden ${className}`}
      style={{
        padding: '1.5px',
        WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
        WebkitMaskComposite: 'xor',
        maskComposite: 'exclude',
      }}
    >
      <div
        className="absolute left-1/2 top-1/2 aspect-square w-[170%] -translate-x-1/2 -translate-y-1/2"
        style={{
          background: `conic-gradient(from 0deg, transparent 0deg, transparent 275deg, ${colorTo} 305deg, ${colorVia} 335deg, ${colorFrom} 352deg, transparent 360deg)`,
          animation: `swkBorderBeamSpin ${durationSec}s linear infinite`,
        }}
      />
    </div>
  )
}

/* ----------------------------------------------------------------------------
 * 2. SpotlightSurface (21st.dev pointer-reactive warm bronze architectural card)
 * -------------------------------------------------------------------------- */
export function SpotlightSurface({
  children,
  className = '',
  spotlightColor = 'rgba(154, 123, 79, 0.11)',
  beam = false,
  beamDuration = 12,
  topAccent = false,
  style,
}: {
  children: ReactNode
  className?: string
  spotlightColor?: string
  beam?: boolean
  beamDuration?: number
  topAccent?: boolean
  style?: React.CSSProperties
}) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: 50, y: 20, active: false })

  const handleMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (reduced || !ref.current) return
    const rect = ref.current.getBoundingClientRect()
    setPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    })
  }

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={() => setPos(p => ({ ...p, active: false }))}
      className={`relative overflow-hidden ${className}`}
      style={style}
    >
      {topAccent && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[3px] z-[2]"
          style={{
            background: 'linear-gradient(90deg, #121c2b 0%, #121c2b 66%, #144272 66%, #5e9ed2 100%)',
          }}
        />
      )}
      {!reduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: pos.active ? 1 : 0,
            background: `radial-gradient(420px circle at ${pos.x}px ${pos.y}px, ${spotlightColor}, transparent 68%)`,
          }}
        />
      )}
      {beam && <BorderBeam durationSec={beamDuration} />}
      <div className="relative z-[1]">{children}</div>
    </div>
  )
}

/* ----------------------------------------------------------------------------
 * 3. AnimatedTabRail (21st.dev spring layoutId corporate segmented switcher)
 * -------------------------------------------------------------------------- */
export interface TabRailItem<T extends string> {
  id: T
  label: string
  icon?: ReactNode
  badge?: string | number
}

export function AnimatedTabRail<T extends string>({
  items,
  value,
  onChange,
  layoutId,
  variant = 'light',
  size = 'md',
  className = '',
}: {
  items: readonly TabRailItem<T>[]
  value: T
  onChange: (id: T) => void
  layoutId: string
  variant?: 'light' | 'dark' | 'subtle'
  size?: 'sm' | 'md'
  className?: string
}) {
  const wrapClass =
    variant === 'dark'
      ? 'bg-white/[0.06] border-white/12'
      : variant === 'subtle'
        ? 'bg-[#efede7] border-[#e2dfd7]'
        : 'bg-[#efede7] border-[#dedad0]'

  return (
    <div
      role="tablist"
      className={`relative grid p-1 rounded-[11px] border ${wrapClass} ${className}`}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map(item => {
        const active = value === item.id
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-[8px] font-semibold cursor-pointer border-0 bg-transparent transition-colors select-none ${
              size === 'sm' ? 'py-1.5 px-2.5 text-[11.5px]' : 'py-2 px-3 text-[12px]'
            } ${
              active
                ? variant === 'dark'
                  ? 'text-[#111824]'
                  : 'text-white'
                : variant === 'dark'
                  ? 'text-[#cbd5e1] hover:text-white'
                  : 'text-[#525b66] hover:text-[#111824]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', bounce: 0.16, duration: 0.36 }}
                className="absolute inset-0 -z-10 rounded-[8px]"
                style={
                  variant === 'dark'
                    ? {
                        background: 'linear-gradient(135deg, #d7bc8a 0%, #5e9ed2 100%)',
                        boxShadow: '0 4px 12px -4px rgba(0, 0, 0, 0.45)',
                      }
                    : {
                        background: '#121c2b',
                        boxShadow: '0 6px 14px -6px rgba(17, 24, 36, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
                      }
                }
              />
            )}
            {item.icon && (
              <span className={active ? (variant === 'dark' ? 'text-[#111824]' : 'text-[#5e9ed2]') : 'opacity-75'}>
                {item.icon}
              </span>
            )}
            <span className="truncate">{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-mono-num ${
                  active
                    ? variant === 'dark'
                      ? 'bg-[#111824]/15 text-[#111824]'
                      : 'bg-white/15 text-[#e6d5b8]'
                    : 'bg-black/6 text-current'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/* ----------------------------------------------------------------------------
 * 4. InteractiveField (21st.dev active input wrapper with spring focus bar)
 * -------------------------------------------------------------------------- */
export function InteractiveField({
  id,
  label,
  rightSlot,
  icon,
  focused = false,
  valid = false,
  invalid = false,
  capsLock = false,
  trailingOffset = false,
  hint,
  error,
  children,
}: {
  id: string
  label: string
  rightSlot?: ReactNode
  icon?: ReactNode
  focused?: boolean
  valid?: boolean
  invalid?: boolean
  capsLock?: boolean
  trailingOffset?: boolean
  hint?: string
  error?: string
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className={`text-[11.5px] font-semibold tracking-[0.01em] transition-colors ${
            invalid ? 'text-[#9f1239]' : focused ? 'text-[#111824]' : 'text-[#374151]'
          }`}
        >
          {label}
        </label>
        <div className="flex items-center gap-2">
          {capsLock && (
            <span className="inline-flex items-center gap-1 rounded-[5px] bg-[#fef3c7] border border-[#f59e0b]/40 px-1.5 py-0.5 text-[10px] font-bold text-[#92400e]">
              CAPS ON
            </span>
          )}
          {rightSlot}
        </div>
      </div>
      <div className="relative group">
        {icon && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 z-10 transition-colors duration-200 ${
              invalid
                ? 'text-[#9f1239]'
                : focused
                  ? 'text-[#144272]'
                  : valid
                    ? 'text-[#166534]'
                    : 'text-[#6b7280]'
            }`}
          >
            {icon}
          </span>
        )}
        {children}
        {valid && !invalid && (
          <motion.span
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            aria-hidden="true"
            className={`pointer-events-none absolute ${trailingOffset ? 'right-10' : 'right-3'} top-1/2 -translate-y-1/2 text-[#166534]`}
          >
            <CheckCircle2 size={14} />
          </motion.span>
        )}
        {/* Active spring bottom highlight beam */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-2 right-2 h-[2px] rounded-full origin-center transition-transform duration-200"
          style={{
            transform: focused || invalid ? 'scaleX(1)' : 'scaleX(0)',
            background: invalid
              ? '#9f1239'
              : 'linear-gradient(90deg, transparent 0%, #144272 22%, #121c2b 50%, #144272 78%, transparent 100%)',
          }}
        />
      </div>
      {error ? (
        <p className="m-0 flex items-center gap-1.5 text-[11.5px] font-medium text-[#9f1239]">
          <AlertCircle size={12} className="shrink-0" />
          {error}
        </p>
      ) : hint ? (
        <p className="m-0 text-[11px] text-[#6b7280]">{hint}</p>
      ) : null}
    </div>
  )
}

/* ----------------------------------------------------------------------------
 * 5. CorporateActionButton (21st.dev satin-sheen executive CTA button)
 * -------------------------------------------------------------------------- */
export function CorporateActionButton({
  children,
  variant = 'primary',
  className = '',
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'bronze'
}) {
  const variantClasses =
    variant === 'bronze'
      ? 'bg-[#144272] text-white border border-[#85673e] shadow-[0_8px_18px_-8px_rgba(122,95,57,0.5)] hover:bg-[#84673f]'
      : variant === 'secondary'
        ? 'bg-white text-[#111824] border border-[#d6d3cb] shadow-[0_1px_2px_rgba(17,24,36,0.05)] hover:border-[#111824] hover:bg-[#f7f5f0]'
        : 'bg-[#121c2b] text-white border border-[#121c2b] shadow-[0_10px_22px_-10px_rgba(17,24,36,0.58)] hover:bg-[#1c2b40]'

  return (
    <button
      disabled={disabled}
      className={`group relative overflow-hidden inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[9px] px-5 text-[13px] font-semibold tracking-[-0.005em] cursor-pointer transition-all duration-150 active:scale-[0.985] disabled:opacity-55 disabled:cursor-not-allowed ${variantClasses} ${className}`}
      {...rest}
    >
      {variant !== 'secondary' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-out"
          style={{
            background:
              'linear-gradient(108deg, transparent 32%, rgba(200, 168, 112, 0.24) 50%, transparent 68%)',
          }}
        />
      )}
      <span className="relative z-[1] inline-flex items-center justify-center gap-2">{children}</span>
    </button>
  )
}

/* ----------------------------------------------------------------------------
 * 6. PasswordStrengthMeter (21st.dev interactive strength gauge & checklist)
 * -------------------------------------------------------------------------- */
export function evaluatePassword(password: string) {
  const rules = [
    { id: 'len', label: '10+ characters', ok: password.length >= 10 },
    { id: 'upper', label: 'Uppercase letter', ok: /[A-Z]/.test(password) },
    { id: 'lower', label: 'Lowercase letter', ok: /[a-z]/.test(password) },
    { id: 'num', label: 'Number or symbol', ok: /[\d\W_]/.test(password) },
  ]
  const score = rules.filter(r => r.ok).length
  const tier =
    password.length === 0
      ? { label: 'Enter password', color: '#9ca3af', bg: '#e5e7eb' }
      : score <= 1
        ? { label: 'Weak', color: '#9f1239', bg: '#be123c' }
        : score === 2
          ? { label: 'Fair', color: '#b45309', bg: '#d97706' }
          : score === 3
            ? { label: 'Good', color: '#144272', bg: '#144272' }
            : { label: 'Strong', color: '#166534', bg: '#15803d' }
  return { rules, score, tier }
}

export function PasswordStrengthMeter({
  password,
  confirmPassword,
  showMatch = false,
  className = '',
}: {
  password: string
  confirmPassword?: string
  showMatch?: boolean
  className?: string
}) {
  const { rules, score, tier } = evaluatePassword(password)
  const matched = showMatch && password.length > 0 && confirmPassword === password
  const mismatch = showMatch && (confirmPassword?.length ?? 0) > 0 && confirmPassword !== password

  return (
    <div className={`rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-3 space-y-2.5 ${className}`}>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold uppercase tracking-[0.07em] text-[var(--muted)]">
          Password strength
        </span>
        <span className="font-bold transition-colors" style={{ color: tier.color }}>
          {tier.label}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map(n => (
          <div key={n} className="h-1.5 rounded-full bg-[var(--line)] overflow-hidden">
            <motion.div
              className="h-full rounded-full"
              initial={false}
              animate={{
                width: password.length > 0 && score >= n ? '100%' : '0%',
                backgroundColor: tier.bg,
              }}
              transition={{ duration: 0.25, ease: CORP_EASE }}
            />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {rules.map(r => (
          <span
            key={r.id}
            className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[10.5px] font-medium border transition-colors ${
              r.ok
                ? 'bg-[#ecfdf5] text-[#166534] border-[#bbf7d0]'
                : 'bg-[var(--card)] text-[var(--muted)] border-[var(--line)]'
            }`}
          >
            <Check size={10} className={r.ok ? 'opacity-100' : 'opacity-30'} />
            {r.label}
          </span>
        ))}
        {showMatch && (
          <span
            className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[10.5px] font-medium border transition-colors ${
              matched
                ? 'bg-[#ecfdf5] text-[#166534] border-[#bbf7d0]'
                : mismatch
                  ? 'bg-[#fff1f2] text-[#9f1239] border-[#fecdd3]'
                  : 'bg-[var(--card)] text-[var(--muted)] border-[var(--line)]'
            }`}
          >
            <Check size={10} className={matched ? 'opacity-100' : 'opacity-30'} />
            {mismatch ? 'Passwords differ' : 'Passwords match'}
          </span>
        )}
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------------------
 * 7. FormProgressStrip (21st.dev live interactive form completion header)
 * -------------------------------------------------------------------------- */
export interface FormSectionStatus {
  id: string
  label: string
  done: number
  total: number
  hasError?: boolean
}

export function FormProgressStrip({
  requiredDone,
  requiredTotal,
  filledCount,
  totalCount,
  dirty = false,
  sections = [],
  onJumpSection,
}: {
  requiredDone: number
  requiredTotal: number
  filledCount: number
  totalCount: number
  dirty?: boolean
  sections?: FormSectionStatus[]
  onJumpSection?: (id: string) => void
}) {
  const pct =
    requiredTotal > 0
      ? Math.round((requiredDone / requiredTotal) * 100)
      : totalCount > 0
        ? Math.round((filledCount / totalCount) * 100)
        : 100
  const ready = requiredTotal === 0 || requiredDone >= requiredTotal

  return (
    <div className="mb-4 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11.5px]">
          <span
            className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 font-semibold border ${
              ready
                ? 'bg-[#ecfdf5] text-[#166534] border-[#bbf7d0]'
                : 'bg-[#f7f3eb] text-[#7a5f39] border-[#e2d4bc]'
            }`}
          >
            {ready ? <CheckCircle2 size={12} /> : <Sparkles size={12} />}
            {requiredTotal > 0
              ? ready
                ? `All ${requiredTotal} required fields complete`
                : `${requiredDone} of ${requiredTotal} required completed`
              : `${filledCount} of ${totalCount} fields populated`}
          </span>
          {dirty && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <span className="size-1.5 rounded-full bg-[#144272]" />
              Unsaved edits
            </span>
          )}
        </div>
        <span className="font-mono-num text-[11px] font-bold text-[var(--ink)]">{pct}%</span>
      </div>

      {/* Animated slim completion progress track */}
      <div className="h-1.5 w-full rounded-full bg-[var(--line)] overflow-hidden">
        <motion.div
          className="h-full rounded-full"
          initial={false}
          animate={{ width: `${Math.max(pct, 4)}%` }}
          transition={{ duration: 0.3, ease: CORP_EASE }}
          style={{
            background: ready
              ? 'linear-gradient(90deg, #166534 0%, #15803d 100%)'
              : 'linear-gradient(90deg, #121c2b 0%, #144272 100%)',
          }}
        />
      </div>

      {/* Clickable section jump strip */}
      {sections.length > 1 && onJumpSection && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {sections.map(s => (
            <button
              key={s.id}
              type="button"
              onClick={() => onJumpSection(s.id)}
              className={`inline-flex items-center gap-1.5 rounded-[7px] border px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                s.hasError
                  ? 'bg-[#fff1f2] border-[#fecdd3] text-[#9f1239]'
                  : s.total > 0 && s.done >= s.total
                    ? 'bg-[var(--card)] border-[#bbf7d0] text-[#166534] hover:border-[#166534]'
                    : 'bg-[var(--card)] border-[var(--line)] text-[var(--body)] hover:border-[var(--ink)] hover:text-[var(--ink)]'
              }`}
            >
              <span
                className="size-1.5 rounded-full"
                style={{
                  background: s.hasError
                    ? '#9f1239'
                    : s.total > 0 && s.done >= s.total
                      ? '#166534'
                      : '#144272',
                }}
              />
              {s.label}
              {s.total > 0 && (
                <span className="font-mono-num text-[10px] opacity-75">
                  {s.done}/{s.total}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ----------------------------------------------------------------------------
 * 8. ArchitecturalShowcase (Official SWK Properties Al Saqr HQ Gallery)
 * -------------------------------------------------------------------------- */
export interface ShowcaseSlide {
  id: string
  src: string
  eyebrow: string
  title: string
  caption: string
}

export const SWK_HQ_SLIDES: readonly ShowcaseSlide[] = [
  {
    id: 'boardroom',
    src: BRAND.hqBoardroom,
    eyebrow: '25th Floor · Al Saqr Business Tower',
    title: 'Executive Boardroom & Private Advisory',
    caption: 'Sheikh Zayed Road headquarters overlooking Dubai DIFC & Downtown skyline.',
  },
  {
    id: 'suite',
    src: BRAND.hqSuite,
    eyebrow: 'SWK Properties LLC · RERA ORN 51517',
    title: 'Al Saqr Private Client Suite',
    caption: 'Dedicated off-plan, luxury secondary sales, handover, and corporate leasing desks.',
  },
  {
    id: 'reception',
    src: BRAND.hqReception,
    eyebrow: 'Sheikh Zayed Road · Dubai, UAE',
    title: 'HQ Reception & Client Concierge',
    caption: 'Direct reception QR check-in, RERA-compliant documentation, and live portal sync.',
  },
  {
    id: 'atrium',
    src: BRAND.hqAtrium,
    eyebrow: 'Institutional Real Estate Operations',
    title: 'Architectural Standard Across Every Mandate',
    caption: 'Built on warm travertine clarity, transparent DLD numbers, and disciplined execution.',
  },
] as const

export function ArchitecturalShowcase({
  slides = SWK_HQ_SLIDES,
  intervalMs = 6500,
  heightClass = 'h-[250px] xl:h-[276px]',
}: {
  slides?: readonly ShowcaseSlide[]
  intervalMs?: number
  heightClass?: string
}) {
  const reduced = useReducedMotion()
  const [idx, setIdx] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (reduced || paused || slides.length <= 1) return
    const timer = window.setInterval(() => {
      setIdx(i => (i + 1) % slides.length)
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [reduced, paused, slides.length, intervalMs])

  const slide = slides[idx] ?? slides[0]!

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`relative w-full ${heightClass} rounded-[14px] overflow-hidden border border-[#d8d5cc] bg-[#121c2b] select-none`}
    >
      <AnimatePresence mode="wait">
        <motion.img
          key={slide.id}
          src={slide.src}
          alt={slide.title}
          initial={reduced ? { opacity: 1 } : { opacity: 0.25, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0.15 }}
          transition={{ duration: 0.7, ease: CORP_EASE }}
          className="absolute inset-0 size-full object-cover object-center"
        />
      </AnimatePresence>

      {/* Architectural dark gradient vignette for crisp text readability */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(17, 24, 36, 0.24) 0%, rgba(17, 24, 36, 0.12) 38%, rgba(17, 24, 36, 0.86) 100%)',
        }}
      />

      {/* Top corner SWK Monochrome Vector Seal */}
      <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2 z-10">
        <span className="inline-flex items-center gap-2 rounded-[7px] bg-[#111824]/75 backdrop-blur-md border border-white/14 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#e6d5b8]">
          <img src={BRAND.monoWhite} alt="" aria-hidden className="h-3.5 w-auto opacity-95" />
          {slide.eyebrow}
        </span>
        <div className="flex items-center gap-1">
          {slides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setIdx(i)}
              aria-label={`View ${s.title}`}
              className={`h-1.5 rounded-full border-0 cursor-pointer transition-all duration-300 ${
                i === idx ? 'w-6 bg-[#5e9ed2]' : 'w-1.5 bg-white/45 hover:bg-white/75'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Bottom caption overlay */}
      <div className="absolute inset-x-4 bottom-3.5 z-10 text-white">
        <AnimatePresence mode="wait">
          <motion.div
            key={slide.id}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.28, ease: CORP_EASE }}
          >
            <div className="font-display text-[17px] font-bold tracking-[-0.02em] leading-snug">
              {slide.title}
            </div>
            <p className="m-0 mt-0.5 text-[12px] text-[#e5e7eb]/90 leading-relaxed max-w-lg">
              {slide.caption}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
