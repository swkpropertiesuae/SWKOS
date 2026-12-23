import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { MessagesSquare, Send, X } from 'lucide-react'
import { get, post } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'
import {
  chatState,
  chime,
  desktopAlert,
  previewOf,
  registerWebPush,
  setActiveOutboxUser,
  subscribeChat,
  syncAppBadge,
  vibrateAlert,
  type ChatEvent,
} from '../lib/chatLive'
import { StaffPhoto } from './ui/staff-photo'

type Banner = {
  key: number
  thread_id: number
  title: string
  sender: string
  text: string
  group: boolean
  user_id: number
}

/**
 * WhatsApp-style alerts for Inside, mounted once in the shell: a chime + vibrate, a floating heads-up
 * banner with sender avatar, preview, tap-to-open AND inline Quick Reply, a desktop notification when
 * the tab is in the background, and live unread badges in the tab title, OS app icon, and top bar.
 */
export function ChatNotifier({ headless = false }: { headless?: boolean } = {}) {
  const qc = useQueryClient()
  const nav = useNavigate()
  const loc = useLocation()
  const toast = useToast()
  const [banners, setBanners] = useState<Banner[]>([])
  const [drafts, setDrafts] = useState<Record<number, string>>({})
  const [focusedThreadId, setFocusedThreadId] = useState<number | null>(null)
  const [sendingThreadId, setSendingThreadId] = useState<number | null>(null)
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts
  const focusedRef = useRef(focusedThreadId)
  focusedRef.current = focusedThreadId

  const { me } = useMeta()
  const meId = useRef(me?.id)
  meId.current = me?.id
  const isStaff = !!me?.id && !me?.party_id

  const unread =
    useQuery({
      queryKey: ['chat-unread'],
      enabled: isStaff,
      queryFn: () => get<{ unread: number }>('/api/chat/unread'),
      refetchInterval: 60000,
    }).data?.unread ?? 0
  const people = useQuery({
    queryKey: ['chat-people'],
    enabled: isStaff,
    queryFn: () => get<{ id: number; email: string }[]>('/api/chat/people'),
    staleTime: 300000,
  }).data

  useEffect(() => () => syncAppBadge(0), [])

  useEffect(() => {
    syncAppBadge(isStaff ? unread : 0)
  }, [unread, loc.pathname, isStaff])

  useEffect(() => {
    setActiveOutboxUser(isStaff ? me?.id ?? null : null)
    return () => setActiveOutboxUser(null)
  }, [isStaff, me?.id])

  useEffect(() => {
    if (isStaff && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      void registerWebPush()
    }
  }, [isStaff])

  useEffect(() => {
    if (!isStaff) return
    let unmounted = false
    const activeTimers = new Set<number>()
    const unsub = subscribeChat((e: ChatEvent) => {
        if (e.type === 'presence') {
          void qc.invalidateQueries({ queryKey: ['chat-people'] })
          return
        }
        if (e.type === 'typing' || e.type === 'call') return
        void qc.invalidateQueries({ queryKey: ['chat-unread'] })
        if (e.type !== 'message') return
        if (e.message.user_id === meId.current || e.message.kind === 'system') return
        if (e.replay) return
        const watching = chatState.activeChat === e.thread_id && !document.hidden
        if (e.muted || watching) return

        chime()
        vibrateAlert()
        const text = previewOf(e.message)
        const b: Banner = {
          key: e.message.id,
          thread_id: e.thread_id,
          title: e.thread_title,
          sender: e.message.name,
          text,
          group: e.group,
          user_id: e.message.user_id,
        }
        setBanners(a => [b, ...a.filter(x => x.thread_id !== b.thread_id)].slice(0, 3))
        const scheduleDismiss = () => {
          const tid = window.setTimeout(() => {
            activeTimers.delete(tid)
            if (unmounted) return
            if (focusedRef.current === b.thread_id || (draftsRef.current[b.thread_id] ?? '').trim()) {
              scheduleDismiss()
              return
            }
            setBanners(a => a.filter(x => x.key !== b.key))
          }, 9000)
          activeTimers.add(tid)
        }
        scheduleDismiss()
        if (document.hidden) {
          void desktopAlert(
            e.group ? e.thread_title : e.message.name,
            e.group ? `${e.message.name}: ${text}` : text,
            `swk-chat-${e.thread_id}`,
            () => nav(`/chat?t=${e.thread_id}`),
          )
        }
      })
    return () => {
      unmounted = true
      unsub()
      for (const tid of activeTimers) window.clearTimeout(tid)
      activeTimers.clear()
    }
  }, [qc, nav, isStaff])

  if (!isStaff) return null

  const sendQuickReply = async (b: Banner) => {
    const body = (drafts[b.thread_id] ?? '').trim()
    if (!body || sendingThreadId === b.thread_id) return
    setSendingThreadId(b.thread_id)
    try {
      await post(`/api/chat/threads/${b.thread_id}/messages`, { body })
      void post(`/api/chat/threads/${b.thread_id}/read`).catch(() => {})
      setDrafts(d => {
        const next = { ...d }
        delete next[b.thread_id]
        return next
      })
      setBanners(a => a.filter(x => x.thread_id !== b.thread_id))
      void qc.invalidateQueries({ queryKey: ['chat-unread'] })
      void qc.invalidateQueries({ queryKey: ['chat-threads'] })
      void qc.invalidateQueries({ queryKey: ['chat-msgs', b.thread_id] })
      toast.ok('Reply sent')
    } catch (err: any) {
      toast.error(err?.message || 'Could not send reply')
    } finally {
      setSendingThreadId(null)
    }
  }

  const bannerStack = (
    <div
      className="pointer-events-none fixed left-3 right-3 sm:left-auto sm:right-4 z-[122] flex sm:w-[min(390px,calc(100vw-32px))] flex-col gap-2 no-print"
      style={{ top: 'calc(66px + var(--swk-safe-top, env(safe-area-inset-top, 0px)))' }}
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {banners.map(b => (
          <motion.div
            key={b.thread_id}
            layout
            initial={{ opacity: 0, y: -16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="pointer-events-auto rounded-xl border-2 border-[#1d5057]/60 dark:border-[#64abb4]/60 bg-[var(--card)] text-[var(--ink)] p-3 shadow-[0_16px_40px_rgba(17,50,54,0.28)]"
            role="status"
          >
            <div className="flex items-start gap-3">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-start gap-3 border-0 bg-transparent p-0 text-left cursor-pointer"
                onClick={() => {
                  setBanners(a => a.filter(x => x.thread_id !== b.thread_id))
                  nav(headless ? `/inside?tab=chat&t=${b.thread_id}` : `/chat?t=${b.thread_id}`)
                }}
              >
                <span className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#16393D] text-[13px] font-semibold text-[#74c0ca]">
                  <StaffPhoto
                    email={people?.find(p => p.id === b.user_id)?.email}
                    className="size-full object-cover object-top"
                    fallback={b.sender
                      .split(' ')
                      .map(s => s[0])
                      .slice(0, 2)
                      .join('')}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <b className="truncate text-[14px] font-bold text-[var(--ink)]">{b.group ? b.title : b.sender}</b>
                    <span className="ml-auto shrink-0 text-[10.5px] font-bold text-[#1d5057] dark:text-[#95dbe4]">now</span>
                  </span>
                  <span className="line-clamp-2 text-[13px] text-[var(--body)]">
                    {b.group && <b className="font-semibold text-[var(--ink)]">{b.sender}: </b>}
                    {b.text}
                  </span>
                  <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Inside · tap to open
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label="Dismiss"
                className="flex size-7 shrink-0 items-center justify-center rounded-full border-0 bg-[var(--soft)] text-[var(--ink)] hover:bg-[var(--hover)] cursor-pointer"
                onClick={() => setBanners(a => a.filter(x => x.thread_id !== b.thread_id))}
              >
                <X size={14} />
              </button>
            </div>
            <form
              className="mt-2.5 flex items-center gap-1.5"
              onSubmit={e => {
                e.preventDefault()
                void sendQuickReply(b)
              }}
            >
              <input
                type="text"
                value={drafts[b.thread_id] ?? ''}
                onChange={e => setDrafts(d => ({ ...d, [b.thread_id]: e.target.value }))}
                onFocus={() => setFocusedThreadId(b.thread_id)}
                onBlur={() => setFocusedThreadId(k => (k === b.thread_id ? null : k))}
                placeholder="Quick reply…"
                aria-label={`Quick reply to ${b.group ? b.title : b.sender}`}
                className="h-9 min-w-0 flex-1 rounded-full border border-[var(--line-strong)] bg-[var(--soft)] px-3 text-[16px] sm:text-[13px] text-[var(--ink)] outline-none focus:border-[#1d5057] focus:bg-[var(--card)]"
              />
              <button
                type="submit"
                disabled={!(drafts[b.thread_id] ?? '').trim() || sendingThreadId === b.thread_id}
                aria-label="Send quick reply"
                className="flex size-9 shrink-0 items-center justify-center rounded-full border-0 bg-[#1d5057] text-white transition-transform active:scale-95 disabled:opacity-40 cursor-pointer"
              >
                <Send size={13} />
              </button>
            </form>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )

  return (
    <>
      {!headless && (
        <Link to="/chat" className="swk-tbtn relative !hidden md:!grid" aria-label={`Inside messenger, ${unread} unread`} title="Inside messenger">
          <MessagesSquare size={17} />
          {unread > 0 && (
            <span className="count">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Link>
      )}
      {typeof document !== 'undefined' ? createPortal(bannerStack, document.body) : bannerStack}
    </>
  )
}
