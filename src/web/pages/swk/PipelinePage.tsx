import { useMemo, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Clock,
  Crown,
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

const aed = (n: number) => 'AED ' + Math.round(Number(n) || 0).toLocaleString('en-US')
const aedShort = (n: number) => {
  const v = Number(n) || 0
  if (v >= 1_000_000) return `AED ${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1)}M`
  if (v >= 1_000) return `AED ${Math.round(v / 1_000)}K`
  return aed(v)
}

/** The three departments, each with its own words for the same 12 steps. */
type DeptKey = 'All' | 'Sales of Off-Plan Projects' | 'Secondary Projects' | 'Leasing'
const DEPTS: { key: DeptKey; label: string; hint: string }[] = [
  { key: 'All', label: 'All departments', hint: 'Every deal in the company' },
  { key: 'Sales of Off-Plan Projects', label: 'Off-Plan', hint: 'Developer launches, EOI, booking, Oqood' },
  { key: 'Secondary Projects', label: 'Secondary', hint: 'Resale: Form A, Form F, NOC, DLD transfer' },
  { key: 'Leasing', label: 'Leasing', hint: 'Rentals: tenancy contract, cheques, Ejari' },
]

const DEPT_LABELS: Partial<Record<DeptKey, Record<string, string>>> = {
  'Sales of Off-Plan Projects': {
    '01_inventory': 'Developer allocation',
    '02_marketing': 'Launch campaign',
    '03_lead': 'Lead & EOI',
    '04_viewing': 'Sales gallery visit',
    '05_offer': 'Unit hold & EOI',
    '06_form_f': 'Booking form / SPA',
    '07_mortgage_val': 'Payment plan / mortgage',
    '08_noc': 'Developer SOA',
    '09_dld_transfer': 'Oqood registration',
    '10_handover': 'Completion handover',
    '11_commission': 'Developer commission',
    '12_client_care': 'Client care & resale',
  },
  Leasing: {
    '01_inventory': 'Landlord listing',
    '02_marketing': 'Portals & ads',
    '03_lead': 'Tenant enquiry',
    '04_viewing': 'Viewing',
    '05_offer': 'Rent offer',
    '06_form_f': 'Tenancy contract',
    '07_mortgage_val': 'Cheques & deposit',
    '08_noc': 'Landlord docs',
    '09_dld_transfer': 'Ejari registration',
    '10_handover': 'Move-in & keys',
    '11_commission': 'Agency fee (5%)',
    '12_client_care': 'Renewal watch',
  },
}

const stageName = (s: PipelineStageDef, dept: DeptKey) => DEPT_LABELS[dept]?.[s.code] ?? s.shortLabel

/** Six simple phases so staff see the whole journey at a glance. */
const PHASES: { key: string; label: string; codes: string[] }[] = [
  { key: 'stock', label: 'Stock & listing', codes: ['01_inventory', '02_marketing'] },
  { key: 'leads', label: 'Leads', codes: ['03_lead'] },
  { key: 'show', label: 'Viewings & offers', codes: ['04_viewing', '05_offer'] },
  { key: 'contract', label: 'Contract & finance', codes: ['06_form_f', '07_mortgage_val', '08_noc'] },
  { key: 'close', label: 'Transfer & keys', codes: ['09_dld_transfer', '10_handover'] },
  { key: 'paid', label: 'Commission & care', codes: ['11_commission', '12_client_care'] },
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

  const q = useQuery({ queryKey: ['pipeline-12-stage'], queryFn: () => get<any>('/api/pipeline/12-stage'), refetchInterval: 45_000 })
  const canEdit = can('sales', 'edit')
  const isOwner = canAccessShabibsCorner(me)

  const moveMut = useMutation({
    mutationFn: ({ jobId, stage_12 }: { jobId: number; stage_12: string }) => post(`/api/pipeline/12-stage/${jobId}/move`, { stage_12 }),
    onSuccess: (_d, vars) => {
      const st = PIPELINE_12_STAGES.find(s => s.code === vars.stage_12)
      toast.ok(`Moved to ${st ? stageName(st, dept) : vars.stage_12}`)
      void qc.invalidateQueries({ queryKey: ['pipeline-12-stage'] })
      void qc.invalidateQueries({ queryKey: ['owner-corner-overview'] })
    },
    onError: (e: any) => toast.error(e?.message || 'Could not move this deal'),
  })

  const stages = useMemo(() => {
    const raw: any[] = q.data?.stages ?? PIPELINE_12_STAGES.map(s => ({ ...s, deals: [] }))
    const t = term.trim().toLowerCase()
    return raw.map(st => {
      const deals: Deal[] = (st.deals ?? []).filter((d: Deal) =>
        (dept === 'All' || d.department_division === dept) &&
        (!staleOnly || (daysSince(d.updated_at) ?? 0) > 7) &&
        (!t || `${d.job_no ?? ''} ${d.deal_name} ${d.client_name} ${d.property_title} ${d.agent_name}`.toLowerCase().includes(t)),
      )
      return {
        ...(st as PipelineStageDef),
        deals,
        value: deals.reduce((s, d) => s + Number(d.deal_value_aed || 0), 0),
        comm: deals.reduce((s, d) => s + Number(d.commission_aed || 0), 0),
      }
    })
  }, [q.data, dept, term, staleOnly])

  const shownPhases = phase === 'all' ? PHASES : PHASES.filter(p => p.key === phase)
  const allDeals = stages.flatMap(s => s.deals.map(d => ({ ...d, stage: s })))
  const stale = allDeals.filter(d => (daysSince(d.updated_at) ?? 0) > 7).length
  const totals = q.data?.totals ?? {}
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
    if (!jobId || stages.find(s => s.deals.some(d => d.id === jobId))?.code === code) return
    moveMut.mutate({ jobId, stage_12: code })
  }

  if (q.isLoading) return <Loading label="Loading deals…" />
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 pb-10">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-champ">Deals board</div>
          <h1 className="m-0 mt-1 text-[26px] font-semibold tracking-tight text-ink">Every deal, stock to commission</h1>
          <p className="m-0 mt-1 text-sm text-muted">{DEPTS.find(d => d.key === dept)?.hint}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isOwner && <Link to="/shabibs-corner?tab=fast-track" className="btn outline sm"><Crown size={14} /> Private deals</Link>}
          <Link to="/mortgage-desk" className="btn outline sm"><Landmark size={14} /> Mortgages ({totals.active_mortgages ?? 0})</Link>
          <Link to="/e/properties?new=1" className="btn outline sm"><Building2 size={14} /> Add stock</Link>
          <Link to="/e/jobs?new=1" className="btn sm"><Plus size={14} /> New deal</Link>
        </div>
      </header>

      {/* Department switch */}
      <div role="tablist" aria-label="Department" className="inline-flex flex-wrap rounded-[12px] border border-line bg-card p-1">
        {DEPTS.map(d => (
          <button key={d.key} role="tab" aria-selected={dept === d.key} type="button" onClick={() => setDept(d.key)}
            className={`rounded-[9px] border-0 px-3.5 py-1.5 text-[13px] font-medium cursor-pointer transition-colors ${dept === d.key ? 'bg-obsidian text-white' : 'bg-transparent text-ink hover:bg-soft'}`}>
            {d.label}
          </button>
        ))}
      </div>

      {/* Numbers */}
      <section className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        {[
          ['Deals open', String(allDeals.length), 'in this view'],
          ['Deal value', aedShort(stages.reduce((s, x) => s + x.value, 0)), 'total of open deals'],
          ['Commission', aedShort(stages.reduce((s, x) => s + x.comm, 0)), 'if every deal closes'],
          ['Likely commission', aedShort(weighted), 'weighted by stage'],
          ['Open leads', String(totals.open_leads ?? 0), 'waiting in CRM', '/e/leads'],
          ['Need follow-up', String(stale), 'no update for 7+ days', ''],
        ].map(([label, value, sub, to]) => {
          const body = (
            <>
              <div className="text-[11px] font-medium text-muted">{label}</div>
              <div className={`mt-1 text-[20px] font-semibold tabular-nums ${label === 'Need follow-up' && stale ? 'text-signal' : 'text-ink'}`}>{value}</div>
              <div className="mt-0.5 text-[11px] text-muted">{sub}</div>
            </>
          )
          const cls = 'block rounded-[14px] border border-line bg-card p-3.5 text-left no-underline transition-colors hover:border-line-strong'
          if (label === 'Need follow-up') return <button key={label} type="button" onClick={() => setStaleOnly(v => !v)} className={`${cls} cursor-pointer ${staleOnly ? 'ring-2 ring-signal/40' : ''}`}>{body}</button>
          return to ? <Link key={label} to={to} className={cls}>{body}</Link> : <div key={label} className={cls}>{body}</div>
        })}
      </section>

      {/* Reporting chain */}
      <section className="flex flex-wrap items-center gap-2 rounded-[14px] border border-line bg-card px-4 py-3 text-[13px]">
        <span className="font-semibold text-ink">Reporting</span>
        <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-soft px-2.5 py-1"><UserCheck size={14} /> Agent updates deal</span>
        <ArrowRight size={14} className="text-muted" />
        <Link to="/e/universal_approvals" className="inline-flex items-center gap-1.5 rounded-[8px] bg-soft px-2.5 py-1 text-ink no-underline hover:bg-hover"><BadgeCheck size={14} className="text-emerald" /> Haseeb (Manager) checks</Link>
        <ArrowRight size={14} className="text-muted" />
        <Link to={isOwner ? '/decisions' : '#'} className="inline-flex items-center gap-1.5 rounded-[8px] bg-soft px-2.5 py-1 text-ink no-underline hover:bg-hover"><Crown size={14} className="text-champ" /> Shabib Siraj (Owner) sees all</Link>
        <span className="basis-full text-[12px] text-muted">3rd-party stock or leads follow the agreed deal terms before commission split.</span>
      </section>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] max-w-[360px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input h-10 pl-9 text-[13px]" placeholder="Search deal, client, unit, agent…" value={term} onChange={e => setTerm(e.target.value)} />
        </div>
        <select aria-label="Phase" className="select h-10 w-auto text-[13px]" value={phase} onChange={e => setPhase(e.target.value)}>
          <option value="all">All phases</option>
          {PHASES.map((p, i) => <option key={p.key} value={p.key}>{i + 1}. {p.label}</option>)}
        </select>
        {staleOnly && <button type="button" className="btn outline sm" onClick={() => setStaleOnly(false)}><X size={13} /> Follow-up filter</button>}
        <div className="flex-1" />
        <div className="inline-flex rounded-[10px] border border-line bg-card p-1">
          {([['board', KanbanSquare, 'Board'], ['table', LayoutList, 'List']] as const).map(([k, Icon, label]) => (
            <button key={k} type="button" onClick={() => setView(k)} aria-pressed={view === k}
              className={`inline-flex items-center gap-1 rounded-[8px] border-0 px-3 py-1 text-[13px] font-medium cursor-pointer ${view === k ? 'bg-obsidian text-white' : 'bg-transparent text-ink'}`}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>

      {guide && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-[14px] border border-line bg-card p-4 text-[13px]">
          <div>
            <b className="text-ink">Step {guide.step}: {stageName(guide, dept)}</b>
            <p className="m-0 mt-1 text-body">{guide.playbookHint}</p>
            <p className="m-0 mt-1 font-medium text-emerald">Done when: {guide.exitGate}</p>
          </div>
          <button type="button" onClick={() => setGuide(null)} className="btn outline sm" aria-label="Close guide"><X size={14} /></button>
        </div>
      )}

      {view === 'board' ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {shownPhases.map((ph, pi) => (
            <section key={ph.key} className="shrink-0">
              <div className="mb-2 flex items-center gap-2 px-1 text-[12px] font-semibold text-muted">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-obsidian text-[11px] text-white">{PHASES.indexOf(ph) + 1}</span>
                {ph.label}
              </div>
              <div className="flex gap-3">
                {stages.filter(s => ph.codes.includes(s.code)).map(s => (
                  <div key={s.code}
                    onDragOver={e => { e.preventDefault(); setOverStage(s.code) }}
                    onDragLeave={() => setOverStage(c => (c === s.code ? null : c))}
                    onDrop={e => onDrop(e, s.code)}
                    className={`flex w-[272px] flex-col gap-2 rounded-[14px] border p-2.5 transition-colors ${overStage === s.code ? 'border-champ bg-champagne' : 'border-line bg-soft'}`}>
                    <button type="button" onClick={() => setGuide(guide?.code === s.code ? null : s)}
                      className="flex items-start justify-between gap-2 rounded-[10px] border-0 bg-transparent p-1.5 text-left cursor-pointer hover:bg-hover">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-muted">{String(s.step).padStart(2, '0')}</span>
                          <b className="truncate text-[13.5px] font-semibold text-ink">{stageName(s, dept)}</b>
                          <Info size={12} className="shrink-0 text-muted" />
                        </div>
                        <div className="mt-0.5 text-[11.5px] tabular-nums text-muted">{aedShort(s.value)} · {aedShort(s.comm)} comm.</div>
                      </div>
                      <span className="rounded-[6px] bg-card px-2 py-0.5 text-[12px] font-semibold tabular-nums text-ink">{s.deals.length}</span>
                    </button>
                    <div className="flex min-h-[120px] flex-col gap-2">
                      {s.deals.length === 0 ? (
                        <div className="rounded-[10px] border border-dashed border-line-strong p-3 text-center text-[11.5px] text-muted">No deals here</div>
                      ) : s.deals.map(d => <DealCard key={d.id} d={d} stage={s} dept={dept} canEdit={canEdit} onDragStart={onDragStart} onMove={code => moveMut.mutate({ jobId: d.id, stage_12: code })} />)}
                    </div>
                  </div>
                ))}
              </div>
              {pi < shownPhases.length - 1 && <span className="sr-only">next phase</span>}
            </section>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-line bg-card">
          <table className="w-full text-[13px]">
            <thead className="bg-soft text-left text-[12px] text-muted">
              <tr><th className="p-3">Deal</th><th className="p-3">Client & unit</th><th className="p-3">Step</th><th className="p-3">Agent</th><th className="p-3 text-right">Value</th><th className="p-3 text-right">Commission</th><th className="p-3">Last update</th><th className="p-3" /></tr>
            </thead>
            <tbody>
              {allDeals.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">No deals match.</td></tr>}
              {allDeals.map(d => {
                const age = daysSince(d.updated_at)
                return (
                  <tr key={d.id} className="border-t border-line">
                    <td className="p-3"><div className="font-mono text-[11px] text-muted">{d.job_no || `DL-${d.id}`}</div><b className="text-ink">{d.deal_name}</b></td>
                    <td className="p-3 text-body">{d.client_name}<div className="text-[12px] text-muted">{d.property_title}</div></td>
                    <td className="p-3"><span className="rounded-[6px] bg-soft px-2 py-0.5 text-[12px]">{String(d.stage.step).padStart(2, '0')} · {stageName(d.stage, dept)}</span></td>
                    <td className="p-3">{d.agent_name}</td>
                    <td className="p-3 text-right tabular-nums">{aed(d.deal_value_aed)}</td>
                    <td className="p-3 text-right tabular-nums text-emerald">{aed(d.commission_aed)}</td>
                    <td className={`p-3 text-[12px] ${age !== null && age > 7 ? 'font-semibold text-signal' : 'text-muted'}`}>{age === null ? '—' : age === 0 ? 'Today' : `${age}d ago`}</td>
                    <td className="p-3"><Link to={`/e/jobs/${d.id}`} className="inline-flex items-center gap-1 font-medium text-ink no-underline hover:underline">Open <ArrowUpRight size={13} /></Link></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function DealCard({ d, stage, dept, canEdit, onDragStart, onMove }: {
  d: Deal
  stage: PipelineStageDef
  dept: DeptKey
  canEdit: boolean
  onDragStart: (e: DragEvent, id: number) => void
  onMove: (code: string) => void
}) {
  const age = daysSince(d.updated_at)
  const stale = age !== null && age > 7
  const deptTag = d.department_division === 'Leasing' ? 'Lease' : d.department_division === 'Sales of Off-Plan Projects' ? 'Off-plan' : d.department_division === 'Secondary Projects' ? 'Resale' : d.deal_type || 'Deal'
  return (
    <article draggable={canEdit} onDragStart={e => onDragStart(e, d.id)}
      className={`rounded-[12px] border bg-card p-3 shadow-[0_1px_2px_rgba(17,24,36,0.04)] ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''} ${stale ? 'border-signal/40' : 'border-line'} hover:border-line-strong`}>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-mono text-muted">{d.job_no || `DL-${d.id}`}</span>
        <span className="rounded-[6px] bg-soft px-1.5 py-0.5 font-medium text-body">{deptTag}</span>
      </div>
      <Link to={`/e/jobs/${d.id}`} className="mt-1 block text-[13.5px] font-semibold leading-snug text-ink no-underline hover:underline">{d.deal_name}</Link>
      <div className="mt-0.5 truncate text-[12px] text-muted">{d.client_name} · {d.property_title}</div>
      <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[12px] tabular-nums">
        <b className="text-ink">{aedShort(d.deal_value_aed)}</b>
        <span className="font-medium text-emerald">{aedShort(d.commission_aed)}</span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px] text-muted">
        <span className="truncate">{d.agent_name}{d.buyer_finance_type && dept !== 'Leasing' ? ` · ${d.buyer_finance_type}` : ''}</span>
        <span className={`inline-flex shrink-0 items-center gap-1 ${stale ? 'font-semibold text-signal' : ''}`}><Clock size={11} />{age === null ? '—' : age === 0 ? 'today' : `${age}d`}</span>
      </div>
      {canEdit && (
        <select aria-label={`Move ${d.deal_name}`} className="select mt-2 h-8 py-0 text-[12px]" value={stage.code} onChange={e => onMove(e.target.value)}>
          {PIPELINE_12_STAGES.map(o => <option key={o.code} value={o.code}>{String(o.step).padStart(2, '0')} · {stageName(o, dept)}</option>)}
        </select>
      )}
    </article>
  )
}
