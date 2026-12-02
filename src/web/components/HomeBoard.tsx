import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { AlarmClock, ArrowRight, Bell, Check, CheckCircle2, ClipboardList, Megaphone, Pin, Plus, StickyNote, Trash2, Trophy, Users, X } from 'lucide-react'
import { del, get, post, put } from '../lib/api'
import { useToast } from '../lib/toast'
import { cls, fmtMoney } from '../lib/format'
import { ensureAlarmPermission, type HomeNote } from './AlarmCenter'
import { StaffPhoto } from './ui/staff-photo'

const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]

/* ------------------------------------------------------------------ types */
interface StaffRow { user_id: number; name: string; designation: string | null; dept: string; daily_tasks: number; due_today: number; overdue: number; open_tasks: number; completed_today: number; closings_mtd: number; closing_value_mtd: number | null }
interface Dept { key: string; label: string; staff: StaffRow[]; totals: { daily_tasks: number; completed_today: number; closings_mtd: number; closing_value_mtd: number | null } }
interface Board { date: string; month_start: string; departments: Dept[]; can_assign: boolean; show_money: boolean }
interface FeedTask { id: number; title: string; status: string; priority: string; due_date: string | null; kind: string; completed_at: string | null; link_label: string | null; from_id: number | null; from_name: string | null; to_id: number | null; to_name: string | null; overdue: boolean; mine: boolean }

