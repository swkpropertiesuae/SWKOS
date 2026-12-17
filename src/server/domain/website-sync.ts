/**
 * Direct OS <-> Main Website (swkpropertiesuae.com) Listing Integration & Publisher Access Control.
 *
 * - Owner (Shabib) & Admin can assign Website Listing Publishers by ROLE (e.g. Manager, Listing Coordinator,
 *   Sales Advisor, Office Admin) and/or by SPECIFIC PERSON, and toggle auto-deploy to swkpropertiesuae.com.
 * - Any Owner, Admin, or assigned Website Publisher can publish/update/unpublish OS properties, units,
 *   and Project Ecosystems directly to `website_listings` and push live to `swkpropertiesuae.com` in one click.
 * - Strictly enforces `assertZeroShabibPublicPayload` on every published record.
 */
import { q } from '../db'
import { audit, can, createRecord, getDef, getRecord, patchRecord, SYSTEM_CTX, type Ctx, type SessionUser } from '../engine'
import { bad, forbidden, nowIso, safeJson } from '../util'
import { isAdminSwkUser, isOwnerSwkUser } from '../../shared/swk-staff-access'
import { normalizeMediaList } from '../../shared/media'
import { WEBSITE_TYPES, WEBSITE_URL } from '../../shared/entities/website'
import { SWK_TEAM_PROFILES } from '../../shared/swk-team-profiles'
import { assertZeroShabibPublicPayload, isRestrictedPublicProfile } from '../../shared/zero-shabib-guard'
import { deployWebsite, websiteDeployConfig } from '../website'
import { assetsOf, getEcoFor } from './ecosystem'

const PUBLISHERS_KEY = 'website:publishers'

export interface WebsitePublisherConfig {
  user_ids: number[]
  role_names: string[]
  auto_deploy: boolean
  updated_at: string | null
  updated_by: string | null
}

const DEFAULT_PUBLISHERS: WebsitePublisherConfig = {
  user_ids: [],
  role_names: [],
  auto_deploy: true,
  updated_at: null,
  updated_by: null,
}

type AccessUser = SessionUser | {
  id?: number | null
  email?: string | null
  role?: string | null
  role_name?: string | null
  name?: string | null
  party_id?: number | null
  permissions?: any
} | null | undefined

export function getWebsitePublisherConfig(): WebsitePublisherConfig {
  const raw = q.val<string>(`SELECT value FROM settings WHERE key = ?`, PUBLISHERS_KEY)
  const parsed = safeJson(raw, {}) as Record<string, any>
  return {
    user_ids: Array.isArray(parsed.user_ids) ? parsed.user_ids.map(Number).filter(n => Number.isInteger(n) && n > 0) : [],
    role_names: Array.isArray(parsed.role_names) ? parsed.role_names.map(s => String(s).trim()).filter(Boolean) : [],
    auto_deploy: parsed.auto_deploy !== undefined ? Boolean(parsed.auto_deploy) : DEFAULT_PUBLISHERS.auto_deploy,
    updated_at: parsed.updated_at ? String(parsed.updated_at) : null,
    updated_by: parsed.updated_by ? String(parsed.updated_by) : null,
  }
}

