import sanitizeHtml from 'sanitize-html'
import { inDemo } from '../db'
import { assertSafeExternalUrl, readBoundedText, safeFetch } from '../lib/net-guard'
import { getSetting } from '../settings'
import { bad, HttpError } from '../util'

const MAX_SEARCH_RESPONSE_BYTES = 2 * 1024 * 1024

export type WebSearchProvider = 'duckduckgo' | 'tavily' | 'brave' | 'searxng'

export interface WebSearchResult {
  title: string
  url: string
  snippet: string
  source: string
}

export interface WebSearchResponse {
  provider: string
  results: WebSearchResult[]
}

export type WebSearchFetcher = (input: string, init?: RequestInit) => Promise<Response>

let customFetcherForTests: WebSearchFetcher | null = null

/** Injectable fetch hook for deterministic unit tests without external internet calls. */
export function setWebSearchFetcherForTests(fn: WebSearchFetcher | null): void {
  customFetcherForTests = fn
}

function isSafeCodePoint(n: number): boolean {
  return Number.isInteger(n) && n >= 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (m, code) => {
      const n = Number(code)
      if (!isSafeCodePoint(n)) return m
      if (n === 60 || n === 62) return ''
      return String.fromCodePoint(n)
    })
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => {
      const n = parseInt(hex, 16)
      if (!isSafeCodePoint(n)) return m
      if (n === 60 || n === 62) return ''
      return String.fromCodePoint(n)
    })
}

function sanitizePlainText(raw: unknown, maxLen = 400): string {
  const stripped = sanitizeHtml(String(raw ?? ''), {
    allowedTags: [],
    allowedAttributes: {},
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed', 'svg'],
  })
  return decodeBasicEntities(stripped).replace(/\s+/g, ' ').trim().slice(0, maxLen)
}

function normalizeHttpUrl(raw: unknown): string | null {
  let s = String(raw ?? '').trim()
  if (!s) return null
  if (s.startsWith('//')) s = 'https:' + s
  if (s.startsWith('/l/?')) s = 'https://duckduckgo.com' + s
  let parsed: URL
  try {
    parsed = new URL(s)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.username || parsed.password) return null
  const host = parsed.hostname.toLowerCase()
  if ((host === 'duckduckgo.com' || host.endsWith('.duckduckgo.com')) && parsed.pathname.startsWith('/l/')) {
    const target = parsed.searchParams.get('uddg')
    if (target) {
      try {
        const inner = new URL(target)
        if ((inner.protocol === 'http:' || inner.protocol === 'https:') && !inner.username && !inner.password) return inner.toString()
      } catch {
        return null
      }
    }
    return null
  }
  return parsed.toString()
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

async function fetchTextWithTimeout(
  url: string,
  init: Omit<RequestInit, 'redirect'> = {},
  timeoutMs = 8000,
): Promise<{ ok: boolean; status: number; text: string }> {
  if (customFetcherForTests) {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(new Error(`Web search timed out after ${timeoutMs}ms`)), timeoutMs)
    try {
      const res = await customFetcherForTests(url, { ...init, redirect: 'manual', signal: ctl.signal })
      const text = (await res.text()).slice(0, MAX_SEARCH_RESPONSE_BYTES)
      return { ok: res.ok, status: res.status, text }
    } finally {
      clearTimeout(timer)
    }
  }
  const res = await safeFetch(url, {
    ...init,
    timeoutMs,
    maxRedirects: 0,
    allowHttpInDev: false,
    label: 'Web search',
  })
  const text = await readBoundedText(res, MAX_SEARCH_RESPONSE_BYTES)
  return { ok: res.ok, status: res.status, text }
}

