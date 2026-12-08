import React, { useMemo, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  Crown,
  FileCheck2,
  FolderLock,
  Info,
  KanbanSquare,
  Landmark,
  LayoutList,
  Plus,
  Search,
  UserCheck,
  X,
} from 'lucide-react'
import { get, post } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { canAccessShabibsCorner } from '@shared/swk-staff-access'
import { PIPELINE_12_STAGES, type PipelineStageDef } from '@shared/swk-pipeline'
import { Loading, ErrorBox } from '../../ui/kit'
import { fmtAed, MetricTile, PageHeader, StatusPill } from '../../components/os/UiKit'
import { ResponsiveSidebarDrawer } from '../../components/os/ResponsiveSidebarDrawer'

type DeptKey = 'All' | 'Sales of Off-Plan Projects' | 'Secondary Projects' | 'Leasing'

const DEPTS: { key: DeptKey; label: string; hint: string }[] = [
  { key: 'All', label: 'All Departments', hint: 'Every active real estate deal across Off-Plan, Secondary & Leasing' },
  { key: 'Sales of Off-Plan Projects', label: 'Off-Plan', hint: 'Developer launches, EOI, Booking Form / SPA, Oqood & Handover' },
  { key: 'Secondary Projects', label: 'Secondary Resale', hint: 'Resale: Form A, Form F / MOU, Valuation, Dev NOC & DLD Transfer' },
  { key: 'Leasing', label: 'Leasing', hint: 'Rentals: Viewing, Rent Offer, Tenancy Contract, PDC Cheques & Ejari' },
]

const DEPT_LABELS: Partial<Record<DeptKey, Record<string, string>>> = {
  'Sales of Off-Plan Projects': {
    '01_inventory': 'Developer Allocation',
    '02_marketing': 'Launch Campaign',
    '03_lead': 'Lead & EOI',
    '04_viewing': 'Sales Gallery Visit',
    '05_offer': 'Unit Hold & EOI',
    '06_form_f': 'Booking Form / SPA',
    '07_mortgage_val': 'Payment Plan / Mortgage',
    '08_noc': 'Developer SOA',
    '09_dld_transfer': 'Oqood Registration',
    '10_handover': 'Completion Handover',
    '11_commission': 'Developer Commission',
    '12_client_care': 'Client Care & Resale',
  },
  Leasing: {
    '01_inventory': 'Landlord Listing',
    '02_marketing': 'Portals & Ads',
    '03_lead': 'Tenant Enquiry',
    '04_viewing': 'Property Viewing',
    '05_offer': 'Rent Offer',
    '06_form_f': 'Tenancy Contract',
    '07_mortgage_val': 'Cheques & Deposit',
    '08_noc': 'Landlord Docs',
    '09_dld_transfer': 'Ejari Registration',
    '10_handover': 'Move-In & Keys',
    '11_commission': 'Agency Fee (5%)',
    '12_client_care': 'Renewal Watch',
  },
}

const stageName = (s: PipelineStageDef, dept: DeptKey) => DEPT_LABELS[dept]?.[s.code] ?? s.shortLabel

const PHASES: { key: string; label: string; codes: string[] }[] = [
  { key: 'stock', label: 'Stock & Listing', codes: ['01_inventory', '02_marketing'] },
  { key: 'leads', label: 'Leads', codes: ['03_lead'] },
  { key: 'show', label: 'Viewings & Offers', codes: ['04_viewing', '05_offer'] },
  { key: 'contract', label: 'Contract & Finance', codes: ['06_form_f', '07_mortgage_val', '08_noc'] },
  { key: 'close', label: 'Transfer & Keys', codes: ['09_dld_transfer', '10_handover'] },
  { key: 'paid', label: 'Commission & Care', codes: ['11_commission', '12_client_care'] },
]

