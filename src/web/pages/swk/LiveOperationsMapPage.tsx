import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Building2,
  Calendar,
  ExternalLink,
  Home,
  MapPin,
  MapPinned,
  Navigation,
  Pencil,
  RefreshCw,
  Search,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import { canAccessFieldLiveMap } from '@shared/access'
import { DUBAI_CENTER, googleMapsNavUrl, wazeNavUrl } from '@shared/geo'
import { get, post } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { ModuleHeader, Pill } from '../../swk/ui'
import { CustomSelect } from '../../components/CustomSelect'
import { ErrorBox, Loading, Modal } from '../../ui/kit'
import { LiveMap, type LiveMapCircle, type LiveMapMarker, type LiveMarkerKind } from '../../components/LiveMap'
import { MapPinPicker } from '../../components/MapPinPicker'
import { fmtIsoStamp } from '../../lib/format'

interface MapEntry {
  uid: string
  category: 'agent' | 'property' | 'unit' | 'viewing' | 'visit' | 'handover' | 'inspection' | 'maintenance' | 'forensic' | 'community'
  kind: LiveMarkerKind
  badge: string
  color?: string
  title: string
  subtitle: string
  community: string
  status: string
  lat: number
  lng: number
  href?: string
  pinnable?: { entity: 'properties' | 'units' | 'communities' | 'viewings'; id: number }
  propertyId?: number | null
  meta: Array<{ label: string; value: string }>
}

const fmtAed = (v: unknown) => {
  const n = Number(v || 0)
  return n > 0 ? `AED ${Math.round(n).toLocaleString('en-US')}` : '—'
}