function parseJsonSafe(raw: string): any {
  try {
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function parseDuckDuckGoHtml(html: string, limit: number): WebSearchResult[] {
  const out: WebSearchResult[] = []
  const seen = new Set<string>()
  const anchorRe = /<a\b[^>]*class="[^"]*\b(?:result__a|result-link)\b[^"]*"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
  const anchors: { index: number; href: string; titleHtml: string }[] = []
  let m: RegExpExecArray | null
  while ((m = anchorRe.exec(html)) !== null) {
    anchors.push({ index: m.index, href: m[1] ?? '', titleHtml: m[2] ?? '' })
  }

  for (let i = 0; i < anchors.length && out.length < limit; i++) {
    const cur = anchors[i]!
    const nextIdx = anchors[i + 1]?.index ?? html.length
    const block = html.slice(cur.index, Math.min(nextIdx, cur.index + 4000))
    const url = normalizeHttpUrl(decodeBasicEntities(cur.href))
    if (!url || seen.has(url)) continue
    // Sponsored results point at DuckDuckGo's own ad redirect.
    if (hostnameOf(url).endsWith('duckduckgo.com')) continue
    const title = sanitizePlainText(cur.titleHtml, 200)
    if (!title) continue
    const snipMatch =
      /<[^>]*class="[^"]*\b(?:result__snippet|result-snippet)\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td|div|span|p)>/i.exec(
        block,
      )
    const snippet = sanitizePlainText(snipMatch?.[1] ?? '', 360)
    seen.add(url)
    out.push({
      title,
      url,
      snippet,
      source: hostnameOf(url) || 'duckduckgo',
    })
  }
  return out
}

async function searchDuckDuckGo(query: string, limit: number, timeoutMs: number): Promise<WebSearchResult[]> {
  const endpoint = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`
  const res = await fetchTextWithTimeout(
    endpoint,
    {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SWK-OS/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    },
    timeoutMs,
  )
  // 202 is DuckDuckGo's "too many searches" page, not an empty result.
  if (!res.ok || res.status === 202) throw new HttpError(502, `DuckDuckGo search returned HTTP ${res.status}`)
  return parseDuckDuckGoHtml(res.text, limit)
}

/** Search services with a free monthly allowance, largest first. Each needs its own key (Integrations, Admin only). */
const FREE_TIERS: {
  id: string
  label: string
  setting: string
  url: string
  headers: (key: string) => Record<string, string>
  body: (query: string, limit: number, sites: string[]) => unknown
  items: (data: any) => any
}[] = [
  {
    id: 'tavily', label: 'Tavily', setting: 'web_search_tavily_key', url: 'https://api.tavily.com/search',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
    body: (query, limit, sites) => ({ query, max_results: limit, search_depth: 'basic', ...(sites.length ? { include_domains: sites } : {}) }),
    items: (d) => d?.results,
  },
  {
    id: 'exa', label: 'Exa', setting: 'web_search_exa_key', url: 'https://api.exa.ai/search',
    headers: (key) => ({ 'x-api-key': key }),
    body: (query, limit, sites) => ({
      query, numResults: Math.min(limit, 10), contents: { highlights: true },
      ...(sites.length ? { includeDomains: sites.flatMap((s) => [s, `*.${s}`]) } : {}),
    }),
    items: (d) => d?.results,
  },
  {
    id: 'parallel', label: 'Parallel', setting: 'web_search_parallel_key', url: 'https://api.parallel.ai/v1/search',
    headers: (key) => ({ 'x-api-key': key }),
    body: (query, limit, sites) => ({
      search_queries: [query], mode: 'fast',
      advanced_settings: { max_results: Math.min(limit, 10), ...(sites.length ? { source_policy: { include_domains: sites } } : {}) },
    }),
    items: (d) => d?.results,
  },
  {
    id: 'firecrawl', label: 'Firecrawl', setting: 'web_search_firecrawl_key', url: 'https://api.firecrawl.dev/v2/search',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
    body: (query, limit, sites) => ({ query, limit: Math.min(limit, 10), country: 'AE', ...(sites.length ? { includeDomains: sites } : {}) }),
    items: (d) => d?.data?.web,
  },
  {
    id: 'llmlayer', label: 'LLMLayer', setting: 'web_search_llmlayer_key', url: 'https://api.llmlayer.dev/api/v2/web_search',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
    body: (query, _limit, sites) => ({ query, location: 'ae', ...(sites.length ? { domain_filter: sites } : {}) }),
    items: (d) => d?.results,
  },
]
type FreeTier = (typeof FREE_TIERS)[number]

const freeTierKey = (t: FreeTier) => String(getSetting(t.setting) || '').trim()

async function searchFreeTier(t: FreeTier, apiKey: string, query: string, limit: number, timeoutMs: number, sites: string[]): Promise<WebSearchResult[]> {
  const res = await fetchTextWithTimeout(
    t.url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...t.headers(apiKey) },
      body: JSON.stringify(t.body(query, limit, sites)),
    },
    timeoutMs,
  )
  if (!res.ok) throw new HttpError(502, `${t.label} search returned HTTP ${res.status}`)
  const items = t.items(parseJsonSafe(res.text))
  return (Array.isArray(items) ? items : [])
    .map((r: any): WebSearchResult | null => {
      const url = normalizeHttpUrl(r?.url ?? r?.link)
      const title = sanitizePlainText(r?.title, 200)
      if (!url || !title) return null
      const text = r?.content ?? r?.description ?? r?.snippet ?? (r?.highlights ?? r?.excerpts)?.[0]
      return { title, url, snippet: sanitizePlainText(text, 360), source: hostnameOf(url) || t.id }
    })
    .filter((x: WebSearchResult | null): x is WebSearchResult => Boolean(x))
    .slice(0, limit)
}

const REST_MS = 15 * 60_000
/** Keys that just failed (used up, wrong, service down), so each search does not wait on them again. */
const resting = new Map<string, number>()

/** Tries each free service that has a key. Null means none could answer. */
async function searchFreeTiers(query: string, limit: number, timeoutMs: number, sites: string[]): Promise<WebSearchResponse | null> {
  // The phone stops waiting at 14 seconds, so all attempts together stay under 8 and leave time for DuckDuckGo.
  const until = Date.now() + Math.min(timeoutMs, 8000)
  for (const t of FREE_TIERS) {
    const key = freeTierKey(t)
    const left = until - Date.now()
    if (!key || left < 1000 || (resting.get(key) ?? 0) > Date.now()) continue
    try {
      return { provider: t.id, results: await searchFreeTier(t, key, query, limit, Math.min(left, 5000), sites) }
    } catch (e) {
      resting.set(key, Date.now() + REST_MS)
      console.warn(`[web-search] ${t.label} skipped for 15 minutes: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return null
}

