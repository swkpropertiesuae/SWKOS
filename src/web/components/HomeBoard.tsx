import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { ArrowRight, Bell, Check, MessageCircle, Phone, CheckCircle2, ClipboardList, Megaphone, Pin, Plus, StickyNote, Trash2, Trophy, Users, X } from 'lucide-react'
import { del, get, post, put } from '../lib/api'
import { useToast } from '../lib/toast'
import { cls, fmtMoney } from '../lib/format'
import { KIND_META, REPEAT_LABEL, dubaiIn, dubaiNow, ensureAlarmPermission, friendlyWhen, kindMeta, type HomeNote } from './AlarmCenter'
import { StaffPhoto } from './ui/staff-photo'

const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]

/* ------------------------------------------------------------------ types */
interface StaffRow { user_id: number; name: string; email?: string; designation: string | null; dept: string; role?: string | null; phone?: string | null; today_status?: string; daily_tasks: number; due_today: number; overdue: number; open_tasks: number; completed_today: number; closings_mtd: number; closing_value_mtd: number | null }
interface Dept { key: string; label: string; staff: StaffRow[]; totals: { daily_tasks: number; completed_today: number; closings_mtd: number; closing_value_mtd: number | null } }
interface Board { date: string; month_start: string; departments: Dept[]; management?: StaffRow[]; can_assign: boolean; show_money: boolean }
interface FeedTask { id: number; title: string; status: string; priority: string; due_date: string | null; kind: string; completed_at: string | null; link_label: string | null; from_id: number | null; from_name: string | null; to_id: number | null; to_name: string | null; overdue: boolean; mine: boolean }

export const NOTE_COLORS: Record<string, { bg: string; ink: string; border: string; label: string }> = {
  yellow: { bg: '#faf6eb', ink: '#3d3017', border: '#e3d5b3', label: 'Warm Parchment' },
  pink: { bg: '#fdf2f2', ink: '#5b1824', border: '#f3d0d5', label: 'Burgundy Tint' },
  blue: { bg: '#f2f5f8', ink: '#162a42', border: '#d4dde8', label: 'Slate Mist' },
  green: { bg: '#f1f8f4', ink: '#14422a', border: '#c9e5d3', label: 'Sage Emerald' },
  purple: { bg: '#f6f4f8', ink: '#2c253d', border: '#dfd9ea', label: 'Stone Lilac' },
  orange: { bg: '#fbf4ec', ink: '#4d2b12', border: '#ecd7be', label: 'Sandstone' },
}
const DEPT_META: Record<string, { bar: string; chipClass: string }> = {
  OFFPLAN: { bar: '#9a7b4f', chipClass: 'bg-[#f7f3eb] text-[#7a5f39] dark:bg-[#c8a870]/16 dark:text-[#e6d5b8]' },
  SECONDARY: { bar: '#1e3a5f', chipClass: 'bg-[#f2f4f7] text-[#1e3a5f] dark:bg-white/10 dark:text-[#cbd5e1]' },
  LEASING: { bar: '#166534', chipClass: 'bg-[#ecfdf5] text-[#166534] dark:bg-[#166534]/25 dark:text-[#6ee7a0]' },
  UNASSIGNED: { bar: '#78716c', chipClass: 'bg-[#f3f2ee] text-[#525b66] dark:bg-white/10 dark:text-[#a1a8b3]' },
}
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('')

const STATUS_TONE: Record<string, string> = {
  'In office': 'bg-[#e8f7ee] text-[#166534]', Late: 'bg-[#fff4e0] text-[#9a5b00]', 'In the field': 'bg-[#e8f0fd] text-[#0a4fae]',
  'On leave': 'bg-[#f1eefc] text-[#5b3fc0]', 'Checked out': 'bg-soft text-muted', Absent: 'bg-[#fdecef] text-[#9f1239]', 'Not checked in': 'bg-soft text-muted',
}
const telOf = (p: string) => p.replace(/[^\d+]/g, '')
const waOf = (p: string) => { const d = p.replace(/\D/g, ''); return d.startsWith('0') ? `971${d.slice(1)}` : d }