export default function LiveOperationsMapPage() {
  const { me, can } = useMeta()
  const toast = useToast()
  const isLeader = canAccessFieldLiveMap(me)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [data, setData] = useState<any | null>(null)
  const [selectedUid, setSelectedUid] = useState<string | null>(null)
  const [searchQ, setSearchQ] = useState('')
  const [communityFilter, setCommunityFilter] = useState('all')
  const [unitStatusFilter, setUnitStatusFilter] = useState('all')
  const [fitTick, setFitTick] = useState(0)

  const [layers, setLayers] = useState({
    agents: true,
    properties: true,
    units: true,
    viewings: true,
    visits: true,
    handovers: true,
    inspections: true,
    maintenance: true,
    forensic: true,
    communities: false,
    office: true,
  })

  const [pinTarget, setPinTarget] = useState<{ entity: 'properties' | 'units' | 'communities' | 'viewings'; id: number; title: string; lat: string; lng: string } | null>(null)
  const [savingPin, setSavingPin] = useState(false)

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await get<any>('/api/maps/overview', isLeader ? { include_team: '1' } : undefined)
      setData(res)
      setError('')
    } catch (e: any) {
      if (!silent) setError(e?.message || 'Unable to load Live Field & Units Map')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [isLeader])

  useEffect(() => {
    void load(false)
  }, [load])

  const entries = useMemo<MapEntry[]>(() => {
    if (!data) return []
    const out: MapEntry[] = []

    if (layers.agents) {
      for (const a of data.agents ?? []) {
        const isSos = a.session_status === 'SOS Emergency Active' || Boolean(a.sos_triggered)
        const initials = String(a.user_name || 'AG')
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map(w => w[0])
          .join('')
          .toUpperCase()
        out.push({
          uid: `agent-${a.user_id}`,
          category: 'agent',
          kind: isSos ? 'sos' : a.is_flagged ? 'flagged' : 'agent',
          badge: initials || 'AG',
          title: `${a.user_name} (${a.session_no || 'On Duty'})`,
          subtitle: `${a.purpose || 'Field Duty'} · ${a.community || a.assigned_location || 'Dubai'}`,
          community: a.community || a.assigned_location || 'Dubai',
          status: isSos ? 'SOS' : 'On Duty',
          lat: Number(a.lat),
          lng: Number(a.lng),
          href: isLeader ? '/field-live' : '/field-duty',
          meta: [
            { label: 'Purpose', value: a.purpose || 'Field Visit' },
            { label: 'Accuracy', value: `±${Math.round(a.accuracy_m ?? 0)}m` },
            { label: 'Battery', value: a.battery_pct !== null && a.battery_pct !== undefined ? `${a.battery_pct}%` : '—' },
            { label: 'Status', value: a.session_status || 'Active (On Duty)' },
          ],
        })
      }
    }

    if (layers.properties) {
      for (const p of data.properties ?? []) {
        out.push({
          uid: `prop-${p.id}`,
          category: 'property',
          kind: 'property',
          badge: p.total_units > 0 ? `${p.total_units}U` : 'PRJ',
          color: p.is_off_plan ? '#096ca3' : p.status === 'Available' ? '#2f5f8f' : '#64748b',
          title: p.title,
          subtitle: `${p.community} · ${p.developer || p.property_type} · ${p.status}`,
          community: p.community || 'Dubai',
          status: p.status || 'Available',
          lat: p.lat,
          lng: p.lng,
          href: `/e/properties/${p.id}`,
          propertyId: p.id,
          pinnable: can('properties', 'edit') ? { entity: 'properties', id: p.id } : undefined,
          meta: [
            { label: 'Price / Rent', value: p.price ? fmtAed(p.price) : fmtAed(p.rent_annual) },
            { label: 'Units', value: `${p.available_units || 0} avail / ${p.total_units || 0} total` },
            { label: 'Type', value: `${p.property_type}${p.is_off_plan ? ' · Off-Plan' : ''}` },
            { label: 'Pin', value: p.coord_source === 'exact' ? 'Exact Building GPS' : 'Community Area' },
          ],
        })
      }
    }

    if (layers.units) {
      for (const u of data.units ?? []) {
        if (unitStatusFilter !== 'all' && u.status !== unitStatusFilter) continue
        const color =
          u.status === 'Available'
            ? '#047857'
            : u.status === 'Reserved' || u.status === 'Under Offer'
              ? '#d97706'
              : u.status === 'Under Maintenance'
                ? '#dc2626'
                : '#475569'
        out.push({
          uid: `unit-${u.id}`,
          category: 'unit',
          kind: 'unit',
          badge: String(u.unit_no || 'U').slice(0, 5),
          color,
          title: `Unit ${u.unit_no} · ${u.property_title}`,
          subtitle: `${u.community} · ${u.status} · ${u.bedrooms ? `${u.bedrooms} BR` : u.unit_type}`,
          community: u.community || 'Dubai',
          status: u.status || 'Available',
          lat: u.lat,
          lng: u.lng,
          href: `/e/units/${u.id}`,
          propertyId: u.property_id,
          pinnable: can('properties', 'edit') ? { entity: 'units', id: u.id } : undefined,
          meta: [
            { label: 'Sale / Rent', value: u.sale_price ? fmtAed(u.sale_price) : fmtAed(u.rent_annual) },
            { label: 'Area & Beds', value: `${u.bedrooms ?? '—'} BR · ${u.area_sqft ? `${Math.round(u.area_sqft)} sqft` : '—'}` },
            { label: 'Floor / View', value: [u.floor_no ? `Fl ${u.floor_no}` : null, u.view].filter(Boolean).join(' · ') || '—' },
            { label: 'Agent', value: u.agent_name || 'Unassigned' },
          ],
        })
      }
    }

    if (layers.viewings) {
      for (const v of data.viewings ?? []) {
        out.push({
          uid: `vw-${v.id}`,
          category: 'viewing',
          kind: 'viewing',
          badge: 'VW',
          title: `${v.viewing_no} · ${v.property_title}`,
          subtitle: `${v.community} · ${fmtIsoStamp(v.scheduled_at) || 'Scheduled'} · ${v.agent_name || ''}`,
          community: v.community || 'Dubai',
          status: v.status || 'Scheduled',
          lat: v.lat,
          lng: v.lng,
          href: `/e/viewings/${v.id}`,
          propertyId: v.property_id,
          pinnable: can('mandates', 'edit') ? { entity: 'viewings', id: v.id } : undefined,
          meta: [
            { label: 'Scheduled', value: fmtIsoStamp(v.scheduled_at) || '—' },
            { label: 'Agent', value: v.agent_name || '—' },
            { label: 'Client', value: v.lead_name || '—' },
            { label: 'GPS Check-In', value: fmtIsoStamp(v.checked_in_at) || 'Not checked in' },
          ],
        })
      }
    }

    if (layers.visits) {
      for (const pv of data.property_visits ?? []) {
        out.push({
          uid: `pv-${pv.id}`,
          category: 'visit',
          kind: 'visit',
          badge: 'PV',
          title: `${pv.visit_no} · ${pv.title}`,
          subtitle: `${pv.purpose} · ${pv.community}`,
          community: pv.community || 'Dubai',
          status: pv.status || 'Scheduled',
          lat: pv.lat,
          lng: pv.lng,
          href: `/e/property_visits/${pv.id}`,
          propertyId: pv.property_id,
          meta: [
            { label: 'Purpose', value: pv.purpose },
            { label: 'Date', value: fmtIsoStamp(pv.scheduled_at) || '—' },
            { label: 'Conducted By', value: pv.conducted_by || '—' },
            { label: 'Unit', value: pv.unit_no || 'Property' },
          ],
        })
      }
    }

    if (layers.handovers) {
      for (const h of data.handovers ?? []) {
        out.push({
          uid: `hdo-${h.id}`,
          category: 'handover',
          kind: 'handover',
          badge: 'HO',
          title: `${h.handover_no} · ${h.unit_title}`,
          subtitle: `${h.handover_type} · ${h.community}${h.open_snags ? ` · ${h.open_snags} open snags` : ''}`,
          community: h.community || 'Dubai',
          status: h.status || 'Scheduled',
          lat: h.lat,
          lng: h.lng,
          href: `/e/handovers/${h.id}`,
          meta: [
            { label: 'Type', value: h.handover_type },
            { label: 'Scheduled', value: fmtIsoStamp(h.scheduled_at) || '—' },
            { label: 'Inspector', value: h.inspector_name || '—' },
            { label: 'Open Snags', value: String(h.open_snags || 0) },
          ],
        })
      }
    }

    if (layers.inspections) {
      for (const ins of data.inspections ?? []) {
        out.push({
          uid: `ins-${ins.id}`,
          category: 'inspection',
          kind: 'inspection',
          badge: 'IN',
          title: `${ins.inspection_no} · ${ins.unit_title}`,
          subtitle: `${ins.inspection_type} · ${ins.community}`,
          community: ins.community || 'Dubai',
          status: ins.status || 'Scheduled',
          lat: ins.lat,
          lng: ins.lng,
          href: `/inspect/${ins.id}`,
          meta: [
            { label: 'Type', value: ins.inspection_type },
            { label: 'Date', value: fmtIsoStamp(ins.scheduled_at) || '—' },
            { label: 'Inspector', value: ins.inspector_name || '—' },
            { label: 'Status', value: ins.status },
          ],
        })
      }
    }

    if (layers.maintenance) {
      for (const m of data.maintenance ?? []) {
        out.push({
          uid: `mnt-${m.id}`,
          category: 'maintenance',
          kind: 'maintenance',
          badge: 'MN',
          title: `${m.request_no} · ${m.category} (${m.priority})`,
          subtitle: `${m.unit_title} · ${m.community}`,
          community: m.community || 'Dubai',
          status: m.status || 'Reported',
          lat: m.lat,
          lng: m.lng,
          href: `/e/maintenance/${m.id}`,
          meta: [
            { label: 'Category', value: m.category },
            { label: 'Priority', value: m.priority },
            { label: 'Status', value: m.status },
            { label: 'Issue', value: m.description || '—' },
          ],
        })
      }
    }

    if (layers.forensic) {
      for (const r of data.forensic_reports ?? []) {
        out.push({
          uid: `ffr-${r.id}`,
          category: 'forensic',
          kind: 'forensic',
          badge: 'FR',
          color: r.verification_status === 'Verified' ? '#166534' : r.verification_status === 'Flagged' || r.verification_status === 'Rejected' ? '#be123c' : '#b45309',
          title: `${r.report_no} · ${r.building_or_project || r.community}${r.unit_no ? ` · Unit ${r.unit_no}` : ''}`,
          subtitle: `${r.report_type} · ${r.visit_date} · ${r.submitted_by_name}`,
          community: r.community || 'Dubai',
          status: `${r.verification_status} · ${r.outcome}`,
          lat: r.lat,
          lng: r.lng,
          href: '/field-duty',
          meta: [
            { label: 'Met Person', value: [r.met_person_name, r.met_person_role].filter(Boolean).join(' · ') || '—' },
            { label: 'Ask → Final', value: `${fmtAed(r.asking_price_aed)} → ${fmtAed(r.final_price_aed)}` },
            { label: 'Yearly Rent', value: fmtAed(r.yearly_rent_aed) },
            { label: 'Photos', value: `${r.photos_count || 0} attached` },
          ],
        })
      }
    }

    if (layers.communities) {
      for (const c of data.communities ?? []) {
        out.push({
          uid: `comm-${c.code || c.name}`,
          category: 'community',
          kind: 'community',
          badge: `${c.name}${c.units_count ? ` (${c.units_count})` : ''}`,
          title: `${c.name} (${c.emirate})`,
          subtitle: `${c.segment} · AED ${Math.round(c.avg_price_sqft || 0).toLocaleString('en-US')}/sqft · ${c.gross_yield_pct || 0}% yield`,
          community: c.name,
          status: c.segment || 'Prime',
          lat: c.lat,
          lng: c.lng,
          href: c.id ? `/e/communities/${c.id}` : undefined,
          pinnable: c.id && can('masters', 'edit') ? { entity: 'communities', id: c.id } : undefined,
          meta: [
            { label: 'Avg Price / sq ft', value: c.avg_price_sqft ? `AED ${Math.round(c.avg_price_sqft).toLocaleString('en-US')}` : '—' },
            { label: 'Gross Yield', value: c.gross_yield_pct ? `${c.gross_yield_pct}%` : '—' },
            { label: 'Projects', value: String(c.properties_count || 0) },
            { label: 'Units', value: String(c.units_count || 0) },
          ],
        })
      }
    }

    return out
  }, [data, layers, unitStatusFilter, isLeader, can])

  const communitiesList = useMemo(() => {
    const s = new Set<string>()
    for (const e of entries) if (e.community) s.add(e.community)
    return [...s].sort((a, b) => a.localeCompare(b))
  }, [entries])

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase()
    return entries.filter(e => {
      if (communityFilter !== 'all' && e.community.toLowerCase() !== communityFilter.toLowerCase()) return false
      if (!q) return true
      return (
        e.title.toLowerCase().includes(q) ||
        e.subtitle.toLowerCase().includes(q) ||
        e.community.toLowerCase().includes(q) ||
        e.status.toLowerCase().includes(q)
      )
    })
  }, [entries, communityFilter, searchQ])

  const selected = useMemo(() => filtered.find(e => e.uid === selectedUid) ?? null, [filtered, selectedUid])

  const markers = useMemo<LiveMapMarker[]>(() => {
    const out: LiveMapMarker[] = []
    if (layers.office && data?.office) {
      out.push({
        id: 'hq',
        lat: data.office.lat,
        lng: data.office.lng,
        kind: 'office',
        badge: 'HQ',
        label: data.office.name || 'SWK Properties HQ',
        sublabel: `Office Geofence (${data.office.radius_m}m)`,
      })
    }
    for (const e of filtered) {
      out.push({
        id: e.uid,
        lat: e.lat,
        lng: e.lng,
        kind: e.kind,
        badge: e.badge,
        color: e.color,
        label: e.title,
        sublabel: e.subtitle,
        selected: e.uid === selectedUid,
        onClick: () => setSelectedUid(e.uid),
      })
    }
    return out
  }, [filtered, layers.office, data?.office, selectedUid])

  const circles = useMemo<LiveMapCircle[]>(() => {
    if (!layers.office || !data?.office) return []
    return [
      {
        id: 'hq-circle',
        lat: data.office.lat,
        lng: data.office.lng,
        radiusM: data.office.radius_m || 250,
        color: '#2f5f8f',
        fillColor: '#58bbf0',
        fillOpacity: 0.12,
      },
    ]
  }, [layers.office, data?.office])

  const savePin = async () => {
    if (!pinTarget) return
    const lat = Number(pinTarget.lat)
    const lng = Number(pinTarget.lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      toast.error('Select a valid point on the map')
      return
    }
    setSavingPin(true)
    try {
      await post('/api/maps/pin', { entity: pinTarget.entity, id: pinTarget.id, lat, lng })
      toast.ok('Exact GPS pin saved')
      setPinTarget(null)
      await load(true)
    } catch (e: any) {
      toast.error(e?.message || 'Could not save pin')
    } finally {
      setSavingPin(false)
    }
  }

  if (loading) return <Loading label="Loading UAE Live Field & Units Map…" />
  if (error) return <ErrorBox error={new Error(error)} onRetry={() => void load(false)} />

  const toggle = (k: keyof typeof layers) => setLayers(prev => ({ ...prev, [k]: !prev[k] }))

  return (
    <div className="space-y-5 pb-10">
      <ModuleHeader
        title="Live Field & Units Map"
        subtitle="Real-time UAE map unifying projects, individual units, viewings, site visits, handovers, inspections, maintenance, forensic reports, and live GPS."
        icon={<MapPinned size={22} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/field-duty" className="btn green text-xs gap-1.5 no-underline">
              <Navigation size={13} /> Start Site Visit
            </Link>
            {isLeader && (
              <Link to="/field-live" className="btn outline text-xs gap-1.5 no-underline">
                <Users size={13} /> Team Live Stream
              </Link>
            )}
            <button type="button" onClick={() => { void load(true); setFitTick(t => t + 1) }} className="btn outline text-xs gap-1.5">
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
        }
      />

      {/* Filter & Layer Bar */}
      <section className="swk-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              className="input h-9 pl-9 text-xs w-full"
              placeholder="Search unit no., project, tower, community, agent, viewing…"
              aria-label="Search live map"
              value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
            />
          </div>
          <CustomSelect compact className="select w-full sm:w-[235px]" aria-label="Filter by community" value={communityFilter} onChange={e => setCommunityFilter(e.target.value)}>
            <option value="all">All Communities ({communitiesList.length})</option>
            {communitiesList.map(c => <option key={c} value={c}>{c}</option>)}
          </CustomSelect>
          <CustomSelect compact className="select w-full sm:w-[215px]" aria-label="Filter unit status" value={unitStatusFilter} onChange={e => setUnitStatusFilter(e.target.value)}>
            <option value="all">All Unit Statuses</option>
            {['Available', 'Reserved', 'Under Offer', 'Rented', 'Sold', 'Under Maintenance'].map(s => <option key={s} value={s}>{s}</option>)}
          </CustomSelect>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Map layers">
          {(
            [
              ['properties', `Projects (${data?.properties?.length ?? 0})`, '#2f5f8f'],
              ['units', `Units (${data?.units?.length ?? 0})`, '#047857'],
              ['viewings', `Viewings (${data?.viewings?.length ?? 0})`, '#7c3aed'],
              ['visits', `Property Visits (${data?.property_visits?.length ?? 0})`, '#0d9488'],
              ['handovers', `Handovers (${data?.handovers?.length ?? 0})`, '#b45309'],
              ['inspections', `Inspections (${data?.inspections?.length ?? 0})`, '#0284c7'],
              ['maintenance', `Maintenance (${data?.maintenance?.length ?? 0})`, '#e11d48'],
              ['forensic', `Forensic Visits (${data?.forensic_reports?.length ?? 0})`, '#166534'],
              ['agents', `${isLeader ? 'Live Staff' : 'My GPS'} (${data?.agents?.length ?? 0})`, '#059669'],
              ['communities', `Communities (${data?.communities?.length ?? 0})`, '#334155'],
              ['office', 'HQ Geofence', '#112332'],
            ] as const
          ).map(([k, label, color]) => (
            <button
              key={k}
              type="button"
              aria-pressed={layers[k]}
              onClick={() => toggle(k)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition ${
                layers[k] ? 'border-[#2f5f8f]/40 bg-[#2f5f8f] text-white' : 'border-line bg-card text-muted hover:text-ink'
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: layers[k] ? '#fff' : color }} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Main Live Map + Selected Inspector */}
        <div className="lg:col-span-8 space-y-4">
          <section className="swk-card overflow-hidden">
            <LiveMap
              center={selected ? [selected.lat, selected.lng] : DUBAI_CENTER}
              zoom={selected ? 16 : 11}
              heightClass="h-[540px]"
              defaultStyle="street"
              markers={markers}
              circles={circles}
              fitKey={fitTick > 0 ? `fit-${fitTick}` : undefined}
              ariaLabel="UAE Live Field Operations and Units Map"
            />
          </section>

          {selected && (
            <section className="swk-card p-5 space-y-3 border-l-4 border-l-[#096ca3]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="m-0 text-base font-bold text-ink">{selected.title}</h2>
                    <Pill tone="oasis">{selected.status}</Pill>
                  </div>
                  <div className="text-xs text-muted mt-0.5">{selected.subtitle}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selected.href && (
                    <Link to={selected.href} className="btn green text-xs gap-1 no-underline">
                      Open Record <ArrowUpRight size={13} />
                    </Link>
                  )}
                  {selected.propertyId && (
                    <Link to={`/field-duty?property_id=${selected.propertyId}`} className="btn outline text-xs gap-1 no-underline">
                      <Navigation size={12} /> Start Visit Here
                    </Link>
                  )}
                  {selected.propertyId && can('mandates', 'create') && (
                    <Link to={`/e/viewings?new=1&property_id=${selected.propertyId}`} className="btn outline text-xs gap-1 no-underline">
                      <Calendar size={12} /> Book Viewing
                    </Link>
                  )}
                  {selected.pinnable && (
                    <button
                      type="button"
                      onClick={() =>
                        setPinTarget({
                          entity: selected.pinnable!.entity,
                          id: selected.pinnable!.id,
                          title: selected.title,
                          lat: selected.lat.toFixed(6),
                          lng: selected.lng.toFixed(6),
                        })
                      }
                      className="btn outline text-xs gap-1"
                    >
                      <Pencil size={12} /> Move Pin
                    </button>
                  )}
                  <a href={googleMapsNavUrl(selected.lat, selected.lng)} target="_blank" rel="noopener noreferrer" className="btn outline text-xs gap-1 no-underline">
                    Google Maps <ExternalLink size={11} />
                  </a>
                  <a href={wazeNavUrl(selected.lat, selected.lng)} target="_blank" rel="noopener noreferrer" className="btn outline text-xs gap-1 no-underline">
                    Waze <ExternalLink size={11} />
                  </a>
                  <button type="button" aria-label="Close selection" className="btn ghost sm" onClick={() => setSelectedUid(null)}>
                    <X size={15} />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                {selected.meta.map(m => (
                  <div key={m.label} className="rounded-xl bg-soft p-2.5">
                    <div className="text-[10.5px] text-muted">{m.label}</div>
                    <div className="font-bold text-ink mt-0.5 truncate">{m.value}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Live Synced Directory */}
        <div className="lg:col-span-4">
          <section className="swk-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-sm font-bold text-ink flex items-center gap-1.5">
                <MapPin size={15} className="text-[#096ca3]" /> Mapped Records ({filtered.length})
              </h2>
              <span className="text-[11px] text-muted">Click to locate</span>
            </div>
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted">
                No mapped items match your active filters. Try enabling more layers or clearing search.
              </div>
            ) : (
              <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
                {filtered.slice(0, 120).map(item => {
                  const isSel = item.uid === selectedUid
                  const Icon =
                    item.category === 'property'
                      ? Building2
                      : item.category === 'unit'
                        ? Home
                        : item.category === 'maintenance'
                          ? Wrench
                          : item.category === 'viewing'
                            ? Calendar
                            : MapPin
                  return (
                    <button
                      key={item.uid}
                      type="button"
                      onClick={() => setSelectedUid(item.uid)}
                      className={`w-full text-left rounded-xl border p-3 cursor-pointer transition ${
                        isSel ? 'border-[#096ca3] bg-[#eff6fb] dark:bg-sky-950/30' : 'border-line bg-card hover:border-[#2f5f8f]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-1.5">
                          <Icon size={13} className="text-[#096ca3] shrink-0" />
                          <span className="text-xs font-bold text-ink truncate">{item.title}</span>
                        </div>
                        <span className="shrink-0 rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold text-muted">{item.status}</span>
                      </div>
                      <div className="text-[11px] text-muted mt-1 truncate">{item.subtitle}</div>
                    </button>
                  )
                })}
                {filtered.length > 120 && (
                  <div className="text-center text-[11px] text-muted py-2">
                    Showing first 120 of {filtered.length} items. Use search or community filter to narrow results.
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {pinTarget && (
        <Modal
          open
          onClose={() => !savingPin && setPinTarget(null)}
          title={`Pin Exact GPS · ${pinTarget.title}`}
          width={720}
          footer={
            <>
              <button type="button" className="btn outline" disabled={savingPin} onClick={() => setPinTarget(null)}>Cancel</button>
              <div className="flex-1" />
              <button type="button" className="btn green" disabled={savingPin} onClick={() => void savePin()}>
                {savingPin ? 'Saving…' : 'Save Pin'}
              </button>
            </>
          }
        >
          <MapPinPicker
            lat={pinTarget.lat}
            lng={pinTarget.lng}
            onChange={c => setPinTarget(prev => (prev ? { ...prev, lat: c.lat, lng: c.lng } : null))}
            heightClass="h-[340px]"
          />
        </Modal>
      )}
    </div>
  )
}
