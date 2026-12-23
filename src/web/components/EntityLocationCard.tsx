import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, LocateFixed, MapPin, MapPinned, Navigation, Pencil, CheckCircle2 } from 'lucide-react'
import { googleMapsNavUrl, parseCoordPair, resolveCommunityCoords, wazeNavUrl } from '@shared/geo'
import { get, post } from '../lib/api'
import { useToast } from '../lib/toast'
import { Modal } from '../ui/kit'
import { LiveMap, type LiveMapMarker } from './LiveMap'
import { MapPinPicker } from './MapPinPicker'

export const GEO_ENTITIES = new Set([
  'properties',
  'units',
  'communities',
  'viewings',
  'property_visits',
  'handovers',
  'inspections',
  'maintenance',
  'field_sessions',
])

const PINNABLE_ENTITIES = new Set(['properties', 'units', 'communities', 'viewings'])

export function EntityLocationCard({
  entity,
  rec,
  canEdit,
  onSaved,
}: {
  entity: string
  rec: Record<string, any>
  canEdit?: boolean
  onSaved?: () => void
}) {
  const toast = useToast()
  const [pinModalOpen, setPinModalOpen] = useState(false)
  const [draftLat, setDraftLat] = useState('')
  const [draftLng, setDraftLng] = useState('')
  const [saving, setSaving] = useState(false)
  const [checkingIn, setCheckingIn] = useState(false)

  // Resolve parent unit / property when this record references them
  const needUnit = !parseCoordPair(rec.latitude ?? rec.checkin_lat ?? rec.last_lat, rec.longitude ?? rec.checkin_lng ?? rec.last_lng) && Boolean(rec.unit_id)
  const unitQ = useQuery({
    queryKey: ['loc-unit', rec.unit_id],
    enabled: needUnit,
    queryFn: () => get<any>(`/api/e/units/${rec.unit_id}`),
  })

  const resolvedPropertyId = rec.property_id || unitQ.data?.property_id || null
  const needProp = !parseCoordPair(rec.latitude ?? rec.checkin_lat ?? rec.last_lat, rec.longitude ?? rec.checkin_lng ?? rec.last_lng) && !parseCoordPair(unitQ.data?.latitude, unitQ.data?.longitude) && Boolean(resolvedPropertyId) && entity !== 'properties'
  const propQ = useQuery({
    queryKey: ['loc-prop', resolvedPropertyId],
    enabled: needProp,
    queryFn: () => get<any>(`/api/e/properties/${resolvedPropertyId}`),
  })

  const resolved = useMemo(() => {
    const direct = parseCoordPair(
      rec.latitude ?? rec.checkin_lat ?? rec.last_lat ?? rec.gps_lat,
      rec.longitude ?? rec.checkin_lng ?? rec.last_lng ?? rec.gps_lng,
    )
    if (direct) return { ...direct, source: 'Exact GPS Pin' as const }

    const unitPin = parseCoordPair(unitQ.data?.latitude, unitQ.data?.longitude)
    if (unitPin) return { ...unitPin, source: 'Unit Pin' as const }

    const propPin = parseCoordPair(propQ.data?.latitude, propQ.data?.longitude)
    if (propPin) return { ...propPin, source: 'Project Pin' as const }

    const hints = [
      rec._labels?.community_ref,
      rec.community,
      rec.sub_community,
      rec.building_name,
      rec.meeting_point,
      rec.assigned_location,
      rec.address,
      propQ.data?._labels?.community_ref,
      propQ.data?.sub_community,
      propQ.data?.title,
      rec.property_title,
      rec.unit_title,
      rec.name,
      rec.title,
    ]
    for (const h of hints) {
      if (!h) continue
      const hit = resolveCommunityCoords(String(h), rec.emirate || propQ.data?.emirate || 'Dubai')
      if (hit) return { lat: hit.lat, lng: hit.lng, source: `Area: ${hit.matched}` as const }
    }
    return null
  }, [rec, unitQ.data, propQ.data])

  const markerKind =
    entity === 'units'
      ? 'unit'
      : entity === 'viewings'
        ? 'viewing'
        : entity === 'handovers'
          ? 'handover'
          : entity === 'inspections'
            ? 'inspection'
            : entity === 'maintenance'
              ? 'maintenance'
              : entity === 'property_visits' || entity === 'field_sessions'
                ? 'visit'
                : entity === 'communities'
                  ? 'community'
                  : 'property'

  const markers = useMemo<LiveMapMarker[]>(() => {
    if (!resolved) return []
    return [
      {
        id: `${entity}-${rec.id}`,
        lat: resolved.lat,
        lng: resolved.lng,
        kind: markerKind,
        label: String(rec._title || rec.title || rec.unit_no || rec.name || `${entity} #${rec.id}`),
        sublabel: resolved.source,
        selected: true,
      },
    ]
  }, [resolved, entity, rec, markerKind])

  const openPinModal = () => {
    setDraftLat(resolved ? resolved.lat.toFixed(6) : '')
    setDraftLng(resolved ? resolved.lng.toFixed(6) : '')
    setPinModalOpen(true)
  }

  const savePin = async () => {
    const c = parseCoordPair(draftLat, draftLng)
    if (!c) {
      toast.error('Click the map or search a location first')
      return
    }
    setSaving(true)
    try {
      await post('/api/maps/pin', {
        entity,
        id: rec.id,
        lat: c.lat,
        lng: c.lng,
      })
      toast.ok('Exact GPS pin saved to record')
      setPinModalOpen(false)
      onSaved?.()
    } catch (e: any) {
      toast.error(e?.message || 'Could not save pin')
    } finally {
      setSaving(false)
    }
  }

  const checkInViewing = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast.error('GPS is unavailable on this browser')
      return
    }
    setCheckingIn(true)
    navigator.geolocation.getCurrentPosition(
      async pos => {
        try {
          await post('/api/maps/pin', {
            entity: 'viewings',
            id: rec.id,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            reason: 'Agent GPS arrival check-in at property viewing',
          })
          toast.ok('GPS check-in recorded for this viewing')
          onSaved?.()
        } catch (e: any) {
          toast.error(e?.message || 'Check-in failed')
        } finally {
          setCheckingIn(false)
        }
      },
      err => {
        setCheckingIn(false)
        toast.error(err.message || 'Could not acquire GPS fix')
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }

  const canPin = Boolean(canEdit && PINNABLE_ENTITIES.has(entity))
  const startVisitLink =
    entity === 'properties'
      ? `/field-duty?property_id=${rec.id}`
      : resolvedPropertyId
        ? `/field-duty?property_id=${resolvedPropertyId}${entity === 'viewings' ? `&viewing_id=${rec.id}` : ''}`
        : '/field-duty'

  return (
    <section className="mt-5 rounded-2xl border border-line bg-card overflow-hidden">
      <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="m-0 text-[13px] font-bold text-ink flex items-center gap-1.5">
            <MapPinned size={15} className="text-[#096ca3]" /> Live Location &amp; Field Navigation
          </h3>
          <div className="text-[11.5px] text-muted mt-0.5 flex flex-wrap items-center gap-2">
            {resolved ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-full bg-soft px-2 py-0.5 font-semibold text-ink">
                  <MapPin size={10} className="text-[#047857]" /> {resolved.source}
                </span>
                <span className="font-mono">{resolved.lat.toFixed(5)}, {resolved.lng.toFixed(5)}</span>
                {rec.makani && <span className="font-mono">· Makani {rec.makani}</span>}
              </>
            ) : (
              <span>No coordinates pinned yet — click Pin Location to set exact building coordinates.</span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {entity === 'viewings' && canEdit && (
            <button
              type="button"
              disabled={checkingIn}
              onClick={checkInViewing}
              className="btn green sm text-xs gap-1"
            >
              {checkingIn ? <LocateFixed size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
              {rec.checked_in_at ? 'Update GPS Check-In' : 'GPS Check-In'}
            </button>
          )}
          {canPin && (
            <button type="button" onClick={openPinModal} className="btn outline sm text-xs gap-1">
              <Pencil size={12} /> {resolved?.source === 'Exact GPS Pin' ? 'Move Pin' : 'Pin Exact Location'}
            </button>
          )}
          <Link to={startVisitLink} className="btn outline sm text-xs gap-1 no-underline">
            <Navigation size={12} /> Start Site Visit
          </Link>
          {resolved && (
            <>
              <a
                href={googleMapsNavUrl(resolved.lat, resolved.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn outline sm text-xs gap-1 no-underline"
              >
                Google Maps <ExternalLink size={11} />
              </a>
              <a
                href={wazeNavUrl(resolved.lat, resolved.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn outline sm text-xs gap-1 no-underline"
              >
                Waze <ExternalLink size={11} />
              </a>
            </>
          )}
        </div>
      </div>

      {resolved && (
        <LiveMap
          center={[resolved.lat, resolved.lng]}
          zoom={resolved.source === 'Exact GPS Pin' || resolved.source === 'Unit Pin' ? 16 : 13}
          heightClass="h-[280px]"
          defaultStyle="hybrid"
          markers={markers}
          ariaLabel={`Live map location for ${rec._title || entity}`}
        />
      )}

      {pinModalOpen && (
        <Modal
          open
          onClose={() => !saving && setPinModalOpen(false)}
          title={`Pin Exact Location · ${rec._title || rec.title || rec.unit_no || entity}`}
          width={720}
          footer={
            <>
              <button type="button" className="btn outline" disabled={saving} onClick={() => setPinModalOpen(false)}>
                Cancel
              </button>
              <div className="flex-1" />
              <button type="button" className="btn green" disabled={saving || !draftLat || !draftLng} onClick={() => void savePin()}>
                {saving ? 'Saving Pin…' : 'Save Exact GPS Pin'}
              </button>
            </>
          }
        >
          <MapPinPicker
            lat={draftLat}
            lng={draftLng}
            onChange={c => {
              setDraftLat(c.lat)
              setDraftLng(c.lng)
            }}
            heightClass="h-[340px]"
          />
        </Modal>
      )}
    </section>
  )
}
