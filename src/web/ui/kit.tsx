import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { X, ChevronDown, Loader2, Inbox, ChevronLeft, ChevronRight } from 'lucide-react'
import { cls, safeExternalUrl } from '../lib/format'
import { statusTone } from '../lib/status'
import {
  SWK_COMPANY_ADDRESS,
  SWK_COMPANY_EMAIL,
  SWK_COMPANY_NAME,
  SWK_COMPANY_PHONE,
  SWK_COMPANY_PRIMARY_WEBSITE,
  SWK_RERA_ORN,
  SWK_TRADE_LICENSE,
} from '@shared/corporate-footer'

export function Modal({ open, onClose, title, children, footer, width = 560, persistent = false, className }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number; persistent?: boolean; className?: string }) {
  const dialog = useRef<HTMLDivElement>(null), titleId = useId(), close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const controls = () => Array.from(dialog.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]') || []).filter(el => el.getClientRects().length)
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !persistent) close.current()
      if (e.key === 'Tab') {
        const nodes = controls(), first = nodes[0], last = nodes[nodes.length - 1]
        if (!first) { e.preventDefault(); dialog.current?.focus() }
        else if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    if (!dialog.current?.contains(document.activeElement)) (controls()[0] || dialog.current)?.focus()
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; if (previous?.isConnected) previous.focus() }
  }, [open, persistent])
  if (!open) return null
  return createPortal(
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget && !persistent) onClose() }}>
      <div ref={dialog} className={cls('modal', className)} style={{ maxWidth: `min(${width}px, calc(100vw - 32px))` }} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="modal-head"><span id={titleId}>{title}</span><button className="btn ghost icon sm" onClick={onClose} aria-label="Close"><X /></button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

// ------------------------------------------------------------------ confirm / prompt
interface Dlg { confirm: (o: { title: string; message?: ReactNode; danger?: boolean; ok?: string }) => Promise<boolean>; prompt: (o: { title: string; label: string; required?: boolean; ok?: string; multiline?: boolean; initial?: string; placeholder?: string; message?: ReactNode }) => Promise<string | null> }
const DlgCtx = createContext<Dlg>(null as any)
export const useDialogs = () => useContext(DlgCtx)
export function DialogProvider({ children }: { children: ReactNode }) {
  const [st, setSt] = useState<any>(null)
  const [val, setVal] = useState('')
  const queueRef = useRef<any[]>([])
  const openNext = useCallback(() => {
    const next = queueRef.current.shift() ?? null
    setVal(next?.initial ?? '')
    setSt(next)
  }, [])
  const pushDialog = useCallback((entry: any) => {
    setSt((cur: any) => {
      if (cur) {
        queueRef.current.push(entry)
        return cur
      }
      setVal(entry.initial ?? '')
      return entry
    })
  }, [])
  const confirm = useCallback<Dlg['confirm']>(o => new Promise(res => pushDialog({ kind: 'confirm', ...o, res })), [pushDialog])
  const prompt = useCallback<Dlg['prompt']>(o => new Promise(res => pushDialog({ kind: 'prompt', ...o, res })), [pushDialog])
  const close = (v: any) => { st?.res(v); openNext() }
  return (
    <DlgCtx.Provider value={{ confirm, prompt }}>
      {children}
      <Modal open={!!st} onClose={() => close(st?.kind === 'confirm' ? false : null)} title={st?.title} width={460} footer={
        <><button className="btn outline" onClick={() => close(st.kind === 'confirm' ? false : null)}>Cancel</button><div className="flex-1" />
          <button className={cls('btn', st?.danger ? 'red' : 'green')} disabled={st?.kind === 'prompt' && st.required && !val.trim()} onClick={() => close(st.kind === 'confirm' ? true : val.trim())}>{st?.ok ?? (st?.kind === 'prompt' ? 'Continue' : 'Confirm')}</button></>
      }>
        {st?.message && <div className="mb-3 text-[14px]">{st.message}</div>}
        {st?.kind === 'prompt' && (<div><label className="label">{st.label}{st.required && <span className="req">*</span>}</label>
          {st.multiline ? <textarea className="textarea" autoFocus placeholder={st.placeholder} value={val} onChange={e => setVal(e.target.value)} /> : <input className="input" autoFocus placeholder={st.placeholder} value={val} onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (!st.required || val.trim())) close(val.trim()) }} />}</div>)}
      </Modal>
    </DlgCtx.Provider>
  )
}

