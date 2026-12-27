import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BadgeCheck, Bath, BedDouble, Building2, CalendarClock, Check, CheckCircle2,
  ChevronLeft, ChevronRight, Clock, ExternalLink, Eye, Globe, ImagePlus,
  LayoutGrid, Loader2, MapPin, MessageSquare, MousePointerClick, Plus,
  Search, Send, ShieldCheck, Sparkles, Upload, Users, X, XCircle,
} from 'lucide-react'
import { DUBAI_CENTER, deterministicJitter, parseCoordPair, resolveCommunityCoords } from '@shared/geo'
import { api, get, post } from '../../lib/api'
import { cls, fmtMoney, safeExternalUrl } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { LiveMap, type LiveMapMarker } from '../../components/LiveMap'
import { SimpleInventoryWizard } from '../../components/SimpleInventoryWizard'
import { websiteOutcome } from '../../components/WebsiteDirectPublishButton'
import { ErrorBox, useDialogs } from '../../ui/kit'

interface PortalListing {
  id: number
  portal: string
  portal_ref: string | null
  bayut_listing_id: string | null
  title: string
  listing_url: string | null
  image_url: string | null
  gallery: string[]
  department: 'Off-Plan' | 'Secondary' | 'Leasing' | string
  purpose: string
  completion: string | null
  property_type: string
  emirate: string | null
  community: string | null
  sub_community: string | null
  building: string | null
  location_path: string | null
  bedrooms: number | null
  bathrooms: number | null
  size_sqft: number | null
  price: number
  rent_frequency: string | null
  payment_plan: string | null
  handover: string | null
  permit_no: string | null
  description: string | null
  agent_name: string | null
  status: string
  verified: boolean
  featured: boolean
  quality_score: number | null
  views: number | null
  clicks: number | null
  leads: number | null
  published_date: string | null
  bayut_meta: Record<string, any>
  website_approval_status: 'Not Submitted' | 'Pending Manager Approval' | 'Pending Owner Approval' | 'Live on Website' | 'Rejected' | string
  submitted_by_id: number | null
  submitted_by_name: string | null
  submitted_at: string | null
  manager_approved_by: string | null
  manager_approved_at: string | null
  owner_approved_by: string | null
  owner_approved_at: string | null
  website_listing_id: number | null
  rejection_reason: string | null
  website_hold: string
  followup_date: string | null
  followup_notes: string | null
}

interface PortalApiResponse {
  rows: PortalListing[]
  counts: {
    total: number
    bayut: number
    offPlan: number
    secondary: number
    leasing: number
    pendingManager: number
    pendingOwner: number
    liveOnWebsite: number
    rejected: number
    totalImpressions: number
    totalClicks: number
    totalLeads: number
  }
  canManagerApprove: boolean
  canOwnerApprove: boolean
  publicListingsUrl: string
}

const APPROVAL_BADGE: Record<string, { bg: string; ink: string; label: string }> = {
  'Not Submitted': { bg: '#eef3f7', ink: '#3a4853', label: 'OS Only' },
  'Pending Manager Approval': { bg: '#FEF3C7', ink: '#92400E', label: 'Stage 1 · Pending Haseeb' },
  'Pending Owner Approval': { bg: '#dcf0fd', ink: '#2f5f8f', label: 'Stage 2 · Pending Owner' },
  'Live on Website': { bg: '#DCFCE7', ink: '#166534', label: 'Live on Website' },
  Rejected: { bg: '#FEE2E2', ink: '#991B1B', label: 'Needs Revision' },
}

const DEPT_BADGE: Record<string, string> = {
  'Off-Plan': 'bg-[#35658f] text-white',
  Secondary: 'bg-[#3f70a0] text-white',
  Leasing: 'bg-[#2f5f8f] text-[#e7f5fe]',
}

const formatPrice = (l: PortalListing) =>
  l.price
    ? `AED ${fmtMoney(l.price, 0)}${l.purpose === 'Rent' ? ` / ${(l.rent_frequency || 'year').toLowerCase()}` : ''}`
    : 'Price on request'

