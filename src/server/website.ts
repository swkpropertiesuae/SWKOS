/**
 * Website (swkpropertiesuae.com) inventory, promotions and deploy.
 *
 * - seedWebsiteContent(): first start only, imports the live website inventory (57 listings) and the
 *   "Trending" spotlight deals that were copied from the website repo into ./seed/website/*.json.
 * - buildWebsiteExport(): turns the OS rows back into the website's own JSON shapes.
 * - deployWebsite(): one Git commit to the website repo (src/data/listings-expanded.json + src/data/promotions.json).
 *   Merging into main is what deploys the website (Cloudflare Workers Builds + Vercel), so a commit = a deploy.
 *   Optional WEBSITE_DEPLOY_HOOK_URL is called afterwards for hosts that deploy from a hook instead.
 *
 * Secrets come from the environment only (never the database): WEBSITE_GITHUB_TOKEN (fine-grained token with
 * Contents: read & write on the website repo), WEBSITE_GITHUB_REPO (default swkpropertiesuae/swkpropertiesuae.com),
 * WEBSITE_GITHUB_BRANCH (default main), WEBSITE_DEPLOY_HOOK_URL (optional).
 */
import fs from 'node:fs'
import path from 'node:path'
import { config } from './config'
import { q, inDemo } from './db'
import { createRecord, getDef, patchRecord, SYSTEM_CTX } from './engine'
import { getSetting } from './settings'
import { HttpError, fromCents, nowIso } from './util'
import { assertSafeExternalUrl } from './lib/net-guard'
import { WEBSITE_URL } from '../shared/entities/website'
import { normalizeMediaList } from '../shared/media'
import { SWK_TEAM_PROFILES, type SwkTeamProfile } from './team-profiles'
import { assertZeroShabibPublicPayload, findShabibViolations, isRestrictedPublicProfile } from '../shared/zero-shabib-guard'
import seedListings from './seed/website/listings.json'
import seedPromotions from './seed/website/promotions.json'
import { SWK_COMPANY_PHONE } from '../shared/corporate-footer'

const SEED_KEY = 'seed:website_content_v1'
const LAST_DEPLOY_KEY = 'website:last_deploy'
const LAST_PULL_KEY = 'website:last_pull'
const SITE_UPDATES_KEY = 'website:site_updates'
const COMPANY_PHONE = SWK_COMPANY_PHONE.replace(/\s+/g, '')
const OFFICE_GEO = { lat: 25.213925, lng: 55.277978 }

export interface WebsiteSiteUpdates {
  announcement: string
  hero_offer_badge: string
  hero_offer_title: string
  hero_offer_subtitle: string
  hero_offer_cta_label: string
  hero_offer_cta_href: string
  updated_at: string
}

const DEFAULT_SITE_UPDATES: WebsiteSiteUpdates = {
  announcement: '18+ Years UAE Experience · Direct Master Developer Access · Nakheel, Emaar, Binghatti, DAMAC, Azizi, Tarrad & More Across the UAE',
  hero_offer_badge: '0% Primary Buyer Fee',
  hero_offer_title: 'Direct Dubai Off-Plan & Verified Ready Allocations',
  hero_offer_subtitle: 'Updated directly from SWK Properties OS · RERA ORN 51517 · 25th Floor, Al Saqr Business Tower, Sheikh Zayed Road',
  hero_offer_cta_label: 'Explore Featured Deals',
  hero_offer_cta_href: '/off-plan',
  updated_at: '2026-12-01T00:00:00.000Z',
}

function enforceZeroShabib(payload: unknown, label: string) {
  try {
    assertZeroShabibPublicPayload(payload, label)
  } catch (e: any) {
    throw new HttpError(400, e?.message || 'Blocked by public website privacy lock.')
  }
}

