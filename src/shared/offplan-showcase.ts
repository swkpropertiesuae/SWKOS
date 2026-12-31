/**
 * Canonical shared types & URL helpers for SWK Properties Off-Plan Showcase Engine (`/p/:slug`).
 * Consumed by backend (`promo.ts`, `showcase-profiles/*`), frontend (`PromoterShowcasePage.tsx`,
 * `components/showcase/*`, `OffPlanPage.tsx`, `ShareWithClient.tsx`), and standalone static exporter.
 */

export type PricingSource =
  | 'developer_launch'
  | 'os_inventory'
  | 'dld_median'
  | 'os_starting_price'
  | 'on_request'

export type ShowcaseUnitCategory = 'studio' | '1' | '2' | '3+' | 'ph' | 'retail' | 'villa' | 'office'

export interface ShowcaseFloorPlan {
  url: string
  label: string
  areaSqft?: number | null
  internalSqft?: number | null
  balconySqft?: number | null
  view?: string | null
  floor?: string | null
}

export interface ShowcaseUnitScheduleRow {
  date: string
  pct: string
  amountAed: number
  cumulative?: string
  highlight?: boolean
}

export interface ShowcaseUnit {
  id: string
  category: ShowcaseUnitCategory
  title: string
  subtitle?: string
  view?: string | null
  levels?: string | null
  areaMinSqft?: number | null
  areaMaxSqft?: number | null
  internalSqft?: number | null
  balconySqft?: number | null
  priceAed: number | null
  avgPriceAed?: number | null
  cashPriceAed?: number | null
  pricePerSqft?: number | null
  salesCount12m?: number | null
  priceBasisLabel?: string
  unitsCount?: number | null
  convertible?: boolean
  features: string[]
  floorPlans: ShowcaseFloorPlan[]
  schedule?: ShowcaseUnitScheduleRow[]
}

export interface ShowcaseAmenityGroup {
  key: string
  label: string
  image?: string | null
  items: string[]
}

export interface ShowcaseMilestone {
  pct: number
  label: string
  timing?: string
  phase: 'book' | 'mid' | 'hand' | 'after'
}

export interface ShowcaseDestination {
  name: string
  mins: number
  category?: string
  note?: string
}

export interface ShowcaseKpi {
  value: number | string
  suffix?: string
  label: string
  sub?: string
}

export interface GoldenVisaBundle {
  enabled: boolean
  title: string
  subtitle: string
  totalPriceAed: number
  items: string[]
  note: string
}

export interface ShowcaseBlock {
  shortName: string
  tagline: string
  heroEmoji: string
  configuration?: string | null
  totalUnitsLabel?: string | null
  dldProjectNo?: string | null
  constructionPct: number | null
  statusBadge: string
  pricingSource: PricingSource
  pricingDisclosure: string | null
  highlights: string[]
  kpis: ShowcaseKpi[]
  unitCatalog: ShowcaseUnit[]
  amenityGroups: ShowcaseAmenityGroup[]
  films: {
    launchUrl: string | null
    reelUrl: string | null
    posterUrl: string
    reelPosterUrl?: string | null
    durationSec?: number | null
    narrated?: boolean
    slides: Array<{ url: string; caption: string }>
  }
  paymentSchedule: {
    label: string
    headline: string
    dldFeePct: number
    adminFeeNote?: string | null
    milestones: ShowcaseMilestone[]
  }
  goldenVisaBundle?: GoldenVisaBundle | null
  location: {
    area: string
    summary: string
    highlights: string[]
    mapCoords: [number, number] | null
    googleMapsUrl: string | null
    destinations: ShowcaseDestination[]
  }
  eoi: {
    headline: string
    subtitle: string
    tiers: Array<{ label: string; amount: string }>
    priorityNote: string
  }
  downloads: {
    brochurePdf: string
    paymentPlanPdf: string
    presentationPptx: string
    launchFilm: string | null
    verticalReel: string | null
  }
  whatsappMessage: string
  /** the page on projects.swk.properties that clients get */
  shareUrl: string
  brand: {
    navy: string
    royalNavy: string
    cerulean: string
    luminousSky: string
    champagne: string
    warmStone: string
  }
}

export interface LegacyPromoTypology {
  key: string
  label: string
  subtitle: string
  priceAed: number
  monthlyAed: number
  monthlyNote: string
  dldMedianAed: number
  discountPct: string
  ejariRentRange: string
  grossYieldRange: string
  areaSqft: string
  floorPlanUrl: string
  schedule: Array<{ date: string; pct: string; amountAed: number; cumulative: string; highlight?: boolean }>
}

export interface PromoShowcasePayload {
  slug: string
  theme: string
  brandAssets: {
    logoWhite: string | null
    logoBurgundy: string | null
    sunburstOrange: string | null
    sunburstGold: string | null
    desertSilkBg: string | null
  } | null
  project: {
    id: number
    reference: string
    title: string
    subtitle: string
    developer: string
    community: string
    emirate: string
    handover: string
    paymentPlan: string
    paymentPlanSummary: string
    fromPrice: number | null
    unitMix: string
    roiPercent: number | null
    tenure: string
    furnishing: string
    promoBadge: string
    promoHeadline: string
    description: string
    amenities: string[]
    features: string[]
    tourUrl: string | null
    photos: Array<{ url: string; title: string; category: string }>
    floorPlans: Array<{ url: string; title: string; category: string }>
    videoUrl: string | null
    brochureUrl: string | null
    paymentPlanPdfUrl: string | null
    pptUrl: string | null
  }
  typologies: LegacyPromoTypology[]
  driveTimes: Array<{ mins: string; place: string; note: string }>
  dldProof: Array<{ metric: string; label: string; sub: string }>
  promoter: {
    name: string
    title: string
    phone: string
    whatsappDigits: string
    whatsappUrl: string
    email: string
    location: string
    reraOrn: string
    detLicense: string
    address: string
  }
  showcase: ShowcaseBlock
}

export const SWK_BRAND_2026 = {
  navy: '#0E1925',
  royalNavy: '#0C2645',
  slate: '#162436',
  cerulean: '#1273C5',
  coastal: '#2A92CE',
  luminousSky: '#60C6F4',
  silver: '#8997A4',
  champagne: '#B5A180',
  warmStone: '#F6F4EF',
  white: '#FFFFFF',
} as const

export const DLD_MEDIAN_DISCLOSURE = "DLD Registered Median — confirm today's developer price"

export function normalizeShowcaseSlug(raw: string): string {
  return String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96)
}

export function showcasePath(
  slug: string,
  opts?: { by?: string | null; ref?: string | null },
): string {
  const clean = normalizeShowcaseSlug(slug) || 'project'
  const params: string[] = []
  const by = String(opts?.by ?? '').trim()
  const ref = String(opts?.ref ?? '').trim()
  if (by) params.push(`by=${encodeURIComponent(by)}`)
  if (ref) params.push(`ref=${encodeURIComponent(ref)}`)
  return `/p/${clean}${params.length ? `?${params.join('&')}` : ''}`
}
