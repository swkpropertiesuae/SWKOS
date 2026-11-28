import { getDef,insertRow,SYSTEM_CTX } from '../engine';
import { nowLocal } from '../util';
import { inDemo } from '../db';
import { readBoundedText, safeFetch } from '../lib/net-guard';

const DEFAULT_MAX_HTTP_BYTES = 2 * 1024 * 1024

function scrubLogText(raw: string): string {
  return String(raw || '')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/\benc:v1:[A-Za-z0-9+/=]{12,}/g, '[REDACTED]')
    .replace(/\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|re_[A-Za-z0-9_]{16,}|AIza[0-9A-Za-z_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g, '[REDACTED]')
}

export function logIntegration(provider: string, action: string, ok: boolean, summary: string, detail?: unknown, link?: { entity: string; id: number }) {
  try {
    const cleanSummary = scrubLogText(summary).slice(0, 300)
    const rawDetail = detail === undefined ? null : (typeof detail === 'string' ? detail : JSON.stringify(detail, null, 2))
    insertRow(getDef('integration_logs'), {
      at: nowLocal(), provider, action, ok, summary: cleanSummary, detail: rawDetail === null ? null : scrubLogText(rawDetail).slice(0, 8000),
      link_entity: link?.entity ?? null, link_id: link?.id ?? null,
    }, SYSTEM_CTX)
  } catch { /* logging must never break the caller */ }
}

/** SSRF-protected fetch with timeout, no redirects, bounded response size, and JSON/text handling. */
export async function http(
  url: string,
  init: Omit<RequestInit, 'redirect'> & { timeoutMs?: number; maxBytes?: number; allowedHostSuffixes?: string[]; label?: string } = {},
): Promise<{ ok: boolean; status: number; data: any; text: string }> {
  if (inDemo()) throw new Error('External connections are disabled in the demo workspace')
  const { timeoutMs = 20000, maxBytes = DEFAULT_MAX_HTTP_BYTES, allowedHostSuffixes, label, ...rest } = init
  const r = await safeFetch(url, {
    ...rest,
    timeoutMs,
    maxRedirects: 0,
    allowHttpInDev: false,
    allowedHostSuffixes,
    label: label ?? 'Integration request',
  })
  const text = await readBoundedText(r, maxBytes)
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  return { ok: r.ok, status: r.status, data, text }
}
