import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpRight,
  Bell,
  BellRing,
  CheckCheck,
  Download,
  Hash,
  Phone,
  Send,
  Users,
  Video,
} from 'lucide-react'
import { get, post } from '../lib/api'
import { BRAND } from '@/lib/brand'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'
import { previewOf, registerWebPush, subscribeChat } from '../lib/chatLive'
import { startLiveKitCall } from '../lib/livekitCalls'
import { Animated3dAppIcon } from './Animated3dAppIcon'
import { StaffPhoto } from './ui/staff-photo'
import { momentOf } from '@shared/dates'

type ThreadSummary = {
  id: number
  kind: 'dm' | 'group'
  title: string | null
  unread: number
  muted: boolean
  other?: { id: number; name: string; email: string; online?: boolean } | null
  last_message?: { id: number; user_id: number; name: string; body: string; kind: string; created_at: string } | null
}

type MsgRow = {
  id: number
  user_id: number
  name: string
  body: string
  kind: string
  created_at: string
}

function fmtDubaiTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(momentOf(iso))
      .toUpperCase()
  } catch {
    return ''
  }
}

/**
 * Highlighted Quick SWK Inside live messaging & calling hub embedded directly on Home (/home).
 * Matches Betterway OS's QuickInsideHomeWidget: surfaces unread chats/DMs first, refreshes live via SSE,
 * lets staff turn on browser push alerts in 1 click, place LiveKit voice/video calls, and quick-reply from Home.
 */
