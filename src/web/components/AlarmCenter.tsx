import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { AlarmClock, Bell, Check, Clock3, StickyNote, X } from 'lucide-react'
import { get, put } from '../lib/api'
import { useMeta } from '../lib/meta'
import { dueOccurrence as sharedDue } from '@shared/note-alarms'

/**
 * Pop-up alerts and alarms from sticky notes, on every screen.
 * Times are Dubai time ("YYYY-MM-DDTHH:mm"). An alert pops up with one chime; an alarm rings until it is
 * dismissed or snoozed (up to a minute), and both also raise a browser notification when allowed.
 * Which occurrence has already rung is remembered on this device, so a repeating alarm rings once per day.
 */
export interface HomeNote {
  id: number; title: string; body: string; color: string; kind: 'note' | 'alert' | 'alarm'; remind_at: string | null
  repeat: 'none' | 'daily' | 'weekdays' | 'weekly'; pinned: boolean; broadcast: boolean; for_user_id: number | null; for_name: string | null
  owner_id: number; owner_name: string; done: boolean; mine: boolean; created_at: string; updated_at: string
}

const toDubai = (d: Date): string => d.toLocaleString('sv-SE', { timeZone: 'Asia/Dubai' }).slice(0, 16).replace(' ', 'T')
export const dubaiNow = (): string => toDubai(new Date())
/** Dubai time `min` minutes from now, as "YYYY-MM-DDTHH:mm". */
export const dubaiIn = (min: number): string => toDubai(new Date(Date.now() + min * 60_000))

/** One vocabulary for notes, pop-ups and alarms, used by the board, the composer and the ringing pop-up. */
export const KIND_META = {
  note: { label: 'Note', hint: 'Stays on the board, no sound', Icon: StickyNote, color: 'yellow' },
  alert: { label: 'Pop-up', hint: 'Pops up on screen once', Icon: Bell, color: 'blue' },
  alarm: { label: 'Alarm', hint: 'Rings until someone answers', Icon: AlarmClock, color: 'pink' },
} as const
export const kindMeta = (k: string) => KIND_META[k as keyof typeof KIND_META] ?? KIND_META.note
export const REPEAT_LABEL: Record<string, string> = { none: 'Once', daily: 'Every day', weekdays: 'Working days (Mon–Sat)', weekly: 'Every week' }

