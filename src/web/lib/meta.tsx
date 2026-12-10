import { tr,lang } from './i18n'
import { createContext,useCallback,useContext,useEffect,useMemo,useState,type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { EntityDef,FieldDef,NavGroup,Action } from '@shared/types'
import { isRestrictedStaffUser,RESTRICTED_STAFF_PERMISSIONS } from '@shared/swk-staff-access'
import { get } from './api'
import { clearMobileSession, hydrateMobileSession } from './mobileBridge'
import { clearFastQueryCache, setFastCacheIdentity } from './prefetch'
import { clearLookupsCache } from './lookups'
import { clearOfflineQueue, setOfflineQueueUser } from './offlineQueue'
import { clearChatOutbox } from './chatLive'
import { clearRecentVisits } from '../swk/nav'

export function clearClientSessionCaches() {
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
    p.startsWith('/app/')
  )
}

export interface MetaEntity extends EntityDef { customFieldDefs: FieldDef[] }
export interface Me { demo?: boolean; id: number; name: string; email: string; role: string; permissions: '*' | Record<string, string[]>; branch_id: number | null; party_id: number | null; totp: boolean; mustChangePassword: boolean; defaultPassword: boolean; lastLogin?: string }
export interface Meta { canCustomise?: boolean; entities: MetaEntity[]; nav: NavGroup[]; modules: { key: string; label: string }[]; perms: Record<string, string[]>; settings: Record<string, any> }
interface Ctx { me: Me | null; meta: Meta | null; loading: boolean; def: (k: string) => MetaEntity; can: (module: string, a?: Action) => boolean; reload: () => Promise<void>; setMe: (m: Me | null) => void }
const C = createContext<Ctx>(null as any)
export const useMeta = () => useContext(C)

export function MetaProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [me, setMe] = useState<Me | null>(null)
  const [meta, setMeta] = useState<Meta | null>(null)
  const [loading, setLoading] = useState(true)
  const reload = useCallback(async () => {
    const p = typeof window !== 'undefined' ? window.location.pathname : ''
    if (isPublicPreAuthPath(p)) {
      setLoading(false)
      return
    }
    try {
      await hydrateMobileSession()
      const m = await get<Me>('/api/auth/me')
      setFastCacheIdentity(qc, m)
      setOfflineQueueUser(m.id)
      const mt = await get<Meta>('/api/meta')
      if (lang === 'ar') {
        for (const e of mt.entities) { e.label = tr(e.label); e.plural = tr(e.plural); for (const f of [...e.fields, ...(e.customFieldDefs ?? [])]) { f.label = tr(f.label); if (f.section) f.section = tr(f.section) } for (const c of e.children ?? []) c.label = tr(c.label) }
        for (const g of mt.nav) { g.label = tr(g.label); for (const i of g.items) i.label = tr(i.label) }
      }
      setMe(m); setMeta(mt)
    } catch { clearFastQueryCache(qc); setOfflineQueueUser(null); setMe(null); setMeta(null) } finally { setLoading(false) }
  }, [qc])
  useEffect(() => { void reload() }, [reload])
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
