/**
 * Shared helpers for the brokerage modules (Pipeline, Agents, RERA Centre, Owner 360).
 * Owned by these four pages only — keeps data loading, date maths and the drawer consistent.
 */
import { useEffect,useRef,type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence,motion } from 'motion/react'
import { FlaskConical,X } from 'lucide-react'
import { get } from '../../../lib/api'
import { CHART } from '../../../swk/ui'
import { StaffPhoto } from '../../../components/ui/staff-photo'

export type Row = Record<string, any> & { id: number; _labels?: Record<string, string>; _title?: string }

/** Loads every row of an entity (pageSize 500). Exposes API errors via React Query `error`. */
export function useRows(entity: string, enabled = true) {
  return useQuery({
    queryKey: ['swk-rows', entity],
    enabled,
    retry: false,
    staleTime: 30_000,
    queryFn: async () => {
      const r = await get<{ rows: Row[] }>(`/api/e/${entity}`, { pageSize: 500 })
      return r?.rows ?? []
    },
  })
}

export const DAY = 864e5
export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }
export const toDate = (v: any): Date | null => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d }
export const daysUntil = (v: any) => { const d = toDate(v); return d ? Math.round((d.getTime() - today().getTime()) / DAY) : null }
export const daysSince = (v: any) => { const d = toDate(v); return d ? Math.max(0, Math.round((today().getTime() - d.getTime()) / DAY)) : null }
export const addDays = (n: number) => {
  const d = new Date(today().getTime() + n * DAY)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const fmtD = (v: any) => { const d = toDate(v); return d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—' }
export const fmtShort = (v: any) => { const d = toDate(v); return d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—' }

/** "AGT0001 - Ahmed Al Mansoori" → "Ahmed Al Mansoori" */
export const cleanLabel = (s?: string | null) => (s ?? '').replace(/^[A-Z]{2,5}[-\d]*\d+\s*[-–]\s*/, '').trim()
export const initials = (s?: string | null) => cleanLabel(s).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?'
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) }
export const colorFor = (s: string) => CHART[hash(s) % 6]

/** Deterministic PRNG so sample data is stable between renders. */
export function seeded(seed: number) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

export function Avatar({ name, email, size = 30, ring }: { name?: string | null; email?: string | null; size?: number; ring?: string }) {
  const n = cleanLabel(name) || 'Unassigned'
  return (
    <span title={n} aria-label={n} className="inline-grid place-items-center overflow-hidden rounded-full font-semibold text-white flex-none select-none"
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(140deg, ${colorFor(n)}, #0a74b0)`, boxShadow: ring ? `0 0 0 2px #fff, 0 0 0 4px ${ring}` : '0 0 0 2px #fff' }}>
      <StaffPhoto email={email} name={n} className="size-full object-cover object-top" fallback={initials(n)} />
    </span>
  )
}

export function SamplePill({ title = 'Indicative sample data — not from the database' }: { title?: string }) {
  return <span title={title} className="swk-pill swk-pill-champ" style={{ height: 20, fontSize: 10.5 }}><FlaskConical size={11} />Sample</span>
}

/** Accessible slide-in side drawer (portaled to body). */
export function Drawer({ open, onClose, title, subtitle, children, width = 460 }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    const t = window.setTimeout(() => ref.current?.focus(), 50)
    return () => { window.removeEventListener('keydown', h); clearTimeout(t) }
  }, [open, onClose])
  const node = (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[185]" role="dialog" aria-modal="true">
          <motion.div className="absolute inset-0" style={{ background: 'rgba(22,43,61,.38)', backdropFilter: 'blur(10px) saturate(140%)' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside ref={ref} tabIndex={-1} className="absolute right-0 top-0 bottom-0 flex flex-col outline-none"
            style={{ width: `min(${width}px, 100vw)`, background: 'var(--glass-bg-elevated, rgba(255,255,255,0.94))', backdropFilter: 'blur(24px) saturate(180%)', borderLeft: '1px solid var(--glass-border, rgba(22,43,61,0.1))', boxShadow: '-24px 0 60px -24px rgba(22,43,61,.28)' }}
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 340, damping: 34 }}>
            <header className="flex items-start justify-between gap-3 px-5 pt-5 pb-4" style={{ borderBottom: '1px solid var(--line, #dfe9ef)' }}>
              <div className="min-w-0"><div className="font-display font-semibold text-[19px] leading-tight" style={{ color: 'var(--ink, #0a74b0)' }}>{title}</div>{subtitle && <div className="text-[12.5px] mt-1" style={{ color: 'var(--muted, #5b676e)' }}>{subtitle}</div>}</div>
              <button className="swk-btn swk-btn-ghost" style={{ width: 38, height: 38, padding: 0, borderRadius: 999 }} onClick={onClose} aria-label="Close panel"><X size={16} /></button>
            </header>
            <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
  return typeof document !== 'undefined' ? createPortal(node, document.body) : node
}

export function SearchBox({ value, onChange, placeholder = 'Search…', label = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string }) {
  return (
    <label className="swk-field-box" style={{ height: 40, minWidth: 200 }}>
      <span className="sr-only">{label}</span>
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={label} style={{ fontSize: 13.5 }} />
    </label>
  )
}

export const INK = '#0a74b0', MUTED = '#5b676e'
