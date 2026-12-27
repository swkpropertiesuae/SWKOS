/**
 * Direct OS <-> Main Website (swkpropertiesuae.com) Listing Integration & Publisher Access Control.
 *
 * - Owner (Shabib) & Admin can assign Website Listing Publishers by ROLE (e.g. Manager, Listing Coordinator,
 *   Sales Advisor, Office Admin) and/or by SPECIFIC PERSON, and toggle auto-deploy to swkpropertiesuae.com.
 * - Any Owner, Admin, or assigned Website Publisher can publish/update/unpublish OS properties, units,
 *   and Project Ecosystems directly to `website_listings` and push live to `swkpropertiesuae.com` in one click.
 * - A published record stays in step: syncWebsite() runs every five minutes, takes over what changed on the record and
 *   sends it. What somebody typed in Website Studio is kept until that same detail changes on the record.
 * - Strictly enforces `assertZeroShabibPublicPayload` on every published record.
 */
import { q, tx } from '../db'
import { audit, can, createRecord, getDef, getRecord, patchRecord, SYSTEM_CTX, type Ctx, type SessionUser } from '../engine'
import { bad, forbidden, fromCents, nowIso, safeJson } from '../util'
import { isAdminSwkUser, isOwnerSwkUser } from '../staff-access'
import { coverPhotoUrl, normalizeMediaList } from '../../shared/media'
import { WEBSITE_TYPES, WEBSITE_URL } from '../../shared/entities/website'
import { SWK_TEAM_PROFILES } from '../team-profiles'
import { assertZeroShabibPublicPayload, isRestrictedPublicProfile } from '../../shared/zero-shabib-guard'
import { deployWebsite, hideWebsiteListing, lastWebsiteDeploy, websiteBlockedReason, websiteChanged, websiteDeployConfig, websitePlace } from '../website'
import { assetsOf, getEcoFor } from './ecosystem'
import { assertNoWebsiteHold } from './bayut-sync'
import { savePermit, unitName } from './permits'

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

/** Off-plan is what a developer still sells. A finished home needs its own Trakheesi permit, so it never counts as off-plan. */
function mapWebsitePurpose(rec: Record<string, any>, unit?: Record<string, any>): 'off-plan' | 'rent' | 'buy' {
  const division = String(rec.department_division || '')
  if (unit ? !Number(unit.sale_price) && Number(unit.rent_annual) > 0 : /leas/i.test(division)) return 'rent'
  const offPlan = rec.is_off_plan || rec.status === 'Off-Plan' || /off-plan/i.test(division)
  return offPlan && rec.launch_status !== 'Ready / Completed' ? 'off-plan' : 'buy'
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
    // Launches from before the link was kept carry the project's number in their reference.
    if (entity === 'properties' && !p.source_entity && new RegExp(`^SWK-OP-\\d{4}-${Number(recordId)}$`).test(String(r.reference))) return r
  }
  return undefined
}

export type WebsiteState = 'off' | 'blocked' | 'waiting' | 'live'

/** Where a record stands on the main website. 'live' only when its public page really opens. */
export async function websiteListingStatusForRecord(entity: 'properties' | 'units', recordId: number) {
  const row = findLinkedWebsiteListing(entity, recordId)
  const dld = (safeJson(row?.payload, {}) as Record<string, any>).dld
  const { state, reason } = row?.published ? await websiteState(row) : { state: 'off' as WebsiteState, reason: null }
  return {
    state,
    reason,
    published: Boolean(row?.published),
    hot_offer: Boolean(row?.hot_offer),
    liveUrl: row ? `${WEBSITE_URL}/properties/${row.slug}` : null,
    ...needsForWebsite(entity, recordId, dld),
  }
}

