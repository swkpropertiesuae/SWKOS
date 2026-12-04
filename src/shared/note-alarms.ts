/**
 * When a sticky-note alert or alarm is due. Shared by the browser pop-up (AlarmCenter) and the server push
 * sender, so both ring for the same occurrence. Times are Dubai local "YYYY-MM-DDTHH:mm".
 */
export interface AlarmNote { kind: string; remind_at: string | null; repeat: 'none' | 'daily' | 'weekdays' | 'weekly' | string; done?: boolean }

export const dubaiNowFrom = (d: Date): string => {
  const t = new Date(d.getTime() + 4 * 3600_000).toISOString()
  return t.slice(0, 16)
}
const addDays = (date: string, n: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()

/** The occurrence of a note that is due at `now` (or null), as "YYYY-MM-DDTHH:mm". Working days are Mon–Sat. */
export function dueOccurrence(n: AlarmNote, now: string): string | null {
  if (!n.remind_at || n.kind === 'note' || n.done) return null
  if (n.repeat === 'none') return n.remind_at <= now ? n.remind_at : null
  const time = n.remind_at.slice(11, 16), start = n.remind_at.slice(0, 10)
  for (let back = 0; back < 8; back++) {
    const day = addDays(now.slice(0, 10), -back)
    if (day < start) return null
    const occ = `${day}T${time}`
    if (occ > now) continue
    const wd = weekday(day)
    if (n.repeat === 'weekdays' && wd === 0) continue
    if (n.repeat === 'weekly' && wd !== weekday(start)) continue
    return back <= 1 ? occ : null
  }
  return null
}

/** Minutes between two "YYYY-MM-DDTHH:mm" stamps. */
export const minutesBetween = (a: string, b: string) => (Date.parse(`${b}:00Z`) - Date.parse(`${a}:00Z`)) / 60000

/* ------------------------------------------------------------------ one set of words, used everywhere
 * The board, the composer, the pop-up and the phone push all describe a note with these labels,
 * so a person sees the same words wherever the message reaches them. */
export type NoteKind = 'note' | 'alert' | 'alarm'
export const NOTE_KINDS: Record<NoteKind, { label: string; hint: string }> = {
  note: { label: 'Note', hint: 'Stays on the board. No sound.' },
  alert: { label: 'Alert', hint: 'Pops up once with a chime at the time you choose.' },
  alarm: { label: 'Alarm', hint: 'Rings until it is marked done or snoozed.' },
}
export const kindLabel = (k: string) => NOTE_KINDS[k as NoteKind]?.label ?? 'Note'

export const REPEAT_LABELS: Record<string, string> = { none: 'Once', daily: 'Every day', weekdays: 'Working days (Mon–Sat)', weekly: 'Every week' }

/** Priority is stored in the note's colour: blue = normal, yellow / orange = important, pink = urgent. */
export type NotePriority = 'normal' | 'important' | 'urgent'
export const PRIORITY_COLOR: Record<NotePriority, string> = { normal: 'blue', important: 'yellow', urgent: 'pink' }
export const priorityOf = (color: string | null | undefined): NotePriority =>
  color === 'pink' ? 'urgent' : color === 'yellow' || color === 'orange' ? 'important' : 'normal'
export const PRIORITY_LABELS: Record<NotePriority, string> = { normal: 'Normal', important: 'Important', urgent: 'Urgent' }

/** "10:30" → "10:30 AM". */
export function time12(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A date in plain words, relative to today (Dubai): "Today", "Tomorrow", "Mon 7 Dec". */
export function dayWords(date: string, now: string): string {
  const today = now.slice(0, 10)
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  if (date === addDays(today, -1)) return 'Yesterday'
  const d = new Date(`${date}T00:00:00Z`)
  return `${DAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${date.slice(0, 4) !== today.slice(0, 4) ? ` ${date.slice(0, 4)}` : ''}`
}

/** When a note goes off, in plain words: "Today at 10:30 AM", "Every working day at 10:30 AM (from Mon 7 Dec)". */
export function whenWords(remindAt: string | null | undefined, repeat: string, now: string): string {
  if (!remindAt) return ''
  const t = time12(remindAt.slice(11, 16)), date = remindAt.slice(0, 10)
  if (!repeat || repeat === 'none') return `${dayWords(date, now)} at ${t}`
  const every = repeat === 'daily' ? 'Every day' : repeat === 'weekdays' ? 'Every working day' : `Every ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday(date)]}`
  return `${every} at ${t}${date > now.slice(0, 10) ? ` (starts ${dayWords(date, now)})` : ''}`
}