export function Badge({ value, tone }: { value?: string | null; tone?: 'green' | 'blue' | 'amber' | 'red' | 'grey' | 'violet' | 'teal' }) {
  if (!value) return null
  return <span className={cls('badge', tone ?? statusTone(value))}>{value}</span>
}
export const Spinner = ({ size = 18 }: { size?: number }) => <Loader2 size={size} className="animate-spin text-muted" />
export function Loading({ label = 'Loading…' }: { label?: string }) { return <div className="loading-state flex items-center gap-2 p-6 text-muted text-sm" role="status" aria-live="polite"><Spinner /> {label}</div> }
export function Empty({ title, hint, action, icon }: { title: string; hint?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return <div className="flex flex-col items-center text-center gap-2 py-12 px-4"><div className="text-muted">{icon ?? <Inbox size={34} strokeWidth={1.5} />}</div><div className="font-display font-bold text-ink">{title}</div>{hint && <div className="text-sm text-muted max-w-md">{hint}</div>}{action}</div>
}

export function ErrorBox({
  error,
  title,
  message,
  onRetry,
}: {
  error?: any
  title?: string
  message?: string
  onRetry?: () => void
}) {
  const resolvedMessage = message ?? error?.message ?? (error !== undefined ? String(error) : 'Unable to complete action')
  return (
    <div
      role="alert"
      className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[var(--bwos-ink,#0a74b0)]"
    >
      <div className="min-w-0">
        {title && <div className="text-sm font-semibold text-rose-700 dark:text-rose-300">{title}</div>}
        <div className={cls('break-words', title ? 'text-xs text-[var(--bwos-muted,#445461)] mt-0.5' : 'text-sm text-rose-800 dark:text-rose-200')}>
          {resolvedMessage}
        </div>
      </div>
      {onRetry && (
        <ActionButton variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </ActionButton>
      )}
    </div>
  )
}

export function FieldError({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="text-[11px] text-rose-600 dark:text-rose-400 font-medium mt-1">
      {message}
    </p>
  )
}

export function useClickOutside<T extends HTMLElement>(cb: () => void) {
  const ref = useRef<T>(null)
  const cbRef = useRef(cb)
  cbRef.current = cb
  useEffect(() => { const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) cbRef.current() }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h) }, [])
  return ref
}
export function Dropdown({ label, items, className = 'btn violet', align = 'right', icon }: { label: ReactNode; items: { label: ReactNode; onClick?: () => void; to?: string; danger?: boolean; disabled?: boolean; divider?: boolean }[]; className?: string; align?: 'left' | 'right'; icon?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useClickOutside<HTMLDivElement>(() => setOpen(false))
  return (
    <div className="relative inline-block" ref={ref}>
      <button className={className} onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}>{icon}{label}<ChevronDown size={14} /></button>
      {open && <div role="menu" className={cls('absolute z-50 mt-1 min-w-[220px] bg-card border border-line rounded-xl shadow-xl py-1 fade-in', align === 'right' ? 'right-0' : 'left-0')}>
        {items.map((it, i) => it.divider ? <div key={i} className="h-px bg-line my-1" /> : (
          <button key={i} role="menuitem" disabled={it.disabled} className={cls('w-full text-start px-3 py-2 text-[13.5px] hover:bg-hover disabled:opacity-40 cursor-pointer bg-transparent border-0 flex items-center gap-2', it.danger ? 'text-signal' : 'text-ink')}
            onClick={() => {
              setOpen(false)
              if (it.to) {
                const safe = safeExternalUrl(it.to)
                if (safe) location.assign(safe)
              } else {
                it.onClick?.()
              }
            }}>{it.label}</button>))}
      </div>}
    </div>
  )
}

export function Pagination({ page, pageSize, total, onPage, onSize }: { page: number; pageSize: number; total: number; onPage: (p: number) => void; onSize?: (s: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize)), from = total ? (page - 1) * pageSize + 1 : 0, to = Math.min(total, page * pageSize)
  return (
    <div className="flex items-center gap-3 px-3 py-2 text-[13px] text-muted border-t border-line flex-wrap">
      <span>{from}–{to} of {total.toLocaleString()}</span><div className="flex-1" />
      {onSize && <select className="select" style={{ width: 124, minHeight: 30 }} value={pageSize} onChange={e => onSize(Number(e.target.value))}>{[25, 50, 100, 250].map(n => <option key={n} value={n}>{n} / pg</option>)}</select>}
      <button className="btn outline sm icon" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft /></button>
      <span>Page {page} / {pages}</span>
      <button className="btn outline sm icon" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight /></button>
    </div>
  )
}

