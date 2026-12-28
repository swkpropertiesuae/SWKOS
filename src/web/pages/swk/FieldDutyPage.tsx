import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CustomSelect } from '../../components/CustomSelect'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Battery,
  Building2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  MapPinned,
  Navigation,
  Play,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { DUBAI_CENTER, formatDistance, googleMapsNavUrl, haversineMeters, parseCoordPair, wazeNavUrl } from '@shared/geo'
import { get, post } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { getVerifiedDeviceFix, isNativeMobile, onNativeDutyEnded, startNativeFieldDuty, stopNativeFieldDuty } from '../../lib/mobileBridge'
import { useToast } from '../../lib/toast'
import { ModuleHeader, Pill } from '../../swk/ui'
import { ErrorBox, Loading, Modal } from '../../ui/kit'
import { SiteNocs } from './NocsPage'
import { StaffFieldForensicsPanel } from '../../components/shabib/StaffFieldForensicsPanel'
import { LiveMap, type LiveMapCircle, type LiveMapMarker, type LiveMapPolyline } from '../../components/LiveMap'
import { momentOf } from '@shared/dates'
import { fmtIsoStamp } from '../../lib/format'

const PURPOSES = ['Viewing', 'Snagging', 'Developer Visit', 'Key Handover', 'DLD Trustee', 'Unit Inspection', 'Maintenance Check'] as const

const DUBAI_COMMUNITIES = [
  'Dubai Marina',
  'Downtown Dubai',
  'Palm Jumeirah',
  'Business Bay',
  'Dubai Hills Estate',
  'Dubai Creek Harbour',
  'Jumeirah Village Circle',
  'Jumeirah Lakes Towers (JLT)',
  'Arabian Ranches',
  'DIFC',
  'MBR City & Sobha Hartland',
  'Emaar Beachfront',
  'Dubai South & Expo City',
  'DAMAC Hills & DAMAC Lagoons',
  'Al Furjan',
  'Arjan & Miracle Garden',
  'Bluewaters Island',
  'Other / Custom',
] as const

interface TrailPoint {
  lat: number
  lng: number
  accuracy_m: number | null
  speed_mps: number | null
  heading: number | null
  battery_pct: number | null
  recorded_at: string
}

interface QueuedPing {
  field_session_id: number
  lat: number
  lng: number
  accuracy_m: number
  speed_mps: number | null
  heading: number | null
  battery_pct: number | null
  is_mock: boolean
  recorded_at: string
  idempotency_key: string
  offline_replay?: boolean
}

interface MySessionResponse {
  session: any | null
  /** The running session is the field day itself: live location since the field sign-in, no visit yet. */
  on_duty?: boolean
  latest_today_session: any | null
  live_location: any | null
  target_property?: { id: number; title: string; community: string | null; lat: number | null; lng: number | null } | null
  points: TrailPoint[]
  batches_count: number
  config: {
    max_accuracy_m: number
    auto_stop_hour_dubai: number
    retention_days: number
  }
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

function makePingKey(userId: number): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 12)
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  return `fgps-${userId}-${Date.now()}-${rand}`
}

function readQueue(storageKey: string): QueuedPing[] {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const cutoff = Date.now() - 86_400_000
    const fresh = parsed.filter((p: any) => {
      const ts = Date.parse(String(p?.recorded_at ?? ''))
      return Number.isFinite(ts) && ts >= cutoff
    })
    if (fresh.length !== parsed.length) writeQueue(storageKey, fresh)
    return fresh
  } catch {
    return []
  }
}

function writeQueue(storageKey: string, items: QueuedPing[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(items.slice(-250)))
  } catch {
    /* ignore storage quota errors */
  }
}

function currentDevicePosition(timeoutMs = 8000): Promise<{
  lat: number
  lng: number
  accuracy_m: number
  speed_mps: number | null
  heading: number | null
  recorded_at: string
  is_mock?: boolean
} | null> {
  return getVerifiedDeviceFix(timeoutMs)
}