export default function PortalListingsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const dlg = useDialogs()
  const [params, setParams] = useSearchParams()
  const initialTab = (params.get('tab') as 'all' | 'approvals' | 'live' | 'mine') || 'all'
  const [tab, setTab] = useState<'all' | 'approvals' | 'live' | 'mine'>(initialTab)
  const [dept, setDept] = useState<string>('all')
  const [view, setView] = useState<'grid' | 'agents' | 'map'>('grid')
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [detailId, setDetailId] = useState<number | null>(null)
  const [addingWizard, setAddingWizard] = useState(false)
  const [importing, setImporting] = useState(false)
  const [submittingBulk, setSubmittingBulk] = useState(false)
  const [visibleLimit, setVisibleLimit] = useState(48)
  const xlsxRef = useRef<HTMLInputElement>(null)

  const q = useQuery({
    queryKey: ['portal-listings-enriched', tab === 'mine' ? 'mine' : 'all'],
    queryFn: () => get<PortalApiResponse>('/api/website/portal-listings', { limit: 600, ...(tab === 'mine' ? { mine: 'true' } : {}) }),
    refetchInterval: 20_000,
  })

  const rows = q.data?.rows ?? []
  const counts = q.data?.counts
  const canManagerApprove = Boolean(q.data?.canManagerApprove)
  const canOwnerApprove = Boolean(q.data?.canOwnerApprove)

  const switchTab = (next: 'all' | 'approvals' | 'live' | 'mine') => {
    setTab(next)
    setParams(next === 'all' ? {} : { tab: next }, { replace: true })
    setVisibleLimit(48)
  }

  const shown = useMemo(() => {
    const qlow = search.trim().toLowerCase()
    return rows.filter(l => {
      if (tab === 'approvals' && !['Pending Manager Approval', 'Pending Owner Approval', 'Rejected'].includes(l.website_approval_status)) return false
      if (tab === 'live' && l.website_approval_status !== 'Live on Website') return false
      if (dept !== 'all' && l.department !== dept) return false
      if (qlow) {
        const hay = `${l.title} ${l.portal_ref || ''} ${l.bayut_listing_id || ''} ${l.community || ''} ${l.building || ''} ${l.location_path || ''} ${l.agent_name || ''} ${l.department || ''}`.toLowerCase()
        if (!hay.includes(qlow)) return false
      }
      return true
    })
  }, [rows, tab, dept, search])

  const byAgent = useMemo(() => {
    const m = new Map<string, PortalListing[]>()
    for (const l of shown) {
      const k = l.agent_name || 'SWK Advisory'
      m.set(k, [...(m.get(k) ?? []), l])
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length)
  }, [shown])

  const mapMarkers = useMemo<LiveMapMarker[]>(() => {
    if (view !== 'map') return []
    return shown.slice(0, 400).map(l => {
      const meta = (l.bayut_meta || {}) as Record<string, any>
      const exact = parseCoordPair(meta.latitude ?? meta.lat, meta.longitude ?? meta.lng)
      const hint = [l.community, l.sub_community, l.building, l.location_path, l.title].filter(Boolean).join(' ')
      const area = exact ? null : resolveCommunityCoords(hint, l.emirate)
      const { lat, lng } = exact
        ? exact
        : deterministicJitter(area ? area.lat : DUBAI_CENTER[0], area ? area.lng : DUBAI_CENTER[1], Number(l.id) || 1)
      return {
        id: `portal-${l.id}`,
        lat,
        lng,
        kind: 'property' as const,
        color: l.department === 'Off-Plan' ? '#096ca3' : l.department === 'Leasing' ? '#047857' : '#2f5f8f',
        label: l.title,
        sublabel: `${l.community || l.building || l.emirate || 'Dubai'} · ${formatPrice(l)} · ${l.agent_name || 'SWK Advisory'}${exact ? '' : ' · Area pin'}`,
        onClick: () => setDetailId(l.id),
      }
    })
  }, [view, shown])

  const detailListing = useMemo(() => rows.find(r => r.id === detailId) ?? null, [rows, detailId])

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  }

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ['portal-listings-enriched'] })
    await qc.invalidateQueries({ queryKey: ['portal-listings'] })
  }

  async function handleImportXlsx(files: FileList | null) {
    const f = files?.[0]
    if (!f) return
    setImporting(true)
    try {
      const fd = new FormData()
      fd.append('file', f)
      const res = await api<{ ok: boolean; totalParsed: number; created: number; updated: number }>('POST', '/api/website/import-bayut-xlsx', fd)
      toast.ok(`Bayut sync complete: ${res.created} new, ${res.updated} updated (${res.totalParsed} listings).`)
      await refresh()
    } catch (e: any) {
      toast.error(e?.message || 'Could not import Bayut Excel file')
    } finally {
      setImporting(false)
      if (xlsxRef.current) xlsxRef.current.value = ''
    }
  }

  async function submitSelectedToWebsite(ids: number[]) {
    if (!ids.length) return
    setSubmittingBulk(true)
    try {
      const res = await post<{ ok: boolean; count: number; status: string }>('/api/website/approvals/submit', { listing_ids: ids })
      toast.ok(`Submitted ${res.count} listing(s) → ${res.status}. Manager Haseeb & Owner notified.`)
      setSelectedIds([])
      await refresh()
    } catch (e: any) {
      toast.error(e?.message || 'Submission failed')
    } finally {
      setSubmittingBulk(false)
    }
  }

  async function approveManager(id: number) {
    try {
      await post(`/api/website/approvals/${id}/manager-approve`, {})
      toast.ok('Stage 1 Manager approval recorded — sent to Owner Shabib for final website release.')
      await refresh()
    } catch (e: any) {
      toast.error(e?.message || 'Approval failed')
    }
  }

  async function approveOwner(id: number) {
    const l = rows.find(x => x.id === id)
    const offPlan = l?.department === 'Off-Plan'
    if (!offPlan && !(await dlg.confirm({ title: 'Is the permit checked?', message: `${l?.permit_no ? `Permit ${l.permit_no}` : 'The Trakheesi permit'} must be active in Trakheesi and belong to this home. Without that the advert may not be on the website.`, ok: 'Checked, approve' }))) return
    try {
      const res = await post<{ missing: string | null; deploy?: { status?: string; error?: string } | null }>(`/api/website/approvals/${id}/owner-approve`, offPlan ? {} : { permit_verified: true })
      const { ok, text } = res.missing ? { ok: false, text: `Approved, but not on the website yet: ${res.missing}.` } : websiteOutcome(res.deploy)
      toast[ok ? 'ok' : 'error'](ok ? `Approved. ${text}` : text)
      await refresh()
    } catch (e: any) {
      toast.error(e?.message || 'Owner approval failed')
    }
  }

  async function rejectSubmission(id: number) {
    const reason = window.prompt('Enter revision / rejection reason for the agent:')
    if (!reason?.trim()) return
    try {
      await post(`/api/website/approvals/${id}/reject`, { reason: reason.trim() })
      toast.ok('Returned to agent with revision note.')
      await refresh()
    } catch (e: any) {
      toast.error(e?.message || 'Could not reject listing')
    }
  }

  const pendingTotal = (counts?.pendingManager ?? 0) + (counts?.pendingOwner ?? 0)

  return (
    <div className="mx-auto grid max-w-[1440px] gap-4 pb-16">
      {/* Executive Header */}
      <header className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-[#35658f]/15 bg-gradient-to-r from-[#2f5f8f] via-[#2f5f8f] to-[#35658f] p-5 text-white shadow-sm">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#e7f5fe]">
              <Globe size={12} /> Bayut &amp; Live Website Sync
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
              <ShieldCheck size={12} /> 2-Gate Approval: Haseeb → Owner
            </span>
          </div>
          <h1 className="m-0 mt-2 text-[22px] font-bold tracking-tight text-white">SWK Bayut Inventory &amp; Website Listings</h1>
          <p className="m-0 mt-1 max-w-2xl text-[13px] text-[#e7f5fe]/90">
            All Bayut listing details &amp; galleries live inside SWK OS. Add Off-Plan, Secondary, or Leasing inventory in 60 seconds, select any listing for the website, and publish live after Manager (Haseeb) and Owner approval.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input ref={xlsxRef} type="file" accept=".xlsx" className="hidden" onChange={e => handleImportXlsx(e.target.files)} />
          <button type="button" onClick={() => xlsxRef.current?.click()} disabled={importing} className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-[13px] font-semibold text-white transition hover:bg-white/20">
            {importing ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            {importing ? 'Syncing Excel...' : 'Sync Bayut Excel (.xlsx)'}
          </button>
          <a href="/api/public/website/listings" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-[13px] font-semibold text-white no-underline transition hover:bg-white/20">
            <ExternalLink size={14} /> Live Website API
          </a>
          <button type="button" onClick={() => setAddingWizard(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-[13px] font-bold text-[#122535] shadow-sm transition hover:bg-[#eef3f7]">
            <Plus size={16} /> Add property or unit
          </button>
        </div>
      </header>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Bayut and website metrics">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#1c2b38]">
          <span className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">Active Bayut &amp; OS Inventory</span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[26px] font-extrabold tracking-tight text-[#122535] dark:text-white">{(counts?.total ?? 0).toLocaleString('en-US')}</span>
            <span className="text-[11.5px] font-semibold text-[#2f5f8f]">{counts?.bayut ?? 0} Bayut</span>
          </div>
          <span className="text-[11.5px] text-slate-500">Off-Plan {counts?.offPlan ?? 0} · Secondary {counts?.secondary ?? 0} · Leasing {counts?.leasing ?? 0}</span>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#1c2b38]">
          <span className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">Bayut Reach &amp; TruLeads™</span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[26px] font-extrabold tracking-tight text-[#122535] dark:text-white">{(counts?.totalImpressions ?? 0).toLocaleString('en-US')}</span>
            <span className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400">{counts?.totalLeads ?? 0} leads</span>
          </div>
          <span className="text-[11.5px] text-slate-500">{(counts?.totalClicks ?? 0).toLocaleString('en-US')} listing clicks across portals</span>
        </div>

        <button type="button" onClick={() => switchTab('approvals')} className="rounded-2xl border border-amber-200/90 bg-amber-50/50 p-4 text-left shadow-xs transition hover:border-amber-400 dark:border-amber-800/60 dark:bg-amber-950/25">
          <span className="text-[12px] font-semibold text-amber-900/80 dark:text-amber-300">Website Approval Queue</span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[26px] font-extrabold tracking-tight text-amber-950 dark:text-amber-200">{pendingTotal}</span>
            <span className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-400">pending</span>
          </div>
          <span className="text-[11.5px] text-amber-800/80 dark:text-amber-300/80">Stage 1 Haseeb: {counts?.pendingManager ?? 0} · Stage 2 Owner: {counts?.pendingOwner ?? 0}</span>
        </button>

        <button type="button" onClick={() => switchTab('live')} className="rounded-2xl border border-emerald-200/90 bg-emerald-50/50 p-4 text-left shadow-xs transition hover:border-emerald-400 dark:border-emerald-800/60 dark:bg-emerald-950/25">
          <span className="text-[12px] font-semibold text-emerald-900/80 dark:text-emerald-300">Live on Website</span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[26px] font-extrabold tracking-tight text-emerald-950 dark:text-emerald-200">{counts?.liveOnWebsite ?? 0}</span>
            <span className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400">synced live</span>
          </div>
          <span className="text-[11.5px] text-emerald-800/80 dark:text-emerald-300/80">Approved by Haseeb &amp; Owner Shabib</span>
        </button>
      </section>

      {/* Tabs + Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white p-2.5 dark:border-slate-800 dark:bg-[#1c2b38]">
        <div className="flex flex-wrap gap-1" role="tablist">
          {([
            ['all', `All Bayut & Inventory (${counts?.total ?? 0})`],
            ['approvals', `Website Approvals (${pendingTotal})`],
            ['live', `Live on Website (${counts?.liveOnWebsite ?? 0})`],
            ['mine', 'My Inventory & Follow-Ups'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => switchTab(id)}
              className={cls(
                'rounded-xl px-3.5 py-2 text-[12.5px] font-semibold transition',
                tab === id ? 'bg-[#2f5f8f] text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="h-5 w-px bg-slate-200 hidden lg:block dark:bg-slate-700" />

        <div className="flex flex-wrap gap-1" role="group" aria-label="Department">
          {['all', 'Off-Plan', 'Secondary', 'Leasing'].map(d => (
            <button
              key={d}
              type="button"
              onClick={() => setDept(d)}
              className={cls(
                'rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition',
                dept === d ? 'bg-[#35658f] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300',
              )}
            >
              {d === 'all' ? 'All Depts' : d}
            </button>
          ))}
        </div>

        <label className="relative ml-auto min-w-[220px] flex-1 sm:max-w-[320px]">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="input h-9 rounded-xl pl-9 text-[13px]"
            placeholder="Bayut ID, Ref, Building, Area or Agent..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>

        <div className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700">
          <button type="button" onClick={() => setView('grid')} className={cls('rounded-lg px-2.5 py-1 text-[12px] font-semibold', view === 'grid' ? 'bg-[#35658f] text-white' : 'text-slate-600 dark:text-slate-300')}>
            <LayoutGrid size={13} className="inline mr-1" />Cards
          </button>
          <button type="button" onClick={() => setView('agents')} className={cls('rounded-lg px-2.5 py-1 text-[12px] font-semibold', view === 'agents' ? 'bg-[#35658f] text-white' : 'text-slate-600 dark:text-slate-300')}>
            <Users size={13} className="inline mr-1" />By Agent
          </button>
          <button type="button" onClick={() => setView('map')} className={cls('rounded-lg px-2.5 py-1 text-[12px] font-semibold', view === 'map' ? 'bg-[#35658f] text-white' : 'text-slate-600 dark:text-slate-300')}>
            <MapPin size={13} className="inline mr-1" />Map
          </button>
        </div>
      </div>

      {/* Floating Multi-Select Bar */}
      {selectedIds.length > 0 && (
        <div className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#35aded]/40 bg-[#2f5f8f] px-4 py-3 text-white shadow-xl">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[#108cce] text-[12px] font-bold">{selectedIds.length}</span>
            <span className="text-[13.5px] font-semibold">
              {selectedIds.length} listing{selectedIds.length === 1 ? '' : 's'} selected for Website publication
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setSelectedIds([])} className="rounded-lg border border-white/25 px-3 py-1.5 text-[12.5px] font-semibold text-white/90 hover:bg-white/10">Clear</button>
            <button type="button" onClick={() => submitSelectedToWebsite(selectedIds)} disabled={submittingBulk} className="inline-flex items-center gap-1.5 rounded-xl bg-[#3f70a0] px-4 py-1.5 text-[13px] font-bold text-white hover:bg-[#149de6]">
              {submittingBulk ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              Submit to Website (Haseeb → Owner)
            </button>
          </div>
        </div>
      )}

      {/* Listing Content */}
      {q.error ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : q.isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-[13.5px] text-slate-500 dark:border-slate-800 dark:bg-[#1c2b38]">
          Loading SWK Bayut &amp; Website inventory...
        </div>
      ) : shown.length === 0 ? (
        <div className="grid place-items-center gap-3 rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-[#1c2b38]">
          <Globe size={32} className="text-[#2f5f8f]" />
          <h3 className="m-0 text-[16px] font-bold text-slate-900 dark:text-white">
            {tab === 'approvals' ? 'Website Approval Queue is All Clear' : tab === 'live' ? 'No Bayut listings approved for website yet' : 'No matching listings found'}
          </h3>
          <p className="m-0 max-w-md text-[13px] text-slate-500 dark:text-slate-400">
            {tab === 'approvals' || tab === 'live'
              ? 'Select any Bayut listing in "All Bayut & Inventory" or use Add property or unit to send a new one for approval by the Manager and the Owner.'
              : 'Try adjusting your search or department filter, or add a new property in 60 seconds.'}
          </p>
          <div className="flex gap-2">
            {tab !== 'all' && <button type="button" onClick={() => switchTab('all')} className="btn outline">Browse 182 Bayut Listings</button>}
            <button type="button" onClick={() => setAddingWizard(true)} className="btn bg-[#35658f] text-white"><Plus size={15} /> Add property or unit</button>
          </div>
        </div>
      ) : view === 'map' ? (
        <div className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#1c2b38]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{mapMarkers.length} portal listing{mapMarkers.length === 1 ? '' : 's'} plotted on live UAE map · Click any pin to inspect photos, approvals &amp; lead performance.</span>
            <Link to="/live-map" className="btn outline sm"><MapPin size={13} /> Open full Field &amp; Units Map</Link>
          </div>
          <LiveMap
            markers={mapMarkers}
            heightClass="h-[560px]"
            fitKey={`portal-${tab}-${dept}-${shown.length}`}
            ariaLabel="Bayut and portal listings live UAE map"
          />
        </div>
      ) : view === 'agents' ? (
        <div className="grid gap-4">
          {byAgent.map(([agent, list]) => (
            <section key={agent} className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#1c2b38]">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-[#2f5f8f] text-[13px] font-bold text-[#e7f5fe]">
                    {agent.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}
                  </span>
                  <div>
                    <h2 className="m-0 text-[15px] font-bold text-slate-900 dark:text-white">{agent}</h2>
                    <p className="m-0 text-[12px] text-slate-500">
                      {list.length} listings · {list.reduce((s, l) => s + Number(l.views || 0), 0).toLocaleString('en-US')} impressions · {list.reduce((s, l) => s + Number(l.leads || 0), 0)} TruLeads™
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#eef3f7] px-3 py-1 text-[11.5px] font-semibold text-[#096ca3]">
                  {list.filter(l => l.website_approval_status === 'Live on Website').length} Live on Website
                </span>
              </header>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {list.slice(0, 12).map(l => (
                  <BayutListingCard
                    key={l.id}
                    l={l}
                    selected={selectedIds.includes(l.id)}
                    onToggleSelect={() => toggleSelect(l.id)}
                    onOpen={() => setDetailId(l.id)}
                    canManagerApprove={canManagerApprove}
                    canOwnerApprove={canOwnerApprove}
                    onSubmitWebsite={() => submitSelectedToWebsite([l.id])}
                    onManagerApprove={() => approveManager(l.id)}
                    onOwnerApprove={() => approveOwner(l.id)}
                    onReject={() => rejectSubmission(l.id)}
                  />
                ))}
              </div>
              {list.length > 12 && (
                <p className="m-0 text-[12px] text-slate-500">Showing 12 of {list.length} listings for {agent}. Switch to Cards view or use search to view all.</p>
              )}
            </section>
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {shown.slice(0, visibleLimit).map(l => (
              <BayutListingCard
                key={l.id}
                l={l}
                selected={selectedIds.includes(l.id)}
                onToggleSelect={() => toggleSelect(l.id)}
                onOpen={() => setDetailId(l.id)}
                canManagerApprove={canManagerApprove}
                canOwnerApprove={canOwnerApprove}
                onSubmitWebsite={() => submitSelectedToWebsite([l.id])}
                onManagerApprove={() => approveManager(l.id)}
                onOwnerApprove={() => approveOwner(l.id)}
                onReject={() => rejectSubmission(l.id)}
              />
            ))}
          </div>
          {shown.length > visibleLimit && (
            <div className="flex justify-center pt-2">
              <button type="button" onClick={() => setVisibleLimit(v => v + 48)} className="btn outline">
                Load More Listings ({shown.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {/* Simple All-Department Inventory Quick-Add Wizard */}
      {addingWizard && (
        <SimpleInventoryWizard
          onClose={() => setAddingWizard(false)}
          onCreated={() => void refresh()}
        />
      )}

      {/* Full Bayut Detail + Gallery + Approval + Follow-Up Modal */}
      {detailListing && (
        <BayutDetailModal
          listing={detailListing}
          canManagerApprove={canManagerApprove}
          canOwnerApprove={canOwnerApprove}
          onClose={() => setDetailId(null)}
          onUpdated={() => { void refresh() }}
          onSubmitWebsite={() => submitSelectedToWebsite([detailListing.id])}
          onManagerApprove={() => approveManager(detailListing.id)}
          onOwnerApprove={() => approveOwner(detailListing.id)}
          onReject={() => rejectSubmission(detailListing.id)}
        />
      )}
    </div>
  )
}

function BayutListingCard({
  l,
  selected,
  onToggleSelect,
  onOpen,
  canManagerApprove,
  canOwnerApprove,
  onSubmitWebsite,
  onManagerApprove,
  onOwnerApprove,
  onReject,
}: {
  l: PortalListing
  selected: boolean
  onToggleSelect: () => void
  onOpen: () => void
  canManagerApprove: boolean
  canOwnerApprove: boolean
  onSubmitWebsite: () => void
  onManagerApprove: () => void
  onOwnerApprove: () => void
  onReject: () => void
}) {
  const badge = APPROVAL_BADGE[l.website_approval_status] || APPROVAL_BADGE['Not Submitted']
  const img = l.gallery?.[0] || l.image_url || '/media/communities/downtown-dubai-640.webp'
  const bayutPhotosLabel = l.bayut_meta?.bayut_image_count ? `${l.bayut_meta.bayut_image_count} Bayut` : `${l.gallery?.length || 1} photos`

  return (
    <article
      className={cls(
        'group flex flex-col overflow-hidden rounded-2xl border bg-white transition hover:shadow-md dark:bg-[#1c2b38]',
        selected ? 'border-[#108cce] ring-2 ring-[#108cce]/35' : 'border-slate-200/85 dark:border-slate-800',
      )}
    >
      {/* Image Cover */}
      <div className="relative h-44 cursor-pointer overflow-hidden bg-slate-100" onClick={onOpen}>
        <img
          src={img}
          alt={l.title}
          loading="lazy"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          onError={e => { (e.currentTarget as HTMLImageElement).src = '/media/communities/downtown-dubai-640.webp' }}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#2f5f8f]/80 to-transparent" />

        {/* Select checkbox */}
        <button
          type="button"
          onClick={e => { e.stopPropagation(); onToggleSelect() }}
          aria-label={selected ? 'Deselect listing' : 'Select listing for website'}
          className={cls(
            'absolute left-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-lg border transition',
            selected ? 'border-[#108cce] bg-[#3f70a0] text-white shadow' : 'border-white/60 bg-[#2f5f8f]/55 text-white/90 hover:bg-[#2f5f8f]',
          )}
        >
          {selected && <Check size={14} strokeWidth={3} />}
        </button>

        {/* Department + Portal Pills */}
        <div className="absolute right-2.5 top-2.5 flex items-center gap-1">
          <span className={cls('rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider', DEPT_BADGE[l.department] || 'bg-[#2f5f8f] text-white')}>
            {l.department || 'Leasing'}
          </span>
          {l.verified && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white" title="Bayut TruCheck Verified">
              <BadgeCheck size={11} /> TruCheck
            </span>
          )}
        </div>

        {/* Bottom Overlay Stats */}
        <div className="absolute inset-x-2.5 bottom-2 flex items-center justify-between text-[11px] font-semibold text-white">
          <span className="truncate font-mono text-[10.5px] opacity-95">{l.portal_ref || (l.bayut_listing_id ? `ID ${l.bayut_listing_id}` : 'SWK')}</span>
          <span className="rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] backdrop-blur-xs">{bayutPhotosLabel}</span>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-2 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <button type="button" onClick={onOpen} className="line-clamp-2 text-left text-[13.5px] font-bold leading-snug text-[#122535] hover:text-[#2f5f8f] dark:text-white">
            {l.title}
          </button>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[15.5px] font-extrabold tracking-tight text-[#096ca3] dark:text-[#7dc7f2]">{formatPrice(l)}</span>
          <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold" style={{ background: badge.bg, color: badge.ink }}>
            {badge.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1"><BedDouble size={12} /> {l.bedrooms === 0 ? 'Studio' : `${l.bedrooms ?? 0} BR`}</span>
          {l.bathrooms ? <span className="inline-flex items-center gap-1"><Bath size={12} /> {l.bathrooms}</span> : null}
          {l.size_sqft ? <span>{Math.round(l.size_sqft).toLocaleString('en-US')} sqft</span> : null}
          {l.community && <span className="inline-flex items-center gap-1 truncate"><MapPin size={12} /> {l.community}</span>}
        </div>

        {/* Bayut Insights Strip */}
        <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-[#eef3f7]/75 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-slate-900/60 dark:text-slate-300">
          <span className="inline-flex items-center gap-1" title="Impressions"><Eye size={11} /> {(l.views ?? 0).toLocaleString('en-US')}</span>
          <span className="inline-flex items-center gap-1" title="Clicks"><MousePointerClick size={11} /> {(l.clicks ?? 0).toLocaleString('en-US')}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-[#096ca3] dark:text-[#7dc7f2]" title="TruLeads"><MessageSquare size={11} /> {l.leads ?? 0} leads</span>
          <span className="truncate max-w-[110px] opacity-80">{l.agent_name || 'SWK'}</span>
        </div>

        {l.followup_date && (
          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
            <CalendarClock size={12} /> Follow-up: {l.followup_date}
          </div>
        )}

        {/* Contextual Action Footer */}
        <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <button type="button" onClick={onOpen} className="btn outline sm flex-1 justify-center text-[11.5px]">Details &amp; Photos</button>

          {l.website_hold ? (
            <span className="rounded-lg bg-amber-100 px-2.5 py-1.5 text-[11.5px] font-semibold text-amber-900" title={l.website_hold}>Website hold</span>
          ) : l.website_approval_status === 'Not Submitted' || l.website_approval_status === 'Rejected' ? (
            <button type="button" onClick={onSubmitWebsite} className="btn sm bg-[#35658f] text-white hover:bg-[#35658f] text-[11.5px]">
              <Send size={12} /> To Website
            </button>
          ) : l.website_approval_status === 'Pending Manager Approval' && canManagerApprove ? (
            <>
              <button type="button" onClick={onManagerApprove} className="btn sm bg-amber-600 text-white hover:bg-amber-700 text-[11.5px]">
                <CheckCircle2 size={12} /> Haseeb Approve
              </button>
              <button type="button" onClick={onReject} className="btn outline sm px-2 text-rose-600" title="Return for revision"><XCircle size={13} /></button>
            </>
          ) : l.website_approval_status === 'Pending Owner Approval' && canOwnerApprove ? (
            <>
              <button type="button" onClick={onOwnerApprove} className="btn sm bg-emerald-700 text-white hover:bg-emerald-700 text-[11.5px]">
                <ShieldCheck size={12} /> Owner Publish Live
              </button>
              <button type="button" onClick={onReject} className="btn outline sm px-2 text-rose-600" title="Return for revision"><XCircle size={13} /></button>
            </>
          ) : l.website_approval_status === 'Live on Website' && l.website_listing_id ? (
            <Link to={`/e/website_listings/${l.website_listing_id}`} className="btn sm bg-emerald-700 text-white no-underline text-[11.5px]">
              <Globe size={12} /> Live Listing
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  )
}

function BayutDetailModal({
  listing: l,
  canManagerApprove,
  canOwnerApprove,
  onClose,
  onUpdated,
  onSubmitWebsite,
  onManagerApprove,
  onOwnerApprove,
  onReject,
}: {
  listing: PortalListing
  canManagerApprove: boolean
  canOwnerApprove: boolean
  onClose: () => void
  onUpdated: () => void
  onSubmitWebsite: () => void
  onManagerApprove: () => void
  onOwnerApprove: () => void
  onReject: () => void
}) {
  const toast = useToast()
  const [photoIdx, setPhotoIdx] = useState(0)
  const [photoUrl, setPhotoUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [fuDate, setFuDate] = useState(l.followup_date || new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10))
  const [fuNote, setFuNote] = useState('')
  const [savingFu, setSavingFu] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const gallery = l.gallery?.length ? l.gallery : ['/media/communities/downtown-dubai.webp']
  const safeIdx = Math.min(photoIdx, gallery.length - 1)
  const bayutUrl = safeExternalUrl(l.listing_url)
  const dubizzleUrl = safeExternalUrl(l.bayut_meta?.dubizzle_url)
  const meta = l.bayut_meta || {}

  async function saveGallery(next: string[]) {
    await post(`/api/website/portal-listings/${l.id}/photos`, { photos: next })
    toast.ok('Photo gallery updated & synced.')
    onUpdated()
  }

  async function handlePhotoUpload(files: FileList | null) {
    if (!files?.length) return
    setUploading(true)
    try {
      const fd = new FormData()
      for (const f of Array.from(files)) fd.append('file', f)
      const up = await api<{ ok: boolean; urls: string[] }>('POST', '/api/website/upload-listing-photo', fd)
      if (up.urls?.length) {
        const next = [...new Set([...up.urls, ...gallery])]
        await saveGallery(next)
        setPhotoIdx(0)
      }
    } catch (e: any) {
      toast.error(e?.message || 'Upload failed')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function addPastedPhoto() {
    const clean = photoUrl.trim()
    if (!clean) return
    try {
      const next = [...new Set([clean, ...gallery])]
      await saveGallery(next)
      setPhotoUrl('')
      setPhotoIdx(0)
    } catch (e: any) {
      toast.error(e?.message || 'Could not add photo URL')
    }
  }

  async function saveFollowup(e: React.FormEvent) {
    e.preventDefault()
    if (!fuNote.trim()) return
    setSavingFu(true)
    try {
      await post(`/api/website/portal-listings/${l.id}/followup`, { followup_date: fuDate || null, note: fuNote.trim() })
      toast.ok('Follow-up logged.')
      setFuNote('')
      onUpdated()
    } catch (err: any) {
      toast.error(err?.message || 'Could not save follow-up')
    } finally {
      setSavingFu(false)
    }
  }

  const stageIdx =
    l.website_approval_status === 'Live on Website' ? 3
      : l.website_approval_status === 'Pending Owner Approval' ? 2
        : l.website_approval_status === 'Pending Manager Approval' ? 1
          : 0

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#2f5f8f]/70 p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-label={l.title}>
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#35658f]/25 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#1c2b38]">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-3 bg-[#2f5f8f] px-5 py-3.5 text-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#e7f5fe]">
              <span className="font-mono font-bold">{l.portal_ref || `SWK-${l.id}`}</span>
              {l.bayut_listing_id && <span>· Bayut ID #{l.bayut_listing_id}</span>}
              <span>· {l.department} · {l.purpose}</span>
            </div>
            <h2 className="m-0 mt-0.5 truncate text-[16px] font-bold text-white">{l.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {bayutUrl && (
              <a href={bayutUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-[12px] font-semibold text-white no-underline hover:bg-white/25">
                Open on {l.portal || 'Bayut'} <ExternalLink size={12} />
              </a>
            )}
            {dubizzleUrl && dubizzleUrl !== bayutUrl && (
              <a href={dubizzleUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-[12px] font-semibold text-white no-underline hover:bg-white/25">
                Dubizzle <ExternalLink size={12} />
              </a>
            )}
            <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Close">
              <X size={17} />
            </button>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="grid flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-12">
          {/* Left Column: Full Photo Gallery + Add Photos */}
          <div className="grid content-start gap-3 lg:col-span-6">
            <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 dark:border-slate-700">
              <img
                src={gallery[safeIdx]}
                alt={l.title}
                className="h-full w-full object-cover"
                onError={e => { (e.currentTarget as HTMLImageElement).src = '/media/communities/downtown-dubai.webp' }}
              />
              {gallery.length > 1 && (
                <>
                  <button type="button" onClick={() => setPhotoIdx(i => (i - 1 + gallery.length) % gallery.length)} className="absolute left-2.5 top-1/2 -translate-y-1/2 grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white hover:bg-black/80">
                    <ChevronLeft size={18} />
                  </button>
                  <button type="button" onClick={() => setPhotoIdx(i => (i + 1) % gallery.length)} className="absolute right-2.5 top-1/2 -translate-y-1/2 grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white hover:bg-black/80">
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
              <span className="absolute bottom-2.5 right-2.5 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                {safeIdx + 1} / {gallery.length} {meta.bayut_image_count ? `(Bayut: ${meta.bayut_image_count})` : ''}
              </span>
            </div>

            {/* Thumbnail strip */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {gallery.map((u, idx) => (
                <button
                  key={`${u}-${idx}`}
                  type="button"
                  onClick={() => setPhotoIdx(idx)}
                  className={cls('h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition', idx === safeIdx ? 'border-[#108cce]' : 'border-transparent opacity-70 hover:opacity-100')}
                >
                  <img src={u} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>

            {/* Upload / Paste Additional Bayut Photos */}
            <div className="grid gap-2 rounded-xl border border-slate-200/80 bg-[#eef3f7]/60 p-3 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={e => handlePhotoUpload(e.target.files)} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="btn outline sm">
                  {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                  Upload Photos
                </button>
                <input
                  className="input h-8 flex-1 min-w-[160px] text-[12px]"
                  placeholder="Paste Bayut photo URL..."
                  value={photoUrl}
                  onChange={e => setPhotoUrl(e.target.value)}
                />
                <button type="button" onClick={addPastedPhoto} className="btn outline sm"><ImagePlus size={13} /> Add</button>
              </div>
            </div>

            {/* 2-Gate Website Approval Stepper */}
            <div className="grid gap-3 rounded-2xl border border-[#35658f]/20 bg-[#eef3f7]/50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[#096ca3] dark:text-[#7dc7f2]">2-Gate Website Publishing Status</span>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold" style={{ background: (APPROVAL_BADGE[l.website_approval_status] || APPROVAL_BADGE['Not Submitted']).bg, color: (APPROVAL_BADGE[l.website_approval_status] || APPROVAL_BADGE['Not Submitted']).ink }}>
                  {l.website_approval_status}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                {[
                  { n: 1, title: 'Submitted', sub: l.submitted_by_name || 'Pending' },
                  { n: 2, title: 'Manager (Haseeb)', sub: l.manager_approved_by || 'Awaiting Stage 1' },
                  { n: 3, title: 'Owner (Shabib)', sub: l.owner_approved_by || 'Awaiting Final' },
                ].map(step => (
                  <div key={step.n} className={cls('rounded-xl border p-2', stageIdx >= step.n ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200' : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900')}>
                    <div className="font-bold">{step.n}. {step.title}</div>
                    <div className="truncate text-[10px] opacity-80">{step.sub}</div>
                  </div>
                ))}
              </div>

              {l.website_hold && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
                  <b>On hold, not for the website:</b> {l.website_hold}
                </div>
              )}

              {l.rejection_reason && (
                <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] text-rose-800">
                  <b>Revision Requested:</b> {l.rejection_reason}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {!l.website_hold && (l.website_approval_status === 'Not Submitted' || l.website_approval_status === 'Rejected') && (
                  <button type="button" onClick={onSubmitWebsite} className="btn bg-[#35658f] text-white"><Send size={14} /> Submit for Website (Haseeb → Owner)</button>
                )}
                {l.website_approval_status === 'Pending Manager Approval' && canManagerApprove && (
                  <>
                    <button type="button" onClick={onManagerApprove} className="btn bg-amber-600 text-white hover:bg-amber-700"><CheckCircle2 size={14} /> Approve Stage 1 (Manager Haseeb)</button>
                    <button type="button" onClick={onReject} className="btn outline text-rose-600"><XCircle size={14} /> Return</button>
                  </>
                )}
                {l.website_approval_status === 'Pending Owner Approval' && canOwnerApprove && (
                  <>
                    <button type="button" onClick={onOwnerApprove} className="btn bg-emerald-700 text-white hover:bg-emerald-700"><ShieldCheck size={14} /> Final Owner Approve &amp; Publish Live</button>
                    <button type="button" onClick={onReject} className="btn outline text-rose-600"><XCircle size={14} /> Return</button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Complete Bayut Metadata + Follow-Up Tracker */}
          <div className="grid content-start gap-4 lg:col-span-6">
            <div>
              <div className="text-[22px] font-extrabold text-[#122535] dark:text-white">{formatPrice(l)}</div>
              <p className="m-0 mt-1 text-[12.5px] text-slate-600 dark:text-slate-300">{l.location_path || `${l.community || 'Dubai'}${l.building ? ` · ${l.building}` : ''}`}</p>
            </div>

            {/* Complete Bayut Details Grid */}
            <div className="grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-3">
              {[
                ['Bayut Listing ID', l.bayut_listing_id || '—'],
                ['Reference No.', l.portal_ref || '—'],
                ['Department', l.department || 'Leasing'],
                ['Category / Type', meta.bayut_category || l.property_type],
                ['Beds / Baths', `${l.bedrooms === 0 ? 'Studio' : `${l.bedrooms ?? 0} BR`} · ${l.bathrooms ?? 0} Bath`],
                ['Area', l.size_sqft ? `${Math.round(l.size_sqft).toLocaleString('en-US')} sq ft` : '—'],
                ['Listing Owner', l.agent_name || '—'],
                ['Validation', meta.validation_status || (l.verified ? 'TruCheck™' : 'Standard')],
                ['Listing Type', meta.listing_type || 'Basic'],
                ['Portals', meta.portals_list || l.portal],
                ['Impressions / Clicks', `${(l.views ?? 0).toLocaleString('en-US')} / ${(l.clicks ?? 0).toLocaleString('en-US')}`],
                ['TruLeads™', String(l.leads ?? 0)],
                ['Active Days (1M)', String(meta.active_days ?? '—')],
                ['Listed / Updated', `${l.published_date || '—'} / ${meta.last_updated_on || '—'}`],
                ['Quality / Desc', `${l.quality_score ?? 80}/100 · ${meta.description_score || 'OK'}`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-slate-200/75 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/40">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{k}</div>
                  <div className="mt-0.5 truncate font-semibold text-slate-900 dark:text-white" title={v}>{v}</div>
                </div>
              ))}
            </div>

            {(l.payment_plan || l.handover || l.permit_no) && (
              <div className="flex flex-wrap gap-2 text-[12px]">
                {l.payment_plan && <span className="rounded-full bg-[#eef3f7] px-3 py-1 font-semibold text-[#096ca3]"><Sparkles size={11} className="inline mr-1" />Plan: {l.payment_plan}</span>}
                {l.handover && <span className="rounded-full bg-[#eef3f7] px-3 py-1 font-semibold text-[#096ca3]"><Clock size={11} className="inline mr-1" />Handover: {l.handover}</span>}
                {l.permit_no && <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">Permit: {l.permit_no}</span>}
              </div>
            )}

            {l.description && (
              <div className="rounded-xl border border-slate-200/75 p-3 text-[12.5px] leading-relaxed text-slate-700 dark:border-slate-800 dark:text-slate-300">
                {l.description}
              </div>
            )}

            {/* Follow-Up Log & Update */}
            <form onSubmit={saveFollowup} className="grid gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900/40">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-[#096ca3] dark:text-[#7dc7f2]">
                  <CalendarClock size={14} /> Inventory Follow-Up Log
                </span>
                {l.followup_date && <span className="text-[11.5px] font-semibold text-amber-700">Next: {l.followup_date}</span>}
              </div>
              {l.followup_notes && (
                <pre className="m-0 max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2.5 font-sans text-[12px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                  {l.followup_notes}
                </pre>
              )}
              <div className="flex flex-wrap gap-2">
                <input type="date" className="input h-9 w-[150px] text-[12px]" value={fuDate} onChange={e => setFuDate(e.target.value)} />
                <input className="input h-9 flex-1 min-w-[160px] text-[12.5px]" placeholder="Add follow-up update (landlord call, price check, viewing)..." value={fuNote} onChange={e => setFuNote(e.target.value)} />
                <button type="submit" disabled={savingFu || !fuNote.trim()} className="btn sm bg-[#35658f] text-white">
                  {savingFu ? <Loader2 size={13} className="animate-spin" /> : 'Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
