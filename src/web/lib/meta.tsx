import { tr,lang } from './i18n'
import { createContext,useCallback,useContext,useEffect,useMemo,useState,type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { EntityDef,FieldDef,NavGroup,Action } from '@shared/types'
import { isRestrictedStaffUser,RESTRICTED_STAFF_PERMISSIONS,type AccessFlags } from '@shared/access'
import { get } from './api'
import { clearMobileSession, hydrateMobileSession } from './mobileBridge'
import { BOOT_META_CACHE_KEY, clearBootMetaCache, clearFastQueryCache, setFastCacheIdentity } from './prefetch'
import { clearLookupsCache } from './lookups'
import { clearOfflineQueue, setOfflineQueueUser } from './offlineQueue'
import { clearChatOutbox } from './chatLive'
import { clearRecentVisits } from '../swk/nav'

export function clearClientSessionCaches() {
  clearBootMetaCache()
  clearLookupsCache()
  clearOfflineQueue()
  clearRecentVisits()
  void clearChatOutbox()
  try {
    const toRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (
        k && (
          k.startsWith('swk.field_gps.queue.') ||
          k.startsWith('swk.view.') ||
          k === 'swk.lock.pin_hash' ||
          k === 'swk.chat.dock'
        )
      ) toRemove.push(k)
    }
    for (const k of toRemove) localStorage.removeItem(k)
  } catch { /* ignore */ }
}

function isPublicPreAuthPath(p: string): boolean {
  return (
    p.startsWith('/l/') ||
    p.startsWith('/t/') ||
    p.startsWith('/p/') ||
    p === '/accept-invite' ||
    p === '/reception-qr' ||
    p.startsWith('/reception-qr/') ||
    p === '/qr-checkin' ||
    p.startsWith('/qr-checkin/') ||
    p === '/swk/reception-qr' ||
    p.startsWith('/swk/reception-qr/') ||
    p === '/qr-reception' ||
    p.startsWith('/qr-reception/') ||
    p === '/get-app' ||
    p.startsWith('/get-app/') ||
    p === '/download-app' ||
    p.startsWith('/download-app/') ||
    p === '/app' ||
    p.startsWith('/app/') ||
    p === '/get-inside' ||
    p.startsWith('/get-inside/') ||
    p === '/download-inside' ||
    p.startsWith('/download-inside/') ||
    p === '/inside-app' ||
    p.startsWith('/inside-app/')
  )
}

export interface MetaEntity extends EntityDef { customFieldDefs: FieldDef[] }
export interface Me { demo?: boolean; id: number; name: string; email: string; role: string; permissions: '*' | Record<string, string[]>; branch_id: number | null; party_id: number | null; totp: boolean; mustChangePassword: boolean; access: AccessFlags; lastLogin?: string }
export interface Meta { canCustomise?: boolean; entities: MetaEntity[]; nav: NavGroup[]; modules: { key: string; label: string }[]; perms: Record<string, string[]>; settings: Record<string, any> }
interface Ctx { me: Me | null; meta: Meta | null; loading: boolean; def: (k: string) => MetaEntity; can: (module: string, a?: Action) => boolean; reload: () => Promise<void>; setMe: (m: Me | null) => void }
const C = createContext<Ctx>(null as any)
export const useMeta = () => useContext(C)

const BOOT_META_TTL_MS = 5 * 60_000

function translateMetaIfArabic(mt: Meta): Meta {
  if (lang !== 'ar') return mt
  for (const e of mt.entities) {
    e.label = tr(e.label)
    e.plural = tr(e.plural)
    for (const f of [...e.fields, ...(e.customFieldDefs ?? [])]) {
      f.label = tr(f.label)
      if (f.section) f.section = tr(f.section)
    }
    for (const c of e.children ?? []) c.label = tr(c.label)
  }
  for (const g of mt.nav) {
    g.label = tr(g.label)
    for (const i of g.items) i.label = tr(i.label)
  }
  return mt
}

