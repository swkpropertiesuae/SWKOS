import path from 'node:path'
import type { FastifyRequest } from 'fastify'
import { config } from '../config'
import { can } from '../engine'
import { bad,forbidden,HttpError } from '../util'
import type { Action } from '../../shared/types'
import type { Filter,ListParams } from '../engine'

/**
 * Module permission check for custom endpoints. Customer-portal users hold a few module permissions (for example finance → view) so that the generic,
 * company-scoped record API works for them; they must never reach company-wide endpoints (bank balances, rate cards, open items of other customers).
 * An endpoint that is safe for portal users, because it scopes by the signed-in customer itself, opts in with `{ portal: true }`.
 */
export function need(req: FastifyRequest, module: string, action: Action = 'view', opts: { portal?: boolean } = {}) {
  if (req.user?.party_id && !opts.portal) throw forbidden('This area is for company staff')
  if (!can(req.user, module, action)) throw forbidden(`You do not have ${action} access to ${module}`)
}
export function idOf(v: unknown): number {
  const n = Number(v)
  if (!Number.isInteger(n) || n <= 0) throw bad('Invalid id')
  return n
}
export function parseListParams(query: Record<string, any>): ListParams {
  let filters: Filter[] = []
  if (query.filters) { try { const f = JSON.parse(String(query.filters)); if (Array.isArray(f)) filters = f.filter(x => x && typeof x.field === 'string') } catch { throw bad('Invalid filters') } }
  return {
    q: query.q ? String(query.q) : undefined, page: query.page ? Number(query.page) : undefined, pageSize: query.pageSize ? Number(query.pageSize) : undefined,
    sort: query.sort ? String(query.sort) : undefined, dir: query.dir ? String(query.dir) : undefined, filters,
    ids: query.ids ? String(query.ids).split(',').map(Number).filter(n => Number.isInteger(n) && n > 0) : undefined,
  }
}
export const body = <T = Record<string, any>>(req: FastifyRequest): T => ((req.body ?? {}) as T)

const SIMPLE_EMAIL_RE = /^[^\s@<>()[\]\\,;:"\r\n]+@[^\s@<>()[\]\\,;:"\r\n]+\.[^\s@<>()[\]\\,;:"\r\n]{2,}$/

/** Strict HTTP/HTTPS URL check (blocks javascript:, data:, vbscript:, file:, etc.). */
export function isSafeHttpUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false
  const s = raw.trim()
  if (!s || /[\r\n\0]/.test(s)) return false
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export function assertSafeHttpUrl(raw: unknown, label = 'URL'): string {
  const s = String(raw ?? '').trim()
  if (!isSafeHttpUrl(s)) throw bad(`${label} must be a valid http:// or https:// URL`)
  return s
}

/** Allows safe http/https URLs or controlled internal media/API asset paths (never javascript:, data:, //host, or path traversal). */
export function isSafeMediaUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false
  const s = raw.trim()
  if (!s || /[\r\n\0]/.test(s)) return false
  if (isSafeHttpUrl(s)) return true
  if (/^\/(?:api\/files\/|api\/catalog-kit\/|media\/|img\/|uploads\/)/.test(s) && !s.includes('..') && !s.startsWith('//')) {
    return true
  }
  return false
}

export function assertSafeMediaUrl(raw: unknown, label = 'Media URL'): string {
  const s = String(raw ?? '').trim()
  if (!isSafeMediaUrl(s)) throw bad(`${label} must be a valid http(s) URL or internal media path`)
  return s
}

/** Rejects CR/LF/NUL characters to prevent SMTP/HTTP header injection. */
export function assertNoHeaderInjection(raw: unknown, label = 'Field'): string {
  const s = String(raw ?? '').trim()
  if (/[\r\n\0]/.test(s)) throw bad(`${label} contains invalid line-break characters`)
  return s
}

/** Validates a comma/semicolon-separated list of email recipients and strips header-injection characters. */
export function validateEmailRecipients(raw: unknown, maxCount = 10, label = 'Recipients'): string {
  const clean = assertNoHeaderInjection(raw, label)
  const list = clean.split(/[;,]/).map(x => x.trim()).filter(Boolean)
  if (!list.length) throw bad(`${label}: enter at least one valid email address`)
  if (list.length > maxCount) throw bad(`${label}: maximum ${maxCount} recipients allowed per request`)
  for (const addr of list) {
    if (addr.length > 160 || !SIMPLE_EMAIL_RE.test(addr)) {
      throw bad(`${label}: invalid email address "${addr.slice(0, 80)}"`)
    }
  }
  return [...new Set(list)].join(', ')
}