export function saveWebsitePublisherConfig(
  patch: Partial<Pick<WebsitePublisherConfig, 'user_ids' | 'role_names' | 'auto_deploy'>>,
  by?: { name?: string | null } | null,
): WebsitePublisherConfig {
  const cur = getWebsitePublisherConfig()
  const validUserIds = patch.user_ids !== undefined
    ? (patch.user_ids.length
      ? (q.all(`SELECT id FROM users WHERE active = 1 AND deleted_at IS NULL AND party_id IS NULL AND id IN (${patch.user_ids.map(() => '?').join(',')})`, ...patch.user_ids) as any[]).map(r => Number(r.id))
      : [])
    : cur.user_ids
  const next: WebsitePublisherConfig = {
    user_ids: [...new Set(validUserIds)],
    role_names: patch.role_names !== undefined
      ? [...new Set(patch.role_names.map(r => String(r).trim()).filter(Boolean))]
      : cur.role_names,
    auto_deploy: patch.auto_deploy !== undefined ? Boolean(patch.auto_deploy) : cur.auto_deploy,
    updated_at: nowIso(),
    updated_by: by?.name ? String(by.name) : cur.updated_by,
  }
  q.run(
    `INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    PUBLISHERS_KEY,
    JSON.stringify(next),
    next.updated_at,
  )
  return next
}

/** Owner (Shabib) and Admin always control Website connection settings and publisher assignments. */
export function canManageWebsiteAccess(user: AccessUser): boolean {
  if (!user || user.party_id) return false
  return isOwnerSwkUser(user) || isAdminSwkUser(user)
}

/** Owner, Admin, wildcard website holders, OR any staff member assigned by role or user ID for main website listings. */
export function canPublishToWebsite(user: AccessUser): boolean {
  if (!user || user.party_id) return false
  if (canManageWebsiteAccess(user)) return true
  if (can(user as SessionUser, 'website', 'edit')) return true
  const cfg = getWebsitePublisherConfig()
  const uid = Number((user as any).id || 0)
  if (uid > 0 && cfg.user_ids.includes(uid)) return true
  const role = String((user as any).role_name || (user as any).role || '').trim().toLowerCase()
  if (role && cfg.role_names.some(r => r.toLowerCase() === role)) return true
  return false
}

export function assertCanPublishToWebsite(user: AccessUser) {
  if (!canPublishToWebsite(user)) {
    throw forbidden('Only the Owner, Admin, or a role/person assigned for Website Listings can publish to the main website.')
  }
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function mapWebsitePropertyType(raw: unknown): string {
  const s = String(raw || '').trim()
  if (WEBSITE_TYPES.includes(s)) return s
  if (/penthouse/i.test(s)) return 'Penthouse'
  if (/townhouse/i.test(s)) return 'Townhouse'
  if (/villa|mansion|bungalow/i.test(s)) return 'Villa'
  if (/duplex/i.test(s)) return 'Duplex'
  if (/office|commercial|retail|shop|warehouse/i.test(s)) return 'Office'
  return 'Apartment'
}

function mapWebsitePurpose(rec: Record<string, any>): 'off-plan' | 'rent' | 'buy' {
  const d = `${rec.department_division || ''} ${rec.launch_status || ''} ${rec.status || ''}`
  if (/off-plan|new launch/i.test(d)) return 'off-plan'
  if (/leas|rent/i.test(d)) return 'rent'
  return 'buy'
}

function mapWebsiteStatus(raw: unknown): 'available' | 'reserved' | 'rented' | 'sold' {
  const s = String(raw || '').toLowerCase()
  if (s.includes('sold')) return 'sold'
  if (s.includes('rent') || s.includes('leas')) return 'rented'
  if (s.includes('reserv') || s.includes('offer') || s.includes('hold')) return 'reserved'
  return 'available'
}

function resolvePublicAdvisorSlug(user?: AccessUser, fallbackEmail?: string | null): string {
  const candidates = [
    String(fallbackEmail || '').trim().toLowerCase(),
    String(user?.email || '').trim().toLowerCase(),
  ].filter(Boolean)
  for (const em of candidates) {
    const match = SWK_TEAM_PROFILES.find(p => p.onWebsite && !isRestrictedPublicProfile(p) && p.email?.toLowerCase() === em)
    if (match) return match.slug
  }
  return 'mohammad-haseeb'
}

/** Finds an existing website_listings row linked to an OS property or unit. */
export function findLinkedWebsiteListing(entity: 'properties' | 'units', recordId: number): Record<string, any> | undefined {
  const rows = q.all<Record<string, any>>(`SELECT * FROM website_listings WHERE deleted_at IS NULL`)
  for (const r of rows) {
    const p = safeJson(r.payload, {}) as Record<string, any>
    if (p.source_entity === entity && Number(p.source_id) === Number(recordId)) return r
  }
  return undefined
}

export function websiteListingStatusForRecord(entity: 'properties' | 'units', recordId: number) {
  const row = findLinkedWebsiteListing(entity, recordId)
  if (!row) return { linked: false, published: false, listing: null }
  return {
    linked: true,
    published: Boolean(row.published),
    hot_offer: Boolean(row.hot_offer),
    listing: {
      id: row.id,
      reference: row.reference,
      slug: row.slug,
      title: row.title,
      published: Boolean(row.published),
      hot_offer: Boolean(row.hot_offer),
      liveUrl: `${WEBSITE_URL}/properties/${row.slug}`,
      updated_at: row.updated_at,
    },
  }
}

/** Lists OS properties and units along with their current main-website publication status. */
export function listPublishableOsInventory(search = '', limit = 100) {
  const props = q.all<Record<string, any>>(
    `SELECT id, property_no, title, project_name, emirate, department_division, property_type, status, launch_status, bedrooms, starting_price, handover_quarter, payment_plan, updated_at
     FROM properties WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT ?`,
    limit,
  )
  const units = q.all<Record<string, any>>(
    `SELECT u.id, u.unit_no, u.property_id, u.property_type, u.status, u.bedrooms, u.price, u.area_sqft, u.updated_at, p.title AS property_title
     FROM units u LEFT JOIN properties p ON p.id = u.property_id WHERE u.deleted_at IS NULL ORDER BY u.updated_at DESC LIMIT ?`,
    limit,
  )
  const linkedMap = new Map<string, Record<string, any>>()
  for (const r of q.all<Record<string, any>>(`SELECT id, reference, slug, published, hot_offer, payload, updated_at FROM website_listings WHERE deleted_at IS NULL`)) {
    const p = safeJson(r.payload, {}) as Record<string, any>
    if (p.source_entity && p.source_id) linkedMap.set(`${p.source_entity}:${p.source_id}`, r)
  }

  const qlow = search.trim().toLowerCase()
  const items = [
    ...props.map(p => {
      const wl = linkedMap.get(`properties:${p.id}`)
      return {
        entity: 'properties' as const,
        id: Number(p.id),
        code: p.property_no || `PRJ-${p.id}`,
        title: p.title || p.project_name || `Project #${p.id}`,
        kind: /off-plan/i.test(`${p.department_division || ''} ${p.launch_status || ''}`) ? 'Off-Plan' : /leas/i.test(String(p.department_division || '')) ? 'Leasing' : 'Secondary',
        property_type: p.property_type || 'Apartment',
        status: p.status || 'Available',
        price_aed: Number(p.starting_price || 0),
        website: wl ? { id: wl.id, slug: wl.slug, published: Boolean(wl.published), hot_offer: Boolean(wl.hot_offer), liveUrl: `${WEBSITE_URL}/properties/${wl.slug}` } : null,
      }
    }),
    ...units.map(u => {
      const wl = linkedMap.get(`units:${u.id}`)
      const title = [u.property_title, u.unit_no ? `Unit ${u.unit_no}` : `Unit #${u.id}`].filter(Boolean).join(' – ')
      return {
        entity: 'units' as const,
        id: Number(u.id),
        code: u.unit_no || `UNIT-${u.id}`,
        title,
        kind: 'Unit',
        property_type: u.property_type || 'Apartment',
        status: u.status || 'Available',
        price_aed: Number(u.price || 0),
        website: wl ? { id: wl.id, slug: wl.slug, published: Boolean(wl.published), hot_offer: Boolean(wl.hot_offer), liveUrl: `${WEBSITE_URL}/properties/${wl.slug}` } : null,
      }
    }),
  ]

  return qlow ? items.filter(i => `${i.title} ${i.code} ${i.kind} ${i.property_type}`.toLowerCase().includes(qlow)) : items
}