/** "Today 15:30", "Tomorrow 09:00", "Thu 11 Dec 09:00". */
export function friendlyWhen(at: string, now = dubaiNow()): string {
  const day = at.slice(0, 10), time = at.slice(11, 16)
  const diff = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${now.slice(0, 10)}T00:00:00Z`)) / 86_400_000)
  if (diff === 0) return `Today ${time}`
  if (diff === 1) return `Tomorrow ${time}`
  if (diff === -1) return `Yesterday ${time}`
  return `${new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })} ${time}`
}
/** The occurrence of a note that is due now (or null). The rule is shared with the server push sender. */
export function dueOccurrence(n: HomeNote, now = dubaiNow()): string | null { return sharedDue(n, now) }

const keyOf = (id: number, occ: string) => `swk.alarm.${id}.${occ}`
const readState = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const writeState = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

export async function ensureAlarmPermission() {
  try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission() } catch { /* not supported */ }
}

let audioCtx: AudioContext | null = null
function chime(times = 1) {
  try {
    audioCtx ??= new (window.AudioContext || (window as any).webkitAudioContext)()
    const ctx = audioCtx
    if (ctx.state === 'suspended') void ctx.resume()
    for (let i = 0; i < times; i++) {
      for (const [f, off] of [[880, 0], [1320, 0.16]] as const) {
        const o = ctx.createOscillator(), g = ctx.createGain()
        o.type = 'sine'; o.frequency.value = f
        const t = ctx.currentTime + i * 0.55 + off
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4)
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.42)
      }
    }
  } catch { /* audio blocked until the user interacts with the page */ }
}

interface Ringing { note: HomeNote; occ: string }

export function AlarmCenter() {
  const { me } = useMeta()
  const qc = useQueryClient()
  const staff = !!me && !me.party_id && !me.mustChangePassword
  const q = useQuery({ queryKey: ['home-notes'], queryFn: () => get<{ notes: HomeNote[] }>('/api/home/notes'), enabled: staff, refetchInterval: 60_000, staleTime: 30_000 })
  const [ringing, setRinging] = useState<Ringing[]>([])
  const ringTimer = useRef<number | null>(null)

  const check = useCallback(() => {
    const notes = q.data?.notes ?? []
    const now = dubaiNow()
    const fresh: Ringing[] = []
    for (const n of notes) {
      const occ = dueOccurrence(n, now)
      if (!occ) continue
      const st = readState(keyOf(n.id, occ))
      if (st === 'fired' || st === 'dismissed') continue
      if (st?.startsWith('snooze:') && st.slice(7) > now) continue
      writeState(keyOf(n.id, occ), 'fired')
      fresh.push({ note: n, occ })
    }
    if (!fresh.length) return
    setRinging(r => [...r.filter(x => !fresh.some(f => f.note.id === x.note.id)), ...fresh].slice(-5))
    chime(fresh.some(f => f.note.kind === 'alarm') ? 3 : 1)
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        for (const f of fresh) new Notification(`${kindMeta(f.note.kind).label}: ${f.note.title || 'Reminder'}`, { body: f.note.body || f.occ.replace('T', ' '), tag: `swk-note-${f.note.id}` })
      }
    } catch { /* notifications unavailable */ }
  }, [q.data])

  useEffect(() => {
    if (!staff) return
    check()
    const t = window.setInterval(check, 15_000)
    return () => window.clearInterval(t)
  }, [check, staff])

  // an alarm keeps ringing (every 4 s, for up to a minute) until it is dismissed or snoozed
  useEffect(() => {
    const alarms = ringing.filter(r => r.note.kind === 'alarm')
    if (!alarms.length) return
    let n = 0
    ringTimer.current = window.setInterval(() => { if (++n > 14) { if (ringTimer.current) window.clearInterval(ringTimer.current); return } chime(2) }, 4000)
    return () => { if (ringTimer.current) window.clearInterval(ringTimer.current) }
  }, [ringing])

  const close = (r: Ringing) => setRinging(x => x.filter(y => y !== r))
  const dismiss = (r: Ringing) => { writeState(keyOf(r.note.id, r.occ), 'dismissed'); close(r) }
  const snooze = (r: Ringing, min: number) => {
    const until = dubaiIn(min)
    writeState(keyOf(r.note.id, r.occ), `snooze:${until}`); close(r)
  }
  const done = async (r: Ringing) => {
    dismiss(r)
    if (r.note.repeat === 'none') { try { await put(`/api/home/notes/${r.note.id}`, { done: true }); void qc.invalidateQueries({ queryKey: ['home-notes'] }) } catch { /* stays open */ } }
  }

  if (!staff) return null
  return (
    <div
      className="pointer-events-none fixed left-3 right-3 sm:left-auto sm:right-4 z-[125] grid sm:w-[min(384px,calc(100vw-32px))] gap-2.5 no-print"
      style={{ top: 'calc(66px + var(--swk-safe-top, env(safe-area-inset-top, 0px)))' }}
      role="region"
      aria-label="Alerts and alarms"
      aria-live="assertive"
    >
      <AnimatePresence>
        {ringing.map(r => {
          const { Icon, label } = kindMeta(r.note.kind)
          const isAlarm = r.note.kind === 'alarm'
          return (
            <motion.div key={`${r.note.id}-${r.occ}`} role="alertdialog" aria-label={r.note.title || 'Alert'}
              className={`pointer-events-auto grid gap-2 rounded-[20px] p-4 border-2 shadow-xl ${
                isAlarm
                  ? 'border-[#e11d48] bg-[var(--card)] text-[var(--ink)]'
                  : 'border-[#1d4ed8] bg-[var(--card)] text-[var(--ink)]'
              }`}
              initial={{ opacity: 0, y: -12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.18 } }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
              <div className="flex items-start gap-3">
                <motion.span className={`grid h-10 w-10 flex-none place-items-center rounded-full text-white ${isAlarm ? 'bg-[#e11d48]' : 'bg-[#144272]'}`}
                  animate={isAlarm ? { rotate: [0, -14, 14, -10, 10, 0] } : {}} transition={{ duration: 0.8, repeat: isAlarm ? Infinity : 0, repeatDelay: 1.2 }}>
                  <Icon size={19} aria-hidden />
                </motion.span>
                <div className="min-w-0 flex-1">
                  <p className={`m-0 text-[11px] font-extrabold uppercase tracking-[0.06em] ${isAlarm ? 'text-[#be123c] dark:text-[#fda4af]' : 'text-[#144272] dark:text-[#7dd3fc]'}`}>{label} · {r.occ.slice(11)} · {r.note.mine ? 'from you' : `from ${r.note.owner_name}`}</p>
                  <b className="block text-[15px] leading-snug text-[var(--ink)] break-words">{r.note.title || 'Reminder'}</b>
                  {r.note.body && <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-[13px] text-[var(--body)]">{r.note.body}</p>}
                </div>
                <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-0 bg-[var(--soft)] text-[var(--ink)] hover:bg-[var(--hover)] cursor-pointer" aria-label="Dismiss" onClick={() => dismiss(r)}><X size={16} /></button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className="btn sm" onClick={() => void done(r)}><Check size={13} /> {r.note.repeat === 'none' ? 'Done' : 'Done for today'}</button>
                <button type="button" className="btn outline sm" onClick={() => snooze(r, 10)}><Clock3 size={13} /> Remind me in 10 min</button>
                <button type="button" className="btn outline sm" onClick={() => snooze(r, 60)}>In 1 hour</button>
              </div>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