/** Integrations test button: one small search per saved key. */
export async function testWebSearch(): Promise<{ ok: boolean; provider?: string; error?: string }> {
  if (inDemo()) throw bad('Search services are disabled in the demo workspace')
  const saved = FREE_TIERS.filter(freeTierKey)
  if (!saved.length) return { ok: false, error: 'No key saved yet. Search is using DuckDuckGo.' }
  const checks = await Promise.all(
    saved.map(async (t) => {
      const key = freeTierKey(t)
      try {
        await searchFreeTier(t, key, 'Dubai Marina', 1, 8000, [])
        resting.delete(key)
        return { ok: true, text: `${t.label} works` }
      } catch (e) {
        return { ok: false, text: `${t.label}: ${e instanceof Error ? e.message : 'failed'}` }
      }
    }),
  )
  const text = checks.map((c) => c.text).join(' · ')
  return checks.every((c) => c.ok) ? { ok: true, provider: text } : { ok: false, error: text }
}

async function searchBrave(query: string, limit: number, timeoutMs: number): Promise<WebSearchResult[]> {
  const apiKey = String(getSetting('web_search_api_key') || process.env.WEB_SEARCH_API_KEY || '').trim()
  if (!apiKey) throw bad('Brave Search API key (web_search_api_key) is not configured in Settings.')
  const endpoint = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`
  const res = await fetchTextWithTimeout(
    endpoint,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey,
      },
    },
    timeoutMs,
  )
  if (!res.ok) throw new HttpError(502, `Brave Search returned HTTP ${res.status}`)
  const data = parseJsonSafe(res.text)
  const items = Array.isArray(data?.web?.results) ? data.web.results : []
  return items
    .map((r: any): WebSearchResult | null => {
      const url = normalizeHttpUrl(r?.url)
      const title = sanitizePlainText(r?.title, 200)
      if (!url || !title) return null
      return {
        title,
        url,
        snippet: sanitizePlainText(r?.description ?? r?.snippet ?? '', 360),
        source: hostnameOf(url) || 'brave',
      }
    })
    .filter((x: WebSearchResult | null): x is WebSearchResult => Boolean(x))
    .slice(0, limit)
}

async function searchSearxng(query: string, limit: number, timeoutMs: number): Promise<WebSearchResult[]> {
  const rawBase = String(getSetting('web_search_searxng_url') || '').trim().replace(/\/+$/, '')
  const validBase = normalizeHttpUrl(rawBase)
  if (!validBase) {
    throw bad('SearXNG base URL (web_search_searxng_url) is not configured or invalid in Settings.')
  }
  if (!customFetcherForTests) {
    await assertSafeExternalUrl(validBase, { label: 'SearXNG URL' })
  }
  const endpoint = `${validBase.replace(/\/+$/, '')}/search?q=${encodeURIComponent(query)}&format=json`
  const res = await fetchTextWithTimeout(
    endpoint,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    },
    timeoutMs,
  )
  if (!res.ok) throw new HttpError(502, `SearXNG search returned HTTP ${res.status}`)
  const data = parseJsonSafe(res.text)
  const items = Array.isArray(data?.results) ? data.results : []
  return items
    .map((r: any): WebSearchResult | null => {
      const url = normalizeHttpUrl(r?.url)
      const title = sanitizePlainText(r?.title, 200)
      if (!url || !title) return null
      return {
        title,
        url,
        snippet: sanitizePlainText(r?.content ?? r?.snippet ?? '', 360),
        source: sanitizePlainText(r?.engine, 60) || hostnameOf(url) || 'searxng',
      }
    })
    .filter((x: WebSearchResult | null): x is WebSearchResult => Boolean(x))
    .slice(0, limit)
}

/** Settings first; the .env choice applies while Settings still has the free default. */
function configuredProvider(): string {
  const set = String(getSetting('web_search_provider') || 'duckduckgo')
  return set === 'duckduckgo' ? process.env.WEB_SEARCH_PROVIDER || set : set
}

export async function searchWeb(
  query: string,
  opts: { limit?: number; timeoutMs?: number; provider?: WebSearchProvider; /** Only return results from these domains. */ sites?: string[] } = {},
): Promise<WebSearchResponse> {
  const cleanQ = String(query ?? '').trim().slice(0, 400)
  if (!cleanQ) throw bad('Search query is required')
  const limit = Math.min(20, Math.max(1, Number(opts.limit) || 8))
  const timeoutMs = Math.min(20_000, Math.max(1000, Number(opts.timeoutMs) || 8000))

  if (inDemo()) {
    return {
      provider: 'demo',
      results: [
        {
          title: `Dubai Land Department & RERA Guide: ${cleanQ}`,
          url: 'https://dubailand.gov.ae/en/eservices/',
          snippet: 'Official DLD / RERA transaction rules, Ejari tenancy registration, Oqood off-plan registration, and Form A/B/F brokerage standards.',
          source: 'dubailand.gov.ae (Demo)',
        },
        {
          title: `SWK Properties UAE — ${cleanQ} Market Insights`,
          url: 'https://www.swkpropertiesuae.com',
          snippet: 'Curated Dubai freehold communities, rental yields, service charges, and RERA compliance guidance.',
          source: 'swkpropertiesuae.com (Demo)',
        },
      ].slice(0, limit),
    }
  }

  const rawProvider = String(opts.provider ?? configuredProvider()).trim().toLowerCase()
  const provider: WebSearchProvider =
    rawProvider === 'tavily' || rawProvider === 'brave' || rawProvider === 'searxng' ? rawProvider : 'duckduckgo'

  const sites = opts.sites ?? []
  const siteQ = sites.length ? `${cleanQ} (${sites.map((s) => `site:${s}`).join(' OR ')})` : cleanQ
  let results: WebSearchResult[]
  let used: string = provider
  if (provider === 'tavily') {
    const apiKey = String(getSetting('web_search_api_key') || process.env.WEB_SEARCH_API_KEY || '').trim()
    if (!apiKey) throw bad('Tavily API key (web_search_api_key) is not configured in Settings.')
    results = await searchFreeTier(FREE_TIERS[0]!, apiKey, cleanQ, limit, timeoutMs, sites)
  } else if (provider === 'brave') results = await searchBrave(siteQ, limit, timeoutMs)
  else if (provider === 'searxng') results = await searchSearxng(siteQ, limit, timeoutMs)
  else {
    const free = opts.provider ? null : await searchFreeTiers(cleanQ, limit, timeoutMs, sites)
    if (free) used = free.provider
    results = free ? free.results : await searchDuckDuckGo(siteQ, limit, Math.min(timeoutMs, 5000))
  }
  if (sites.length) {
    results = results.filter((r) => {
      const host = hostnameOf(r.url).toLowerCase()
      return sites.some((s) => host === s || host.endsWith(`.${s}`))
    })
  }

  return { provider: used, results }
}
