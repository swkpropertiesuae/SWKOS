import { HomeBoard } from '../components/HomeBoard'
import { HomeNotificationsCard } from '../components/HomeNotificationsCard'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ShieldCheck, ArrowRight, Crown, KanbanSquare, Wallet, RefreshCw, LayoutGrid } from 'lucide-react'
import { get } from '../lib/api'
import { useMeta } from '../lib/meta'
import { ErrorBox, Loading } from '../ui/kit'
import { OwnerDecisionList, type OwnerDecisionItem } from '../components/OwnerDecisionList'
import { ownerDecisionSummary, type OwnerDecisionCounts } from '../lib/ownerDecisions'
import { SovereignWelcomeBanner } from '../components/os/SovereignWelcomeBanner'
import { fmtAed, MetricTile, ShineLink, StatusPill } from '../components/os/UiKit'

interface EinvoicingAlert {
  phase: string
  asp_deadline: string
  go_live: string
  days_to_asp_deadline: number
  days_to_go_live: number
  penalty: string
  level: 'warn' | 'overdue'
  steps: { key: string; label: string; done: boolean }[]
}
interface OwnerHomeData {
  decisions: OwnerDecisionItem[]
  einvoicing: EinvoicingAlert | null
  counts: OwnerDecisionCounts
  today: {
    date: string
    staff_total: number
    staff_checked_in: number
    new_leads_today: number
    new_leads_unassigned: number
    viewings_today: number
    viewings_7d: number
    open_deals: number
    collected_month_aed: number
    overdue_tasks: number
  }
}

const greeting = () => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Dubai' }).format(new Date()))
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** UAE e-invoicing: shown only when a deadline is near or missed. */
function EinvoicingCard({ e }: { e: EinvoicingAlert }) {
  const overdue = e.level === 'overdue'
  const aspDone = e.steps.find((s) => s.key === 'asp')?.done
  return (
    <section
      className={`rounded-[18px] border p-4 ${overdue ? 'bw-row-alert-red border-red-400/60' : 'bw-row-followup border-amber-400/60'}`}
      data-testid="einvoicing-alert"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 font-display text-[15px] font-extrabold text-[var(--bw-ink)]">
          {overdue ? 'E-invoicing deadline missed' : 'UAE E-invoicing deadline coming up'}
        </h2>
        <StatusPill label={e.phase} tone={overdue ? 'alert' : 'followup'} shine={overdue} />
      </div>
      <p className="m-0 mt-1 text-[13px] text-[var(--bw-body)]">
        {aspDone
          ? `E-invoicing must be live by ${longDate(e.go_live)} (${Math.max(0, e.days_to_go_live)} days).`
          : `Appoint an accredited e-invoicing provider by ${longDate(e.asp_deadline)}${e.days_to_asp_deadline >= 0 ? ` (${e.days_to_asp_deadline} days left)` : ''}; go-live ${longDate(e.go_live)}.`}{' '}
        Penalty: {e.penalty}.
      </p>
      <ul className="m-0 mt-2 list-none space-y-1 p-0 text-[12.5px]">
        {e.steps.map((s) => (
          <li key={s.key} className={s.done ? 'font-semibold text-[var(--bw-primary)]' : 'text-[var(--bw-body)]'}>
            {s.done ? '✓' : '○'} {s.label}
          </li>
        ))}
      </ul>
      <Link to="/admin/integrations" className="mt-2 inline-block text-[12.5px] font-bold text-[var(--bw-primary-ink)]">
        Open e-invoicing settings →
      </Link>
    </section>
  )
}