function TeamPerson({ s, lead }: { s: StaffRow; lead?: boolean }) {
  const status = s.today_status ?? 'Not checked in'
  return (
    <div className={cls('flex min-w-0 flex-1 items-center gap-2.5 rounded-[12px] border border-line bg-card px-2.5 py-2', lead && 'bg-soft')}>
      <span aria-hidden className="grid size-10 flex-none place-items-center overflow-hidden rounded-full bg-[#121c2b] text-[11px] font-bold text-[#c8a870]">
        <StaffPhoto email={s.email} name={s.name} className="size-full object-cover object-top" fallback={initials(s.name)} />
      </span>
      <span className="min-w-0 flex-1">
        <b className="flex min-w-0 items-center gap-1.5 text-[13.5px] text-ink"><span className="truncate">{s.name}</span>{s.role && <span className="shrink-0 rounded-full bg-[#071324] px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide text-[#e6d5b8]">{s.role}</span>}</b>
        <small className="block truncate text-[11.5px] text-muted">{s.designation || (lead ? 'Management' : 'Team member')}</small>
      </span>
      <span className={cls('hidden shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold sm:inline', STATUS_TONE[status] ?? STATUS_TONE['Not checked in'])}>{status}</span>
      {s.phone && (
        <span className="flex shrink-0 gap-1">
          <a href={`tel:${telOf(s.phone)}`} aria-label={`Call ${s.name}`} className="grid size-8 place-items-center rounded-full bg-soft text-ink no-underline hover:bg-hover"><Phone size={14} /></a>
          <a href={`https://wa.me/${waOf(s.phone)}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${s.name}`} className="grid size-8 place-items-center rounded-full bg-[#25d366] text-white no-underline"><MessageCircle size={14} /></a>
        </span>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ the board */
export function HomeBoard() {
  return (
    <section aria-label="Today across the departments" className="grid gap-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <TaskFlow />
        <StickyWall />
      </div>
    </section>
  )
}

/** Bottom of Home: the whole team split by department, with photo, role, today's status and a call / WhatsApp button. */
export function HomeTeam() {
  const qc = useQueryClient(); const toast = useToast()
  const q = useQuery({ queryKey: ['home-board'], queryFn: () => get<Board>('/api/home/board'), refetchInterval: 60_000 })
  const [moving, setMoving] = useState<number | null>(null)
  if (q.isLoading) return <div className="cbx-pane p-5 text-sm cbx-muted">Loading the team…</div>
  if (q.error || !q.data) return <div className="cbx-pane p-5 text-sm">Could not load the team. <button type="button" className="btn outline sm" onClick={() => q.refetch()}>Retry</button></div>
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
          <h2 className="cbx-h2 flex items-center gap-2"><Users size={16} className="text-[var(--ios-tint)]" /> Our team</h2>
          <p className="cbx-faint m-0 mt-0.5 text-[12.5px]">Who is in today, by department. Tap to call or WhatsApp.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="cbx-chip"><ClipboardList size={12} /> {all.reduce((s, x) => s + x.daily_tasks, 0)} daily tasks</span>
          <span className="cbx-chip up"><CheckCircle2 size={12} /> {all.reduce((s, x) => s + x.completed_today, 0)} done today</span>
          <span className="cbx-chip"><Trophy size={12} /> {all.reduce((s, x) => s + x.closings_mtd, 0)} closings this month</span>
        </div>
      </div>
      {!!b.management?.length && (
        <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2" aria-label="Management">
          {b.management.map(s => <li key={s.user_id}><TeamPerson s={s} lead /></li>)}
        </ul>
      )}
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
                    <li key={s.user_id} className="flex items-center gap-2">
                      <TeamPerson s={s} />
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

/* ------------------------------------------------------------------ notes, pop-ups and alarms */
interface NotesPayload { notes: HomeNote[]; can_broadcast: boolean; people: { id: number; name: string }[] }

/** "You → Everyone", "Sara → You", "Just you". */
function whoLine(n: HomeNote): string {
  const from = n.mine ? 'You' : n.owner_name
  if (n.broadcast) return `${from} → Everyone`
  if (n.for_user_id && n.for_user_id !== n.owner_id) return `${from} → ${n.mine ? (n.for_name ?? 'colleague') : 'You'}`
  return n.mine ? 'Just you' : from
}
const smallBtn = 'inline-flex h-8 items-center gap-1 rounded-[8px] border border-black/10 bg-white/80 px-2.5 text-[12px] font-semibold hover:bg-white cursor-pointer'

export function StickyWall() {
  const qc = useQueryClient(); const toast = useToast()
  const q = useQuery({ queryKey: ['home-notes'], queryFn: () => get<NotesPayload>('/api/home/notes'), refetchInterval: 60_000 })
  const [adding, setAdding] = useState(false)
  const [view, setView] = useState<'open' | 'done'>('open')
  const all = q.data?.notes ?? []
  const notes = all.filter(n => (view === 'done') === n.done)
  const doneCount = all.filter(n => n.done).length
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['home-notes'] }) }
  const toggleDone = async (n: HomeNote) => { try { await put(`/api/home/notes/${n.id}`, { done: !n.done }); refresh() } catch (e: any) { toast.error(e.message) } }
  const remove = async (n: HomeNote) => { try { await del(`/api/home/notes/${n.id}`); refresh(); toast.ok('Deleted') } catch (e: any) { toast.error(e.message) } }
  const togglePin = async (n: HomeNote) => { try { await put(`/api/home/notes/${n.id}`, { pinned: !n.pinned }); refresh() } catch (e: any) { toast.error(e.message) } }
  return (
    <div className="cbx-pane grid content-start gap-3 p-4 sm:p-5">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="cbx-h2 flex items-center gap-2"><Bell size={16} /> Notes &amp; alerts</h2>
        <div className="cbx-seg ml-auto" role="tablist" aria-label="Show">
          <button type="button" role="tab" aria-selected={view === 'open'} aria-pressed={view === 'open'} onClick={() => setView('open')}>To do</button>
          <button type="button" role="tab" aria-selected={view === 'done'} aria-pressed={view === 'done'} onClick={() => setView('done')}>Done{doneCount ? ` (${doneCount})` : ''}</button>
        </div>
        <button type="button" className="btn sm" onClick={() => setAdding(a => !a)}>{adding ? <X size={14} /> : <Plus size={14} />} {adding ? 'Cancel' : 'New'}</button>
      </header>
      {adding && <NoteComposer payload={q.data} onDone={() => { setAdding(false); setView('open'); refresh() }} />}
      {q.isLoading ? <p className="cbx-faint m-0 text-sm">Loading…</p> : notes.length === 0 ? (
        <p className="cbx-faint m-0 text-sm">{view === 'done' ? 'Nothing done yet.' : `Nothing to do. Press “New” to write a note, or set a pop-up or alarm${q.data?.can_broadcast ? ' for yourself, a colleague or everyone' : ''}.`}</p>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
          {notes.map((n, i) => {
            const k = kindMeta(n.kind), c = NOTE_COLORS[k.color]
            return (
              <motion.li key={n.id} className={cls('relative grid content-start gap-1.5 rounded-[12px] border p-3.5', n.done && 'opacity-60')} style={{ background: c.bg, color: c.ink, borderColor: c.border, boxShadow: '0 4px 12px -8px rgba(17,24,36,0.14)' }}
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: n.done ? 0.6 : 1, y: 0 }} transition={{ duration: 0.35, ease: EXPO, delay: Math.min(i, 8) * 0.03 }}>
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.06em]">
                  <k.Icon size={13} aria-hidden /> {k.label}
                  {n.pinned && <Pin size={12} className="ml-auto" aria-label="Pinned" />}
                </span>
                {n.title && <b className={cls('text-[14px] leading-snug', n.done && 'line-through')}>{n.title}</b>}
                {n.body && <p className="m-0 whitespace-pre-wrap text-[13px] leading-snug">{n.body}</p>}
                <span className="text-[12px] font-semibold opacity-80">{whoLine(n)}</span>
                {n.remind_at && n.kind !== 'note' && <span className="text-[12px] opacity-80">⏰ {friendlyWhen(n.remind_at)}{n.repeat !== 'none' ? ` · ${REPEAT_LABEL[n.repeat] ?? n.repeat}` : ''}</span>}
                <span className="mt-1 flex flex-wrap gap-1.5">
                  <button type="button" className={smallBtn} onClick={() => void toggleDone(n)}>{n.done ? 'Undo' : <><Check size={13} /> Done</>}</button>
                  {n.mine && <button type="button" className={smallBtn} onClick={() => void togglePin(n)} title={n.pinned ? 'Unpin' : 'Pin to top'}><Pin size={13} /> {n.pinned ? 'Unpin' : 'Pin'}</button>}
                  {n.mine && <button type="button" className={cls(smallBtn, 'ml-auto')} onClick={() => void remove(n)} title="Delete" aria-label="Delete"><Trash2 size={13} /></button>}
                </span>
              </motion.li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

const tomorrowAt9 = () => {
  const d = new Date(`${dubaiNow().slice(0, 10)}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)
  return `${d.toISOString().slice(0, 10)}T09:00`
}
const WHEN_OPTIONS = [
  { key: 'now', label: 'Now', at: () => dubaiNow() },
  { key: '15', label: 'In 15 min', at: () => dubaiIn(15) },
  { key: '60', label: 'In 1 hour', at: () => dubaiIn(60) },
  { key: 'tom', label: 'Tomorrow 9:00', at: tomorrowAt9 },
  { key: 'pick', label: 'Pick a time', at: () => '' },
] as const

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 grid gap-1.5 border-0 p-0">
      <legend className="mb-1.5 flex items-center gap-2 p-0 text-[12.5px] font-bold"><span className="grid h-5 w-5 place-items-center rounded-full bg-black/80 text-[11px] text-white">{n}</span>{title}</legend>
      {children}
    </fieldset>
  )
}

function NoteComposer({ payload, onDone }: { payload?: NotesPayload; onDone: () => void }) {
  const toast = useToast()
  const canSend = !!payload?.can_broadcast
  const [target, setTarget] = useState<'me' | 'all' | 'person'>('me')
  const [personId, setPersonId] = useState('')
  const [text, setText] = useState('')
  const [kind, setKind] = useState<'note' | 'alert' | 'alarm'>('alert')
  const [when, setWhen] = useState<(typeof WHEN_OPTIONS)[number]['key']>('now')
  const [picked, setPicked] = useState('')
  const [repeat, setRepeat] = useState('none')
  const [busy, setBusy] = useState(false)

  const person = payload?.people.find(p => String(p.id) === personId)
  const remindAt = kind === 'note' ? null : when === 'pick' ? (picked || null) : WHEN_OPTIONS.find(o => o.key === when)!.at()
  const who = target === 'all' ? 'Everyone' : target === 'person' ? (person?.name ?? 'The person you choose') : 'You'
  const summary = kind === 'note'
    ? `${who === 'You' ? 'You' : who} will see this note on the board.`
    : `${who} will get ${kind === 'alarm' ? 'a ringing alarm' : 'a pop-up'} ${when === 'now' ? 'right away' : remindAt ? friendlyWhen(remindAt).replace(/^Today/, 'today at').replace(/^Tomorrow/, 'tomorrow at') : '(choose a time)'}${repeat !== 'none' ? `, then ${REPEAT_LABEL[repeat].toLowerCase()}` : ''}.`

  const save = async () => {
    const clean = text.trim()
    if (!clean) { toast.error('Write a message first'); return }
    if (target === 'person' && !person) { toast.error('Choose who should get it'); return }
    if (kind !== 'note' && !remindAt) { toast.error('Choose a time'); return }
    const [first, ...rest] = clean.split('\n')
    setBusy(true)
    try {
      if (kind !== 'note') await ensureAlarmPermission()
      await post('/api/home/notes', {
        title: first.slice(0, 120), body: (first.length > 120 ? first.slice(120) + '\n' : '') + rest.join('\n').trim(),
        color: KIND_META[kind].color, kind, repeat: kind === 'note' ? 'none' : repeat, pinned: false, remind_at: remindAt,
        broadcast: target === 'all', for_user_id: target === 'person' ? Number(personId) : null,
      })
      toast.ok(target === 'me' ? 'Saved' : 'Sent')
      onDone()
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }

  const chip = (on: boolean) => cls('inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold cursor-pointer', on ? 'border-black bg-black text-white' : 'border-black/15 bg-white/80 hover:bg-white')
  let step = 0
  return (
    <div className="grid gap-4 rounded-[18px] border border-black/10 p-4" style={{ background: NOTE_COLORS[KIND_META[kind].color].bg, color: NOTE_COLORS[KIND_META[kind].color].ink }}>
      {canSend && (
        <Step n={++step} title="Who should get it?">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip(target === 'me')} aria-pressed={target === 'me'} onClick={() => setTarget('me')}>Only me</button>
            <button type="button" className={chip(target === 'person')} aria-pressed={target === 'person'} onClick={() => setTarget('person')}><Users size={14} /> One person</button>
            <button type="button" className={chip(target === 'all')} aria-pressed={target === 'all'} onClick={() => setTarget('all')}><Megaphone size={14} /> Everyone</button>
          </div>
          {target === 'person' && (
            <select className="select" aria-label="Person" value={personId} onChange={e => setPersonId(e.target.value)}>
              <option value="">Choose a person…</option>
              {payload!.people.map(p => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
            </select>
          )}
        </Step>
      )}
      <Step n={++step} title="Message">
        <textarea className="textarea" placeholder="e.g. Call Mr Ahmed back about the Marina viewing" value={text} maxLength={2100} rows={3} onChange={e => setText(e.target.value)} autoFocus />
      </Step>
      <Step n={++step} title="How should they be told?">
        <div className="flex flex-wrap gap-1.5">
          {(['alert', 'alarm', 'note'] as const).map(k => { const m = KIND_META[k]; return (
            <button key={k} type="button" className={chip(kind === k)} aria-pressed={kind === k} onClick={() => setKind(k)} title={m.hint}><m.Icon size={14} /> {m.label}</button>
          ) })}
        </div>
        <span className="text-[12px] opacity-75">{KIND_META[kind].hint}.</span>
      </Step>
      {kind !== 'note' && (
        <Step n={++step} title="When? (Dubai time)">
          <div className="flex flex-wrap gap-1.5">
            {WHEN_OPTIONS.map(o => <button key={o.key} type="button" className={chip(when === o.key)} aria-pressed={when === o.key} onClick={() => setWhen(o.key)}>{o.label}</button>)}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {when === 'pick' && <input className="input" type="datetime-local" aria-label="Date and time" value={picked} onChange={e => setPicked(e.target.value.slice(0, 16))} />}
            <select className="select" aria-label="Repeat" value={repeat} onChange={e => setRepeat(e.target.value)}>
              {Object.entries(REPEAT_LABEL).map(([v, l]) => <option key={v} value={v}>{v === 'none' ? 'Do not repeat' : `Repeat: ${l}`}</option>)}
            </select>
          </div>
        </Step>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-black/10 pt-3">
        <p className="m-0 flex-1 text-[13px] font-semibold" aria-live="polite">{summary}</p>
        <button type="button" className="btn" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : target === 'me' ? 'Save' : 'Send'}</button>
      </div>
    </div>
  )
}
