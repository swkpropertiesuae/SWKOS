/**
 * Shared dashboard surfaces. Every dashboard / home section (all roles) uses TonePanel or ToneHeading so
 * headers, accent bars, icon tiles and washes are identical; styles live in components.css (.swk-tone*).
 */
import type { ReactNode } from 'react'
import { cls } from '../../lib/format'

export type Tone = 'navy' | 'emerald' | 'gold' | 'amber' | 'rose' | 'slate' | 'violet'

type HeadingProps = {
  tone?: Tone
  icon?: ReactNode
  eyebrow?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
}

function HeadingRow({ icon, eyebrow, title, subtitle, actions, className }: Omit<HeadingProps, 'tone'>) {
  return (
    <div className={cls('flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="flex flex-[1_1_320px] items-start gap-3 min-w-0">
        {icon && <span className="swk-tone-icon grid h-9 w-9 shrink-0 place-items-center rounded-[9px]">{icon}</span>}
        <div className="min-w-0">
          {eyebrow && <div className="swk-tone-ink text-[10.5px] font-semibold uppercase tracking-[0.1em]">{eyebrow}</div>}
          <h2 className={cls('m-0 text-[17px] font-semibold tracking-[-0.02em] text-ink leading-snug', eyebrow ? 'mt-0.5' : '')}>{title}</h2>
          {subtitle && <p className="m-0 mt-0.5 text-[13px] leading-relaxed text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  )
}

/** Section heading with no panel around it (for grids of cards that sit directly on the page). */
export function ToneHeading({ tone = 'navy', className, ...rest }: HeadingProps) {
  return (
    <div className={cls('swk-tone px-1', className)} data-tone={tone}>
      <HeadingRow {...rest} />
    </div>
  )
}

export function TonePanel({
  tone = 'navy',
  icon,
  eyebrow,
  title,
  subtitle,
  actions,
  children,
  className,
  id,
  ariaLabel,
}: HeadingProps & { children?: ReactNode; id?: string; ariaLabel?: string }) {
  return (
    <section id={id} aria-label={ariaLabel} data-tone={tone} className={cls('swk-tone swk-tint-panel p-5 sm:p-6', className)}>
      <HeadingRow icon={icon} eyebrow={eyebrow} title={title} subtitle={subtitle} actions={actions} className="mb-4" />
      {children}
    </section>
  )
}

/** Tone sequence for stage cards (12-stage pipeline, funnel) so every dashboard colours stages identically. */
export const PIPE_TONES = ['navy', 'emerald', 'gold', 'violet', 'amber', 'slate'] as const satisfies readonly Tone[]
