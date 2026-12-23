import { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { AlertTriangle, Crosshair, Layers, Maximize2, Minimize2, LocateFixed } from 'lucide-react'
import { DUBAI_CENTER } from '@shared/geo'
import { createBasemapGroup, MAP_BASEMAPS, type MapBasemapId } from '../lib/mapTiles'

export type LiveMarkerKind =
  | 'agent'
  | 'sos'
  | 'flagged'
  | 'property'
  | 'unit'
  | 'viewing'
  | 'visit'
  | 'handover'
  | 'inspection'
  | 'maintenance'
  | 'forensic'
  | 'community'
  | 'office'
  | 'target'
  | 'pin'

export interface LiveMapMarker {
  id: string
  lat: number
  lng: number
  kind: LiveMarkerKind
  label: string
  sublabel?: string
  badge?: string
  color?: string
  selected?: boolean
  draggable?: boolean
  onDragEnd?: (lat: number, lng: number) => void
  onClick?: () => void
}

export interface LiveMapPolyline {
  id: string
  points: Array<[number, number]>
  color?: string
  weight?: number
  dashArray?: string
  opacity?: number
}

export interface LiveMapCircle {
  id: string
  lat: number
  lng: number
  radiusM: number
  color?: string
  fillColor?: string
  fillOpacity?: number
  label?: string
}

export interface LiveMapProps {
  center?: [number, number]
  zoom?: number
  heightClass?: string
  defaultStyle?: MapBasemapId
  markers?: LiveMapMarker[]
  polylines?: LiveMapPolyline[]
  circles?: LiveMapCircle[]
  fitKey?: string | number
  maxFitZoom?: number
  interactive?: boolean
  showControls?: boolean
  showLocate?: boolean
  showFullscreen?: boolean
  onMapClick?: (lat: number, lng: number) => void
  onLocate?: (lat: number, lng: number, accuracyM: number) => void
  ariaLabel?: string
  className?: string
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const KIND_STYLE: Record<LiveMarkerKind, { bg: string; glyph: string; size: number }> = {
  agent: { bg: '#047857', glyph: 'AG', size: 36 },
  sos: { bg: '#dc2626', glyph: 'SOS', size: 40 },
  flagged: { bg: '#d97706', glyph: '!', size: 36 },
  property: { bg: '#2f5f8f', glyph: 'P', size: 30 },
  unit: { bg: '#096ca3', glyph: 'U', size: 26 },
  viewing: { bg: '#7c3aed', glyph: 'V', size: 28 },
  visit: { bg: '#0d9488', glyph: 'FV', size: 28 },
  handover: { bg: '#b45309', glyph: 'HO', size: 28 },
  inspection: { bg: '#0284c7', glyph: 'IN', size: 28 },
  maintenance: { bg: '#e11d48', glyph: 'MN', size: 28 },
  forensic: { bg: '#166534', glyph: 'FR', size: 28 },
  community: { bg: '#1e293b', glyph: 'C', size: 26 },
  office: { bg: '#112332', glyph: 'HQ', size: 34 },
  target: { bg: '#ea580c', glyph: '★', size: 32 },
  pin: { bg: '#dc2626', glyph: '●', size: 34 },
}

function makeMarkerIcon(m: LiveMapMarker): L.DivIcon {
  const base = KIND_STYLE[m.kind] ?? KIND_STYLE.property
  const bg = m.color || base.bg
  const text = escapeHtml((m.badge || base.glyph).slice(0, 6))
  const size = m.selected ? base.size + 6 : base.size

  if (m.kind === 'community') {
    const label = escapeHtml(m.badge || m.label.slice(0, 14))
    return L.divIcon({
      className: 'swk-live-marker',
      iconSize: [0, 0],
      iconAnchor: [0, 0],
      html: `<div style="transform:translate(-50%,-50%);white-space:nowrap;padding:3px 8px;border-radius:9999px;background:${m.selected ? '#096ca3' : 'rgba(17,35,50,0.88)'};color:#fff;border:1.5px solid #fff;font:700 10.5px/1.2 system-ui,sans-serif;box-shadow:0 3px 10px rgba(0,0,0,0.28);">${label}</div>`,
    })
  }

  const isSos = m.kind === 'sos'
  const ring = isSos
    ? 'box-shadow:0 0 0 7px rgba(220,38,38,0.32),0 4px 14px rgba(0,0,0,0.3);'
    : m.selected
      ? 'box-shadow:0 0 0 5px rgba(9,108,163,0.35),0 6px 16px rgba(0,0,0,0.3);'
      : 'box-shadow:0 3px 10px rgba(0,0,0,0.28);'

  const border = m.selected ? '#0f172a' : '#ffffff'
  const isPill = text.length > 3
  const width = isPill ? Math.max(size + 14, text.length * 7 + 14) : size

  return L.divIcon({
    className: 'swk-live-marker',
    iconSize: [width, size],
    iconAnchor: [Math.round(width / 2), Math.round(size / 2)],
    html: `<div style="width:${width}px;height:${size}px;border-radius:9999px;background:${bg};color:#fff;border:2.5px solid ${border};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${size >= 34 ? 11 : 10}px;letter-spacing:0.01em;font-family:system-ui,sans-serif;${ring}">${text}</div>`,
  })
}

export function LiveMap({
  center = DUBAI_CENTER,
  zoom = 11,
  heightClass = 'h-[420px]',
  defaultStyle = 'street',
  markers = [],
  polylines = [],
  circles = [],
  fitKey,
  maxFitZoom = 16,
  interactive = true,
  showControls = true,
  showLocate = true,
  showFullscreen = true,
  onMapClick,
  onLocate,
  ariaLabel = 'Interactive UAE live map',
  className = '',
}: LiveMapProps) {
  const [style, setStyle] = useState<MapBasemapId>(defaultStyle)
  const [tileStatus, setTileStatus] = useState<'ok' | 'fallback' | 'error'>('ok')
  const [fullscreen, setFullscreen] = useState(false)
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState('')

  const wrapperRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const basemapRef = useRef<L.LayerGroup | null>(null)
  const overlayRef = useRef<L.LayerGroup | null>(null)
  const onMapClickRef = useRef(onMapClick)
  onMapClickRef.current = onMapClick
  const lastFitKeyRef = useRef<string | number | undefined>(undefined)

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return

    const map = L.map(el, {
      center,
      zoom,
      zoomControl: interactive,
      dragging: interactive,
      scrollWheelZoom: interactive,
      doubleClickZoom: interactive,
      touchZoom: interactive,
      keyboard: interactive,
    })

    const overlay = L.layerGroup().addTo(map)
    mapRef.current = map
    overlayRef.current = overlay

    map.on('click', (ev: L.LeafletMouseEvent) => {
      onMapClickRef.current?.(ev.latlng.lat, ev.latlng.lng)
    })

    // Keep tiles sharp when containers resize (drawers, tabs, fullscreen)
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        map.invalidateSize({ animate: false })
      })
      ro.observe(el)
    }

    const t = window.setTimeout(() => map.invalidateSize({ animate: false }), 120)

    return () => {
      window.clearTimeout(t)
      ro?.disconnect()
      map.remove()
      mapRef.current = null
      basemapRef.current = null
      overlayRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Switch basemap tiles cleanly
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (basemapRef.current) {
      map.removeLayer(basemapRef.current)
      basemapRef.current = null
    }
    setTileStatus('ok')
    const group = createBasemapGroup(style, status => setTileStatus(status))
    group.addTo(map)
    basemapRef.current = group
  }, [style])

  // Sync center/zoom when center prop explicitly moves (for single-pin / focus updates)
  const centerLat = center[0]
  const centerLng = center[1]
  useEffect(() => {
    const map = mapRef.current
    if (!map || !Number.isFinite(centerLat) || !Number.isFinite(centerLng)) return
    if (fitKey !== undefined) return
    map.setView([centerLat, centerLng], zoom, { animate: false })
  }, [centerLat, centerLng, zoom, fitKey])

  // Sync overlays (circles, polylines, markers)
  useEffect(() => {
    const map = mapRef.current
    const overlay = overlayRef.current
    if (!map || !overlay) return

    overlay.clearLayers()
    const bounds = L.latLngBounds([])

    for (const c of circles) {
      if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng) || !Number.isFinite(c.radiusM) || c.radiusM <= 0) continue
      const circle = L.circle([c.lat, c.lng], {
        radius: c.radiusM,
        color: c.color || '#2f5f8f',
        weight: 2,
        fillColor: c.fillColor || c.color || '#2f5f8f',
        fillOpacity: c.fillOpacity ?? 0.1,
      })
      if (c.label) circle.bindTooltip(escapeHtml(c.label))
      circle.addTo(overlay)
      bounds.extend([c.lat, c.lng])
    }

    for (const pl of polylines) {
      const valid = pl.points.filter(([la, ln]) => Number.isFinite(la) && Number.isFinite(ln))
      if (valid.length < 2) continue
      const line = L.polyline(valid, {
        color: pl.color || '#047857',
        weight: pl.weight ?? 4,
        opacity: pl.opacity ?? 0.88,
        dashArray: pl.dashArray,
      })
      line.addTo(overlay)
      for (const pt of valid) bounds.extend(pt)
    }

    for (const m of markers) {
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) continue
      const marker = L.marker([m.lat, m.lng], {
        icon: makeMarkerIcon(m),
        draggable: Boolean(m.draggable),
        zIndexOffset: m.selected ? 1000 : m.kind === 'sos' ? 950 : m.kind === 'agent' ? 850 : m.kind === 'target' || m.kind === 'pin' ? 750 : 0,
      })
      const tipHtml = m.sublabel
        ? `<div style="font-weight:700">${escapeHtml(m.label)}</div><div style="font-size:11px;opacity:0.85">${escapeHtml(m.sublabel)}</div>`
        : escapeHtml(m.label)
      marker.bindTooltip(tipHtml, { direction: 'top', offset: [0, -10] })
      if (m.onClick) marker.on('click', () => m.onClick?.())
      if (m.draggable && m.onDragEnd) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng()
          m.onDragEnd?.(pos.lat, pos.lng)
        })
      }
      marker.addTo(overlay)
      bounds.extend([m.lat, m.lng])
    }

    if (fitKey !== undefined && fitKey !== lastFitKeyRef.current && bounds.isValid()) {
      lastFitKeyRef.current = fitKey
      if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
        map.setView(bounds.getCenter(), Math.min(15, maxFitZoom))
      } else {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: maxFitZoom })
      }
    }
  }, [markers, polylines, circles, fitKey, maxFitZoom])

  // Re-invalidate when toggling fullscreen
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const t = window.setTimeout(() => map.invalidateSize({ animate: false }), 80)
    return () => window.clearTimeout(t)
  }, [fullscreen])

  // Close fullscreen on Escape
  useEffect(() => {
    if (!fullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen])

  const fitAll = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    const b = L.latLngBounds([])
    for (const m of markers) if (Number.isFinite(m.lat) && Number.isFinite(m.lng)) b.extend([m.lat, m.lng])
    for (const pl of polylines) for (const pt of pl.points) if (Number.isFinite(pt[0]) && Number.isFinite(pt[1])) b.extend(pt)
    if (b.isValid()) {
      if (b.getNorthEast().equals(b.getSouthWest())) map.setView(b.getCenter(), Math.min(15, maxFitZoom))
      else map.fitBounds(b, { padding: [36, 36], maxZoom: maxFitZoom })
    } else {
      map.setView(DUBAI_CENTER, 11)
    }
  }, [markers, polylines, maxFitZoom])

  const locateMe = useCallback(() => {
    setLocateError('')
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocateError('Location services are unavailable in this browser.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocating(false)
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        const acc = Math.round(pos.coords.accuracy || 20)
        mapRef.current?.setView([lat, lng], 16)
        onLocate?.(lat, lng, acc)
      },
      err => {
        setLocating(false)
        setLocateError(err.message || 'Could not acquire live GPS fix.')
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }, [onLocate])

  const styleOptions: MapBasemapId[] = ['street', 'hybrid', 'satellite', 'dark']

  return (
    <div
      ref={wrapperRef}
      className={`${fullscreen ? 'fixed inset-0 z-[1200] bg-white dark:bg-[#0f172a] p-3 flex flex-col' : 'relative'} ${className}`}
    >
      <div
        className={`relative w-full overflow-hidden ${fullscreen ? 'flex-1 rounded-2xl border border-line' : heightClass} bg-[#e6eef3]`}
        role="region"
        aria-label={ariaLabel}
      >
        <div ref={containerRef} className="w-full h-full z-0" />

        {/* Map Controls Overlay: Style Switcher + Fit + Locate + Fullscreen */}
        {showControls && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 z-[400] flex flex-wrap items-center justify-end gap-1.5">
            <div
              className="pointer-events-auto inline-flex items-center rounded-xl border border-slate-300/90 bg-white/95 p-0.5 shadow-md backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
              role="group"
              aria-label="Map style"
            >
              <span className="px-1.5 text-slate-500 hidden sm:inline-flex" aria-hidden="true">
                <Layers size={13} />
              </span>
              {styleOptions.map(s => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={style === s}
                  onClick={() => setStyle(s)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold border-0 cursor-pointer transition ${
                    style === s
                      ? 'bg-[#2f5f8f] text-white shadow-xs'
                      : 'bg-transparent text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {MAP_BASEMAPS[s].label}
                </button>
              ))}
            </div>

            {markers.length > 0 && (
              <button
                type="button"
                onClick={fitAll}
                aria-label="Fit all pins in view"
                title="Fit all pins"
                className="pointer-events-auto inline-flex h-8 items-center gap-1 rounded-xl border border-slate-300/90 bg-white/95 px-2.5 text-[11px] font-bold text-slate-700 shadow-md hover:bg-slate-50 cursor-pointer dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200"
              >
                <Crosshair size={13} />
                <span className="hidden sm:inline">Fit</span>
              </button>
            )}

            {showLocate && (
              <button
                type="button"
                onClick={locateMe}
                disabled={locating}
                aria-label="Center map on my live GPS location"
                title="My live GPS location"
                className="pointer-events-auto inline-flex h-8 items-center gap-1 rounded-xl border border-slate-300/90 bg-white/95 px-2.5 text-[11px] font-bold text-slate-700 shadow-md hover:bg-slate-50 cursor-pointer disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200"
              >
                <LocateFixed size={13} className={locating ? 'animate-spin text-[#096ca3]' : ''} />
                <span className="hidden sm:inline">{locating ? 'GPS…' : 'My GPS'}</span>
              </button>
            )}

            {showFullscreen && (
              <button
                type="button"
                onClick={() => setFullscreen(f => !f)}
                aria-label={fullscreen ? 'Exit fullscreen map' : 'Open fullscreen map'}
                title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-300/90 bg-white/95 text-slate-700 shadow-md hover:bg-slate-50 cursor-pointer dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200"
              >
                {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
            )}
          </div>
        )}

        {/* Tile Error or Locate Error Banner */}
        {(tileStatus === 'error' || locateError) && (
          <div
            role="alert"
            className="absolute bottom-2.5 left-2.5 right-2.5 z-[450] flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs font-medium text-amber-900 shadow-md"
          >
            <AlertTriangle size={14} className="shrink-0 text-amber-600" />
            <span>
              {locateError ||
                'Map imagery could not be reached from this network. Check your internet connection or switch to another map layer.'}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
