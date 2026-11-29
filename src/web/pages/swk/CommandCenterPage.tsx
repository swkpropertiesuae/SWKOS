import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Layers,
  ClipboardList,
  Clock,
  Landmark,
  MapPinned,
  MessageSquarePlus,
  Paperclip,
  QrCode,
  Users,
} from 'lucide-react'
import { get } from '../../lib/api'
import { BracketLink, LiveStatusDot, SwissCarousel, SwissHeroHeader } from '../../components/ui/SwissPrimitives'
import { PIPE_TONES, TonePanel } from '../../components/ui/TonePanel'
import { TaskFollowUpDrawer, followUpStageBadgeClass } from '../../components/TaskFollowUpDrawer'

const aed = (n: number) => 'AED ' + Math.round(Number(n) || 0).toLocaleString('en-US')

export default function CommandCenterPage() {
  const qc = useQueryClient()
  const [activeTask, setActiveTask] = useState<{ id: number; title: string } | null>(null)
  const q = useQuery({
    queryKey: ['command-center-overview'],
    queryFn: () => get<any>('/api/command-center/overview'),
    refetchInterval: 30_000,
  })
  const d = q.data
  const stages: any[] = d?.pipeline?.stages ?? []
  const att = d?.attendance ?? { checked_in: 0, total: 0, board: [] }
  const gps = d?.field_gps ?? { active_count: 0, sessions: [] }
  const tasks = d?.tasks ?? { my_tasks: [], team_tasks: [], individual_summary: [] }
  const clients: any[] = d?.assigned_clients ?? []
  const alerts: any[] = d?.critical_alerts ?? []
  const mort: any[] = d?.mortgage_deadlines ?? []

  return (
    <div className="mx-auto max-w-[1380px] space-y-6 pb-10">
      {/* Swiss Architectural Header */}
      <SwissHeroHeader
        eyebrow="Live Operations Cockpit · Al Saqr Building SZR"
        badge={
          <span className="swk-tone swk-tone-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold" data-tone="emerald">
            <LiveStatusDot /> Live Feed
          </span>
        }
        title="Command Center"
        subtitle="12-stage live deal counts, critical alerts, today's personal & team tasks, assigned clients, office QR attendance & live Field GPS radar."
        actions={
          <>
            <BracketLink to="/reception-qr" variant="light" size="sm">
              <QrCode size={14} /> Office QR ({att.checked_in}/{att.total})
            </BracketLink>
            <BracketLink to="/field-live" variant="dark" size="sm">
              <MapPinned size={14} className="text-[#d4a752] dark:text-[#0f2a33]" /> Live Field GPS ({gps.active_count})
            </BracketLink>
          </>
        }
      >
        {/* Critical Alerts Strip */}
        {alerts.length > 0 && (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {alerts.map((a, i) => (
              <Link
                key={i}
                to={a.to}
                data-tone={a.severity === 'critical' ? 'rose' : a.severity === 'warning' ? 'amber' : 'slate'}
                className="swk-tone swk-tint-card p-3.5 no-underline"
              >
                <div className="swk-tone-ink flex items-center gap-1.5 text-xs font-semibold">
                  <AlertTriangle size={13} /> {a.title}
                </div>
                <div className="mt-1 text-[11.5px] text-body">{a.detail}</div>
              </Link>
            ))}
          </div>
        )}
      </SwissHeroHeader>

      {/* 12-Stage Live Lead & Deal Carousel */}
      <TonePanel
        tone="navy"
        icon={<Layers size={17} />}
        eyebrow="Pipeline Velocity"
        title="12-Stage Pipeline Live Counters"
        actions={
          <BracketLink to="/pipeline" variant="light" size="sm">
            Open Kanban <ArrowUpRight size={13} />
          </BracketLink>
        }
      >
        <SwissCarousel ariaLabel="Command center 12-stage counters" hint="SWIPE STAGES">
          {stages.map(s => (
            <Link
              key={s.code}
              to="/pipeline"
              data-tone={PIPE_TONES[(Number(s.step) - 1) % PIPE_TONES.length]}
              className="swk-tone swk-tint-card group w-[204px] shrink-0 snap-start p-3.5 no-underline"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="swk-tone-icon inline-flex h-6 px-2 items-center justify-center rounded-[6px] font-mono text-[10.5px] font-semibold">
                  {String(s.step).padStart(2, '0')}
                </span>
                <b className="font-mono text-[20px] font-semibold text-ink tabular-nums leading-none">{s.count}</b>
              </div>
              <div className="mt-2.5 truncate text-[13px] font-semibold text-ink">{s.shortLabel}</div>
              <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-line pt-2">
                <span className="swk-tone-ink font-mono text-[11.5px] font-semibold tabular-nums">{aed(s.deal_value_aed)}</span>
                <ArrowUpRight size={13} className="text-muted group-hover:text-ink" />
              </div>
            </Link>
          ))}
        </SwissCarousel>
      </TonePanel>

      {/* Tasks Monitor: My Tasks Today + Team Tasks + Individual Breakdown */}
      <section className="grid gap-5 lg:grid-cols-3">
        <TonePanel
          tone="navy"
          icon={<ClipboardList size={17} />}
          eyebrow="Personal"
          title={`My Tasks Today (${tasks.my_tasks.length})`}
          actions={<Link to="/my-work" className="text-xs font-semibold link">View all</Link>}
        >
          <div className="space-y-2 max-h-[260px] overflow-auto">
            {tasks.my_tasks.length === 0 ? <p className="m-0 text-xs text-muted">All caught up on personal tasks.</p> : tasks.my_tasks.map((t: any) => (
              <div key={t.id} className="swk-tint-row p-2.5 text-xs space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/e/tasks/${t.id}`} className="font-semibold text-ink no-underline hover:underline min-w-0 truncate">{t.title}</Link>
                  <button
                    type="button"
                    onClick={() => setActiveTask({ id: t.id, title: t.title })}
                    className="swk-tone-icon inline-flex shrink-0 items-center gap-1 rounded-full border-0 px-2 py-0.5 text-[10px] font-bold cursor-pointer"
                  >
                    <MessageSquarePlus size={10} /> Follow Up{t._followup_count > 0 ? ` (${t._followup_count})` : ''}
                    {t._attachment_count > 0 && <span className="inline-flex items-center gap-0.5"><Paperclip size={9} />{t._attachment_count}</span>}
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span>{t.priority || 'Normal'}</span>
                    {t._followup_stage && t._followup_stage !== 'To do' && (
                      <span className={`rounded-full border px-1.5 py-0 text-[9.5px] font-bold ${followUpStageBadgeClass(t._followup_stage)}`}>
                        {t._followup_stage}
                      </span>
                    )}
                    {t._next_followup_date && (
                      <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <CalendarClock size={9} /> {t._next_followup_date}
                      </span>
                    )}
                  </span>
                  <span>Due {t.due_date || 'Today'}</span>
                </div>
              </div>
            ))}
          </div>
        </TonePanel>

        <TonePanel
          tone="violet"
          icon={<Users size={17} />}
          eyebrow="Team"
          title="Individual Staff Tasks"
          actions={<Link to="/e/tasks" className="text-xs font-semibold link">All tasks</Link>}
        >
          <div className="space-y-2 max-h-[260px] overflow-auto">
            {tasks.individual_summary.length === 0 ? <p className="m-0 text-xs text-muted">No open team tasks.</p> : tasks.individual_summary.map((s: any, idx: number) => (
              <div key={s.user_id ?? s.id ?? `${s.name}-${idx}`} className="swk-tint-row p-2.5 flex items-center justify-between text-xs">
                <b className="text-ink">{s.name}</b>
                <div className="flex gap-1.5">
                  <span className="swk-tone-chip rounded-full px-2 py-0.5 font-semibold">{s.total} open</span>
                  {s.overdue > 0 && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-700 dark:text-rose-300">{s.overdue} overdue</span>}
                </div>
              </div>
            ))}
          </div>
        </TonePanel>

        <TonePanel
          tone="gold"
          icon={<Landmark size={17} />}
          eyebrow="Finance"
          title="Mortgage & Valuation"
          actions={<Link to="/mortgage-desk" className="text-xs font-semibold link">Mortgage Desk</Link>}
        >
          <div className="space-y-2 max-h-[260px] overflow-auto">
            {mort.length === 0 ? <p className="m-0 text-xs text-muted">No pending valuation/bank deadlines.</p> : mort.map((m: any) => (
              <div key={m.id} className="swk-tint-row p-2.5 text-xs">
                <div className="flex justify-between font-semibold text-ink"><span>{m.client_name}</span><span className="swk-tone-ink font-mono">{m.due_date}</span></div>
                <div className="text-muted mt-0.5">{m.event_type} · {m.bank_name} · {m.status}</div>
              </div>
            ))}
          </div>
        </TonePanel>
      </section>

      {/* Attendance Board + Field GPS + Assigned Clients */}
      <section className="grid gap-5 lg:grid-cols-12">
        <TonePanel
          className="lg:col-span-5"
          tone="emerald"
          icon={<Clock size={17} />}
          eyebrow="Attendance"
          title={`Office Attendance Today (${att.checked_in}/${att.total})`}
          actions={<Link to="/reception-qr" className="text-xs font-semibold link">QR Screen</Link>}
        >
          <div className="space-y-2 max-h-[300px] overflow-auto">
            {att.board.map((row: any) => (
              <div key={row.employee_id} className="swk-tint-row flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <b className="text-ink">{row.name}</b>
                  <span className="ml-1.5 text-muted">{row.designation}</span>
                </div>
                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                  row.checked_in ? 'swk-tone-chip' : 'bg-soft text-muted border border-line'
                }`}>
                  {row.checked_in && <CheckCircle2 size={11} />}
                  {row.checked_in ? `${row.status}` : 'Not In'}
                </span>
              </div>
            ))}
          </div>
        </TonePanel>

        <TonePanel
          className="lg:col-span-7"
          tone="navy"
          icon={<Users size={17} />}
          eyebrow="CRM"
          title="Assigned Clients (Referrals & Staff Desk)"
          actions={<Link to="/e/leads" className="text-xs font-semibold link">All CRM Leads</Link>}
        >
          <div className="table-wrap max-h-[300px] overflow-auto">
            <table className="grid">
              <thead>
                <tr><th>Client</th><th>Source</th><th>Target</th><th>Assigned Staff</th><th className="num">Budget</th></tr>
              </thead>
              <tbody>
                {clients.length === 0 ? (
                  <tr><td colSpan={5} className="text-center text-muted py-5">No active assigned clients yet.</td></tr>
                ) : clients.slice(0, 15).map((c: any) => (
                  <tr key={c.id}>
                    <td className="font-semibold"><Link to={`/e/leads/${c.id}`} className="link">{c.client_name}</Link></td>
                    <td>{c.source || 'Direct'}</td>
                    <td className="text-muted">{c.destination || 'Dubai'}</td>
                    <td className="font-semibold">{c.owner_name || 'Lead Pool'}</td>
                    <td className="num font-mono font-semibold">{c.est_value_aed ? aed(c.est_value_aed) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TonePanel>
      </section>
      <TaskFollowUpDrawer
        taskId={activeTask?.id ?? null}
        initialTitle={activeTask?.title}
        onClose={() => setActiveTask(null)}
        onUpdated={() => void qc.invalidateQueries({ queryKey: ['command-center-overview'] })}
      />
    </div>
  )
}
