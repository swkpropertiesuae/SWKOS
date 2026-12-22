import { deliverBlob, saveBlobNow } from './previewGate'
import { useEffect, useRef, useState } from 'react'
import { getApiBaseUrl, getMobileSessionToken, isNativeMobile, resolveApiUrl } from './mobileBridge'
import { OFFLINE_MESSAGE, errorMessageFor, friendlyStatusMessage } from '@shared/http-messages'

export class ApiError extends Error {
  status: number; details?: any
  /** Field name → plain sentence, when the server checked a form and found problems. */
  fields?: Record<string, string>
  constructor(status: number, message: string, details?: any, fields?: Record<string, string>) { super(message); this.status = status; this.details = details; this.fields = fields }
}

export { getApiBaseUrl, resolveApiUrl }

export { OFFLINE_MESSAGE, errorMessageFor, friendlyStatusMessage }

function parseErrorBody(text: string): unknown {
  if (!text) return null
  try { return JSON.parse(text) } catch { return null }
}

/** fetch() that turns "Failed to fetch" into a sentence people understand; a cancelled request is passed on untouched. */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e
    throw new ApiError(0, OFFLINE_MESSAGE)
  }
}

export function getFetchCredentials(): RequestCredentials {
  if (isNativeMobile()) return 'omit'
  return getApiBaseUrl() ? 'include' : 'same-origin'
}

export function buildClientHeaders(extra?: Record<string, string>, opts?: { forceWeb?: boolean }): Record<string, string> {
  const mobileTok = opts?.forceWeb ? null : getMobileSessionToken()
  const useMobile = !opts?.forceWeb && (isNativeMobile() || Boolean(mobileTok))
  const headers: Record<string, string> = {
    'x-swk-client': useMobile ? 'mobile' : 'web',
  }
  if (mobileTok) {
    headers['x-swk-session'] = mobileTok
  }
  if (extra) {
    Object.assign(headers, extra)
  }
  return headers
}

async function rawApi<T = any>(method: string, path: string, body?: unknown, signal?: AbortSignal, extraHeaders?: Record<string, string>): Promise<T> {
  const forceWeb = path.startsWith('/api/auth/login') && !isNativeMobile()
  // Files go as they are: as JSON a FormData becomes "{}". The browser writes its content type itself.
  const isForm = body instanceof FormData
  const res = await apiFetch(resolveApiUrl(path), {
    method,
    signal,
    credentials: getFetchCredentials(),
    headers: buildClientHeaders({ ...(isForm ? {} : { 'content-type': 'application/json' }), ...(extraHeaders || {}) }, { forceWeb }),
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  })
  const text = await res.text()
  let data: any = null
  if (text) { try { data = JSON.parse(text) } catch { data = text } }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/verify-password')) {
      window.dispatchEvent(new Event('swk:unauthorized'))
    }
    const fields = data && typeof data === 'object' && data.fields && typeof data.fields === 'object' ? data.fields as Record<string, string> : undefined
    throw new ApiError(res.status, errorMessageFor(res.status, data), data?.details, fields)
  }
  return data as T
}
export const get = <T = any>(p: string, params?: Record<string, any>, signal?: AbortSignal) => {
  if (params) {
    const u = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
    const s = u.toString(); if (s) p += (p.includes('?') ? '&' : '?') + s
  }
  return rawApi<T>('GET', p, undefined, signal)
}
export const post = <T = any>(p: string, b?: unknown, extraHeaders?: Record<string, string>) => rawApi<T>('POST', p, b ?? {}, undefined, extraHeaders)
export const put = <T = any>(p: string, b?: unknown, extraHeaders?: Record<string, string>) => rawApi<T>('PUT', p, b ?? {}, undefined, extraHeaders)
export const patch = <T = any>(p: string, b?: unknown, extraHeaders?: Record<string, string>) => rawApi<T>('PATCH', p, b ?? {}, undefined, extraHeaders)
export const del = <T = any>(p: string, extraHeaders?: Record<string, string>) => rawApi<T>('DELETE', p, undefined, undefined, extraHeaders)

export const api = Object.assign(rawApi, { get, post, put, patch, del })

export async function upload(files: File[], fields: Record<string, string | number | undefined>, path = '/api/files') {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== '') fd.append(k, String(v))
  for (const f of files) fd.append('file', f)
  const res = await apiFetch(resolveApiUrl(path), {
    method: 'POST',
    body: fd,
    headers: buildClientHeaders(),
    credentials: getFetchCredentials(),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    window.dispatchEvent(new Event('swk:unauthorized'))
  }
  if (!res.ok) throw new ApiError(res.status, errorMessageFor(res.status, data))
  return data
}
/** Sends a file of any size in pieces and carries on from the same place after a dropped connection. */
export async function uploadInParts(path: string, file: File, chunk: number, onProgress: (share: number) => void) {
  for (let at = 0, tries = 0; at < file.size;) {
    try {
      const res = await apiFetch(resolveApiUrl(`${path}?at=${at}`), {
        method: 'PUT', body: file.slice(at, at + chunk), credentials: getFetchCredentials(), headers: buildClientHeaders({ 'content-type': 'application/octet-stream' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new ApiError(res.status, errorMessageFor(res.status, data))
      at = data.size
      tries = 0
      onProgress(at / file.size)
    } catch (e: any) {
      if (++tries > 5 || (e.status >= 400 && e.status < 500 && e.status !== 429)) throw e
      await new Promise(r => setTimeout(r, 1000 * 2 ** tries))
    }
  }
}

export function buildApiPath(path: string, params?: Record<string, any>): string {
  if (!params) return path
  const u = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      u.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
    }
  }
  const s = u.toString()
  return s ? `${path}${path.includes('?') ? '&' : '?'}${s}` : path
}

export function downloadUrl(path: string, params?: Record<string, any>) {
  return resolveApiUrl(buildApiPath(path, params))
}

export function needsAuthMediaFetch(): boolean {
  return Boolean(getApiBaseUrl() || getMobileSessionToken() || isNativeMobile())
}

function filenameFromDisposition(res: Response): string | null {
  const cd = res.headers.get('content-disposition') || ''
  const utf8 = cd.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1]
  if (utf8) {
    try {
      return decodeURIComponent(utf8)
    } catch {
      return utf8
    }
  }
  const plain = cd.match(/filename="?([^";]+)"?/i)?.[1]
  return plain || null
}