const DEAL_DESK_STEPS = [
  { num: '01', title: 'Agent Opens Deal', desc: 'Permanent Ref # from CRM / Cold Call', to: '/e/jobs?new=1' },
  { num: '02', title: 'Ops Check (Haseeb / Rex)', desc: 'Verify Form A/B, KYC & terms', to: '/e/universal_approvals' },
  { num: '03', title: 'Form F / SPA & Vault', desc: 'Signed contract + 13-doc KYC vault', to: '/client-vault' },
  { num: '04', title: 'NOC · Bank · DLD / Ejari', desc: 'Mortgage Desk, Dev NOC & Trustee', to: '/mortgage-desk' },
  { num: '05', title: 'Commission & Owner Brief', desc: '50/50 split & Shabib Siraj live view', to: '/commissions' },
]

const daysSince = (iso?: string | null) => {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isFinite(t) ? Math.floor((Date.now() - t) / 86_400_000) : null
}

type Deal = {
  id: number
  job_no?: string
  deal_name: string
  deal_type?: string
  department_division?: string
  client_name: string
  property_title: string
  agent_name: string
  deal_value_aed: number
  commission_aed: number
  stage_12: string
  target_close?: string | null
  buyer_finance_type?: string
  updated_at?: string | null
}

export default function PipelinePage() {
  const { me, can } = useMeta()
  const qc = useQueryClient()
  const toast = useToast()
  const [view, setView] = useState<'board' | 'table'>('board')
  const [dept, setDept] = useState<DeptKey>('All')
  const [phase, setPhase] = useState<string>('all')
  const [term, setTerm] = useState('')
  const [staleOnly, setStaleOnly] = useState(false)
  const [overStage, setOverStage] = useState<string | null>(null)
  const [guide, setGuide] = useState<PipelineStageDef | null>(null)
  const [selectedDeal, setSelectedDeal] = useState<(Deal & { stage: PipelineStageDef }) | null>(null)

  const q = useQuery({
    queryKey: ['pipeline-12-stage'],
    queryFn: () => get<any>('/api/pipeline/12-stage'),
    refetchInterval: 45_000,
  })
  const canEdit = can('sales', 'edit')
  const isOwner = canAccessShabibsCorner(me)

  const moveMut = useMutation({
    mutationFn: ({ jobId, stage_12 }: { jobId: number; stage_12: string }) =>
      post(`/api/pipeline/12-stage/${jobId}/move`, { stage_12 }),
    onSuccess: (_d, vars) => {
      const st = PIPELINE_12_STAGES.find((s) => s.code === vars.stage_12)
      toast.ok(`Moved to ${st ? stageName(st, dept) : vars.stage_12}`)
      if (selectedDeal && selectedDeal.id === vars.jobId && st) {
        setSelectedDeal({ ...selectedDeal, stage_12: st.code, stage: st })
      }
      void qc.invalidateQueries({ queryKey: ['pipeline-12-stage'] })
      void qc.invalidateQueries({ queryKey: ['owner-corner-overview'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (e: any) => toast.error(e?.message || 'Could not move this deal'),
  })

  const stages = useMemo(() => {
    const raw: any[] = q.data?.stages ?? PIPELINE_12_STAGES.map((s) => ({ ...s, deals: [] }))
    const t = term.trim().toLowerCase()
    return raw.map((st) => {
      const deals: Deal[] = (st.deals ?? []).filter(
        (d: Deal) =>
          (dept === 'All' || d.department_division === dept) &&
          (!staleOnly || (daysSince(d.updated_at) ?? 0) > 7) &&
          (!t ||
            `${d.job_no ?? ''} ${d.deal_name} ${d.client_name} ${d.property_title} ${d.agent_name}`
              .toLowerCase()
              .includes(t)),
      )
      return {
        ...(st as PipelineStageDef),
        deals,
        value: deals.reduce((s, d) => s + Number(d.deal_value_aed || 0), 0),
        comm: deals.reduce((s, d) => s + Number(d.commission_aed || 0), 0),
      }
    })
  }, [q.data, dept, term, staleOnly])

  const shownPhases = phase === 'all' ? PHASES : PHASES.filter((p) => p.key === phase)
  const allDeals = stages.flatMap((s) => s.deals.map((d) => ({ ...d, stage: s })))
  const stale = allDeals.filter((d) => (daysSince(d.updated_at) ?? 0) > 7).length
  const totals = q.data?.totals ?? {}
  const totalValue = stages.reduce((s, x) => s + x.value, 0)
  const totalComm = stages.reduce((s, x) => s + x.comm, 0)
  const weighted = stages.reduce((s, st) => s + st.comm * st.probability, 0)

  const onDragStart = (e: DragEvent, jobId: number) => {
    e.dataTransfer.setData('text/plain', String(jobId))
    e.dataTransfer.effectAllowed = 'move'
  }
  const onDrop = (e: DragEvent, code: string) => {
    e.preventDefault()
    setOverStage(null)
    if (!canEdit) return toast.error('You cannot move deals')
    const jobId = Number(e.dataTransfer.getData('text/plain'))
    if (!jobId || stages.find((s) => s.deals.some((d) => d.id === jobId))?.code === code) return
    moveMut.mutate({ jobId, stage_12: code })
  }

  if (q.isLoading) return <Loading label="Loading 12-stage deals board…" />
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />

  const selectedStageIdx = selectedDeal
    ? PIPELINE_12_STAGES.findIndex((s) => s.code === selectedDeal.stage.code)
    : -1
  const selectedNextStage = selectedStageIdx >= 0 ? PIPELINE_12_STAGES[selectedStageIdx + 1] : undefined

  return (
    <div className="space-y-5 pb-10">
      <PageHeader
        eyebrow="Corporate Real Estate Pipeline · Agent → Operations Manager (Haseeb / Rex) → Developer / DLD / Bank → Owner Intelligence"
        title="12-Stage Deals"
        accent="Board & Deal Desk"
        subtitle={DEPTS.find((d) => d.key === dept)?.hint || 'Track every Off-Plan, Secondary, and Leasing transaction from Inventory to Commission Split.'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex max-w-full flex-wrap rounded-full border border-[var(--bw-line-strong)] p-0.5 bg-[var(--bw-card)] text-xs font-bold">
              <button
                type="button"
                onClick={() => setView('board')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-full border-0 cursor-pointer transition inline-flex items-center gap-1 whitespace-nowrap ${
                  view === 'board' ? 'bg-[#061428] text-[#b8d8f4]' : 'bg-transparent text-[var(--bw-ink)]'
                }`}
              >
                <KanbanSquare size={12} /> 12-Stage Kanban
              </button>
              <button
                type="button"
                onClick={() => setView('table')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-full border-0 cursor-pointer transition inline-flex items-center gap-1 whitespace-nowrap ${
                  view === 'table' ? 'bg-[#061428] text-[#b8d8f4]' : 'bg-transparent text-[var(--bw-ink)]'
                }`}
              >
                <LayoutList size={12} /> Table View
              </button>
            </div>
            {isOwner && (
              <Link to="/shabibs-corner?tab=fast-track" className="bw-btn bw-btn-gold text-xs min-h-[34px] no-underline">
                <Crown size={13} /> Private Deals
              </Link>
            )}
            <Link to="/mortgage-desk" className="bw-btn bw-btn-outline text-xs min-h-[34px] no-underline">
              <Landmark size={13} /> Mortgages ({totals.active_mortgages ?? 0})
            </Link>
            <Link to="/e/jobs?new=1" className="bw-btn bw-btn-primary text-xs min-h-[34px] no-underline">
              <Plus size={14} /> Open Deal File
            </Link>
          </div>
        }
      />

      {/* Guided 5-Step Real Estate Deal Desk Strip */}
      <section className="rounded-[20px] border border-[var(--bw-line)] bg-[var(--bw-card)] overflow-hidden shadow-sm">
        <div className="bg-[linear-gradient(135deg,#061428_0%,#0c284e_55%,#144272_100%)] text-white px-5 py-3 border-b border-[#5e9ed2]/38 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <BadgeCheck size={16} className="text-[#b8d8f4]" />
            <span>Guided Real Estate Deal Desk · Where is the deal → Who acts next → One button</span>
          </div>
          <span className="text-[11px] text-[#9ec5e6] font-semibold">
            Agent → Haseeb / Rex (Ops) → DLD / Developer / Bank → Shabib Siraj (Owner)
          </span>
        </div>
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {DEAL_DESK_STEPS.map((st) => (
            <Link
              key={st.num}
              to={st.to}
              className="group rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/55 hover:border-[var(--bw-primary)] hover:bg-[var(--bw-primary-tint)] p-3 no-underline transition flex flex-col justify-between gap-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] font-extrabold text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
                  STEP {st.num}
                </span>
                <ArrowUpRight size={13} className="text-[var(--bw-muted)] group-hover:text-[var(--bw-primary)]" />
              </div>
              <div className="text-xs font-extrabold text-[var(--bw-ink)]">{st.title}</div>
              <div className="text-[11px] text-[var(--bw-muted)] leading-snug">{st.desc}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* Department Switcher + 6 Corporate KPI Tiles */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Department" className="inline-flex flex-wrap rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] p-1">
          {DEPTS.map((d) => (
            <button
              key={d.key}
              role="tab"
              aria-selected={dept === d.key}
              type="button"
              onClick={() => setDept(d.key)}
              className={`rounded-full border-0 px-3.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                dept === d.key
                  ? 'bg-[#061428] text-[#b8d8f4]'
                  : 'bg-transparent text-[var(--bw-ink)] hover:bg-[var(--bw-soft)]'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
        <Link to="/e/properties?new=1" className="bw-btn bw-btn-outline text-xs min-h-[34px] no-underline">
          <Building2 size={13} /> Add Property Stock
        </Link>
      </div>

      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <MetricTile label="Deals Open" value={allDeals.length} hint="In selected department" tone="navy" />
        <MetricTile label="Total Deal Value" value={fmtAed(totalValue, true)} hint="Gross real estate book" tone="default" />
        <MetricTile label="Gross Commission" value={fmtAed(totalComm, true)} hint="If all deals close" tone="emerald" />
        <MetricTile label="Weighted Comm." value={fmtAed(weighted, true)} hint="Stage-probability adjusted" tone="gold" />
        <Link to="/crm" className="no-underline block">
          <MetricTile label="Open CRM Leads" value={totals.open_leads ?? 0} hint="Ready for viewings" tone="default" />
        </Link>
        <button
          type="button"
          onClick={() => setStaleOnly((v) => !v)}
          className={`text-left border-0 bg-transparent p-0 cursor-pointer rounded-[18px] ${staleOnly ? 'ring-2 ring-red-500' : ''}`}
        >
          <MetricTile
            label="Need Follow-Up"
            value={stale}
            hint={staleOnly ? 'Showing 7+ day stale deals' : 'No update for 7+ days'}
            tone={stale > 0 ? 'red' : 'default'}
          />
        </button>
      </section>

      {/* Exact 12-Stage Counter Strip */}
      <div data-bw-guide="pipe-stages" className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2">
        {stages.map((st) => (
          <button
            key={st.code}
            type="button"
            onClick={() => setGuide(guide?.code === st.code ? null : st)}
            className={`bw-card p-2.5 text-center cursor-pointer transition ${
              guide?.code === st.code ? 'ring-2 ring-[var(--bw-primary)]' : ''
            }`}
          >
            <div className="font-mono text-[9.5px] font-bold text-[var(--bw-muted)]">
              {String(st.step).padStart(2, '0')}
            </div>
            <div className="text-[10px] font-extrabold text-[var(--bw-ink)] truncate mt-0.5">
              {stageName(st, dept)}
            </div>
            <div className="text-lg font-extrabold font-mono-num text-[var(--bw-primary)] mt-0.5">
              {st.deals.length}
            </div>
          </button>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] max-w-[360px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
          <input
            className="h-9 w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] pl-9 pr-3 text-xs font-medium text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
            placeholder="Search deal ref, client, unit, agent…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </div>
        <select
          aria-label="Phase"
          className="h-9 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 text-xs font-bold text-[var(--bw-ink)]"
          value={phase}
          onChange={(e) => setPhase(e.target.value)}
        >
          <option value="all">All 6 Phases (12 Stages)</option>
          {PHASES.map((p, i) => (
            <option key={p.key} value={p.key}>
              {i + 1}. {p.label}
            </option>
          ))}
        </select>
        {staleOnly && (
          <button type="button" className="btn outline sm cursor-pointer" onClick={() => setStaleOnly(false)}>
            <X size={13} /> Clear stale filter
          </button>
        )}
      </div>

      {guide && (
        <div className="bw-card p-4 border-s-4 border-s-[var(--bw-primary)] flex flex-wrap items-start justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="font-extrabold text-sm text-[var(--bw-ink)]">
              Step {String(guide.step).padStart(2, '0')}: {stageName(guide, dept)} ({Math.round(guide.probability * 100)}% Close Probability)
            </div>
            <p className="m-0 text-[var(--bw-body)]">{guide.playbookHint}</p>
            <p className="m-0 font-bold text-[var(--bw-primary)] flex items-center gap-1">
              <CheckCircle2 size={13} /> Exit Gate: {guide.exitGate}
            </p>
          </div>
          <button type="button" onClick={() => setGuide(null)} className="btn outline sm cursor-pointer" aria-label="Close guide">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Board or Table View */}
      {view === 'board' ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {shownPhases.map((ph) => (
            <section key={ph.key} className="shrink-0">
              <div className="mb-2 flex items-center gap-2 px-1 text-[11.5px] font-extrabold uppercase tracking-[0.08em] text-[var(--bw-muted)]">
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-[#061428] text-[10px] font-bold text-[#b8d8f4]">
                  {PHASES.indexOf(ph) + 1}
                </span>
                {ph.label}
              </div>
              <div className="flex gap-3">
                {stages
                  .filter((s) => ph.codes.includes(s.code))
                  .map((s) => {
                    const stIdx = PIPELINE_12_STAGES.findIndex((x) => x.code === s.code)
                    const nextSt = stIdx >= 0 ? PIPELINE_12_STAGES[stIdx + 1] : undefined
                    return (
                      <div
                        key={s.code}
                        onDragOver={(e) => {
                          e.preventDefault()
                          setOverStage(s.code)
                        }}
                        onDragLeave={() => setOverStage((c) => (c === s.code ? null : c))}
                        onDrop={(e) => onDrop(e, s.code)}
                        className={`bw-card flex w-[284px] flex-col gap-2.5 p-3 transition ${
                          overStage === s.code ? 'ring-2 ring-[var(--bw-gold)] bg-[var(--bw-gold-tint)]' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setGuide(guide?.code === s.code ? null : s)}
                          className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--bw-line)] bg-transparent border-x-0 border-t-0 p-0 text-left cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[10.5px] font-bold text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
                                {String(s.step).padStart(2, '0')}
                              </span>
                              <b className="truncate text-xs font-extrabold text-[var(--bw-ink)]">
                                {stageName(s, dept)}
                              </b>
                              <Info size={11} className="shrink-0 text-[var(--bw-muted)]" />
                            </div>
                            <div className="mt-0.5 text-[10.5px] font-mono-num text-[var(--bw-muted)]">
                              {fmtAed(s.value, true)} · {fmtAed(s.comm, true)} comm.
                            </div>
                          </div>
                          <StatusPill label={String(s.deals.length)} tone={s.deals.length > 0 ? 'emerald' : 'slate'} />
                        </button>

                        <div className="flex min-h-[120px] flex-col gap-2.5">
                          {s.deals.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-[var(--bw-line-strong)] py-8 px-3 text-center text-[11px] text-[var(--bw-muted)]">
                              0 deals in this stage
                            </div>
                          ) : (
                            s.deals.map((d) => {
                              const age = daysSince(d.updated_at)
                              const isStale = age !== null && age > 7
                              const deptTag =
                                d.department_division === 'Leasing'
                                  ? 'Lease'
                                  : d.department_division === 'Sales of Off-Plan Projects'
                                    ? 'Off-Plan'
                                    : d.department_division === 'Secondary Projects'
                                      ? 'Secondary'
                                      : d.deal_type || 'Deal'
                              return (
                                <article
                                  key={d.id}
                                  draggable={canEdit}
                                  onDragStart={(e) => onDragStart(e, d.id)}
                                  onClick={() => setSelectedDeal({ ...d, stage: s })}
                                  className={`p-3 rounded-xl border bg-[var(--bw-bg)]/70 hover:border-[var(--bw-primary)] cursor-pointer space-y-1.5 text-xs transition ${
                                    isStale ? 'bw-row-alert-red border-red-400/65' : 'border-[var(--bw-line)]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="font-mono text-[10.5px] font-extrabold text-[var(--bw-primary)]">
                                      {d.job_no || `DL-${d.id}`}
                                    </span>
                                    <span className="rounded-full bg-[var(--bw-card)] border border-[var(--bw-line)] px-2 py-0.5 text-[10px] font-bold text-[var(--bw-ink)]">
                                      {deptTag}
                                    </span>
                                  </div>
                                  <div className="font-extrabold text-[13px] text-[var(--bw-ink)] leading-snug">
                                    {d.deal_name}
                                  </div>
                                  <div className="truncate text-[11px] text-[var(--bw-muted)]">
                                    {d.client_name} · {d.property_title}
                                  </div>
                                  <div className="flex items-center justify-between pt-1.5 border-t border-[var(--bw-line)] text-[11px] font-mono-num">
                                    <b className="text-[var(--bw-ink)]">{fmtAed(d.deal_value_aed, true)}</b>
                                    <span className="font-bold text-[var(--bw-primary)]">{fmtAed(d.commission_aed, true)}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2 text-[10.5px] text-[var(--bw-muted)]">
                                    <span className="truncate">{d.agent_name}</span>
                                    <span className={`inline-flex shrink-0 items-center gap-1 ${isStale ? 'font-extrabold text-red-600' : ''}`}>
                                      <Clock size={10} />
                                      {age === null ? '—' : age === 0 ? 'today' : `${age}d`}
                                    </span>
                                  </div>
                                  {canEdit && nextSt && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        moveMut.mutate({ jobId: d.id, stage_12: nextSt.code })
                                      }}
                                      className="w-full mt-1 py-1.5 rounded-lg bg-[#061428] hover:bg-[#144272] text-[#b8d8f4] text-[10.5px] font-bold inline-flex items-center justify-center gap-1 border-0 cursor-pointer transition"
                                    >
                                      Move to {stageName(nextSt, dept)} <ArrowRight size={11} />
                                    </button>
                                  )}
                                </article>
                              )
                            })
                          )}
                        </div>
                      </div>
                    )
                  })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="bw-card p-5 overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--bw-line)] text-[10.5px] uppercase tracking-[0.08em] text-[var(--bw-muted)]">
                <th className="py-2.5 text-left">Deal Ref</th>
                <th className="py-2.5 text-left">Client &amp; Property</th>
                <th className="py-2.5 text-left">12-Step Stage</th>
                <th className="py-2.5 text-left">Agent</th>
                <th className="py-2.5 text-right">Deal Value</th>
                <th className="py-2.5 text-right">Commission</th>
                <th className="py-2.5 text-left">Updated</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bw-line)]">
              {allDeals.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[var(--bw-muted)]">
                    No deals match the current filter.
                  </td>
                </tr>
              )}
              {allDeals.map((d) => {
                const age = daysSince(d.updated_at)
                const isStale = age !== null && age > 7
                return (
                  <tr
                    key={d.id}
                    onClick={() => setSelectedDeal(d)}
                    className={`cursor-pointer hover:bg-[var(--bw-soft)]/70 transition ${isStale ? 'bw-row-alert-red' : ''}`}
                  >
                    <td className="py-2.5">
                      <div className="font-mono text-[11px] font-bold text-[var(--bw-primary)]">
                        {d.job_no || `DL-${d.id}`}
                      </div>
                      <div className="font-extrabold text-[var(--bw-ink)]">{d.deal_name}</div>
                    </td>
                    <td className="py-2.5">
                      <div className="font-semibold text-[var(--bw-ink)]">{d.client_name}</div>
                      <div className="text-[11px] text-[var(--bw-muted)]">{d.property_title}</div>
                    </td>
                    <td className="py-2.5">
                      <StatusPill
                        label={`${String(d.stage.step).padStart(2, '0')} · ${stageName(d.stage, dept)}`}
                        tone={d.stage.step >= 9 ? 'ongoing' : 'navy'}
                      />
                    </td>
                    <td className="py-2.5 font-semibold">{d.agent_name}</td>
                    <td className="py-2.5 text-right font-mono-num font-bold">{fmtAed(d.deal_value_aed)}</td>
                    <td className="py-2.5 text-right font-mono-num font-bold text-[var(--bw-primary)]">
                      {fmtAed(d.commission_aed)}
                    </td>
                    <td className={`py-2.5 text-[11px] ${isStale ? 'font-extrabold text-red-600' : 'text-[var(--bw-muted)]'}`}>
                      {age === null ? '—' : age === 0 ? 'Today' : `${age}d ago`}
                    </td>
                    <td className="py-2.5 text-right">
                      <Link
                        to={`/e/jobs/${d.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 font-bold text-[var(--bw-primary-ink)] no-underline hover:underline"
                      >
                        Full File <ArrowUpRight size={12} />
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Deal 360° ResponsiveSidebarDrawer */}
      <ResponsiveSidebarDrawer
        open={Boolean(selectedDeal)}
        onClose={() => setSelectedDeal(null)}
        ariaLabel="Deal 360 Workspace"
        eyebrow={selectedDeal ? `${selectedDeal.job_no || `DL-${selectedDeal.id}`} · ${selectedDeal.department_division || 'SWK Real Estate'}` : ''}
        title={selectedDeal?.deal_name || 'Deal Details'}
        subtitle={selectedDeal ? `${selectedDeal.client_name} · ${selectedDeal.property_title}` : ''}
        badge={
          selectedDeal ? (
            <StatusPill
              label={`Step ${String(selectedDeal.stage.step).padStart(2, '0')} · ${stageName(selectedDeal.stage, dept)}`}
              tone="gold"
            />
          ) : undefined
        }
        dedicatedHref={selectedDeal ? `/e/jobs/${selectedDeal.id}` : undefined}
        dedicatedLabel="Open Full Deal File"
        headerTone="emerald"
      >
        {selectedDeal && (
          <div className="p-5 space-y-5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <MetricTile label="Deal Value" value={fmtAed(selectedDeal.deal_value_aed, true)} hint={selectedDeal.buyer_finance_type || 'Real Estate'} tone="navy" />
              <MetricTile label="Gross Commission" value={fmtAed(selectedDeal.commission_aed, true)} hint={`${Math.round(selectedDeal.stage.probability * 100)}% stage weight`} tone="emerald" />
            </div>

            <div className="bw-card p-4 space-y-2">
              <div className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-muted)]">
                Transaction Details
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="text-[10.5px] text-[var(--bw-muted)]">Client</div>
                  <div className="font-extrabold text-[var(--bw-ink)]">{selectedDeal.client_name}</div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[var(--bw-muted)]">Assigned Advisor</div>
                  <div className="font-extrabold text-[var(--bw-ink)]">{selectedDeal.agent_name}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10.5px] text-[var(--bw-muted)]">Property / Unit</div>
                  <div className="font-extrabold text-[var(--bw-ink)]">{selectedDeal.property_title}</div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[var(--bw-muted)]">Department</div>
                  <div className="font-bold text-[var(--bw-ink)]">{selectedDeal.department_division || 'Secondary Projects'}</div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[var(--bw-muted)]">Target Close</div>
                  <div className="font-mono-num font-bold text-[var(--bw-ink)]">{selectedDeal.target_close || 'Not set'}</div>
                </div>
              </div>
            </div>

            <div className="bw-card p-4 border-s-4 border-s-[var(--bw-gold)] space-y-2">
              <div className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-primary)]">
                Current Stage Playbook &amp; Exit Gate
              </div>
              <div className="font-extrabold text-sm text-[var(--bw-ink)]">
                {String(selectedDeal.stage.step).padStart(2, '0')} · {stageName(selectedDeal.stage, dept)}
              </div>
              <p className="m-0 text-[var(--bw-body)] leading-relaxed">{selectedDeal.stage.playbookHint}</p>
              <div className="rounded-xl bg-[var(--bw-primary-tint)] border border-[var(--bw-primary-line)] px-3 py-2 font-bold text-[var(--bw-primary-ink)]">
                Exit Gate: {selectedDeal.stage.exitGate}
              </div>
            </div>

            {canEdit && (
              <div className="bw-card p-4 space-y-3">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-muted)]">
                  Advance Deal Stage
                </div>
                {selectedNextStage && (
                  <button
                    type="button"
                    disabled={moveMut.isPending}
                    onClick={() => moveMut.mutate({ jobId: selectedDeal.id, stage_12: selectedNextStage.code })}
                    className="bw-btn bw-btn-primary w-full text-xs cursor-pointer"
                  >
                    Move to Step {String(selectedNextStage.step).padStart(2, '0')} · {stageName(selectedNextStage, dept)}{' '}
                    <ArrowRight size={13} />
                  </button>
                )}
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-[var(--bw-muted)]">Or jump to any of the 12 stages:</span>
                  <select
                    value={selectedDeal.stage.code}
                    disabled={moveMut.isPending}
                    onChange={(e) => moveMut.mutate({ jobId: selectedDeal.id, stage_12: e.target.value })}
                    className="h-9 w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2.5 text-xs font-bold text-[var(--bw-ink)]"
                  >
                    {PIPELINE_12_STAGES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {String(st.step).padStart(2, '0')} · {stageName(st, dept)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Link to={`/e/jobs/${selectedDeal.id}`} className="bw-btn bw-btn-obsidian text-xs no-underline">
                <FileCheck2 size={13} /> Full Deal Record
              </Link>
              <Link to="/client-vault" className="bw-btn bw-btn-outline text-xs no-underline">
                <FolderLock size={13} /> 13-Doc Client Vault
              </Link>
              <Link to="/mortgage-desk" className="bw-btn bw-btn-outline text-xs no-underline">
                <Landmark size={13} /> Mortgage Desk
              </Link>
              <Link to="/commissions" className="bw-btn bw-btn-gold text-xs no-underline">
                <UserCheck size={13} /> Commission Split
              </Link>
            </div>
          </div>
        )}
      </ResponsiveSidebarDrawer>
    </div>
  )
}