/**
 * Publishes (creates or updates) an OS Property or Unit — together with any Project Ecosystem assets —
 * directly into `website_listings`, and auto-deploys to `swkpropertiesuae.com` when configured.
 */
export async function publishOsRecordToWebsite(opts: {
  entity: 'properties' | 'units'
  recordId: number
  hotOffer?: boolean
  badge?: string | null
  deployNow?: boolean
  ctx: Ctx
}) {
  assertCanPublishToWebsite(opts.ctx.user)
  const rec = getRecord(getDef(opts.entity), opts.recordId, SYSTEM_CTX, { children: false }) as Record<string, any>
  if (!rec) throw bad('Record not found')

  const parent = opts.entity === 'units' && rec.property_id
    ? (getRecord(getDef('properties'), Number(rec.property_id), SYSTEM_CTX, { children: false }) as Record<string, any> | null)
    : null
  const merged = parent ? { ...parent, ...rec } : rec
  const title = opts.entity === 'units'
    ? [parent?.title || parent?.project_name, rec.unit_no ? `Unit ${rec.unit_no}` : ''].filter(Boolean).join(' – ') || `Unit #${rec.id}`
    : String(rec.title || rec.project_name || `Project #${rec.id}`)

  const community = String(merged._labels?.community_ref || merged.community || merged.emirate || 'Dubai').trim()
  const developer = String(merged._labels?.developer_ref || merged.developer || '').trim()
  const purpose = mapWebsitePurpose(merged)
  const status = mapWebsiteStatus(merged.status)
  const propertyType = mapWebsitePropertyType(merged.property_type)
  const priceAed = Number(rec.price ?? rec.starting_price ?? parent?.starting_price ?? 0) || 0

  // Gather media from record, parent property, and Project Ecosystem
  const mediaList = normalizeMediaList(rec.media?.length ? rec.media : parent?.media)
  const firstPublicPhoto = mediaList.find(m => m.kind === 'photo' && !m.url.startsWith('/api/files/'))?.url
  const imageUrl = String(merged.image_url || firstPublicPhoto || '/img/listings/dubai-skyline-default.webp')

  let brochureUrl = String(merged.brochure_url || '').trim() || undefined
  const eco = getEcoFor(opts.entity, opts.recordId)
  if (eco) {
    const ecoPdf = assetsOf(eco.id).find(a => a.kind === 'pdf_pack' && a.status === 'ready')
    const shareToken = ecoPdf ? (safeJson(ecoPdf.meta_json, {}) as any).share_token : null
    if (shareToken && !brochureUrl) {
      brochureUrl = `/api/public/ecosystem/${shareToken}`
    }
  }

  const existing = findLinkedWebsiteListing(opts.entity, opts.recordId)
  const wlDef = getDef('website_listings')

  let slug = existing?.slug || slugify(title) || `listing-${opts.entity}-${opts.recordId}`
  if (!existing) {
    const baseSlug = slug
    let n = 1
    while (q.val(`SELECT 1 FROM website_listings WHERE slug = ? AND deleted_at IS NULL`, slug)) slug = `${baseSlug}-${++n}`
  }

  let reference = existing?.reference || String(rec.property_no || rec.unit_no || `SWK-DXB-${new Date().getFullYear()}-${opts.recordId}`).toUpperCase()
  if (!existing) {
    const baseRef = reference
    let n = 1
    while (q.val(`SELECT 1 FROM website_listings WHERE reference = ? AND deleted_at IS NULL`, reference)) reference = `${baseRef}-${++n}`
  }

  const existingPayload = existing ? safeJson(existing.payload, {}) : {}
  const wlPayload: Record<string, any> = {
    reference,
    slug,
    title,
    subtitle: String(merged.payment_plan_summary || merged.handover_quarter || `${community} · ${propertyType}`).slice(0, 180),
    purpose,
    status,
    property_type: propertyType,
    published: true,
    hot_offer: opts.hotOffer !== undefined ? opts.hotOffer : Boolean(existing?.hot_offer ?? false),
    badge: opts.badge !== undefined ? opts.badge : (existing?.badge || (purpose === 'off-plan' ? 'New Launch' : 'Verified Permit')),
    community,
    community_slug: slugify(community),
    building: String(parent?.title || merged.project_name || title),
    developer,
    developer_slug: slugify(developer),
    price_aed: priceAed,
    bedrooms: Number(merged.bedrooms ?? 0) || 0,
    bathrooms: Number(merged.bathrooms ?? 0) || 0,
    area_sqft: Number(merged.area_sqft ?? merged.size_sqft ?? 0) || 0,
    furnished: merged.furnishing === 'Furnished' || merged.furnishing === 'Partly furnished' ? merged.furnishing : 'Unfurnished',
    completion: purpose === 'off-plan' ? 'Off-Plan' : 'Ready',
    handover: String(merged.handover_quarter || '').trim() || undefined,
    payment_plan: String(merged.payment_plan_summary || merged.payment_plan || '').trim() || undefined,
    agent_slug: existing?.agent_slug || resolvePublicAdvisorSlug(opts.ctx.user),
    image_url: imageUrl,
    video_url: merged.video_url || existing?.video_url || undefined,
    virtual_tour_url: merged.virtual_tour_url || existing?.virtual_tour_url || undefined,
    model_3d_url: merged.model_3d_url || existing?.model_3d_url || undefined,
    floor_plan_url: merged.floor_plan_url || existing?.floor_plan_url || undefined,
    brochure_url: brochureUrl || existing?.brochure_url || undefined,
    description: String(merged.description || `${title} in ${community}. Direct advisory by SWK Properties LLC, Dubai.`),
    features: String(merged.amenities || existing?.features || ''),
    media: mediaList,
    payload: {
      ...existingPayload,
      source_entity: opts.entity,
      source_id: opts.recordId,
      ecosystem_id: eco?.id ?? null,
      synced_from_os_at: nowIso(),
      synced_by: opts.ctx.user?.name || 'SWK OS',
    },
  }

  // Enforce Zero-Shabib public privacy lock before writing to website_listings
  assertZeroShabibPublicPayload(wlPayload, 'Direct Website Listing Sync')

  const saved = existing
    ? patchRecord(wlDef, existing.id, wlPayload, SYSTEM_CTX)
    : createRecord(wlDef, wlPayload, SYSTEM_CTX)

  audit(opts.ctx, getDef(opts.entity), opts.recordId, 'website-published', { website_listing_id: [existing?.id ?? null, saved.id], slug: [null, saved.slug] }, title)

  const pubCfg = getWebsitePublisherConfig()
  const deployCfg = websiteDeployConfig()
  let deploy: Record<string, any> | null = null
  const shouldDeploy = opts.deployNow ?? pubCfg.auto_deploy
  if (shouldDeploy && deployCfg.tokenSet) {
    try {
      deploy = await deployWebsite(opts.ctx.user ?? null)
    } catch (e: any) {
      deploy = { status: 'deploy_error', error: String(e?.message || e) }
    }
  } else if (shouldDeploy && !deployCfg.tokenSet) {
    deploy = { status: 'cms_live_only', note: 'Published to SWK OS live CMS feed. Add Website GitHub Token in Website Studio to auto-push commits to swkpropertiesuae.com.' }
  }

  return {
    action: existing ? 'updated' : 'created',
    listing: {
      id: saved.id,
      reference: saved.reference,
      slug: saved.slug,
      title: saved.title,
      published: Boolean(saved.published),
      hot_offer: Boolean(saved.hot_offer),
      liveUrl: `${WEBSITE_URL}/properties/${saved.slug}`,
    },
    deploy,
  }
}

/** Hides a linked listing from the main website and optionally triggers deploy. */
export async function unpublishOsRecordFromWebsite(opts: {
  entity: 'properties' | 'units'
  recordId: number
  deployNow?: boolean
  ctx: Ctx
}) {
  assertCanPublishToWebsite(opts.ctx.user)
  const existing = findLinkedWebsiteListing(opts.entity, opts.recordId)
  if (!existing) throw bad('This record is not currently published on the main website')
  patchRecord(getDef('website_listings'), existing.id, { published: false }, SYSTEM_CTX)
  audit(opts.ctx, getDef(opts.entity), opts.recordId, 'website-unpublished', { published: [true, false] }, existing.title)

  const pubCfg = getWebsitePublisherConfig()
  const deployCfg = websiteDeployConfig()
  let deploy: Record<string, any> | null = null
  if ((opts.deployNow ?? pubCfg.auto_deploy) && deployCfg.tokenSet) {
    try { deploy = await deployWebsite(opts.ctx.user ?? null) } catch (e: any) { deploy = { status: 'deploy_error', error: String(e?.message || e) } }
  }
  return { ok: true, id: existing.id, deploy }
}
