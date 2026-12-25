import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Megaphone,
  MessageCircle,
  Phone,
  Pin,
  Plus,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react'
import { del, get, post, put } from '../lib/api'
import { useToast } from '../lib/toast'
import { cls, fmtMoney } from '../lib/format'
import { KIND_META, REPEAT_LABEL, dubaiIn, dubaiNow, ensureAlarmPermission, friendlyWhen, kindMeta, type HomeNote } from './AlarmCenter'
import { StaffPhoto } from './ui/staff-photo'
import { StatusPill } from './os/UiKit'

const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]

/* ------------------------------------------------------------------ types */
interface StaffRow {
  user_id: number
  name: string
  email?: string
  designation: string | null
  dept: string
  role?: string | null
  phone?: string | null
  today_status?: string
  daily_tasks: number
  due_today: number
  overdue: number
  open_tasks: number
  completed_today: number
  closings_mtd: number
  closing_value_mtd: number | null
}
interface Dept {
  key: string
  label: string
  staff: StaffRow[]
  totals: { daily_tasks: number; completed_today: number; closings_mtd: number; closing_value_mtd: number | null }
}
interface Board {
  date: string
  month_start: string
  departments: Dept[]
  management?: StaffRow[]
  can_assign: boolean
  show_money: boolean
}
interface FeedTask {
  id: number
  title: string
  status: string
  priority: string
  due_date: string | null
  kind: string
  completed_at: string | null
  link_label: string | null
  from_id: number | null
  from_name: string | null
  to_id: number | null
  to_name: string | null
  overdue: boolean
  mine: boolean
}

export const NOTE_COLORS: Record<string, { bg: string; ink: string; border: string; label: string }> = {
  yellow: { bg: '#fffbeb', ink: '#78350f', border: '#fde68a', label: 'Executive Amber' },
  pink: { bg: '#fdf0ef', ink: '#7f1d1d', border: '#f3c6c3', label: 'Alert Blush' },
  blue: { bg: '#e8f4fb', ink: '#112332', border: '#b9daf0', label: 'SWK Sapphire' },
  green: { bg: '#ecfdf5', ink: '#065f46', border: '#a7f3d0', label: 'Active Green' },
  purple: { bg: '#f5f1f9', ink: '#3b2452', border: '#ddd2ea', label: 'Executive Plum' },
  orange: { bg: '#fff7ed', ink: '#7c2d12', border: '#fed7aa', label: 'Warm Sand' },
}
const DEPT_META: Record<string, { bar: string; chipClass: string }> = {
  OFFPLAN: { bar: '#35aded', chipClass: 'bg-[#edf7fd] text-[#096ca3] border border-[#bbdcf2] dark:bg-[#4ab1ed]/16 dark:text-[#b9dcf2]' },
  SECONDARY: { bar: '#35658f', chipClass: 'bg-[#e8f4fb] text-[#112332] border border-[#b9daf0] dark:bg-[#304a60]/25 dark:text-[#7dc7f2]' },
  LEASING: { bar: '#35658f', chipClass: 'bg-[#ecf6fd] text-[#096ca3] border border-[#bcdef4] dark:bg-[#2d465b]/25 dark:text-[#7dc7f2]' },
  UNASSIGNED: { bar: '#5a7082', chipClass: 'bg-[var(--bw-soft)] text-[var(--bw-muted)] border border-[var(--bw-line)]' },
}
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('')

