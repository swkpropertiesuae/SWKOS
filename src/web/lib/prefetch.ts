/**
 * Zero-Loading Route Chunk Preloader & Strictly User-Scoped Session Cache Helpers.
 *
 * Security invariants:
 *  - NEVER persists Owner-only private ledgers (Shabib's Workspace / Privacy Fast Track).
 *  - Persists only non-sensitive UI view snapshots in sessionStorage scoped to `{ userId, demo }`.
 *  - Hydrates ONLY after `/api/auth/me` confirms the active `{ id, demo }`.
 *  - Clears both sessionStorage AND TanStack QueryClient immediately on sign-out,
 *    account switch, or HTTP 401 (`swk:unauthorized`) so zero data ever leaks across users.
 */
import type { QueryClient } from '@tanstack/react-query'

const preloaded = new Set<string>()

export const BOOT_META_CACHE_KEY = 'swk.boot.meta.v2'

export function clearBootMetaCache() {
  try {
    sessionStorage.removeItem(BOOT_META_CACHE_KEY)
  } catch { /* ignore */ }
}

const ROUTE_LOADERS: Array<[RegExp, () => Promise<unknown>]> = [
  [/^\/dashboard/, () => import('../pages/Dashboard')],
  [/^\/owner/, () => import('../pages/OwnerHome')],
  [/^\/decisions/, () => import('../pages/DecisionsPage')],
  [/^\/shabibs-corner/, () => import('../pages/swk/ShabibsCornerPage')],
  [/^\/dubai-agency-hub/, () => import('../pages/swk/DubaiAgencyHubPage')],
  [/^\/mobile-apps/, () => import('../pages/swk/MobileAppsPage')],
  [/^\/customise-ui/, () => import('../pages/swk/CustomiseUiPage')],
  [/^\/command-center/, () => import('../pages/swk/CommandCenterPage')],
  [/^\/offplan/, () => import('../pages/swk/OffPlanPage')],
  [/^\/secondary/, () => import('../pages/swk/SecondaryPage')],
  [/^\/listings/, () => import('../pages/swk/ListingsStudio')],
  [/^\/portal-listings/, () => import('../pages/swk/PortalListingsPage')],
  [/^\/pipeline/, () => import('../pages/swk/PipelinePage')],
  [/^\/field-duty/, () => import('../pages/swk/FieldDutyPage')],
  [/^\/available-inventory/, () => import('../pages/swk/AvailableInventoryPage')],
  [/^\/check-ins/, () => import('../pages/swk/CheckInsPage')],
  [/^\/inventory-lists/, () => import('../pages/swk/InventoryListsPage')],
  [/^\/permits/, () => import('../pages/swk/PermitsPage')],
  [/^\/open-data/, () => import('../pages/swk/OpenDataPage')],
  [/^\/nocs/, () => import('../pages/swk/NocsPage')],
  [/^\/e\//, () => import('../pages/EntityPages')],
  [/^\/chat/, () => import('../pages/ChatPage')],
  [/^\/inside/, () => import('../pages/inside/InsideApp')],
  [/^\/whatsapp/, () => import('../pages/WhatsAppPage')],
  [/^\/phone/, () => import('../pages/swk/PhonePage')],
  [/^\/email/, () => import('../pages/EmailPage')],
  [/^\/market/, () => import('../pages/swk/MarketPage')],
  [/^\/crm-vault/, () => import('../pages/swk/CrmVaultPage')],
  [/^\/crm(\/|$)/, () => import('../pages/swk/CrmHubPage')],
  [/^\/cold-calling/, () => import('../pages/swk/ColdCallingPage')],
  [/^\/client-vault/, () => import('../pages/swk/ClientDocumentVaultPage')],
  [/^\/documents/, () => import('../pages/DocumentsPage')],
  [/^\/expenses(?!-)/, () => import('../pages/swk/ExpensesPage')],
  [/^\/team/, () => import('../pages/swk/TeamPage')],
  [/^\/calendar/, () => import('../pages/CalendarPage')],
  [/^\/ai/, () => import('../pages/AiPage')],
  [/^\/rera/, () => import('../pages/swk/ReraCentre')],
  [/^\/owners/, () => import('../pages/swk/Owner360')],
  [/^\/pdc/, () => import('../pages/swk/PdcVault')],
  [/^\/commissions/, () => import('../pages/swk/CommissionsPage')],
  [/^\/agents/, () => import('../pages/swk/AgentsPage')],
  [/^\/smart-search/, () => import('../pages/SmartSearchPage')],
  [/^\/profile/, () => import('../pages/ProfilePage')],
  [/^\/reports/, () => import('../pages/ReportPages')],
  [/^\/studio/, () => import('../pages/StudioPage')],
  [/^\/my-work/, () => import('../pages/swk/MyWorkPage')],
  [/^\/my-deals/, () => import('../pages/swk/MyAssignedDealsPage')],
  [/^\/sidebar/, () => import('../pages/swk/SidebarPage')],
  [/^\/admin\/|\/roles|\/settings|\/audit/, () => import('../pages/AdminPages')],
  [/^\/utilities\/word/, () => import('../pages/swk/WordStudioPage')],
  [/^\/mortgage-desk/, () => import('../pages/swk/MortgageDeskPage')],
]

export function preloadRoute(to: string) {
  const path = String(to || '').split('?')[0]
  if (!path) return
  for (const [re, loader] of ROUTE_LOADERS) {
    if (re.test(path)) {
      const key = re.source
      if (preloaded.has(key)) return
      preloaded.add(key)
      void loader().catch(() => preloaded.delete(key))
      return
    }
  }
}

function isNonInteractiveRoute(): boolean {
  if (typeof window === 'undefined') return true
  const p = window.location.pathname || ''
  return (
    p.startsWith('/print/') ||
    p.startsWith('/l/') ||
    p.startsWith('/t/') ||
    p === '/accept-invite' ||
    p === '/get-app' ||
    p.startsWith('/get-app/') ||
    p === '/get-inside' ||
    p.startsWith('/get-inside/') ||
    p === '/download-inside' ||
    p.startsWith('/download-inside/') ||
    p === '/inside-app' ||
    p.startsWith('/inside-app/')
  )
}

export function warmCoreRoutesOnIdle() {
  if (isNonInteractiveRoute()) return
  const run = () => {
    if (isNonInteractiveRoute()) return
    const core = [
      '/dashboard',
      '/chat',
      '/pipeline',
      '/crm',
      '/e/properties',
      '/offplan',
      '/listings',
      '/dubai-agency-hub',
      '/profile',
    ]
    core.forEach((p, idx) => {
      globalThis.setTimeout(() => preloadRoute(p), idx * 65)
    })
  }
  const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }
  if (typeof w.requestIdleCallback === 'function') {
    w.requestIdleCallback(run, { timeout: 650 })
  } else {
    globalThis.setTimeout(run, 450)
  }
}