/**
 * Returns the configured public base URL (PUBLIC_URL).
 * Never derives callback/signing/feed links from untrusted Host / X-Forwarded-Host headers.
 * In non-production dev/test environments, falls back to local loopback when PUBLIC_URL is unset.
 */
export function safePublicBaseUrl(): string {
  const configured = String(config.baseUrl || '').trim().replace(/\/+$/, '')
  if (configured) return configured
  if (!config.isProd) return `http://127.0.0.1:${config.port}`
  throw new HttpError(503, 'PUBLIC_URL must be configured in production before generating external links')
}

export function escapeLike(raw: string): string {
  return String(raw ?? '').replace(/[\\%_]/g, c => '\\' + c)
}

/** Inspects actual binary magic bytes for supported profile/inline images (PNG, JPEG, WebP). */
export function detectSafeImageMagic(buf: Buffer): { ext: '.png' | '.jpg' | '.webp'; mime: string } | null {
  if (!buf || buf.length < 12) return null
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' }
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' }
  }
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return { ext: '.webp', mime: 'image/webp' }
  }
  return null
}

/** Verifies magic bytes of uploaded file headers against claimed extension and blocks executables / active HTML/SVG payloads. */
/** A file name as the person sees it: phones send it percent-encoded ("My%20file.pdf"). Letters of any language stay. */
export function uploadName(raw: unknown, fallback: string): string {
  let name = String(raw || '')
  try { name = decodeURIComponent(name) } catch { /* a real % in the name */ }
  const clean = path.basename(name.replace(/\\/g, '/')).replace(/[^\p{L}\p{M}\p{N}.\-() _]+/gu, '_').replace(/^\.+/, '')
  const ext = path.extname(clean)
  return (clean.length > 140 ? clean.slice(0, 140 - ext.length) + ext : clean) || fallback
}

export function verifyMagicHeaderBytes(buf: Buffer, extRaw: string): void {
  const ext = String(extRaw || '').replace(/^\./, '').toLowerCase()
  const n = buf.length
  if (n >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) throw bad('Executable binary files (PE/MZ) are not allowed')
  if (n >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) throw bad('Executable binary files (ELF) are not allowed')
  if (
    n >= 4 &&
    ((buf[0] === 0xcf && buf[1] === 0xfa && buf[2] === 0xed && buf[3] === 0xfe) ||
      (buf[0] === 0xfe && buf[1] === 0xed && buf[2] === 0xfa && buf[3] === 0xcf))
  ) {
    throw bad('Executable binary files (Mach-O) are not allowed')
  }
  // Phones and WhatsApp often save a WebP, HEIC or PNG picture as .jpg: any real picture is fine under any picture name.
  const picture =
    (n >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ||
    (n >= 8 && buf.readUInt32BE(0) === 0x89504e47) ||
    (n >= 6 && buf.toString('latin1', 0, 4) === 'GIF8') ||
    (n >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') ||
    (n >= 12 && buf.toString('latin1', 4, 8) === 'ftyp' && /^(avif|avis|heic|heix|heif|mif1|msf1)$/.test(buf.toString('latin1', 8, 12)))
  if (picture && ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return
  if (ext === 'png' && !(n >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)) {
    throw bad('Invalid PNG file header')
  }
  if ((ext === 'jpg' || ext === 'jpeg') && !(n >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) {
    throw bad('Invalid JPEG file header')
  }
  if (ext === 'gif' && !(n >= 6 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38)) {
    throw bad('Invalid GIF file header')
  }
  if (
    ext === 'webp' &&
    !(n >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50)
  ) {
    throw bad('Invalid WebP file header')
  }
  if (ext === 'pdf' && !buf.subarray(0, 1024).includes('%PDF-')) {
    throw bad('Invalid PDF file header')
  }
  if (['xlsx', 'docx', 'pptx', 'zip'].includes(ext) && !(n >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07))) {
    throw bad(`Invalid ${ext.toUpperCase()} file header`)
  }
  // Reject disguised HTML/SVG/script content on non-plain-text uploads
  if (!['txt', 'csv'].includes(ext) && n > 0) {
    const head = buf.subarray(0, Math.min(n, 512)).toString('utf8').trimStart().toLowerCase()
    if (/^(?:<!doctype\s+html|<html\b|<svg\b|<script\b|<\?xml[^>]*>\s*<svg\b)/.test(head)) {
      throw bad('Active HTML/SVG markup is not permitted in this upload')
    }
  }
}

