import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, ArrowUpRight, Building2, CalendarCheck, Info, KanbanSquare, Receipt } from 'lucide-react'
import { get } from '../lib/api'
import { useMeta } from '../lib/meta'
import { Loading, ErrorBox } from '../ui/kit'
import { PIPELINE_12_STAGES } from '@shared/swk-pipeline'

/**
 * Company dashboard — one page for the whole of SWK Properties LLC:
 * money, deals by department, the 12-step pipeline, what closes soon and what needs attention.
 * Every number comes from /api/dashboard and /api/pipeline/12-stage (nothing is stored here).
 */

const aed = (n: unknown) => 'AED ' + Math.round(Number(n) || 0).toLocaleString('en-US')
const short = (n: unknown) => {
  const v = Number(n) || 0
  if (Math.abs(v) >= 1_000_000) return `AED ${(v / 1_000_000).toFixed(1)}M`
  if (Math.abs(v) >= 10_000) return `AED ${Math.round(v / 1_000)}K`
  return aed(v)
}
const has = (v: unknown) => v !== undefined && v !== null

const DEPTS = [
  { key: 'Sales of Off-Plan Projects', label: 'Off-Plan' },
  { key: 'Secondary Projects', label: 'Secondary' },
  { key: 'Leasing', label: 'Leasing' },
]

