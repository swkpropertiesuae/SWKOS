import { useMemo, useState } from 'react'
import { CustomSelect } from '../../components/CustomSelect'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Lock,
  MapPin,
  Plus,
  Send,
  ShieldCheck,
  Wifi,
  XCircle,
} from 'lucide-react'
import { get, post } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { CORE_MASTER_REGISTRIES } from '@shared/swk-pipeline'
import { BracketButton, BracketLink, SwissHeroHeader } from '../../components/ui/SwissPrimitives'

const GROUPS = [
  'All',
  'Core Masters',
  'Finance & Compliance',
  'People & Access',
  'Real Estate Operations',
  'Platform & Automation',
] as const

export default function MasterLogPage() {
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('All')
  const [search, setSearch] = useState('')
  const [proposeOpen, setProposeOpen] = useState(false)
  const [propEntity, setPropEntity] = useState('communities')
  const [propCode, setPropCode] = useState('')
  const [propName, setPropName] = useState('')
  const [propExtra, setPropExtra] = useState('')
  const [propReason, setPropReason] = useState('')
  const [busy, setBusy] = useState(false)
  const { can } = useMeta()
  const toast = useToast()
  const qc = useQueryClient()

  const sumQ = useQuery({
    queryKey: ['core-masters-summary'],
    queryFn: () => get<any>('/api/core-masters/summary'),
  })
  const reqQ = useQuery({
    queryKey: ['core-masters-requests'],
    queryFn: () => get<any>('/api/core-masters/change-requests'),
  })

  const items: any[] = sumQ.data?.items ?? CORE_MASTER_REGISTRIES.map(m => ({ ...m, count: 0 }))
  const shown = useMemo(() => {
    const t = search.trim().toLowerCase()
    return items.filter(i => (group === 'All' || i.group === group) && (!t || `${i.title} ${i.subtitle} ${i.key}`.toLowerCase().includes(t)))
  }, [items, group, search])

  const submitProposal = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const payload: Record<string, any> = { name: propName.trim() }
      if (propCode.trim()) payload.code = propCode.trim().toUpperCase()
      if (propEntity === 'communities') {
        payload.emirate = 'Dubai'
        payload.area = 'Dubai'
        if (propExtra.trim()) payload.avg_price_sqft = Number(propExtra) || undefined
      } else if (propEntity === 'developers') {
        payload.emirate = 'Dubai'
        if (propExtra.trim()) payload.rera_id = propExtra.trim()
      } else if (propExtra.trim()) {
        payload.description = propExtra.trim()
      }
      await post('/api/core-masters/change-requests', {
        entity: propEntity,
        action: 'create',
        record_label: `${propCode ? propCode.toUpperCase() + ' – ' : ''}${propName.trim()}`,
        payload,
        reason: propReason.trim(),
      })
      toast.ok('Sent to the Owner for approval')
      setProposeOpen(false)
      setPropCode(''); setPropName(''); setPropExtra(''); setPropReason('')
      void qc.invalidateQueries({ queryKey: ['core-masters-requests'] })
      void qc.invalidateQueries({ queryKey: ['core-masters-summary'] })
    } catch (err: any) { toast.error(err.message) } finally { setBusy(false) }
  }

  const decide = async (id: number, decision: 'approve' | 'reject') => {
    setBusy(true)
    try {
      await post(`/api/core-masters/change-requests/${id}/decide`, { decision })
      toast.ok(decision === 'approve' ? 'Approved and saved' : 'Rejected')
      void qc.invalidateQueries({ queryKey: ['core-masters-requests'] })
      void qc.invalidateQueries({ queryKey: ['core-masters-summary'] })
    } catch (err: any) { toast.error(err.message) } finally { setBusy(false) }
  }

  const ho = sumQ.data?.head_office
  const requests: any[] = reqQ.data?.rows ?? []
  const canApprove = Boolean(reqQ.data?.can_approve)
  const requiresApproval = Boolean(sumQ.data?.requires_owner_approval)

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 pb-10">
      {/* Swiss Architectural Header */}
      <SwissHeroHeader
        eyebrow="The core lists the company runs on"
        title="Company master lists"
        subtitle="Developers, areas, projects, branches and other core lists. The Owner and Admin change them directly; the Office Admin asks, and the Owner approves."
        actions={
          <>
            <BracketButton type="button" onClick={() => setProposeOpen(v => !v)} variant="dark" size="sm">
              <Plus size={13} className="text-[#c9e9fb]" /> {requiresApproval ? 'Request Master Add (Needs Approval)' : 'Propose Master Change'}
            </BracketButton>
            {can('admin', 'view') && (
              <BracketLink to="/e/branches" variant="light" size="sm">
                <MapPin size={13} className="text-[#047857] dark:text-[#34d399]" /> Office Geofence
              </BracketLink>
            )}
          </>
        }
      >
        {/* Head Office Geofence & Wi-Fi Strip */}
        {ho && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-black/[0.08] bg-[#f3f8fb]/85 px-4 py-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#121212]"><Building2 size={14} className="text-[#047857] dark:text-[#34d399]" /> {ho.name}</span>
            <span className="text-[#455664]">{ho.address}</span>
            {can('admin', 'view') && (
              <>
                <span className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-white px-2.5 py-0.5 text-[#121212]">
                  <Wifi size={12} className="text-[#047857] dark:text-[#34d399]" /> Wi-Fi: {ho.wifi_ssid} ({ho.wifi_locked ? 'IP Locked' : 'Setup Pending'})
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-white px-2.5 py-0.5 text-[#121212]">
                  <MapPin size={12} className="text-[#2f5f8f]" /> Geofence: {ho.gps_lat}, {ho.gps_lng} ({ho.geofence_radius_m}m)
                </span>
              </>
            )}
          </div>
        )}
      </SwissHeroHeader>

      {/* Office Admin Approval Proposal Drawer */}
      {proposeOpen && (
        <form onSubmit={submitProposal} className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="m-0 text-[16px] font-semibold text-[#121212] flex items-center gap-2">
              <Send size={15} className="text-[#047857] dark:text-[#34d399]" /> Ask the Owner to add or change a record
            </h2>
            <button type="button" onClick={() => setProposeOpen(false)} className="text-xs underline bg-transparent border-0 cursor-pointer text-muted">Close</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <CustomSelect className="select" value={propEntity} onChange={e => setPropEntity(e.target.value)}>
              {CORE_MASTER_REGISTRIES.filter(m => m.adminCanPropose).map(m => (
                <option key={m.key} value={m.key}>{m.title}</option>
              ))}
            </CustomSelect>
            <input className="input" placeholder="Code (e.g. JVC, EMAAR)" value={propCode} onChange={e => setPropCode(e.target.value)} />
            <input className="input" required placeholder="Name / Title *" value={propName} onChange={e => setPropName(e.target.value)} />
            <input className="input" placeholder={propEntity === 'communities' ? 'Avg AED / sq.ft' : propEntity === 'developers' ? 'RERA Dev ID' : 'Description / Details'} value={propExtra} onChange={e => setPropExtra(e.target.value)} />
          </div>
          <input className="input" required placeholder="Business reason for Company Owner approval *" value={propReason} onChange={e => setPropReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setProposeOpen(false)} className="btn outline">Cancel</button>
            <button disabled={busy} type="submit" className="btn">
              <Send size={14} className="text-[#c9e9fb]" /> Send for Owner Sign-Off
            </button>
          </div>
        </form>
      )}

      {/* Filter Pills + Search */}
      <div className="flex flex-wrap items-center gap-2">
        {GROUPS.map(g => (
          <button
            key={g}
            type="button"
            onClick={() => setGroup(g)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
              group === g ? 'border-[#2f5f8f] bg-[#2f5f8f] text-white' : 'border-line bg-card text-ink hover:border-ink/30'
            }`}
          >
            {g}
          </button>
        ))}
        <div className="flex-1" />
        <input
          className="input max-w-[260px] h-9 text-xs"
          placeholder="Filter 20 CORE registries…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {/* Exact 20-Card Master Log Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map(card => (
          <Link
            key={card.key}
            to={card.route}
            className="group rounded-[22px] border border-line bg-card p-5 no-underline shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#2f5f8f]/40 hover:shadow-md flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#096ca3]">{card.group}</span>
                <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-extrabold text-ink tabular-nums">{card.count}</span>
              </div>
              <h3 className="m-0 mt-2 text-[16px] font-bold text-ink group-hover:text-[#2f5f8f]">{card.title}</h3>
              <p className="mt-1 mb-0 text-xs text-muted leading-relaxed">{card.subtitle}</p>
            </div>
            <div className="pt-2.5 border-t border-line flex items-center justify-between text-xs">
              <span className="font-mono text-[11px] text-muted">{card.key}</span>
              <span className="inline-flex items-center gap-1 font-bold text-[#112332] dark:text-[#b5daf2]">
                {card.ownerOnlyDirect && <Lock size={11} />} Open Master <ArrowUpRight size={13} />
              </span>
            </div>
          </Link>
        ))}
      </div>

      {/* Master Change Requests History / Approval Queue */}
      {requests.length > 0 && (
        <section className="rounded-3xl border border-line bg-card p-5 shadow-xs space-y-3">
          <h2 className="m-0 text-[16px] font-bold text-ink flex items-center gap-2">
            <ShieldCheck size={17} className="text-[#047857]" /> Changes waiting for the Owner ({requests.filter(r => r.status === 'Pending').length})
          </h2>
          <div className="space-y-2.5">
            {requests.slice(0, 15).map(r => (
              <div key={r.id} className="rounded-2xl border border-line p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono font-bold uppercase text-[#096ca3] mr-2">{r.entity}</span>
                  <b className="text-ink">{r.record_label}</b>
                  <span className="ml-2 text-muted">· {r.requested_by_name} · {r.reason}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 font-bold ${
                    r.status === 'Approved' ? 'bg-emerald-50 text-emerald-700' : r.status === 'Rejected' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'
                  }`}>{r.status}</span>
                  {canApprove && r.status === 'Pending' && (
                    <>
                      <button disabled={busy} type="button" onClick={() => void decide(r.id, 'approve')} className="btn green sm"><CheckCircle2 size={13} /> Approve</button>
                      <button disabled={busy} type="button" onClick={() => void decide(r.id, 'reject')} className="btn outline sm text-rose-700"><XCircle size={13} /> Reject</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
