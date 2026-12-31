/**
 * Website (swkpropertiesuae.com) inventory, promotions and deploy.
 *
 * - seedWebsiteContent(): first start only, imports the live website inventory (57 listings) and the
 *   "Trending" spotlight deals that were copied from the website repo into ./seed/website/*.json.
 * - buildWebsiteExport(): turns the OS rows back into the website's own JSON shapes.
 * - deployWebsite(): one Git commit to the website repo. Merging into main is what deploys the website (Cloudflare
 *   Workers Builds + Vercel), so a commit = a deploy. Publishing a listing sends listings, their photos and hot offers
 *   ('listings'); "Publish & Deploy" in Website Studio also replaces the promotions, site text and team page ('all').
 *   Optional WEBSITE_DEPLOY_HOOK_URL is called afterwards for hosts that deploy from a hook instead.
 *
 * Secrets come from the environment only (never the database): WEBSITE_GITHUB_TOKEN (fine-grained token with
 * Contents: read & write on the website repo), WEBSITE_GITHUB_REPO (default swkpropertiesuae/swkpropertiesuae.com),
 * WEBSITE_GITHUB_BRANCH (default main), WEBSITE_DEPLOY_HOOK_URL (optional).
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createCanvas } from '@napi-rs/canvas'
import { config } from './config'
import { q, inDemo } from './db'
import { createRecord, getDef, patchRecord, SYSTEM_CTX } from './engine'
import { getSetting } from './settings'
import { HttpError, fromCents, nowIso, todayStr } from './util'
import { assertSafeExternalUrl } from './lib/net-guard'
import { WEBSITE_URL } from '../shared/entities/website'
import { STOCK_PHOTO, normalizeMediaList } from '../shared/media'
import { loadSourceImage } from './domain/watermark'
import { SWK_TEAM_PROFILES, type SwkTeamProfile } from './team-profiles'
import { clientContact, ourContactOnly } from '../shared/client-contact'
import seedListings from './seed/website/listings.json'
import seedPromotions from './seed/website/promotions.json'
import { dubaiTime } from '../shared/dates'

const SEED_KEY = 'seed:website_content_v1'
const LAST_DEPLOY_KEY = 'website:last_deploy'
const LAST_PULL_KEY = 'website:last_pull'
const SITE_UPDATES_KEY = 'website:site_updates'
const CONTACT = clientContact(), COMPANY_PHONE = CONTACT.phone.replace(/\s+/g, '')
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
  return ourContactOnly(merged)
}

export function saveWebsiteSiteUpdates(patch: Partial<WebsiteSiteUpdates>): WebsiteSiteUpdates {
  const cur = getWebsiteSiteUpdates()
  const next = ourContactOnly<WebsiteSiteUpdates>({
    announcement: String(patch.announcement ?? cur.announcement).trim() || DEFAULT_SITE_UPDATES.announcement,
    hero_offer_badge: String(patch.hero_offer_badge ?? cur.hero_offer_badge).trim(),
    hero_offer_title: String(patch.hero_offer_title ?? cur.hero_offer_title).trim(),
    hero_offer_subtitle: String(patch.hero_offer_subtitle ?? cur.hero_offer_subtitle).trim(),
    hero_offer_cta_label: String(patch.hero_offer_cta_label ?? cur.hero_offer_cta_label).trim() || 'Explore Offers',
    hero_offer_cta_href: safeSiteHref(String(patch.hero_offer_cta_href ?? cur.hero_offer_cta_href), '/off-plan'),
    updated_at: nowIso(),
  })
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

/** Takes a listing off the website, and the approval of the advert it came from with it. */
export function hideWebsiteListing(id: number) {
  patchRecord(getDef('website_listings'), id, { published: false }, SYSTEM_CTX)
  for (const p of q.all<{ id: number }>(`SELECT id FROM portal_listings WHERE deleted_at IS NULL AND website_listing_id = ?`, id)) patchRecord(getDef('portal_listings'), Number(p.id), { website_approval_status: 'Not Submitted' }, SYSTEM_CTX)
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
  for (const r of rows) hideWebsiteListing(Number(r.id))
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, nowIso())
  return rows.length
}

