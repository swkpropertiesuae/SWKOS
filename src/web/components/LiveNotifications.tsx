import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveSync } from '../lib/useLiveSync'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Bell, CheckCircle2, Inbox, PhoneCall, ShieldAlert, Siren, X } from 'lucide-react'
import { get } from '../lib/api'
import { buildStreamUrl, chime, desktopAlert, vibrateAlert } from '../lib/chatLive'

type N = { id: number; kind: string; title: string; body?: string; link?: string; created_at: string }

const ICON: Record<string, typeof Bell> = {
  sos: Siren,
  call: PhoneCall,
  approval: ShieldAlert,
  withdrawal: ShieldAlert,
  audit: ShieldAlert,
  warn: AlertTriangle,
  success: CheckCircle2,
  enquiry: Inbox,
  info: Bell,
}

const KIND_LABEL: Record<string, string> = {
  sos: 'SOS',
  call: 'Incoming call',
  approval: 'Approval needed',
  withdrawal: 'Withdrawal',
  lead: 'New lead',
  enquiry: 'Enquiry',
  task: 'Task',
  viewing: 'Viewing',
  audit: 'Important',
  warn: 'Warning',
}

/** These wait for an answer; the others close by themselves. */
const STAY = new Set(['enquiry', 'sos', 'call', 'approval', 'withdrawal', 'audit', 'warn'])

/**
 * Pop-up in the middle of the screen the moment something happens, with no refresh. The page behind stays usable.
 * Uses cookie auth on web and one-time /api/auth/stream-ticket on mobile x-swk-session,
 * automatically reconnecting on drop alongside a 15-second poll fallback.
 */
export function LiveNotifications() {
  const [items, setItems] = useState<N[]>([])
  const seen = useRef<number>(Number.MAX_SAFE_INTEGER)
  const dismissTimers = useRef<number[]>([])
  const nav = useNavigate()
  const qc = useQueryClient()
  useLiveSync()

  useEffect(() => {
    return () => {
      for (const id of dismissTimers.current) window.clearTimeout(id)
      dismissTimers.current = []
    }
  }, [])

  const handle = useCallback(
    (n: N, silent = false) => {
      if (n.id <= seen.current) return
      seen.current = n.id
      void qc.invalidateQueries({ queryKey: ['notifications'] })
      void qc.invalidateQueries({ queryKey: ['pulse'] })
      if (silent) return
      vibrateAlert()
      if (n.kind === 'sos' || n.kind === 'call' || n.kind === 'approval' || n.kind === 'audit' || n.kind === 'enquiry') {
        chime()
      }
      setItems(a => [n, ...a].slice(0, 4))
      if (!STAY.has(n.kind)) {
        const tid = window.setTimeout(() => {
          dismissTimers.current = dismissTimers.current.filter(x => x !== tid)
          setItems(a => a.filter(x => x.id !== n.id))
        }, 9000)
        dismissTimers.current.push(tid)
      }
      if (document.hidden) {
        void desktopAlert(n.title, n.body || '', `swk-ops-${n.id}`, () => {
          if (n.link) nav(n.link)
        })
      }
    },
    [qc, nav],
  )

  useEffect(() => {
    let es: EventSource | null = null
    let stopped = false
    let timer: number | null = null
    let backoff = 1500

    // Remember current highest ID so only new notifications pop up (never replay historical backlog)
    void get<{ rows: N[] }>('/api/notifications')
      .then(r => {
        const top = Math.max(0, ...r.rows.map(x => x.id))
        seen.current = seen.current === Number.MAX_SAFE_INTEGER ? top : Math.max(seen.current, top)
      })
      .catch(() => {
        if (seen.current === Number.MAX_SAFE_INTEGER) seen.current = 0
      })

    const connect = async () => {
      if (stopped || es || typeof EventSource === 'undefined') return
      const url = await buildStreamUrl('/api/notifications/stream')
      if (stopped) return
      const next = new EventSource(url)
      es = next
      next.onopen = () => {
        backoff = 1500
      }
      next.addEventListener('notification', e => {
        try {
          backoff = 1500
          handle(JSON.parse((e as MessageEvent).data))
        } catch {
          /* ignore */
        }
      })
      next.onerror = () => {
        if (es === next) {
          next.close()
          es = null
        }
        if (stopped || timer !== null) return
        const wait = backoff
        backoff = Math.min(20_000, backoff * 2)
        timer = window.setTimeout(() => {
          timer = null
          void connect()
        }, wait)
      }
    }

    const onOnline = () => {
      if (!es && !stopped) {
        if (timer !== null) {
          window.clearTimeout(timer)
          timer = null
        }
        backoff = 1500
        void connect()
      }
    }

    void connect()
    window.addEventListener('online', onOnline)

    const poll = window.setInterval(() => {
      if (stopped || document.hidden || (es && es.readyState === EventSource.OPEN)) return
      void get<{ rows: N[] }>('/api/notifications')
        .then(r => [...r.rows].sort((a, b) => a.id - b.id).forEach(n => handle(n)))
        .catch(() => {})
    }, 15000)

    return () => {
      stopped = true
      if (timer !== null) window.clearTimeout(timer)
      window.removeEventListener('online', onOnline)
      es?.close()
      clearInterval(poll)
    }
  }, [handle])

  const open = (n: N) => {
    setItems(a => a.filter(x => x.id !== n.id))
    if (n.link) nav(n.link)
  }

  const close = (id: number) => setItems(a => a.filter(x => x.id !== id))
  return (
    <div className="swk-live-stack no-print" aria-live="assertive" aria-label="New notifications">
      <AnimatePresence initial={false}>
        {items.length > 0 && (
          <motion.section key="popup" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.18 }} className="swk-live-card" role="alertdialog" aria-label="Notification">
            {items.map(n => {
              const I = ICON[n.kind] ?? Bell
              const urgent = n.kind === 'sos' || n.kind === 'call'
              return (
                <div key={n.id} className="swk-live-body">
                  <span className={`swk-live-ic ${urgent ? 'is-urgent' : ''}`}><I size={20} /></span>
                  <div className="swk-live-tx">
                    <span className="swk-live-kind">{KIND_LABEL[n.kind] || 'Notification'}</span>
                    <b>{n.title}</b>
                    {n.body ? <small>{n.body}</small> : null}
                    <div className="mt-2 flex gap-2">
                      {n.link && <button type="button" className="btn sm" onClick={() => open(n)}>Open</button>}
                      <button type="button" className="btn outline sm" onClick={() => close(n.id)}>{STAY.has(n.kind) ? 'Later' : 'Close'}</button>
                    </div>
                  </div>
                </div>
              )
            })}
            {items.length > 1 && <button type="button" className="swk-live-all" onClick={() => setItems([])}><X size={14} /> Close all {items.length}</button>}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  )
}