export function QuickInsideHomeWidget() {
  const { me } = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [pushState, setPushState] = useState<'unknown' | 'granted' | 'denied' | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
    return Notification.permission === 'granted' ? 'granted' : Notification.permission === 'denied' ? 'denied' : 'unknown'
  })
  const autoPickedRef = useRef(false)
  const feedRef = useRef<HTMLDivElement>(null)

  const isStaff = Boolean(me?.id && !me?.party_id)

  const threadsQ = useQuery({
    queryKey: ['chat-threads'],
    enabled: isStaff,
    queryFn: () => get<ThreadSummary[]>('/api/chat/threads'),
    refetchInterval: 10_000,
  })

  const threads = useMemo(() => {
    const raw = threadsQ.data ?? []
    return [...raw].sort((a, b) => {
      if ((a.unread > 0) !== (b.unread > 0)) return a.unread > 0 ? -1 : 1
      const at = a.last_message?.created_at || ''
      const bt = b.last_message?.created_at || ''
      return bt.localeCompare(at)
    })
  }, [threadsQ.data])

  const totalUnread = useMemo(
    () => threads.reduce((sum, t) => sum + (t.muted ? 0 : Number(t.unread || 0)), 0),
    [threads],
  )

  useEffect(() => {
    if (autoPickedRef.current || !threads.length) return
    autoPickedRef.current = true
    setSelectedId(threads[0]!.id)
  }, [threads])

  const activeThread = useMemo(
    () => threads.find(t => t.id === selectedId) ?? threads[0] ?? null,
    [threads, selectedId],
  )

  const msgsQ = useQuery({
    queryKey: ['quick-inside-msgs', activeThread?.id],
    enabled: isStaff && Boolean(activeThread?.id),
    queryFn: () => get<{ messages: MsgRow[] }>(`/api/chat/threads/${activeThread!.id}/messages`),
    refetchInterval: 5_000,
  })

  const recentMsgs = useMemo(() => (msgsQ.data?.messages ?? []).slice(-6), [msgsQ.data?.messages])

  useEffect(() => {
    if (!isStaff) return
    return subscribeChat(e => {
      if (e.type === 'message' || e.type === 'thread' || e.type === 'update') {
        void qc.invalidateQueries({ queryKey: ['chat-threads'] })
        if (activeThread && (!e.thread_id || e.thread_id === activeThread.id)) {
          void qc.invalidateQueries({ queryKey: ['quick-inside-msgs', activeThread.id] })
        }
      }
    })
  }, [activeThread, isStaff, qc])

  useEffect(() => {
    const el = feedRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [recentMsgs.length, activeThread?.id])

  const enablePush = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushState('unsupported')
      return
    }
    try {
      const perm = await Notification.requestPermission()
      setPushState(perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'unknown')
      if (perm === 'granted') {
        await registerWebPush()
        toast.ok('Live browser push notifications enabled')
      }
    } catch {
      toast.error('Could not enable browser notifications')
    }
  }, [toast])

  const selectThread = (t: ThreadSummary) => {
    setSelectedId(t.id)
    if (t.unread > 0) {
      void post(`/api/chat/threads/${t.id}/read`)
        .then(() => {
          void qc.invalidateQueries({ queryKey: ['chat-threads'] })
          void qc.invalidateQueries({ queryKey: ['chat-unread'] })
        })
        .catch(() => {})
    }
  }

  const launchCall = async (video: boolean) => {
    if (!activeThread) return
    try {
      const label = activeThread.kind === 'dm' ? activeThread.other?.name || 'SWK Team' : activeThread.title || 'SWK Group'
      await startLiveKitCall({
        threadId: activeThread.id,
        title: label,
        video,
      })
    } catch (err: any) {
      toast.error(err?.message || 'Could not start the call')
    }
  }

  const sendQuick = async (e: React.FormEvent) => {
    e.preventDefault()
    const body = draft.trim()
    if (!body || !activeThread || sending) return
    setSending(true)
    try {
      await post(`/api/chat/threads/${activeThread.id}/messages`, { body })
      setDraft('')
      void qc.invalidateQueries({ queryKey: ['quick-inside-msgs', activeThread.id] })
      void qc.invalidateQueries({ queryKey: ['chat-threads'] })
    } catch (err: any) {
      toast.error(err?.message || 'Could not send message')
    } finally {
      setSending(false)
    }
  }

  if (!isStaff) return null

  const activeTitle = activeThread
    ? activeThread.kind === 'dm'
      ? activeThread.other?.name || 'Direct Message'
      : activeThread.title || 'SWK Properties Team'
    : 'SWK Inside'

  return (
    <section
      aria-label="SWK Inside Quick Live Chat"
      className="rounded-[18px] border-2 border-[#35658f]/35 dark:border-[#4ab1ed]/35 bg-white dark:bg-[#1d2832] shadow-[0_16px_42px_-22px_rgba(18,37,52,0.28)] overflow-hidden"
    >
      {/* Top Executive Header */}
      <div
        className="px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-white"
        style={{ background: 'linear-gradient(135deg, #2f5f8f 0%, #2f5f8f 62%, #35658f 100%)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Animated3dAppIcon src={BRAND.insideIcon} size={38} glow={false} alt="SWK Inside" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="m-0 font-display text-sm font-extrabold tracking-tight text-white">
                SWK Inside · Quick Live Chat &amp; Calls
              </h2>
              {totalUnread > 0 && (
                <span className="inline-flex items-center rounded-full bg-[#dc2626] px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                  {totalUnread > 99 ? '99+' : totalUnread} unread
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#e7f5fe]">
              Live team messages, instant push alerts &amp; 1-tap HD voice/video calls
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pushState !== 'unsupported' && pushState !== 'granted' && (
            <button
              type="button"
              onClick={() => void enablePush()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#35aded]/55 bg-[#35aded]/18 hover:bg-[#35aded]/30 px-2.5 py-1.5 text-[11px] font-bold text-[#e7f5fe] cursor-pointer transition"
            >
              <BellRing size={13} /> Enable Alerts
            </button>
          )}
          {pushState === 'granted' && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[10.5px] font-bold text-emerald-200">
              <Bell size={12} /> Alerts Live
            </span>
          )}
          <Link
            to="/get-inside"
            className="inline-flex items-center gap-1 rounded-lg border border-[#35aded]/45 bg-[#35aded]/18 hover:bg-[#35aded]/30 px-2.5 py-1.5 text-[11px] font-bold text-[#e7f5fe] no-underline transition"
          >
            <Download size={12} /> Get Inside App
          </Link>
          <Link
            to={activeThread ? `/chat?t=${activeThread.id}` : '/chat'}
            className="inline-flex items-center gap-1 rounded-lg bg-white/14 hover:bg-white/22 px-2.5 py-1.5 text-[11px] font-bold text-white no-underline transition"
          >
            Open Inside <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>

      {/* Unread-First Channel & DM Strip */}
      <div className="px-4 py-2.5 border-b border-[var(--line)] bg-[#f6f9fb] dark:bg-[#18232c] flex items-center gap-2 overflow-x-auto">
        {threads.slice(0, 8).map(t => {
          const isSel = activeThread?.id === t.id
          const label = t.kind === 'dm' ? (t.other?.name || 'Staff').split(' ')[0] : t.title || 'Team'
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => selectThread(t)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold border cursor-pointer transition ${
                isSel
                  ? 'bg-[#2f5f8f] text-white border-[#2f5f8f] dark:bg-[#1485c6] dark:border-[#1485c6]'
                  : t.unread > 0
                    ? 'bg-[#edf7fe] text-[#122534] border-[#108cce] dark:bg-[#25394a]/35 dark:text-white dark:border-[#4ab1ed]'
                    : 'bg-white text-[var(--ink)] border-[var(--line)] hover:border-[#35658f] dark:bg-[#232f3a]'
              }`}
            >
              {t.kind === 'dm' ? (
                <span className="relative size-4 rounded-full overflow-hidden bg-[#35658f] text-[9px] text-white inline-grid place-items-center shrink-0">
                  <StaffPhoto email={t.other?.email} className="size-full object-cover" fallback={label.slice(0, 1)} />
                </span>
              ) : (
                <Hash size={12} className={isSel ? 'text-[#096ca3]' : 'text-[#096ca3]'} />
              )}
              <span className="max-w-[120px] truncate">{label}</span>
              {t.unread > 0 && !t.muted && (
                <span className="rounded-full bg-[#dc2626] px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                  {t.unread}
                </span>
              )}
            </button>
          )
        })}
        {!threads.length && (
          <Link to="/chat" className="text-xs font-semibold text-[#096ca3] no-underline hover:underline inline-flex items-center gap-1">
            <Users size={13} /> Start a team chat or DM in SWK Inside
          </Link>
        )}
      </div>

      {/* Active Quick Thread Bar + 1-Tap Voice & Video Call Controls */}
      {activeThread && (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[var(--ink)] truncate">{activeTitle}</div>
              <div className="text-[11px] text-[var(--muted)]">
                {activeThread.kind === 'dm' ? 'Direct conversation' : 'Company Inside group'} · Live sync
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void launchCall(false)}
                title={`Voice call ${activeTitle}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#35658f]/30 bg-[#edf7fe] hover:bg-[#daeefc] dark:bg-[#25394a]/35 dark:hover:bg-[#25394a]/55 px-2.5 py-1.5 text-xs font-bold text-[#122534] dark:text-white cursor-pointer transition"
              >
                <Phone size={13} className="text-[#166534] dark:text-[#4ade80]" /> Voice
              </button>
              <button
                type="button"
                onClick={() => void launchCall(true)}
                title={`HD Video call ${activeTitle}`}
                className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-[#35658f] hover:bg-[#35658f] px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer transition"
              >
                <Video size={13} /> Video
              </button>
            </div>
          </div>

          {/* Live Message Feed */}
          <div
            ref={feedRef}
            className="max-h-[168px] overflow-y-auto rounded-xl border border-[var(--line)] bg-[#f8fafb] dark:bg-[#151f28] p-3 space-y-2"
          >
            {recentMsgs.length ? (
              recentMsgs.map(m => {
                const mine = m.user_id === me?.id
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-xl px-3 py-1.5 text-xs leading-relaxed ${
                        mine
                          ? 'bg-[#2f5f8f] text-white'
                          : 'bg-white dark:bg-[#172027] text-[var(--ink)] border border-[var(--line)]'
                      }`}
                    >
                      {!mine && (
                        <div className="text-[10px] font-extrabold text-[#096ca3] dark:text-[#6cc0f0] mb-0.5">
                          {m.name}
                        </div>
                      )}
                      <div>{previewOf(m as any)}</div>
                      <div className={`mt-0.5 flex items-center justify-end gap-1 text-[9.5px] ${mine ? 'text-white/60' : 'text-[var(--muted)]'}`}>
                        <span>{fmtDubaiTime(m.created_at)}</span>
                        {mine && <CheckCheck size={11} />}
                      </div>
                    </div>
                  </div>
                )
              })
            ) : (
              <div className="py-5 text-center text-xs text-[var(--muted)]">
                No recent messages yet. Send a quick note or start a voice/video call above.
              </div>
            )}
          </div>

          {/* Inline Quick-Send Bar */}
          <form onSubmit={e => void sendQuick(e)} className="flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder={`Message ${activeTitle}…`}
              className="flex-1 min-w-0 h-10 rounded-xl border border-[var(--line-strong)] bg-white dark:bg-[#232f3a] px-3.5 text-xs text-[var(--ink)] outline-none focus:border-[#35658f]"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              className="h-10 px-4 rounded-xl border-0 bg-[#2f5f8f] hover:bg-[#35658f] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Send size={13} /> Send
            </button>
          </form>
        </div>
      )}
    </section>
  )
}