export async function fetchAuthBlob(
  path: string,
  signal?: AbortSignal,
  fallbackFilename?: string,
): Promise<{ blob: Blob; filename: string; contentType: string }> {
  const res = await apiFetch(resolveApiUrl(path), {
    signal,
    credentials: getFetchCredentials(),
    headers: buildClientHeaders(),
  })
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/verify-password')) {
      window.dispatchEvent(new Event('swk:unauthorized'))
    }
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, errorMessageFor(res.status, parseErrorBody(text)))
  }
  const blob = await res.blob()
  return {
    blob,
    filename: filenameFromDisposition(res) || fallbackFilename || 'download',
    contentType: res.headers.get('content-type') || blob.type || 'application/octet-stream',
  }
}

/** Generated files are reviewed first (Download / Hide / Delete) via the preview gate. */
function triggerBlobDownload(blob: Blob, filename: string): void {
  deliverBlob(blob, filename)
}

export async function downloadAuthFile(path: string, fallbackFilename?: string): Promise<void> {
  const { blob, filename } = await fetchAuthBlob(path, undefined, fallbackFilename)
  triggerBlobDownload(blob, filename)
}

export async function downloadAuthPostFile(
  path: string,
  body: unknown,
  fallbackFilename?: string,
): Promise<void> {
  const res = await apiFetch(resolveApiUrl(path), {
    method: 'POST',
    credentials: getFetchCredentials(),
    headers: buildClientHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify(body ?? {}),
  })
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/login')) {
      window.dispatchEvent(new Event('swk:unauthorized'))
    }
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, errorMessageFor(res.status, parseErrorBody(text)))
  }
  const blob = await res.blob()
  const filename = filenameFromDisposition(res) || fallbackFilename || 'download'
  triggerBlobDownload(blob, filename)
}

const SAFE_INLINE_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
])

const UNSAFE_INLINE_EXT_RE = /\.(html?|xhtml|svg|xml|mhtml|js|mjs|cjs)$/i

function assertSafeApiFilePath(path: string): string {
  const clean = String(path || '').trim()
  if (!clean.startsWith('/api/') || clean.startsWith('//') || clean.includes('..') || /[\u0000-\u001f\u007f]/.test(clean)) {
    throw new Error('Invalid file path')
  }
  return clean
}

export async function openAuthFile(path: string, fallbackFilename?: string): Promise<void> {
  const cleanPath = assertSafeApiFilePath(path)
  const { blob, filename, contentType } = await fetchAuthBlob(cleanPath, undefined, fallbackFilename || 'document')
  const mime = (contentType || blob.type || '').split(';')[0]!.trim().toLowerCase()
  const safeInline = SAFE_INLINE_MIMES.has(mime) && !UNSAFE_INLINE_EXT_RE.test(filename)
  if (!safeInline) {
    saveBlobNow(new Blob([blob], { type: 'application/octet-stream' }), filename)
    return
  }
  const safeBlob = new Blob([blob], { type: mime })
  const url = URL.createObjectURL(safeBlob)
  const win = window.open(url, '_blank', 'noopener,noreferrer')
  if (!win) {
    URL.revokeObjectURL(url)
    saveBlobNow(safeBlob, filename)
  } else {
    window.setTimeout(() => URL.revokeObjectURL(url), 120_000)
  }
}

export function useAuthObjectUrl(path: string | null | undefined, onError?: () => void): string | undefined {
  const remoteApiMedia = Boolean(path && path.startsWith('/api/') && needsAuthMediaFetch())
  const [objectUrl, setObjectUrl] = useState<string | undefined>(undefined)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  useEffect(() => {
    if (!path || !remoteApiMedia) {
      setObjectUrl(undefined)
      return
    }
    const ac = new AbortController()
    let created: string | null = null
    setObjectUrl(undefined)
    void fetchAuthBlob(path, ac.signal)
      .then(({ blob }) => {
        if (ac.signal.aborted) return
        if (!blob || blob.size === 0) {
          onErrorRef.current?.()
          return
        }
        created = URL.createObjectURL(blob)
        setObjectUrl(created)
      })
      .catch(() => {
        if (!ac.signal.aborted) onErrorRef.current?.()
      })
    return () => {
      ac.abort()
      if (created) URL.revokeObjectURL(created)
    }
  }, [path, remoteApiMedia])

  if (!path) return undefined
  return remoteApiMedia ? objectUrl : path
}