export function Panel({ title, color = '#122535', tools, children, className, bodyClass = '', collapsible = true }: { title: ReactNode; color?: string; tools?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; collapsible?: boolean }) {
  const [open, setOpen] = useState(true)
  return (
    <section className={cls('panel bwos-card rounded-2xl', className)}>
      <div className="panel-head" style={{ '--panel-accent': color } as CSSProperties}><span>{title}</span><div className="tools">{tools}{collapsible && <button onClick={() => setOpen(o => !o)} aria-label={open ? 'Collapse' : 'Expand'} title={open ? 'Collapse' : 'Expand'}><ChevronDown size={16} style={{ transform: open ? '' : 'rotate(-90deg)', transition: 'transform .2s' }} /></button>}</div></div>
      {open && <div className={bodyClass}>{children}</div>}
    </section>
  )
}

export function Tabs({ tabs, value, onChange, variant = 'bar' }: { tabs: { key: string; label: ReactNode; count?: number }[]; value: string; onChange: (k: string) => void; variant?: 'bar' | 'sub' }) {
  return <div className={variant === 'bar' ? 'tabs' : 'subtabs'} role="tablist">{tabs.map(t => <button key={t.key} role="tab" aria-selected={value === t.key} className={value === t.key ? 'active' : ''} onClick={() => onChange(t.key)}>{t.label}{t.count !== undefined && <span className="ml-1.5 opacity-80">({t.count})</span>}</button>)}</div>
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  breadcrumbs,
  actions,
  badge,
  back,
  icon,
}: {
  eyebrow?: string
  title: ReactNode
  subtitle?: ReactNode
  breadcrumbs?: Array<{ label: string; to?: string }>
  actions?: ReactNode
  badge?: ReactNode
  back?: ReactNode
  icon?: ReactNode
}) {
  return (
    <header className="bwos-module-head page-header">
      <div className="min-w-0 flex-1 flex items-start gap-3">
        {back}
        {icon && (
          <div
            className="swk-hdr-icon hidden sm:grid size-10 shrink-0 place-items-center rounded-xl border border-[#35aded]/45 text-[#e7f5fe] shadow-[inset_0_1px_0_rgba(178,221,250,0.28),0_8px_18px_-10px_rgba(18,37,53,0.55)]"
            style={{
              background: 'linear-gradient(145deg, #0a7cbc 0%, #0a74b0 58%, #0a74b0 100%)',
            }}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          {breadcrumbs && breadcrumbs.length > 0 && (
            <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--bwos-muted,#445461)] mb-1.5">
              {breadcrumbs.map((b, idx) => (
                <React.Fragment key={`${b.label}-${idx}`}>
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 opacity-60" />}
                  {b.to ? (
                    <Link to={b.to} className="hover:text-[var(--bw-primary,#0a7cbc)] transition-colors">
                      {b.label}
                    </Link>
                  ) : (
                    <span className="font-medium text-[var(--bwos-ink,#0a74b0)]">{b.label}</span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          )}
          {eyebrow && <div className="bwos-eyebrow">{eyebrow}</div>}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="bwos-module-title break-words">{title}</h1>
            {badge}
          </div>
          {subtitle && (
            <div className="text-sm text-[var(--bwos-muted,#445461)] mt-1 max-w-3xl leading-relaxed">{subtitle}</div>
          )}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">{actions}</div>}
    </header>
  )
}

export function SectionCard({
  title,
  subtitle,
  actions,
  children,
  className = '',
  noPad = false,
  testId,
}: {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  noPad?: boolean
  testId?: string
}) {
  return (
    <section
      data-testid={testId}
      className={cls(
        'bwos-card rounded-2xl bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#d4e4ee)] shadow-sm',
        className,
      )}
    >
      {(title || actions || subtitle) && (
        <div className="px-4 py-3.5 md:px-5 border-b border-[var(--bwos-border,#d4e4ee)] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm md:text-base font-semibold text-[var(--bwos-ink,#0a74b0)] leading-snug m-0">
                {title}
              </h2>
            )}
            {subtitle && <div className="text-xs text-[var(--bwos-muted,#445461)] mt-0.5">{subtitle}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={noPad ? '' : 'p-4 md:p-5'}>{children}</div>
    </section>
  )
}

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone = 'navy',
  to,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: 'emerald' | 'sapphire' | 'gold' | 'navy' | 'amber' | 'crimson'
  to?: string
}) {
  const toneBorder: Record<string, string> = {
    emerald: 'border-l-[#059669]',
    sapphire: 'border-l-[#0a7cbc] dark:border-l-[#4ab1ed]',
    gold: 'border-l-[#35aded]',
    navy: 'border-l-[#0a74b0] dark:border-l-[#4ab1ed]',
    amber: 'border-l-amber-500',
    crimson: 'border-l-rose-600',
  }
  const body = (
    <div
      className={cls(
        'bwos-kpi bwos-card rounded-xl bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#d4e4ee)] border-l-4 p-4 shadow-xs transition-all',
        toneBorder[tone] || toneBorder.navy,
        to && 'hover:shadow-md hover:-translate-y-0.5 cursor-pointer',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--bwos-muted,#445461)]">
          {label}
        </div>
        {icon && <div className="text-[var(--bw-primary,#0a7cbc)] dark:text-[#4ab1ed] opacity-85">{icon}</div>}
      </div>
      <div className="mt-1.5 text-xl md:text-2xl font-bold tracking-tight text-[var(--bwos-ink,#0a74b0)] font-mono-num">
        {value}
      </div>
      {hint && <div className="mt-1 text-xs text-[var(--bwos-muted,#445461)] truncate">{hint}</div>}
    </div>
  )
  return to ? <Link to={to} className="block no-underline">{body}</Link> : body
}

export function Kpi({ label, value, hint, tone, onClick, className }: { className?: string; label: string; value: ReactNode; hint?: ReactNode; tone?: 'red' | 'amber' | 'green'; onClick?: () => void }) {
  const accent = tone === 'red' ? '#b91c1c' : tone === 'amber' ? '#d97706' : tone === 'green' ? '#059669' : '#0a7cbc'
  return (
    <div
      className={cls('card kpi bwos-card bw-metric-tile rounded-xl', className, onClick && 'cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition-all')}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={e => { if (onClick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick() } }}
      onClick={onClick}
      style={{ borderLeft: `4px solid ${accent}` }}
    >
      <div className="l text-[10.5px] font-bold uppercase tracking-[0.1em]">{label}</div>
      <div className="v font-display font-mono-num">{value}</div>
      {hint && <div className="text-xs text-muted mt-0.5 truncate">{hint}</div>}
    </div>
  )
}

export function StatusBadge({ status, label }: { status: unknown; label?: string }) {
  const raw = String(status ?? '').trim()
  const tone = statusTone(raw)
  const pillStyle: Record<string, string> = {
    green: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    blue: 'bg-[#0a7cbc]/10 text-[#096ca3] dark:bg-[#4ab1ed]/18 dark:text-[#b9dcf2] border-[#0a7cbc]/25 dark:border-[#4ab1ed]/35',
    amber: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
    red: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
    teal: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
    violet: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
    grey: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-400/25',
  }
  return (
    <span
      className={cls(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap',
        pillStyle[tone] || pillStyle.grey,
      )}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />
      {label || raw || '—'}
    </span>
  )
}

export function ActionButton({
  children,
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'gold' | 'chrome' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
  icon?: ReactNode
}) {
  const variantCls: Record<string, string> = {
    primary: 'bg-[#0a7cbc] hover:bg-[#0a74b0] text-white border-transparent shadow-xs',
    gold: 'bg-[#35aded] hover:bg-[#19a2eb] text-[#122535] border-transparent font-semibold shadow-xs',
    chrome: 'bg-[#35aded] hover:bg-[#19a2eb] text-[#122535] border-transparent font-semibold shadow-xs',
    secondary:
      'bg-[var(--bwos-surface,#FFFFFF)] hover:bg-[var(--bwos-surface-2,#e5f0f7)] text-[var(--bwos-ink,#0a74b0)] border-[var(--bwos-border,#d4e4ee)]',
    ghost:
      'bg-transparent hover:bg-[var(--bwos-surface-2,rgba(18,37,53,0.06))] text-[var(--bwos-ink,#0a74b0)] border-transparent',
    danger: 'bg-rose-600 hover:bg-rose-700 text-white border-transparent shadow-xs',
  }
  const sizeCls: Record<string, string> = {
    sm: 'min-h-8 py-1 px-2.5 text-xs rounded-lg',
    md: 'min-h-9 py-1.5 px-3.5 text-xs md:text-sm rounded-xl',
    lg: 'min-h-11 py-2 px-5 text-sm rounded-xl',
  }
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cls(
        'inline-flex items-center justify-center gap-1.5 font-medium border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed max-w-full sm:whitespace-nowrap',
        variantCls[variant] || variantCls.secondary,
        sizeCls[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : icon}
      {children}
    </button>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2">
      {icon && (
        <div className="w-11 h-11 rounded-2xl bg-[var(--bwos-surface-2,#e5f0f7)] text-[var(--bw-primary,#0a7cbc)] dark:text-[#4ab1ed] flex items-center justify-center mb-1">
          {icon}
        </div>
      )}
      <div className="text-sm font-semibold text-[var(--bwos-ink,#0a74b0)]">{title}</div>
      {description && <p className="text-xs text-[var(--bwos-muted,#445461)] max-w-md m-0">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 animate-pulse" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 rounded-xl bg-[var(--bwos-surface-2,rgba(18,37,53,0.06))]" />
      ))}
    </div>
  )
}

export function TabsBar<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Array<{ id: T; label: string; count?: number; testId?: string }>
  value: T
  onChange: (next: T) => void
}) {
  const railId = useId()
  return (
    <div
      role="tablist"
      className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[var(--bwos-surface-2,#e5f0f7)] border border-[var(--bwos-border,#d4e4ee)]"
    >
      {tabs.map((tab) => {
        const active = tab.id === value
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active}
            type="button"
            data-testid={tab.testId}
            onClick={() => onChange(tab.id)}
            className={cls(
              'relative px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 bg-transparent border-0',
              active
                ? 'text-[var(--bwos-ink,#0a74b0)]'
                : 'text-[var(--bwos-muted,#445461)] hover:text-[var(--bwos-ink,#0a74b0)]',
            )}
          >
            {active && (
              <motion.span
                layoutId={`swk-tabs-pill-${railId}`}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 rounded-lg bg-[var(--bwos-surface,#FFFFFF)] shadow-xs border border-[var(--bwos-border,#d4e4ee)]"
                aria-hidden="true"
              >
                <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[#0a7cbc] to-[#35aded]" />
              </motion.span>
            )}
            <span className="relative z-10">{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span className="relative z-10 font-mono-num px-1.5 py-0.5 rounded-full text-[10px] bg-[#0a7cbc]/12 text-[#096ca3] dark:bg-[#4ab1ed]/20 dark:text-[#b9dcf2]">
                {tab.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  maxWidth?: string
}) {
  if (!open) return null
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-5 bg-slate-950/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-2xl bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#d4e4ee)] shadow-2xl overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-[var(--bwos-border,#d4e4ee)] flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--bwos-ink,#0a74b0)] m-0">{title}</h3>
            {subtitle && <p className="text-xs text-[var(--bwos-muted,#445461)] mt-0.5 mb-0">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bwos-surface-2,#e5f0f7)] text-[var(--bwos-muted,#445461)] bg-transparent border-0 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-[var(--bwos-border,#d4e4ee)] bg-[var(--bwos-surface-2,#f5fafe)] flex flex-wrap justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

export function CorporateFooterBar({ compact = false }: { compact?: boolean }) {
  return (
    <footer className="mt-8 pt-4 border-t border-[var(--bwos-border,#d4e4ee)] text-[11px] text-[var(--bwos-muted,#445461)] flex flex-col gap-1 md:flex-row md:items-center md:justify-between no-print">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold text-[var(--bwos-ink,#0a74b0)]">{SWK_COMPANY_NAME}</span>
        <span>RERA ORN {SWK_RERA_ORN}</span>
        <span>DET Licence #{SWK_TRADE_LICENSE}</span>
        {!compact && <span>{SWK_COMPANY_ADDRESS}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>{SWK_COMPANY_PHONE}</span>
        <span>{SWK_COMPANY_EMAIL}</span>
        <span>{SWK_COMPANY_PRIMARY_WEBSITE}</span>
      </div>
    </footer>
  )
}
