import { inDemo } from '../db'
import { searchWeb, type WebSearchResult } from '../integrations/web-search'

/** UAE property search groups. Each one is a separate public web search, so one refusal never hides the rest. */
export const UAE_SEARCH_GROUPS = ['portals', 'projects', 'prices', 'mortgage', 'rules', 'news'] as const
export type UaeSearchGroup = (typeof UAE_SEARCH_GROUPS)[number]

const PORTALS = [
  { label: 'Bayut', site: 'bayut.com' },
  { label: 'Dubizzle', site: 'dubizzle.com' },
  { label: 'Property Finder', site: 'propertyfinder.ae' },
]

/** Words added to what the person typed. */
const EXTRA: Record<UaeSearchGroup, string> = {
  portals: '',
  projects: 'off-plan projects developer UAE',
  prices: 'property prices per sqft rent yield UAE',
  mortgage: 'mortgage home loan bank rates UAE',
  rules: 'RERA DLD property rules fees UAE',
  news: 'real estate news UAE',
}

const CACHE_MS = 30 * 60_000
const CACHE_MAX = 300
const cache = new Map<string, { at: number; results: WebSearchResult[] }>()

const google = (query: string) => `https://www.google.com/search?q=${encodeURIComponent(query)}`

export async function searchUae(term: string, group: UaeSearchGroup) {
  const query = `${term} ${EXTRA[group]}`.trim()
  // Links the phone can always open, even when the search provider refuses the server.
  const links =
    group === 'portals'
      ? PORTALS.map((p) => ({ label: p.label, url: google(`${term} site:${p.site}`) }))
      : [{ label: 'Google', url: google(query) }]

  const key = `${inDemo() ? 'demo' : 'live'}|${group}|${term.toLowerCase()}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return { group, ok: true, results: hit.results, links }

  try {
    const { results } = await searchWeb(query, { limit: 20, ...(group === 'portals' ? { sites: PORTALS.map((p) => p.site) } : {}) })
    cache.delete(key)
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!)
    cache.set(key, { at: Date.now(), results })
    return { group, ok: true, results, links }
  } catch (e) {
    console.warn(`[uae-search] ${group}: ${e instanceof Error ? e.message : String(e)}`)
    return { group, ok: false, results: [] as WebSearchResult[], links }
  }
}