const STATUS_TONE: Record<string, string> = {
  'In office': 'bg-[#ecfdf5] text-[#047857] border border-[#a7f3d0] dark:bg-[#059669]/20 dark:text-[#6ee7b7] dark:border-[#059669]/40',
  Late: 'bg-[#fffbeb] text-[#b45309] border border-[#fde68a] dark:bg-[#d97706]/20 dark:text-[#fcd34d] dark:border-[#d97706]/40',
  'Waiting for approval': 'bg-[#fffbeb] text-[#b45309] border border-[#fde68a] dark:bg-[#d97706]/20 dark:text-[#fcd34d] dark:border-[#d97706]/40',
  'In the field': 'bg-[#ecf6fd] text-[#096ca3] border border-[#bcdef4] dark:bg-[#2d465b]/25 dark:text-[#7dc7f2] dark:border-[#4ab1ed]/35',
  'On leave': 'bg-[#f5f1f9] text-[#5e3a78] border border-[#ddd2ea] dark:bg-[#7c3aed]/20 dark:text-[#d8b4fe] dark:border-[#7c3aed]/40',
  'Checked out': 'bg-[var(--bw-soft)] text-[var(--bw-muted)] border border-[var(--bw-line)]',
  Absent: 'bg-[#fdf0ef] text-[#9b1f1c] border border-[#f3c6c3] dark:bg-[#dc2626]/20 dark:text-[#fca5a5] dark:border-[#dc2626]/40',
  'Not checked in': 'bg-[var(--bw-soft)] text-[var(--bw-muted)] border border-[var(--bw-line)]',
}
const telOf = (p: string) => p.replace(/[^\d+]/g, '')
const waOf = (p: string) => {
  const d = p.replace(/\D/g, '')
  return d.startsWith('0') ? `971${d.slice(1)}` : d
}

