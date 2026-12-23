import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, Loader2, LocateFixed, MapPin, Navigation, Search, X } from 'lucide-react'
import { DUBAI_CENTER, googleMapsNavUrl, parseCoordPair, wazeNavUrl } from '@shared/geo'
import { get } from '../lib/api'
import { LiveMap, type LiveMapMarker } from './LiveMap'

interface GeocodeHit {
  label: string
  sublabel: string
  lat: number
  lng: number
  source: 'property' | 'unit' | 'community' | 'uae_search'
}

export interface MapPinPickerProps {
  lat: string | number | null | undefined
  lng: string | number | null | undefined
  onChange: (coords: { lat: string; lng: string; label?: string }) => void
  label?: string
  hint?: string
  heightClass?: string
  defaultCenter?: [number, number]
  compact?: boolean
}

export function MapPinPicker({
  lat,
  lng,
  onChange,
  label = 'Exact Location Pin (Click map, drag pin, or search Dubai/UAE)',
  hint,
  heightClass = 'h-[260px]',
  defaultCenter = DUBAI_CENTER,
  compact = false,
}: MapPinPickerProps) {
  const parsed = useMemo(() => parseCoordPair(lat, lng), [lat, lng])
  const [searchQ, setSearchQ] = useState('')
  const [searching, setSearching] = useState(false)
  const [hits, setHits] = useState<GeocodeHit[]>([])
  const [showHits, setShowHits] = useState(false)
  const [gpsBusy, setGpsBusy] = useState(false)
  const [gpsErr, setGpsErr] = useState('')
  const [focusKey, setFocusKey] = useState(0)

  const runSearch = useCallback(async (query: string) => {
    const clean = query.trim()
    if (clean.length < 2) {
      setHits([])
      return
    }
    setSearching(true)
    try {
      const res = await get<{ results: GeocodeHit[] }>('/api/maps/geocode', { q: clean })
      setHits(res.results || [])
      setShowHits(true)
    } catch {
      setHits([])
    } finally {
      setSearching(false)
    }
  }, [])

  useEffect(() => {
    if (searchQ.trim().length < 2) {
      setHits([])
      return
    }
    const t = window.setTimeout(() => void runSearch(searchQ), 320)
    return () => window.clearTimeout(t)
  }, [searchQ, runSearch])

  const pickPoint = useCallback(
    (la: number, ln: number, placeLabel?: string) => {
      onChange({
        lat: la.toFixed(6),
        lng: ln.toFixed(6),
        ...(placeLabel ? { label: placeLabel } : {}),
      })
      setFocusKey(k => k + 1)
    },
    [onChange],
  )

  const pinLiveGps = () => {
    setGpsErr('')
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsErr('Browser GPS is not available on this device.')
      return
    }
    setGpsBusy(true)
    navigator.geolocation.getCurrentPosition(
      pos => {
        setGpsBusy(false)
        pickPoint(pos.coords.latitude, pos.coords.longitude)
      },
      err => {
        setGpsBusy(false)
        setGpsErr(err.message || 'Could not acquire live GPS fix.')
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }

  const markers = useMemo<LiveMapMarker[]>(() => {
    if (!parsed) return []
    return [
      {
        id: 'picked-pin',
        lat: parsed.lat,
        lng: parsed.lng,
        kind: 'pin',
        label: 'Pinned Location (drag to adjust)',
        sublabel: `${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}`,
        selected: true,
        draggable: true,
        onDragEnd: (la, ln) => pickPoint(la, ln),
      },
    ]
  }, [parsed, pickPoint])

  const mapCenter: [number, number] = parsed ? [parsed.lat, parsed.lng] : defaultCenter

  return (
    <div className={`rounded-2xl border border-line bg-card ${compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-ink flex items-center gap-1.5">
            <MapPin size={14} className="text-[#096ca3] shrink-0" />
            <span>{label}</span>
          </div>
          {hint && <div className="text-[11px] text-muted mt-0.5">{hint}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={gpsBusy}
            onClick={pinLiveGps}
            className="btn outline !py-1 !px-2.5 text-[11px] gap-1"
          >
            {gpsBusy ? <Loader2 size={12} className="animate-spin" /> : <LocateFixed size={12} />}
            Use My Live GPS
          </button>
          {parsed && (
            <button
              type="button"
              onClick={() => onChange({ lat: '', lng: '' })}
              className="btn ghost !py-1 !px-2 text-[11px] gap-1"
              aria-label="Clear pinned coordinates"
            >
              <X size={12} /> Clear
            </button>
          )}
        </div>
      </div>

      {/* UAE Search Box */}
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="text"
          className="input pl-9 pr-9 text-xs h-9 w-full"
          placeholder="Search Dubai tower, project, community or address (e.g. Marina Gate, Burj Khalifa, JVC)…"
          aria-label="Search UAE location to pin on map"
          value={searchQ}
          onFocus={() => hits.length > 0 && setShowHits(true)}
          onChange={e => setSearchQ(e.target.value)}
        />
        {searching && <Loader2 size={13} className="animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-muted" />}

        {showHits && hits.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1 z-[600] max-h-56 overflow-y-auto rounded-xl border border-line bg-card shadow-xl divide-y divide-line">
            {hits.map((h, i) => (
              <button
                key={`${h.lat}-${h.lng}-${i}`}
                type="button"
                onClick={() => {
                  pickPoint(h.lat, h.lng, h.label)
                  setSearchQ(h.label)
                  setShowHits(false)
                }}
                className="w-full text-left px-3 py-2 bg-transparent border-0 cursor-pointer hover:bg-soft transition flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink truncate">{h.label}</div>
                  <div className="text-[11px] text-muted truncate">{h.sublabel}</div>
                </div>
                <span className="shrink-0 rounded-full bg-soft px-2 py-0.5 text-[10px] font-semibold uppercase text-muted">
                  {h.source === 'uae_search' ? 'UAE' : h.source}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {gpsErr && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
          {gpsErr}
        </div>
      )}

      <div className="rounded-xl overflow-hidden border border-line">
        <LiveMap
          center={mapCenter}
          zoom={parsed ? 16 : 11}
          heightClass={heightClass}
          defaultStyle="hybrid"
          markers={markers}
          fitKey={parsed ? `pin-${focusKey}` : undefined}
          maxFitZoom={16}
          showFullscreen={false}
          showLocate={false}
          onMapClick={(la, ln) => pickPoint(la, ln)}
          ariaLabel="Location pin picker map"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <span className="font-mono">
          {parsed ? `Pinned: ${parsed.lat.toFixed(6)}, ${parsed.lng.toFixed(6)} (click map or drag pin to adjust)` : 'No pin set yet — click anywhere on the map or search above.'}
        </span>
        {parsed && (
          <div className="flex items-center gap-2">
            <a
              href={googleMapsNavUrl(parsed.lat, parsed.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#096ca3] hover:underline"
            >
              <Navigation size={11} /> Google Maps <ExternalLink size={10} />
            </a>
            <a
              href={wazeNavUrl(parsed.lat, parsed.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#096ca3] hover:underline"
            >
              Waze <ExternalLink size={10} />
            </a>
          </div>
        )}
      </div>
    </div>
  )
}