async function websiteState(row: Record<string, any>): Promise<{ state: WebsiteState; reason: string | null }> {
  const last = lastWebsiteDeploy()
  const blocked = websiteBlockedReason(row.id) ?? last?.skipped?.find((s: any) => s.slug === row.slug)?.reason
  if (blocked) return { state: 'blocked', reason: blocked }
  if (!websiteDeployConfig().tokenSet) return { state: 'waiting', reason: 'The website is not connected yet. An Admin saves the publishing key once in Website Studio, then it goes live by itself.' }
  if (last?.error) return { state: 'waiting', reason: `The website did not take the update: ${last.error} SWK OS tries again every five minutes.` }
  if (websiteChanged()) return { state: 'waiting', reason: getWebsitePublisherConfig().auto_deploy ? 'The latest change is on its way to the website.' : 'Automatic publishing is off. Send it with "Publish & Deploy" in Website Studio.' }
  const page = await fetch(`${WEBSITE_URL}/properties/${row.slug}`, { signal: AbortSignal.timeout(6_000) }).catch(() => null)
  void page?.body?.cancel()
  return page?.ok ? { state: 'live', reason: null } : { state: 'waiting', reason: 'The website is building the page. This takes a few minutes.' }
}

/** What the publish button has to ask for: homes for sale or rent need a permit, off-plan does not. */
function needsForWebsite(entity: 'properties' | 'units', recordId: number, dld?: Record<string, any>) {
  const { purpose, permit } = websiteFacts(entity, recordId, dld)
  return { purpose, permit: { ...permit, verified: Boolean(permit.permitNumber && dld?.permitVerified && dld.permitNumber === permit.permitNumber) } }
}