export default function FieldDutyPage() {
  const { me } = useMeta()
  const toast = useToast()
  const [sp] = useSearchParams()

  const storageKey = me?.id ? `swk.field_gps.queue.${me.id}` : 'swk.field_gps.queue.anon'

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [data, setData] = useState<MySessionResponse | null>(null)
  const [mapOverview, setMapOverview] = useState<any | null>(null)

  const [purpose, setPurpose] = useState<(typeof PURPOSES)[number]>('Viewing')
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>(() => sp.get('property_id') || '')
  const [selectedViewingId, setSelectedViewingId] = useState<string>(() => sp.get('viewing_id') || '')
  const [communityChoice, setCommunityChoice] = useState<string>('Dubai Marina')
  const [customCommunity, setCustomCommunity] = useState('')
  const [appointmentRef, setAppointmentRef] = useState('')

  const [showUnitsLayer, setShowUnitsLayer] = useState(true)
  const [showFieldOpsLayer, setShowFieldOpsLayer] = useState(true)
  const [showOfficeLayer, setShowOfficeLayer] = useState(true)

  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true)
  const [batteryPct, setBatteryPct] = useState<number | null>(null)
  const batteryPctRef = useRef<number | null>(null)
  batteryPctRef.current = batteryPct
  const [queuedCount, setQueuedCount] = useState(0)
  const [latestFix, setLatestFix] = useState<{
    lat: number
    lng: number
    accuracy_m: number
    speed_mps: number | null
    recorded_at: string
  } | null>(null)
  const [gpsError, setGpsError] = useState('')
  const [spoofWarning, setSpoofWarning] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [nativeDutyState, setNativeDutyState] = useState<'idle' | 'starting' | 'active' | 'fallback'>('idle')

  const [sosModalOpen, setSosModalOpen] = useState(false)
  const [sosReason, setSosReason] = useState('')
  const [sosBusy, setSosBusy] = useState(false)

  const flushingRef = useRef(false)
  const sessionIdRef = useRef<number | null>(null)
  const lastFixTimestampRef = useRef<number>(0)
  const lastQueuedRef = useRef<{ lat: number; lng: number; queuedAtMs: number } | null>(null)

  const activeSession = data?.session ?? null
  const onDuty = Boolean(activeSession && data?.on_duty)
  sessionIdRef.current = activeSession?.id ?? null

  const loadSession = useCallback(async () => {
    try {
      const [res, ov] = await Promise.all([
        get<MySessionResponse>('/api/field-gps/my-session'),
        get<any>('/api/maps/overview').catch(() => null),
      ])
      setData(res)
      if (ov) setMapOverview(ov)
      setError('')
      if (res.live_location) {
        setLatestFix({
          lat: Number(res.live_location.lat),
          lng: Number(res.live_location.lng),
          accuracy_m: Number(res.live_location.accuracy_m ?? 0),
          speed_mps: res.live_location.speed_mps ?? null,
          recorded_at: res.live_location.updated_at,
        })
        if (res.live_location.is_flagged && res.live_location.flag_reason) {
          setSpoofWarning(String(res.live_location.flag_reason))
        }
      }
    } catch (e: any) {
      setError(e?.message || 'Unable to load field duty state')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSession()
  }, [loadSession])

  // Auto-sync community when a property preset is selected
  useEffect(() => {
    if (!selectedPropertyId || !mapOverview?.properties) return
    const prop = mapOverview.properties.find((p: any) => String(p.id) === String(selectedPropertyId))
    if (!prop?.community) return
    const match = DUBAI_COMMUNITIES.find(c => c.toLowerCase() === String(prop.community).toLowerCase())
    if (match) {
      setCommunityChoice(match)
    } else {
      setCommunityChoice('Other / Custom')
      setCustomCommunity(String(prop.title || prop.community))
    }
  }, [selectedPropertyId, mapOverview?.properties])

  // Battery & online status listeners
  useEffect(() => {
    setQueuedCount(readQueue(storageKey).length)
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    let cancelled = false
    const navAny = navigator as any
    if (typeof navAny?.getBattery === 'function') {
      navAny
        .getBattery()
        .then((bat: any) => {
          if (!cancelled && bat && Number.isFinite(bat.level)) {
            setBatteryPct(Math.round(bat.level * 100))
          }
        })
        .catch(() => {})
    }

    return () => {
      cancelled = true
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [storageKey])

  const flushQueue = useCallback(
    async (isReplay = false) => {
      if (flushingRef.current) return
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      const queue = readQueue(storageKey)
      if (!queue.length) return

      const sid = sessionIdRef.current
      const targetSid = sid ?? queue[0]!.field_session_id
      const batch = queue.filter(p => p.field_session_id === targetSid).slice(0, 50)
      if (!batch.length) return

      flushingRef.current = true
      setSyncing(true)
      try {
        const netAny = navigator as any
        const networkType = String(netAny?.connection?.effectiveType || (navigator.onLine ? 'online' : 'offline'))
        const res = await post<{ ok: boolean; accepted: number; flags?: string[] }>('/api/field-gps/pings', {
          field_session_id: batch[0]!.field_session_id,
          network_type: networkType,
          points: batch.map(p => ({
            ...p,
            offline_replay: isReplay || Boolean(p.offline_replay),
          })),
        })
        const syncedKeys = new Set(batch.map(p => p.idempotency_key))
        const remaining = readQueue(storageKey).filter(p => !syncedKeys.has(p.idempotency_key))
        writeQueue(storageKey, remaining)
        setQueuedCount(remaining.length)
        if (res.flags?.length) {
          setSpoofWarning(res.flags.join('; '))
        }
        await loadSession()
      } catch (err: any) {
        const status = Number(err?.status ?? 0)
        if (status === 422) {
          setSpoofWarning(err?.message || 'Mock GPS detected — telemetry rejected')
          toast.error(err?.message || 'Mock GPS detected')
          const failedKeys = new Set(batch.map(p => p.idempotency_key))
          const remaining = readQueue(storageKey).filter(p => !failedKeys.has(p.idempotency_key))
          writeQueue(storageKey, remaining)
          setQueuedCount(remaining.length)
        } else if (status === 400) {
          const failedKeys = new Set(batch.map(p => p.idempotency_key))
          const remaining = readQueue(storageKey).filter(p => !failedKeys.has(p.idempotency_key))
          writeQueue(storageKey, remaining)
          setQueuedCount(remaining.length)
          if (err?.message) setGpsError(err.message)
        } else {
          const updated = readQueue(storageKey).map(p => ({ ...p, offline_replay: true }))
          writeQueue(storageKey, updated)
          setQueuedCount(updated.length)
        }
      } finally {
        flushingRef.current = false
        setSyncing(false)
      }
    },
    [loadSession, storageKey, toast],
  )

  useEffect(() => {
    const offEnded = onNativeDutyEnded(() => {
      setNativeDutyState('idle')
      void loadSession()
    })
    return offEnded
  }, [loadSession])

  useEffect(() => {
    if (!activeSession?.id) {
      setNativeDutyState('idle')
      void stopNativeFieldDuty()
      return
    }
    if (!isNativeMobile()) {
      setNativeDutyState('fallback')
      return
    }
    let cancelled = false
    setNativeDutyState('starting')
    void startNativeFieldDuty({
      sessionId: activeSession.id,
      assignedLocation: String(activeSession.assigned_location || 'SWK Field Duty'),
    }).then(started => {
      if (!cancelled) {
        setNativeDutyState(started ? 'active' : 'fallback')
      }
    })
    return () => {
      cancelled = true
    }
  }, [activeSession?.id, activeSession?.assigned_location])

  useEffect(() => {
    if (!activeSession || !me?.id) return
    if (isNativeMobile()) {
      if (nativeDutyState === 'idle' || nativeDutyState === 'starting') return
      if (nativeDutyState === 'active') {
        const refreshTimer = window.setInterval(() => {
          void loadSession()
        }, 20_000)
        return () => window.clearInterval(refreshTimer)
      }
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Geolocation API is not supported on this device/browser.')
      return
    }

    setGpsError('')
    lastFixTimestampRef.current = 0
    lastQueuedRef.current = null
    let watchId: number | null = null

    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          setGpsError('')
          const nowMs = Date.now()
          const fixTs = Number.isFinite(pos.timestamp) && pos.timestamp > 0 ? pos.timestamp : nowMs
          if (fixTs <= lastFixTimestampRef.current) return
          lastFixTimestampRef.current = fixTs

          const acc = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : 25
          const fix = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy_m: acc,
            speed_mps: pos.coords.speed !== null && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0 ? pos.coords.speed : null,
            heading: pos.coords.heading !== null && Number.isFinite(pos.coords.heading) && pos.coords.heading >= 0 ? pos.coords.heading : null,
            recorded_at: new Date(fixTs).toISOString(),
          }
          setLatestFix(fix)

          const maxAcc = data?.config?.max_accuracy_m || 150
          if (acc > maxAcc) {
            setGpsError(`Waiting for stronger GPS signal (±${acc}m > ${maxAcc}m max).`)
            return
          }

          const prevQ = lastQueuedRef.current
          const movedMeters = prevQ ? haversineMeters(prevQ.lat, prevQ.lng, fix.lat, fix.lng) : Infinity
          const elapsedSinceQueued = prevQ ? nowMs - prevQ.queuedAtMs : Infinity
          if (prevQ && movedMeters < 5 && elapsedSinceQueued < 30_000) return
          lastQueuedRef.current = { lat: fix.lat, lng: fix.lng, queuedAtMs: nowMs }

          const item: QueuedPing = {
            field_session_id: activeSession.id,
            ...fix,
            battery_pct: batteryPctRef.current,
            is_mock: false,
            idempotency_key: makePingKey(me.id),
            offline_replay: !navigator.onLine,
          }
          const nextQ = [...readQueue(storageKey), item]
          writeQueue(storageKey, nextQ)
          setQueuedCount(nextQ.length)
        },
        (err) => {
          setGpsError(err.message || 'Location permission denied or GPS unavailable.')
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
      )
    } catch (e: any) {
      setGpsError(e?.message || 'Unable to start GPS watch')
    }

    const batchTimer = window.setInterval(() => {
      void flushQueue(false)
    }, 20_000)

    const replayOnline = () => {
      void flushQueue(true)
    }
    window.addEventListener('online', replayOnline)

    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId)
      window.clearInterval(batchTimer)
      window.removeEventListener('online', replayOnline)
    }
  }, [activeSession?.id, data?.config?.max_accuracy_m, flushQueue, loadSession, me?.id, nativeDutyState, storageKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const trailPoints = useMemo(() => data?.points ?? [], [data?.points])

  // Resolve active or draft target property pin
  const activeTarget = useMemo(() => {
    if (data?.target_property?.lat && data?.target_property?.lng) {
      return {
        title: data.target_property.title,
        lat: Number(data.target_property.lat),
        lng: Number(data.target_property.lng),
      }
    }
    const targetId = activeSession?.property_id || (selectedPropertyId ? Number(selectedPropertyId) : null)
    if (targetId && Array.isArray(mapOverview?.properties)) {
      const p = mapOverview.properties.find((x: any) => Number(x.id) === Number(targetId))
      if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        return { title: p.title, lat: p.lat, lng: p.lng }
      }
    }
    return null
  }, [data?.target_property, activeSession?.property_id, selectedPropertyId, mapOverview?.properties])

  const distanceToTarget = useMemo(() => {
    if (!activeTarget || !latestFix) return null
    return haversineMeters(latestFix.lat, latestFix.lng, activeTarget.lat, activeTarget.lng)
  }, [activeTarget, latestFix])

  const mapMarkers = useMemo<LiveMapMarker[]>(() => {
    const out: LiveMapMarker[] = []

    if (showOfficeLayer && mapOverview?.office) {
      out.push({
        id: 'hq',
        lat: mapOverview.office.lat,
        lng: mapOverview.office.lng,
        kind: 'office',
        badge: 'HQ',
        label: mapOverview.office.name || 'SWK Properties HQ',
        sublabel: `Office Geofence (${mapOverview.office.radius_m}m)`,
      })
    }

    if (showUnitsLayer) {
      for (const p of mapOverview?.properties ?? []) {
        out.push({
          id: `p-${p.id}`,
          lat: p.lat,
          lng: p.lng,
          kind: 'property',
          badge: p.total_units > 0 ? `${p.total_units}U` : 'PRJ',
          label: p.title,
          sublabel: `${p.community} · ${p.status}`,
        })
      }
      for (const u of mapOverview?.units ?? []) {
        out.push({
          id: `u-${u.id}`,
          lat: u.lat,
          lng: u.lng,
          kind: 'unit',
          badge: String(u.unit_no || 'U').slice(0, 5),
          color: u.status === 'Available' ? '#047857' : '#096ca3',
          label: `Unit ${u.unit_no} · ${u.property_title}`,
          sublabel: `${u.status} · ${u.community}`,
        })
      }
    }

    if (showFieldOpsLayer) {
      for (const v of mapOverview?.viewings ?? []) {
        out.push({
          id: `vw-${v.id}`,
          lat: v.lat,
          lng: v.lng,
          kind: 'viewing',
          badge: 'VW',
          label: `${v.viewing_no} · ${v.property_title}`,
          sublabel: `${v.status} · ${fmtIsoStamp(v.scheduled_at)}`,
        })
      }
      for (const h of mapOverview?.handovers ?? []) {
        out.push({
          id: `hdo-${h.id}`,
          lat: h.lat,
          lng: h.lng,
          kind: 'handover',
          badge: 'HO',
          label: `${h.handover_no} · ${h.unit_title}`,
          sublabel: `${h.handover_type} · ${h.status}`,
        })
      }
      for (const r of mapOverview?.forensic_reports ?? []) {
        out.push({
          id: `fr-${r.id}`,
          lat: r.lat,
          lng: r.lng,
          kind: 'forensic',
          badge: 'FR',
          label: `${r.report_no} · ${r.building_or_project || r.community}`,
          sublabel: `${r.report_type} · ${r.outcome}`,
        })
      }
    }

    if (activeTarget) {
      out.push({
        id: 'target-site',
        lat: activeTarget.lat,
        lng: activeTarget.lng,
        kind: 'target',
        badge: 'SITE',
        label: `Target: ${activeTarget.title}`,
        sublabel: distanceToTarget !== null ? `${formatDistance(distanceToTarget)} away` : 'Selected field destination',
        selected: true,
      })
    }

    const headPoint = latestFix
      ? { lat: latestFix.lat, lng: latestFix.lng }
      : trailPoints.length > 0
        ? { lat: trailPoints[trailPoints.length - 1]!.lat, lng: trailPoints[trailPoints.length - 1]!.lng }
        : null

    if (headPoint && Number.isFinite(headPoint.lat) && Number.isFinite(headPoint.lng)) {
      const isSos = activeSession?.status === 'SOS Emergency Active'
      out.push({
        id: 'my-live-pos',
        lat: headPoint.lat,
        lng: headPoint.lng,
        kind: isSos ? 'sos' : 'agent',
        badge: isSos ? 'SOS' : 'ME',
        label: isSos ? 'SOS Active Position' : 'My Live GPS Position',
        sublabel: latestFix ? `±${Math.round(latestFix.accuracy_m)}m · ${fmtDubaiTime(latestFix.recorded_at)}` : 'Latest recorded breadcrumb',
        selected: true,
      })
    }

    return out
  }, [showOfficeLayer, showUnitsLayer, showFieldOpsLayer, mapOverview, activeTarget, distanceToTarget, latestFix, trailPoints, activeSession?.status])

  const mapPolylines = useMemo<LiveMapPolyline[]>(() => {
    const out: LiveMapPolyline[] = []
    const coords: Array<[number, number]> = trailPoints.map(p => [p.lat, p.lng])
    if (latestFix && Number.isFinite(latestFix.lat) && Number.isFinite(latestFix.lng)) {
      const last = coords[coords.length - 1]
      if (!last || last[0] !== latestFix.lat || last[1] !== latestFix.lng) {
        coords.push([latestFix.lat, latestFix.lng])
      }
    }
    if (coords.length > 1) {
      out.push({
        id: 'my-trail',
        points: coords,
        color: '#047857',
        weight: 4,
        opacity: 0.9,
      })
    }
    if (latestFix && activeTarget) {
      out.push({
        id: 'target-vector',
        points: [[latestFix.lat, latestFix.lng], [activeTarget.lat, activeTarget.lng]],
        color: '#ea580c',
        weight: 3,
        dashArray: '8 6',
        opacity: 0.85,
      })
    }
    return out
  }, [trailPoints, latestFix, activeTarget])

  const mapCircles = useMemo<LiveMapCircle[]>(() => {
    const out: LiveMapCircle[] = []
    if (showOfficeLayer && mapOverview?.office) {
      out.push({
        id: 'hq-radius',
        lat: mapOverview.office.lat,
        lng: mapOverview.office.lng,
        radiusM: mapOverview.office.radius_m || 250,
        color: '#2f5f8f',
        fillColor: '#58bbf0',
        fillOpacity: 0.1,
      })
    }
    if (latestFix && Number.isFinite(latestFix.accuracy_m) && latestFix.accuracy_m > 0) {
      out.push({
        id: 'my-acc',
        lat: latestFix.lat,
        lng: latestFix.lng,
        radiusM: Math.min(250, latestFix.accuracy_m),
        color: '#047857',
        fillOpacity: 0.1,
      })
    }
    return out
  }, [showOfficeLayer, mapOverview?.office, latestFix])

  const handleStartDuty = async () => {
    const community = communityChoice === 'Other / Custom' ? customCommunity.trim() : communityChoice
    if (!community) {
      toast.error('Select or enter your field destination community')
      return
    }
    setBusy(true)
    setSpoofWarning('')
    setGpsError('')
    try {
      const initialFix = await currentDevicePosition(6000)
      if (initialFix?.is_mock) {
        setSpoofWarning('Mock GPS location detected on device. Disable mock location apps before starting duty.')
        toast.error('Mock GPS detected')
        return
      }
      if (activeSession) await flushQueue(true)
      const maxAcc = data?.config?.max_accuracy_m || 150
      const includeCoords = initialFix && initialFix.accuracy_m <= maxAcc
      const propIdNum = selectedPropertyId ? Number(selectedPropertyId) : undefined
      const viewIdNum = selectedViewingId ? Number(selectedViewingId) : undefined
      await post('/api/field-gps/sessions/start', {
        purpose,
        community,
        property_id: Number.isFinite(propIdNum) && propIdNum! > 0 ? propIdNum : undefined,
        viewing_id: Number.isFinite(viewIdNum) && viewIdNum! > 0 ? viewIdNum : undefined,
        appointment_ref: appointmentRef.trim() || undefined,
        ...(includeCoords
          ? {
              lat: initialFix.lat,
              lng: initialFix.lng,
              accuracy_m: initialFix.accuracy_m,
              speed_mps: initialFix.speed_mps,
              heading: initialFix.heading,
              battery_pct: batteryPct,
              is_mock: false,
              recorded_at: initialFix.recorded_at,
            }
          : {}),
      })
      toast.ok(`Visit started (${purpose} · ${community}). The Owner and the Admin see your live location.`)
      await loadSession()
    } catch (e: any) {
      toast.error(e?.message || 'Could not start the visit')
    } finally {
      setBusy(false)
    }
  }

  const handleStopDuty = async () => {
    setBusy(true)
    try {
      await flushQueue(true)
      await stopNativeFieldDuty()
      await post('/api/field-gps/sessions/stop', {})
      const remaining = readQueue(storageKey).filter(p => p.field_session_id !== activeSession?.id)
      writeQueue(storageKey, remaining)
      setQueuedCount(remaining.length)
      const after = await get<MySessionResponse>('/api/field-gps/my-session')
      setData(after)
      toast.ok(after.session ? 'Visit ended. Live location stays on until you check out.' : 'Visit ended. Live location is off.')
    } catch (e: any) {
      toast.error(e?.message || 'Could not end the visit')
    } finally {
      setBusy(false)
    }
  }

  const handleSendSos = async () => {
    setSosBusy(true)
    try {
      const fix = (await currentDevicePosition(5000)) ?? latestFix
      await post('/api/field-gps/sos', {
        lat: fix?.lat,
        lng: fix?.lng,
        accuracy_m: fix?.accuracy_m,
        reason: sosReason.trim() || 'Emergency assistance requested from Field Duty screen',
        community: communityChoice === 'Other / Custom' ? customCommunity.trim() : communityChoice,
      })
      setSosModalOpen(false)
      setSosReason('')
      toast.ok('SOS emergency alert sent to Owner, Admin, and Operations Manager')
      await loadSession()
    } catch (e: any) {
      toast.error(e?.message || 'Failed to transmit SOS alert')
    } finally {
      setSosBusy(false)
    }
  }

  if (loading) return <Loading label="Loading Field Duty GPS console…" />
  if (error) return <ErrorBox error={new Error(error)} onRetry={() => void loadSession()} />
  if (!me || me.party_id) {
    return <ErrorBox error={new Error('Field Duty GPS is strictly for company staff.')} />
  }

  const isSos = activeSession?.status === 'SOS Emergency Active'
  const onVisit = Boolean(activeSession) && !(onDuty && !isSos)
  const mapCenter: [number, number] = latestFix
    ? [latestFix.lat, latestFix.lng]
    : activeTarget
      ? [activeTarget.lat, activeTarget.lng]
      : parseCoordPair(mapOverview?.office?.lat, mapOverview?.office?.lng)
        ? [mapOverview.office.lat, mapOverview.office.lng]
        : DUBAI_CENTER

  return (
    <div className="space-y-6 pb-10">
      <ModuleHeader
        title="Site visit"
        subtitle="Start a visit and the Owner and the Admin see where you are. After a field sign-in live location is on until you check out. It stops by itself at 21:00."
        icon={<MapPinned size={22} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/live-map" className="btn outline text-xs no-underline">
              <Building2 size={14} /> Full Field &amp; Units Map
            </Link>
            <Link to="/reception-qr" className="btn outline text-xs no-underline">
              <QrCode size={14} /> Camera QR Check-In
            </Link>
            <Link to="/e/daily_reports?new=1" className="btn outline text-xs no-underline">
              <ClipboardCheck size={14} /> Daily Report
            </Link>
          </div>
        }
      />

      {isSos && (
        <div role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-rose-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <ShieldAlert size={18} className="text-rose-600 shrink-0" />
            SOS Emergency Active — Leadership has been notified with your live GPS coordinates.
          </div>
          <Pill tone="dune">SOS ACTIVE</Pill>
        </div>
      )}

      {spoofWarning && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900 text-xs font-medium flex items-center gap-2.5">
          <AlertTriangle size={16} className="text-amber-600 shrink-0" />
          <span>Anti-spoof notice: {spoofWarning}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: Start / Stop / Live Status + SOS */}
        <div className="lg:col-span-5 space-y-4">
          <SiteNocs place={onVisit ? String(activeSession.assigned_location || '') : communityChoice === 'Other / Custom' ? customCommunity : communityChoice} />
          <section className="swk-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Live location</div>
                <div className="text-lg font-bold text-ink mt-0.5">
                  {isSos ? 'SOS Emergency Active' : onVisit ? `On a visit · ${activeSession.session_no}` : onDuty ? 'On since your field sign-in' : 'Off'}
                </div>
              </div>
              <Pill tone={isSos ? 'dune' : activeSession ? 'oasis' : 'grey'}>
                {isSos ? 'SOS' : onVisit ? 'ON VISIT' : onDuty ? 'LIVE' : 'OFF'}
              </Pill>
            </div>

            {activeSession && !isSos && (
              <p className="mb-3 mt-0 text-xs text-ink">
                The Owner and the Admin see you on the live map{onDuty ? ' until you check out' : ''}. Keep this page open: a browser shares your place only while the page is open. The SWK OS app shares it in the background, too.
              </p>
            )}

            {/* Live telemetry badges */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-line bg-soft/60 p-3">
                <div className="text-muted flex items-center gap-1.5"><Navigation size={13} /> Accuracy</div>
                <div className="font-bold text-ink mt-1">
                  {latestFix ? `±${Math.round(latestFix.accuracy_m)}m` : 'No fix yet'}
                </div>
              </div>
              <div className="rounded-xl border border-line bg-soft/60 p-3">
                <div className="text-muted flex items-center gap-1.5"><Battery size={13} /> Device Battery</div>
                <div className="font-bold text-ink mt-1">{batteryPct !== null ? `${batteryPct}%` : 'Unavailable'}</div>
              </div>
              <div className="rounded-xl border border-line bg-soft/60 p-3">
                <div className="text-muted flex items-center gap-1.5"><MapPin size={13} /> Logged Pings</div>
                <div className="font-bold text-ink mt-1">{trailPoints.length} points</div>
              </div>
              <div className="rounded-xl border border-line bg-soft/60 p-3">
                <div className="text-muted flex items-center gap-1.5">
                  {online ? <Wifi size={13} className="text-emerald-600" /> : <WifiOff size={13} className="text-amber-600" />}
                  Offline Queue
                </div>
                <div className="font-bold text-ink mt-1 flex items-center justify-between">
                  <span>{queuedCount} queued</span>
                  {queuedCount > 0 && (
                    <button
                      type="button"
                      disabled={syncing || !online}
                      onClick={() => void flushQueue(true)}
                      className="text-[11px] underline text-[#047857] dark:text-[#34d399] bg-transparent border-0 cursor-pointer disabled:opacity-40"
                    >
                      {syncing ? 'Syncing…' : 'Sync'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {latestFix && (
              <div className="rounded-xl bg-[#f5fbf8] border border-[#0e9f6e]/20 px-3.5 py-2.5 text-xs text-[#121212] flex items-center justify-between gap-2">
                <span className="font-mono">
                  {latestFix.lat.toFixed(5)}, {latestFix.lng.toFixed(5)}
                </span>
                <span className="text-muted flex items-center gap-1">
                  <Clock size={12} /> {fmtDubaiTime(latestFix.recorded_at)}
                </span>
              </div>
            )}

            {activeTarget && (
              <div className="rounded-xl border border-[#2f5f8f]/25 bg-soft/60 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-ink truncate">Target: {activeTarget.title}</div>
                  {distanceToTarget !== null && (
                    <div className="text-[11px] text-[#096ca3] font-semibold">{formatDistance(distanceToTarget)} from your current location</div>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <a href={googleMapsNavUrl(activeTarget.lat, activeTarget.lng)} target="_blank" rel="noopener noreferrer" className="btn outline !py-1 !px-2 text-[11px] no-underline">
                    Maps <ExternalLink size={10} />
                  </a>
                  <a href={wazeNavUrl(activeTarget.lat, activeTarget.lng)} target="_blank" rel="noopener noreferrer" className="btn outline !py-1 !px-2 text-[11px] no-underline">
                    Waze <ExternalLink size={10} />
                  </a>
                </div>
              </div>
            )}

            {gpsError && (
              <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {gpsError}
              </div>
            )}

            {!onVisit ? (
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1" htmlFor="fd-purpose">Visit Purpose</label>
                  <CustomSelect
                    id="fd-purpose"
                    className="select w-full"
                    value={purpose}
                    onChange={e => setPurpose(e.target.value as (typeof PURPOSES)[number])}
                  >
                    {PURPOSES.map(p => <option key={p} value={p}>{p}</option>)}
                  </CustomSelect>
                </div>

                {Array.isArray(mapOverview?.properties) && mapOverview.properties.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-muted mb-1" htmlFor="fd-property">Project / Building (Optional — Pins Destination on Map)</label>
                    <CustomSelect
                      id="fd-property"
                      className="select w-full"
                      value={selectedPropertyId}
                      onChange={e => setSelectedPropertyId(e.target.value)}
                    >
                      <option value="">— Any location / select community below —</option>
                      {mapOverview.properties.slice(0, 150).map((p: any) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.title} ({p.community})
                        </option>
                      ))}
                    </CustomSelect>
                  </div>
                )}

                {Array.isArray(mapOverview?.viewings) && mapOverview.viewings.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-muted mb-1" htmlFor="fd-viewing">Linked Viewing (Optional)</label>
                    <CustomSelect
                      id="fd-viewing"
                      className="select w-full"
                      value={selectedViewingId}
                      onChange={e => {
                        const vid = e.target.value
                        setSelectedViewingId(vid)
                        const vw = mapOverview.viewings.find((x: any) => String(x.id) === vid)
                        if (vw) {
                          if (vw.property_id) setSelectedPropertyId(String(vw.property_id))
                          if (vw.viewing_no) setAppointmentRef(vw.viewing_no)
                        }
                      }}
                    >
                      <option value="">— No linked viewing —</option>
                      {mapOverview.viewings.slice(0, 60).map((v: any) => (
                        <option key={v.id} value={String(v.id)}>
                          {v.viewing_no} · {v.property_title} ({v.status})
                        </option>
                      ))}
                    </CustomSelect>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-muted mb-1" htmlFor="fd-community">Dubai Community / Site</label>
                  <CustomSelect
                    id="fd-community"
                    className="select w-full"
                    value={communityChoice}
                    onChange={e => setCommunityChoice(e.target.value)}
                  >
                    {DUBAI_COMMUNITIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </CustomSelect>
                </div>

                {communityChoice === 'Other / Custom' && (
                  <div>
                    <label className="block text-xs font-semibold text-muted mb-1" htmlFor="fd-custom-comm">Custom Site / Building Name</label>
                    <input
                      id="fd-custom-comm"
                      className="input w-full"
                      placeholder="e.g. Marina Gate Tower 2, Unit 2404"
                      value={customCommunity}
                      onChange={e => setCustomCommunity(e.target.value)}
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-muted mb-1" htmlFor="fd-appt">Viewing / Appointment Ref (Optional)</label>
                  <input
                    id="fd-appt"
                    className="input w-full"
                    placeholder="e.g. VW-2026-104"
                    value={appointmentRef}
                    onChange={e => setAppointmentRef(e.target.value)}
                  />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStartDuty()}
                  className="btn green w-full h-11 justify-center gap-2"
                >
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
                  Start visit
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 pt-1">
                <div className="rounded-xl border border-line bg-soft/60 px-3.5 py-2.5 text-xs space-y-1">
                  <div className="flex justify-between"><span className="text-muted">Assignment</span><b className="text-ink">{activeSession.assigned_location}</b></div>
                  <div className="flex justify-between"><span className="text-muted">Started</span><b className="text-ink">{fmtDubaiTime(activeSession.started_at)}</b></div>
                  <div className="flex justify-between"><span className="text-muted">Auto-Stop Cutoff</span><b className="text-ink">{data?.config?.auto_stop_hour_dubai ?? 21}:00 Asia/Dubai</b></div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStopDuty()}
                  className="btn w-full h-11 justify-center gap-2"
                >
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <Square size={15} />}
                  End visit
                </button>
              </div>
            )}

            {/* SOS Emergency Trigger */}
            <div className="pt-2 border-t border-line space-y-2">
              <button
                type="button"
                onClick={() => setSosModalOpen(true)}
                className="btn red w-full h-11 justify-center gap-2 font-bold tracking-wide"
              >
                <ShieldAlert size={17} /> SOS Emergency Alert
              </button>
              <p className="text-[11px] text-muted m-0 flex items-center gap-1.5">
                <ShieldCheck size={13} className="text-[#047857] dark:text-[#34d399] shrink-0" />
                PDPL notice: Only your own trail is visible here. Raw GPS pings purge after {data?.config?.retention_days ?? 90} days.
              </p>
            </div>
          </section>
        </div>

        {/* Right column: Live Interactive Trail & Nearby Units Map */}
        <div className="lg:col-span-7 space-y-4">
          <section className="swk-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-ink m-0">My Live Field Map &amp; Trail</h2>
                <p className="text-xs text-muted m-0">Live GPS trail, target property/unit, nearby viewings &amp; SWK inventory</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={showUnitsLayer}
                  onClick={() => setShowUnitsLayer(v => !v)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${showUnitsLayer ? 'border-[#2f5f8f] bg-[#2f5f8f] text-white' : 'border-line bg-card text-muted'}`}
                >
                  Projects &amp; Units
                </button>
                <button
                  type="button"
                  aria-pressed={showFieldOpsLayer}
                  onClick={() => setShowFieldOpsLayer(v => !v)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${showFieldOpsLayer ? 'border-[#7c3aed] bg-[#7c3aed] text-white' : 'border-line bg-card text-muted'}`}
                >
                  Viewings &amp; Visits
                </button>
                <button
                  type="button"
                  aria-pressed={showOfficeLayer}
                  onClick={() => setShowOfficeLayer(v => !v)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${showOfficeLayer ? 'border-[#112332] bg-[#112332] text-white' : 'border-line bg-card text-muted'}`}
                >
                  HQ
                </button>
                <button type="button" className="btn sm outline gap-1" onClick={() => void loadSession()}>
                  <RefreshCw size={12} /> Refresh
                </button>
              </div>
            </div>
            <LiveMap
              center={mapCenter}
              zoom={latestFix || activeTarget ? 14 : 11}
              heightClass="h-[380px]"
              defaultStyle="street"
              markers={mapMarkers}
              polylines={mapPolylines}
              circles={mapCircles}
              onLocate={(lat, lng, acc) => {
                setLatestFix({ lat, lng, accuracy_m: acc, speed_mps: null, recorded_at: new Date().toISOString() })
              }}
              ariaLabel="Live field duty trail and nearby properties map"
            />
          </section>

          <section className="swk-card p-5">
            <h3 className="text-sm font-bold text-ink m-0 mb-3">Own Breadcrumbs ({trailPoints.length})</h3>
            {trailPoints.length === 0 ? (
              <div className="text-xs text-muted py-6 text-center">
                No GPS breadcrumbs recorded yet for this session. Start a visit to begin.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-line text-xs">
                {[...trailPoints].reverse().slice(0, 40).map((pt, idx) => (
                  <div key={`${pt.recorded_at}-${idx}`} className="py-2 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-ink">
                        {pt.lat.toFixed(5)}, {pt.lng.toFixed(5)}
                      </span>
                      <span className="ml-2 text-muted">±{Math.round(pt.accuracy_m ?? 0)}m</span>
                      {pt.speed_mps !== null && pt.speed_mps !== undefined && (
                        <span className="ml-2 text-muted">{(pt.speed_mps * 3.6).toFixed(1)} km/h</span>
                      )}
                    </div>
                    <div className="text-muted tabular-nums">{fmtDubaiTime(pt.recorded_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <StaffFieldForensicsPanel />

      <Modal
        open={sosModalOpen}
        onClose={() => !sosBusy && setSosModalOpen(false)}
        title="Confirm SOS Emergency Alert"
        width={440}
        footer={
          <>
            <button type="button" className="btn outline" disabled={sosBusy} onClick={() => setSosModalOpen(false)}>
              Cancel
            </button>
            <div className="flex-1" />
            <button type="button" className="btn red gap-2" disabled={sosBusy} onClick={() => void handleSendSos()}>
              {sosBusy ? <Loader2 size={15} className="animate-spin" /> : <ShieldAlert size={15} />}
              Send SOS Now
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="m-0 text-muted">
            This immediately dispatches a high-priority SOS alert and your exact GPS coordinates to SWK Leadership and Operations Management.
          </p>
          <div>
            <label htmlFor="sos-note" className="block text-xs font-semibold text-muted mb-1">Emergency Details (Optional)</label>
            <textarea
              id="sos-note"
              rows={3}
              className="textarea w-full"
              placeholder="Briefly describe the emergency or building/unit location…"
              value={sosReason}
              onChange={e => setSosReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