export function Dashboard() {
  const { me, can } = useMeta()
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => get<any>('/api/dashboard'), refetchInterval: 90_000 })
  const pipeQ = useQuery({ queryKey: ['pipeline-12-stage'], queryFn: () => get<any>('/api/pipeline/12-stage'), enabled: can('sales', 'view'), retry: false, refetchInterval: 60_000 })
  const expQ = useQuery({
    queryKey: ['dashboard-expenses-month'],
    queryFn: () => get<any>('/api/e/expenses', { pageSize: 200, sort: 'expense_date', dir: 'desc', filters: JSON.stringify([{ field: 'expense_date', op: 'starts', value: new Date().toISOString().slice(0, 7) }]) }),
    enabled: can('finance', 'view'),
    retry: false,
  })

  if (q.isLoading) return <Loading label="Loading company dashboard…" />
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />

  const d = q.data ?? {}
  const k = d.kpis ?? {}
  const charts = d.charts ?? {}
  const lists = d.lists ?? {}
  const stages: any[] = pipeQ.data?.stages ?? []
  const deals: any[] = stages.flatMap(s => (s.deals ?? []).map((x: any) => ({ ...x, prob: s.probability })))
  const spentMonth = (expQ.data?.rows ?? []).filter((r: any) => r.status !== 'Rejected').reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0)
  const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  const money = [
    ['Revenue this month', k.revenue_month, '/finance/statements'],
    ['Profit this month', k.profit_month, '/finance/statements'],
    ['Cash in bank', k.cash, '/e/bank_transactions'],
    ['Received this month', k.received_month, '/e/receipts'],
    ['Clients owe us', k.ar_outstanding, '/reports?r=ar_aging', k.ar_overdue ? `${short(k.ar_overdue)} overdue` : undefined],
    ['We owe suppliers', k.ap_outstanding, '/e/bills'],
    ['Spent this month', expQ.data ? spentMonth : undefined, '/home#home-expense-sheet', 'staff expenses'],
  ].filter(x => has(x[1])) as [string, number, string, string?][]

  const ops = [
    ['New leads today', k.leads_today, '/e/leads'],
    ['Open leads', pipeQ.data?.totals?.open_leads ?? k.leads_new, '/e/leads'],
    ['Viewings this week', k.viewings_week, '/e/viewings'],
    ['Offers waiting', k.offers_pending, '/e/offers'],
    ['Listings available', k.properties_available, '/e/properties'],
    ['Active seller mandates', k.mandates_active, '/e/mandates'],
    ['Mortgages in progress', pipeQ.data?.totals?.active_mortgages, '/e/mortgage_cases'],
    ['Leases to renew (90d)', k.renewals_due, '/e/leases'],
  ].filter(x => has(x[1])) as [string, number, string][]

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-champ">Company dashboard</div>
          <h1 className="m-0 mt-1 text-[26px] font-semibold tracking-tight text-ink">SWK Properties LLC</h1>
          <p className="m-0 mt-1 text-sm text-muted">{today} · {me?.name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/pipeline" className="btn outline sm"><KanbanSquare size={14} /> Deals board</Link>
          <Link to="/reports" className="btn outline sm">Reports</Link>
          <Link to="/market" className="btn sm">Market pulse <ArrowUpRight size={14} /></Link>
        </div>
      </header>

      {money.length > 0 && (
        <Section title="Money">
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-7">
            {money.map(([label, v, to, hint]) => <Tile key={label} label={label} value={short(v)} to={to} hint={hint} />)}
          </div>
        </Section>
      )}

      {stages.length > 0 && (
        <Section title="Deals by department" action={<Link to="/pipeline" className="text-[13px] text-ink no-underline hover:underline">Open board</Link>}>
          <div className="grid gap-2.5 md:grid-cols-4">
            {[{ key: 'all', label: 'Whole company' }, ...DEPTS].map(dep => {
              const list = dep.key === 'all' ? deals : deals.filter(x => x.department_division === dep.key)
              const value = list.reduce((s, x) => s + Number(x.deal_value_aed || 0), 0)
              const comm = list.reduce((s, x) => s + Number(x.commission_aed || 0), 0)
              const likely = list.reduce((s, x) => s + Number(x.commission_aed || 0) * Number(x.prob || 0), 0)
              return (
                <div key={dep.key} className={`rounded-[14px] border p-4 ${dep.key === 'all' ? 'border-obsidian bg-obsidian text-white' : 'border-line bg-card'}`}>
                  <div className={`text-[12px] font-medium ${dep.key === 'all' ? 'text-white/70' : 'text-muted'}`}>{dep.label}</div>
                  <div className="mt-1 text-[22px] font-semibold tabular-nums">{list.length} <span className="text-[13px] font-normal opacity-70">deals</span></div>
                  <dl className="m-0 mt-2 grid grid-cols-3 gap-2 text-[12px]">
                    <div><dt className="opacity-60">Value</dt><dd className="m-0 font-medium tabular-nums">{short(value)}</dd></div>
                    <div><dt className="opacity-60">Commission</dt><dd className="m-0 font-medium tabular-nums">{short(comm)}</dd></div>
                    <div><dt className="opacity-60">Likely</dt><dd className="m-0 font-medium tabular-nums">{short(likely)}</dd></div>
                  </dl>
                </div>
              )
            })}
          </div>
          <div className="mt-3 overflow-x-auto">
            <div className="flex min-w-[880px] gap-1">
              {PIPELINE_12_STAGES.map(st => {
                const n = stages.find(s => s.code === st.code)?.deals?.length ?? 0
                return (
                  <Link key={st.code} to="/pipeline" title={st.label} className="flex-1 rounded-[8px] border border-line bg-card px-2 py-2 text-center no-underline hover:border-line-strong">
                    <div className="font-mono text-[10.5px] text-muted">{String(st.step).padStart(2, '0')}</div>
                    <div className="text-[16px] font-semibold tabular-nums text-ink">{n}</div>
                    <div className="truncate text-[11px] text-muted">{st.shortLabel}</div>
                  </Link>
                )
              })}
            </div>
          </div>
        </Section>
      )}

      {ops.length > 0 && (
        <Section title="Sales activity">
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-8">
            {ops.map(([label, v, to]) => <Tile key={label} label={label} value={String(v ?? 0)} to={to} />)}
          </div>
        </Section>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        {Array.isArray(charts.revenue_trend) && charts.revenue_trend.length > 0 && (
          <Section title="Revenue, cost and profit" className="xl:col-span-2">
            <div className="h-[260px] rounded-[14px] border border-line bg-card p-3">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.revenue_trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} width={56} tickFormatter={v => short(v).replace('AED ', '')} />
                  <Tooltip formatter={(v: any) => aed(v)} contentStyle={{ borderRadius: 10, border: '1px solid var(--line)', fontSize: 12 }} />
                  <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#111824" fill="#111824" fillOpacity={0.08} strokeWidth={2} />
                  <Area type="monotone" dataKey="cost" name="Cost" stroke="#9f1239" fill="#9f1239" fillOpacity={0.05} strokeWidth={1.5} />
                  <Area type="monotone" dataKey="profit" name="Profit" stroke="#166534" fill="#166534" fillOpacity={0.08} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Section>
        )}
        <Section title="Needs attention">
          <div className="space-y-2">
            {(d.alerts ?? []).length === 0 && <p className="m-0 rounded-[14px] border border-line bg-card p-4 text-[13px] text-muted">Nothing urgent right now.</p>}
            {(d.alerts ?? []).slice(0, 8).map((a: any, i: number) => (
              <Link key={i} to={a.link || '#'} className="flex items-start gap-2.5 rounded-[12px] border border-line bg-card p-3 text-[13px] text-ink no-underline hover:border-line-strong">
                {a.level === 'info' ? <Info size={15} className="mt-0.5 shrink-0 text-muted" /> : <AlertTriangle size={15} className={`mt-0.5 shrink-0 ${a.level === 'danger' ? 'text-signal' : 'text-champ'}`} />}
                <span>{a.text}</span>
              </Link>
            ))}
          </div>
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <ListCard title="Closing in the next 10 days" icon={<CalendarCheck size={15} />} rows={lists.target_closes} empty="No deals due to close."
          render={(r: any) => <Row key={r.id} to={`/e/jobs/${r.id}`} title={r.client || r.job_no} sub={r.property} right={r.target_close} />} />
        <ListCard title="Viewings this week" icon={<Building2 size={15} />} rows={lists.upcoming_viewings} empty="No viewings booked."
          render={(r: any) => <Row key={r.id} to={`/e/viewings/${r.id}`} title={r.property_title || r.viewing_no} sub={`${r.contact || 'Client'} · ${r.agent || 'Agent'}`} right={String(r.scheduled_at || '').slice(0, 16).replace('T', ' ')} />} />
        <ListCard title="Offers in negotiation" icon={<Receipt size={15} />} rows={lists.offers_pipeline} empty="No open offers."
          render={(r: any) => <Row key={r.id} to={`/e/offers/${r.id}`} title={r.property_title || r.offer_no} sub={`${r.buyer || 'Buyer'} · ${r.status}`} right={short(r.offer_price)} />} />
      </div>
    </div>
  )
}