function readBootSnapshot(): { me: Me; meta: Meta } | null {
  if (typeof window === 'undefined') return null
  const p = window.location.pathname || ''
  if (p === '/login' || isPublicPreAuthPath(p)) return null
  try {
    const raw = sessionStorage.getItem(BOOT_META_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { savedAt: number; lang: string; me: Me; meta: Meta }
    if (
      !parsed?.me?.id ||
      !parsed?.meta?.entities ||
      parsed.me.mustChangePassword ||
      parsed.lang !== lang ||
      Date.now() - Number(parsed.savedAt || 0) > BOOT_META_TTL_MS
    ) {
      sessionStorage.removeItem(BOOT_META_CACHE_KEY)
      return null
    }
    return { me: parsed.me, meta: parsed.meta }
  } catch {
    return null
  }
}

function writeBootSnapshot(me: Me, meta: Meta) {
  if (me.mustChangePassword) {
    clearBootMetaCache()
    return
  }
  try {
    const payload = JSON.stringify({ savedAt: Date.now(), lang, me, meta })
    if (payload.length < 480_000) sessionStorage.setItem(BOOT_META_CACHE_KEY, payload)
  } catch { /* ignore storage quota */ }
}

export function MetaProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [initialSnap] = useState(() => readBootSnapshot())
  const [me, setMe] = useState<Me | null>(() => initialSnap?.me ?? null)
  const [meta, setMeta] = useState<Meta | null>(() => initialSnap?.meta ?? null)
  const [loading, setLoading] = useState(() => !initialSnap)

  const reload = useCallback(async () => {
    const p = typeof window !== 'undefined' ? window.location.pathname : ''
    if (isPublicPreAuthPath(p)) {
      setLoading(false)
      return
    }
    try {
      await hydrateMobileSession()
      // On /login, check /api/auth/me first to avoid a redundant unauthenticated /api/meta 401.
      // Everywhere else, eliminate the sequential boot waterfall by fetching /api/auth/me and /api/meta in parallel!
      let m: Me
      let rawMt: Meta
      if (p === '/login') {
        m = await get<Me>('/api/auth/me')
        rawMt = await get<Meta>('/api/meta')
      } else {
        ;[m, rawMt] = await Promise.all([
          get<Me>('/api/auth/me'),
          get<Meta>('/api/meta'),
        ])
      }
      setFastCacheIdentity(qc, m)
      setOfflineQueueUser(m.id)
      const mt = translateMetaIfArabic(rawMt)
      writeBootSnapshot(m, mt)
      setMe(m)
      setMeta(mt)
    } catch {
      clearFastQueryCache(qc)
      setOfflineQueueUser(null)
      setMe(null)
      setMeta(null)
    } finally {
      setLoading(false)
    }
  }, [qc])

  useEffect(() => {
    if (initialSnap?.me) {
      setFastCacheIdentity(qc, initialSnap.me)
      setOfflineQueueUser(initialSnap.me.id)
    }
    void reload()
  }, [initialSnap, qc, reload])

  useEffect(() => {
    const h = () => {
      clearFastQueryCache(qc)
      clearClientSessionCaches()
      void clearMobileSession()
      setMe(null)
      setMeta(null)
    }
    window.addEventListener('swk:unauthorized', h)
    return () => window.removeEventListener('swk:unauthorized', h)
  }, [qc])

  const byKey = useMemo(() => new Map((meta?.entities ?? []).map(e => [e.key, e])), [meta])
  const def = useCallback((k: string) => { const e = byKey.get(k); if (!e) throw new Error('Unknown entity ' + k); return e }, [byKey])
  const can = useCallback((module: string, a: Action = 'view') => {
    if (!me) return false
    // Mirrors the server (src/server/engine.ts can): AI tools are open to full-access leadership, Operations Manager, and Independent advisor.
    if (module === 'ai' && ((me.permissions !== '*' && me.role !== 'Manager' && me.role !== 'Independent') || me.party_id)) return false
    if (isRestrictedStaffUser(me)) {
      const rp = RESTRICTED_STAFF_PERMISSIONS[module]
      return !!rp && (rp.includes('*') || rp.includes(a))
    }
    if (me.permissions === '*') return true
    const p = me.permissions[module]; return !!p && (p.includes('*') || p.includes(a))
  }, [me])
  const value = useMemo(() => ({ me, meta, loading, def, can, reload, setMe }), [me, meta, loading, def, can, reload])
  return <C.Provider value={value}>{children}</C.Provider>
}
