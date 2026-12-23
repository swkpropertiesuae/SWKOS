/**
 * Shared UAE coordinate resolution, distance math, and navigation deep-links.
 * Used identically across server map APIs, web LiveMap components, and mobile.
 */
import { UAE_COMMUNITIES } from './uae-catalog/communities'

export const DUBAI_CENTER: [number, number] = [25.2048, 55.2708]
export const SWK_HQ_DEFAULT = { lat: 25.213925, lng: 55.277978, name: 'SWK Properties HQ · Al Saqr Business Tower, SZR' }

export const EMIRATE_CENTERS: Record<string, { lat: number; lng: number }> = {
  dubai: { lat: 25.2048, lng: 55.2708 },
  'abu dhabi': { lat: 24.4539, lng: 54.3773 },
  sharjah: { lat: 25.3463, lng: 55.4209 },
  ajman: { lat: 25.4052, lng: 55.5136 },
  'umm al quwain': { lat: 25.5647, lng: 55.5552 },
  'ras al khaimah': { lat: 25.7895, lng: 55.9432 },
  fujairah: { lat: 25.1288, lng: 56.3265 },
}

export function parseCoordPair(latRaw: unknown, lngRaw: unknown): { lat: number; lng: number } | null {
  if (latRaw === null || latRaw === undefined || latRaw === '' || lngRaw === null || lngRaw === undefined || lngRaw === '') {
    return null
  }
  const lat = Number(latRaw)
  const lng = Number(lngRaw)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return null
  return { lat, lng }
}

const COMMUNITY_INDEX = UAE_COMMUNITIES.map(c => ({
  name: c.name,
  nameLow: c.name.toLowerCase(),
  slug: c.slug,
  codeLow: c.code.toLowerCase(),
  emirate: c.emirate,
  lat: c.lat,
  lng: c.lng,
}))

export function resolveCommunityCoords(hint?: string | null, emirate?: string | null): { lat: number; lng: number; matched: string } | null {
  const raw = String(hint || '').trim().toLowerCase()
  if (raw) {
    // Exact name/code/slug match first
    for (const c of COMMUNITY_INDEX) {
      if (c.nameLow === raw || c.codeLow === raw || c.slug === raw) {
        return { lat: c.lat, lng: c.lng, matched: c.name }
      }
    }
    // Substring match (prefer longer community names to avoid false hits like "jlt" inside words)
    let best: (typeof COMMUNITY_INDEX)[number] | null = null
    for (const c of COMMUNITY_INDEX) {
      if (c.nameLow.length >= 4 && (raw.includes(c.nameLow) || c.nameLow.includes(raw))) {
        if (!best || c.nameLow.length > best.nameLow.length) best = c
      }
    }
    if (best) return { lat: best.lat, lng: best.lng, matched: best.name }
    // Common Dubai / UAE abbreviations
    const aliases: Array<[RegExp, string]> = [
      [/\bjvc\b/i, 'Jumeirah Village Circle'],
      [/\bjvt\b/i, 'Jumeirah Village Triangle'],
      [/\bjlt\b/i, 'Jumeirah Lakes Towers'],
      [/\bjbr\b/i, 'Jumeirah Beach Residence'],
      [/\bdifc\b/i, 'DIFC'],
      [/\bmbr\b/i, 'MBR City'],
      [/\bdso\b/i, 'Dubai Silicon Oasis'],
      [/\bdip\b/i, 'Dubai Investment Park'],
      [/\bszr\b|sheikh zayed/i, 'Downtown Dubai'],
      [/marina/i, 'Dubai Marina'],
      [/palm/i, 'Palm Jumeirah'],
      [/downtown|burj khalifa/i, 'Downtown Dubai'],
      [/business bay/i, 'Business Bay'],
      [/creek/i, 'Dubai Creek Harbour'],
      [/hills/i, 'Dubai Hills Estate'],
      [/ranches/i, 'Arabian Ranches'],
      [/damac lagoons/i, 'DAMAC Lagoons'],
      [/damac hills/i, 'DAMAC Hills'],
      [/saadiyat/i, 'Saadiyat Island'],
      [/yas island|\byas\b/i, 'Yas Island'],
      [/reem/i, 'Al Reem Island'],
      [/oud metha|al karama|bur dubai/i, 'Downtown Dubai'],
    ]
    for (const [rx, target] of aliases) {
      if (rx.test(raw)) {
        const hit = COMMUNITY_INDEX.find(c => c.nameLow.includes(target.toLowerCase()))
        if (hit) return { lat: hit.lat, lng: hit.lng, matched: hit.name }
      }
    }
  }
  const emKey = String(emirate || '').trim().toLowerCase()
  if (emKey && EMIRATE_CENTERS[emKey]) {
    return { ...EMIRATE_CENTERS[emKey]!, matched: emirate || 'UAE' }
  }
  return null
}

/** Deterministic small visual offset (~25–90m) when multiple records share a community centroid so markers don't stack invisibly. */
export function deterministicJitter(lat: number, lng: number, seed: number, radiusDeg = 0.0008): { lat: number; lng: number } {
  const angle = ((seed * 137.508) % 360) * (Math.PI / 180)
  const r = radiusDeg * (0.35 + ((seed * 29) % 65) / 100)
  return {
    lat: Number((lat + Math.sin(angle) * r).toFixed(6)),
    lng: Number((lng + Math.cos(angle) * r).toFixed(6)),
  }
}

export function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const R = 6371000
  const dLat = rad(bLat - aLat)
  const dLng = rad(bLng - aLng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '—'
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(2)} km`
}

export function googleMapsNavUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`
}

export function googleMapsViewUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`
}

export function wazeNavUrl(lat: number, lng: number): string {
  return `https://waze.com/ul?ll=${encodeURIComponent(`${lat},${lng}`)}&navigate=yes`
}
