import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  BarChart3, Briefcase, CalendarCheck, ClipboardList, Crown, Database, FileSpreadsheet, LayoutDashboard, LayoutGrid,
  LineChart, Radio, Settings, ShieldCheck, UserCheck, UserPlus, Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { get } from '../lib/api'
import { useMeta } from '../lib/meta'
import { ErrorBox, Loading } from '../ui/kit'
import { OwnerDecisionList, type OwnerDecisionItem } from '../components/OwnerDecisionList'
import { ownerDecisionSummary, type OwnerDecisionCounts } from '../lib/ownerDecisions'

interface OwnerHomeData {
  decisions: OwnerDecisionItem[]
  counts: OwnerDecisionCounts
  today: {
    date: string; staff_total: number; staff_checked_in: number; new_leads_today: number; new_leads_unassigned: number
    viewings_today: number; viewings_7d: number; open_deals: number; collected_month_aed: number; overdue_tasks: number
  }
}

/** Where the Owner goes next. Names say what the screen holds. */
const GO_TO: { label: string; hint: string; to: string; icon: LucideIcon }[] = [
  { label: 'Owner workspace', hint: 'Team to-dos, closings, commissions, private files', to: '/shabibs-corner', icon: Crown },
  { label: 'Team today', hint: 'Who is in, tasks, field visits', to: '/command-center', icon: Radio },
  { label: 'Business dashboard', hint: 'Cash, revenue, deals by stage', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Deals board', hint: 'Every deal from listing to handover', to: '/pipeline', icon: Briefcase },
  { label: 'Company records', hint: 'Developers, areas, projects and changes', to: '/master-log', icon: Database },
  { label: 'Reports', hint: 'Sales, finance and team reports', to: '/reports', icon: BarChart3 },
  { label: 'Market Pulse', hint: 'Area prices and DLD transactions', to: '/market', icon: LineChart },
  { label: 'DLD Import', hint: 'Add the latest DLD transactions', to: '/dld-import', icon: FileSpreadsheet },
  { label: 'All apps', hint: 'Every module in SWK OS', to: '/home', icon: LayoutGrid },
  { label: 'Settings', hint: 'Company details, users, sections', to: '/admin/settings', icon: Settings },
]

const aed = (n: number) => `AED ${Math.round(n).toLocaleString('en-AE')}`
const greeting = () => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Dubai' }).format(new Date()))
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function Tile({ label, value, hint, to, icon: Icon, warn }: { label: string; value: string | number; hint?: string; to: string; icon: LucideIcon; warn?: boolean }) {
  return (
    <Link to={to} className={`no-underline rounded-[10px] border bg-white p-3 transition-colors hover:border-line-strong ${warn ? 'border-[#9f1239]/35' : 'border-line'}`}>
      <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted"><Icon size={13} /> {label}</div>
      <div className={`mt-1 font-mono text-[22px] font-semibold tabular-nums leading-none ${warn ? 'text-[#9f1239]' : 'text-ink'}`}>{value}</div>
      {hint && <div className="mt-1 text-[11.5px] text-muted">{hint}</div>}
    </Link>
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
    <div className="mx-auto max-w-[1180px] space-y-4 pb-8" data-testid="owner-home">
      <header>
        <div className="text-[12px] font-medium text-muted">{dateText}</div>
        <h1 className="m-0 text-[24px] font-semibold tracking-[-0.02em] text-ink sm:text-[28px]">{greeting()}{first ? `, ${first}` : ''}</h1>
      </header>

      {/* Decisions come first on every screen size: this is the Owner's job that nobody else can do. */}
      <section className="rounded-[12px] border border-line bg-white p-4" aria-labelledby="decisions-heading">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={20} className={d.counts.total ? 'mt-0.5 text-[#9f1239]' : 'mt-0.5 text-[#166534]'} />
            <div>
              <h2 id="decisions-heading" className="m-0 text-[16px] font-semibold text-ink">{d.counts.total ? `${d.counts.total} waiting for your decision` : 'You are all caught up'}</h2>
              <p className="m-0 text-[12.5px] text-muted">{ownerDecisionSummary(d.counts)}{d.counts.withdrawals_in_review ? ` · ${d.counts.withdrawals_in_review} withdrawal${d.counts.withdrawals_in_review === 1 ? '' : 's'} still with the Manager` : ''}</p>
            </div>
          </div>
          {d.counts.total > 0 && <Link to="/decisions" className="btn outline sm no-underline shrink-0">Open all</Link>}
        </div>
        <div className="mt-2"><OwnerDecisionList items={d.decisions} limit={5} /></div>
      </section>

      <section aria-labelledby="today-heading">
        <h2 id="today-heading" className="m-0 mb-2 text-[14px] font-semibold text-ink">Today</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <Tile label="Staff in" value={`${t.staff_checked_in} / ${t.staff_total}`} hint="Checked in today" to="/e/attendance" icon={UserCheck} warn={t.staff_total > 0 && t.staff_checked_in === 0} />
          <Tile label="New leads" value={t.new_leads_today} hint={t.new_leads_unassigned ? `${t.new_leads_unassigned} not yet contacted` : 'All contacted'} to="/e/leads" icon={UserPlus} warn={t.new_leads_unassigned > 0} />
          <Tile label="Viewings" value={t.viewings_today} hint={`${t.viewings_7d} in the last 7 days`} to="/e/viewings" icon={CalendarCheck} />
          <Tile label="Open deals" value={t.open_deals} hint="Not yet completed" to="/pipeline" icon={Briefcase} />
          <Tile label="Collected" value={aed(t.collected_month_aed)} hint="This month" to="/e/receipts" icon={Wallet} />
          <Tile label="Late tasks" value={t.overdue_tasks} hint="Past their due date" to="/e/tasks" icon={ClipboardList} warn={t.overdue_tasks > 0} />
        </div>
      </section>

      <section aria-labelledby="goto-heading">
        <h2 id="goto-heading" className="m-0 mb-2 text-[14px] font-semibold text-ink">Go to</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {GO_TO.map(g => (
            <Link key={g.to} to={g.to} className="no-underline flex items-start gap-2.5 rounded-[10px] border border-line bg-white p-3 hover:border-line-strong">
              <g.icon size={17} className="mt-0.5 shrink-0 text-[#9a7228]" />
              <span className="min-w-0"><span className="block text-[13.5px] font-semibold text-ink">{g.label}</span><span className="block text-[11.5px] text-muted">{g.hint}</span></span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}