/** Lists OS properties and units along with their current main-website publication status. */
export function listPublishableOsInventory(search = '', shown = 100) {
  const limit = search.trim() ? 5000 : shown // a search looks through everything
  const props = q.all<Record<string, any>>(
    `SELECT id, property_no, title, project_name, emirate, department_division, is_off_plan, property_type, status, launch_status, bedrooms, price, rent_annual, handover_quarter, payment_plan, updated_at
     FROM properties WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT ?`,
    limit,
  )
  const units = q.all<Record<string, any>>(
    `SELECT u.id, u.unit_no, u.property_id, p.property_type, p.department_division, p.is_off_plan, p.launch_status, p.status AS property_status, u.status, u.bedrooms, u.sale_price, u.rent_annual, u.area_sqft, u.updated_at, p.title AS property_title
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
        price_aed: Number(fromCents(p.price || p.rent_annual || 0)),
        needs_permit: mapWebsitePurpose(p) !== 'off-plan',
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
        price_aed: Number(fromCents(u.sale_price || u.rent_annual || 0)),
        needs_permit: mapWebsitePurpose({ ...u, status: u.property_status }, u) !== 'off-plan',
        website: wl ? { id: wl.id, slug: wl.slug, published: Boolean(wl.published), hot_offer: Boolean(wl.hot_offer), liveUrl: `${WEBSITE_URL}/properties/${wl.slug}` } : null,
      }
    }),
  ]

  return qlow ? items.filter(i => `${i.title} ${i.code} ${i.kind} ${i.property_type}`.toLowerCase().includes(qlow)).slice(0, 200) : items
}

const listOf = (v: unknown) => {
  const rows = String(v ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  return rows.length === 1 ? rows[0]!.split(',').map(s => s.trim()).filter(Boolean) : rows
}

/** Everything the website shows that comes from the record itself, the project it is in, its media and its permit. */
function websiteFacts(entity: 'properties' | 'units', recordId: number, dld: Record<string, any> = {}) {
  const rec = getRecord(getDef(entity), recordId, SYSTEM_CTX, { children: false }) as Record<string, any>
  const unit = entity === 'units' ? rec : undefined
  const project = unit ? getRecord(getDef('properties'), Number(rec.property_id), SYSTEM_CTX, { children: false }) as Record<string, any> : rec
  const purpose = mapWebsitePurpose(project, unit)
  const type = mapWebsitePropertyType(unit && /office|commercial|retail|showroom|warehouse|industrial/i.test(unit.unit_type || '') ? 'Office' : project.property_type)
  const community = String(project._labels?.community_ref || project.community_id || project.sub_community || project.emirate || 'Dubai').trim()
  const developer = String(project._labels?.developer_ref || project.developer_id || '').trim()
  const projectName = String(project.title || project.project_name)
  // The website reads 0 as a studio, so a number nobody entered stays empty and holds the page back.
  const bedrooms: number | null = rec.bedrooms ?? (/studio/i.test(project.property_type || '') || type === 'Office' ? 0 : null)
  // A unit's door number stays inside SWK OS: the page names its size, its type and the project.
  const title = unit ? `${type === 'Office' ? '' : bedrooms === 0 ? 'Studio ' : bedrooms ? `${bedrooms} BR ` : ''}${bedrooms === 0 && type === 'Apartment' ? '' : `${type} `}in ${projectName}` : projectName
  const plan = String(project.payment_plan_summary || project.payment_plan || '').trim()
  const media = normalizeMediaList(rec.media?.some?.((m: any) => (m.kind ?? 'photo') === 'photo') ? rec.media : [...(rec.media ?? []), ...(project.media ?? [])])
  const eco = getEcoFor(entity, recordId)
  const pack = eco && assetsOf(eco.id).find(a => a.kind === 'pdf_pack' && a.status === 'ready')
  const shareToken = pack ? (safeJson(pack.meta_json, {}) as any).share_token : null
  const furnishing = rec.furnishing || project.furnishing
  // A permit belongs to one unit, so a unit never takes the permit of its project.
  const known = unit ? q.get<Record<string, any>>(`SELECT permit_no, expiry_date FROM trakheesi_permits WHERE deleted_at IS NULL AND status = 'Active' AND unit_id = ? ORDER BY expiry_date DESC LIMIT 1`, recordId) : null
  const permitNumber = String((unit ? dld.permitNumber || known?.permit_no : rec.rera_permit_no) || '').trim()
  const permitExpiry = String((unit ? (known?.permit_no === permitNumber && known?.expiry_date) || dld.permitExpiry : rec.permit_expiry) || '').slice(0, 10)
  return {
    title,
    subtitle: [developer, community, purpose === 'off-plan' && plan ? plan : type].filter(Boolean).join(' · ').slice(0, 180),
    purpose,
    status: mapWebsiteStatus(rec.status),
    property_type: type,
    community,
    community_slug: slugify(community),
    building: String(project.building_name || project.project_name || projectName),
    developer,
    developer_slug: slugify(developer),
    price_aed: Number(purpose === 'rent' ? rec.rent_annual : unit ? unit.sale_price || project.price : rec.price) || 0,
    bedrooms,
    bathrooms: Number(rec.bathrooms ?? project.bathrooms) || 0,
    area_sqft: Number(rec.area_sqft ?? project.area_sqft) || 0,
    furnished: /fully/i.test(furnishing) ? 'Furnished' : /semi/i.test(furnishing) ? 'Partly furnished' : 'Unfurnished',
    completion: purpose === 'off-plan' ? 'Off-Plan' : 'Ready',
    handover: purpose === 'off-plan' ? String(project.handover_quarter || project.completion_year || '') : '',
    payment_plan: purpose === 'off-plan' ? plan : '',
    image_url: coverPhotoUrl(media),
    video_url: rec.video_url || project.video_url || null,
    virtual_tour_url: rec.virtual_tour_url || project.virtual_tour_url || null,
    model_3d_url: project.model_3d_url || null,
    floor_plan_url: rec.floor_plan_url || project.floor_plan_url || null,
    brochure_url: project.brochure_url || (shareToken ? `/api/public/ecosystem/${shareToken}` : null),
    description: String(project.description || '').trim() || `${title}, ${community}. Ask SWK Properties for viewings and details.`,
    features: [...new Set([...listOf(project.features), ...listOf(project.amenities)])].join('\n'),
    media,
    place: websitePlace(rec.latitude || project.latitude, rec.longitude || project.longitude, slugify(community)),
    permit: { permitNumber, permitExpiry },
    // Not for advertising any more, for a reason the website has no word for.
    withdrawn: ['Withdrawn', 'Blocked', 'Under Maintenance'].includes(rec.status) ? String(rec.status) : rec.active === false || rec.active === 0 ? 'inactive' : '',
  }
}

export interface PermitCheck { no?: string; expiry?: string | null; verified?: boolean }
interface ListingChoices { hotOffer?: boolean; badge?: string | null; permit?: PermitCheck; agentSlug?: string }

/** Creates the website listing of a record, or takes over what changed on the record since the last time. */
export function saveWebsiteListing(entity: 'properties' | 'units', recordId: number, ctx: Ctx, choices: ListingChoices = {}) {
  const existing = findLinkedWebsiteListing(entity, recordId)
  const old = safeJson(existing?.payload, {}) as Record<string, any>
  const { permit: check } = choices
  if (check?.no !== undefined && entity === 'properties') patchRecord(getDef('properties'), recordId, { rera_permit_no: check.no || null, permit_expiry: check.expiry || null }, ctx)
  const facts = websiteFacts(entity, recordId, check?.no !== undefined ? { permitNumber: check.no, permitExpiry: check.expiry } : old.dld)
  const { place, permit, withdrawn, ...fields } = facts
  const news = Object.fromEntries(Object.entries(fields).filter(([k, v]) => !old.facts || JSON.stringify(v) !== JSON.stringify(old.facts[k])))
  // The check of a permit counts for that number only.
  const permitVerified = Boolean(permit.permitNumber && (check?.verified ?? (old.dld?.permitVerified && old.dld.permitNumber === permit.permitNumber)))
  const free = (column: 'slug' | 'reference', base: string) => {
    let value = base, n = 1
    while (q.val(`SELECT 1 FROM website_listings WHERE ${column} = ?`, value)) value = `${base}-${++n}`
    return value
  }
  const row: Record<string, any> = {
    ...news,
    ...(existing ? {} : {
      slug: free('slug', slugify(facts.title.toLowerCase().includes(facts.developer.split(' ')[0]!.toLowerCase()) ? facts.title : `${facts.title}-${facts.developer}`).slice(0, 80) || `listing-${entity}-${recordId}`),
      reference: free('reference', `SWK-${entity === 'units' ? 'UN' : facts.purpose === 'off-plan' ? 'OP' : 'PR'}-${nowIso().slice(0, 4)}-${recordId}`),
      sort_order: 5,
      agent_slug: choices.agentSlug || resolvePublicAdvisorSlug(ctx.user),
    }),
    published: true,
    hot_offer: choices.hotOffer ?? Boolean(existing?.hot_offer),
    badge: choices.badge !== undefined ? choices.badge : existing?.badge || (facts.purpose === 'off-plan' ? 'New Launch' : 'Verified Permit'),
    payload: {
      ...old,
      ...place,
      dld: { permitIssued: '', orn: '51517', brn: '', madmounQrId: '', verificationUrl: 'https://dubailand.gov.ae', ...permit, permitVerified },
      source_entity: entity,
      source_id: recordId,
      facts,
    },
  }
  assertZeroShabibPublicPayload(row, 'Direct Website Listing Sync')
  const saved = existing ? patchRecord(getDef('website_listings'), existing.id, row, SYSTEM_CTX) : createRecord(getDef('website_listings'), row, SYSTEM_CTX)
  return { saved, created: !existing, withdrawn }
}

/** Sends the listings to the website. Never throws: the listing is saved, and the five-minute sync tries again. */
export async function sendToWebsite(by: { name?: string | null } | null, deployNow?: boolean): Promise<Record<string, any> | null> {
  if (!(deployNow ?? getWebsitePublisherConfig().auto_deploy)) return null
  if (!websiteDeployConfig().tokenSet) return { status: 'not_connected' }
  return deployWebsite(by, 'listings').catch((e: any) => ({ status: 'deploy_error', error: String(e?.message || e) }))
}

/** The permit goes into the permit list too, so SWK OS warns before it ends and when the unit is closed. */
export function keepPermit(entity: 'properties' | 'units', recordId: number, permit: PermitCheck, ctx: Ctx) {
  const known = q.get<{ id: number; status: string; unit_id: number | null; expiry_date: string | null }>(`SELECT id, status, unit_id, expiry_date FROM trakheesi_permits WHERE deleted_at IS NULL AND permit_no = ?`, permit.no)
  if (!known) {
    const { title, purpose } = websiteFacts(entity, recordId)
    savePermit(null, { permit_no: permit.no, expiry_date: permit.expiry || null, purpose: purpose === 'rent' ? 'Rent' : 'Sale', unit_label: title.slice(0, 200), ...(entity === 'units' ? { unit_id: recordId } : {}) }, ctx)
    return
  }
  if (known.status === 'Closed' || known.status === 'Cancelled') throw bad(`Permit ${permit.no} is ${known.status.toLowerCase()} in the permit list of SWK OS. Enter the permit that is active now.`)
  if (entity === 'units' && known.unit_id && Number(known.unit_id) !== recordId) throw bad(`Permit ${permit.no} belongs to ${unitName(Number(known.unit_id))}. Every unit needs its own permit.`)
  if (permit.expiry && permit.expiry !== known.expiry_date) savePermit(Number(known.id), { expiry_date: permit.expiry }, ctx)
}

/** Publishes or updates a property or unit on swkpropertiesuae.com. Refuses, and keeps nothing, when it cannot be shown there. */
export async function publishOsRecordToWebsite(opts: ListingChoices & { entity: 'properties' | 'units'; recordId: number; deployNow?: boolean; ctx: Ctx }) {
  const { entity, recordId, ctx } = opts
  assertCanPublishToWebsite(ctx.user)
  const def = getDef(entity)
  const { saved, created } = tx(() => {
    if (opts.permit?.no) keepPermit(entity, recordId, opts.permit, ctx)
    for (const advert of q.all<Record<string, any>>(`SELECT * FROM portal_listings WHERE deleted_at IS NULL AND ${entity === 'units' ? 'unit_id = ?' : 'property_id = ? AND unit_id IS NULL'}`, recordId)) assertNoWebsiteHold(advert)
    const r = saveWebsiteListing(entity, recordId, ctx, opts)
    const reason = r.withdrawn ? `its status is ${r.withdrawn}` : websiteBlockedReason(r.saved.id)
    if (reason) throw bad(`Not ready for the website: ${reason}.`)
    audit(ctx, def, recordId, 'website-published', { website_listing_id: [r.created ? null : r.saved.id, r.saved.id], slug: [null, r.saved.slug] }, r.saved.title)
    return r
  })
  return {
    action: created ? 'created' : 'updated',
    listing: { id: saved.id, reference: saved.reference, slug: saved.slug, title: saved.title, hot_offer: Boolean(saved.hot_offer), liveUrl: `${WEBSITE_URL}/properties/${saved.slug}` },
    deploy: await sendToWebsite(ctx.user ?? null, opts.deployNow),
  }
}

/** Takes a record off the main website. */
export async function unpublishOsRecordFromWebsite(opts: { entity: 'properties' | 'units'; recordId: number; deployNow?: boolean; ctx: Ctx }) {
  assertCanPublishToWebsite(opts.ctx.user)
  const existing = findLinkedWebsiteListing(opts.entity, opts.recordId)
  if (!existing) throw bad('This record is not currently published on the main website')
  hideWebsiteListing(existing.id)
  audit(opts.ctx, getDef(opts.entity), opts.recordId, 'website-unpublished', { published: [true, false] }, existing.title)
  return { ok: true, id: existing.id, deploy: await sendToWebsite(opts.ctx.user ?? null, opts.deployNow) }
}

/**
 * Every five minutes: what changed on a published property or unit goes to its listing, and the website gets every change
 * that has not reached it yet. Starts once somebody has published for the first time.
 */
export async function syncWebsite(): Promise<{ changed: number; sent: boolean }> {
  let changed = 0
  for (const row of q.all<{ id: number; payload: string }>(`SELECT id, payload FROM website_listings WHERE deleted_at IS NULL AND published = 1`)) {
    const { source_entity: entity, source_id, facts, dld } = safeJson(row.payload, {}) as Record<string, any>
    if (!facts || (entity !== 'properties' && entity !== 'units')) continue
    try {
      const there = q.val(`SELECT 1 FROM ${entity} WHERE id = ? AND deleted_at IS NULL`, source_id)
      const now = there ? websiteFacts(entity, source_id, dld) : null
      if (now && JSON.stringify(now) === JSON.stringify(facts)) continue
      if (now && !now.withdrawn) saveWebsiteListing(entity, source_id, SYSTEM_CTX)
      else hideWebsiteListing(Number(row.id))
      changed++
    } catch (e) { console.error('website sync', entity, source_id, e) }
  }
  const due = Boolean(lastWebsiteDeploy()) && getWebsitePublisherConfig().auto_deploy && websiteDeployConfig().tokenSet && websiteChanged()
  if (due) await deployWebsite({ name: 'the five-minute sync' }, 'listings')
  return { changed, sent: due }
}