function Section({ title, action, className = '', children }: { title: string; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={className}>
      <div className="mb-2 flex items-center justify-between"><h2 className="m-0 text-[15px] font-semibold text-ink">{title}</h2>{action}</div>
      {children}
    </section>
  )
}

function Tile({ label, value, to, hint }: { label: string; value: string; to: string; hint?: string }) {
  return (
    <Link to={to} className="block rounded-[14px] border border-line bg-card p-3.5 no-underline transition-colors hover:border-line-strong">
      <div className="text-[11.5px] text-muted">{label}</div>
      <div className="mt-1 text-[19px] font-semibold tabular-nums text-ink">{value}</div>
      {hint && <div className={`mt-0.5 text-[11.5px] ${hint.includes('overdue') ? 'text-signal' : 'text-muted'}`}>{hint}</div>}
    </Link>
  )
}

function ListCard({ title, icon, rows, empty, render }: { title: string; icon: React.ReactNode; rows?: any[]; empty: string; render: (r: any) => React.ReactNode }) {
  if (!Array.isArray(rows)) return null
  return (
    <section className="rounded-[14px] border border-line bg-card">
      <h2 className="m-0 flex items-center gap-2 border-b border-line px-4 py-3 text-[14px] font-semibold text-ink">{icon}{title}</h2>
      <div className="divide-y divide-[var(--line)]">{rows.length === 0 ? <p className="m-0 p-4 text-[13px] text-muted">{empty}</p> : rows.slice(0, 8).map(render)}</div>
    </section>
  )
}

function Row({ to, title, sub, right }: { to: string; title?: string; sub?: string; right?: string }) {
  return (
    <Link to={to} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px] no-underline hover:bg-soft">
      <span className="min-w-0"><span className="block truncate font-medium text-ink">{title || '—'}</span>{sub && <span className="block truncate text-[12px] text-muted">{sub}</span>}</span>
      {right && <span className="shrink-0 tabular-nums text-[12px] text-body">{right}</span>}
    </Link>
  )
}
