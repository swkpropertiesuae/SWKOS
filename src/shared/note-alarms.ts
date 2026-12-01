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
