import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Bell, Check, CheckCircle2, ChevronDown, ChevronUp, ArrowRight } from 'lucide-react'
import { get, post } from '../lib/api'
import { fmtIsoStamp } from '../lib/format'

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
 * High-contrast, viewport-fitted Home Page Notifications & Briefings Card.
 * Visible on mobile app & desktop Home so unread alerts are immediately clear and never overflow.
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

  if (q.isLoading && !q.data) return null

  if (unread === 0) {
    return (
      <section
        aria-label="Home notifications"
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#10b981]/45 bg-[#ecfdf5] dark:bg-[#052e22] px-4 py-2.5 text-[#064e3b] dark:text-[#a7f3d0] shadow-xs"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#059669] text-white">
            <CheckCircle2 size={16} />
          </span>
          <div className="min-w-0">
            <div className="text-[12.5px] font-bold leading-snug text-[#064e3b] dark:text-[#d1fae5]">
              All Notifications Clear
            </div>
            <div className="text-[11px] text-[#047857] dark:text-[#6ee7b7] truncate">
              {rows.length > 0 ? `${rows.length} recent briefing${rows.length === 1 ? '' : 's'} read` : 'No pending corporate alerts'}
            </div>
          </div>
        </div>
        {rows.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(v => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-[#059669]/40 bg-white/85 dark:bg-[#064e3b] px-3 py-1.5 text-[11px] font-bold text-[#065f46] dark:text-[#d1fae5] cursor-pointer shrink-0"
          >
            {expanded ? 'Hide recent' : 'View recent'}
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        )}
        {expanded && rows.length > 0 && (
          <div className="w-full mt-2 space-y-1.5 border-t border-[#10b981]/30 pt-2">
            {rows.slice(0, 4).map(n => (
              <button
                key={n.id}
                type="button"
                onClick={() => { if (n.link) nav(n.link) }}
                className="w-full text-left flex items-start justify-between gap-2 rounded-xl border border-[#10b981]/25 bg-white/90 dark:bg-[#09241b] px-3 py-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-[#061428] dark:text-white break-words">{n.title}</div>
                  {n.body && <div className="text-[11.5px] text-[#334155] dark:text-slate-300 line-clamp-2">{n.body}</div>}
                </div>
                <span className="text-[10.5px] text-[#475569] dark:text-slate-400 shrink-0">{fmtIsoStamp(n.created_at)}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    )
  }

  const shown = expanded ? unreadRows.slice(0, 8) : unreadRows.slice(0, 3)

  return (
    <section
      aria-label="Unread home notifications"
      data-testid="home-notifications-card"
      className={`overflow-hidden rounded-2xl border-2 shadow-md ${
        hasUrgent
          ? 'border-[#e11d48] bg-[#fff1f2] dark:bg-[#2a0c16]'
          : 'border-[#1d4ed8] bg-[#eff6ff] dark:bg-[#0c213d]'
      }`}
    >
      {/* Vivid high-contrast header banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white ${
          hasUrgent
            ? 'bg-[linear-gradient(135deg,#9f1239_0%,#e11d48_100%)]'
            : 'bg-[linear-gradient(135deg,#061428_0%,#144272_65%,#1d4ed8_100%)]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white/20 text-white">
            {hasUrgent ? <AlertTriangle size={16} /> : <Bell size={16} />}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13px] font-extrabold tracking-tight text-white">
                {hasUrgent ? 'Urgent Corporate Alerts' : 'Unread Notifications'}
              </span>
              <span className="inline-flex items-center justify-center rounded-full bg-[#fbbf24] text-[#061428] px-2 py-0.5 font-mono-num text-[11px] font-extrabold">
                {unread > 99 ? '99+' : unread} new
              </span>
            </div>
            <div className="text-[11px] text-white/85 truncate">
              Tap any alert below to open directly
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => void markRead()}
            className="inline-flex items-center gap-1 rounded-full bg-white text-[#061428] hover:bg-slate-100 px-3 py-1.5 text-[11px] font-extrabold border-0 cursor-pointer disabled:opacity-50"
          >
            <Check size={12} /> Mark all read
          </button>
        </div>
      </div>

      {/* Clear high-contrast alert items */}
      <div className="divide-y divide-black/10 dark:divide-white/10">
        {shown.map(n => {
          const urgent = isUrgentKind(n.kind)
          const warn = isWarnKind(n.kind)
          return (
            <div
              key={n.id}
              className="flex items-start gap-3 px-4 py-3 bg-white/95 dark:bg-[#09182d]/95 hover:bg-white dark:hover:bg-[#0e2240] transition-colors"
            >
              <span
                aria-hidden
                className={`mt-1.5 size-2.5 shrink-0 rounded-full ${
                  urgent ? 'bg-[#e11d48]' : warn ? 'bg-[#d97706]' : 'bg-[#2563eb]'
                }`}
              />
              <button
                type="button"
                onClick={() => {
                  void markRead([n.id])
                  if (n.link) nav(n.link)
                }}
                className="min-w-0 flex-1 text-left border-0 bg-transparent p-0 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[13.5px] font-bold text-[#061428] dark:text-white leading-snug break-words">
                    {n.title}
                  </span>
                  {n.link && <ArrowRight size={14} className="shrink-0 mt-0.5 text-[#144272] dark:text-[#7dd3fc]" />}
                </div>
                {n.body && (
                  <p className="m-0 mt-0.5 text-[12px] text-[#334155] dark:text-slate-300 line-clamp-2 break-words">
                    {n.body}
                  </p>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#475569] dark:text-slate-400">
                  <span>{fmtIsoStamp(n.created_at)}</span>
                  {urgent && (
                    <span className="rounded-full bg-[#ffe4e6] dark:bg-[#4c0519] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#be123c] dark:text-[#fda4af]">
                      Urgent
                    </span>
                  )}
                  {!urgent && warn && (
                    <span className="rounded-full bg-[#fef3c7] dark:bg-[#451a03] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#b45309] dark:text-[#fcd34d]">
                      Action needed
                    </span>
                  )}
                </div>
              </button>
            </div>
          )
        })}
      </div>

      {unreadRows.length > 3 && (
        <div className="px-4 py-2 bg-white/80 dark:bg-[#061428]/80 border-t border-black/10 dark:border-white/10 flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded(v => !v)}
            className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#144272] dark:text-[#7dd3fc] border-0 bg-transparent cursor-pointer"
          >
            {expanded ? 'Show fewer notifications' : `Show all ${unreadRows.length} unread notifications`}
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      )}
    </section>
  )
}
