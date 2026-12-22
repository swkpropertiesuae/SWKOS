import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  Briefcase,
  CalendarClock,
  Crown,
  KanbanSquare,
  LayoutGrid,
  RefreshCw,
  Scale,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react'
import { get } from '../lib/api'
import { useMeta } from '../lib/meta'
import { ActionButton, ErrorBox, Loading, SectionCard, StatTile } from '../ui/kit'
import { OwnerDecisionList, type OwnerDecisionItem } from '../components/OwnerDecisionList'
import { ownerDecisionSummary, type OwnerDecisionCounts } from '../lib/ownerDecisions'
import { SovereignWelcomeBanner } from '../components/os/SovereignWelcomeBanner'
import { fmtAed, StatusPill } from '../components/os/UiKit'
import { HomeBoard } from '../components/HomeBoard'
import { HomeNotificationsCard } from '../components/HomeNotificationsCard'
import { EditableUiBlock } from '../context/UiCustomiserContext'
import { CustomSectionBlocks } from '../components/office/CustomSectionBlocks'
import { CorporatePageTransition } from '../components/ui/CorporatePrimitives21'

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
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })

function EinvoicingCard({ e }: { e: EinvoicingAlert }) {
  const overdue = e.level === 'overdue'
  const aspDone = e.steps.find(s => s.key === 'asp')?.done
  return (
    <section
      className={`rounded-2xl border p-4 ${overdue ? 'bw-row-alert-red border-red-400/60' : 'bw-row-followup border-amber-400/60'}`}
      data-testid="einvoicing-alert"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 font-display text-[15px] font-extrabold text-[var(--bw-ink)]">
          {overdue ? 'E-invoicing deadline missed' : 'UAE E-invoicing readiness'}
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
        {e.steps.map(s => (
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

export default function OwnerHome() {
  const { me } = useMeta()
  const q = useQuery({ queryKey: ['owner-home'], queryFn: () => get<OwnerHomeData>('/api/owner/home'), refetchInterval: 60_000 })
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
  const d = q.data!
  const t = d.today
  const first = String(me?.name ?? '').split(' ')[0]
  const dateText = new Date(`${t.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })

  return (
    <CorporatePageTransition className="space-y-6 pb-8">
      <div data-testid="owner-home" className="space-y-6">
        <SovereignWelcomeBanner
          guideId="owner-welcome-banner"
          eyebrow={`${dateText} · Owner Executive Overview`}
          roleBadge="Company Owner · SWK Command"
          title={`${greeting()}${first ? `, ${first}` : ''}`}
          subtitle="Today's numbers and decisions requiring your Owner sign-off across SWK Properties LLC."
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
          actions={
            <>
              <Link
                to="/shabibs-corner"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5e9ed2] hover:bg-[#7fb6e2] text-[#061428] text-xs font-bold no-underline transition-colors"
              >
                <Crown className="w-3.5 h-3.5" />
                Shabib&apos;s Corner
              </Link>
              <Link
                to="/pipeline"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#144272] hover:bg-[#1e548c] text-white text-xs font-semibold border border-[#5e9ed2]/35 no-underline transition-colors"
              >
                <KanbanSquare className="w-3.5 h-3.5" />
                12-Stage Board
              </Link>
              <Link
                to="/expenses"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/16 text-white text-xs font-semibold border border-white/15 no-underline transition-colors"
              >
                <Wallet className="w-3.5 h-3.5 text-[#b8d8f4]" />
                Expenses Hub
              </Link>
            </>
          }
        />

        {d.einvoicing && <EinvoicingCard e={d.einvoicing} />}

        {/* Calm Owner Today Strip (Exact Betterway 6-Tile SectionCard) */}
        <EditableUiBlock
          id="owner-today-strip"
          defaultTitle="Today at SWK Properties"
          defaultSubtitle={`Live Dubai snapshot for ${t.date}`}
        >
          {({ title, subtitle }) => (
            <SectionCard
              title={
                <span className="inline-flex items-center gap-2">
                  <Crown className="w-4 h-4 text-[#5e9ed2]" />
                  {title}
                </span>
              }
              subtitle={subtitle}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton
                    variant="secondary"
                    size="sm"
                    icon={<RefreshCw className={`w-3.5 h-3.5 ${q.isFetching ? 'animate-spin' : ''}`} />}
                    onClick={() => void q.refetch()}
                  >
                    Refresh
                  </ActionButton>
                  <Link to="/shabibs-corner" className="no-underline">
                    <ActionButton variant="chrome" size="sm" icon={<ShieldCheck className="w-3.5 h-3.5" />}>
                      Owner Suite
                    </ActionButton>
                  </Link>
                  <Link to="/home" className="no-underline">
                    <ActionButton variant="primary" size="sm" icon={<LayoutGrid className="w-3.5 h-3.5" />}>
                      All Apps
                    </ActionButton>
                  </Link>
                </div>
              }
            >
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <EditableUiBlock id="owner-kpi-staff" defaultTitle="Staff Checked In" defaultSubtitle="Al Saqr & Field Team">
                  {({ title: lbl, subtitle: sub }) => (
                    <StatTile
                      label={lbl}
                      value={`${t.staff_checked_in} / ${t.staff_total}`}
                      hint={sub}
                      tone={t.staff_total > 0 && t.staff_checked_in === 0 ? 'crimson' : 'emerald'}
                      icon={<Users className="w-4 h-4" />}
                      to="/e/attendance"
                    />
                  )}
                </EditableUiBlock>
                <EditableUiBlock
                  id="owner-kpi-leads"
                  defaultTitle="New Leads Today"
                  defaultSubtitle={t.new_leads_unassigned ? `${t.new_leads_unassigned} unassigned` : 'All contacted'}
                >
                  {({ title: lbl, subtitle: sub }) => (
                    <StatTile
                      label={lbl}
                      value={t.new_leads_today}
                      hint={sub}
                      tone={t.new_leads_unassigned > 0 ? 'crimson' : 'sapphire'}
                      icon={<Briefcase className="w-4 h-4" />}
                      to="/crm"
                    />
                  )}
                </EditableUiBlock>
                <EditableUiBlock
                  id="owner-kpi-viewings"
                  defaultTitle="Viewings Today"
                  defaultSubtitle={`${t.viewings_7d} in last 7 days`}
                >
                  {({ title: lbl, subtitle: sub }) => (
                    <StatTile
                      label={lbl}
                      value={t.viewings_today}
                      hint={sub}
                      tone="gold"
                      icon={<CalendarClock className="w-4 h-4" />}
                      to="/e/viewings"
                    />
                  )}
                </EditableUiBlock>
                <EditableUiBlock id="owner-kpi-deals" defaultTitle="Open Deals" defaultSubtitle="12-stage deal board">
                  {({ title: lbl, subtitle: sub }) => (
                    <StatTile
                      label={lbl}
                      value={t.open_deals}
                      hint={sub}
                      tone="navy"
                      icon={<KanbanSquare className="w-4 h-4" />}
                      to="/pipeline"
                    />
                  )}
                </EditableUiBlock>
                <EditableUiBlock id="owner-kpi-collected" defaultTitle="Collected Month" defaultSubtitle="Verified receipts">
                  {({ title: lbl, subtitle: sub }) => (
                    <StatTile
                      label={lbl}
                      value={fmtAed(t.collected_month_aed, true)}
                      hint={sub}
                      tone="emerald"
                      icon={<Wallet className="w-4 h-4" />}
                      to="/e/receipts"
                    />
                  )}
                </EditableUiBlock>
                <EditableUiBlock id="owner-kpi-decisions" defaultTitle="Pending Decisions" defaultSubtitle={`${t.overdue_tasks} late tasks`}>
                  {({ title: lbl, subtitle: sub }) => (
                    <StatTile
                      label={lbl}
                      value={d.counts.total}
                      hint={sub}
                      tone={d.counts.total > 0 ? 'amber' : 'emerald'}
                      icon={<Scale className="w-4 h-4" />}
                      to="/decisions"
                    />
                  )}
                </EditableUiBlock>
              </div>
            </SectionCard>
          )}
        </EditableUiBlock>

        {/* Decisions Requiring Owner Sign-Off */}
        <EditableUiBlock
          id="owner-decisions-section"
          defaultTitle={d.counts.total ? `${d.counts.total} Decisions Requiring Owner Sign-Off` : 'Owner Decisions Queue — All Caught Up'}
          defaultSubtitle={`${ownerDecisionSummary(d.counts)}${d.counts.withdrawals_in_review ? ` · ${d.counts.withdrawals_in_review} withdrawal(s) with Manager` : ''}`}
        >
          {({ title, subtitle }) => (
            <SectionCard
              title={
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className={`w-4 h-4 ${d.counts.total > 0 ? 'text-rose-600' : 'text-[#144272] dark:text-[#5e9ed2]'}`} />
                  {title}
                </span>
              }
              subtitle={subtitle}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <Link to="/owner/access-matrix" className="no-underline">
                    <ActionButton variant="secondary" size="sm">
                      Access Matrix →
                    </ActionButton>
                  </Link>
                  <Link to="/decisions" className="no-underline">
                    <ActionButton variant="primary" size="sm">
                      Full Queue ({d.counts.total}) →
                    </ActionButton>
                  </Link>
                </div>
              }
            >
              <OwnerDecisionList items={d.decisions} limit={6} />
            </SectionCard>
          )}
        </EditableUiBlock>

        <EditableUiBlock id="owner-notifications" defaultTitle="Live Briefings & Corporate Alerts">
          <HomeNotificationsCard />
        </EditableUiBlock>

        <EditableUiBlock id="owner-home-board" defaultTitle="Department Sticky Board & Follow-Ups">
          <HomeBoard />
        </EditableUiBlock>

        <CustomSectionBlocks scope="owner-home" compact />
      </div>
    </CorporatePageTransition>
  )
}
