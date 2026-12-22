import { showDates } from '@shared/dates'
import { deliverBlob } from './previewGate'
/** 2026-10-12 → 12/10/2026. The one date style of the system (src/shared/dates.ts). */
export function fmtDate(v?: string | null): string {
  if (!v) return ''
  return /^\d{4}-\d{2}-\d{2}/.test(v) ? showDates(v.slice(0, 10)) : v
}
/** 2026-10-02T14:27 → 02/10/2026 02:27 PM (wall time as stored) */
export function fmtDateTime(v?: string | null): string {
  if (!v) return ''
  const m = /^\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})/.exec(v)
  if (!m) return fmtDate(v)
  const h = Number(m[1])
  return `${fmtDate(v)} ${String(h % 12 || 12).padStart(2, '0')}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`
}
export function fmtIsoStamp(v?: string | null): string { // UTC ISO from the server → local readable
  if (!v) return ''
  const d = new Date(v); if (isNaN(+d)) return v
  return d.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '')
}
export const fmtMoney = (n: number | null | undefined, dp = 2) => (n === null || n === undefined || n === ('' as any) ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }))
/** Rate of exchange: at least 3 and at most 6 decimals, so 3.685 is never shown as 3.69. */
export const fmtRoe = (n: number | null | undefined) => (n === null || n === undefined || n === ('' as any) ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 6 }))
export const fmtNum = (n: number | null | undefined, dp = 2) => (n === null || n === undefined ? '' : Number(n).toLocaleString('en-US', { maximumFractionDigits: dp }))
export const fmtCompact = (n: number) => Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n))
export const todayIso = () => new Date().toLocaleDateString('sv-SE')
export const nowIsoLocal = () => new Date().toLocaleString('sv-SE').slice(0, 16).replace(' ', 'T')
export const cls = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')
export function download(blob: Blob, name: string) { deliverBlob(blob, name) }

const CTRL_CHARS_RE = /[\u0000-\u001f\u007f]/

/**
 * Validates an external/link URL for safe use in `<a href>`, `window.open`, or `location.assign`.
 * Allows ONLY `https:`, `http:`, `mailto:`, `tel:`, or safe same-origin relative paths `/...` (not `//...`).
 * Rejects `javascript:`, `data:`, `vbscript:`, protocol-relative URLs, and control characters.
 */
export function safeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  if (!s || CTRL_CHARS_RE.test(s)) return null
  if (s.startsWith('/')) {
    if (s.startsWith('//') || s.startsWith('/\\')) return null
    return s
  }
  try {
    const u = new URL(s)
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:' || u.protocol === 'tel:') {
      return u.href
    }
    return null
  } catch {
    return null
  }
}

/** Validates an in-app relative route path for React Router `<Link to>` / `navigate()`. */
export function safeInternalPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  if (!s || CTRL_CHARS_RE.test(s)) return null
  if (!s.startsWith('/') || s.startsWith('//') || s.startsWith('/\\')) return null
  return s
}