function safeSiteHref(href: string, fallback = '/off-plan'): string {
  const s = String(href || '').trim()
  if (!s) return fallback
  if (s.startsWith('/') && !s.startsWith('//')) return s
  if (/^https?:\/\//i.test(s)) return s
  throw new HttpError(400, 'CTA link must be a relative path (/...) or an http(s):// URL')
}

export function getWebsiteSiteUpdates(): WebsiteSiteUpdates {
  const raw = q.val<string>(`SELECT value FROM settings WHERE key = ?`, SITE_UPDATES_KEY)
  const parsed = raw ? asJson(raw) : {}
  const merged: WebsiteSiteUpdates = {
    announcement: String(parsed.announcement || DEFAULT_SITE_UPDATES.announcement),
    hero_offer_badge: String(parsed.hero_offer_badge || DEFAULT_SITE_UPDATES.hero_offer_badge),
    hero_offer_title: String(parsed.hero_offer_title || DEFAULT_SITE_UPDATES.hero_offer_title),
    hero_offer_subtitle: String(parsed.hero_offer_subtitle || DEFAULT_SITE_UPDATES.hero_offer_subtitle),
    hero_offer_cta_label: String(parsed.hero_offer_cta_label || DEFAULT_SITE_UPDATES.hero_offer_cta_label),
    hero_offer_cta_href: String(parsed.hero_offer_cta_href || DEFAULT_SITE_UPDATES.hero_offer_cta_href),
    updated_at: String(parsed.updated_at || DEFAULT_SITE_UPDATES.updated_at),
  }
  if (findShabibViolations(merged, 'website_site_updates').length) {
    return { ...DEFAULT_SITE_UPDATES }
  }
  return merged
}

export function saveWebsiteSiteUpdates(patch: Partial<WebsiteSiteUpdates>): WebsiteSiteUpdates {
  const cur = getWebsiteSiteUpdates()
  const next: WebsiteSiteUpdates = {
    announcement: String(patch.announcement ?? cur.announcement).trim() || DEFAULT_SITE_UPDATES.announcement,
    hero_offer_badge: String(patch.hero_offer_badge ?? cur.hero_offer_badge).trim(),
    hero_offer_title: String(patch.hero_offer_title ?? cur.hero_offer_title).trim(),
    hero_offer_subtitle: String(patch.hero_offer_subtitle ?? cur.hero_offer_subtitle).trim(),
    hero_offer_cta_label: String(patch.hero_offer_cta_label ?? cur.hero_offer_cta_label).trim() || 'Explore Offers',
    hero_offer_cta_href: safeSiteHref(String(patch.hero_offer_cta_href ?? cur.hero_offer_cta_href), '/off-plan'),
    updated_at: nowIso(),
  }
  enforceZeroShabib(next, 'website_site_updates')
  q.run(
    `INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    SITE_UPDATES_KEY,
    JSON.stringify(next),
    next.updated_at,
  )
  return next
}

const lines = (v: unknown): string[] => String(v ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
const asJson = (v: unknown): Record<string, any> => {
  if (v && typeof v === 'object') return v as Record<string, any>
  try { return v ? JSON.parse(String(v)) : {} } catch { return {} }
}
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function seedWebsiteContent() {
  if (q.val(`SELECT 1 FROM settings WHERE key = ?`, SEED_KEY)) return
  if (!q.val(`SELECT 1 FROM website_listings WHERE deleted_at IS NULL LIMIT 1`)) {
    ;(seedListings as Record<string, any>[]).forEach((l, i) => {
      createRecord(getDef('website_listings'), {
        reference: l.reference, slug: l.slug, title: l.title, subtitle: l.subtitle, purpose: l.purpose, status: l.status,
        property_type: l.propertyType, published: true, hot_offer: false, badge: l.badge ?? null, sort_order: (i + 1) * 10,
        community: l.community, community_slug: l.communitySlug, building: l.building, developer: l.developer, developer_slug: l.developerSlug,
        price_aed: l.priceAed, bedrooms: l.bedrooms, bathrooms: l.bathrooms, area_sqft: l.areaSqFt, furnished: l.furnished, completion: l.completion,
        handover: l.handover, payment_plan: l.paymentPlan ?? null, down_payment_pct: l.downPaymentPct ?? null, service_charge_per_sqft: l.serviceChargePerSqFt,
        agent_slug: l.agentSlug, image_url: l.images?.[0] ?? '', description: (l.description ?? []).join('\n'), features: (l.features ?? []).join('\n'),
        listed_at: l.listedAt, payload: l,
      }, SYSTEM_CTX)
    })
  }
  if (!q.val(`SELECT 1 FROM website_promotions WHERE deleted_at IS NULL LIMIT 1`)) {
    ;(seedPromotions as Record<string, any>[]).forEach((p, i) => {
      createRecord(getDef('website_promotions'), {
        title: p.title, short_title: p.shortTitle ?? null, eyebrow: p.eyebrow, tab: p.tab, active: true, sort_order: (i + 1) * 10, developer: p.developer, community: p.community,
        price_guide: p.priceGuide, plan_highlight: p.planHighlight, image: p.image, href: p.href, benefits: (p.benefits ?? []).join('\n'),
      }, SYSTEM_CTX)
    })
  }
  q.run(`DELETE FROM audit_log WHERE user_id IS NULL AND action = 'create' AND entity IN ('website_listings','website_promotions')`)
  q.run(`INSERT INTO audit_log(at, user_id, user_name, entity, record_id, record_label, action, changes, ip) VALUES (?,?,?,?,?,?,?,?,?)`, nowIso(), null, 'System', 'website_listings', 0, 'Imported live website inventory & spotlight', 'import', null, null)
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, SEED_KEY, nowIso())
}

/**
 * One-time, at the Owner's request (26 Dec 2026): takes the buy and rent listings of the first website import, and one
 * rental approved from the inventory, off the public feed. They carry no verified DLD permit. They stay in Website Studio as hidden.
 */
export function unpublishOldBuyRentListings(): number {
  const key = 'website:unpublish_buy_rent_v1'
  if (q.val(`SELECT 1 FROM settings WHERE key = ?`, key)) return 0
  const slugs = new Set((seedListings as Record<string, any>[]).filter(l => l.purpose !== 'off-plan').map(l => l.slug))
  slugs.add('2-br-apartment-in-saleh-bin-lahej-building-341-al-barsha-109232-i5tnli')
  const rows = q.all<{ id: number; slug: string }>(`SELECT id, slug FROM website_listings WHERE deleted_at IS NULL AND published = 1 AND purpose <> 'off-plan'`).filter(r => slugs.has(r.slug))
  for (const r of rows) {
    patchRecord(getDef('website_listings'), Number(r.id), { published: false }, SYSTEM_CTX)
    for (const p of q.all<{ id: number }>(`SELECT id FROM portal_listings WHERE deleted_at IS NULL AND website_listing_id = ?`, r.id)) patchRecord(getDef('portal_listings'), Number(p.id), { website_approval_status: 'Not Submitted' }, SYSTEM_CTX)
  }
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, nowIso())
  return rows.length
}

const fmtAed = (n: number) => (n >= 1_000_000 ? `AED ${(n / 1_000_000).toFixed(n % 1_000_000 ? 2 : 0).replace(/\.?0+$/, '')}M` : `AED ${Math.round(n).toLocaleString('en-US')}`)

/** Convert OS SwkTeamProfile rows into swkpropertiesuae.com's exact src/data/team.json shape. */
export function toWebsiteTeamJson(profiles: readonly SwkTeamProfile[]) {
  return profiles
    .filter(p => p.onWebsite && !isRestrictedPublicProfile(p))
    .map(p => {
      const photo = p.photo.replace(/^\/?img\//, '')
      const entry: Record<string, any> = {
        name: p.name,
        role: p.title,
        photo,
      }
      if (p.phone) entry.phone = p.phone
      if (p.phoneDisplay) entry.phoneDisplay = p.phoneDisplay
      if (p.whatsappUrl) entry.whatsappUrl = p.whatsappUrl
      entry.languages = p.languages
      entry.addonLanguages = []
      entry.bio = p.bio
      entry.dealsCount = p.deals
      entry.experienceYears = p.experience
      entry.topDevelopers = p.developers
      entry.keyProjects = p.projects
      entry.specialties = p.specialties
      entry.brn = p.brn ?? ''
      if (p.bayutUrl) entry.bayutUrl = p.bayutUrl
      return entry
    })
}

/** Rows -> the website's PropertyListing[], TrendingDeal[], and TeamMember[] shapes. */
export function buildWebsiteExport() {
  const today = nowIso().slice(0, 10)
  const rows = q.all<Record<string, any>>(`SELECT * FROM website_listings WHERE deleted_at IS NULL AND published = 1`)
  rows.sort((a, b) => Number(!!b.hot_offer) - Number(!!a.hot_offer) || (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9) || String(b.listed_at ?? '').localeCompare(String(a.listed_at ?? '')))
  const problems: string[] = []
  const listings = rows.map(r => {
    const base = asJson(r.payload)
    const mediaList = normalizeMediaList(r.media)
    const mediaPhotos = mediaList.filter(m => m.kind === 'photo').map(m => m.url)
    const mediaVideos = mediaList.filter(m => m.kind === 'video').map(m => ({ title: m.title || 'Project Video', url: m.url, category: m.category }))
    const mediaTours3d = mediaList.filter(m => m.kind === 'tour3d').map(m => ({ title: m.title || '3D / 360° Tour', url: m.url, category: m.category }))
    const mediaFloorPlans = mediaList.filter(m => m.kind === 'floorplan').map(m => ({ title: m.title || 'Floor Plan', url: m.url, category: m.category }))
    const mediaBrochures = mediaList.filter(m => m.kind === 'brochure').map(m => ({ title: m.title || 'Brochure', url: m.url, category: m.category }))
    const agent = SWK_TEAM_PROFILES.find(p => p.slug === r.agent_slug) ?? SWK_TEAM_PROFILES.find(p => p.slug === 'mohammad-haseeb')!
    const area = Number(r.area_sqft) || 0
    const cleanPublic = (u: unknown): string | undefined => {
      const s = String(u ?? '').trim()
      if (!s || s.startsWith('/api/catalog-kit/') || s.startsWith('/api/files/')) return undefined
      if (/^javascript:|^data:|^vbscript:/i.test(s)) return undefined
      if (s.startsWith('/media/') && config.baseUrl) return `${config.baseUrl.replace(/\/$/, '')}${s}`
      return s
    }
    const image = cleanPublic(r.image_url || mediaPhotos[0] || base.images?.[0]) || ''
    if (!image) problems.push(`${r.reference}: add a main image`)
    if (!r.slug) problems.push(`${r.reference}: add a URL slug`)
    const images = [...new Set([image, ...mediaPhotos.map(cleanPublic), ...((base.images ?? []) as string[]).map(cleanPublic)].filter(Boolean) as string[])]
    const out: Record<string, any> = {
      views: [], amenities: [], accessibility: [], petPolicy: 'Subject to landlord approval', nearMetro: false, isRender: false,
      agentLanguages: agent.languages, lat: OFFICE_GEO.lat, lng: OFFICE_GEO.lng, mapZone: 'central', parkingSpaces: 1,
      floorPlan: { label: `${r.property_type} Floor Plate · ${area.toLocaleString('en-US')} sq ft`, totalAreaSqFt: area, internalSqFt: area, balconySqFt: 0, rooms: [] },
      dld: { permitNumber: '', permitIssued: '', permitExpiry: '', orn: '51517', brn: '', madmounQrId: '', verificationUrl: '', permitVerified: false },
      ...base,
      slug: r.slug, reference: r.reference, title: r.title, subtitle: r.subtitle ?? '', purpose: r.purpose, status: r.status, propertyType: r.property_type,
      communitySlug: r.community_slug || slugify(String(r.community ?? '')), community: r.community, building: r.building ?? '',
      developerSlug: r.developer_slug || slugify(String(r.developer ?? '')), developer: r.developer ?? '',
      priceAed: Number(fromCents(r.price_aed)) || 0, bedrooms: Number(r.bedrooms) || 0, bathrooms: Number(r.bathrooms) || 0, areaSqFt: area,
      furnished: r.furnished || 'Unfurnished', completion: r.completion || 'Ready', handover: r.handover ?? '',
      serviceChargePerSqFt: Number(r.service_charge_per_sqft) || 0,
      ...(base.agentSlug === agent.slug // someone who left is never published: the listing goes to the Operations Manager
        ? { agentSlug: base.agentSlug, agentName: base.agentName, agentRole: base.agentRole }
        : { agentSlug: agent.slug, agentName: agent.name, agentRole: agent.title, agentLanguages: agent.languages }),
      agentPhone: base.agentPhone ?? COMPANY_PHONE,
      lastChecked: today, listedAt: r.listed_at || today, images, description: lines(r.description), features: lines(r.features),
    }
    const pubVideo = cleanPublic(r.video_url || mediaVideos[0]?.url)
    const pubTour = cleanPublic(r.virtual_tour_url || mediaTours3d[0]?.url)
    const pubModel = cleanPublic(r.model_3d_url)
    const pubFloor = cleanPublic(r.floor_plan_url || mediaFloorPlans[0]?.url)
    const pubBrochure = cleanPublic(r.brochure_url || mediaBrochures[0]?.url)
    if (pubVideo) out.videoUrl = pubVideo
    if (pubTour) out.virtualTourUrl = pubTour
    if (pubModel) out.model3dUrl = pubModel
    if (pubFloor) out.floorPlanUrl = pubFloor
    if (pubBrochure) out.brochureUrl = pubBrochure
    if (mediaVideos.length) out.videos = mediaVideos
    if (mediaTours3d.length) out.tours3d = mediaTours3d
    if (mediaFloorPlans.length) out.floorPlans = mediaFloorPlans
    const pubBrochures = mediaBrochures.filter(b => cleanPublic(b.url))
    if (pubBrochures.length) out.brochures = pubBrochures
    if (r.badge) out.badge = r.badge; else delete out.badge
    if (r.payment_plan) out.paymentPlan = r.payment_plan; else delete out.payment_plan
    if (r.down_payment_pct != null && r.down_payment_pct !== '') out.downPaymentPct = Number(r.down_payment_pct); else delete out.down_payment_pct
    return { out, hot: !!r.hot_offer, row: r }
  })

  const hotDeals = listings.filter(l => l.hot).map(({ out, row }) => ({
    id: `hot-${out.slug}`,
    tab: out.purpose === 'off-plan' ? 'off-plan' : out.propertyType === 'Office' ? 'commercial' : 'secondary',
    eyebrow: `HOT OFFER · ${String(out.developer || out.community).toUpperCase()}`,
    title: out.title, shortTitle: String(out.building || out.community || out.title).split(/\s+/).slice(0, 3).join(' '), developer: out.developer, community: out.community,
    priceGuide: out.purpose === 'rent' ? `${fmtAed(out.priceAed)} / year` : `From ${fmtAed(out.priceAed)}`,
    planHighlight: row.payment_plan || out.handover || out.completion,
    image: out.images[0] ?? '', href: `/properties/${out.slug}`,
    benefits: (out.features as string[]).slice(0, 4),
  }))
  const promos = q.all<Record<string, any>>(`SELECT * FROM website_promotions WHERE deleted_at IS NULL AND active = 1 ORDER BY sort_order, id`)
    .filter(p => (!p.starts_on || p.starts_on <= today) && (!p.ends_on || p.ends_on >= today))
    .map(p => ({ id: slugify(p.title), tab: p.tab, eyebrow: p.eyebrow ?? '', title: p.title, shortTitle: p.short_title || String(p.title).split(/\s+/).slice(0, 3).join(' '), developer: p.developer ?? '', community: p.community ?? '', priceGuide: p.price_guide ?? '', planHighlight: p.plan_highlight ?? '', image: p.image ?? '', href: p.href ?? '/off-plan', benefits: lines(p.benefits) }))
  const publicTeam = SWK_TEAM_PROFILES.filter(p => p.onWebsite && !isRestrictedPublicProfile(p))
  const websiteTeam = toWebsiteTeamJson(publicTeam)
  const siteUpdates = getWebsiteSiteUpdates()
  const exportListings = listings.map(l => l.out)
  const exportPromotions = [...hotDeals, ...promos]
  const shabibHits = [
    ...findShabibViolations(exportListings, 'listings'),
    ...findShabibViolations(exportPromotions, 'promotions'),
    ...findShabibViolations(siteUpdates, 'siteUpdates'),
    ...findShabibViolations(websiteTeam, 'team'),
  ]
  for (const hit of shabibHits.slice(0, 5)) {
    problems.push(`HARD LOCK VIOLATION: Remove restricted owner name from ${hit}`)
  }
  return { listings: exportListings, promotions: exportPromotions, siteUpdates, publicTeam, websiteTeam, problems }
}

const WEBSITE_REPO_DEFAULT = 'swkpropertiesuae/swkpropertiesuae.com'
const websiteToken = () => String(process.env.WEBSITE_GITHUB_TOKEN || getSetting('website_github_token') || '').trim()
const websiteHookUrl = () => String(process.env.WEBSITE_DEPLOY_HOOK_URL || getSetting('website_deploy_hook_url') || '').trim()

/** Server use only: names the source repository. Screens get websiteConnection(). */
export function websiteDeployConfig() {
  return {
    repo: String(process.env.WEBSITE_GITHUB_REPO || getSetting('website_github_repo') || WEBSITE_REPO_DEFAULT).trim(),
    branch: String(process.env.WEBSITE_GITHUB_BRANCH || getSetting('website_github_branch') || 'main').trim(),
    tokenSet: Boolean(websiteToken()),
    hookSet: Boolean(websiteHookUrl()),
  }
}

/** What Website Studio may show: whether publishing works, never where the source is kept. */
export function websiteConnection() {
  const { tokenSet, hookSet } = websiteDeployConfig()
  return {
    tokenSet,
    hookSet,
    siteUrl: WEBSITE_URL,
    cmsFeedPath: '/api/public/website/cms',
    listingsFeedPath: '/api/public/website/listings',
  }
}

const withoutSource = (r: Record<string, any> | null) => {
  if (!r) return null
  const { repo, branch, commit, url, ...rest } = r
  return rest
}

export function lastWebsiteDeploy(): Record<string, any> | null {
  const v = q.val<string>(`SELECT value FROM settings WHERE key = ?`, LAST_DEPLOY_KEY)
  return v ? withoutSource(asJson(v)) : null
}

export function lastWebsitePull(): Record<string, any> | null {
  const v = q.val<string>(`SELECT value FROM settings WHERE key = ?`, LAST_PULL_KEY)
  return v ? withoutSource(asJson(v)) : null
}

async function gh(apiPath: string, init: RequestInit = {}) {
  const token = websiteToken()
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'swk-os',
    'Content-Type': 'application/json',
    ...((init.headers ?? {}) as Record<string, string>),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`https://api.github.com${apiPath}`, { ...init, headers, signal: init.signal ?? AbortSignal.timeout(12_000) })
  const data = await res.json().catch(() => ({})) as any
  if (!res.ok) {
    console.warn(`[website] source service answered ${res.status} for ${apiPath}: ${data?.message ?? 'request failed'}`)
    throw new HttpError(502, res.status === 401 || res.status === 403 ? 'The website publishing key was refused. An Admin must save a new key in Website Studio.' : 'The website publishing service did not accept the request. Try again in a minute.')
  }
  return data
}

async function fetchRawWebsiteJson<T>(repo: string, branch: string, relPath: string): Promise<T> {
  // The contents API (not the public raw address), so this keeps working when the website source is private.
  const token = websiteToken()
  const res = await fetch(`https://api.github.com/repos/${repo}/contents/${relPath}?ref=${encodeURIComponent(branch)}`, {
    headers: { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'swk-os', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) {
    console.warn(`[website] could not read ${relPath}: HTTP ${res.status}`)
    throw new HttpError(502, 'Could not read the live website data. Try again in a minute.')
  }
  return (await res.json()) as T
}

/** Check live swkpropertiesuae.com repository & live CMS endpoint health directly from SWK OS. */
export async function inspectLiveWebsite() {
  const cfg = websiteDeployConfig()
  const local = buildWebsiteExport()
  let sourceReachable = false
  let lastPublishedAt: string | null = null
  let remoteCounts: { listings: number; promotions: number; team: number } | null = null
  let liveCms: { reachable: boolean; source?: string; updatedAt?: string } = { reachable: false }
  const errors: string[] = []

  try {
    const [commit, rListings, rPromos, rTeam] = await Promise.all([
      gh(`/repos/${cfg.repo}/commits/${encodeURIComponent(cfg.branch)}`).catch(() => null),
      fetchRawWebsiteJson<any[]>(cfg.repo, cfg.branch, 'src/data/listings-expanded.json'),
      fetchRawWebsiteJson<any[]>(cfg.repo, cfg.branch, 'src/data/promotions.json'),
      fetchRawWebsiteJson<any[]>(cfg.repo, cfg.branch, 'src/data/team.json'),
    ])
    sourceReachable = true
    lastPublishedAt = commit?.commit?.author?.date ? String(commit.commit.author.date) : null
    remoteCounts = {
      listings: Array.isArray(rListings) ? rListings.length : 0,
      promotions: Array.isArray(rPromos) ? rPromos.length : 0,
      team: Array.isArray(rTeam) ? rTeam.length : 0,
    }
  } catch (e: any) {
    errors.push(e?.message || 'Could not reach the live website data')
  }

  try {
    const r = await fetch(`${WEBSITE_URL}/api/cms/live`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6_000) })
    if (r.ok) {
      const j = (await r.json().catch(() => ({}))) as any
      liveCms = { reachable: true, source: String(j.source || 'live'), updatedAt: j.updatedAt || j.siteUpdates?.updated_at }
    }
  } catch {
    liveCms = { reachable: false }
  }

  return {
    checkedAt: nowIso(),
    siteUrl: WEBSITE_URL,
    sourceReachable,
    lastPublishedAt,
    remoteCounts,
    localCounts: {
      listings: local.listings.length,
      promotions: local.promotions.length,
      team: local.websiteTeam.length,
    },
    inSync:
      Boolean(remoteCounts) &&
      remoteCounts!.listings === local.listings.length &&
      remoteCounts!.team === local.websiteTeam.length,
    liveCms,
    lastDeploy: lastWebsiteDeploy(),
    lastPull: lastWebsitePull(),
    errors,
  }
}

/** Pull latest live listings, promotions & site updates from swkpropertiesuae/swkpropertiesuae.com into SWK OS. */
export async function pullSyncFromWebsite(by: { name?: string | null; email?: string | null } | null) {
  if (inDemo()) throw new HttpError(403, 'Live website pull sync is disabled in the demo workspace')
  const cfg = websiteDeployConfig()
  const [rListings, rPromos, rUpdates] = await Promise.all([
    fetchRawWebsiteJson<Record<string, any>[]>(cfg.repo, cfg.branch, 'src/data/listings-expanded.json'),
    fetchRawWebsiteJson<Record<string, any>[]>(cfg.repo, cfg.branch, 'src/data/promotions.json'),
    fetchRawWebsiteJson<Record<string, any>>(cfg.repo, cfg.branch, 'src/data/site-updates.json').catch(() => null),
  ])
  enforceZeroShabib({ rListings, rPromos, rUpdates }, 'Website Pull Sync')

  let listingsCreated = 0
  let listingsUpdated = 0
  const listingDef = getDef('website_listings')
  for (let i = 0; i < (rListings ?? []).length; i++) {
    const l = rListings[i]!
    const slug = String(l.slug || '').trim()
    if (!slug) continue
    const existing = q.get<{ id: number }>(`SELECT id FROM website_listings WHERE slug = ? AND deleted_at IS NULL LIMIT 1`, slug)
    const patch = {
      reference: l.reference || `SWK-${i + 1}`,
      slug,
      title: l.title || slug,
      subtitle: l.subtitle ?? '',
      purpose: l.purpose || 'buy',
      status: l.status || 'available',
      property_type: l.propertyType || 'Apartment',
      published: true,
      badge: l.badge ?? null,
      sort_order: (i + 1) * 10,
      community: l.community || 'Dubai',
      community_slug: l.communitySlug || slugify(String(l.community || 'dubai')),
      building: l.building ?? '',
      developer: l.developer ?? '',
      developer_slug: l.developerSlug || slugify(String(l.developer || '')),
      price_aed: Number(l.priceAed) || 0,
      bedrooms: Number(l.bedrooms) || 0,
      bathrooms: Number(l.bathrooms) || 0,
      area_sqft: Number(l.areaSqFt) || 0,
      furnished: l.furnished || 'Unfurnished',
      completion: l.completion || 'Ready',
      handover: l.handover ?? '',
      payment_plan: l.paymentPlan ?? null,
      down_payment_pct: l.downPaymentPct ?? null,
      service_charge_per_sqft: Number(l.serviceChargePerSqFt) || 0,
      agent_slug: l.agentSlug || 'mohammad-haseeb',
      image_url: l.images?.[0] ?? '',
      description: Array.isArray(l.description) ? l.description.join('\n') : String(l.description ?? ''),
      features: Array.isArray(l.features) ? l.features.join('\n') : String(l.features ?? ''),
      listed_at: l.listedAt || nowIso().slice(0, 10),
      payload: l,
    }
    if (existing) {
      patchRecord(listingDef, existing.id, patch, SYSTEM_CTX)
      listingsUpdated++
    } else {
      createRecord(listingDef, { ...patch, hot_offer: false }, SYSTEM_CTX)
      listingsCreated++
    }
  }

  let promosCreated = 0
  let promosUpdated = 0
  const promoDef = getDef('website_promotions')
  for (let i = 0; i < (rPromos ?? []).length; i++) {
    const p = rPromos[i]!
    const title = String(p.title || '').trim()
    if (!title) continue
    const existing = q.get<{ id: number }>(`SELECT id FROM website_promotions WHERE lower(title) = lower(?) AND deleted_at IS NULL LIMIT 1`, title)
    const patch = {
      title,
      short_title: p.shortTitle ?? null,
      eyebrow: p.eyebrow ?? '',
      tab: p.tab || 'off-plan',
      active: true,
      sort_order: (i + 1) * 10,
      developer: p.developer ?? '',
      community: p.community ?? '',
      price_guide: p.priceGuide ?? '',
      plan_highlight: p.planHighlight ?? '',
      image: p.image ?? '',
      href: p.href ?? '/off-plan',
      benefits: Array.isArray(p.benefits) ? p.benefits.join('\n') : String(p.benefits ?? ''),
    }
    if (existing) {
      patchRecord(promoDef, existing.id, patch, SYSTEM_CTX)
      promosUpdated++
    } else {
      createRecord(promoDef, patch, SYSTEM_CTX)
      promosCreated++
    }
  }

  if (rUpdates && typeof rUpdates === 'object') {
    saveWebsiteSiteUpdates({
      announcement: rUpdates.announcement,
      hero_offer_badge: rUpdates.hero_offer_badge,
      hero_offer_title: rUpdates.hero_offer_title,
      hero_offer_subtitle: rUpdates.hero_offer_subtitle,
      hero_offer_cta_label: rUpdates.hero_offer_cta_label,
      hero_offer_cta_href: rUpdates.hero_offer_cta_href,
    })
  }

  const summary = {
    status: 'synced',
    listingsCreated,
    listingsUpdated,
    promosCreated,
    promosUpdated,
    by: by?.name ?? null,
    at: nowIso(),
  }
  q.run(
    `INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    LAST_PULL_KEY,
    JSON.stringify(summary),
    summary.at,
  )
  return summary
}

/** One atomic commit with listings, promotions, site-updates, team.json & any new staff portraits on the website branch. */
export async function deployWebsite(by: { name?: string | null; email?: string | null } | null) {
  if (inDemo()) throw new HttpError(403, 'Website deploys are disabled in the demo workspace')
  const cfg = websiteDeployConfig()
  if (!cfg.tokenSet) throw new HttpError(400, 'Website publishing is not connected yet. An Admin can save the publishing key in Website Studio.')
  const { listings, promotions, siteUpdates, publicTeam, websiteTeam, problems } = buildWebsiteExport()
  enforceZeroShabib({ listings, promotions, siteUpdates, websiteTeam }, 'Website Deploy Export')
  if (problems.length) throw new HttpError(400, `Fix before deploying: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? ` (+${problems.length - 5} more)` : ''}`)
  if (!listings.length) throw new HttpError(400, 'No published listings: the website would be empty.')
  const ref = await gh(`/repos/${cfg.repo}/git/ref/heads/${encodeURIComponent(cfg.branch)}`)
  const parent = await gh(`/repos/${cfg.repo}/git/commits/${ref.object.sha}`)
  const textFiles = [
    { path: 'src/data/listings-expanded.json', content: JSON.stringify(listings, null, 2) + '\n' },
    { path: 'src/data/promotions.json', content: JSON.stringify(promotions, null, 2) + '\n' },
    { path: 'src/data/site-updates.json', content: JSON.stringify({ ...siteUpdates, published_team_count: websiteTeam.length }, null, 2) + '\n' },
    { path: 'src/data/team.json', content: JSON.stringify(websiteTeam, null, 2) + '\n' },
  ]
  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; content?: string; sha?: string }> = textFiles.map(f => ({
    path: f.path,
    mode: '100644',
    type: 'blob',
    content: f.content,
  }))
  // Sync local team portrait assets into public/img/team/ on the website repo
  for (const member of publicTeam) {
    if (!member.photo || !member.photo.startsWith('/img/team/')) continue
    const localAbs = path.resolve('public', member.photo.replace(/^\//, ''))
    if (!fs.existsSync(localAbs)) continue
    try {
      const b64 = fs.readFileSync(localAbs).toString('base64')
      const blob = await gh(`/repos/${cfg.repo}/git/blobs`, {
        method: 'POST',
        body: JSON.stringify({ content: b64, encoding: 'base64' }),
      })
      if (blob?.sha) {
        treeEntries.push({
          path: `public${member.photo}`,
          mode: '100644',
          type: 'blob',
          sha: blob.sha,
        })
      }
    } catch {
      /* continue deploying JSON even if single image blob upload fails */
    }
  }
  const tree = await gh(`/repos/${cfg.repo}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({ base_tree: parent.tree.sha, tree: treeEntries }),
  })
  if (tree.sha === parent.tree.sha) return record({ status: 'unchanged', listings: listings.length, promotions: promotions.length, team: websiteTeam.length, by: by?.name ?? null, at: nowIso() })
  const who = by?.name ? ` by ${by.name}` : ''
  const commit = await gh(`/repos/${cfg.repo}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({
      message: `Website sync from SWK OS${who}\n\n${listings.length} listings, ${promotions.length} promotions, ${websiteTeam.length} team profiles.`,
      tree: tree.sha,
      parents: [parent.sha],
    }),
  })
  await gh(`/repos/${cfg.repo}/git/refs/heads/${encodeURIComponent(cfg.branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) })
  let hook: string | null = null
  if (cfg.hookSet) {
    const hookUrl = websiteHookUrl()
    try {
      const { url } = await assertSafeExternalUrl(hookUrl, { label: 'Website deploy hook URL' })
      const r = await fetch(url.toString(), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000) }).catch(() => null)
      hook = r?.ok ? 'triggered' : 'failed'
    } catch {
      hook = 'blocked'
    }
  }
  return record({ status: 'deployed', listings: listings.length, promotions: promotions.length, team: websiteTeam.length, hook, by: by?.name ?? null, at: nowIso() })
}

function record(r: Record<string, any>) {
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, LAST_DEPLOY_KEY, JSON.stringify(r), nowIso())
  return r
}