const CACHE_KEY = 'swk.fast.rq.v2'
const LEGACY_CACHE_KEY = 'swk.fast.rq.v1'
const PERSIST_PREFIXES = new Set([
  'dashboard',
  'dubai-agency-hub',
  'notifications',
  'launcher-dash',
  'home-board',
  'chat-unread',
  'custom-modules',
])

let activeIdentity: { userId: number; demo: boolean } | null = null
let flushTimer: ReturnType<typeof globalThis.setTimeout> | undefined

export function clearFastQueryCache(qc?: QueryClient) {
  activeIdentity = null
  if (flushTimer !== undefined) {
    globalThis.clearTimeout(flushTimer)
    flushTimer = undefined
  }
  clearBootMetaCache()
  try {
    sessionStorage.removeItem(CACHE_KEY)
    localStorage.removeItem(LEGACY_CACHE_KEY)
    localStorage.removeItem(CACHE_KEY)
  } catch { /* ignore */ }
  qc?.clear()
}

export function setFastCacheIdentity(qc: QueryClient, user: { id: number; demo?: boolean } | null) {
  if (!user || !Number.isFinite(Number(user.id))) {
    clearFastQueryCache(qc)
    return
  }
  const next = { userId: Number(user.id), demo: Boolean(user.demo) }
  if (activeIdentity && (activeIdentity.userId !== next.userId || activeIdentity.demo !== next.demo)) {
    clearFastQueryCache(qc)
  }
  activeIdentity = next
  try {
    // Purge legacy unscoped localStorage cache if any exists
    localStorage.removeItem(LEGACY_CACHE_KEY)
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as {
      userId: number
      demo: boolean
      savedAt: number
      entries: Array<{ key: unknown[]; data: unknown }>
    }
    if (
      parsed.userId !== next.userId ||
      Boolean(parsed.demo) !== next.demo ||
      Date.now() - Number(parsed.savedAt || 0) > 10 * 60_000
    ) {
      sessionStorage.removeItem(CACHE_KEY)
      return
    }
    for (const item of parsed.entries ?? []) {
      if (Array.isArray(item.key) && item.data !== undefined && PERSIST_PREFIXES.has(String(item.key[0] || ''))) {
        qc.setQueryData(item.key, item.data)
      }
    }
  } catch {
    try { sessionStorage.removeItem(CACHE_KEY) } catch { /* ignore */ }
  }
}

export function installFastQueryCacheSync(qc: QueryClient) {
  if (isNonInteractiveRoute()) return
  const flush = () => {
    flushTimer = undefined
    if (!activeIdentity) return
    try {
      const all = qc.getQueryCache().getAll()
      const entries: Array<{ key: unknown[]; data: unknown }> = []
      for (const q of all) {
        const k0 = String(q.queryKey?.[0] || '')
        if (!PERSIST_PREFIXES.has(k0) || q.state.data === undefined) continue
        entries.push({ key: [...q.queryKey], data: q.state.data })
        if (entries.length >= 14) break
      }
      const str = JSON.stringify({
        userId: activeIdentity.userId,
        demo: activeIdentity.demo,
        savedAt: Date.now(),
        entries,
      })
      if (str.length < 480_000) sessionStorage.setItem(CACHE_KEY, str)
    } catch {
      /* ignore quota */
    }
  }
  qc.getQueryCache().subscribe(() => {
    if (!activeIdentity) return
    if (flushTimer !== undefined) globalThis.clearTimeout(flushTimer)
    flushTimer = globalThis.setTimeout(flush, 900)
  })
  window.addEventListener('swk:unauthorized', () => {
    clearFastQueryCache(qc)
  })
}