/** Where the website puts a listing on its map: its own pin, otherwise its community. The map area is the one of the nearest known listing. */
export function websitePlace(latitude: unknown, longitude: unknown, communitySlug: string) {
  const known = seedListings as unknown as { lat: number; lng: number; mapZone: string; communitySlug: string }[]
  const pin = Number(latitude) && Number(longitude) ? { lat: Number(latitude), lng: Number(longitude) } : known.find(l => l.communitySlug === communitySlug) ?? OFFICE_GEO
  const far = (l: { lat: number; lng: number }) => (l.lat - pin.lat) ** 2 + (l.lng - pin.lng) ** 2
  return { lat: pin.lat, lng: pin.lng, mapZone: known.reduce((a, b) => (far(b) < far(a) ? b : a)).mapZone }
}

const fmtAed = (n: number) => (n >= 1_000_000 ? `AED ${(n / 1_000_000).toFixed(n % 1_000_000 ? 2 : 0).replace(/\.?0+$/, '')}M` : `AED ${Math.round(n).toLocaleString('en-US')}`)

/** Convert OS SwkTeamProfile rows into swkpropertiesuae.com's exact src/data/team.json shape. */
export function toWebsiteTeamJson(profiles: readonly SwkTeamProfile[]) {
  return profiles
    .filter(p => p.onWebsite)
    .map(p => {
      const photo = p.photo.replace(/^\/?img\//, '')
      const entry: Record<string, any> = {
        name: p.name,
        role: p.title,
        photo,
      }
      // their name, the company's number
      Object.assign(entry, { phone: COMPANY_PHONE, phoneDisplay: CONTACT.phone, whatsappUrl: CONTACT.whatsapp })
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

/** The website makes an agent's page address from the name, without what stands in brackets. */
const agentPage = (p: SwkTeamProfile) => slugify(p.name.replace(/\(.*?\)/g, ''))

/** The website's own build stops when the Owner's name is in its files (its scripts/zero-shabib-guard.mjs), so nothing with the name is sent there. */
const namesOwner = (v: unknown) => /\b(shabib|siraj)\b/i.test(JSON.stringify(v) ?? '')

const ddmmyyyy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')

/** Why a published listing cannot be shown on the website; mustLeave: it also has to come off when it is there now. */
function blockedReason(l: Record<string, any>, today: string, noBedrooms: boolean, permitStatus?: string): { reason: string; mustLeave: boolean } | null {
  if (l.purpose !== 'off-plan') {
    if (!l.dld?.permitVerified || !l.dld?.permitNumber) return { reason: 'add the Trakheesi permit number and confirm that it was checked', mustLeave: true }
    if (permitStatus === 'Closed' || permitStatus === 'Cancelled') return { reason: `the Trakheesi permit is ${permitStatus.toLowerCase()}`, mustLeave: true }
    if (!l.dld.permitExpiry) return { reason: 'add the end date of the Trakheesi permit', mustLeave: true }
    if (l.dld.permitExpiry < today) return { reason: `the Trakheesi permit ended on ${ddmmyyyy(l.dld.permitExpiry)}`, mustLeave: true }
  }
  if (!l.slug) return { reason: 'add a page address', mustLeave: false }
  if (!l.images.some((u: string) => !STOCK_PHOTO.test(u))) return { reason: 'add a photo of the property', mustLeave: false }
  if (!(l.priceAed > 0)) return { reason: 'add the price', mustLeave: false }
  if (noBedrooms) return { reason: 'add the number of bedrooms (0 for a studio)', mustLeave: false }
  if (namesOwner(l)) return { reason: 'take the name of the Owner out of the text, the website does not accept it', mustLeave: true }
  return null
}

const hotDeal = (out: Record<string, any>) => ({
  id: `hot-${out.slug}`,
  tab: out.purpose === 'off-plan' ? 'off-plan' : out.propertyType === 'Office' ? 'commercial' : 'secondary',
  eyebrow: `HOT OFFER · ${String(out.developer || out.community).toUpperCase()}`,
  title: out.title, shortTitle: String(out.building || out.community || out.title).split(/\s+/).slice(0, 3).join(' '), developer: out.developer, community: out.community,
  priceGuide: out.purpose === 'rent' ? `${fmtAed(out.priceAed)} / year` : `From ${fmtAed(out.priceAed)}`,
  planHighlight: out.paymentPlan || out.handover || out.completion,
  image: out.images[0] ?? '', href: `/properties/${out.slug}`,
  benefits: (out.features as string[]).slice(0, 4),
})

/**
 * Rows -> the website's PropertyListing[], TrendingDeal[], and TeamMember[] shapes.
 * osPhotos keeps the addresses of photos stored in SWK OS, for deployWebsite() to copy; everywhere else private files are left out.
 */
export function buildWebsiteExport({ osPhotos = false } = {}) {
  const today = todayStr()
  const rows = q.all<Record<string, any>>(`SELECT * FROM website_listings WHERE deleted_at IS NULL AND published = 1`)
  rows.sort((a, b) => Number(!!b.hot_offer) - Number(!!a.hot_offer) || (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9) || String(b.listed_at ?? '').localeCompare(String(a.listed_at ?? '')))
  const problems: string[] = []
  const permits = new Map(q.all<{ permit_no: string; expiry_date: string | null; status: string }>(`SELECT permit_no, expiry_date, status FROM trakheesi_permits WHERE deleted_at IS NULL`).map(p => [p.permit_no, p]))
  const listings = rows.map(r => {
    // What SWK OS notes about the source of a listing is not part of the public record.
    const { source_entity, source_id, facts, ecosystem_id, synced_from_os_at, synced_by, approved_flow, published_live_at, bayut_listing_id, bayut_url, department, ...base } = asJson(r.payload)
    const mediaList = normalizeMediaList(r.media)
    const mediaPhotos = mediaList.filter(m => m.kind === 'photo').map(m => m.url)
    const mediaVideos = mediaList.filter(m => m.kind === 'video').map(m => ({ title: m.title || 'Project Video', url: m.url, category: m.category }))
    const mediaTours3d = mediaList.filter(m => m.kind === 'tour3d').map(m => ({ title: m.title || '3D / 360° Tour', url: m.url, category: m.category }))
    const mediaFloorPlans = mediaList.filter(m => m.kind === 'floorplan').map(m => ({ title: m.title || 'Floor Plan', url: m.url, category: m.category }))
    const mediaBrochures = mediaList.filter(m => m.kind === 'brochure').map(m => ({ title: m.title || 'Brochure', url: m.url, category: m.category }))
    const agent = SWK_TEAM_PROFILES.find(p => p.slug === r.agent_slug || agentPage(p) === r.agent_slug) ?? SWK_TEAM_PROFILES.find(p => p.slug === 'mohammad-haseeb')!
    const area = Number(r.area_sqft) || 0
    const cleanPublic = (u: unknown): string | undefined => {
      const s = String(u ?? '').trim()
      if (!s || s.startsWith('/api/catalog-kit/') || s.startsWith('/api/files/')) return undefined
      if (/^javascript:|^data:|^vbscript:/i.test(s)) return undefined
      if ((s.startsWith('/media/') || s.startsWith('/api/public/')) && config.baseUrl) return `${config.baseUrl.replace(/\/$/, '')}${s}`
      return s
    }
    const photos = [...new Set([r.image_url, ...mediaPhotos, ...(base.images ?? [])].map(u => String(u ?? '').trim()).filter(u => u && !/^(javascript|data|vbscript):/i.test(u)))]
    const ownPhotos = photos.filter(u => !STOCK_PHOTO.test(u))
    const images = [...new Set((ownPhotos.length ? ownPhotos : photos).map(u => (osPhotos ? u : cleanPublic(u))).filter(Boolean) as string[])]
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
      ...(base.agentSlug === agentPage(agent) // someone who left is never published: the listing goes to the Operations Manager
        ? { agentSlug: base.agentSlug, agentName: base.agentName, agentRole: base.agentRole }
        : { agentSlug: agentPage(agent), agentName: agent.name, agentRole: agent.title, agentLanguages: agent.languages }),
      agentPhone: COMPANY_PHONE,
      lastChecked: today, listedAt: r.listed_at || (r.created_at ? dubaiTime(r.created_at) : today).slice(0, 10), images, description: lines(r.description), features: lines(r.features),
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
    for (const [key, list] of Object.entries({ videos: mediaVideos, tours3d: mediaTours3d, floorPlans: mediaFloorPlans, brochures: mediaBrochures })) {
      const open = list.map(m => ({ ...m, url: cleanPublic(m.url) })).filter(m => m.url)
      if (open.length) out[key] = open
    }
    if (r.badge) out.badge = r.badge; else delete out.badge
    if (r.payment_plan) out.paymentPlan = r.payment_plan; else delete out.paymentPlan
    if (r.down_payment_pct != null && r.down_payment_pct !== '') out.downPaymentPct = Number(r.down_payment_pct); else delete out.downPaymentPct
    // The permit list of SWK OS knows when a permit was renewed, closed or cancelled.
    const permit = permits.get(out.dld.permitNumber)
    if (permit?.expiry_date && permit.expiry_date > (out.dld.permitExpiry || '')) out.dld = { ...out.dld, permitExpiry: permit.expiry_date }
    // Listings from before `facts` was kept have 0 bedrooms when nobody entered a number.
    const noBedrooms = out.propertyType !== 'Office' && (facts ? r.bedrooms == null : (source_entity || String(r.reference).startsWith('SWK-OP-')) && !r.bedrooms)
    const blocked = blockedReason(out, today, noBedrooms, permit?.status)
    if (blocked) problems.push(`${r.reference}: ${blocked.reason}`)
    return { id: Number(r.id), out: ourContactOnly(out), hot: !!r.hot_offer, blocked, imported: base.slug && !source_entity ? base : null }
  })

  const hotDeals = listings.filter(l => l.hot && !l.blocked).map(l => hotDeal(l.out))
  const promos = q.all<Record<string, any>>(`SELECT * FROM website_promotions WHERE deleted_at IS NULL AND active = 1 ORDER BY sort_order, id`)
    .filter(p => (!p.starts_on || p.starts_on <= today) && (!p.ends_on || p.ends_on >= today))
    .map(p => ({ id: slugify(p.title), tab: p.tab, eyebrow: p.eyebrow ?? '', title: p.title, shortTitle: p.short_title || String(p.title).split(/\s+/).slice(0, 3).join(' '), developer: p.developer ?? '', community: p.community ?? '', priceGuide: p.price_guide ?? '', planHighlight: p.plan_highlight ?? '', image: p.image ?? '', href: p.href ?? '/off-plan', benefits: lines(p.benefits) }))
  const publicTeam = SWK_TEAM_PROFILES.filter(p => p.onWebsite)
  const websiteTeam = toWebsiteTeamJson(publicTeam)
  const siteUpdates = getWebsiteSiteUpdates()
  const exportListings = listings.map(l => l.out)
  const exportPromotions = ourContactOnly([...hotDeals, ...promos])
  return { items: listings, listings: exportListings, promotions: exportPromotions, siteUpdates, publicTeam, websiteTeam, problems }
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
  const local = buildWebsiteExport({ osPhotos: true })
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

  let listingsCreated = 0
  let listingsUpdated = 0
  const listingDef = getDef('website_listings')
  for (let i = 0; i < (rListings ?? []).length; i++) {
    const l = rListings[i]!
    const slug = String(l.slug || '').trim()
    if (!slug) continue
    const existing = q.get<{ id: number; payload: string | null }>(`SELECT id, payload FROM website_listings WHERE slug = ? AND deleted_at IS NULL LIMIT 1`, slug)
    if (existing && asJson(existing.payload).source_entity) continue // published from SWK OS: the record here is the original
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
      listed_at: l.listedAt || todayStr(),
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

const empty = (v: unknown) => v == null || v === '' || v === 0 || (Array.isArray(v) && !v.length)

/**
 * The website's listings after a publish. A listing that only the website has stays. A listing that came from the website
 * gets only what was changed in SWK OS, so corrections made on the website are not undone by the older copy here.
 */
export function mergeWebsiteListings(live: Record<string, any>[], ready: { out: Record<string, any>; imported: Record<string, any> | null }[], leave: Set<string>) {
  const onSite = new Map(live.map(l => [l.slug, l]))
  const sent = ready.map(({ out, imported }) => {
    const now = onSite.get(out.slug)
    if (!imported || !now) return out
    const changed = Object.entries(out).filter(([k, v]) => k !== 'lastChecked' && !(empty(v) && empty(imported[k])) && JSON.stringify(v) !== JSON.stringify(imported[k]))
    return changed.length ? { ...now, ...Object.fromEntries(changed) } : now
  })
  const done = new Set([...sent.map(l => l.slug), ...leave])
  return [...sent, ...live.filter(l => !done.has(l.slug))]
}

/** What SWK OS wants on the website now: the listings that can go, and the addresses that have to come off. */
function websitePlan() {
  const { items } = buildWebsiteExport({ osPhotos: true })
  const ready = items.filter(i => !i.blocked)
  const keep = new Set(items.filter(i => !i.blocked?.mustLeave).map(i => i.out.slug))
  const leave = new Set(q.all<{ slug: string }>(`SELECT slug FROM website_listings`).map(r => r.slug).filter(s => !keep.has(s)))
  const print = { listings: ready.map(({ out: { lastChecked, ...l }, hot }) => [hot, l]), leave: [...leave].sort() }
  return { items, ready, leave, fingerprint: crypto.createHash('sha256').update(JSON.stringify(print)).digest('hex') }
}

/** True when a listing changed since the last publish. */
export const websiteChanged = () => {
  const last = q.val<string>(`SELECT value FROM settings WHERE key = ?`, LAST_DEPLOY_KEY)
  return websitePlan().fingerprint !== asJson(last).fingerprint
}

/** Why a published listing is not on the website; null when nothing is in the way. */
export const websiteBlockedReason = (id: number) => buildWebsiteExport({ osPhotos: true }).items.find(i => i.id === id)?.blocked?.reason ?? null

const PHOTO_DIR = 'img/os'
/** The website shows pictures from its own address only, so a photo from anywhere else is copied into it, at most 1600 px wide or high. */
export async function websitePhoto(source: string): Promise<Buffer | null> {
  const img = await loadSourceImage(source)
  if (!img?.width || !img.height) return null
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
  const canvas = createCanvas(Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale)))
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.encode('webp', 82)
}

/** The picture that WhatsApp and social media show with a link: a JPEG of 1200 x 630, because many of them show no WebP. */
export async function sharePhoto(source: string): Promise<Buffer | null> {
  const img = await loadSourceImage(source)
  if (!img?.width || !img.height) return null
  const canvas = createCanvas(1200, 630), ctx = canvas.getContext('2d'), k = Math.max(1200 / img.width, 630 / img.height)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 1200, 630)
  ctx.drawImage(img, (1200 - img.width * k) / 2, (630 - img.height * k) / 2, img.width * k, img.height * k)
  return canvas.encode('jpeg', 82)
}

let queue: Promise<unknown> = Promise.resolve()
/** One atomic commit on the website branch. 'listings' sends listings, their photos and hot offers; 'all' also promotions, site text and team. */
export function deployWebsite(by: { name?: string | null; email?: string | null } | null, scope: 'listings' | 'all' = 'all'): Promise<Record<string, any>> {
  // One after the other: two people who publish in the same second must not both build on the same version.
  const run = queue.then(() => pushWebsite(by, scope)).catch(e => {
    if (!inDemo() && websiteDeployConfig().tokenSet) record({ ...lastWebsiteDeploy(), error: String(e?.message || e), error_at: nowIso() })
    throw e
  })
  queue = run.catch(() => {})
  return run
}

async function pushWebsite(by: { name?: string | null; email?: string | null } | null, scope: 'listings' | 'all', again = true): Promise<Record<string, any>> {
  if (inDemo()) throw new HttpError(403, 'Website deploys are disabled in the demo workspace')
  const cfg = websiteDeployConfig()
  if (!cfg.tokenSet) throw new HttpError(400, 'Website publishing is not connected yet. An Admin can save the publishing key in Website Studio.')
  const plan = websitePlan()
  const ref = await gh(`/repos/${cfg.repo}/git/ref/heads/${encodeURIComponent(cfg.branch)}`)
  const parent = await gh(`/repos/${cfg.repo}/git/commits/${ref.object.sha}`)
  const live = await fetchRawWebsiteJson<Record<string, any>[]>(cfg.repo, parent.sha, 'src/data/listings-expanded.json')
  const files: { path: string; mode: '100644'; type: 'blob'; sha: string }[] = []
  const addFile = async (file: string, data: Buffer) => {
    const blob = await gh(`/repos/${cfg.repo}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: data.toString('base64'), encoding: 'base64' }) })
    files.push({ path: file, mode: '100644', type: 'blob', sha: blob.sha })
  }

  // Photos first: a listing whose photos cannot be read stays as it is on the website.
  const there = new Set<string>(((await gh(`/repos/${cfg.repo}/git/trees/${parent.tree.sha}?recursive=1`)).tree as { path: string }[]).map(t => t.path))
  const skipped = plan.items.filter(i => i.blocked).map(i => ({ slug: i.out.slug, title: i.out.title, reason: i.blocked!.reason }))
  const ready: typeof plan.ready = []
  for (const item of plan.ready) {
    const images: string[] = []
    for (const source of item.out.images as string[]) {
      if (source.startsWith('/img/')) { images.push(source); continue }
      const file = `${PHOTO_DIR}/${crypto.createHash('sha256').update(source).digest('hex').slice(0, 24)}.webp`
      if (!there.has(`public/${file}`)) {
        const photo = await websitePhoto(source)
        if (!photo) continue
        await addFile(`public/${file}`, photo)
        there.add(`public/${file}`)
      }
      images.push(`/${file}`)
    }
    if (images.length) ready.push({ ...item, out: { ...item.out, images } })
    else skipped.push({ slug: item.out.slug, title: item.out.title, reason: 'its photos could not be opened, upload them again' })
  }

  const listings = mergeWebsiteListings(live, ready, plan.leave)
  if (!listings.length) throw new HttpError(400, 'No published listings: the website would be empty.')
  const hot = ready.filter(i => i.hot).map(i => hotDeal(i.out))
  const content: Record<string, unknown> = { 'listings-expanded.json': listings }
  let promotions: Record<string, any>[], team = 0
  if (scope === 'all') {
    const all = buildWebsiteExport()
    promotions = [...hot, ...all.promotions.filter(p => !String(p.id).startsWith('hot-'))]
    team = all.websiteTeam.length
    content['site-updates.json'] = { ...all.siteUpdates, published_team_count: team }
    content['team.json'] = all.websiteTeam
    for (const member of all.publicTeam) {
      const portrait = member.photo?.startsWith('/img/team/') && path.resolve('public', member.photo.replace(/^\//, ''))
      if (portrait && fs.existsSync(portrait)) await addFile(`public${member.photo}`, fs.readFileSync(portrait))
    }
  } else {
    promotions = [...hot, ...(await fetchRawWebsiteJson<Record<string, any>[]>(cfg.repo, parent.sha, 'src/data/promotions.json')).filter(p => !String(p.id).startsWith('hot-'))]
  }
  content['promotions.json'] = promotions
  if (namesOwner(content)) throw new HttpError(400, 'Take the name of the Owner out of the promotions and the site updates: the website does not accept it.')

  const result = { scope, listings: listings.length, sent: ready.map(i => i.out.slug), skipped, promotions: promotions.length, team, fingerprint: plan.fingerprint, by: by?.name ?? null }
  const tree = await gh(`/repos/${cfg.repo}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({ base_tree: parent.tree.sha, tree: [...Object.entries(content).map(([name, data]) => ({ path: `src/data/${name}`, mode: '100644', type: 'blob', content: JSON.stringify(ourContactOnly(data), null, 2) + '\n' })), ...files] }),
  })
  if (tree.sha === parent.tree.sha) return record({ status: 'unchanged', ...result, at: nowIso() })
  const who = by?.name ? ` by ${by.name}` : ''
  const commit = await gh(`/repos/${cfg.repo}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message: `Website sync from SWK OS${who}\n\n${listings.length} listings, ${promotions.length} promotions.`, tree: tree.sha, parents: [parent.sha] }),
  })
  const moved = await gh(`/repos/${cfg.repo}/git/refs/heads/${encodeURIComponent(cfg.branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) }).catch(() => null)
  if (!moved) {
    // Somebody changed the website in the meantime: build once more on the newest version.
    if (again) return pushWebsite(by, scope, false)
    throw new HttpError(502, 'The website did not accept the update. Try again in a minute.')
  }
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
  return record({ status: 'deployed', ...result, hook, at: nowIso() })
}

function record(r: Record<string, any>) {
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, LAST_DEPLOY_KEY, JSON.stringify(r), nowIso())
  return r
}
