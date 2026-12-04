import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { ArrowRight, Check, CheckCircle2, ClipboardList, Clock3, Megaphone, Pin, Plus, StickyNote, Trash2, Trophy, User, Users, X } from 'lucide-react'
import { del, get, post, put } from '../lib/api'
import { useToast } from '../lib/toast'
import { cls, fmtMoney } from '../lib/format'
import { KIND_ICON, PRIORITY_STYLE, dubaiNow, ensureAlarmPermission, type HomeNote } from './AlarmCenter'
import { useMeta } from '../lib/meta'
import { useDialogs } from '../ui/kit'
import { NOTE_KINDS, PRIORITY_COLOR, PRIORITY_LABELS, REPEAT_LABELS, priorityOf, whenWords, type NoteKind, type NotePriority } from '@shared/note-alarms'
import { StaffPhoto } from './ui/staff-photo'

const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]

/* ------------------------------------------------------------------ types */
interface StaffRow { user_id: number; name: string; designation: string | null; dept: string; daily_tasks: number; due_today: number; overdue: number; open_tasks: number; completed_today: number; closings_mtd: number; closing_value_mtd: number | null }
interface Dept { key: string; label: string; staff: StaffRow[]; totals: { daily_tasks: number; completed_today: number; closings_mtd: number; closing_value_mtd: number | null } }
interface Board { date: string; month_start: string; departments: Dept[]; can_assign: boolean; show_money: boolean }
interface FeedTask { id: number; title: string; status: string; priority: string; due_date: string | null; kind: string; completed_at: string | null; link_label: string | null; from_id: number | null; from_name: string | null; to_id: number | null; to_name: string | null; overdue: boolean; mine: boolean }

const DEPT_META: Record<string, { bar: string; chipClass: string }> = {
  OFFPLAN: { bar: '#9a7b4f', chipClass: 'bg-[#f7f3eb] text-[#7a5f39] dark:bg-[#c8a870]/16 dark:text-[#e6d5b8]' },
  SECONDARY: { bar: '#1e3a5f', chipClass: 'bg-[#f2f4f7] text-[#1e3a5f] dark:bg-white/10 dark:text-[#cbd5e1]' },
  LEASING: { bar: '#166534', chipClass: 'bg-[#ecfdf5] text-[#166534] dark:bg-[#166534]/25 dark:text-[#6ee7a0]' },
  UNASSIGNED: { bar: '#78716c', chipClass: 'bg-[#f3f2ee] text-[#525b66] dark:bg-white/10 dark:text-[#a1a8b3]' },
}
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('')

/* ------------------------------------------------------------------ the board */
export function HomeBoard() {
  return (
    <section aria-label="Today across the departments" className="grid gap-4">
      <DepartmentBoard />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <TaskFlow />
        <StickyWall />
      </div>
    </section>
  )
}