function TeamPerson({ s, lead }: { s: StaffRow; lead?: boolean }) {
  const status = s.today_status ?? 'Not checked in'
  return (
    <div className={cls('flex min-w-0 flex-1 items-center gap-2.5 rounded-[14px] border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-2', lead && 'bg-[var(--bw-soft)]')}>
      <span aria-hidden className="grid size-10 flex-none place-items-center overflow-hidden rounded-full bg-[linear-gradient(135deg,#2f5f8f,#35658f)] text-[11px] font-bold text-[#e7f5fe] ring-2 ring-[var(--bw-gold-line)]">
        <StaffPhoto email={s.email} name={s.name} className="size-full object-cover object-top" fallback={initials(s.name)} />
      </span>
      <span className="min-w-0 flex-1">
        <b className="flex min-w-0 items-center gap-1.5 text-[13.5px] text-[var(--bw-ink)]">
          <span className="truncate">{s.name}</span>
          {s.role && (
            <span className="shrink-0 rounded-full bg-[#2f5f8f] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#e7f5fe]">
              {s.role}
            </span>
          )}
        </b>
        <small className="block truncate text-[11.5px] text-[var(--bw-muted)]">{s.designation || (lead ? 'Management' : 'Team member')}</small>
      </span>
      <span className={cls('hidden shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold sm:inline', STATUS_TONE[status] ?? STATUS_TONE['Not checked in'])}>{status}</span>
      {s.phone && (
        <span className="flex shrink-0 gap-1">
          <a href={`tel:${telOf(s.phone)}`} aria-label={`Call ${s.name}`} className="grid size-8 place-items-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)] no-underline hover:border-[var(--bw-primary)]">
            <Phone size={14} />
          </a>
          <a href={`https://wa.me/${waOf(s.phone)}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${s.name}`} className="grid size-8 place-items-center rounded-full bg-[#047857] text-white no-underline hover:brightness-110">
            <MessageCircle size={14} />
          </a>
        </span>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Office Reminders + Assigned Tasks */
export function HomeBoard({ layout = 'grid' }: { layout?: 'grid' | 'sidebox' }) {
  if (layout === 'sidebox') {
    return (
      <div className="space-y-4">
        <StickyWall compact />
        <TaskFlow compact />
      </div>
    )
  }
  return (
    <section aria-label="Today across the departments" className="grid gap-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <TaskFlow />
        <StickyWall />
      </div>
    </section>
  )
}

/** Bottom of Home: SWK staff roster split by department (preserves all SWK staff names, photos & live status). */
export function HomeTeam() {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['home-board'], queryFn: () => get<Board>('/api/home/board'), refetchInterval: 60_000 })
  const [moving, setMoving] = useState<number | null>(null)
  if (q.isLoading) return <div className="bw-card p-5 text-sm text-[var(--bw-muted)]">Loading SWK Properties team…</div>
  if (q.error || !q.data) return <div className="bw-card p-5 text-sm">Could not load the team. <button type="button" className="btn outline sm" onClick={() => q.refetch()}>Retry</button></div>
  const b = q.data
  const all = b.departments.flatMap(d => d.staff)
  const move = async (user_id: number, dept: string) => {
    try {
      const next = await put<Board>('/api/home/board/assign', { user_id, dept })
      qc.setQueryData(['home-board'], next)
      toast.ok('Department updated')
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setMoving(null)
    }
  }
  return (
    <section className="bw-card p-5 space-y-4" data-bw-guide="home-team">
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[var(--bw-line)]">
        <div>
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--bw-primary)] flex items-center gap-1.5">
            <Users size={12} /> SWK Properties Staff Directory
          </div>
          <h2 className="m-0 mt-0.5 font-display text-[18px] font-bold tracking-[-0.02em] text-[var(--bw-ink)]">
            Our team · Live attendance &amp; department desk
          </h2>
          <p className="m-0 mt-0.5 text-[12px] text-[var(--bw-muted)]">Who is in today across Management, Off-Plan, Secondary &amp; Leasing. Tap to call or WhatsApp.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-1 text-[11px] font-bold text-[var(--bw-ink)]">
            <ClipboardList size={12} className="text-[var(--bw-primary)]" /> {all.reduce((s, x) => s + x.daily_tasks, 0)} daily tasks
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-3 py-1 text-[11px] font-bold text-[#047857]">
            <CheckCircle2 size={12} /> {all.reduce((s, x) => s + x.completed_today, 0)} done today
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#bbdcf2] bg-[#edf7fd] px-3 py-1 text-[11px] font-bold text-[#096ca3]">
            <Trophy size={12} /> {all.reduce((s, x) => s + x.closings_mtd, 0)} closings MTD
          </span>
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
              className={cls('relative overflow-hidden grid content-start gap-3 rounded-[16px] border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 p-4', d.key === 'UNASSIGNED' && 'md:col-span-3')}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: EXPO, delay: 0.03 + i * 0.04 }}
            >
              <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px]" style={{ background: meta.bar }} />
              <header className="flex items-center justify-between gap-2 pt-0.5">
                <h3 className="m-0 font-display text-[15px] font-bold tracking-[-0.015em] text-[var(--bw-ink)]">{d.label}</h3>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.chipClass}`}>{d.staff.length} staff</span>
              </header>
              {d.key !== 'UNASSIGNED' && (
                <dl className="m-0 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-[12px] border border-[var(--bw-line)] bg-[var(--bw-card)] px-1 py-2">
                    <dt className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">Tasks</dt>
                    <dd className="m-0 font-mono-num text-[19px] font-bold leading-tight text-[var(--bw-ink)] mt-0.5">{d.totals.daily_tasks}</dd>
                  </div>
                  <div className="rounded-[12px] border border-[var(--bw-line)] bg-[var(--bw-card)] px-1 py-2">
                    <dt className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">Done</dt>
                    <dd className="m-0 font-mono-num text-[19px] font-bold leading-tight text-[var(--bw-primary)] mt-0.5">{d.totals.completed_today}</dd>
                  </div>
                  <div className="rounded-[12px] border border-[var(--bw-line)] bg-[var(--bw-card)] px-1 py-2">
                    <dt className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">Closings</dt>
                    <dd className="m-0 font-mono-num text-[19px] font-bold leading-tight text-[var(--bw-ink)] mt-0.5">{d.totals.closings_mtd}</dd>
                    {b.show_money && d.totals.closing_value_mtd ? <dd className="m-0 font-mono-num text-[10px] font-semibold text-[var(--bw-muted)]">AED {fmtMoney(d.totals.closing_value_mtd, 0)}</dd> : null}
                  </div>
                </dl>
              )}
              {d.staff.length === 0 ? (
                <p className="m-0 text-[12.5px] text-[var(--bw-muted)]">Nobody assigned to this department yet.</p>
              ) : (
                <ul className={cls('m-0 grid list-none gap-1.5 p-0', d.key === 'UNASSIGNED' && 'sm:grid-cols-2 lg:grid-cols-3')}>
                  {d.staff.map(s => (
                    <li key={s.user_id} className="flex items-center gap-2">
                      <TeamPerson s={s} />
                      {b.can_assign && (moving === s.user_id ? (
                        <select autoFocus className="h-8 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-2.5 text-[11.5px] font-semibold text-[var(--bw-ink)]" defaultValue={s.dept} onBlur={() => setMoving(null)} onChange={e => void move(s.user_id, e.target.value)} aria-label={`Department for ${s.name}`}>
                          <option value="OFFPLAN">Off-Plan</option>
                          <option value="SECONDARY">Secondary</option>
                          <option value="LEASING">Leasing</option>
                          <option value="UNASSIGNED">None</option>
                        </select>
                      ) : (
                        <button type="button" className="h-8 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 text-[11px] font-bold text-[var(--bw-ink)] hover:border-[var(--bw-primary)] cursor-pointer" onClick={() => setMoving(s.user_id)}>
                          Move
                        </button>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </motion.article>
          )
        })}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ Assigned Tasks (BETTERWAYOS Style) */
export function TaskFlow({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['home-tasks'], queryFn: () => get<{ tasks: FeedTask[] }>('/api/home/tasks'), refetchInterval: 60_000 })
  const [tab, setTab] = useState<'open' | 'overdue' | 'mine' | 'done' | 'all'>('open')

  const allTasks = q.data?.tasks ?? []
  const ongoingCount = allTasks.filter(t => t.status !== 'Done' && !t.overdue).length
  const overdueCount = allTasks.filter(t => t.status !== 'Done' && t.overdue).length
  const doneCount = allTasks.filter(t => t.status === 'Done').length

  const rows = useMemo(() => {
    if (tab === 'all') return allTasks
    if (tab === 'done') return allTasks.filter(t => t.status === 'Done')
    if (tab === 'overdue') return allTasks.filter(t => t.status !== 'Done' && t.overdue)
    if (tab === 'mine') return allTasks.filter(t => t.mine && t.status !== 'Done')
    return allTasks.filter(t => t.status !== 'Done')
  }, [allTasks, tab])

  const markDone = async (t: FeedTask) => {
    try {
      const nextStatus = t.status === 'Done' ? 'Open' : 'Done'
      await put(`/api/e/tasks/${t.id}`, { status: nextStatus })
      void qc.invalidateQueries({ queryKey: ['home-tasks'] })
      toast.ok(nextStatus === 'Done' ? 'Task marked Done' : 'Task reopened')
    } catch (e: any) {
      toast.error(e?.message || 'Could not update task')
    }
  }

  return (
    <section id="assigned-tasks" data-bw-guide="home-assigned-tasks" className="bw-card p-4 sm:p-5 space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--bw-line)]">
        <div className="min-w-0">
          <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)] flex items-center gap-1.5">
            <ClipboardList size={12} /> Assigned Tasks (From → To)
          </div>
          <h3 className="m-0 mt-0.5 font-display text-[15.5px] font-bold text-[var(--bw-ink)]">Team Action Queue</h3>
        </div>
        <Link to="/e/tasks?new=1" className="bw-btn bw-btn-primary !min-h-[30px] !px-3 !py-1 !text-[11.5px] no-underline">
          <Plus size={13} /> Assign
        </Link>
      </header>

      {/* Shining Summary Badges */}
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill label={`${ongoingCount} Ongoing`} tone="ongoing" />
        <StatusPill label={`${overdueCount} Overdue`} tone={overdueCount > 0 ? 'alert' : 'slate'} />
        <StatusPill label={`${doneCount} Done`} tone="gold" />
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Task filter">
        {([
          ['open', 'Open'],
          ['overdue', 'Overdue'],
          ['mine', 'To Me'],
          ['done', 'Done'],
          ['all', 'All'],
        ] as const).map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cls(
              'rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition',
              tab === k
                ? 'border-[#2f5f8f] bg-[#2f5f8f] text-[#e7f5fe]'
                : 'border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-muted)] hover:text-[var(--bw-ink)]',
            )}
          >
            {l}
          </button>
        ))}
      </div>

      {q.isLoading ? (
        <p className="m-0 text-xs text-[var(--bw-muted)]">Loading assigned tasks…</p>
      ) : rows.length === 0 ? (
        <p className="m-0 rounded-2xl border border-dashed border-[var(--bw-line)] p-4 text-center text-xs text-[var(--bw-muted)]">
          No tasks in this view.
        </p>
      ) : (
        <ul className={cls('m-0 grid list-none gap-2 overflow-y-auto p-0 pr-0.5', compact ? 'max-h-[340px]' : 'max-h-[460px]')}>
          {rows.map(t => {
            const rowClass =
              t.status === 'Done'
                ? 'border-[var(--bw-line)] bg-[var(--bw-soft)]/60 opacity-75'
                : t.overdue
                  ? 'bw-row-alert-red'
                  : t.priority === 'High' || t.priority === 'Urgent'
                    ? 'bw-row-followup'
                    : 'bw-row-ongoing'
            return (
              <li key={t.id} className={cls('rounded-2xl border px-3 py-2.5 transition', rowClass)}>
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => void markDone(t)}
                    title={t.status === 'Done' ? 'Reopen task' : 'Mark done'}
                    className={cls(
                      'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border cursor-pointer transition',
                      t.status === 'Done'
                        ? 'border-[#059669] bg-[#047857] text-white'
                        : 'border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-transparent hover:border-[#35658f]',
                    )}
                  >
                    <Check size={11} />
                  </button>
                  <Link to={`/e/tasks/${t.id}`} className="min-w-0 flex-1 no-underline space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <b className={cls('text-[12.5px] font-bold text-[var(--bw-ink)] leading-snug', t.status === 'Done' && 'line-through')}>
                        {t.title}
                      </b>
                      {t.status === 'Done' ? (
                        <StatusPill label="Done" tone="emerald" />
                      ) : t.overdue ? (
                        <StatusPill label="Overdue" tone="alert" />
                      ) : (
                        <StatusPill label={t.status || 'Open'} tone="ongoing" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--bw-muted)]">
                      <span className="font-semibold text-[var(--bw-body)]">{t.from_name ?? 'System'}</span>
                      <ArrowRight size={11} />
                      <span className="font-bold text-[var(--bw-primary-ink)] dark:text-[#7dc7f2]">{t.to_name ?? 'Unassigned'}</span>
                      {t.due_date && (
                        <span className={cls('inline-flex items-center gap-0.5 font-mono-num', t.overdue && 'font-bold text-[#b92b27]')}>
                          <Clock size={10} /> {t.due_date}
                        </span>
                      )}
                    </div>
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--bw-line)]">
        <Link to="/e/tasks" className="text-[11.5px] font-bold text-[var(--bw-primary)] no-underline hover:underline">
          View all tasks →
        </Link>
        {overdueCount > 0 && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#b92b27]">
            <AlertTriangle size={12} /> {overdueCount} need attention
          </span>
        )}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ Office Reminders (Sticky Notes, Alerts & Alarms) */
interface NotesPayload {
  notes: HomeNote[]
  can_broadcast: boolean
  people: { id: number; name: string }[]
}

function whoLine(n: HomeNote): string {
  const from = n.mine ? 'You' : n.owner_name
  if (n.broadcast) return `${from} → Everyone`
  if (n.for_user_id && n.for_user_id !== n.owner_id) return `${from} → ${n.mine ? (n.for_name ?? 'colleague') : 'You'}`
  return n.mine ? 'Just you' : from
}
const smallBtn = 'inline-flex h-7 items-center gap-1 rounded-full border border-black/10 bg-white/85 px-2.5 text-[11px] font-bold hover:bg-white cursor-pointer'

export function StickyWall({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient()
  const toast = useToast()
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
    <section data-bw-guide="home-reminders" className="bw-card p-4 sm:p-5 space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--bw-line)]">
        <div className="min-w-0">
          <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)] flex items-center gap-1.5">
            <Bell size={12} /> Office Reminders
          </div>
          <h3 className="m-0 mt-0.5 font-display text-[15.5px] font-bold text-[var(--bw-ink)]">Notes, Alerts &amp; Alarms</h3>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] p-0.5" role="tablist" aria-label="Show">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'open'}
              onClick={() => setView('open')}
              className={cls('rounded-full px-2.5 py-0.5 text-[11px] font-bold border-0 cursor-pointer', view === 'open' ? 'bg-[#2f5f8f] text-[#e7f5fe]' : 'bg-transparent text-[var(--bw-muted)]')}
            >
              To do
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'done'}
              onClick={() => setView('done')}
              className={cls('rounded-full px-2.5 py-0.5 text-[11px] font-bold border-0 cursor-pointer', view === 'done' ? 'bg-[#2f5f8f] text-[#e7f5fe]' : 'bg-transparent text-[var(--bw-muted)]')}
            >
              Done{doneCount ? ` (${doneCount})` : ''}
            </button>
          </div>
          <button type="button" className="bw-btn bw-btn-primary !min-h-[30px] !px-3 !py-1 !text-[11.5px]" onClick={() => setAdding(a => !a)}>
            {adding ? <X size={13} /> : <Plus size={13} />} {adding ? 'Cancel' : 'New'}
          </button>
        </div>
      </header>

      {adding && <NoteComposer payload={q.data} onDone={() => { setAdding(false); setView('open'); refresh() }} />}
      {q.isLoading ? (
        <p className="m-0 text-xs text-[var(--bw-muted)]">Loading reminders…</p>
      ) : notes.length === 0 ? (
        <p className="m-0 rounded-2xl border border-dashed border-[var(--bw-line)] p-4 text-center text-xs text-[var(--bw-muted)]">
          {view === 'done' ? 'Nothing done yet.' : 'No active reminders. Press "New" to add a sticky note, pop-up alert, or ringing alarm.'}
        </p>
      ) : (
        <ul className={cls('m-0 grid list-none gap-2.5 p-0', compact ? 'grid-cols-1 max-h-[320px] overflow-y-auto pr-0.5' : 'sm:grid-cols-2')}>
          {notes.map((n, i) => {
            const k = kindMeta(n.kind)
            const c = NOTE_COLORS[n.color || k.color] ?? NOTE_COLORS[k.color] ?? NOTE_COLORS.yellow!
            return (
              <motion.li
                key={n.id}
                data-bw-sticky-card="1"
                className={cls('relative grid content-start gap-1.5 rounded-[14px] border p-3', n.done && 'opacity-60')}
                style={{ background: c.bg, color: c.ink, borderColor: c.border, boxShadow: '0 6px 16px -10px rgba(18,37,53,0.18)' }}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: n.done ? 0.6 : 1, y: 0 }}
                transition={{ duration: 0.25, ease: EXPO, delay: Math.min(i, 6) * 0.025 }}
              >
                <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.07em]">
                  <k.Icon size={12} aria-hidden /> {k.label}
                  {n.pinned && <Pin size={11} className="ml-auto" aria-label="Pinned" />}
                </span>
                {n.title && <b className={cls('text-[13px] leading-snug', n.done && 'line-through')}>{n.title}</b>}
                {n.body && <p className="m-0 whitespace-pre-wrap text-[12px] leading-snug">{n.body}</p>}
                <span className="text-[11px] font-semibold opacity-80">{whoLine(n)}</span>
                {n.remind_at && n.kind !== 'note' && (
                  <span className="text-[11px] opacity-85">
                    ⏰ {friendlyWhen(n.remind_at)}{n.repeat !== 'none' ? ` · ${REPEAT_LABEL[n.repeat] ?? n.repeat}` : ''}
                  </span>
                )}
                <span className="mt-1 flex flex-wrap gap-1.5">
                  <button type="button" className={smallBtn} onClick={() => void toggleDone(n)}>{n.done ? 'Undo' : <><Check size={12} /> Done</>}</button>
                  {n.mine && <button type="button" className={smallBtn} onClick={() => void togglePin(n)} title={n.pinned ? 'Unpin' : 'Pin'}><Pin size={12} /> {n.pinned ? 'Unpin' : 'Pin'}</button>}
                  {n.mine && <button type="button" className={cls(smallBtn, 'ml-auto')} onClick={() => void remove(n)} title="Delete" aria-label="Delete"><Trash2 size={12} /></button>}
                </span>
              </motion.li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

const tomorrowAt9 = () => {
  const d = new Date(`${dubaiNow().slice(0, 10)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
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
      <legend className="mb-1 flex items-center gap-2 p-0 text-[12px] font-bold">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-[#2f5f8f] text-[10.5px] text-[#e7f5fe]">{n}</span>
        {title}
      </legend>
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
  const summary =
    kind === 'note'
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
        title: first.slice(0, 120),
        body: (first.length > 120 ? first.slice(120) + '\n' : '') + rest.join('\n').trim(),
        color: KIND_META[kind].color,
        kind,
        repeat: kind === 'note' ? 'none' : repeat,
        pinned: false,
        remind_at: remindAt,
        broadcast: target === 'all',
        for_user_id: target === 'person' ? Number(personId) : null,
      })
      toast.ok(target === 'me' ? 'Saved' : 'Sent')
      onDone()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const chip = (on: boolean) =>
    cls(
      'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-bold cursor-pointer',
      on ? 'border-[#2f5f8f] bg-[#2f5f8f] text-[#e7f5fe]' : 'border-black/15 bg-white/85 hover:bg-white',
    )
  let step = 0
  return (
    <div className="grid gap-3 rounded-[16px] border border-black/10 p-3.5" style={{ background: (NOTE_COLORS[KIND_META[kind].color] ?? NOTE_COLORS.yellow!).bg, color: (NOTE_COLORS[KIND_META[kind].color] ?? NOTE_COLORS.yellow!).ink }}>
      {canSend && (
        <Step n={++step} title="Who should get it?">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip(target === 'me')} aria-pressed={target === 'me'} onClick={() => setTarget('me')}>Only me</button>
            <button type="button" className={chip(target === 'person')} aria-pressed={target === 'person'} onClick={() => setTarget('person')}><Users size={13} /> One person</button>
            <button type="button" className={chip(target === 'all')} aria-pressed={target === 'all'} onClick={() => setTarget('all')}><Megaphone size={13} /> Everyone</button>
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
        <textarea className="textarea" placeholder="e.g. Call client back about Marina Gate 2BR viewing" value={text} maxLength={2100} rows={2} onChange={e => setText(e.target.value)} autoFocus />
      </Step>
      <Step n={++step} title="How should they be told?">
        <div className="flex flex-wrap gap-1.5">
          {(['alert', 'alarm', 'note'] as const).map(k => {
            const m = KIND_META[k]
            return (
              <button key={k} type="button" className={chip(kind === k)} aria-pressed={kind === k} onClick={() => setKind(k)} title={m.hint}>
                <m.Icon size={13} /> {m.label}
              </button>
            )
          })}
        </div>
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
      <div className="flex flex-wrap items-center gap-2 border-t border-black/10 pt-2.5">
        <p className="m-0 flex-1 text-[11.5px] font-semibold" aria-live="polite">{summary}</p>
        <button type="button" className="bw-btn bw-btn-obsidian !min-h-[32px] !px-4" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : target === 'me' ? 'Save' : 'Send'}</button>
      </div>
    </div>
  )
}
