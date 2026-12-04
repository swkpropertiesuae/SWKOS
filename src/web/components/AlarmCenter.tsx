import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { AlarmClock, Bell, Check, Clock3, StickyNote, X, type LucideIcon } from 'lucide-react'
import { get, put } from '../lib/api'
import { useMeta } from '../lib/meta'
import { NOTE_KINDS, PRIORITY_LABELS, dueOccurrence as sharedDue, priorityOf, time12, type NoteKind, type NotePriority } from '@shared/note-alarms'

/** One icon per kind and one colour per priority, used on the board, in the composer and in the pop-up. */
export const KIND_ICON: Record<NoteKind, LucideIcon> = { note: StickyNote, alert: Bell, alarm: AlarmClock }
export const PRIORITY_STYLE: Record<NotePriority, { bar: string; chip: string }> = {
  normal: { bar: '#64748b', chip: '' },
  important: { bar: '#b45309', chip: 'warn' },
  urgent: { bar: '#be123c', chip: 'down' },
}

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

export const dubaiNow = (): string => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Dubai' }).slice(0, 16).replace(' ', 'T')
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
        for (const f of fresh) new Notification(`${f.note.kind === 'alarm' ? '⏰' : '🔔'} ${NOTE_KINDS[f.note.kind]?.label ?? 'Alert'} · ${time12(f.occ.slice(11))} — ${f.note.title || 'Reminder'}`, { body: [f.note.body, f.note.mine ? '' : `From ${f.note.owner_name}`].filter(Boolean).join(' · '), tag: `swk-note-${f.note.id}` })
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
    const until = new Date(Date.now() + min * 60_000).toLocaleString('sv-SE', { timeZone: 'Asia/Dubai' }).slice(0, 16).replace(' ', 'T')
    writeState(keyOf(r.note.id, r.occ), `snooze:${until}`); close(r)
  }
  const done = async (r: Ringing) => {
    dismiss(r)
    if (r.note.repeat === 'none') { try { await put(`/api/home/notes/${r.note.id}`, { done: true }); void qc.invalidateQueries({ queryKey: ['home-notes'] }) } catch { /* stays open */ } }
  }

  if (!staff) return null
  return (
    <div className="pointer-events-none fixed right-3 top-[68px] z-[95] grid w-[min(380px,calc(100vw-24px))] gap-2.5 no-print" role="region" aria-label="Alerts and alarms" aria-live="assertive">
      <AnimatePresence>
        {ringing.map(r => {
          const Icon = KIND_ICON[r.note.kind] ?? Bell
          const pr = priorityOf(r.note.color), ps = PRIORITY_STYLE[pr]
          const label = NOTE_KINDS[r.note.kind]?.label ?? 'Alert'
          return (
            <motion.div key={`${r.note.id}-${r.occ}`} role="alertdialog" aria-label={`${label}: ${r.note.title || 'Reminder'}`}
              className="pointer-events-auto relative grid gap-3 overflow-hidden rounded-[16px] p-4 pl-5"
              style={{ background: 'var(--cb-float, #fff)', color: 'var(--cb-text, #121212)', boxShadow: 'var(--cb-shadow-pop, 0 20px 40px rgba(0,0,0,.25)), inset 0 0 0 1px var(--cb-line, #ddd)' }}
              initial={{ opacity: 0, y: -12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.18 } }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
              <span aria-hidden className="absolute inset-y-0 left-0 w-[5px]" style={{ background: ps.bar }} />
              <div className="flex items-start gap-3">
                <motion.span className="grid h-10 w-10 flex-none place-items-center rounded-full text-white" style={{ background: ps.bar }}
                  animate={r.note.kind === 'alarm' ? { rotate: [0, -14, 14, -10, 10, 0] } : {}} transition={{ duration: 0.8, repeat: r.note.kind === 'alarm' ? Infinity : 0, repeatDelay: 1.2 }}>
                  <Icon size={19} aria-hidden />
                </motion.span>
                <div className="min-w-0 flex-1">
                  <p className="m-0 flex flex-wrap items-center gap-x-1.5 text-[11.5px] font-bold uppercase tracking-[0.05em] opacity-70">
                    <span>{pr === 'normal' ? label : `${PRIORITY_LABELS[pr]} ${label.toLowerCase()}`}</span><span aria-hidden>·</span><span>{time12(r.occ.slice(11))}</span>
                  </p>
                  <b className="block text-[15.5px] leading-snug">{r.note.title || r.note.body.slice(0, 80) || 'Reminder'}</b>
                  {r.note.title && r.note.body && <p className="m-0 mt-0.5 whitespace-pre-wrap text-[13px] opacity-80">{r.note.body}</p>}
                  {!r.note.mine && <p className="m-0 mt-1 text-[12px] opacity-60">From {r.note.owner_name}</p>}
                </div>
                <button type="button" className="grid h-8 w-8 place-items-center rounded-full border-0 bg-transparent hover:bg-black/5" aria-label="Close" title="Close (it will not ring again)" onClick={() => dismiss(r)}><X size={16} /></button>
              </div>
              <div className="grid gap-1.5">
                <button type="button" className="btn sm w-full justify-center" onClick={() => void done(r)}><Check size={14} /> {r.note.repeat === 'none' ? 'Done' : 'Done for today'}</button>
                <div className="flex items-center gap-1.5">
                  <span className="flex items-center gap-1 text-[12px] font-semibold opacity-70"><Clock3 size={13} aria-hidden /> Remind me in</span>
                  <button type="button" className="btn outline sm flex-1 justify-center" onClick={() => snooze(r, 5)}>5 min</button>
                  <button type="button" className="btn outline sm flex-1 justify-center" onClick={() => snooze(r, 15)}>15 min</button>
                  <button type="button" className="btn outline sm flex-1 justify-center" onClick={() => snooze(r, 60)}>1 hour</button>
                </div>
              </div>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