function DepartmentBoard() {
  const qc = useQueryClient(); const toast = useToast()
  const q = useQuery({ queryKey: ['home-board'], queryFn: () => get<Board>('/api/home/board'), refetchInterval: 60_000 })
  const [moving, setMoving] = useState<number | null>(null)
  if (q.isLoading) return <div className="cbx-pane p-5 text-sm cbx-muted">Loading today's board…</div>
  if (q.error || !q.data) return <div className="cbx-pane p-5 text-sm">Could not load the department board. <button type="button" className="btn outline sm" onClick={() => q.refetch()}>Retry</button></div>
  const b = q.data
  const all = b.departments.flatMap(d => d.staff)
  const move = async (user_id: number, dept: string) => {
    try { const next = await put<Board>('/api/home/board/assign', { user_id, dept }); qc.setQueryData(['home-board'], next); toast.ok('Department updated') }
    catch (e: any) { toast.error(e.message) } finally { setMoving(null) }
  }
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="cbx-h2 flex items-center gap-2"><StickyNote size={16} className="text-[#9a7b4f]" /> Today&apos;s board</h2>
          <p className="cbx-faint m-0 mt-0.5 text-[12.5px]">Daily tasks, tasks completed today and closings this month, for every person in each department.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="cbx-chip"><ClipboardList size={12} /> {all.reduce((s, x) => s + x.daily_tasks, 0)} daily tasks</span>
          <span className="cbx-chip up"><CheckCircle2 size={12} /> {all.reduce((s, x) => s + x.completed_today, 0)} done today</span>
          <span className="cbx-chip"><Trophy size={12} /> {all.reduce((s, x) => s + x.closings_mtd, 0)} closings this month</span>
        </div>
      </div>
      <div className="grid gap-3.5 md:grid-cols-3">
        {b.departments.map((d, i) => {
          const meta = DEPT_META[d.key] ?? DEPT_META.UNASSIGNED!
          return (
            <motion.article
              key={d.key}
              className={cls('relative overflow-hidden grid content-start gap-3 rounded-[14px] border border-line bg-card p-4 shadow-[var(--surface-raised)]', d.key === 'UNASSIGNED' && 'md:col-span-3')}
              initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EXPO, delay: 0.04 + i * 0.05 }}
            >
              <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px]" style={{ background: meta.bar }} />
              <header className="flex items-center justify-between gap-2 pt-0.5">
                <h3 className="m-0 text-[15px] font-bold tracking-[-0.015em] text-ink">{d.label}</h3>
                <span className={`rounded-[6px] px-2 py-0.5 text-[11px] font-bold ${meta.chipClass}`}>{d.staff.length} staff</span>
              </header>
              {d.key !== 'UNASSIGNED' && <dl className="m-0 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-[10px] border border-line bg-soft px-1 py-2"><dt className="text-[10.5px] font-semibold text-muted">Daily tasks</dt><dd className="m-0 font-mono-num text-[20px] font-bold leading-tight text-ink mt-0.5">{d.totals.daily_tasks}</dd></div>
                <div className="rounded-[10px] border border-line bg-soft px-1 py-2"><dt className="text-[10.5px] font-semibold text-muted">Completed</dt><dd className="m-0 font-mono-num text-[20px] font-bold leading-tight text-[#166534] mt-0.5">{d.totals.completed_today}</dd></div>
                <div className="rounded-[10px] border border-line bg-soft px-1 py-2"><dt className="text-[10.5px] font-semibold text-muted">Closings</dt><dd className="m-0 font-mono-num text-[20px] font-bold leading-tight text-ink mt-0.5">{d.totals.closings_mtd}</dd>{b.show_money && d.totals.closing_value_mtd ? <dd className="m-0 font-mono-num text-[10px] font-semibold text-muted">AED {fmtMoney(d.totals.closing_value_mtd, 0)}</dd> : null}</div>
              </dl>}
              {d.key === 'UNASSIGNED' && <p className="m-0 -mt-1 text-[12px] text-muted">These staff have no agent record with a department yet{b.can_assign ? ' — use "Move" to place them' : ''}.</p>}
              {d.staff.length === 0 ? (
                <p className="m-0 text-[12.5px] text-muted">Nobody in this department yet.{b.can_assign ? ' Use "Move" on a name to place staff here.' : ''}</p>
              ) : (
                <ul className={cls('m-0 grid list-none gap-1.5 p-0', d.key === 'UNASSIGNED' && 'sm:grid-cols-2 lg:grid-cols-3')}>
                  {d.staff.map(s => (
                    <li key={s.user_id} className="flex items-center gap-2 rounded-[10px] border border-line bg-soft px-2.5 py-1.5">
                      <span aria-hidden className="grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-full bg-[#121c2b] text-[10.5px] font-bold text-[#c8a870] ring-1 ring-[#c8a870]/40">
                        <StaffPhoto name={s.name} className="size-full object-cover object-top" fallback={initials(s.name)} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <b className="block truncate text-[13px] text-ink">{s.name}</b>
                        <small className="block truncate text-[11px] text-muted">{s.due_today} due today{s.overdue ? ` · ${s.overdue} late` : ''}</small>
                      </span>
                      <span className="flex gap-1 text-[11px] font-mono-num font-bold" aria-label={`${s.daily_tasks} daily tasks, ${s.completed_today} completed, ${s.closings_mtd} closings`}>
                        <span title="Daily tasks" className="rounded-[5px] border border-line bg-card px-1.5 text-ink">{s.daily_tasks}</span>
                        <span title="Completed today" className="rounded-[5px] bg-[#166534] px-1.5 text-white">{s.completed_today}</span>
                        <span title={b.show_money && s.closing_value_mtd ? `Closings this month · AED ${fmtMoney(s.closing_value_mtd, 0)}` : 'Closings this month'} className="rounded-[5px] bg-[#121c2b] px-1.5 text-[#e6d5b8]">{s.closings_mtd}</span>
                      </span>
                      {b.can_assign && (moving === s.user_id ? (
                        <select autoFocus className="h-7 rounded-[7px] border border-line bg-card px-2 text-[11.5px] font-semibold text-ink" defaultValue={s.dept} onBlur={() => setMoving(null)} onChange={e => void move(s.user_id, e.target.value)} aria-label={`Department for ${s.name}`}>
                          <option value="OFFPLAN">Off-Plan</option><option value="SECONDARY">Secondary</option><option value="LEASING">Leasing</option><option value="UNASSIGNED">None</option>
                        </select>
                      ) : (
                        <button type="button" className="h-7 rounded-[7px] border border-line bg-card px-2 text-[11px] font-semibold text-ink hover:border-ink cursor-pointer" onClick={() => setMoving(s.user_id)}>Move</button>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </motion.article>
          )
        })}
      </div>
      <p className="cbx-faint m-0 text-[11.5px]">Legend: <b>white</b> = daily tasks (due today + late) · <b>green</b> = completed today · <b>charcoal</b> = closings this month (from Agent Commissions). Staff are placed by their agent record&apos;s department{b.can_assign ? '; the Owner can move anyone with "Move"' : ''}.</p>
    </div>
  )
}

/* ------------------------------------------------------------------ assigned from → to */
function TaskFlow() {
  const q = useQuery({ queryKey: ['home-tasks'], queryFn: () => get<{ tasks: FeedTask[] }>('/api/home/tasks'), refetchInterval: 60_000 })
  const [tab, setTab] = useState<'open' | 'mine' | 'done'>('open')
  const rows = useMemo(() => (q.data?.tasks ?? []).filter(t => tab === 'done' ? t.status === 'Done' : tab === 'mine' ? t.mine && t.status !== 'Done' : t.status !== 'Done'), [q.data, tab])
  return (
    <div className="cbx-pane grid content-start gap-3 p-4 sm:p-5">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="cbx-h2 flex items-center gap-2"><ArrowRight size={16} /> Tasks · assigned from → to</h2>
        <div className="cbx-seg ml-auto" role="tablist" aria-label="Task filter">
          {([['open', 'Open'], ['mine', 'Assigned to me'], ['done', 'Done today']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
        </div>
      </header>
      {q.isLoading ? <p className="cbx-faint m-0 text-sm">Loading tasks…</p> : rows.length === 0 ? <p className="cbx-faint m-0 text-sm">No tasks here.</p> : (
        <ul className="m-0 grid max-h-[460px] list-none gap-1.5 overflow-y-auto p-0 pr-1">
          {rows.map(t => (
            <li key={t.id}>
              <Link to={`/e/tasks/${t.id}`} className="grid gap-1 rounded-[16px] bg-[var(--cb-glass-2)] px-3 py-2.5 text-inherit no-underline shadow-[inset_0_0_0_1px_var(--cb-line)] hover:bg-[var(--cb-glass-3)]">
                <span className="flex items-start gap-2">
                  <b className="min-w-0 flex-1 truncate text-[13.5px]">{t.title}</b>
                  {t.status === 'Done' ? <span className="cbx-chip up"><Check size={11} /> Done</span> : t.overdue ? <span className="cbx-chip down">Late</span> : <span className="cbx-chip">{t.status}</span>}
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-[12px]">
                  <span className="cbx-chip" title="Assigned by">From · {t.from_name ?? 'System'}</span>
                  <ArrowRight size={13} className="cbx-faint" aria-label="to" />
                  <span className="cbx-chip cbx-ink" title="Assigned to">To · {t.to_name ?? 'Unassigned'}</span>
                  {t.due_date && <span className="cbx-faint">Due {t.due_date}</span>}
                  {t.priority && t.priority !== 'Medium' && <span className={cls('cbx-chip', (t.priority === 'High' || t.priority === 'Urgent') && 'warn')}>{t.priority}</span>}
                  {t.link_label && <span className="cbx-faint truncate">· {t.link_label}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2"><Link to="/e/tasks" className="btn outline sm no-underline">All tasks</Link><Link to="/e/tasks?new=1" className="btn sm no-underline"><Plus size={14} /> Assign a task</Link></div>
    </div>
  )
}

/* ------------------------------------------------------------------ notes, alerts and alarms
 * One simple flow for everybody:
 *   1. Who is it for?   Only me · One person · Everyone   (the last two: Owner and management)
 *   2. What kind?       Note (no sound) · Alert (pops up once) · Alarm (rings until done)
 *   3. Message          a short title, details if needed
 *   4. When?            quick picks or a date and time, and how often   (alerts and alarms only)
 *   5. How important?   Normal · Important · Urgent
 * The same words appear on the card, in the pop-up and in the phone notification. */
interface NotesPayload { notes: HomeNote[]; can_broadcast: boolean; people: { id: number; name: string }[] }

/** The note reaches me: it is mine for myself, sent to me, or sent to everyone. */
const isForMe = (n: HomeNote) => n.broadcast || !n.mine || n.for_user_id == null || n.for_user_id === n.owner_id
/** I wrote it for someone else or for everyone. */
const isSentByMe = (n: HomeNote) => n.mine && (n.broadcast || (n.for_user_id != null && n.for_user_id !== n.owner_id))
const PRIORITY_RANK: Record<NotePriority, number> = { urgent: 0, important: 1, normal: 2 }

export function StickyWall(_props: { compact?: boolean } = {}) {
  const qc = useQueryClient(); const toast = useToast(); const dlg = useDialogs()
  const q = useQuery({ queryKey: ['home-notes'], queryFn: () => get<NotesPayload>('/api/home/notes'), refetchInterval: 60_000 })
  const [adding, setAdding] = useState(false)
  const [tab, setTab] = useState<'forme' | 'sent' | 'done'>('forme')
  const all = q.data?.notes ?? []
  const lists = useMemo(() => {
    const order = (a: HomeNote, b: HomeNote) => Number(b.pinned) - Number(a.pinned) || PRIORITY_RANK[priorityOf(a.color)] - PRIORITY_RANK[priorityOf(b.color)]
    return {
      forme: all.filter(n => isForMe(n) && !n.done).sort(order),
      sent: all.filter(n => isSentByMe(n)).sort(order),
      done: all.filter(n => isForMe(n) && n.done),
    }
  }, [all])
  const showSent = !!q.data?.can_broadcast || lists.sent.length > 0
  const rows = lists[tab]
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['home-notes'] }) }
  const act = async (fn: () => Promise<unknown>, okMsg?: string) => { try { await fn(); refresh(); if (okMsg) toast.ok(okMsg) } catch (e: any) { toast.error(e.message) } }
  const remove = async (n: HomeNote) => {
    const shared = isSentByMe(n)
    const ok = await dlg.confirm({ title: `Delete this ${NOTE_KINDS[n.kind].label.toLowerCase()}?`, message: shared ? `It is removed for ${n.broadcast ? 'everyone' : n.for_name ?? 'the person it was sent to'} as well.` : 'It is removed from your board.', danger: true, ok: 'Delete' })
    if (ok) await act(() => del(`/api/home/notes/${n.id}`), 'Deleted')
  }
  const tabs: [typeof tab, string, number][] = [['forme', 'For me', lists.forme.length], ...(showSent ? [['sent', 'Sent by me', lists.sent.length] as [typeof tab, string, number]] : []), ['done', 'Done', lists.done.length]]
  const empty = tab === 'forme' ? 'Nothing for you right now.' : tab === 'sent' ? 'You have not sent anything yet.' : 'Nothing marked done yet.'

  return (
    <div className="cbx-pane grid content-start gap-3 p-4 sm:p-5">
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0">
          <h2 className="cbx-h2 flex items-center gap-2"><Megaphone size={16} /> Notes, alerts &amp; alarms</h2>
          <p className="cbx-faint m-0 mt-0.5 text-[12.5px]">{q.data?.can_broadcast ? 'Remind yourself, one person or the whole team.' : 'Remind yourself, and see what management sends you.'}</p>
        </div>
        <button type="button" className={cls('btn sm ml-auto', adding && 'outline')} onClick={() => setAdding(a => !a)}>{adding ? <><X size={14} /> Cancel</> : <><Plus size={14} /> New</>}</button>
      </header>

      {adding && <NoteComposer payload={q.data} onDone={() => { setAdding(false); setTab(t => t === 'done' ? 'forme' : t); refresh() }} onCancel={() => setAdding(false)} />}

      <div className="cbx-seg w-max max-w-full overflow-x-auto" role="tablist" aria-label="Show">
        {tabs.map(([k, l, c]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}<span className="font-mono-num opacity-70">{c}</span></button>)}
      </div>

      {q.isLoading ? <p className="cbx-faint m-0 text-sm">Loading…</p>
        : q.error ? <p className="m-0 text-sm">Could not load notes. <button type="button" className="btn outline sm" onClick={() => q.refetch()}>Retry</button></p>
        : rows.length === 0 ? <p className="cbx-faint m-0 rounded-[10px] border border-dashed border-line px-3 py-4 text-center text-sm">{empty}{tab === 'forme' && !adding ? <> Press <b>New</b> to add one.</> : null}</p>
        : (
          <ul className="m-0 grid max-h-[520px] list-none gap-2 overflow-y-auto p-0 pr-1">
            {rows.map((n, i) => (
              <motion.li key={n.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EXPO, delay: Math.min(i, 8) * 0.025 }}>
                <NoteCard n={n} tab={tab}
                  onDone={() => act(() => put(`/api/home/notes/${n.id}`, { done: !n.done }), n.done ? 'Moved back to For me' : 'Marked done')}
                  onPin={() => act(() => put(`/api/home/notes/${n.id}`, { pinned: !n.pinned }))}
                  onDelete={() => void remove(n)} />
              </motion.li>
            ))}
          </ul>
        )}
    </div>
  )
}

function NoteCard({ n, tab, onDone, onPin, onDelete }: { n: HomeNote; tab: string; onDone: () => void; onPin: () => void; onDelete: () => void }) {
  const pr = priorityOf(n.color), ps = PRIORITY_STYLE[pr]
  const Icon = KIND_ICON[n.kind] ?? StickyNote
  const personal = n.mine && !isSentByMe(n)
  const from = n.mine ? 'You' : n.owner_name
  const to = n.broadcast ? 'Everyone' : !n.mine ? 'You' : (n.for_name ?? 'Someone')
  const canTick = isForMe(n) && tab !== 'sent'
  return (
    <article className={cls('relative grid gap-1.5 overflow-hidden rounded-[12px] border border-line bg-card py-3 pl-4 pr-3', n.done && 'opacity-60')}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-[4px]" style={{ background: ps.bar }} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="cbx-chip"><Icon size={12} aria-hidden /> {NOTE_KINDS[n.kind].label}</span>
        {pr !== 'normal' && <span className={cls('cbx-chip', ps.chip)}>{PRIORITY_LABELS[pr]}</span>}
        {n.pinned && <span className="cbx-chip" title="Kept at the top"><Pin size={11} aria-hidden /> Pinned</span>}
        <span className="cbx-faint ml-auto flex items-center gap-1 text-[11.5px]">
          {n.broadcast ? <Users size={12} aria-hidden /> : <User size={12} aria-hidden />}
          {personal ? 'Only you' : <>{from} <ArrowRight size={11} aria-label="to" /> {to}</>}
        </span>
      </div>
      {n.title && <b className={cls('text-[14px] leading-snug text-ink', n.done && 'line-through')}>{n.title}</b>}
      {n.body && <p className="m-0 whitespace-pre-wrap text-[13px] leading-snug text-muted">{n.body}</p>}
      {n.remind_at && n.kind !== 'note' && <span className="flex items-center gap-1 text-[12px] font-semibold text-ink"><Clock3 size={12} aria-hidden /> {whenWords(n.remind_at, n.repeat, dubaiNow())}</span>}
      <div className="mt-0.5 flex flex-wrap gap-1.5">
        {canTick && <button type="button" className={cls('btn sm', n.done && 'outline')} onClick={onDone}>{n.done ? 'Undo' : <><Check size={13} /> Done</>}</button>}
        {n.mine && <button type="button" className="btn outline sm" onClick={onPin}><Pin size={13} /> {n.pinned ? 'Unpin' : 'Pin'}</button>}
        {n.mine && <button type="button" className="btn outline sm ml-auto" onClick={onDelete} aria-label="Delete"><Trash2 size={13} /> Delete</button>}
      </div>
    </article>
  )
}

/* ------------------------------------------------------------------ the composer */
const dubaiIn = (min: number) => new Date(Date.now() + min * 60_000).toLocaleString('sv-SE', { timeZone: 'Asia/Dubai' }).slice(0, 16).replace(' ', 'T')
const tomorrowAt = (hhmm: string) => `${dubaiIn(24 * 60).slice(0, 10)}T${hhmm}`
const QUICK_TIMES: [string, () => string][] = [['In 15 min', () => dubaiIn(15)], ['In 1 hour', () => dubaiIn(60)], ['Tomorrow 10:00 AM', () => tomorrowAt('10:00')]]

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="m-0 grid gap-2 border-0 p-0">
      <legend className="mb-2 flex items-center gap-2 p-0 text-[12.5px] font-bold text-ink">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-[#121c2b] text-[11px] text-white dark:bg-[#c8a870] dark:text-[#111824]">{n}</span>{title}
      </legend>
      {children}
    </fieldset>
  )
}

function NoteComposer({ payload, onDone, onCancel }: { payload?: NotesPayload; onDone: () => void; onCancel: () => void }) {
  const toast = useToast(); const { me } = useMeta()
  const [who, setWho] = useState<'me' | 'person' | 'all'>('me')
  const [personId, setPersonId] = useState('')
  const [kind, setKind] = useState<NoteKind>('alert')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [when, setWhen] = useState('')
  const [repeat, setRepeat] = useState('none')
  const [priority, setPriority] = useState<NotePriority>('normal')
  const [pinned, setPinned] = useState(false)
  const [busy, setBusy] = useState(false)

  const canSend = !!payload?.can_broadcast
  const people = (payload?.people ?? []).filter(p => p.id !== me?.id)
  const person = people.find(p => String(p.id) === personId)
  const timed = kind !== 'note'
  let step = 0

  const recipient = who === 'all' ? 'everyone' : who === 'person' ? (person?.name ?? 'the person you choose') : 'you'
  const whenText = when ? whenWords(when, repeat, dubaiNow()).replace(/^./, c => c.toLowerCase()) : '(pick a time)'
  const summary = kind === 'note'
    ? (who === 'me' ? 'Saved on your board. No sound.' : `Shown on ${who === 'all' ? 'everyone’s board' : `${recipient}’s board`}, with a notification now. No sound.`)
    : kind === 'alert'
      ? `A pop-up alert for ${recipient} ${whenText}.`
      : `An alarm rings for ${recipient} ${whenText}, until it is marked done or snoozed.`
  const sendLabel = who === 'all' ? 'Send to everyone' : who === 'person' ? (person ? `Send to ${person.name.split(' ')[0]}` : 'Send') : 'Save'

  const save = async () => {
    if (who === 'person' && !person) { toast.error('Choose the person to send it to'); return }
    if (!title.trim()) { toast.error('Write a short title: what is it about?'); return }
    if (timed && !when) { toast.error(`Choose when the ${NOTE_KINDS[kind].label.toLowerCase()} should go off`); return }
    if (timed && repeat === 'none' && when < dubaiNow()) { toast.error('That time has already passed. Pick a later time.'); return }
    setBusy(true)
    try {
      if (timed) await ensureAlarmPermission()
      await post('/api/home/notes', {
        title: title.trim(), body: body.trim(), color: PRIORITY_COLOR[priority], kind, pinned,
        remind_at: timed ? when : null, repeat: timed ? repeat : 'none',
        broadcast: who === 'all', for_user_id: who === 'person' ? Number(personId) : null,
      })
      toast.ok(who === 'me' ? `${NOTE_KINDS[kind].label} saved` : `${NOTE_KINDS[kind].label} sent to ${recipient}`)
      onDone()
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }

  return (
    <form className="grid gap-4 rounded-[14px] border border-line bg-soft p-4" onSubmit={e => { e.preventDefault(); void save() }}>
      {canSend && (
        <Step n={++step} title="Who is it for?">
          <div className="cbx-seg w-max max-w-full overflow-x-auto" role="radiogroup" aria-label="Who is it for">
            {([['me', 'Only me', User], ['person', 'One person', User], ['all', 'Everyone', Users]] as const).map(([k, l, I]) => (
              <button key={k} type="button" role="radio" aria-checked={who === k} aria-pressed={who === k} onClick={() => setWho(k)}><I size={13} /> {l}</button>
            ))}
          </div>
          {who === 'person' && (
            <select className="select" value={personId} onChange={e => setPersonId(e.target.value)} aria-label="Person">
              <option value="">Choose a person…</option>
              {people.map(p => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
            </select>
          )}
        </Step>
      )}

      <Step n={++step} title="What kind?">
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="What kind">
          {(Object.keys(NOTE_KINDS) as NoteKind[]).map(k => {
            const I = KIND_ICON[k]
            return (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                className={cls('grid cursor-pointer gap-0.5 rounded-[10px] border bg-card px-3 py-2.5 text-left', kind === k ? 'border-ink ring-1 ring-ink' : 'border-line hover:border-ink/40')}>
                <span className="flex items-center gap-1.5 text-[13px] font-bold text-ink"><I size={14} aria-hidden /> {NOTE_KINDS[k].label}</span>
                <span className="text-[11.5px] leading-snug text-muted">{NOTE_KINDS[k].hint}</span>
              </button>
            )
          })}
        </div>
      </Step>

      <Step n={++step} title="Message">
        <input className="input" placeholder="Title, e.g. Team meeting in the board room" value={title} maxLength={120} onChange={e => setTitle(e.target.value)} aria-label="Title" />
        <textarea className="textarea" placeholder="Details (optional)" value={body} maxLength={2000} rows={2} onChange={e => setBody(e.target.value)} aria-label="Details" />
      </Step>

      {timed && (
        <Step n={++step} title="When? (Dubai time)">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TIMES.map(([l, f]) => { const v = f(); return <button key={l} type="button" className={cls('btn sm', when === v ? '' : 'outline')} onClick={() => setWhen(v)}>{l}</button> })}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-[12px] font-semibold text-muted">Date and time<input className="input" type="datetime-local" value={when} onChange={e => setWhen(e.target.value.slice(0, 16))} /></label>
            <label className="grid gap-1 text-[12px] font-semibold text-muted">Repeat<select className="select" value={repeat} onChange={e => setRepeat(e.target.value)}>
              {Object.entries(REPEAT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></label>
          </div>
        </Step>
      )}

      <Step n={++step} title="How important?">
        <div className="cbx-seg w-max max-w-full" role="radiogroup" aria-label="How important">
          {(Object.keys(PRIORITY_LABELS) as NotePriority[]).map(k => (
            <button key={k} type="button" role="radio" aria-checked={priority === k} aria-pressed={priority === k} onClick={() => setPriority(k)}>
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: PRIORITY_STYLE[k].bar }} /> {PRIORITY_LABELS[k]}
            </button>
          ))}
        </div>
      </Step>

      <div className="grid gap-2 border-t border-line pt-3">
        <p className="m-0 flex items-start gap-1.5 text-[13px] text-ink"><Check size={14} className="mt-0.5 flex-none" aria-hidden /> {summary}</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[12px] font-semibold text-muted"><input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} /> Keep at the top</label>
          <button type="button" className="btn outline sm ml-auto" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn sm" disabled={busy}>{busy ? 'Sending…' : sendLabel}</button>
        </div>
      </div>
    </form>
  )
}
