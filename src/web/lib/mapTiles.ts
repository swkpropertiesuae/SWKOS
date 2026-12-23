import L from 'leaflet'

export type MapBasemapId = 'street' | 'hybrid' | 'satellite' | 'dark'

export interface BasemapSpec {
  id: MapBasemapId
  label: string
  baseUrl: string
  overlays?: Array<{ url: string; opacity?: number }>
  attribution: string
  maxNativeZoom: number
}

/**
 * Production-compliant map basemaps that work cleanly under strict
 * `Referrer-Policy: no-referrer` and `script-src 'self'` CSP with zero API keys
 * (avoiding OpenStreetMap's volunteer tile server 403 blocks).
 */
export const MAP_BASEMAPS: Record<MapBasemapId, BasemapSpec> = {
  street: {
    id: 'street',
    label: 'Street',
    baseUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, OpenStreetMap contributors',
    maxNativeZoom: 18,
  },
  hybrid: {
    id: 'hybrid',
    label: 'Hybrid',
    baseUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    overlays: [
      {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        opacity: 0.85,
      },
      {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        opacity: 1,
      },
    ],
    attribution: 'Imagery &copy; Esri &mdash; Maxar, Earthstar Geographics, GIS User Community',
    maxNativeZoom: 18,
  },
  satellite: {
    id: 'satellite',
    label: 'Satellite',
    baseUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Imagery &copy; Esri &mdash; Maxar, Earthstar Geographics',
    maxNativeZoom: 18,
  },
  dark: {
    id: 'dark',
    label: 'Dark',
    baseUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    overlays: [
      {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        opacity: 0.95,
      },
    ],
    attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, OpenStreetMap contributors',
    maxNativeZoom: 16,
  },
}

const FALLBACK_TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'

export function createBasemapGroup(
  style: MapBasemapId,
  onTileStatus?: (state: 'ok' | 'fallback' | 'error') => void,
): L.LayerGroup {
  const spec = MAP_BASEMAPS[style] ?? MAP_BASEMAPS.street
  const group = L.layerGroup()
  let errorCount = 0
  let loadedCount = 0
  let switchedToFallback = false

  const primary = L.tileLayer(spec.baseUrl, {
    attribution: spec.attribution,
    maxZoom: 20,
    maxNativeZoom: spec.maxNativeZoom,
    crossOrigin: true,
  })

  primary.on('tileload', () => {
    loadedCount++
    if (loadedCount === 1 && !switchedToFallback) onTileStatus?.('ok')
  })

  primary.on('tileerror', () => {
    errorCount++
    if (!switchedToFallback && errorCount >= 4 && loadedCount === 0) {
      switchedToFallback = true
      onTileStatus?.('fallback')
      let fbErr = 0
      let fbOk = 0
      const fb = L.tileLayer(FALLBACK_TILE_URL, {
        attribution: 'Tiles &copy; Esri &mdash; World Topo Map',
        maxZoom: 20,
        maxNativeZoom: 18,
        crossOrigin: true,
      })
      fb.on('tileload', () => {
        fbOk++
        if (fbOk === 1) onTileStatus?.('ok')
      })
      fb.on('tileerror', () => {
        fbErr++
        if (fbErr >= 4 && fbOk === 0) onTileStatus?.('error')
      })
      group.addLayer(fb)
    }
  })

  group.addLayer(primary)
  for (const ov of spec.overlays ?? []) {
    group.addLayer(
      L.tileLayer(ov.url, {
        maxZoom: 20,
        maxNativeZoom: spec.maxNativeZoom,
        opacity: ov.opacity ?? 1,
        crossOrigin: true,
      }),
    )
  }

  return group
}