export const NOTE_COLORS: Record<string, { bg: string; ink: string; label: string }> = {
  yellow: { bg: '#f1e08f', ink: '#3a3108', label: 'Yellow' },
  pink: { bg: '#f6b4a3', ink: '#45160b', label: 'Coral' },
  blue: { bg: '#a9d2f1', ink: '#0d2a40', label: 'Sky' },
  green: { bg: '#a7e1ca', ink: '#0b3326', label: 'Mint' },
  purple: { bg: '#d6c8f2', ink: '#271a47', label: 'Lilac' },
  orange: { bg: '#f8c99b', ink: '#43250a', label: 'Peach' },
}
const DEPT_TONE: Record<string, string> = { OFFPLAN: '#f1e08f', SECONDARY: '#a9d2f1', LEASING: '#a7e1ca', UNASSIGNED: '#e2e2de' }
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
          <h2 className="cbx-h2 flex items-center gap-2"><StickyNote size={17} /> Today's board</h2>
          <p className="cbx-faint m-0 mt-0.5 text-[12.5px]">Daily tasks, tasks completed today and closings this month, for every person in each department.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="cbx-chip"><ClipboardList size={12} /> {all.reduce((s, x) => s + x.daily_tasks, 0)} daily tasks</span>
          <span className="cbx-chip up"><CheckCircle2 size={12} /> {all.reduce((s, x) => s + x.completed_today, 0)} done today</span>
          <span className="cbx-chip"><Trophy size={12} /> {all.reduce((s, x) => s + x.closings_mtd, 0)} closings this month</span>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {b.departments.map((d, i) => (
          <motion.article
            key={d.key}
            data-keep-white className={cls('relative grid content-start gap-3 rounded-[22px] p-4', d.key === 'UNASSIGNED' && 'md:col-span-3')}
            style={{ background: DEPT_TONE[d.key] ?? '#e2e2de', color: '#14202a', boxShadow: '0 18px 36px -26px rgba(0,0,0,.45)', rotate: d.key === 'UNASSIGNED' ? 0 : [-0.6, 0.4, -0.3][i] }}
            initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EXPO, delay: 0.05 + i * 0.07 }}
          >
            <span aria-hidden className="absolute left-1/2 top-[-7px] h-3.5 w-16 -translate-x-1/2 rounded-[3px] bg-white/60 shadow-sm" />
            <header className="flex items-center justify-between gap-2">
              <h3 className="m-0 text-[15px] font-bold tracking-[-0.01em]" style={{ color: "inherit" }}>{d.label}</h3>
              <span className="rounded-full bg-black/10 px-2 py-0.5 text-[11px] font-bold">{d.staff.length} staff</span>
            </header>
            {d.key !== 'UNASSIGNED' && <dl className="m-0 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-[14px] bg-white/45 px-1 py-2"><dt className="text-[11px] font-semibold opacity-75">Daily tasks</dt><dd className="m-0 text-[22px] font-bold leading-tight">{d.totals.daily_tasks}</dd></div>
              <div className="rounded-[14px] bg-white/45 px-1 py-2"><dt className="text-[11px] font-semibold opacity-75">Completed</dt><dd className="m-0 text-[22px] font-bold leading-tight">{d.totals.completed_today}</dd></div>
              <div className="rounded-[14px] bg-white/45 px-1 py-2"><dt className="text-[11px] font-semibold opacity-75">Closings</dt><dd className="m-0 text-[22px] font-bold leading-tight">{d.totals.closings_mtd}</dd>{b.show_money && d.totals.closing_value_mtd ? <dd className="m-0 text-[10.5px] font-semibold opacity-75">AED {fmtMoney(d.totals.closing_value_mtd, 0)}</dd> : null}</div>
            </dl>}
            {d.key === 'UNASSIGNED' && <p className="m-0 -mt-1 text-[12px] opacity-75">These staff have no agent record with a department yet{b.can_assign ? ' — use "Move" to place them' : ''}.</p>}
            {d.staff.length === 0 ? (
              <p className="m-0 text-[12.5px] opacity-75">Nobody in this department yet.{b.can_assign ? ' Use "Move" on a name to place staff here.' : ''}</p>
            ) : (
              <ul className={cls('m-0 grid list-none gap-1 p-0', d.key === 'UNASSIGNED' && 'sm:grid-cols-2 lg:grid-cols-3')}>
                {d.staff.map(s => (
                  <li key={s.user_id} className="flex items-center gap-2 rounded-[12px] bg-white/35 px-2 py-1.5">
                    <span aria-hidden className="grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-full bg-[#0A192F] text-[10.5px] font-bold text-[#72bfe8] ring-2 ring-white/70">
                      <StaffPhoto name={s.name} className="size-full object-cover object-top" fallback={initials(s.name)} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[13px]">{s.name}</b>
                      <small className="block truncate text-[11px] opacity-75">{s.due_today} due today{s.overdue ? ` · ${s.overdue} late` : ''}</small>
                    </span>
                    <span className="flex gap-1 text-[11px] font-bold" aria-label={`${s.daily_tasks} daily tasks, ${s.completed_today} completed, ${s.closings_mtd} closings`}>
                      <span title="Daily tasks" className="rounded-full bg-white/70 px-1.5">{s.daily_tasks}</span>
                      <span title="Completed today" className="rounded-full bg-[#1b5e4a] px-1.5 text-white">{s.completed_today}</span>
                      <span title={b.show_money && s.closing_value_mtd ? `Closings this month · AED ${fmtMoney(s.closing_value_mtd, 0)}` : 'Closings this month'} className="rounded-full bg-black/80 px-1.5 text-white">{s.closings_mtd}</span>
                    </span>
                    {b.can_assign && (moving === s.user_id ? (
                      <select autoFocus className="h-7 rounded-full border-0 bg-white px-2 text-[11.5px] font-semibold" defaultValue={s.dept} onBlur={() => setMoving(null)} onChange={e => void move(s.user_id, e.target.value)} aria-label={`Department for ${s.name}`}>
                        <option value="OFFPLAN">Off-Plan</option><option value="SECONDARY">Secondary</option><option value="LEASING">Leasing</option><option value="UNASSIGNED">None</option>
                      </select>
                    ) : (
                      <button type="button" className="h-7 rounded-full border-0 bg-white/60 px-2 text-[11px] font-bold hover:bg-white" onClick={() => setMoving(s.user_id)}>Move</button>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </motion.article>
        ))}
      </div>
      <p className="cbx-faint m-0 text-[11.5px]">Legend: <b>white</b> = daily tasks (due today + late) · <b>green</b> = completed today · <b>black</b> = closings this month (from Agent Commissions). Staff are placed by their agent record's department{b.can_assign ? '; the Owner can move anyone with "Move"' : ''}.</p>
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

/* ------------------------------------------------------------------ sticky notes, alerts and alarms */
interface NotesPayload { notes: HomeNote[]; can_broadcast: boolean; people: { id: number; name: string }[] }

export function StickyWall({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient(); const toast = useToast()
  const q = useQuery({ queryKey: ['home-notes'], queryFn: () => get<NotesPayload>('/api/home/notes'), refetchInterval: 60_000 })
  const [adding, setAdding] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const notes = (q.data?.notes ?? []).filter(n => showDone || !n.done)
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['home-notes'] }) }
  const toggleDone = async (n: HomeNote) => { try { await put(`/api/home/notes/${n.id}`, { done: !n.done }); refresh() } catch (e: any) { toast.error(e.message) } }
  const remove = async (n: HomeNote) => { try { await del(`/api/home/notes/${n.id}`); refresh(); toast.ok('Note removed') } catch (e: any) { toast.error(e.message) } }
  const togglePin = async (n: HomeNote) => { try { await put(`/api/home/notes/${n.id}`, { pinned: !n.pinned }); refresh() } catch (e: any) { toast.error(e.message) } }
  return (
    <div className="cbx-pane grid content-start gap-3 p-4 sm:p-5">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="cbx-h2 flex items-center gap-2"><StickyNote size={16} /> Sticky notes, alerts &amp; alarms</h2>
        <label className="cbx-faint ml-auto flex items-center gap-1.5 text-[12px]"><input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} /> Show done</label>
        <button type="button" className="btn sm" onClick={() => setAdding(a => !a)}>{adding ? <X size={14} /> : <Plus size={14} />} {adding ? 'Close' : 'New note'}</button>
      </header>
      {adding && <NoteComposer payload={q.data} onDone={() => { setAdding(false); refresh() }} />}
      {q.isLoading ? <p className="cbx-faint m-0 text-sm">Loading notes…</p> : notes.length === 0 ? (
        <p className="cbx-faint m-0 text-sm">No notes yet. Add a sticky note, a pop-up alert or an alarm for yourself{q.data?.can_broadcast ? ', a colleague or the whole team' : ''}.</p>
      ) : (
        <ul className={cls('m-0 grid list-none gap-3 p-0', compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2')}>
          {notes.map((n, i) => {
            const c = NOTE_COLORS[n.color] ?? NOTE_COLORS.yellow
            return (
              <motion.li key={n.id} className={cls('relative grid content-start gap-1.5 rounded-[18px] p-3.5', n.done && 'opacity-55')} style={{ background: c.bg, color: c.ink, boxShadow: '0 16px 30px -22px rgba(0,0,0,.5)', rotate: (i % 3 - 1) * 0.6 }}
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: n.done ? 0.55 : 1, y: 0 }} transition={{ duration: 0.5, ease: EXPO, delay: Math.min(i, 8) * 0.04 }}>
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.04em] opacity-80">
                  {n.kind === 'alarm' ? <AlarmClock size={13} /> : n.kind === 'alert' ? <Bell size={13} /> : <StickyNote size={13} />}
                  {n.kind}{n.broadcast ? ' · everyone' : n.for_user_id && !n.mine ? '' : n.for_name && n.for_user_id !== n.owner_id ? ` · for ${n.for_name}` : ''}
                  {n.pinned && <Pin size={12} className="ml-auto" />}
                </span>
                {n.title && <b className={cls('text-[14px] leading-snug', n.done && 'line-through')}>{n.title}</b>}
                {n.body && <p className="m-0 whitespace-pre-wrap text-[13px] leading-snug">{n.body}</p>}
                {n.remind_at && <span className="text-[11.5px] font-semibold opacity-80">⏰ {n.remind_at.replace('T', ' ')}{n.repeat !== 'none' ? ` · ${n.repeat === 'weekdays' ? 'working days' : n.repeat}` : ''}</span>}
                <span className="text-[11px] opacity-70">{n.mine ? 'You' : n.owner_name}</span>
                <span className="mt-1 flex gap-1">
                  <button type="button" className="h-7 rounded-full border-0 bg-white/60 px-2.5 text-[11.5px] font-bold hover:bg-white" onClick={() => void toggleDone(n)}>{n.done ? 'Undo' : <><Check size={12} className="inline" /> Done</>}</button>
                  {n.mine && <button type="button" className="h-7 rounded-full border-0 bg-white/60 px-2.5 text-[11.5px] font-bold hover:bg-white" onClick={() => void togglePin(n)} aria-label={n.pinned ? 'Unpin' : 'Pin'}><Pin size={12} /></button>}
                  {n.mine && <button type="button" className="ml-auto h-7 rounded-full border-0 bg-white/60 px-2.5 text-[11.5px] font-bold hover:bg-white" onClick={() => void remove(n)} aria-label="Delete note"><Trash2 size={12} /></button>}
                </span>
              </motion.li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function NoteComposer({ payload, onDone }: { payload?: NotesPayload; onDone: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ title: '', body: '', color: 'yellow', kind: 'note', remind_at: '', repeat: 'none', pinned: false, target: 'me' })
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<typeof f>) => setF(x => ({ ...x, ...p }))
  const save = async () => {
    if (!f.title.trim() && !f.body.trim()) { toast.error('Write something on the note'); return }
    if (f.kind !== 'note' && !f.remind_at) { toast.error('Choose when the alert or alarm should go off'); return }
    setBusy(true)
    try {
      if (f.kind !== 'note') await ensureAlarmPermission()
      await post('/api/home/notes', {
        title: f.title, body: f.body, color: f.color, kind: f.kind, repeat: f.kind === 'note' ? 'none' : f.repeat, pinned: f.pinned,
        remind_at: f.remind_at || null, broadcast: f.target === 'all', for_user_id: f.target === 'me' || f.target === 'all' ? null : Number(f.target),
      })
      toast.ok(f.kind === 'note' ? 'Note added' : `${f.kind === 'alarm' ? 'Alarm' : 'Alert'} set for ${f.remind_at.replace('T', ' ')}`)
      onDone()
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="grid gap-2.5 rounded-[18px] p-3.5" style={{ background: NOTE_COLORS[f.color]?.bg, color: NOTE_COLORS[f.color]?.ink }}>
      <div className="cbx-seg w-max bg-white/40" role="radiogroup" aria-label="Type">
        {([['note', 'Sticky note', StickyNote], ['alert', 'Pop-up alert', Bell], ['alarm', 'Alarm (sound)', AlarmClock]] as const).map(([k, l, I]) => (
          <button key={k} type="button" role="radio" aria-checked={f.kind === k} aria-pressed={f.kind === k} onClick={() => set({ kind: k })}><I size={13} /> {l}</button>
        ))}
      </div>
      <input className="input" placeholder="Title" value={f.title} maxLength={120} onChange={e => set({ title: e.target.value })} />
      <textarea className="textarea" placeholder="Write the note…" value={f.body} maxLength={2000} rows={3} onChange={e => set({ body: e.target.value })} />
      <div className="grid gap-2 sm:grid-cols-2">
        {f.kind !== 'note' && <label className="grid gap-1 text-[12px] font-semibold">When (Dubai time)<input className="input" type="datetime-local" value={f.remind_at} onChange={e => set({ remind_at: e.target.value.slice(0, 16) })} /></label>}
        {f.kind !== 'note' && <label className="grid gap-1 text-[12px] font-semibold">Repeat<select className="select" value={f.repeat} onChange={e => set({ repeat: e.target.value })}><option value="none">Once</option><option value="daily">Every day</option><option value="weekdays">Working days (Mon–Sat)</option><option value="weekly">Every week</option></select></label>}
        {payload?.can_broadcast && (
          <label className="grid gap-1 text-[12px] font-semibold">For<select className="select" value={f.target} onChange={e => set({ target: e.target.value })}>
            <option value="me">Only me</option><option value="all">Everyone (team announcement)</option>
            {payload.people.map(p => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
          </select></label>
        )}
        <label className="grid gap-1 text-[12px] font-semibold">Colour<span className="flex gap-1.5">{Object.entries(NOTE_COLORS).map(([k, c]) => <button key={k} type="button" aria-label={c.label} aria-pressed={f.color === k} onClick={() => set({ color: k })} className={cls('h-7 w-7 rounded-full border-2', f.color === k ? 'border-black' : 'border-white/70')} style={{ background: c.bg }} />)}</span></label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-[12px] font-semibold"><input type="checkbox" checked={f.pinned} onChange={e => set({ pinned: e.target.checked })} /> Pin to the top</label>
        {f.target === 'all' && <span className="flex items-center gap-1 text-[12px] font-semibold"><Megaphone size={13} /> Shown to every staff member</span>}
        {f.target !== 'me' && f.target !== 'all' && <span className="flex items-center gap-1 text-[12px] font-semibold"><Users size={13} /> They get a notification</span>}
        <button type="button" className="btn sm ml-auto" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  )
}
