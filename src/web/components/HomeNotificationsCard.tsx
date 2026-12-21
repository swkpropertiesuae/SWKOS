import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Bell, Check, ChevronDown, ChevronUp, ArrowRight } from 'lucide-react'
import { get, post } from '../lib/api'
import { fmtIsoStamp } from '../lib/format'
import { ActionButton, EmptyState, SectionCard } from '../ui/kit'

interface NotificationRow {
  id: number
  kind?: string
  title: string
  body?: string | null
  link?: string | null
  read_at?: string | null
  created_at: string
}

function isUrgentKind(kind?: string): boolean {
  const k = String(kind || '').toLowerCase()
  return k === 'sos' || k === 'call' || k === 'critical' || k === 'error' || k === 'alert'
}

function isWarnKind(kind?: string): boolean {
  const k = String(kind || '').toLowerCase()
  return k === 'warning' || k === 'warn' || k === 'approval' || k === 'withdrawal' || k === 'audit'
}

/**
 * Unified Home Notifications & Alerts Card (Betterway OS SectionCard parity in SWK Midnight Navy & Sapphire).
 */
export function HomeNotificationsCard() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const [expanded, setExpanded] = useState(false)
  const [busy, setBusy] = useState(false)

  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: () => get<{ unread: number; rows: NotificationRow[] }>('/api/notifications'),
    refetchInterval: 60_000,
  })

  const rows = q.data?.rows ?? []
  const unreadRows = rows.filter(r => !r.read_at)
  const unread = q.data?.unread ?? unreadRows.length
  const hasUrgent = unreadRows.some(r => isUrgentKind(r.kind))

  const markRead = async (ids?: number[]) => {
    setBusy(true)
    try {
      await post('/api/notifications/read', ids ? { ids } : { all: true })
      await qc.invalidateQueries({ queryKey: ['notifications'] })
    } finally {
      setBusy(false)
    }
  }

  const displayList = unread > 0
    ? (expanded ? unreadRows.slice(0, 10) : unreadRows.slice(0, 5))
    : rows.slice(0, 5)

  return (
    <div data-testid="home-notifications-card">
      <SectionCard
        title={hasUrgent ? 'Urgent Alerts & Notifications' : 'Recent Alerts & Notifications'}
        subtitle={
          unread > 0
            ? `${unread} unread across deals, approvals & brokerage desks`
            : rows.length > 0
              ? `All clear · ${rows.length} recent briefing${rows.length === 1 ? '' : 's'} read`
              : 'All clear across SWK Properties desks'
        }
        actions={
          unread > 0 ? (
            <ActionButton
              variant="ghost"
              size="sm"
              loading={busy}
              icon={<Check className="w-3.5 h-3.5" />}
              onClick={() => void markRead()}
            >
              Mark all read
            </ActionButton>
          ) : undefined
        }
        className={hasUrgent ? 'border-rose-500/45' : undefined}
      >
        {displayList.length === 0 ? (
          <EmptyState
            icon={<Bell className="w-4 h-4" />}
            title="No new system alerts"
            description="Your deal, approval, and desk notifications will appear here."
          />
        ) : (
          <div className="space-y-2">
            <ul className="space-y-2 max-h-60 overflow-y-auto m-0 p-0 list-none">
              {displayList.map(n => {
                const urgent = isUrgentKind(n.kind)
                const warn = isWarnKind(n.kind)
                const isUnread = !n.read_at
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (isUnread) void markRead([n.id])
                        if (n.link) nav(n.link)
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                        urgent && isUnread
                          ? 'bg-rose-500/10 border-rose-500/35 hover:bg-rose-500/15'
                          : isUnread
                            ? 'bg-[#144272]/8 dark:bg-[#5e9ed2]/12 border-[#2a6db0]/25 hover:bg-[#144272]/12 font-medium'
                            : 'bg-[var(--bwos-surface-2,var(--soft))] border-[var(--bwos-border,var(--line))] hover:border-[#2a6db0]/35'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {urgent && isUnread ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                          ) : isUnread ? (
                            <span
                              aria-hidden
                              className={`size-2 rounded-full shrink-0 ${warn ? 'bg-amber-500' : 'bg-[#2a6db0] dark:bg-[#72bfe8]'}`}
                            />
                          ) : null}
                          <span className="font-semibold text-[var(--bwos-ink,var(--ink))] truncate">{n.title || 'Workspace Update'}</span>
                        </div>
                        {n.link && <ArrowRight className="w-3.5 h-3.5 text-[#144272] dark:text-[#72bfe8] shrink-0 mt-0.5" />}
                      </div>
                      {n.body && (
                        <div className="text-[var(--bwos-muted,var(--muted))] mt-0.5 line-clamp-2 break-words">{n.body}</div>
                      )}
                      <div className="flex items-center gap-2 text-[10px] text-[var(--bwos-muted,var(--muted))] opacity-80 mt-1">
                        <span>{fmtIsoStamp(n.created_at)}</span>
                        {urgent && isUnread && (
                          <span className="rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 text-[9.5px] font-bold uppercase">
                            Urgent
                          </span>
                        )}
                        {!urgent && warn && isUnread && (
                          <span className="rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 text-[9.5px] font-bold uppercase">
                            Action needed
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
            {unreadRows.length > 5 && (
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={() => setExpanded(v => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#144272] dark:text-[#72bfe8] border-0 bg-transparent cursor-pointer hover:underline"
                >
                  {expanded ? 'Show fewer alerts' : `Show all ${unreadRows.length} unread`}
                  {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
              </div>
            )}
          </div>
        )}
      </SectionCard>
    </div>
  )
}
