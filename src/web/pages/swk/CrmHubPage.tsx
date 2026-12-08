import React, { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Mail,
  MessageCircle,
  PhoneCall,
  Plus,
  Route,
  Search,
  ShieldCheck,
  Target,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { LEAD_SOURCES, MODES } from '@shared/entities/crm'
import { get, post, put } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { fmtAed, MetricTile, PageHeader, StatusPill } from '../../components/os/UiKit'

type LeadRow = {
  id: number
  lead_no?: string
  company: string
  contact_name?: string
  phone?: string
  email?: string
  status?: string
  source?: string
  department_division?: string
  destination?: string
  interest?: string
  est_value?: number
  buyer_finance_type?: string
  non_conversion_reason?: string
  non_conversion_notes?: string
  next_follow_up?: string
  remarks?: string
  notes?: string
  created_at?: string
  _labels?: Record<string, string>
}

const DEPARTMENTS = ['Sales of Off-Plan Projects', 'Secondary Projects', 'Leasing'] as const
const FINANCE_TYPES = [
  'Cash Buyer',
  'Mortgage Pre-Approved',
  'Mortgage Required (In Process)',
  'Developer Payment Plan',
  'Annual / Multi-Cheque Tenant',
] as const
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

const ONGOING_STATUSES = new Set(['contacted', 'qualified', 'in process', 'viewing', 'offer', 'converted'])
const CANCELLED_STATUSES = new Set(['unqualified', 'lost', 'cancelled', 'canceled'])

function leadCategory(status?: string): 'ONGOING' | 'CANCELLED_LOST' | 'NEW_FOLLOWUP' {
  const s = String(status || 'New').trim().toLowerCase()
  if (CANCELLED_STATUSES.has(s)) return 'CANCELLED_LOST'
  if (ONGOING_STATUSES.has(s)) return 'ONGOING'
  return 'NEW_FOLLOWUP'
}

function waHref(phone?: string, clientName?: string, ref?: string) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return null
  const text = `Hello ${clientName || ''}, this is SWK Properties L.L.C. (Dubai, RERA ORN 51517) following up regarding your property enquiry ${ref ? `(Ref: ${ref})` : ''}. How can we assist you today?`
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

const fieldCls =
  'w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[12px] font-medium text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]'

export default function CrmHubPage() {
  const { me } = useMeta()
  const qc = useQueryClient()
  const toast = useToast()
  const [sp] = useSearchParams()
  const refParam = sp.get('ref') || ''

  const [search, setSearch] = useState(refParam)
  const [sourceFilter, setSourceFilter] = useState('ALL')
  const [deptFilter, setDeptFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONGOING' | 'CANCELLED_LOST' | 'NEW_FOLLOWUP'>('ALL')
  const [busy, setBusy] = useState(false)

  const [cancelModal, setCancelModal] = useState<{
    id: number
    ref: string
    name: string
    mode: 'Cancelled' | 'Lost'
  } | null>(null)
  const [cancelReason, setCancelReason] = useState<string>(NON_CONVERSION_REASONS[0])
  const [cancelNotes, setCancelNotes] = useState('')

  const [form, setForm] = useState({
    company: '',
    contact_name: '',
    phone: '+971 50 ',
    email: '',
    source: 'Cold call',
    department_division: DEPARTMENTS[0] as string,
    destination: 'Dubai Hills Estate',
    interest: MODES[0] as string,
    buyer_finance_type: FINANCE_TYPES[0] as string,
    est_value: 2_500_000,
    next_follow_up: '',
    remarks: '',
  })

  const leadsQ = useQuery({
    queryKey: ['crm-hub-leads'],
    queryFn: () => get<{ rows: LeadRow[]; total: number }>('/api/e/leads', { pageSize: 200, sort: 'id', dir: 'desc' }),
    refetchInterval: 45_000,
  })
  const jobsQ = useQuery({
    queryKey: ['crm-hub-jobs-count'],
    queryFn: () => get<{ total: number }>('/api/e/jobs', { pageSize: 1 }),
    retry: false,
  })

  const leads = leadsQ.data?.rows ?? []
  const todayDubai = useMemo(() => new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10), [])

  const stats = useMemo(() => {
    let todayCount = 0
    let ongoing = 0
    let cancelled = 0
    let newFu = 0
    for (const l of leads) {
      if (String(l.created_at || '').slice(0, 10) === todayDubai) todayCount++
      const cat = leadCategory(l.status)
      if (cat === 'ONGOING') ongoing++
      else if (cat === 'CANCELLED_LOST') cancelled++
      else newFu++
    }
    return { total: leads.length, todayCount, ongoing, cancelled, newFu }
  }, [leads, todayDubai])

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase()
    return leads.filter((l) => {
      if (sourceFilter !== 'ALL' && l.source !== sourceFilter) return false
      if (deptFilter !== 'ALL' && l.department_division !== deptFilter) return false
      const cat = leadCategory(l.status)
      if (statusFilter !== 'ALL' && cat !== statusFilter) return false
      if (q) {
        const hay = `${l.lead_no || ''} ${l.company || ''} ${l.contact_name || ''} ${l.phone || ''} ${l.destination || ''} ${l.remarks || ''} ${l.non_conversion_reason || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [leads, sourceFilter, deptFilter, statusFilter, search])

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['crm-hub-leads'] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const createLead = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.company.trim()) return toast.error('Enter the client or company name')
    setBusy(true)
    try {
      const created = await post<{ id: number; lead_no?: string }>('/api/e/leads', {
        company: form.company.trim(),
        contact_name: form.contact_name.trim() || form.company.trim(),
        phone: form.phone.trim() || undefined,
        email: form.email.trim() || undefined,
        source: form.source,
        department_division: form.department_division,
        destination: form.destination.trim() || undefined,
        interest: form.interest,
        buyer_finance_type: form.buyer_finance_type,
        est_value: Number(form.est_value) || 0,
        next_follow_up: form.next_follow_up || undefined,
        remarks: form.remarks.trim() || undefined,
        status: 'In Process',
        owner_id: me?.id,
      })
      toast.ok(`Lead ${created.lead_no || `#${created.id}`} created — Permanent Ref # issued!`)
      setForm((prev) => ({ ...prev, company: '', contact_name: '', email: '', remarks: '', next_follow_up: '' }))
      refresh()
    } catch (err: any) {
      toast.error(err?.message || 'Could not create lead')
    } finally {
      setBusy(false)
    }
  }

  const updateLeadStatus = async (
    id: number,
    patch: Record<string, unknown>,
    okMsg: string,
  ) => {
    setBusy(true)
    try {
      await put(`/api/e/leads/${id}`, patch)
      toast.ok(okMsg)
      refresh()
      return true
    } catch (err: any) {
      toast.error(err?.message || 'Status update failed')
      return false
    } finally {
      setBusy(false)
    }
  }

  const submitCancelLost = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cancelModal) return
    if (cancelNotes.trim().length < 3) {
      toast.error('Please add a brief explanation for cancellation / loss.')
      return
    }
    const ok = await updateLeadStatus(
      cancelModal.id,
      {
        status: cancelModal.mode,
        non_conversion_reason: cancelReason,
        non_conversion_notes: cancelNotes.trim(),
      },
      `${cancelModal.ref} marked ${cancelModal.mode} — RED alert raised on Dashboard.`,
    )
    if (ok) {
      setCancelModal(null)
      setCancelNotes('')
    }
  }

  const quickLinks = [
    { to: '/e/leads', label: 'Full Leads Table', icon: UserPlus },
    { to: '/e/contacts', label: 'Contacts & Clients', icon: Users },
    { to: '/crm-vault', label: 'Property Vault', icon: ShieldCheck },
    { to: '/my-deals', label: 'My Assigned Deals', icon: Briefcase },
    { to: '/whatsapp', label: 'WhatsApp', icon: MessageCircle },
    { to: '/email', label: 'Email Inbox', icon: Mail },
    { to: '/cold-calling?tab=followups', label: 'Follow-Ups Queue', icon: CalendarCheck },
    { to: '/e/opportunities', label: 'Opportunities', icon: Target },
    { to: '/e/lead_routing_rules', label: 'Routing Rules', icon: Route },
  ]

  return (
    <div className="space-y-5 pb-10">
      <PageHeader
        eyebrow="SWK Real Estate CRM · Agent (Leads & Permanent Ref #) → Ops Manager (Haseeb / Rex) → 12-Stage Deals Board → Owner Intelligence"
        title="CRM: Leads,"
        accent="Enquiries & Permanent Ref #"
        subtitle="Capture Dubai property leads from Cold Calling, portals, and referrals with an immutable Permanent Reference Number carried through Matching, Viewings, Form F / SPA, and 12-Stage Deal Close."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/cold-calling" className="bw-btn bw-btn-outline text-xs min-h-[34px] no-underline">
              Cold Calling Sheet
            </Link>
            <Link to="/smart-search" className="bw-btn bw-btn-gold text-xs min-h-[34px] no-underline">
              Stage 2: Match &amp; Viewings <ArrowRight size={13} />
            </Link>
            <Link to="/pipeline" className="bw-btn bw-btn-obsidian text-xs min-h-[34px] no-underline">
              Stage 3: 12-Stage Deals Board <ArrowRight size={13} />
            </Link>
          </div>
        }
      />

      {/* Interactive 3-Stage Dubai Real Estate Lifecycle Architecture Bar */}
      <div className="grid md:grid-cols-3 gap-3">
        <div className="bw-card p-3.5 border-s-4 border-s-[var(--bw-panel)] flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-muted)]">
              Stage 01 · Permanent Ref #
            </div>
            <div className="font-display text-sm font-extrabold text-[var(--bw-ink)] mt-0.5">
              1. Leads (Cold Calling + Portals)
            </div>
            <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">
              Every buyer, seller, or tenant enquiry mints an immutable SWK Lead Ref # tracked through closing.
            </div>
          </div>
          <StatusPill label={`${stats.total} Leads`} tone="navy" />
        </div>

        <Link
          to="/e/viewings"
          className="bw-card p-3.5 border-s-4 border-s-[var(--bw-gold)] flex items-start justify-between gap-2 no-underline"
        >
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
              Stage 02 · Property Advisory
            </div>
            <div className="font-display text-sm font-extrabold text-[var(--bw-ink)] mt-0.5">
              2. Matching, Viewings &amp; Offers
            </div>
            <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">
              Match Off-Plan, Secondary, or Leasing units, book viewings, and submit signed offers.
            </div>
          </div>
          <StatusPill label="Viewings →" tone="gold" />
        </Link>

        <Link
          to="/pipeline"
          className="bw-card p-3.5 border-s-4 border-s-[var(--bw-primary)] flex items-start justify-between gap-2 no-underline"
        >
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
              Stage 03 · Deal Desk &amp; Transfer
            </div>
            <div className="font-display text-sm font-extrabold text-[var(--bw-ink)] mt-0.5">
              3. 12-Stage Deals Board &amp; Vault
            </div>
            <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">
              Carry the client into Form F / SPA, Mortgage Desk, Developer NOC, DLD / Ejari &amp; Commission Split.
            </div>
          </div>
          <StatusPill label={`${jobsQ.data?.total ?? 0} Deals`} tone="emerald" />
        </Link>
      </div>

      {/* Sub-Section Quick Access Rail (matching BETTERWAYOS SubFeatureTabs) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {quickLinks.map((item, idx) => {
          const Icon = item.icon
          return (
            <Link key={item.to} to={item.to} className="bw-subpage-tab">
              <span className="font-mono text-[10px] opacity-65">{String(idx + 1).padStart(2, '0')}</span>
              <Icon size={13} />
              <span>{item.label}</span>
            </Link>
          )
        })}
      </div>

      {/* 4 Sovereign KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile
          label={`Today's New Leads (${todayDubai})`}
          value={stats.todayCount}
          hint={`${stats.total} total leads in CRM`}
          tone="navy"
        />
        <MetricTile
          label="In Process / Ongoing"
          value={stats.ongoing}
          hint="Highlighted glossing GREEN"
          tone="emerald"
        />
        <MetricTile
          label="Cancelled / Lost Alerts"
          value={stats.cancelled}
          hint="Highlighted RED with reason"
          tone="red"
        />
        <MetricTile
          label="New & Follow-Up Queue"
          value={stats.newFu}
          hint="Awaiting first contact / callback"
          tone="gold"
        />
      </div>

      {/* Main 12-Column Split: Create Lead (4) + Live Green/Red Leads Register (8) */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <form onSubmit={createLead} className="lg:col-span-4 bw-card p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-sm font-extrabold flex items-center gap-1.5 text-[var(--bw-ink)]">
              <Plus size={15} className="text-[var(--bw-primary)]" /> Add Lead (Permanent Ref #)
            </h2>
            <StatusPill label="Auto Ref #" tone="gold" />
          </div>
          <p className="m-0 text-[11px] text-[var(--bw-muted)] leading-relaxed">
            Log buyers, landlords, sellers, or tenants from <b>Cold Calling</b>, Property Finder, Bayut, or Walk-in. Mints an immutable Lead Ref # automatically.
          </p>

          <div>
            <label className="font-bold block mb-1 text-[var(--bw-ink)]">Client / Company Name *</label>
            <input
              required
              value={form.company}
              onChange={(e) => setForm({ ...form, company: e.target.value })}
              placeholder="Full legal name or family office"
              className={fieldCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold block mb-1 text-[var(--bw-ink)]">Phone / WhatsApp *</label>
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={`${fieldCls} font-mono`}
              />
            </div>
            <div>
              <label className="font-bold block mb-1 text-[var(--bw-ink)]">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="client@domain.ae"
                className={fieldCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold block mb-1 text-[var(--bw-ink)]">Department *</label>
              <select
                value={form.department_division}
                onChange={(e) => setForm({ ...form, department_division: e.target.value })}
                className={fieldCls}
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1 text-[var(--bw-ink)]">Lead Source *</label>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
                className={fieldCls}
              >
                {LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold block mb-1 text-[var(--bw-ink)]">Target Community</label>
              <input
                value={form.destination}
                onChange={(e) => setForm({ ...form, destination: e.target.value })}
                placeholder="Dubai Hills, Marina, JVC…"
                className={fieldCls}
              />
            </div>
            <div>
              <label className="font-bold block mb-1 text-[var(--bw-ink)]">Budget / Est. Value (AED)</label>
              <input
                type="number"
                value={form.est_value}
                onChange={(e) => setForm({ ...form, est_value: Number(e.target.value) })}
                className={`${fieldCls} font-mono-num`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold block mb-1 text-[var(--bw-ink)]">Property Interest</label>
              <select
                value={form.interest}
                onChange={(e) => setForm({ ...form, interest: e.target.value })}
                className={fieldCls}
              >
                {MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1 text-[var(--bw-ink)]">Finance Status</label>
              <select
                value={form.buyer_finance_type}
                onChange={(e) => setForm({ ...form, buyer_finance_type: e.target.value })}
                className={fieldCls}
              >
                {FINANCE_TYPES.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="font-bold block mb-1 text-[var(--bw-ink)]">Next Follow-Up Date</label>
            <input
              type="date"
              value={form.next_follow_up}
              onChange={(e) => setForm({ ...form, next_follow_up: e.target.value })}
              className={fieldCls}
            />
          </div>

          <div>
            <label className="font-bold block mb-1 text-[var(--bw-ink)]">Client Remarks &amp; Requirements</label>
            <textarea
              rows={2}
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              placeholder="Bedrooms, handover timeline, payment plan preference, viewing availability…"
              className="w-full p-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[12px] text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
            />
          </div>

          <button type="submit" disabled={busy} className="bw-btn bw-btn-primary w-full text-xs cursor-pointer">
            {busy ? 'Creating…' : 'Create Lead & Generate Permanent Ref #'}
          </button>
        </form>

        <div className="lg:col-span-8 bw-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-sm font-extrabold text-[var(--bw-ink)]">
              Leads Register · Permanent Ref # ({filteredLeads.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Ref #, client, community…"
                  className="h-8 pl-8 pr-3 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs w-44 outline-none focus:border-[var(--bw-primary)]"
                />
              </div>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label="Department filter"
                className="h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-semibold text-xs"
              >
                <option value="ALL">All Departments</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                aria-label="Source filter"
                className="h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-semibold text-xs"
              >
                <option value="ALL">All Sources</option>
                {LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                aria-label="Status category filter"
                className="h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-semibold text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="ONGOING">In Process / Ongoing (Green)</option>
                <option value="CANCELLED_LOST">Cancelled / Lost (Red Alert)</option>
                <option value="NEW_FOLLOWUP">New / Follow-Up (Gold)</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 max-h-[680px] overflow-y-auto pe-1">
            {leadsQ.isLoading ? (
              <div className="py-10 text-center text-xs text-[var(--bw-muted)]">Loading SWK leads…</div>
            ) : filteredLeads.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--bw-muted)]">
                No leads match this filter yet. Add a new lead on the left or convert from{' '}
                <Link to="/cold-calling" className="font-bold text-[var(--bw-primary)]">Cold Calling</Link>.
              </div>
            ) : (
              filteredLeads.map((l) => {
                const cat = leadCategory(l.status)
                const isRed = cat === 'CANCELLED_LOST'
                const isGreen = cat === 'ONGOING'
                const refCode = l.lead_no || `L-${l.id}`
                const rowCls = isRed
                  ? 'bw-row-alert-red border-red-400/60'
                  : isGreen
                    ? 'bw-row-ongoing border-emerald-500/45'
                    : 'bw-row-followup border-amber-400/50'
                const wa = waHref(l.phone, l.company || l.contact_name, refCode)
                const reasonText =
                  l.non_conversion_reason && l.non_conversion_reason !== 'None (Active / Converted)'
                    ? l.non_conversion_reason
                    : ''

                return (
                  <div key={l.id} className={`p-4 rounded-2xl border space-y-2.5 text-xs transition ${rowCls}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/e/leads/${l.id}`}
                            className="inline-flex items-center rounded-full bg-[#061428] text-[#b8d8f4] px-2.5 py-0.5 font-mono text-[11px] font-extrabold tracking-wide no-underline hover:bg-[#144272]"
                          >
                            {refCode}
                          </Link>
                          <Link
                            to={`/e/leads/${l.id}`}
                            className="font-extrabold text-[14px] text-[var(--bw-ink)] no-underline hover:underline"
                          >
                            {l.company || l.contact_name || `Lead #${l.id}`}
                          </Link>
                          {l.source && <StatusPill label={l.source} tone="navy" />}
                          <StatusPill
                            label={l.status || 'New'}
                            tone={isRed ? 'alert' : isGreen ? 'ongoing' : 'followup'}
                            shine={isRed || isGreen}
                          />
                        </div>
                        <div className="text-[var(--bw-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {l.phone && <span className="font-mono font-semibold text-[var(--bw-ink)]">{l.phone}</span>}
                          {l.department_division && <span>· {l.department_division}</span>}
                          {l.destination && <span>· {l.destination}</span>}
                          {Number(l.est_value || 0) > 0 && (
                            <span>
                              · <strong className="font-mono-num text-[var(--bw-ink)]">{fmtAed(l.est_value, true)}</strong>
                            </span>
                          )}
                          {l.buyer_finance_type && <span>· {l.buyer_finance_type}</span>}
                        </div>
                        {l.next_follow_up && (
                          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bw-card)]/90 border border-[var(--bw-line)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--bw-ink)]">
                            <CalendarClock size={11} className="text-[var(--bw-primary)]" />
                            Follow-Up: {String(l.next_follow_up).slice(0, 10)}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {l.phone && (
                          <a
                            href={`tel:${l.phone.replace(/\s+/g, '')}`}
                            className="px-2.5 py-1.5 rounded-full bg-[var(--bw-panel)] text-[#b8d8f4] font-bold inline-flex items-center gap-1 no-underline"
                          >
                            <PhoneCall size={11} /> Call
                          </a>
                        )}
                        {wa && (
                          <a
                            href={wa}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-full bg-[#059669] text-white font-bold inline-flex items-center gap-1 no-underline"
                          >
                            <MessageCircle size={11} /> WA
                          </a>
                        )}
                        {!isRed ? (
                          <>
                            {!isGreen && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void updateLeadStatus(
                                    l.id,
                                    { status: 'In Process' },
                                    `${refCode} moved to In Process (Green).`,
                                  )
                                }
                                className="px-3 py-1.5 rounded-full border border-[#5e9ed2] bg-[#eef5fc] text-[#144272] hover:bg-[#144272] hover:text-white font-bold inline-flex items-center gap-1 cursor-pointer transition"
                              >
                                <CheckCircle2 size={11} /> Mark Ongoing
                              </button>
                            )}
                            <Link
                              to={`/e/jobs?new=1&lead_id=${l.id}`}
                              className="px-3 py-1.5 rounded-full bg-[#047857] hover:bg-[#065f46] text-white font-bold inline-flex items-center gap-1 no-underline transition shadow-sm"
                            >
                              <Building2 size={11} /> Open Deal File <ArrowRight size={11} />
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                setCancelModal({ id: l.id, ref: refCode, name: l.company || l.contact_name || refCode, mode: 'Lost' })
                                setCancelReason(NON_CONVERSION_REASONS[0])
                                setCancelNotes('')
                              }}
                              className="px-2.5 py-1.5 rounded-full border border-red-400/60 bg-red-50 text-red-700 hover:bg-red-600 hover:text-white font-bold inline-flex items-center gap-1 cursor-pointer transition"
                            >
                              <XCircle size={11} /> Cancel / Lost
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void updateLeadStatus(
                                l.id,
                                {
                                  status: 'In Process',
                                  non_conversion_reason: 'None (Active / Converted)',
                                  non_conversion_notes: '',
                                },
                                `${refCode} reopened as In Process (Green)!`,
                              )
                            }
                            className="px-3 py-1.5 rounded-full bg-[#047857] text-white font-bold inline-flex items-center gap-1 cursor-pointer border-0"
                          >
                            <CheckCircle2 size={11} /> Reopen Ongoing
                          </button>
                        )}
                      </div>
                    </div>

                    {isRed && (
                      <div className="rounded-xl border border-red-500/50 bg-red-600/12 px-3 py-2 text-[11.5px] text-red-900 dark:text-red-200 flex items-start gap-2">
                        <AlertTriangle size={15} className="shrink-0 mt-0.5 text-red-600" />
                        <div className="space-y-0.5">
                          <div className="font-extrabold uppercase tracking-[0.06em] text-red-700 dark:text-red-300">
                            RED ALERT · {String(l.status || 'LOST').toUpperCase()} {reasonText ? `— ${reasonText}` : ''}
                          </div>
                          {l.non_conversion_notes && (
                            <div><b>Explanation:</b> {l.non_conversion_notes}</div>
                          )}
                        </div>
                      </div>
                    )}

                    {isGreen && (l.remarks || l.notes) && (
                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-600/10 px-3 py-1.5 text-[11.5px] font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                        <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
                        <span>{l.remarks || l.notes}</span>
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Red Alert Cancel / Lost Modal */}
      {cancelModal && (
        <div
          className="fixed inset-0 z-[190] flex items-center justify-center bg-black/55 p-4"
          onClick={() => setCancelModal(null)}
        >
          <form
            onSubmit={submitCancelLost}
            className="w-full max-w-[480px] max-h-[90dvh] overflow-y-auto rounded-[22px] border border-red-400/60 bg-[var(--bw-card)] p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-red-600">
                  Red Alert Status Update · {cancelModal.ref}
                </div>
                <h3 className="m-0 font-display text-[17px] font-bold text-[var(--bw-ink)]">
                  Mark {cancelModal.name} as Cancelled or Lost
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
            <p className="m-0 text-[12px] text-[var(--bw-muted)]">
              Immediately flags this lead in <b>RED ALERT</b> with your Reason on the Dashboard for the Agent, Operations Manager (Haseeb / Rex), and Owner (Shabib Siraj).
            </p>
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
              <span className="font-bold text-[var(--bw-ink)]">Non-Conversion / Lost Reason *</span>
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className={fieldCls}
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
                placeholder="Explain exact reason for cancellation / loss (visible to Owner & Management)…"
                className="w-full p-2.5 rounded-xl border border-red-400/70 bg-[var(--bw-card)] text-[var(--bw-ink)] text-xs"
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