/** Live figures strip under the hero (layout from Betterway OS's rate ticker, SWK figures). */
function LiveTicker({ t, decisions }: { t: OwnerHomeData['today']; decisions: number }) {
  const items = [
    ['New leads today', t.new_leads_today],
    ['Unassigned leads', t.new_leads_unassigned],
    ['Viewings today', t.viewings_today],
    ['Viewings 7 days', t.viewings_7d],
    ['Open deals', t.open_deals],
    ['Collected this month', fmtAed(t.collected_month_aed, true)],
    ['Late tasks', t.overdue_tasks],
    ['Staff in', `${t.staff_checked_in}/${t.staff_total}`],
    ['Waiting for your seal', decisions],
  ] as const
  const row = items.map(([l, v]) => (
    <span key={l} className="inline-flex items-center gap-1.5 px-4 text-[12px] text-slate-200/90 whitespace-nowrap">
      {l} <b className="font-mono-num text-[#b8d8f4]">{v}</b>
    </span>
  ))
  return (
    <div className="flex items-center gap-3 overflow-hidden rounded-full border border-white/10 bg-white/5 py-2 pl-3 pr-1.5">
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#7dd3fc]">
        <span className="size-2 rounded-full bg-[#38bdf8] animate-pulse" aria-hidden /> Live SWK
      </span>
      <div className="min-w-0 flex-1 overflow-hidden" aria-label="Live company figures">
        <div className="swk-ticker-track">{row}<span aria-hidden className="contents">{row}</span></div>
      </div>
      <Link to="/dashboard" className="shrink-0 rounded-full px-3 py-1 text-[11px] font-bold text-white no-underline hover:bg-white/10">Live Desk →</Link>
    </div>
  )
}

