import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Crown,
  Info,
  KanbanSquare,
  PhoneCall,
  Receipt,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react'
import { get, put } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'
import { Loading, ErrorBox } from '../ui/kit'
import { canAccessShabibsCorner } from '@shared/swk-staff-access'
import { PIPELINE_12_STAGES } from '@shared/swk-pipeline'
import { SovereignWelcomeBanner } from '../components/os/SovereignWelcomeBanner'
import { fmtAed, MetricTile, ShineLink, StatusPill } from '../components/os/UiKit'

const has = (v: unknown) => v !== undefined && v !== null

const DEPTS = [
  { key: 'Sales of Off-Plan Projects', label: 'Off-Plan Projects' },
  { key: 'Secondary Projects', label: 'Secondary Resale' },
  { key: 'Leasing', label: 'Leasing & Ejari' },
]

const NON_CONVERSION_REASONS = [
  'Price / Budget Mismatch',
  'Location / Community Preference Changed',
  'Mortgage Rejection / Financing Delay',
  'Unit Sold / Leased to Another Client',
  'Bought Through Competitor / Direct Developer',
  'Client Postponed Decision',
  'Payment Plan / Cheque Terms Not Agreed',
  'Unresponsive / Invalid Contact',
] as const

type MonitorLead = {
  id: number
  reference_code: string
  client_name: string
  contact_name: string
  phone: string
  source: string
  department: string
  community: string
  budget_aed: number
  finance_type: string
  status: string
  status_category: 'ONGOING' | 'CANCELLED_LOST' | 'NEW_FOLLOWUP'
  status_notice: string
  cancellation_reason: string
  cancellation_notes: string
  remarks: string
  next_follow_up: string | null
  assigned_to_name: string
}

type DayLedgerRow = {
  date: string
  cold_calls: number
  leads: number
  viewings: number
  offers: number
  contracts: number
  deals_opened: number
  deals_closed: number
}

