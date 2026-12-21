import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowRight, Search, X, type LucideIcon } from 'lucide-react'
import { get } from '../lib/api'
import { useMeta } from '../lib/meta'
import { iconByName } from '../lib/icons'
import { cls, safeInternalPath } from '../lib/format'
import { navSections, QUICK_CREATE, isNavItemVisible } from '../swk/nav'
import { useNavLayout } from '../lib/navLayout'
import { isRestrictedStaffUser, isAllowedPathForRestrictedStaff } from '@shared/swk-staff-access'
import { SWK_EASE } from './ui/CorporatePrimitives21'

type Item = { group: string; label: string; link: string; Icon: LucideIcon; sub: string }

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const nav = useNavigate()
  const { can, me } = useMeta()
  const [q, setQ] = useState('')
  const [remote, setRemote] = useState<any[]>([])
  const [hi, setHi] = useState(0)
  const restricted = isRestrictedStaffUser(me)
  const layoutVersion = useNavLayout()

  const pages = useMemo<Item[]>(
    () =>
      navSections().flatMap(s =>
        s.items
          .filter(i => isNavItemVisible(i, can, me))
          .map(i => ({ group: 'Workspaces & Desks', label: i.label, link: i.to, Icon: i.icon, sub: s.label })),
      ),
    [can, me, layoutVersion],
  )
  const actions = useMemo<Item[]>(
    () =>
      QUICK_CREATE.filter(
        a => !me?.party_id && can(a.module, 'create') && (!restricted || isAllowedPathForRestrictedStaff(a.to.split('?')[0]!)),
      ).map(a => ({ group: 'Quick Create', label: a.label, link: a.to, Icon: a.icon, sub: a.desc })),
    [can, me, restricted],
  )

  useEffect(() => {
    if (q.trim().length < 2) {
      setRemote([])
      return
    }
    const ac = new AbortController()
    const t = setTimeout(() => {
      get<any[]>('/api/search/global', { q }, ac.signal)
        .then(r => {
          if (!ac.signal.aborted) setRemote(r)
        })
        .catch(() => {
          if (!ac.signal.aborted) setRemote([])
        })
    }, 160)
    return () => {
      clearTimeout(t)
      ac.abort()
    }
  }, [q])

  const needle = q.trim().toLowerCase()
  const local = needle
    ? [...actions, ...pages]
        .filter(p => p.label.toLowerCase().includes(needle) || p.sub.toLowerCase().includes(needle))
        .slice(0, 12)
    : [...actions.slice(0, 4), ...pages.slice(0, 10)]

  const items: Item[] = [
    ...remote.map(r => ({ group: r.group || 'Live Database Matches', label: r.label, link: r.link, Icon: iconByName(r.icon), sub: '' })),
    ...local,
  ]

  useEffect(() => setHi(0), [q, remote.length])

  const go = (l: string) => {
    const safe = safeInternalPath(l)
    onClose()
    if (safe) nav(safe)
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  let lastGroup = ''
  return (
    <motion.div
      className="fixed inset-0 z-[150] flex items-start justify-center pt-14 md:pt-20 px-3 bg-slate-950/60 backdrop-blur-xs"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      <motion.div
        className="w-full max-w-2xl rounded-2xl bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#d6e0ec)] shadow-2xl overflow-hidden"
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: SWK_EASE }}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--bwos-border,#d6e0ec)]">
          <Search className="w-4 h-4 text-[#144272] dark:text-[#5e9ed2] shrink-0" />
          <input
            autoFocus
            className="flex-1 bg-transparent border-0 outline-none text-sm text-[var(--bwos-ink,#061428)]"
            placeholder="Jump to any SWK desk, property, client, deal, lease, or tool…"
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setHi(h => Math.min(h + 1, Math.max(0, items.length - 1)))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setHi(h => Math.max(0, h - 1))
              } else if (e.key === 'Enter' && items[hi]) {
                go(items[hi].link)
              }
            }}
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bwos-surface-2,#e6edf6)] text-[var(--bwos-muted,#50647e)] bg-transparent border-0 cursor-pointer"
            aria-label="Close Search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-2 space-y-1">
          {items.length === 0 && (
            <div className="p-8 text-center text-[var(--bwos-muted,#50647e)] text-xs">
              No results for &ldquo;{q}&rdquo;.
            </div>
          )}
          {items.map((it, i) => {
            const head = it.group !== lastGroup
            lastGroup = it.group
            const active = i === hi
            return (
              <div key={`${it.group}-${it.link}-${i}`}>
                {head && (
                  <div className="px-3 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#144272] dark:text-[#5e9ed2]">
                    {it.group}
                  </div>
                )}
                <button
                  type="button"
                  className={cls(
                    'w-full text-left flex items-center justify-between gap-3 px-3 py-2 border-0 cursor-pointer rounded-xl transition-colors',
                    active
                      ? 'bg-[#eaf2fa] dark:bg-[#144272]/35 text-[var(--bwos-ink,#061428)]'
                      : 'bg-transparent text-[var(--bwos-ink,#061428)] hover:bg-[var(--bwos-surface-2,#e6edf6)]',
                  )}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => go(it.link)}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-lg grid place-items-center shrink-0 bg-[#144272]/10 dark:bg-[#5e9ed2]/18 text-[#144272] dark:text-[#b8d8f4]">
                      <it.Icon className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{it.label}</div>
                      {it.sub && <div className="text-[11px] text-[var(--bwos-muted,#50647e)] truncate">{it.sub}</div>}
                    </div>
                  </div>
                  <ArrowRight className={cls('w-3.5 h-3.5 shrink-0', active ? 'text-[#144272] dark:text-[#5e9ed2]' : 'opacity-40')} />
                </button>
              </div>
            )
          })}
        </div>
      </motion.div>
    </motion.div>
  )
}