export default function OwnerHome() {
  const { me } = useMeta()
  const q = useQuery({ queryKey: ['owner-home'], queryFn: () => get<OwnerHomeData>('/api/owner/home'), refetchInterval: 60_000 })
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
  const d = q.data!
  const t = d.today
  const first = String(me?.name ?? '').split(' ')[0]
  const dateText = new Date(`${t.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="mx-auto max-w-[1380px] flex flex-col gap-6 pb-10" data-testid="owner-home">
      <SovereignWelcomeBanner
        eyebrow={`${dateText} · Owner Executive Overview`}
        roleBadge="Company Owner · Shabib Siraj"
        title={`${greeting()}${first ? `, ${first}` : ''}`}
        accentText="— SWK Command"
        subtitle="Decisions come first, followed by live company telemetry across Attendance, Leads, Viewings, 12-Stage Deals, Cash Collection, and Office Reminders."
        metrics={[
          {
            label: 'Pending Decisions',
            value: d.counts.total,
            sub: d.counts.total > 0 ? 'Requires your Owner sign-off' : 'All decisions cleared',
            tone: d.counts.total > 0 ? 'gold' : 'emerald',
            href: '/decisions',
          },
          {
            label: 'Staff Checked In',
            value: `${t.staff_checked_in} / ${t.staff_total}`,
            sub: 'Live Reception QR attendance',
            tone: 'emerald',
            href: '/e/attendance',
          },
          {
            label: 'Open Deals & Viewings',
            value: `${t.open_deals} / ${t.viewings_today}`,
            sub: `${t.viewings_7d} viewings in 7 days`,
            tone: 'gold',
            href: '/pipeline',
          },
          {
            label: 'Collected (Month)',
            value: fmtAed(t.collected_month_aed, true),
            sub: `${t.new_leads_today} new leads today`,
            tone: 'emerald',
            href: '/e/receipts',
          },
        ]}
        children={<LiveTicker t={t} decisions={d.counts.total} />}
        actions={
          <>
            <ShineLink href="/shabibs-corner" variant="gold">
              <Crown size={13} /> Shabib&apos;s Corner
            </ShineLink>
            <ShineLink href="/pipeline" variant="emerald">
              <KanbanSquare size={13} /> 12-Stage Board
            </ShineLink>
            <Link
              to="/expenses"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 px-3.5 py-2 text-xs font-bold text-white no-underline transition"
            >
              <Wallet size={13} className="text-[#b8d8f4]" /> Expenses Hub <ArrowRight size={12} />
            </Link>
          </>
        }
      />

      {/* High-contrast Home Notifications & Briefings Card — pinned above the fold on mobile */}
      <div className="order-first lg:order-none">
        <HomeNotificationsCard />
      </div>

      {/* Decisions come first on every screen size */}
      <section className="bw-card p-5" aria-labelledby="decisions-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={20} className={d.counts.total ? 'mt-0.5 text-red-600' : 'mt-0.5 text-[var(--bw-primary)]'} />
            <div>
              <h2 id="decisions-heading" className="m-0 font-display text-[16px] font-extrabold text-[var(--bw-ink)]">
                {d.counts.total ? `${d.counts.total} waiting for your decision` : 'You are all caught up'}
              </h2>
              <p className="m-0 text-[12.5px] text-[var(--bw-muted)]">
                {ownerDecisionSummary(d.counts)}
                {d.counts.withdrawals_in_review
                  ? ` · ${d.counts.withdrawals_in_review} withdrawal${d.counts.withdrawals_in_review === 1 ? '' : 's'} still with the Manager`
                  : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/owner/access-matrix" className="bw-btn bw-btn-outline text-xs min-h-[32px] no-underline">
              Access Matrix <ArrowRight size={12} />
            </Link>
            <Link to="/decisions" className="bw-btn bw-btn-outline text-xs min-h-[32px] no-underline">
              All Decisions <ArrowRight size={12} />
            </Link>
          </div>
        </div>
        <div className="mt-3">
          <OwnerDecisionList items={d.decisions} limit={5} />
        </div>
      </section>

      {d.einvoicing && <EinvoicingCard e={d.einvoicing} />}

      <HomeBoard />

      <section aria-labelledby="today-heading" className="bw-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--bw-line)] px-5 py-4">
          <div>
            <h2 id="today-heading" className="m-0 flex items-center gap-2 font-display text-[17px] font-extrabold text-[var(--bw-ink)]">
              <Crown size={17} className="text-[var(--bw-gold)]" /> Today at SWK Properties
            </h2>
            <p className="m-0 text-[12.5px] text-[var(--bw-muted)]">Live Dubai snapshot for {t.date}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="bw-btn bw-btn-outline text-xs min-h-[34px]" onClick={() => void q.refetch()} disabled={q.isFetching}>
              <RefreshCw size={13} className={q.isFetching ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/shabibs-corner" className="bw-btn bw-btn-outline text-xs min-h-[34px] no-underline"><Crown size={13} /> Shabib&apos;s Corner</Link>
            <Link to="/home" className="bw-btn text-xs min-h-[34px] no-underline"><LayoutGrid size={13} /> All Apps</Link>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:grid-cols-6">
          <Link to="/e/attendance" className="no-underline block">
            <MetricTile
              label="Staff In"
              value={`${t.staff_checked_in} / ${t.staff_total}`}
              hint="Checked in today"
              tone={t.staff_total > 0 && t.staff_checked_in === 0 ? 'red' : 'emerald'}
            />
          </Link>
          <Link to="/crm" className="no-underline block">
            <MetricTile
              label="New Leads"
              value={t.new_leads_today}
              hint={t.new_leads_unassigned ? `${t.new_leads_unassigned} unassigned` : 'All contacted'}
              tone={t.new_leads_unassigned > 0 ? 'red' : 'navy'}
            />
          </Link>
          <Link to="/e/viewings" className="no-underline block">
            <MetricTile label="Viewings" value={t.viewings_today} hint={`${t.viewings_7d} in last 7 days`} tone="gold" />
          </Link>
          <Link to="/pipeline" className="no-underline block">
            <MetricTile label="Open Deals" value={t.open_deals} hint="Active in 12-stage board" tone="navy" />
          </Link>
          <Link to="/e/receipts" className="no-underline block">
            <MetricTile label="Collected" value={fmtAed(t.collected_month_aed, true)} hint="This month" tone="emerald" />
          </Link>
          <Link to="/e/tasks" className="no-underline block">
            <MetricTile
              label="Late Tasks"
              value={t.overdue_tasks}
              hint="Past due date"
              tone={t.overdue_tasks > 0 ? 'red' : 'default'}
            />
          </Link>
        </div>
      </section>
    </div>
  )
}