export function Dashboard() {
  const { me, can } = useMeta()
  const qc = useQueryClient()
  const toast = useToast()

  const [ledgerWindow, setLedgerWindow] = useState<'today' | '7d' | '14d'>('7d')
  const [leadFilter, setLeadFilter] = useState<'ALL' | 'ONGOING' | 'CANCELLED_LOST' | 'NEW_FOLLOWUP'>('ALL')
  const [cancelModal, setCancelModal] = useState<{
    id: number
    ref: string
    name: string
    mode: 'Lost' | 'Cancelled'
  } | null>(null)
  const [cancelReason, setCancelReason] = useState<string>(NON_CONVERSION_REASONS[0])
  const [cancelNotes, setCancelNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const q = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => get<any>('/api/dashboard'),
    refetchInterval: 90_000,
  })
  const pipeQ = useQuery({
    queryKey: ['pipeline-12-stage'],
    queryFn: () => get<any>('/api/pipeline/12-stage'),
    enabled: can('sales', 'view'),
    retry: false,
    refetchInterval: 60_000,
  })
  const expQ = useQuery({
    queryKey: ['dashboard-expenses-month'],
    queryFn: () =>
      get<any>('/api/e/expenses', {
        pageSize: 200,
        sort: 'expense_date',
        dir: 'desc',
        filters: JSON.stringify([{ field: 'expense_date', op: 'starts', value: new Date().toISOString().slice(0, 7) }]),
      }),
    enabled: can('finance', 'view'),
    retry: false,
  })

  const d = q.data ?? {}
  const k = d.kpis ?? {}
  const charts = d.charts ?? {}
  const lists = d.lists ?? {}
  const leadMonitor: MonitorLead[] = d.lead_status_monitor ?? []
  const agentBreakdown: Array<{ name: string; total: number; ongoing: number; cancelled_lost: number; new_followup: number }> =
    d.agent_breakdown ?? []
  const allLedgerRows: DayLedgerRow[] = d.day_by_day_ledger ?? []

  const ongoingLeads = useMemo(() => leadMonitor.filter((l) => l.status_category === 'ONGOING'), [leadMonitor])
  const cancelledLostLeads = useMemo(() => leadMonitor.filter((l) => l.status_category === 'CANCELLED_LOST'), [leadMonitor])
  const newFollowupLeads = useMemo(() => leadMonitor.filter((l) => l.status_category === 'NEW_FOLLOWUP'), [leadMonitor])

  const visibleMonitorLeads = useMemo(
    () => (leadFilter === 'ALL' ? leadMonitor : leadMonitor.filter((l) => l.status_category === leadFilter)),
    [leadMonitor, leadFilter],
  )

  const visibleLedgerRows = useMemo(
    () => (ledgerWindow === 'today' ? allLedgerRows.slice(0, 1) : ledgerWindow === '7d' ? allLedgerRows.slice(0, 7) : allLedgerRows),
    [allLedgerRows, ledgerWindow],
  )

  const ledgerTotals = useMemo(
    () =>
      visibleLedgerRows.reduce(
        (acc, r) => ({
          cold_calls: acc.cold_calls + r.cold_calls,
          leads: acc.leads + r.leads,
          viewings: acc.viewings + r.viewings,
          offers: acc.offers + r.offers,
          contracts: acc.contracts + r.contracts,
          deals_opened: acc.deals_opened + r.deals_opened,
          deals_closed: acc.deals_closed + r.deals_closed,
        }),
        { cold_calls: 0, leads: 0, viewings: 0, offers: 0, contracts: 0, deals_opened: 0, deals_closed: 0 },
      ),
    [visibleLedgerRows],
  )

  if (q.isLoading) return <Loading label="Loading SWK Properties executive dashboard…" />
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />

  const stages: any[] = pipeQ.data?.stages ?? []
  const deals: any[] = stages.flatMap((s) => (s.deals ?? []).map((x: any) => ({ ...x, prob: s.probability })))
  const totalDealValue = deals.reduce((s, x) => s + Number(x.deal_value_aed || 0), 0)
  const totalCommission = deals.reduce((s, x) => s + Number(x.commission_aed || 0), 0)
  const spentMonth = (expQ.data?.rows ?? [])
    .filter((r: any) => r.status !== 'Rejected')
    .reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0)

  const isOwner = canAccessShabibsCorner(me)
  const isLeadership = d.role_profile === 'owner' || d.role_profile === 'admin' || d.role_profile === 'manager'
  const firstName = String(me?.name || '').split(' ')[0]

  const updateLeadStatus = async (leadId: number, patch: Record<string, unknown>, okMsg: string) => {
    setBusy(true)
    try {
      await put(`/api/e/leads/${leadId}`, patch)
      toast.ok(okMsg)
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
      void qc.invalidateQueries({ queryKey: ['crm-hub-leads'] })
      return true
    } catch (err: any) {
      toast.error(err?.message || 'Could not update lead')
      return false
    } finally {
      setBusy(false)
    }
  }

  const submitCancelLost = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cancelModal) return
    if (cancelNotes.trim().length < 3) {
      toast.error('Please enter a brief explanation for cancellation / loss.')
      return
    }
    const ok = await updateLeadStatus(
      cancelModal.id,
      {
        status: cancelModal.mode,
        non_conversion_reason: cancelReason,
        non_conversion_notes: cancelNotes.trim(),
      },
      `${cancelModal.ref} marked ${cancelModal.mode} — RED alert published!`,
    )
    if (ok) {
      setCancelModal(null)
      setCancelNotes('')
    }
  }

  const moneyTiles = [
    ['Revenue (Month)', k.revenue_month, '/finance/statements', undefined],
    ['Profit (Month)', k.profit_month, '/finance/statements', undefined],
    ['Cash in Bank', k.cash, '/e/bank_transactions', undefined],
    ['Received (Month)', k.received_month, '/e/receipts', undefined],
    ['Receivables (AR)', k.ar_outstanding, '/reports?r=ar_aging', k.ar_overdue ? `${fmtAed(k.ar_overdue, true)} overdue` : undefined],
    ['Payables (AP)', k.ap_outstanding, '/e/bills', undefined],
    ['Staff Expenses', expQ.data ? spentMonth : undefined, '/expenses', 'this month'],
  ].filter((x) => has(x[1])) as [string, number, string, string | undefined][]

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 pb-10">
      {/* 1. Sovereign DIFC Executive Welcome Hero Card */}
      <SovereignWelcomeBanner
        guideId="dash-hero"
        eyebrow={
          isOwner
            ? 'Owner Global Command · All Real Estate Leads & Day-by-Day'
            : isLeadership
              ? 'Operations Management Command · All Team Leads & Alerts'
              : 'Real Estate Advisor Desk · Live Status Monitor'
        }
        roleBadge={d.role_label || me?.role || 'SWK Properties Dubai'}
        title={isOwner ? 'Executive Real Estate' : 'Your Daily Brokerage'}
        accentText={isOwner ? 'Command Dashboard' : 'Dashboard'}
        subtitle={
          <>
            {firstName ? `Welcome back, ${firstName}. ` : ''}Live visibility across{' '}
            <strong className="text-white">Ongoing Leads (Highlighted Green)</strong>,{' '}
            <strong className="text-[#fecaca]">Cancelled / Lost Alerts (Highlighted Red + Reason)</strong> &amp;{' '}
            <strong className="text-white">12-Stage Off-Plan, Secondary &amp; Leasing Deals</strong>.
          </>
        }
        metrics={[
          {
            label: 'Active Pipeline Book',
            value: fmtAed(totalDealValue || k.pipeline_value || 0, true),
            sub: `Est. Commission ${fmtAed(totalCommission || k.commission_expected || 0, true)}`,
            tone: 'gold',
            href: '/pipeline',
          },
          {
            label: 'Ongoing Leads (Green)',
            value: k.ongoing_leads_count ?? ongoingLeads.length,
            sub: `${deals.length} active deals · ${k.leads_today ?? 0} new today`,
            tone: 'emerald',
            href: '/crm',
          },
          {
            label: 'Cancelled / Lost Alerts',
            value: k.cancelled_lost_leads_count ?? cancelledLostLeads.length,
            sub: (k.cancelled_lost_leads_count ?? cancelledLostLeads.length) > 0 ? 'Red alert & reason below' : 'Zero lost alerts',
            tone: 'neutral',
            href: '/crm',
          },
          {
            label: 'Viewings & Open Tasks',
            value: `${k.viewings_week ?? 0} / ${k.open_tasks_count ?? k.my_tasks ?? 0}`,
            sub: `${k.offers_pending ?? 0} pending offers · ${k.properties_available ?? 0} units live`,
            tone: 'gold',
            href: '/e/viewings',
          },
        ]}
        actions={
          <>
            <Link
              to="/cold-calling"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 px-3.5 py-2 text-xs font-bold text-white no-underline transition"
            >
              <PhoneCall size={13} className="text-[#9ec5e6]" /> Cold Calling
            </Link>
            <ShineLink href="/crm" variant="gold">
              CRM &amp; Ref #
            </ShineLink>
            <ShineLink href="/pipeline" variant="emerald">
              12-Stage Deals Board
            </ShineLink>
            {can('finance', 'view') && (
              <Link
                to="/expenses"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 px-3.5 py-2 text-xs font-bold text-white no-underline transition"
              >
                <Wallet size={13} className="text-[#b8d8f4]" /> Expenses
              </Link>
            )}
            {isOwner && (
              <Link
                to="/shabibs-corner"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#5e9ed2]/22 hover:bg-[#5e9ed2]/34 border border-[#5e9ed2]/55 px-3.5 py-2 text-xs font-bold text-[#b8d8f4] no-underline transition"
              >
                <Crown size={13} /> Shabib&apos;s Corner <ArrowRight size={13} />
              </Link>
            )}
          </>
        }
      />

      {/* 2. Real Estate Operations Chain Executive Briefing (matching BETTERWAYOS Dark Header Intelligence Card) */}
      <section
        data-bw-guide="dash-ops-chain"
        className="rounded-[22px] border border-[var(--bw-line)] bg-[var(--bw-card)] overflow-hidden shadow-sm"
        aria-label="SWK Real Estate Operations Briefing"
      >
        <div className="bg-[#061428] text-white px-5 py-4 border-b border-[#5e9ed2]/38 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-[#5e9ed2]/20 border border-[#5e9ed2]/50 text-[#b8d8f4]">
              <KanbanSquare size={18} />
            </span>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#b8d8f4]">
                SWK Properties Corporate Brokerage Chain · Live Telemetry
              </div>
              <h2 className="m-0 font-display text-[17px] font-extrabold text-white">
                {deals.length} Active Deals · {k.offers_pending ?? 0} Pending Offers · {k.mandates_active ?? 0} Active Mandates · {k.viewings_week ?? 0} Viewings This Week
              </h2>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-bold text-slate-200">
              Agent → Ops Manager (Haseeb / Rex) → DLD / Developer / Bank → Owner (Shabib)
            </span>
            <Link
              to="/pipeline"
              className="rounded-full bg-[#b8d8f4] hover:bg-[#dcebfb] text-[#061428] px-3.5 py-1.5 text-[11px] font-extrabold no-underline inline-flex items-center gap-1 transition"
            >
              Open 12-Stage Deal Desk <ArrowRight size={12} />
            </Link>
          </div>
        </div>

        <div className="p-4 sm:p-5 grid gap-3 md:grid-cols-4">
          {[{ key: 'all', label: 'Whole Company (All Desks)' }, ...DEPTS].map((dep) => {
            const list = dep.key === 'all' ? deals : deals.filter((x) => x.department_division === dep.key)
            const val = list.reduce((s, x) => s + Number(x.deal_value_aed || 0), 0)
            const comm = list.reduce((s, x) => s + Number(x.commission_aed || 0), 0)
            const likely = list.reduce((s, x) => s + Number(x.commission_aed || 0) * Number(x.prob || 0), 0)
            const isAll = dep.key === 'all'
            return (
              <div
                key={dep.key}
                className={`rounded-[16px] border p-4 ${
                  isAll
                    ? 'bw-glossy-black border-[#5e9ed2]/42 text-white'
                    : 'border-[var(--bw-line-strong)] bg-[var(--bw-soft)]/55 text-[var(--bw-ink)]'
                }`}
              >
                <div className="relative z-10">
                  <div className={`text-[10.5px] font-extrabold uppercase tracking-[0.1em] ${isAll ? 'text-[#b8d8f4]' : 'text-[var(--bw-muted)]'}`}>
                    {dep.label}
                  </div>
                  <div className={`mt-1 font-display text-[24px] font-extrabold font-mono-num leading-tight ${isAll ? 'text-white' : 'text-[var(--bw-ink)]'}`}>
                    {list.length}{' '}
                    <span className={`text-[12px] font-semibold ${isAll ? 'text-[#9ec5e6]' : 'text-[var(--bw-muted)]'}`}>deals</span>
                  </div>
                  <dl className={`m-0 mt-2.5 grid grid-cols-3 gap-2 text-[11px] pt-2 border-t ${isAll ? 'border-white/15' : 'border-[var(--bw-line)]'}`}>
                    <div>
                      <dt className={isAll ? 'text-[#9ec5e6]/85' : 'text-[var(--bw-muted)]'}>Volume</dt>
                      <dd className={`m-0 font-bold font-mono-num ${isAll ? 'text-white' : 'text-[var(--bw-ink)]'}`}>{fmtAed(val, true)}</dd>
                    </div>
                    <div>
                      <dt className={isAll ? 'text-[#9ec5e6]/85' : 'text-[var(--bw-muted)]'}>Comm.</dt>
                      <dd className={`m-0 font-bold font-mono-num ${isAll ? 'text-[#b8d8f4]' : 'text-[var(--bw-primary)]'}`}>{fmtAed(comm, true)}</dd>
                    </div>
                    <div>
                      <dt className={isAll ? 'text-[#9ec5e6]/85' : 'text-[var(--bw-muted)]'}>Weighted</dt>
                      <dd className={`m-0 font-bold font-mono-num ${isAll ? 'text-white' : 'text-[var(--bw-ink)]'}`}>{fmtAed(likely, true)}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            )
          })}
        </div>

        {/* 12-Stage Pipeline Velocity Strip */}
        {stages.length > 0 && (
          <div className="px-4 sm:px-5 pb-4 overflow-x-auto">
            <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5 min-w-[720px]">
              {PIPELINE_12_STAGES.map((st) => {
                const count = stages.find((s) => s.code === st.code)?.deals?.length ?? 0
                return (
                  <Link
                    key={st.code}
                    to="/pipeline"
                    title={st.label}
                    className={`rounded-xl border px-2 py-2 text-center no-underline transition ${
                      count > 0
                        ? 'border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] hover:border-[var(--bw-primary)]'
                        : 'border-[var(--bw-line)] bg-[var(--bw-card)] hover:border-[var(--bw-line-strong)]'
                    }`}
                  >
                    <div className="font-mono text-[9.5px] font-bold text-[var(--bw-muted)]">
                      {String(st.step).padStart(2, '0')}
                    </div>
                    <div className="text-[16px] font-extrabold font-mono-num text-[var(--bw-ink)] leading-tight">
                      {count}
                    </div>
                    <div className="truncate text-[10px] font-semibold text-[var(--bw-muted)]">{st.shortLabel}</div>
                  </Link>
                )
              })}
            </div>
          </div>
        )}
      </section>

      {/* 3. LIVE LEAD STATUS MONITOR (RED ALERT BANNER + GLOSSING GREEN ONGOING MONITOR) */}
      {can('crm', 'view') && (
        <section data-bw-guide="dash-lead-monitor" className="space-y-4" aria-label="Live Lead Status Monitor">
          {cancelledLostLeads.length > 0 && (
            <div className="bw-shine-red p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle size={20} className="shrink-0 text-[#fecaca]" />
                  <div>
                    <div className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-[#fecaca]">
                      Red Alert Notice · Cancelled &amp; Lost Leads ({cancelledLostLeads.length})
                    </div>
                    <h2 className="m-0 font-display text-[17px] font-extrabold text-white">
                      Immediate Visibility for Agent, Operations Management &amp; Owner
                    </h2>
                  </div>
                </div>
                <Link
                  to="/crm"
                  className="rounded-full bg-white/18 hover:bg-white/28 border border-white/30 px-3.5 py-1.5 text-[11.5px] font-bold text-white no-underline transition"
                >
                  Inspect in CRM Hub →
                </Link>
              </div>

              <div className="grid gap-2.5 md:grid-cols-2">
                {cancelledLostLeads.slice(0, 8).map((l) => (
                  <div
                    key={l.id}
                    className="rounded-2xl border border-white/25 bg-black/25 p-3.5 text-white space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-white/20 px-2 py-0.5 font-mono text-[10.5px] font-extrabold">
                          {l.reference_code}
                        </span>
                        <span className="font-extrabold text-[13.5px]">{l.client_name}</span>
                        <span className="rounded-full bg-[#fecaca] text-[#7f1d1d] px-2 py-0.5 text-[10px] font-extrabold uppercase">
                          {l.status}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void updateLeadStatus(
                            l.id,
                            { status: 'In Process', non_conversion_reason: 'None (Active / Converted)', non_conversion_notes: '' },
                            `${l.reference_code} reopened as Ongoing (Green)!`,
                          )
                        }
                        className="rounded-full bg-white text-[#7f1d1d] hover:bg-[#ecfdf5] hover:text-[#047857] px-2.5 py-1 text-[10.5px] font-extrabold border-0 cursor-pointer transition"
                      >
                        Reopen Ongoing
                      </button>
                    </div>
                    <div className="text-[11.5px] font-bold text-[#fee2e2]">
                      Reason: {l.cancellation_reason || l.status_notice}
                    </div>
                    {l.cancellation_notes && (
                      <div className="text-[11.5px] text-white/90">
                        <b>Notes:</b> {l.cancellation_notes}
                      </div>
                    )}
                    <div className="text-[10.5px] text-[#fecaca]/90 flex flex-wrap items-center gap-2 pt-0.5">
                      <span>Assigned: <b>{l.assigned_to_name}</b></span>
                      <span>·</span>
                      <span>{l.department} · {l.community || l.source} · {fmtAed(l.budget_aed, true)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Glossing Green Ongoing & Full Lead Status Monitor Card */}
          <div className="rounded-[22px] border border-[var(--bw-line)] bg-[var(--bw-card)] overflow-hidden shadow-sm">
            <div className="bw-shine-green !rounded-none px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 size={22} className="shrink-0 text-[#bbf7d0]" />
                <div>
                  <div className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-[#d1fae5]">
                    Live Lead Status Monitor ·{' '}
                    {isOwner ? 'Owner Global View (All Company Leads)' : isLeadership ? 'Management View (All Team Leads)' : 'Your Assigned Leads'}
                  </div>
                  <h2 className="m-0 font-display text-[18px] font-extrabold text-white">
                    {ongoingLeads.length} In Process / Ongoing (Green) · {cancelledLostLeads.length} Cancelled / Lost Alert
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['ALL', `All (${leadMonitor.length})`],
                    ['ONGOING', `Ongoing Green (${ongoingLeads.length})`],
                    ['CANCELLED_LOST', `Cancelled / Lost Red (${cancelledLostLeads.length})`],
                    ['NEW_FOLLOWUP', `New (${newFollowupLeads.length})`],
                  ] as const
                ).map(([key, lbl]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLeadFilter(key)}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-extrabold border transition cursor-pointer ${
                      leadFilter === key
                        ? 'bg-white text-[#061428] border-white shadow-sm'
                        : 'bg-white/15 text-white border-white/25 hover:bg-white/25'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 sm:p-5 grid gap-3 md:grid-cols-2">
              {visibleMonitorLeads.length === 0 ? (
                <div className="md:col-span-2 py-8 text-center text-xs text-[var(--bw-muted)]">
                  No leads in this status filter. Add a lead in{' '}
                  <Link to="/crm" className="font-bold text-[var(--bw-primary)]">CRM &amp; Permanent Ref #</Link> or{' '}
                  <Link to="/cold-calling" className="font-bold text-[var(--bw-primary)]">Cold Calling</Link>.
                </div>
              ) : (
                visibleMonitorLeads.slice(0, 12).map((l) => {
                  const isRed = l.status_category === 'CANCELLED_LOST'
                  const isGreen = l.status_category === 'ONGOING'
                  return (
                    <div
                      key={l.id}
                      className={`rounded-2xl border p-4 space-y-2 text-xs transition ${
                        isRed
                          ? 'bw-row-alert-red border-red-400/65'
                          : isGreen
                            ? 'bw-row-ongoing border-emerald-500/50'
                            : 'bw-row-followup border-amber-400/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              to={`/e/leads/${l.id}`}
                              className="rounded-full bg-[#061428] text-[#b8d8f4] px-2.5 py-0.5 font-mono text-[10.5px] font-extrabold no-underline"
                            >
                              {l.reference_code}
                            </Link>
                            <Link
                              to={`/e/leads/${l.id}`}
                              className="font-extrabold text-[14px] text-[var(--bw-ink)] no-underline hover:underline"
                            >
                              {l.client_name}
                            </Link>
                            <StatusPill
                              label={l.status}
                              tone={isRed ? 'alert' : isGreen ? 'ongoing' : 'followup'}
                              shine={isRed || isGreen}
                            />
                          </div>
                          <div className="text-[11px] text-[var(--bw-muted)]">
                            {l.department} · {l.community || l.source} ·{' '}
                            <b className="font-mono-num text-[var(--bw-ink)]">{fmtAed(l.budget_aed, true)}</b> · {l.finance_type}
                          </div>
                          <div className="text-[11px] text-[var(--bw-muted)]">
                            Advisor: <b className="text-[var(--bw-ink)]">{l.assigned_to_name}</b>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {!isRed ? (
                            <>
                              <Link
                                to={`/e/jobs?new=1&lead_id=${l.id}`}
                                className="rounded-full bg-[#047857] hover:bg-[#065f46] px-2.5 py-1 text-[10.5px] font-bold text-white no-underline"
                              >
                                Open Deal →
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelModal({ id: l.id, ref: l.reference_code, name: l.client_name, mode: 'Lost' })
                                  setCancelReason(NON_CONVERSION_REASONS[0])
                                  setCancelNotes('')
                                }}
                                className="rounded-full border border-red-400/60 bg-red-50 text-red-700 hover:bg-red-600 hover:text-white px-2 py-1 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle size={11} /> Cancel/Lost
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void updateLeadStatus(
                                  l.id,
                                  { status: 'In Process', non_conversion_reason: 'None (Active / Converted)', non_conversion_notes: '' },
                                  `${l.reference_code} reopened as Ongoing (Green)!`,
                                )
                              }
                              className="rounded-full bg-[#047857] px-2.5 py-1 text-[10.5px] font-bold text-white border-0 cursor-pointer"
                            >
                              Reopen Ongoing
                            </button>
                          )}
                        </div>
                      </div>

                      {isRed ? (
                        <div className="rounded-xl border border-red-500/50 bg-red-600/12 px-3 py-1.5 text-[11px] text-red-900 dark:text-red-200">
                          <b>Reason:</b> {l.cancellation_reason || l.status_notice}
                          {l.cancellation_notes ? ` — ${l.cancellation_notes}` : ''}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-600/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
                          <span>{l.status_notice}</span>
                          {l.next_follow_up && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bw-card)] px-2 py-0.5 text-[10px] font-bold text-[var(--bw-ink)] border border-[var(--bw-line)]">
                              <CalendarClock size={10} /> {String(l.next_follow_up).slice(0, 10)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </section>
      )}

      {/* 4. DAY-BY-DAY REAL ESTATE OPERATIONS LEDGER + AGENT BREAKDOWN */}
      {(allLedgerRows.length > 0 || agentBreakdown.length > 0) && (
        <div className="grid gap-5 xl:grid-cols-12">
          {allLedgerRows.length > 0 && (
            <section className="xl:col-span-8 bw-card p-5 space-y-3 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
                    Daily Activity Audit
                  </div>
                  <h2 className="m-0 font-display text-base font-extrabold text-[var(--bw-ink)]">
                    Day-by-Day Real Estate Operations Ledger
                  </h2>
                </div>
                <div className="inline-flex rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] p-0.5 text-[11px] font-bold">
                  {(
                    [
                      ['today', 'Today'],
                      ['7d', 'Last 7 Days'],
                      ['14d', 'Last 14 Days'],
                    ] as const
                  ).map(([win, lbl]) => (
                    <button
                      key={win}
                      type="button"
                      onClick={() => setLedgerWindow(win)}
                      className={`px-3 py-1 rounded-full border-0 cursor-pointer transition ${
                        ledgerWindow === win ? 'bg-[#061428] text-[#b8d8f4]' : 'bg-transparent text-[var(--bw-muted)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--bw-line)] text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--bw-muted)]">
                      <th className="py-2 text-left">Date</th>
                      <th className="py-2 text-right">Cold Calls</th>
                      <th className="py-2 text-right">Leads</th>
                      <th className="py-2 text-right">Viewings</th>
                      <th className="py-2 text-right">Offers</th>
                      <th className="py-2 text-right">Contracts</th>
                      <th className="py-2 text-right">Deals Open</th>
                      <th className="py-2 text-right">Closed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--bw-line)] font-mono-num">
                    {visibleLedgerRows.map((r, i) => (
                      <tr key={r.date} className={i === 0 ? 'bg-[var(--bw-primary-tint)] font-bold' : ''}>
                        <td className="py-2 font-sans font-semibold text-[var(--bw-ink)]">
                          {r.date} {i === 0 && <span className="ms-1 text-[10px] uppercase text-[var(--bw-primary)]">Today</span>}
                        </td>
                        <td className="py-2 text-right">{r.cold_calls}</td>
                        <td className="py-2 text-right font-bold text-[var(--bw-primary)]">{r.leads}</td>
                        <td className="py-2 text-right">{r.viewings}</td>
                        <td className="py-2 text-right">{r.offers}</td>
                        <td className="py-2 text-right">{r.contracts}</td>
                        <td className="py-2 text-right">{r.deals_opened}</td>
                        <td className="py-2 text-right font-bold text-emerald-700 dark:text-emerald-300">{r.deals_closed}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-[var(--bw-line-strong)] font-extrabold font-mono-num bg-[var(--bw-soft)]/50">
                      <td className="py-2 font-sans">Total ({visibleLedgerRows.length}d)</td>
                      <td className="py-2 text-right">{ledgerTotals.cold_calls}</td>
                      <td className="py-2 text-right text-[var(--bw-primary)]">{ledgerTotals.leads}</td>
                      <td className="py-2 text-right">{ledgerTotals.viewings}</td>
                      <td className="py-2 text-right">{ledgerTotals.offers}</td>
                      <td className="py-2 text-right">{ledgerTotals.contracts}</td>
                      <td className="py-2 text-right">{ledgerTotals.deals_opened}</td>
                      <td className="py-2 text-right text-emerald-700 dark:text-emerald-300">{ledgerTotals.deals_closed}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {agentBreakdown.length > 0 && (
            <section className="xl:col-span-4 bw-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                    Advisor Performance
                  </div>
                  <h2 className="m-0 font-display text-base font-extrabold text-[var(--bw-ink)] flex items-center gap-1.5">
                    <Users size={15} /> Agent Lead Breakdown
                  </h2>
                </div>
                <Link to="/crm" className="text-xs font-bold text-[var(--bw-primary-ink)] no-underline hover:underline">
                  All Leads →
                </Link>
              </div>
              <div className="space-y-2 max-h-[320px] overflow-y-auto pe-1">
                {agentBreakdown.map((ag) => (
                  <div
                    key={ag.name}
                    className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/45 p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-[var(--bw-ink)] truncate">{ag.name}</div>
                      <div className="text-[11px] text-[var(--bw-muted)] font-mono-num">
                        Total: <b>{ag.total}</b> · New: {ag.new_followup}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusPill label={`${ag.ongoing} Green`} tone="ongoing" />
                      {ag.cancelled_lost > 0 && <StatusPill label={`${ag.cancelled_lost} Red`} tone="alert" />}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* 5. Financial Telemetry Strip (Role-Scoped) */}
      {moneyTiles.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="m-0 font-display text-base font-extrabold text-[var(--bw-ink)]">Finance &amp; Cash Telemetry</h2>
            <Link to="/finance/statements" className="text-xs font-bold text-[var(--bw-primary-ink)] no-underline hover:underline">
              Financial statements →
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2.5">
            {moneyTiles.map(([label, v, to, hint], idx) => (
              <Link key={label} to={to} className="no-underline block">
                <MetricTile
                  label={label}
                  value={fmtAed(v, true)}
                  hint={hint}
                  tone={idx === 0 ? 'navy' : idx === 1 ? 'emerald' : hint?.includes('overdue') ? 'red' : 'default'}
                />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 6. Revenue Trend Chart + Needs Attention */}
      <div className="grid gap-5 xl:grid-cols-3">
        {Array.isArray(charts.revenue_trend) && charts.revenue_trend.length > 0 && (
          <section className="xl:col-span-2 bw-card p-5 space-y-3">
            <h2 className="m-0 font-display text-base font-extrabold text-[var(--bw-ink)]">
              Revenue, Cost &amp; Net Profit Trend
            </h2>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.revenue_trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--bw-line)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--bw-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--bw-muted)' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                    tickFormatter={(v) => fmtAed(v, true).replace('AED ', '')}
                  />
                  <Tooltip
                    formatter={(v: any) => fmtAed(v)}
                    contentStyle={{ borderRadius: 12, border: '1px solid var(--bw-line)', fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#144272" fill="#144272" fillOpacity={0.16} strokeWidth={2.2} />
                  <Area type="monotone" dataKey="cost" name="Cost" stroke="#b92b27" fill="#b92b27" fillOpacity={0.07} strokeWidth={1.6} />
                  <Area type="monotone" dataKey="profit" name="Profit" stroke="#059669" fill="#059669" fillOpacity={0.16} strokeWidth={2.2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        <section className="bw-card p-5 space-y-2.5">
          <h2 className="m-0 font-display text-base font-extrabold text-[var(--bw-ink)]">Needs Attention</h2>
          {(d.alerts ?? []).length === 0 ? (
            <p className="m-0 text-xs text-[var(--bw-muted)] py-4">All clear — nothing urgent right now.</p>
          ) : (
            <div className="space-y-2">
              {(d.alerts ?? []).slice(0, 8).map((a: any, i: number) => (
                <Link
                  key={i}
                  to={a.link || '#'}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs text-[var(--bw-ink)] no-underline transition ${
                    a.level === 'danger'
                      ? 'bw-row-alert-red border-red-400/60'
                      : a.level === 'warn'
                        ? 'bw-row-followup border-amber-400/50'
                        : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/50 hover:border-[var(--bw-primary)]'
                  }`}
                >
                  {a.level === 'info' ? (
                    <Info size={15} className="mt-0.5 shrink-0 text-[var(--bw-muted)]" />
                  ) : (
                    <AlertTriangle
                      size={15}
                      className={`mt-0.5 shrink-0 ${a.level === 'danger' ? 'text-red-600' : 'text-amber-700'}`}
                    />
                  )}
                  <span className="font-semibold leading-snug">{a.text}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 7. Actionable Real Estate Lists */}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <ListCard
          title="Closing in the Next 10 Days"
          icon={<CalendarCheck size={15} className="text-[var(--bw-primary)]" />}
          rows={lists.target_closes}
          empty="No deals due to close in the next 10 days."
          render={(r: any) => (
            <Row key={r.id} to={`/e/jobs/${r.id}`} title={r.client || r.job_no} sub={r.property} right={r.target_close} />
          )}
        />
        <ListCard
          title="Viewings This Week"
          icon={<Building2 size={15} className="text-[#144272]" />}
          rows={lists.upcoming_viewings}
          empty="No viewings scheduled this week."
          render={(r: any) => (
            <Row
              key={r.id}
              to={`/e/viewings/${r.id}`}
              title={r.property_title || r.viewing_no}
              sub={`${r.contact || 'Client'} · ${r.agent || 'Agent'}`}
              right={String(r.scheduled_at || '').slice(0, 16).replace('T', ' ')}
            />
          )}
        />
        <ListCard
          title="Offers in Negotiation"
          icon={<Receipt size={15} className="text-[var(--bw-primary)]" />}
          rows={lists.offers_pipeline}
          empty="No open offers right now."
          render={(r: any) => (
            <Row
              key={r.id}
              to={`/e/offers/${r.id}`}
              title={r.property_title || r.offer_no}
              sub={`${r.buyer || 'Buyer'} · ${r.status}`}
              right={fmtAed(r.offer_price, true)}
            />
          )}
        />
      </div>

      {/* Dashboard Red Alert Cancel / Lost Modal */}
      {cancelModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4"
          onClick={() => setCancelModal(null)}
        >
          <form
            onSubmit={submitCancelLost}
            className="w-full max-w-[460px] rounded-[22px] border border-red-400/60 bg-[var(--bw-card)] p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-red-600">
                  Red Alert · {cancelModal.ref}
                </div>
                <h3 className="m-0 font-display text-[17px] font-bold text-[var(--bw-ink)]">
                  Mark {cancelModal.name} as Cancelled / Lost
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelModal(null)}
                className="grid size-8 place-items-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="flex gap-2">
              {(['Lost', 'Cancelled'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCancelModal({ ...cancelModal, mode: m })}
                  className={`flex-1 h-9 rounded-xl font-bold text-xs border cursor-pointer ${
                    cancelModal.mode === m
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line-strong)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-bold">Non-Conversion Reason *</span>
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs text-[var(--bw-ink)]"
              >
                {NON_CONVERSION_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-red-700 dark:text-red-300">Detailed Explanation *</span>
              <textarea
                required
                rows={3}
                value={cancelNotes}
                onChange={(e) => setCancelNotes(e.target.value)}
                placeholder="Explain exact reason for cancellation / loss…"
                className="w-full p-2.5 rounded-xl border border-red-400/70 bg-[var(--bw-card)] text-xs text-[var(--bw-ink)]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelModal(null)} className="btn outline sm cursor-pointer">
                Keep Active
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-full border-0 bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Confirm {cancelModal.mode} &amp; Raise Red Alert
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function ListCard({
  title,
  icon,
  rows,
  empty,
  render,
}: {
  title: string
  icon: React.ReactNode
  rows?: any[]
  empty: string
  render: (r: any) => React.ReactNode
}) {
  if (!Array.isArray(rows)) return null
  return (
    <section className="bw-card overflow-hidden">
      <h2 className="m-0 flex items-center gap-2 border-b border-[var(--bw-line)] px-4 py-3 font-display text-[14px] font-extrabold text-[var(--bw-ink)]">
        {icon}
        {title}
      </h2>
      <div className="divide-y divide-[var(--bw-line)]">
        {rows.length === 0 ? (
          <p className="m-0 p-4 text-xs text-[var(--bw-muted)]">{empty}</p>
        ) : (
          rows.slice(0, 8).map(render)
        )}
      </div>
    </section>
  )
}

function Row({ to, title, sub, right }: { to: string; title?: string; sub?: string; right?: string }) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs no-underline hover:bg-[var(--bw-soft)]/70 transition"
    >
      <span className="min-w-0">
        <span className="block truncate font-bold text-[var(--bw-ink)]">{title || '—'}</span>
        {sub && <span className="block truncate text-[11px] text-[var(--bw-muted)]">{sub}</span>}
      </span>
      {right && <span className="shrink-0 font-mono-num font-bold text-[11.5px] text-[var(--bw-primary-ink)]">{right}</span>}
    </Link>
  )
}
