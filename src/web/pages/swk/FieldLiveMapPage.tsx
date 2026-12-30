import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  Battery,
  Building2,
  Calendar,
  Clock,
  ExternalLink,
  Eye,
  History,
  Home,
  Loader2,
  MapPin,
  MapPinned,
  MessagesSquare,
  Navigation,
  PhoneCall,
  RefreshCw,
  Route,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react'
import { canAccessFieldLiveMap } from '@shared/access'
import { DUBAI_CENTER, formatDistance, googleMapsNavUrl, haversineMeters, parseCoordPair, wazeNavUrl } from '@shared/geo'
import { get, post } from '../../lib/api'
import { buildStreamUrl } from '../../lib/chatLive'
import { useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { ModuleHeader, Pill } from '../../swk/ui'
import { ErrorBox, Loading, useDialogs } from '../../ui/kit'
import { LiveMap, type LiveMapCircle, type LiveMapMarker, type LiveMapPolyline } from '../../components/LiveMap'
import { fmtIsoStamp } from '../../lib/format'
import { momentOf } from '@shared/dates'
import { quietPhone } from '@shared/live-location'

interface LiveAgentPin {
  user_id: number
  employee_id: number | null
  field_session_id: number | null
  lat: number
  lng: number
  accuracy_m: number | null
  speed_mps: number | null
  heading: number | null
  battery_pct: number | null
  purpose: string | null
  community: string | null
  is_flagged: number | boolean
  flag_reason: string | null
  updated_at: string
  user_name: string
  user_email: string
  designation: string | null
  emp_no: string | null
  phone: string | null
  session_no: string | null
  session_status: string | null
  assigned_location: string | null
  started_at: string | null
  duty_date: string | null
  sos_triggered: number | boolean | null
  sos_reason: string | null
  app_build?: number | null
  property_id?: number | null
  viewing_id?: number | null
  property_title?: string | null
  property_lat?: string | number | null
  property_lng?: string | number | null
}

interface ClosedSessionSummary {
  id: number
  session_no: string
  employee_id: number
  duty_date: string
  status: string
  assigned_location: string
  started_at: string | null
  ended_at: string | null
  sos_triggered: number | boolean | null
  employee_name: string | null
  emp_no: string | null
  user_id: number | null
}

interface TrailPoint {
  lat: number
  lng: number
  accuracy_m: number | null
  speed_mps: number | null
  heading: number | null
  battery_pct: number | null
  recorded_at: string
}

interface SelectedMapItem {
  kind: 'property' | 'unit' | 'viewing' | 'visit' | 'handover' | 'inspection' | 'maintenance' | 'forensic' | 'community'
  title: string
  subtitle: string
  status?: string
  community?: string
  lat: number
  lng: number
  href?: string
  meta: Array<{ label: string; value: string }>
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'SW'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase()
}

function fmtDubaiTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = momentOf(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(d)
}

function fmtAed(v: unknown): string {
  const n = Number(v || 0)
  return n > 0 ? `AED ${Math.round(n).toLocaleString('en-US')}` : '—'
}

/** The middle of these pins, and the zoom (14 at most) that shows them all on a map about 500 px wide. */
function viewOf(pins: LiveAgentPin[]): { center: [number, number]; zoom: number } {
  const lat = pins.map(p => p.lat), lng = pins.map(p => p.lng)
  const [n, s, e, w] = [Math.max(...lat), Math.min(...lat), Math.max(...lng), Math.min(...lng)]
  return { center: [(n + s) / 2, (e + w) / 2], zoom: Math.max(6, Math.min(14, Math.floor(Math.log2(550 / Math.max(n - s, e - w, 0.001))))) }
}

export default function FieldLiveMapPage() {
  const { me, loading: metaLoading } = useMeta()
  const toast = useToast()
  const dlg = useDialogs()
  const navigate = useNavigate()

  const allowed = canAccessFieldLiveMap(me)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [agents, setAgents] = useState<LiveAgentPin[]>([])
  const agentsRef = useRef<LiveAgentPin[]>([])
  agentsRef.current = agents
  const [recentClosed, setRecentClosed] = useState<ClosedSessionSummary[]>([])
  const [overview, setOverview] = useState<any | null>(null)
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null)
  const [selectedItem, setSelectedItem] = useState<SelectedMapItem | null>(null)
  const [streamStatus, setStreamStatus] = useState<'connecting' | 'live' | 'reconnecting'>('connecting')
  const [searchQ, setSearchQ] = useState('')
  const [fitTick, setFitTick] = useState(0)
  /** A phone that goes quiet sends no event, so the page looks at the clock itself. */
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [])
  /** Where the map opens: on the staff who are out, not on the city centre. It then stays put while they move. */
  const [home, setHome] = useState<{ center: [number, number]; zoom: number } | null>(null)

  const [layers, setLayers] = useState({
    agents: true,
    properties: true,
    units: true,
    fieldOps: true,
    forensic: true,
    office: true,
    communities: false,
  })

  const [trailLoading, setTrailLoading] = useState(false)
  const [activeTrail, setActiveTrail] = useState<{
    sessionId: number
    sessionNo: string
    agentName: string
    points: TrailPoint[]
    totalDistanceM: number
  } | null>(null)
  const [openingChatUserId, setOpeningChatUserId] = useState<number | null>(null)

  const selectedAgent = useMemo(
    () => agents.find(a => a.user_id === selectedUserId) ?? null,
    [agents, selectedUserId],
  )

  const loadLiveAgents = useCallback(async (silent = false) => {
    if (!allowed) return
    if (!silent) setLoading(true)
    try {
      const [res, mapData] = await Promise.all([
        get<{ rows: LiveAgentPin[]; recent_closed_sessions?: ClosedSessionSummary[] }>('/api/field-gps/live'),
        get<any>('/api/maps/overview').catch(() => null),
      ])
      setAgents(res.rows || [])
      setHome(h => (h && silent) || !res.rows?.length ? h : viewOf(res.rows))
      if (Array.isArray(res.recent_closed_sessions)) {
        setRecentClosed(res.recent_closed_sessions)
      }
      if (mapData) setOverview(mapData)
      setError('')
    } catch (e: any) {
      if (!silent) setError(e?.message || 'Unable to load Live Field GPS Map')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [allowed])

  const loadSessionTrail = useCallback(
    async (sessionId: number, labelName: string, sessionNo: string, reason?: string) => {
      setTrailLoading(true)
      try {
        const res = await get<{
          session: any
          points: TrailPoint[]
          total_distance_m?: number
        }>(`/api/field-gps/sessions/${sessionId}/trail`, reason ? { reason } : undefined)
        const pts = res.points || []
        setActiveTrail({
          sessionId,
          sessionNo: res.session?.session_no || sessionNo,
          agentName: labelName,
          points: pts,
          totalDistanceM: Number(res.total_distance_m ?? 0),
        })
        setFitTick(t => t + 1)
        if (pts.length === 0) {
          toast.ok(`Loaded ${sessionNo}: no trail points recorded yet`)
        }
      } catch (err: any) {
        if (Number(err?.status) === 400 && !reason) {
          const entered = await dlg.prompt({
            title: 'Control 3.10 / 7.03 · Historical Trail Access Reason',
            label: 'Documented reason (minimum 8 characters)',
            message: 'Accessing closed historical or off-hours employee GPS telemetry requires an auditable business or emergency reason.',
            required: true,
            multiline: true,
            ok: 'Log Reason & Load Trail',
          })
          if (entered && entered.trim().length >= 8) {
            await loadSessionTrail(sessionId, labelName, sessionNo, entered.trim())
            return
          }
          if (entered !== null) {
            toast.error('Reason must be at least 8 characters')
          }
        } else {
          toast.error(err?.message || 'Could not load session trail')
        }
      } finally {
        setTrailLoading(false)
      }
    },
    [dlg, toast],
  )

  useEffect(() => {
    if (!allowed) {
      setLoading(false)
      return
    }
    void loadLiveAgents(false)
  }, [allowed, loadLiveAgents])

  // Real-time SSE connection via /api/field-gps/stream
  useEffect(() => {
    if (!allowed || typeof EventSource === 'undefined') return
    let stopped = false
    let es: EventSource | null = null
    let reconnectTimer: number | null = null

    const scheduleReconnect = () => {
      if (stopped) return
      setStreamStatus('reconnecting')
      if (reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null
          void connect()
        }, 3000)
      }
    }

    const connect = async () => {
      if (stopped) return
      setStreamStatus('connecting')
      let url: string
      try {
        url = await buildStreamUrl('/api/field-gps/stream')
      } catch {
        scheduleReconnect()
        return
      }
      if (stopped) return
      const next = new EventSource(url)
      es = next

      next.onopen = () => {
        setStreamStatus('live')
      }

      next.addEventListener('field_gps', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as any
          if (payload.type === 'session_stopped' || payload.type === 'session_expired') {
            setAgents(prev => prev.filter(a => a.user_id !== payload.user_id && a.field_session_id !== payload.field_session_id))
            return
          }
          if (payload.type === 'sos') {
            const latN = Number(payload.lat), lngN = Number(payload.lng)
            const coords = Number.isFinite(latN) && Number.isFinite(lngN) ? ` (${latN.toFixed(4)}, ${lngN.toFixed(4)})` : ''
            toast.error(`SOS EMERGENCY: ${payload.name || 'Field Agent'}${coords}`)
          } else if (payload.type === 'spoof') {
            toast.error(`Mock GPS blocked: ${payload.name || 'Field Agent'}`)
          }

          if (payload.user_id && Number.isFinite(Number(payload.lat)) && Number.isFinite(Number(payload.lng))) {
            if (!agentsRef.current.some(a => a.user_id === payload.user_id)) {
              void loadLiveAgents(true)
              return
            }
            setAgents(prev => {
              const idx = prev.findIndex(a => a.user_id === payload.user_id)
              if (idx === -1) return prev
              const updated = [...prev]
              updated[idx] = {
                ...updated[idx]!,
                lat: Number(payload.lat),
                lng: Number(payload.lng),
                accuracy_m: payload.accuracy_m ?? updated[idx]!.accuracy_m,
                speed_mps: payload.speed_mps ?? updated[idx]!.speed_mps,
                heading: payload.heading ?? updated[idx]!.heading,
                battery_pct: payload.battery_pct ?? updated[idx]!.battery_pct,
                purpose: payload.purpose ?? updated[idx]!.purpose,
                community: payload.community ?? updated[idx]!.community,
                is_flagged: payload.is_flagged !== undefined ? (payload.is_flagged ? 1 : 0) : updated[idx]!.is_flagged,
                flag_reason: payload.flag_reason !== undefined ? payload.flag_reason : updated[idx]!.flag_reason,
                session_status: payload.session_status ?? (payload.type === 'sos' ? 'SOS Emergency Active' : updated[idx]!.session_status),
                sos_triggered: payload.type === 'sos' ? 1 : updated[idx]!.sos_triggered,
                updated_at: payload.updated_at || new Date().toISOString(),
              }
              return updated
            })
          } else {
            void loadLiveAgents(true)
          }
        } catch {
          /* ignore malformed SSE payload */
        }
      })

      next.onerror = () => {
        if (es === next) {
          next.close()
          es = null
        }
        if (stopped) return
        scheduleReconnect()
      }
    }

    void connect()
    return () => {
      stopped = true
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      if (es) es.close()
    }
  }, [allowed, loadLiveAgents, toast])

  const openAgentChat = async (userId: number) => {
    setOpeningChatUserId(userId)
    try {
      const res = await post<{ id: number }>('/api/chat/threads', { user_ids: [userId] })
      navigate(res?.id ? `/chat?t=${res.id}` : '/chat')
    } catch {
      navigate('/chat')
    } finally {
      setOpeningChatUserId(null)
    }
  }

  const selectAgent = useCallback((agent: LiveAgentPin) => {
    setSelectedItem(null)
    setSelectedUserId(agent.user_id)
    if (agent.field_session_id) {
      void loadSessionTrail(agent.field_session_id, agent.user_name, agent.session_no || `Session #${agent.field_session_id}`)
    }
  }, [loadSessionTrail])

  const qLow = searchQ.trim().toLowerCase()
  const matchesQ = useCallback(
    (...fields: Array<unknown>) => {
      if (!qLow) return true
      return fields.some(f => String(f ?? '').toLowerCase().includes(qLow))
    },
    [qLow],
  )

  const markers = useMemo<LiveMapMarker[]>(() => {
    const out: LiveMapMarker[] = []

    if (layers.office && overview?.office) {
      out.push({
        id: 'office-hq',
        lat: overview.office.lat,
        lng: overview.office.lng,
        kind: 'office',
        badge: 'HQ',
        label: overview.office.name || 'SWK Properties HQ',
        sublabel: `Office Geofence (${overview.office.radius_m}m)`,
      })
    }

    if (layers.communities && Array.isArray(overview?.communities)) {
      for (const c of overview.communities) {
        if (!matchesQ(c.name, c.emirate, c.code)) continue
        out.push({
          id: `comm-${c.code || c.name}`,
          lat: c.lat,
          lng: c.lng,
          kind: 'community',
          badge: `${c.name}${c.units_count ? ` (${c.units_count})` : ''}`,
          label: `${c.name} · ${c.emirate}`,
          sublabel: `Avg AED ${Math.round(c.avg_price_sqft || 0).toLocaleString('en-US')}/sqft · ${c.gross_yield_pct || 0}% yield`,
          onClick: () => {
            setSelectedUserId(null)
            setSelectedItem({
              kind: 'community',
              title: c.name,
              subtitle: `${c.segment} Community · ${c.emirate}`,
              community: c.name,
              lat: c.lat,
              lng: c.lng,
              href: c.id ? `/e/communities/${c.id}` : undefined,
              meta: [
                { label: 'Avg Price / sq ft', value: c.avg_price_sqft ? `AED ${Math.round(c.avg_price_sqft).toLocaleString('en-US')}` : '—' },
                { label: 'Gross Yield', value: c.gross_yield_pct ? `${c.gross_yield_pct}%` : '—' },
                { label: 'SWK Projects', value: String(c.properties_count || 0) },
                { label: 'SWK Units', value: String(c.units_count || 0) },
              ],
            })
          },
        })
      }
    }

    if (layers.properties && Array.isArray(overview?.properties)) {
      for (const p of overview.properties) {
        if (!matchesQ(p.title, p.community, p.building_name, p.developer, p.property_no, p.status)) continue
        out.push({
          id: `prop-${p.id}`,
          lat: p.lat,
          lng: p.lng,
          kind: 'property',
          badge: p.total_units > 0 ? `${p.total_units}U` : 'PRJ',
          color: p.is_off_plan ? '#096ca3' : p.status === 'Available' ? '#2f5f8f' : '#64748b',
          label: p.title,
          sublabel: `${p.community} · ${p.status}${p.price ? ` · ${fmtAed(p.price)}` : ''}`,
          onClick: () => {
            setSelectedUserId(null)
            setSelectedItem({
              kind: 'property',
              title: p.title,
              subtitle: `${p.property_no || `Project #${p.id}`} · ${p.developer || p.property_type}`,
              status: p.status,
              community: p.community,
              lat: p.lat,
              lng: p.lng,
              href: `/e/properties/${p.id}`,
              meta: [
                { label: 'Price / Rent', value: p.price ? fmtAed(p.price) : fmtAed(p.rent_annual) },
                { label: 'Units', value: `${p.available_units || 0} avail / ${p.total_units || 0} total` },
                { label: 'Type', value: p.property_type || 'Property' },
                { label: 'Pin Precision', value: p.coord_source === 'exact' ? 'Exact Building GPS' : 'Community Area' },
              ],
            })
          },
        })
      }
    }

    if (layers.units && Array.isArray(overview?.units)) {
      for (const u of overview.units) {
        if (!matchesQ(u.unit_no, u.property_title, u.community, u.status, u.unit_type, u.agent_name)) continue
        const color =
          u.status === 'Available'
            ? '#047857'
            : u.status === 'Reserved' || u.status === 'Under Offer'
              ? '#d97706'
              : u.status === 'Under Maintenance'
                ? '#dc2626'
                : '#475569'
        out.push({
          id: `unit-${u.id}`,
          lat: u.lat,
          lng: u.lng,
          kind: 'unit',
          badge: String(u.unit_no || 'U').slice(0, 5),
          color,
          label: `Unit ${u.unit_no} · ${u.property_title}`,
          sublabel: `${u.status} · ${u.bedrooms ? `${u.bedrooms} BR` : u.unit_type} · ${u.sale_price ? fmtAed(u.sale_price) : fmtAed(u.rent_annual)}`,
          onClick: () => {
            setSelectedUserId(null)
            setSelectedItem({
              kind: 'unit',
              title: `Unit ${u.unit_no} · ${u.property_title}`,
              subtitle: `${u.unit_type} · ${u.community}`,
              status: u.status,
              community: u.community,
              lat: u.lat,
              lng: u.lng,
              href: `/e/units/${u.id}`,
              meta: [
                { label: 'Sale / Rent', value: u.sale_price ? fmtAed(u.sale_price) : fmtAed(u.rent_annual) },
                { label: 'Specs', value: `${u.bedrooms ?? '—'} BR · ${u.area_sqft ? `${Math.round(u.area_sqft)} sqft` : '—'}` },
                { label: 'Floor / View', value: [u.floor_no ? `Fl ${u.floor_no}` : null, u.view].filter(Boolean).join(' · ') || '—' },
                { label: 'Agent', value: u.agent_name || 'Unassigned' },
              ],
            })
          },
        })
      }
    }

    if (layers.fieldOps) {
      for (const v of overview?.viewings ?? []) {
        if (!matchesQ(v.viewing_no, v.property_title, v.community, v.agent_name, v.lead_name, v.status)) continue
        out.push({
          id: `vw-${v.id}`,
          lat: v.lat,
          lng: v.lng,
          kind: 'viewing',
          badge: 'VW',
          label: `${v.viewing_no} · ${v.property_title}`,
          sublabel: `${v.status} · ${fmtIsoStamp(v.scheduled_at)} · ${v.agent_name || ''}`,
          onClick: () => {
            setSelectedUserId(null)
            setSelectedItem({
              kind: 'viewing',
              title: `${v.viewing_no} · ${v.property_title}`,
              subtitle: `Property Viewing · ${v.community}`,
              status: v.status,
              community: v.community,
              lat: v.lat,
              lng: v.lng,
              href: `/e/viewings/${v.id}`,
              meta: [
                { label: 'Scheduled', value: fmtIsoStamp(v.scheduled_at) || '—' },
                { label: 'Agent', value: v.agent_name || '—' },
                { label: 'Client / Lead', value: v.lead_name || '—' },
                { label: 'GPS Check-In', value: fmtIsoStamp(v.checked_in_at) || 'Pending' },
              ],
            })
          },
        })
      }
      for (const pv of overview?.property_visits ?? []) {
        if (!matchesQ(pv.visit_no, pv.title, pv.community, pv.purpose, pv.conducted_by)) continue
        out.push({
          id: `pv-${pv.id}`,
          lat: pv.lat,
          lng: pv.lng,
          kind: 'visit',
          badge: 'PV',
          label: `${pv.visit_no} · ${pv.title}`,
          sublabel: `${pv.purpose} · ${pv.status}`,
          onClick: () => {
            setSelectedUserId(null)
            setSelectedItem({
              kind: 'visit',
              title: `${pv.visit_no} · ${pv.title}`,
              subtitle: `${pv.purpose} · ${pv.community}`,
              status: pv.status,
              community: pv.community,
              lat: pv.lat,
              lng: pv.lng,
              href: `/e/property_visits/${pv.id}`,
              meta: [
                { label: 'Purpose', value: pv.purpose },
                { label: 'Scheduled', value: fmtIsoStamp(pv.scheduled_at) || '—' },
                { label: 'Staff', value: pv.conducted_by || '—' },
                { label: 'Unit', value: pv.unit_no || 'Whole property' },
              ],
            })
          },
        })
      }
      for (const h of overview?.handovers ?? []) {
        if (!matchesQ(h.handover_no, h.unit_title, h.community, h.handover_type, h.inspector_name)) continue
        out.push({
          id: `hdo-${h.id}`,
          lat: h.lat,
          lng: h.lng,
          kind: 'handover',
          badge: 'HO',
          label: `${h.handover_no} · ${h.unit_title}`,
          sublabel: `${h.handover_type} · ${h.status}${h.open_snags ? ` · ${h.open_snags} open snags` : ''}`,
          onClick: () => {
            setSelectedUserId(null)
            setSelectedItem({
              kind: 'handover',
              title: `${h.handover_no} · ${h.unit_title}`,
              subtitle: `Property Handover · ${h.community}`,
              status: h.status,
              community: h.community,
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
          },
        })
      }
      for (const ins of overview?.inspections ?? []) {
        if (!matchesQ(ins.inspection_no, ins.unit_title, ins.community, ins.inspection_type)) continue
        out.push({
          id: `ins-${ins.id}`,
          lat: ins.lat,
          lng: ins.lng,
          kind: 'inspection',
          badge: 'IN',
          label: `${ins.inspection_no} · ${ins.unit_title}`,
          sublabel: `${ins.inspection_type} · ${ins.status}`,
          onClick: () => {
            setSelectedUserId(null)
            setSelectedItem({
              kind: 'inspection',
              title: `${ins.inspection_no} · ${ins.unit_title}`,
              subtitle: `Unit Inspection · ${ins.community}`,
              status: ins.status,
              community: ins.community,
              lat: ins.lat,
              lng: ins.lng,
              href: `/inspect/${ins.id}`,
              meta: [
                { label: 'Type', value: ins.inspection_type },
                { label: 'Scheduled', value: fmtIsoStamp(ins.scheduled_at) || '—' },
                { label: 'Inspector', value: ins.inspector_name || '—' },
                { label: 'Status', value: ins.status },
              ],
            })
          },
        })
      }
      for (const m of overview?.maintenance ?? []) {
        if (!matchesQ(m.request_no, m.unit_title, m.community, m.category, m.priority)) continue
        out.push({
          id: `mnt-${m.id}`,
          lat: m.lat,
          lng: m.lng,
          kind: 'maintenance',
          badge: 'MN',
          label: `${m.request_no} · ${m.category}`,
          sublabel: `${m.unit_title} · ${m.priority} · ${m.status}`,
          onClick: () => {
            setSelectedUserId(null)
            setSelectedItem({
              kind: 'maintenance',
              title: `${m.request_no} · ${m.category} (${m.priority})`,
              subtitle: `${m.unit_title} · ${m.community}`,
              status: m.status,
              community: m.community,
              lat: m.lat,
              lng: m.lng,
              href: `/e/maintenance/${m.id}`,
              meta: [
                { label: 'Category', value: m.category },
                { label: 'Priority', value: m.priority },
                { label: 'Status', value: m.status },
                { label: 'Summary', value: m.description || '—' },
              ],
            })
          },
        })
      }
    }

    if (layers.forensic && Array.isArray(overview?.forensic_reports)) {
      for (const r of overview.forensic_reports) {
        if (!matchesQ(r.report_no, r.building_or_project, r.community, r.unit_no, r.submitted_by_name, r.met_person_name)) continue
        const color =
          r.verification_status === 'Verified'
            ? '#166534'
            : r.verification_status === 'Flagged' || r.verification_status === 'Rejected'
              ? '#be123c'
              : '#b45309'
        out.push({
          id: `ffr-${r.id}`,
          lat: r.lat,
          lng: r.lng,
          kind: 'forensic',
          badge: 'FR',
          color,
          label: `${r.report_no} · ${r.building_or_project || r.community}${r.unit_no ? ` #${r.unit_no}` : ''}`,
          sublabel: `${r.report_type} · ${r.outcome} · ${r.verification_status} (${r.submitted_by_name})`,
          onClick: () => {
            setSelectedUserId(null)
            setSelectedItem({
              kind: 'forensic',
              title: `${r.report_no} · ${r.building_or_project || r.community}${r.unit_no ? ` · Unit ${r.unit_no}` : ''}`,
              subtitle: `${r.report_type} by ${r.submitted_by_name} on ${r.visit_date}`,
              status: `${r.verification_status} · ${r.outcome}`,
              community: r.community,
              lat: r.lat,
              lng: r.lng,
              href: '/shabibs-corner?tab=visits',
              meta: [
                { label: 'Met Person', value: [r.met_person_name, r.met_person_role].filter(Boolean).join(' · ') || '—' },
                { label: 'Ask → Final', value: `${fmtAed(r.asking_price_aed)} → ${fmtAed(r.final_price_aed)}` },
                { label: 'Yearly Rent', value: fmtAed(r.yearly_rent_aed) },
                { label: 'Evidence Photos', value: `${r.photos_count || 0} photo(s)` },
              ],
            })
          },
        })
      }
    }

    if (layers.agents) {
      for (const agent of agents) {
        if (!Number.isFinite(agent.lat) || !Number.isFinite(agent.lng)) continue
        if (!matchesQ(agent.user_name, agent.community, agent.assigned_location, agent.purpose, agent.session_no)) continue
        const isSos = agent.session_status === 'SOS Emergency Active' || Boolean(agent.sos_triggered)
        const isFlagged = Boolean(agent.is_flagged)
        const quiet = quietPhone(agent.updated_at, agent.app_build, now)
        out.push({
          id: `agent-${agent.user_id}`,
          lat: agent.lat,
          lng: agent.lng,
          kind: isSos ? 'sos' : isFlagged ? 'flagged' : 'agent',
          badge: initialsOf(agent.user_name || 'Agent'),
          color: quiet && !isSos && !isFlagged ? '#64748b' : undefined,
          label: `${agent.user_name} · ${agent.community || agent.assigned_location || 'Dubai'}`,
          sublabel: `${agent.purpose || 'Field Duty'} · ${quiet ? `sent nothing for ${quiet.since}, last place at ` : ''}${fmtDubaiTime(agent.updated_at)}`,
          selected: agent.user_id === selectedUserId,
          onClick: () => selectAgent(agent),
        })
      }
    }

    return out
  }, [layers, overview, agents, selectedUserId, matchesQ, selectAgent, now])

  const polylines = useMemo<LiveMapPolyline[]>(() => {
    const out: LiveMapPolyline[] = []
    if (activeTrail && activeTrail.points.length > 1) {
      out.push({
        id: `trail-${activeTrail.sessionId}`,
        points: activeTrail.points.map(p => [p.lat, p.lng]),
        color: '#047857',
        weight: 4,
        opacity: 0.9,
      })
    }
    if (selectedAgent) {
      const target = parseCoordPair(selectedAgent.property_lat, selectedAgent.property_lng)
      if (target && Number.isFinite(selectedAgent.lat) && Number.isFinite(selectedAgent.lng)) {
        out.push({
          id: `agent-target-${selectedAgent.user_id}`,
          points: [[selectedAgent.lat, selectedAgent.lng], [target.lat, target.lng]],
          color: '#ea580c',
          weight: 3,
          dashArray: '8 6',
          opacity: 0.85,
        })
      }
    }
    return out
  }, [activeTrail, selectedAgent])

  const circles = useMemo<LiveMapCircle[]>(() => {
    const out: LiveMapCircle[] = []
    if (layers.office && overview?.office) {
      out.push({
        id: 'office-geofence',
        lat: overview.office.lat,
        lng: overview.office.lng,
        radiusM: overview.office.radius_m || 250,
        color: '#2f5f8f',
        fillColor: '#58bbf0',
        fillOpacity: 0.12,
        label: `${overview.office.name} (${overview.office.radius_m}m geofence)`,
      })
    }
    if (selectedAgent && Number.isFinite(selectedAgent.accuracy_m) && (selectedAgent.accuracy_m ?? 0) > 0) {
      out.push({
        id: `acc-${selectedAgent.user_id}`,
        lat: selectedAgent.lat,
        lng: selectedAgent.lng,
        radiusM: Math.min(300, Number(selectedAgent.accuracy_m)),
        color: '#047857',
        fillOpacity: 0.08,
      })
    }
    return out
  }, [layers.office, overview?.office, selectedAgent])

  if (metaLoading || loading) return <Loading label="Loading Leadership Field Live Map…" />
  if (!allowed) {
    return (
      <ErrorBox
        error={new Error('Live Field GPS Map is restricted exclusively to authorized Leadership (Owner, System Admin, and Operations Manager).')}
      />
    )
  }
  if (error) return <ErrorBox error={new Error(error)} onRetry={() => void loadLiveAgents(false)} />

  const sosCount = agents.filter(a => a.session_status === 'SOS Emergency Active' || a.sos_triggered).length
  const flaggedCount = agents.filter(a => Boolean(a.is_flagged)).length
  const quietCount = agents.filter(a => quietPhone(a.updated_at, a.app_build, now)).length
  const selectedQuiet = selectedAgent ? quietPhone(selectedAgent.updated_at, selectedAgent.app_build, now) : null
  const fieldOpsCount =
    (overview?.viewings?.length ?? 0) +
    (overview?.property_visits?.length ?? 0) +
    (overview?.handovers?.length ?? 0) +
    (overview?.inspections?.length ?? 0) +
    (overview?.maintenance?.length ?? 0)

  const toggleLayer = (key: keyof typeof layers) => setLayers(l => ({ ...l, [key]: !l[key] }))

  const selectedTarget = selectedAgent ? parseCoordPair(selectedAgent.property_lat, selectedAgent.property_lng) : null
  const distanceToTarget =
    selectedAgent && selectedTarget ? haversineMeters(selectedAgent.lat, selectedAgent.lng, selectedTarget.lat, selectedTarget.lng) : null

  return (
    <div className="space-y-6 pb-10">
      <ModuleHeader
        title="Team on the map"
        subtitle="Live field staff, SOS alerts, properties, units, viewings, handovers, and site visits across UAE. Every live team access is recorded."
        icon={<MapPinned size={22} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={streamStatus === 'live' ? 'oasis' : 'champ'}>
              {streamStatus === 'live' ? 'SSE LIVE' : streamStatus === 'connecting' ? 'CONNECTING' : 'RECONNECTING'}
            </Pill>
            <Link to="/live-map" className="btn outline text-xs gap-1.5 no-underline">
              <Building2 size={13} /> Full Field &amp; Units Map
            </Link>
            <button type="button" className="btn outline text-xs gap-1.5" onClick={() => void loadLiveAgents(true)}>
              <RefreshCw size={13} /> Refresh
            </button>
            <Link to="/e/location_access_logs" className="btn outline text-xs gap-1.5 no-underline">
              <Eye size={13} /> Privacy Audit Logs
            </Link>
          </div>
        }
      />

      {sosCount > 0 && (
        <div role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-rose-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <ShieldAlert size={18} className="text-rose-600 shrink-0" />
            {sosCount} SOS Emergency Alert{sosCount > 1 ? 's' : ''} Active — Click the red SOS marker to view exact coordinates and contact the agent immediately.
          </div>
          <Pill tone="dune">URGENT SOS</Pill>
        </div>
      )}

      {/* Layer Controls & Search */}
      <div className="swk-card p-3.5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[210px] flex-1 sm:max-w-[280px]">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            className="input h-8 pl-8 text-xs w-full"
            placeholder="Filter staff, unit, project, community…"
            aria-label="Filter live map pins"
            value={searchQ}
            onChange={e => setSearchQ(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Map data layers">
          {(
            [
              ['agents', `Field Staff (${agents.length})`, '#047857'],
              ['properties', `Projects (${overview?.properties?.length ?? 0})`, '#2f5f8f'],
              ['units', `Units (${overview?.units?.length ?? 0})`, '#096ca3'],
              ['fieldOps', `Viewings & Visits (${fieldOpsCount})`, '#7c3aed'],
              ['forensic', `Forensic Reports (${overview?.forensic_reports?.length ?? 0})`, '#166534'],
              ['office', 'HQ Geofence', '#112332'],
              ['communities', `UAE Communities (${overview?.communities?.length ?? 0})`, '#334155'],
            ] as const
          ).map(([k, label, dot]) => (
            <button
              key={k}
              type="button"
              aria-pressed={layers[k]}
              onClick={() => toggleLayer(k)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition ${
                layers[k]
                  ? 'border-[#2f5f8f]/40 bg-[#2f5f8f] text-white'
                  : 'border-line bg-card text-muted hover:text-ink'
              }`}
            >
              <span className="h-2 w-2 rounded-full shrink-0" style={{ background: layers[k] ? '#fff' : dot }} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Map + Selected Agent / Item Drawer */}
        <div className="lg:col-span-8 space-y-4">
          <section className="swk-card overflow-hidden relative">
            <div className="px-5 py-3 border-b border-line flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-ink flex items-center gap-1.5">
                  <Users size={14} /> {agents.length} Active on Field Duty
                </span>
                <span className="text-muted">· {markers.length} live pin{markers.length === 1 ? '' : 's'} shown</span>
                {flaggedCount > 0 && (
                  <span className="text-amber-700 font-semibold flex items-center gap-1">
                    <AlertTriangle size={13} /> {flaggedCount} Flagged
                  </span>
                )}
                {quietCount > 0 && (
                  <span className="text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1">
                    <WifiOff size={13} /> {quietCount} not sending
                  </span>
                )}
              </div>
              {activeTrail && (
                <div className="flex items-center gap-2 text-[#047857] dark:text-[#34d399] font-semibold">
                  <Route size={13} />
                  <span>
                    {activeTrail.agentName} ({activeTrail.sessionNo}) · {activeTrail.points.length} pts · {(activeTrail.totalDistanceM / 1000).toFixed(2)} km
                  </span>
                  <button
                    type="button"
                    className="text-muted hover:text-ink bg-transparent border-0 cursor-pointer p-0.5"
                    aria-label="Clear trail"
                    onClick={() => setActiveTrail(null)}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
            <LiveMap
              center={selectedAgent ? [selectedAgent.lat, selectedAgent.lng] : home?.center ?? DUBAI_CENTER}
              zoom={selectedAgent ? 14 : home?.zoom ?? 11}
              heightClass="h-[500px]"
              defaultStyle="street"
              markers={markers}
              polylines={polylines}
              circles={circles}
              fitKey={fitTick > 0 ? `fit-${fitTick}` : undefined}
              ariaLabel="Leadership live field staff, units, and site visits map"
            />
          </section>

          {/* Selected Agent Drawer */}
          {selectedAgent && (
            <section className="swk-card p-5 space-y-4 border-l-4 border-l-[#0e9f6e]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-ink m-0">{selectedAgent.user_name}</h2>
                    <Pill tone={selectedAgent.session_status === 'SOS Emergency Active' || selectedAgent.sos_triggered ? 'dune' : selectedAgent.is_flagged ? 'champ' : 'oasis'}>
                      {selectedAgent.session_status || 'Active (On Duty)'}
                    </Pill>
                  </div>
                  <div className="text-xs text-muted mt-0.5">
                    {selectedAgent.emp_no || 'Staff'} · {selectedAgent.designation || selectedAgent.user_email} · {selectedAgent.session_no || 'Field Session'} · {selectedAgent.app_build ? `App build ${selectedAgent.app_build}` : 'No app build seen'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={openingChatUserId === selectedAgent.user_id}
                    onClick={() => void openAgentChat(selectedAgent.user_id)}
                    className="btn green text-xs gap-1.5"
                  >
                    {openingChatUserId === selectedAgent.user_id ? <Loader2 size={13} className="animate-spin" /> : <MessagesSquare size={14} />}
                    Message on Inside
                  </button>
                  <Link to="/phone" className="btn outline text-xs gap-1.5 no-underline">
                    <PhoneCall size={14} /> Call via SIP
                  </Link>
                  <a
                    href={googleMapsNavUrl(selectedAgent.lat, selectedAgent.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn outline text-xs gap-1 no-underline"
                  >
                    Directions <ExternalLink size={12} />
                  </a>
                  <button
                    type="button"
                    aria-label="Close agent drawer"
                    className="btn ghost sm"
                    onClick={() => setSelectedUserId(null)}
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              {Boolean(selectedAgent.is_flagged) && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 flex items-center gap-2 font-medium">
                  <AlertTriangle size={15} className="text-rose-600 shrink-0" />
                  <span>Warning: {selectedAgent.flag_reason || 'Anomaly flagged for review'}</span>
                </div>
              )}

              {selectedQuiet && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200 flex items-start gap-2 font-medium">
                  <WifiOff size={15} className="shrink-0 mt-px" />
                  <span>This phone sent nothing for {selectedQuiet.since}. The map shows the last place. {selectedQuiet.why}</span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-soft p-3">
                  <div className="text-muted flex items-center gap-1"><MapPin size={12} /> Purpose / Site</div>
                  <div className="font-semibold text-ink mt-1 truncate">
                    {[selectedAgent.purpose, selectedAgent.community || selectedAgent.assigned_location].filter(Boolean).join(' · ') || 'Field Duty'}
                  </div>
                </div>
                <div className="rounded-xl bg-soft p-3">
                  <div className="text-muted flex items-center gap-1"><Battery size={12} /> Battery</div>
                  <div className="font-semibold text-ink mt-1">
                    {selectedAgent.battery_pct !== null && selectedAgent.battery_pct !== undefined ? `${selectedAgent.battery_pct}%` : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-soft p-3">
                  <div className="text-muted flex items-center gap-1"><Navigation size={12} /> Speed &amp; Accuracy</div>
                  <div className="font-semibold text-ink mt-1">
                    {selectedAgent.speed_mps !== null && selectedAgent.speed_mps !== undefined
                      ? `${(selectedAgent.speed_mps * 3.6).toFixed(1)} km/h`
                      : '0.0 km/h'} · ±{Math.round(selectedAgent.accuracy_m ?? 0)}m
                  </div>
                </div>
                <div className="rounded-xl bg-soft p-3">
                  <div className="text-muted flex items-center gap-1"><Clock size={12} /> Last Ping</div>
                  <div className="font-semibold text-ink mt-1">{fmtDubaiTime(selectedAgent.updated_at)}</div>
                </div>
              </div>

              {selectedAgent.property_title && (
                <div className="rounded-xl border border-[#2f5f8f]/25 bg-soft/60 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Target Project: <b className="text-ink">{selectedAgent.property_title}</b>
                    {distanceToTarget !== null && <span className="ml-2 text-[#096ca3] font-semibold">({formatDistance(distanceToTarget)} away)</span>}
                  </span>
                  {selectedAgent.property_id && (
                    <Link to={`/e/properties/${selectedAgent.property_id}`} className="font-semibold text-[#096ca3] inline-flex items-center gap-1 no-underline hover:underline">
                      Open Project <ArrowUpRight size={12} />
                    </Link>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                <span className="font-mono text-muted">
                  Coordinates: {Number(selectedAgent.lat).toFixed(5)}, {Number(selectedAgent.lng).toFixed(5)}
                </span>
                {selectedAgent.field_session_id && (
                  <button
                    type="button"
                    disabled={trailLoading}
                    onClick={() =>
                      void loadSessionTrail(
                        selectedAgent.field_session_id!,
                        selectedAgent.user_name,
                        selectedAgent.session_no || `Session #${selectedAgent.field_session_id}`,
                      )
                    }
                    className="btn sm outline gap-1.5"
                  >
                    {trailLoading ? <Loader2 size={13} className="animate-spin" /> : <Route size={13} />}
                    Reload Route Polyline
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Selected Property / Unit / Viewing / Visit Inspector */}
          {selectedItem && (
            <section className="swk-card p-5 space-y-3 border-l-4 border-l-[#2f5f8f]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-ink m-0">{selectedItem.title}</h2>
                    {selectedItem.status && <Pill tone="oasis">{selectedItem.status}</Pill>}
                  </div>
                  <div className="text-xs text-muted mt-0.5">{selectedItem.subtitle}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedItem.href && (
                    <Link to={selectedItem.href} className="btn green text-xs gap-1 no-underline">
                      Open Record <ArrowUpRight size={13} />
                    </Link>
                  )}
                  <a
                    href={googleMapsNavUrl(selectedItem.lat, selectedItem.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn outline text-xs gap-1 no-underline"
                  >
                    Google Maps <ExternalLink size={12} />
                  </a>
                  <a
                    href={wazeNavUrl(selectedItem.lat, selectedItem.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn outline text-xs gap-1 no-underline"
                  >
                    Waze <ExternalLink size={12} />
                  </a>
                  <button type="button" aria-label="Close details" className="btn ghost sm" onClick={() => setSelectedItem(null)}>
                    <X size={15} />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                {selectedItem.meta.map(m => (
                  <div key={m.label} className="rounded-xl bg-soft p-2.5">
                    <div className="text-[10.5px] text-muted">{m.label}</div>
                    <div className="font-bold text-ink mt-0.5 truncate">{m.value}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right column: Active Field Agents, Field Snapshot & Historical Session Audit */}
        <div className="lg:col-span-4 space-y-4">
          <section className="swk-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-ink m-0">Active Field Staff ({agents.length})</h2>
              <ShieldCheck size={15} className="text-[#047857] dark:text-[#34d399]" />
            </div>

            {agents.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted">
                No field staff are currently on active GPS duty.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
                {agents.map(agent => {
                  const isSos = agent.session_status === 'SOS Emergency Active' || Boolean(agent.sos_triggered)
                  const isSel = agent.user_id === selectedUserId
                  const quiet = quietPhone(agent.updated_at, agent.app_build, now)
                  return (
                    <button
                      key={agent.user_id}
                      type="button"
                      onClick={() => selectAgent(agent)}
                      className={`w-full text-left rounded-xl border p-3 cursor-pointer transition ${
                        isSel
                          ? 'border-[#0e9f6e] bg-[#f4fbf8] dark:bg-emerald-950/30'
                          : isSos
                            ? 'border-rose-300 bg-rose-50/70 dark:bg-rose-950/30'
                            : 'border-line bg-card hover:border-[#0e9f6e]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-ink truncate">{agent.user_name}</span>
                        <Pill tone={isSos ? 'dune' : agent.is_flagged ? 'champ' : quiet ? 'grey' : 'oasis'}>
                          {isSos ? 'SOS' : agent.is_flagged ? 'FLAGGED' : quiet ? 'NOT SENDING' : 'ON DUTY'}
                        </Pill>
                      </div>
                      <div className="text-xs text-muted mt-1 truncate">
                        {[agent.purpose, agent.community || agent.assigned_location].filter(Boolean).join(' · ') || 'Dubai Field Duty'}
                      </div>
                      {quiet && (
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          <WifiOff size={12} className="shrink-0" /> Sent nothing for {quiet.since}
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
                        <span>±{Math.round(agent.accuracy_m ?? 0)}m · {agent.battery_pct !== null && agent.battery_pct !== undefined ? `${agent.battery_pct}% bat` : 'bat n/a'} · {agent.app_build ? `build ${agent.app_build}` : 'no app build'}</span>
                        <span>{fmtDubaiTime(agent.updated_at)}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          {/* Live Units & Field Operations Counters */}
          <section className="swk-card p-4 grid grid-cols-2 gap-2.5 text-xs">
            <Link to="/e/properties" className="rounded-xl border border-line bg-soft/50 p-3 no-underline hover:border-[#2f5f8f]/50 transition">
              <div className="text-muted flex items-center gap-1"><Building2 size={12} /> Projects Mapped</div>
              <div className="text-lg font-bold text-ink mt-0.5">{overview?.properties?.length ?? 0}</div>
            </Link>
            <Link to="/e/units" className="rounded-xl border border-line bg-soft/50 p-3 no-underline hover:border-[#2f5f8f]/50 transition">
              <div className="text-muted flex items-center gap-1"><Home size={12} /> Units Mapped</div>
              <div className="text-lg font-bold text-ink mt-0.5">{overview?.units?.length ?? 0}</div>
            </Link>
            <Link to="/e/viewings" className="rounded-xl border border-line bg-soft/50 p-3 no-underline hover:border-[#2f5f8f]/50 transition">
              <div className="text-muted flex items-center gap-1"><Calendar size={12} /> Viewings</div>
              <div className="text-lg font-bold text-ink mt-0.5">{overview?.viewings?.length ?? 0}</div>
            </Link>
            <Link to="/e/handovers" className="rounded-xl border border-line bg-soft/50 p-3 no-underline hover:border-[#2f5f8f]/50 transition">
              <div className="text-muted flex items-center gap-1"><MapPin size={12} /> Handovers &amp; Visits</div>
              <div className="text-lg font-bold text-ink mt-0.5">
                {(overview?.handovers?.length ?? 0) + (overview?.property_visits?.length ?? 0) + (overview?.inspections?.length ?? 0)}
              </div>
            </Link>
          </section>

          <section className="swk-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-ink m-0 flex items-center gap-1.5">
                <History size={15} /> Recent Closed Visits
              </h2>
              <span className="text-[11px] text-muted">Audit reason gated</span>
            </div>
            {recentClosed.length === 0 ? (
              <div className="text-xs text-muted py-4 text-center">No closed field visits recorded yet.</div>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1 text-xs">
                {recentClosed.map(s => (
                  <div key={s.id} className="rounded-xl border border-line p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">{s.employee_name || `Emp #${s.employee_id}`} · {s.session_no}</div>
                      <div className="text-[11px] text-muted truncate">{s.duty_date} · {s.status} · {s.assigned_location}</div>
                    </div>
                    <button
                      type="button"
                      className="btn sm outline shrink-0"
                      onClick={() => void loadSessionTrail(s.id, s.employee_name || `Session ${s.session_no}`, s.session_no)}
                    >
                      Trail
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
