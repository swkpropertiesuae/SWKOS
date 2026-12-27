/**
 * Bayut Listing Insights Sync, Simple All-Department Inventory Quick-Add,
 * Multi-Photo Gallery Manager, and 2-Gate Live Website Approval Pipeline
 * (Staff / Bayut Selection -> Manager Mohammad Haseeb Approval -> Owner Shabib Final Approval -> Live Website).
 */
import zlib from 'node:zlib'
import { q, inDemo, tx } from '../db'
import { audit, createRecord, getDef, getRecord, patchRecord, SYSTEM_CTX, type Ctx, type SessionUser } from '../engine'
import { bad, forbidden, fromCents, nowIso, safeJson, toCents } from '../util'
import { isAdminSwkUser, isManagerSwkUser, isOwnerSwkUser } from '../staff-access'
import { WEBSITE_TYPES, WEBSITE_URL } from '../../shared/entities/website'
import { SWK_TEAM_PROFILES } from '../team-profiles'
import { assertZeroShabibPublicPayload, isRestrictedPublicProfile } from '../../shared/zero-shabib-guard'
import { websiteBlockedReason } from '../website'
import { canPublishToWebsite, keepPermit, publishOsRecordToWebsite, saveWebsiteListing, sendToWebsite } from './website-sync'
import { notify, notifyLeadership } from '../notify'
import { emitChange } from '../changefeed'
import { STOCK_PHOTO } from '../../shared/media'
import seedBayutRows from '../seed/bayut-listings-data.json'
import dubizzleUnits from '../seed/dubizzle-units.json'

const BAYUT_SEED_KEY = 'seed:bayut_insights_v1'
const DUBIZZLE_UNITS_KEY = 'seed:dubizzle_units_v1'

export interface BayutSeedItem {
  bayut_listing_id: string
  portal: string
  portal_ref: string
  title: string
  listing_url: string
  image_url: string
  gallery: string[]
  purpose: string
  department: 'Off-Plan' | 'Secondary' | 'Leasing' | string
  completion: string
  property_type: string
  bayut_category: string
  emirate: string
  community: string
  sub_community: string
  building: string
  location_path: string
  extra_locations?: string[]
  bedrooms: number
  bathrooms: number
  size_sqft: number
  price: number
  rent_frequency: string
  agent_name: string
  status: string
  verified: boolean
  featured: boolean
  listing_type: string
  signature_days?: number
  hot_days?: number
  validation_status: string
  portals_list: string
  active_days: number
  impressions: number
  clicks: number
  leads: number
  views: number
  quality_score: number
  bayut_image_count: string
  description_score?: string
  description_chars?: number
  floor_plan_score?: string
  agent_profile_score?: string
  published_date: string
  last_updated_on?: string
}

const COMM_GALLERY: Array<[string, string[]]> = [
  ['business bay', ['/media/communities/business-bay.webp', '/media/properties/business-bay-executive-tower-2.webp', '/media/communities/sheikh-zayed-road.webp']],
  ['downtown', ['/media/communities/downtown-dubai.webp', '/media/properties/marina-sky-penthouse-1.webp', '/media/communities/business-bay.webp']],
  ['marina', ['/media/communities/dubai-marina.webp', '/media/properties/marina-sky-penthouse-1.webp', '/media/communities/palm-jumeirah.webp']],
  ['palm', ['/media/communities/palm-jumeirah.webp', '/media/properties/palm-garden-homes-1.webp', '/media/communities/dubai-marina.webp']],
  ['jvc', ['/media/communities/jvc.webp', '/media/properties/jvc-boulevard-residences-2.webp', '/media/properties/river-cove-residences-1.webp']],
  ['jumeirah village', ['/media/communities/jvc.webp', '/media/properties/jvc-boulevard-residences-2.webp', '/media/properties/river-cove-residences-1.webp']],
  ['hills', ['/media/communities/dubai-hills-estate.webp', '/media/properties/hills-estate-golf-mansion-1.webp', '/media/properties/golf-fields-1.webp']],
  ['creek', ['/media/communities/dubai-creek-harbour.webp', '/media/properties/creek-harbour-waterside-townhouse-1.webp', '/media/properties/river-cove-residences-1.webp']],
  ['sheikh zayed', ['/media/communities/sheikh-zayed-road.webp', '/media/properties/business-bay-executive-tower-2.webp', '/brand/hq/dubai-skyline-twilight.webp']],
  ['barsha', ['/media/communities/sheikh-zayed-road.webp', '/media/properties/jvc-boulevard-residences-2.webp', '/media/communities/dubai-hills-estate.webp']],
  ['deira', ['/media/communities/dubai-creek-harbour.webp', '/media/properties/business-bay-executive-tower-2.webp', '/media/communities/sheikh-zayed-road.webp']],
  ['bur dubai', ['/media/communities/dubai-creek-harbour.webp', '/media/communities/sheikh-zayed-road.webp', '/media/properties/business-bay-executive-tower-2.webp']],
  ['jlt', ['/media/communities/dubai-marina.webp', '/media/properties/business-bay-executive-tower-2.webp', '/media/communities/sheikh-zayed-road.webp']],
  ['al quoz', ['/media/properties/business-bay-executive-tower-2.webp', '/media/communities/sheikh-zayed-road.webp', '/media/properties/raw-district-2-3.webp']],
  ['investment park', ['/media/properties/raw-district-2-3.webp', '/media/properties/business-bay-executive-tower-2.webp', '/media/communities/jvc.webp']],
  ['sports city', ['/media/properties/golf-fields-1.webp', '/media/communities/jvc.webp', '/media/properties/jvc-boulevard-residences-2.webp']],
  ['motor city', ['/media/properties/golf-fields-1.webp', '/media/properties/arabian-ranches-courtyard-villa-2.webp', '/media/communities/dubai-hills-estate.webp']],
  ['silicon', ['/media/properties/river-cove-residences-1.webp', '/media/properties/jvc-boulevard-residences-2.webp', '/media/communities/business-bay.webp']],
  ['mirdif', ['/media/properties/arabian-ranches-courtyard-villa-2.webp', '/media/properties/villa-sanctuary-6.webp', '/media/communities/dubai-hills-estate.webp']],
  ['jumeirah', ['/media/properties/villa-sanctuary-6.webp', '/media/communities/palm-jumeirah.webp', '/media/properties/palm-garden-homes-1.webp']],
]

export function defaultGalleryFor(location: string, category: string): string[] {
  const loc = String(location || '').toLowerCase()
  const cat = String(category || '').toLowerCase()
  for (const [kw, imgs] of COMM_GALLERY) {
    if (loc.includes(kw)) {
      const out = [...imgs]
      if (/office|shop|showroom|commercial|retail|warehouse/.test(cat) && !out.includes('/brand/hq/al-saqr-suite.webp')) {
        out.push('/brand/hq/al-saqr-suite.webp')
      }
      return out
    }
  }
  if (/villa|townhouse/.test(cat)) {
    return ['/media/properties/villa-sanctuary-6.webp', '/media/properties/arabian-ranches-courtyard-villa-2.webp', '/media/properties/hills-estate-golf-mansion-1.webp']
  }
  if (/office|shop|showroom|commercial|retail|warehouse/.test(cat)) {
    return ['/media/properties/business-bay-executive-tower-2.webp', '/media/communities/sheikh-zayed-road.webp', '/brand/hq/al-saqr-suite.webp']
  }
  return ['/media/properties/jvc-boulevard-residences-2.webp', '/media/communities/downtown-dubai.webp', '/media/properties/marina-sky-penthouse-1.webp']
}

const slugify = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function mapPropType(cat: string): string {
  const c = String(cat || '').trim().toLowerCase()
  if (c.includes('villa')) return 'Villa'
  if (c.includes('townhouse')) return 'Townhouse'
  if (c.includes('penthouse')) return 'Penthouse'
  if (c.includes('duplex')) return 'Duplex'
  if (c.includes('studio')) return 'Studio'
  if (c.includes('office')) return 'Office'
  if (/shop|showroom|retail/.test(c)) return 'Retail'
  if (c.includes('warehouse')) return 'Warehouse'
  if (/plot|land/.test(c)) return 'Plot'
  if (c.includes('building')) return 'Building'
  return 'Apartment'
}

function mapWebsiteType(raw: unknown): string {
  const s = String(raw || '').trim()
  if (WEBSITE_TYPES.includes(s)) return s
  if (/penthouse/i.test(s)) return 'Penthouse'
  if (/townhouse/i.test(s)) return 'Townhouse'
  if (/villa/i.test(s)) return 'Villa'
  if (/duplex/i.test(s)) return 'Duplex'
  if (/office|commercial|retail|shop|showroom|warehouse/i.test(s)) return 'Office'
  return 'Apartment'
}

function matchAgentIdByName(agentName: string): number | null {
  const clean = String(agentName || '').trim().toLowerCase()
  if (!clean) return null
  const agents = q.all<{ id: number; name: string }>(`SELECT id, name FROM agents WHERE deleted_at IS NULL`)
  const exact = agents.find(a => a.name.toLowerCase() === clean)
  if (exact) return Number(exact.id)
  const firstToken = clean.split(/\s+/)[0]
  if (firstToken && firstToken.length >= 3) {
    const partial = agents.find(a => a.name.toLowerCase().includes(firstToken))
    if (partial) return Number(partial.id)
  }
  return null
}

function resolveSafePublicAdvisor(agentName?: string | null, submitterEmail?: string | null): string {
  const nameClean = String(agentName || '').trim().toLowerCase()
  const emailClean = String(submitterEmail || '').trim().toLowerCase()
  for (const p of SWK_TEAM_PROFILES) {
    if (!p.onWebsite || isRestrictedPublicProfile(p)) continue
    if (emailClean && p.email?.toLowerCase() === emailClean) return p.slug
    if (nameClean && (p.name.toLowerCase().includes(nameClean) || nameClean.includes(p.name.toLowerCase().split(' ')[0]))) {
      return p.slug
    }
  }
  return 'mohammad-haseeb'
}

/** Can approve Stage 1 (Operations Manager Haseeb, Admin, or Owner). */
export function canManagerApproveWebsite(user: SessionUser | null | undefined): boolean {
  if (!user || user.party_id) return false
  return isManagerSwkUser(user) || isAdminSwkUser(user) || isOwnerSwkUser(user)
}

/**
 * Can grant Stage 2 Final Owner Approval (publishes directly live onto the website).
 * In production: STRICTLY Owner Shabib Siraj only.
 * In Demo Workspace: Demo Admin may also execute Stage 2 so the preview can demonstrate the complete 2-gate flow.
 */
export function canOwnerApproveWebsite(user: SessionUser | null | undefined): boolean {
  if (!user || user.party_id) return false
  if (isOwnerSwkUser(user)) return true
  if (inDemo() && isAdminSwkUser(user)) return true
  return false
}

function findUserIdsByEmails(emails: string[]): number[] {
  if (!emails.length) return []
  const placeholders = emails.map(() => '?').join(',')
  const rows = q.all<{ id: number }>(
    `SELECT id FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL AND lower(email) IN (${placeholders})`,
    ...emails.map(e => e.toLowerCase()),
  )
  return rows.map(r => Number(r.id))
}

function sanitizeImageUrl(u: unknown): string | null {
  const s = String(u || '').trim()
  if (!s) return null
  if (s.startsWith('/') && !s.startsWith('//')) return s
  if (/^https?:\/\//i.test(s)) return s
  return null
}

/**
 * Idempotently seeds all 182 active SWK Bayut listings from the uploaded Bayut Insights workbook
 * into `portal_listings` so every Bayut detail & gallery image is immediately visible in SWK OS.
 */
export function seedBayutListingsFromWorkbook(force = false): { seeded: number; updated: number; total: number } {
  const existingFlag = q.val<string>(`SELECT value FROM settings WHERE key = ?`, BAYUT_SEED_KEY)
  const existingCount = Number(q.val<number>(`SELECT COUNT(*) FROM portal_listings WHERE deleted_at IS NULL AND bayut_listing_id IS NOT NULL AND bayut_listing_id != ''`) || 0)
  if (!force && existingFlag && existingCount >= 100) {
    return { seeded: 0, updated: 0, total: existingCount }
  }

  const def = getDef('portal_listings')
  const items = seedBayutRows as BayutSeedItem[]
  let seeded = 0
  let updated = 0

  for (const item of items) {
    const existing = item.bayut_listing_id
      ? q.get<{ id: number }>(`SELECT id FROM portal_listings WHERE deleted_at IS NULL AND bayut_listing_id = ? LIMIT 1`, item.bayut_listing_id)
      : q.get<{ id: number }>(`SELECT id FROM portal_listings WHERE deleted_at IS NULL AND portal_ref = ? LIMIT 1`, item.portal_ref)

    const meta = {
      bayut_category: item.bayut_category,
      listing_type: item.listing_type,
      validation_status: item.validation_status,
      portals_list: item.portals_list,
      active_days: item.active_days,
      signature_days: item.signature_days ?? 0,
      hot_days: item.hot_days ?? 0,
      impressions: item.impressions,
      clicks: item.clicks,
      truleads: item.leads,
      bayut_image_count: item.bayut_image_count,
      description_score: item.description_score ?? '',
      description_chars: item.description_chars ?? 0,
      floor_plan_score: item.floor_plan_score ?? '-',
      agent_profile_score: item.agent_profile_score ?? 'Complete',
      last_updated_on: item.last_updated_on ?? item.published_date,
      extra_locations: item.extra_locations ?? [],
    }

    const payload: Record<string, any> = {
      portal: item.portal || 'Bayut',
      portal_ref: item.portal_ref,
      bayut_listing_id: item.bayut_listing_id,
      title: item.title,
      listing_url: item.listing_url,
      image_url: item.image_url,
      gallery_json: item.gallery,
      department: item.department || (item.purpose === 'Rent' ? 'Leasing' : 'Secondary'),
      purpose: item.purpose === 'Sale' ? 'Sale' : 'Rent',
      completion: item.completion === 'Off-plan' ? 'Off-plan' : 'Ready',
      property_type: mapPropType(item.property_type || item.bayut_category),
      emirate: item.emirate || 'Dubai',
      community: item.community || 'Dubai',
      sub_community: item.sub_community || '',
      building: item.building || '',
      location_path: item.location_path || '',
      bedrooms: item.bedrooms ?? 0,
      bathrooms: item.bathrooms ?? 0,
      size_sqft: item.size_sqft ?? 0,
      price: item.price ?? 0,
      rent_frequency: item.rent_frequency || 'Year',
      agent_id: matchAgentIdByName(item.agent_name),
      agent_name: item.agent_name || '',
      status: item.status || 'Live',
      verified: Boolean(item.verified),
      featured: Boolean(item.featured),
      quality_score: item.quality_score ?? 80,
      views: item.impressions ?? item.views ?? 0,
      clicks: item.clicks ?? 0,
      leads: item.leads ?? 0,
      published_date: item.published_date || '2026-12-01',
      bayut_meta_json: meta,
      description: `${item.title} (${item.location_path || item.community}). ${item.validation_status ? `Bayut ${item.validation_status}. ` : ''}Listed by SWK Properties LLC (RERA ORN 51517).`,
      website_approval_status: 'Not Submitted',
    }

    if (existing) {
      if (force) {
        delete payload.website_approval_status
        patchRecord(def, existing.id, payload, SYSTEM_CTX)
        updated++
      }
    } else {
      createRecord(def, payload, SYSTEM_CTX)
      seeded++
    }
  }

  if (seeded > 0) {
    q.run(`DELETE FROM audit_log WHERE user_id IS NULL AND action = 'create' AND entity = 'portal_listings'`)
    q.run(
      `INSERT INTO audit_log(at, user_id, user_name, entity, record_id, record_label, action, changes, ip) VALUES (?,?,?,?,?,?,?,?,?)`,
      nowIso(), null, 'System', 'portal_listings', 0, `Imported ${seeded} active SWK Bayut listings`, 'import', null, null,
    )
  }
  q.run(
    `INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    BAYUT_SEED_KEY,
    nowIso(),
  )
  const total = Number(q.val<number>(`SELECT COUNT(*) FROM portal_listings WHERE deleted_at IS NULL`) || 0)
  return { seeded, updated, total }
}

interface DubizzleUnit {
  bayut_listing_id: string
  portal_ref: string
  price: number
  size_sqft: number | null
  description: string
  photos: string[]
  check: string
  meta: Record<string, unknown>
  record?: Record<string, unknown>
}

/**
 * Owner's decision of 25 Dec 2026: adverts with a check note from the Dubizzle import, and Bayut adverts that were no
 * longer on Dubizzle that day, stay off the website. Read from the import files because a Bayut upload replaces bayut_meta_json.
 * shortcut: fixed list, take a unit out of it here once the Owner clears it.
 */
const WEBSITE_HOLD = new Map<string, string>([
  ...(seedBayutRows as BayutSeedItem[]).map(s => [s.bayut_listing_id, 'no longer on Dubizzle on 25/12/2026'] as [string, string]),
  ...(dubizzleUnits as DubizzleUnit[]).map(u => [u.bayut_listing_id || `Dubizzle:${u.portal_ref}`, u.check] as [string, string]),
])
const websiteHold = (row: Record<string, any>) => WEBSITE_HOLD.get(String(row.bayut_listing_id || `${row.portal}:${row.portal_ref}`)) || ''
export function assertNoWebsiteHold(row: Record<string, any>) {
  const reason = websiteHold(row)
  if (reason) throw bad(`"${row.title}" is on hold and cannot go to the website: ${reason}.`)
}

/**
 * One-time import of SWK's own Dubizzle adverts (read 25 Dec 2026): the real unit photos with the current SWK logo
 * replace the stock area pictures on the matching Bayut rows, and adverts the workbook did not have become new rows.
 * Photos, prices and sizes that staff changed since the workbook import are kept. Nothing goes to the website:
 * new rows start as "Not Submitted", the two approvals still apply, and units on WEBSITE_HOLD are taken down.
 */
export function syncDubizzleUnits(): { updated: number; added: number } {
  if (q.val(`SELECT 1 FROM settings WHERE key = ?`, DUBIZZLE_UNITS_KEY)) return { updated: 0, added: 0 }
  const def = getDef('portal_listings')
  let updated = 0, added = 0
  for (const u of dubizzleUnits as DubizzleUnit[]) {
    const photos = u.photos.map(p => `/media/units/${p}.webp`)
    const row = u.bayut_listing_id
      ? q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE deleted_at IS NULL AND bayut_listing_id = ? LIMIT 1`, u.bayut_listing_id)
      : q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE deleted_at IS NULL AND portal_ref = ? LIMIT 1`, u.portal_ref)
    const note = u.check ? `[2026-12-25 · Dubizzle import] Check: ${u.check}.` : ''
    if (!row) {
      // A Bayut advert that staff deleted stays deleted.
      if (!u.record) continue
      createRecord(def, {
        ...u.record, portal: 'Dubizzle', portal_ref: u.portal_ref, listing_url: u.meta.dubizzle_url, department: 'Leasing', purpose: 'Rent', completion: 'Ready',
        price: u.price, size_sqft: u.size_sqft, rent_frequency: 'Year', agent_id: matchAgentIdByName(String(u.record.agent_name || '')), status: 'Live',
        image_url: photos[0], gallery_json: photos, bayut_meta_json: { ...u.meta, portals_list: 'Dubizzle' }, description: u.description, followup_notes: note,
        website_approval_status: 'Not Submitted',
      }, SYSTEM_CTX)
      added++
      continue
    }
    const own = [row.image_url, ...safeJson<string[]>(row.gallery_json, [])].filter(p => p && !STOCK_PHOTO.test(p) && !photos.includes(p))
    const gallery = [...new Set([...own, ...photos])]
    const patch: Record<string, unknown> = { image_url: gallery[0], gallery_json: gallery, bayut_meta_json: { ...safeJson<Record<string, unknown>>(row.bayut_meta_json, {}), ...u.meta } }
    const seed = (seedBayutRows as BayutSeedItem[]).find(s => s.bayut_listing_id === u.bayut_listing_id)
    if (seed && Number(fromCents(row.price)) === seed.price) patch.price = u.price
    if (seed && u.size_sqft && Number(row.size_sqft) === seed.size_sqft) patch.size_sqft = u.size_sqft
    if (seed && String(row.description || '').startsWith(`${seed.title} (`)) patch.description = u.description
    if (note && !String(row.followup_notes || '').includes(note)) patch.followup_notes = [row.followup_notes, note].filter(Boolean).join('\n')
    patchRecord(def, Number(row.id), patch, SYSTEM_CTX)
    updated++
  }
  // A unit on hold that was already submitted or approved comes off the website.
  for (const row of q.all<Record<string, any>>(`SELECT * FROM portal_listings WHERE deleted_at IS NULL AND website_approval_status <> 'Not Submitted'`)) {
    if (!websiteHold(row)) continue
    const site = q.val<number>(`SELECT id FROM website_listings WHERE id = ? AND deleted_at IS NULL`, Number(row.website_listing_id) || 0)
    if (site) patchRecord(getDef('website_listings'), Number(site), { published: false }, SYSTEM_CTX)
    patchRecord(def, Number(row.id), { website_approval_status: 'Not Submitted' }, SYSTEM_CTX)
  }
  q.run(
    `INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    DUBIZZLE_UNITS_KEY,
    nowIso(),
  )
  return { updated, added }
}

// ── Pure Node.js ZIP/XLSX reader for live Bayut Listing Insights uploads ──

export function readZipEntries(buf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>()
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw bad('Invalid .xlsx archive (ZIP directory not found)')
  const cdSize = buf.readUInt32LE(eocd + 12)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  let ptr = cdOffset
  const end = cdOffset + cdSize
  while (ptr + 46 <= end && buf.readUInt32LE(ptr) === 0x02014b50) {
    const method = buf.readUInt16LE(ptr + 10)
    const compSize = buf.readUInt32LE(ptr + 20)
    const nameLen = buf.readUInt16LE(ptr + 28)
    const extraLen = buf.readUInt16LE(ptr + 30)
    const commentLen = buf.readUInt16LE(ptr + 32)
    const localOffset = buf.readUInt32LE(ptr + 42)
    const name = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8')
    ptr += 46 + nameLen + extraLen + commentLen

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) continue
    const lNameLen = buf.readUInt16LE(localOffset + 26)
    const lExtraLen = buf.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + lNameLen + lExtraLen
    const raw = buf.subarray(dataStart, dataStart + compSize)
    if (method === 0) entries.set(name, raw)
    else if (method === 8) entries.set(name, zlib.inflateRawSync(raw, { maxOutputLength: 64 * 1024 * 1024 }))
  }
  return entries
}

function xmlUnescape(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
}

function colToIdx(col: string): number {
  let n = 0
  for (let i = 0; i < col.length; i++) n = n * 26 + (col.charCodeAt(i) - 64)
  return n - 1
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = []
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g
  let m: RegExpExecArray | null
  while ((m = siRe.exec(xml))) {
    const inner = m[1]
    const parts: string[] = []
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g
    let tm: RegExpExecArray | null
    while ((tm = tRe.exec(inner))) parts.push(xmlUnescape(tm[1]))
    out.push(parts.join(''))
  }
  return out
}

function parseSheetRows(xml: string, sst: string[]): string[][] {
  const rows: string[][] = []
  // Empty rows and cells are self-closing (<row .../>, <c .../>): match them on their own so they never swallow the next one.
  const rowRe = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g
  let rm: RegExpExecArray | null
  while ((rm = rowRe.exec(xml))) {
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
    const rowMap = new Map<number, string>()
    let maxIdx = -1
    let cm: RegExpExecArray | null
    while ((cm = cellRe.exec(rm[1] ?? ''))) {
      const attrs = cm[1]
      const body = cm[2] ?? ''
      const refM = /r="([A-Z]+)\d+"/.exec(attrs)
      if (!refM) continue
      const idx = colToIdx(refM[1])
      if (idx > maxIdx) maxIdx = idx
      const typeM = /t="([^"]+)"/.exec(attrs)
      const ctype = typeM ? typeM[1] : ''
      let val = ''
      if (ctype === 's') {
        const vm = /<v>(\d+)<\/v>/.exec(body)
        if (vm) val = sst[Number(vm[1])] ?? ''
      } else if (ctype === 'inlineStr') {
        const parts: string[] = []
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g
        let tm: RegExpExecArray | null
        while ((tm = tRe.exec(body))) parts.push(xmlUnescape(tm[1]))
        val = parts.join('')
      } else {
        const vm = /<v>([\s\S]*?)<\/v>/.exec(body)
        if (vm) val = xmlUnescape(vm[1])
      }
      rowMap.set(idx, val.trim())
    }
    if (maxIdx >= 0) {
      const arr: string[] = []
      for (let i = 0; i <= maxIdx; i++) arr.push(rowMap.get(i) ?? '')
      rows.push(arr)
    }
  }
  return rows
}

function excelDateToIso(v: string): string {
  const s = String(v || '').trim()
  if (!s) return nowIso().slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const dm = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s)
  if (dm) {
    let d = Number(dm[1]), mo = Number(dm[2]), y = Number(dm[3])
    if (mo > 12) { const tmp = d; d = mo; mo = tmp }
    return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  }
  const num = Number(s)
  if (Number.isFinite(num) && num > 30000 && num < 65000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(num) * 86400000)
    return dt.toISOString().slice(0, 10)
  }
  return nowIso().slice(0, 10)
}

function cleanNum(v: unknown): number {
  const s = String(v ?? '').split('/')[0].replace(/[^0-9.\-]/g, '')
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

/** Every sheet of an .xlsx file as rows of cell text, in workbook order. */
export function readXlsxSheets(buf: Buffer): Map<string, string[][]> {
  const entries = readZipEntries(buf)
  const sstXml = entries.get('xl/sharedStrings.xml')?.toString('utf8') ?? ''
  const sst = sstXml ? parseSharedStrings(sstXml) : []
  const wbXml = entries.get('xl/workbook.xml')?.toString('utf8') ?? ''
  const relsXml = entries.get('xl/_rels/workbook.xml.rels')?.toString('utf8') ?? ''
  if (!wbXml || !relsXml) throw bad('Invalid Excel workbook (missing workbook metadata)')

  const relMap = new Map<string, string>()
  const relRe = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g
  let rm: RegExpExecArray | null
  while ((rm = relRe.exec(relsXml))) relMap.set(rm[1], rm[2].replace(/^\/+/, ''))

  const sheets = new Map<string, string[][]>()
  const shRe = /<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g
  let sm: RegExpExecArray | null
  while ((sm = shRe.exec(wbXml))) {
    const name = xmlUnescape(sm[1])
    let target = relMap.get(sm[2]) || ''
    if (!target.startsWith('xl/')) target = `xl/${target}`
    const xml = entries.get(target)?.toString('utf8')
    if (xml) sheets.set(name, parseSheetRows(xml, sst))
  }

  return sheets
}

/** Parses a Bayut Listing Insights .xlsx buffer (Sale Listings & Rental Listings sheets) into structured listings. */
export function parseBayutXlsxBuffer(buf: Buffer): BayutSeedItem[] {
  const sheets = readXlsxSheets(buf)
  const out: BayutSeedItem[] = []
  for (const [sheetName, rows] of sheets.entries()) {
    if (/overview/i.test(sheetName) || rows.length < 2) continue
    const purpose: 'Rent' | 'Sale' = /sale/i.test(sheetName) ? 'Sale' : 'Rent'
    let hdrIdx = 0
    for (let i = 0; i < Math.min(5, rows.length); i++) {
      const joined = rows[i].join(' ').toLowerCase()
      if (joined.includes('listing id') || joined.includes('reference no')) { hdrIdx = i; break }
    }
    const headers = rows[hdrIdx].map(h => h.trim().toLowerCase())
    const hmap = new Map<string, number>()
    headers.forEach((h, i) => { if (h && !hmap.has(h)) hmap.set(h, i) })
    const get = (row: string[], ...keys: string[]) => {
      for (const k of keys) {
        const exact = hmap.get(k.toLowerCase())
        if (exact !== undefined && row[exact]?.trim()) return row[exact].trim()
        for (const [hk, idx] of hmap.entries()) {
          if (hk.includes(k.toLowerCase()) && row[idx]?.trim()) return row[idx].trim()
        }
      }
      return ''
    }

    for (const r of rows.slice(hdrIdx + 1)) {
      const lid = get(r, 'listing id')
      const ref = get(r, 'reference no.')
      if (!lid && !ref) continue
      const cat = get(r, 'category') || 'Apartment'
      const bedsRaw = get(r, 'beds')
      const beds = /studio/i.test(bedsRaw) || !bedsRaw || bedsRaw === '-' ? 0 : Math.round(cleanNum(bedsRaw))
      const baths = Math.round(cleanNum(get(r, 'baths')))
      const area = cleanNum(get(r, 'area (sqft)', 'area'))
      const loc1 = get(r, 'location 1', 'location')
      const parts = loc1.split('>').map(p => p.trim()).filter(Boolean)
      const emirate = parts[1] || 'Dubai'
      const community = parts[2] || parts[parts.length - 1] || 'Dubai'
      const subcommunity = parts[3] || ''
      const building = parts.length > 3 ? parts[parts.length - 1] : (parts[2] || '')
      const price = cleanNum(get(r, 'price (aed)', 'price'))
      const statusRaw = get(r, 'current listing status', 'status')
      const activeDays = Math.round(cleanNum(get(r, 'active days')))
      const listingType = get(r, 'current listing type', 'listing type') || 'Basic'
      const validation = get(r, 'validation status') || 'Not Validated'
      const owner = get(r, 'listing owner')
      const listedOn = excelDateToIso(get(r, 'listed on'))
      const lastUpdated = excelDateToIso(get(r, 'last updated on'))
      const portals = get(r, 'portals') || 'Bayut'
      const impressions = Math.round(cleanNum(get(r, 'impressions')))
      const clicks = Math.round(cleanNum(get(r, 'clicks')))
      const leads = Math.round(cleanNum(get(r, 'truleads', 'leads')))
      const compRaw = get(r, 'completion status')
      const imagesStat = get(r, 'images')
      const descStat = get(r, 'characters in description')
      const descChars = Math.round(cleanNum(descStat))
      const floorPlan = get(r, 'floor plan')
      const agentProfile = get(r, 'agent profile')
      const photoUrlCol = sanitizeImageUrl(get(r, 'image url', 'photo url', 'main photo'))

      const propType = mapPropType(cat)
      const bedLabel = (/studio/i.test(bedsRaw) || (beds === 0 && propType === 'Apartment')) ? 'Studio' : (beds > 0 ? `${beds} BR` : cat)
      const place = building && building.toLowerCase() !== community.toLowerCase() ? `${building}, ${community}` : community
      const title = cat.toLowerCase().includes(bedLabel.toLowerCase()) ? `${cat} in ${place}` : `${bedLabel} ${cat} in ${place}`
      const isOffplan = /off[\s-]?plan/i.test(compRaw)
      const dept = isOffplan ? 'Off-Plan' : (purpose === 'Rent' ? 'Leasing' : 'Secondary')
      const gallery = photoUrlCol ? [photoUrlCol, ...defaultGalleryFor(loc1 || community, cat)] : defaultGalleryFor(loc1 || community, cat)
      const bayutUrl = /^\d+$/.test(lid) ? `https://www.bayut.com/property/details-${lid}.html` : ''

      let qscore = 40
      if (/trucheck|checked/i.test(validation)) qscore += 20
      if (cleanNum(imagesStat) >= 10) qscore += 20
      else if (cleanNum(imagesStat) >= 5) qscore += 10
      if (descChars >= 300) qscore += 10
      if (/complete/i.test(agentProfile)) qscore += 10

      out.push({
        bayut_listing_id: lid,
        portal: 'Bayut',
        portal_ref: ref || `BAYUT-${lid}`,
        title,
        listing_url: bayutUrl,
        image_url: gallery[0],
        gallery,
        purpose,
        department: dept,
        completion: isOffplan ? 'Off-plan' : 'Ready',
        property_type: propType,
        bayut_category: cat,
        emirate,
        community,
        sub_community: subcommunity,
        building,
        location_path: loc1,
        bedrooms: beds,
        bathrooms: baths,
        size_sqft: area,
        price,
        rent_frequency: 'Year',
        agent_name: owner,
        status: !statusRaw || /active|live/i.test(statusRaw) ? 'Live' : statusRaw,
        verified: /trucheck|checked/i.test(validation),
        featured: /signature|hot|featured/i.test(listingType),
        listing_type: listingType,
        validation_status: validation,
        portals_list: portals,
        active_days: activeDays,
        impressions,
        clicks,
        leads,
        views: impressions,
        quality_score: Math.min(100, qscore),
        bayut_image_count: imagesStat,
        description_score: descStat,
        description_chars: descChars,
        floor_plan_score: floorPlan || '-',
        agent_profile_score: agentProfile || 'Complete',
        published_date: listedOn,
        last_updated_on: lastUpdated,
      })
    }
  }
  return out
}

export function importBayutWorkbookBuffer(buf: Buffer, ctx: Ctx) {
  const items = parseBayutXlsxBuffer(buf)
  if (!items.length) throw bad('No active Bayut Sale or Rental listings found in this Excel workbook.')
  const def = getDef('portal_listings')
  let created = 0
  let updated = 0

  for (const item of items) {
    const existing = item.bayut_listing_id
      ? q.get<{ id: number; gallery_json: string | null }>(`SELECT id, gallery_json FROM portal_listings WHERE deleted_at IS NULL AND bayut_listing_id = ? LIMIT 1`, item.bayut_listing_id)
      : q.get<{ id: number; gallery_json: string | null }>(`SELECT id, gallery_json FROM portal_listings WHERE deleted_at IS NULL AND portal_ref = ? LIMIT 1`, item.portal_ref)

    const existingGallery = existing ? safeJson<string[]>(existing.gallery_json, []) : []
    const gallery = existingGallery.length > 0 ? existingGallery : item.gallery

    const meta = {
      bayut_category: item.bayut_category,
      listing_type: item.listing_type,
      validation_status: item.validation_status,
      portals_list: item.portals_list,
      active_days: item.active_days,
      impressions: item.impressions,
      clicks: item.clicks,
      truleads: item.leads,
      bayut_image_count: item.bayut_image_count,
      description_score: item.description_score ?? '',
      description_chars: item.description_chars ?? 0,
      floor_plan_score: item.floor_plan_score ?? '-',
      agent_profile_score: item.agent_profile_score ?? 'Complete',
      last_updated_on: item.last_updated_on ?? item.published_date,
    }

    const payload: Record<string, any> = {
      portal: 'Bayut',
      portal_ref: item.portal_ref,
      bayut_listing_id: item.bayut_listing_id,
      title: item.title,
      listing_url: item.listing_url,
      image_url: gallery[0] || item.image_url,
      gallery_json: gallery,
      department: item.department,
      purpose: item.purpose,
      completion: item.completion,
      property_type: item.property_type,
      emirate: item.emirate,
      community: item.community,
      sub_community: item.sub_community,
      building: item.building,
      location_path: item.location_path,
      bedrooms: item.bedrooms,
      bathrooms: item.bathrooms,
      size_sqft: item.size_sqft,
      price: item.price,
      rent_frequency: item.rent_frequency,
      agent_id: matchAgentIdByName(item.agent_name),
      agent_name: item.agent_name,
      status: item.status,
      verified: item.verified,
      featured: item.featured,
      quality_score: item.quality_score,
      views: item.impressions,
      clicks: item.clicks,
      leads: item.leads,
      published_date: item.published_date,
      bayut_meta_json: meta,
    }

    if (existing) {
      patchRecord(def, existing.id, payload, SYSTEM_CTX)
      updated++
    } else {
      createRecord(def, { ...payload, website_approval_status: 'Not Submitted' }, SYSTEM_CTX)
      created++
    }
  }

  emitChange('portal_listings', 'properties', 0, 'update', ctx.user?.id ?? null)
  audit(ctx, def, 0, 'bayut-xlsx-import', { created: [0, created], updated: [0, updated] }, `Bayut Insights (${items.length} rows)`)
  return { ok: true, totalParsed: items.length, created, updated }
}

// ── Simple All-Department Inventory Quick-Add (Off-Plan / Secondary / Leasing) ──

export interface QuickInventoryInput {
  department: 'Off-Plan' | 'Secondary' | 'Leasing'
  property_type: string
  title: string
  community: string
  building?: string
  emirate?: string
  bedrooms?: number
  bathrooms?: number
  size_sqft?: number
  price: number
  rent_frequency?: 'Year' | 'Month' | 'Week' | 'Day'
  payment_plan?: string
  handover?: string
  permit_no?: string
  permit_expiry?: string
  permit_verified?: boolean
  portal_ref?: string
  bayut_listing_id?: string
  listing_url?: string
  description?: string
  photos?: string[]
  followup_date?: string
  followup_notes?: string
  submit_for_website?: boolean
  developer?: string
  /** The project in SWK OS the unit is in: then a unit is added there instead of a new property. */
  project_id?: number
  unit_no?: string
}

/** The quick-added home itself: a unit in its project, or a property of its own. */
function createQuickHome(input: QuickInventoryInput, photos: string[], ctx: Ctx): { entity: 'properties' | 'units'; id: number; propertyId: number; title: string; community: string } {
  const media = photos.map((url, idx) => ({ kind: 'photo', url, title: `Photo ${idx + 1}` }))
  const size = { bedrooms: input.bedrooms ?? null, bathrooms: input.bathrooms ?? null, area_sqft: input.size_sqft || null }
  const perYear = input.price * { Year: 1, Month: 12, Week: 52, Day: 365 }[input.rent_frequency ?? 'Year']
  const agent_id = matchAgentIdByName(ctx.user!.name)
  if (input.project_id) {
    const project = getRecord(getDef('properties'), input.project_id, SYSTEM_CTX, { children: false })
    if (!input.unit_no) throw bad('Enter the unit number')
    if (q.val(`SELECT 1 FROM units WHERE deleted_at IS NULL AND property_id = ? AND lower(unit_no) = lower(?)`, input.project_id, input.unit_no)) throw bad(`Unit ${input.unit_no} is already in ${project.title}. Open it there to publish it.`)
    const unit = createRecord(getDef('units'), { unit_no: input.unit_no, property_id: input.project_id, status: 'Available', ...size, ...(input.department === 'Leasing' ? { rent_annual: perYear } : { sale_price: input.price }), agent_id, media }, { ...ctx, system: true })
    return { entity: 'units', id: Number(unit.id), propertyId: input.project_id, title: `${project.title}, unit ${input.unit_no}`, community: String(project._labels?.community_ref || project.community_id || project.emirate || 'Dubai') }
  }
  const known = (table: 'communities' | 'developers', name?: string) => (name ? q.val<number>(`SELECT id FROM ${table} WHERE deleted_at IS NULL AND lower(name) = lower(?) LIMIT 1`, name) : null) ?? null
  const offPlan = input.department === 'Off-Plan'
  const prop = createRecord(getDef('properties'), {
    title: input.title, project_name: input.building || input.title, building_name: input.building || null, emirate: input.emirate || 'Dubai',
    department_division: offPlan ? 'Sales of Off-Plan Projects' : input.department === 'Leasing' ? 'Leasing' : 'Secondary Projects',
    ...(offPlan ? { inventory_source_type: 'Direct Developer', seller_finance_status: 'Off-Plan Payment Plan (Oqood)' } : input.department === 'Leasing' ? { inventory_source_type: 'Direct Landlord' } : {}),
    property_type: mapPropType(input.property_type), status: offPlan ? 'Off-Plan' : 'Available', launch_status: offPlan ? 'New Launch' : 'Ready / Completed', is_off_plan: offPlan,
    community_ref: known('communities', input.community), community_id: input.community, developer_ref: known('developers', input.developer), developer_id: input.developer || null,
    ...size, ...(input.department === 'Leasing' ? { rent_annual: perYear } : { price: input.price }),
    payment_plan_summary: input.payment_plan || null, handover_quarter: input.handover || null, rera_permit_no: input.permit_no || null, permit_expiry: input.permit_expiry || null,
    description: input.description || null, agent_id, media,
  }, { ...ctx, system: true })
  return { entity: 'properties', id: Number(prop.id), propertyId: Number(prop.id), title: input.title, community: input.community }
}

export async function createQuickInventory(input: QuickInventoryInput, ctx: Ctx) {
  const user = ctx.user
  if (!user || user.party_id) throw forbidden('Staff sign-in required')
  const dept = input.department
  const purpose = dept === 'Leasing' ? 'Rent' : 'Sale'
  const completion = dept === 'Off-Plan' ? 'Off-plan' : 'Ready'
  const cleanPhotos = (input.photos ?? []).map(sanitizeImageUrl).filter(Boolean) as string[]
  const def = getDef('portal_listings')
  const { home, created } = tx(() => {
    const home = createQuickHome(input, cleanPhotos, ctx)
    if (input.permit_no) keepPermit(home.entity, home.id, { no: input.permit_no, expiry: input.permit_expiry }, ctx)
    // Until it has photos of its own, the lists in SWK OS show a picture of the area. The website never does.
    const gallery = cleanPhotos.length ? cleanPhotos : defaultGalleryFor(`${home.community} ${input.building || ''}`, input.property_type)
    const ref = (input.portal_ref || `SWK-${dept.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-5)}`).trim()

    const agentId = matchAgentIdByName(user.name)
    const bayutUrl = input.listing_url?.trim() || (input.bayut_listing_id && /^\d+$/.test(input.bayut_listing_id.trim()) ? `https://www.bayut.com/property/details-${input.bayut_listing_id.trim()}.html` : '')

    const created = createRecord(def, {
      portal: input.bayut_listing_id ? 'Bayut' : 'SWK Direct',
      portal_ref: ref,
      bayut_listing_id: input.bayut_listing_id?.trim() || '',
      title: home.title,
      listing_url: bayutUrl,
      image_url: gallery[0],
      gallery_json: gallery,
      department: dept,
      purpose,
      completion,
      property_type: mapPropType(input.property_type),
      emirate: input.emirate || 'Dubai',
      community: home.community,
      building: (input.building || '').trim(),
      location_path: `UAE > ${input.emirate || 'Dubai'} > ${home.community}${input.building ? ` > ${input.building.trim()}` : ''}`,
      bedrooms: input.bedrooms ?? 0,
      bathrooms: input.bathrooms ?? 0,
      size_sqft: input.size_sqft ?? 0,
      price: input.price,
      rent_frequency: input.rent_frequency || 'Year',
      payment_plan: input.payment_plan || '',
      handover: input.handover || '',
      permit_no: input.permit_no || '',
      description: input.description || `${home.title} in ${home.community}.`,
      agent_id: agentId,
      agent_name: user.name,
      property_id: home.propertyId,
      unit_id: home.entity === 'units' ? home.id : null,
      status: 'Live',
      verified: Boolean(input.permit_no && input.permit_verified),
      published_date: nowIso().slice(0, 10),
      website_approval_status: 'Not Submitted',
      submitted_by_id: user.id,
      submitted_by_name: user.name,
      followup_date: input.followup_date || null,
      followup_notes: input.followup_notes || '',
    }, SYSTEM_CTX)
    return { home, created }
  })

  emitChange('portal_listings', 'properties', Number(created.id), 'create', user.id)
  emitChange(home.entity, 'properties', home.id, 'create', user.id)

  let approval: any = null, website: any = null
  if (input.submit_for_website && canPublishToWebsite(user)) {
    // The home is saved either way: what is missing for the website is said, and publishing works later from its page.
    website = await publishOsRecordToWebsite({ entity: home.entity, recordId: home.id, permit: input.permit_no ? { no: input.permit_no, expiry: input.permit_expiry, verified: input.permit_verified } : undefined, ctx })
      .catch((e: any) => { if (!(Number(e?.status) < 500)) throw e; return { error: String(e.message) } })
    if (website.listing) patchRecord(def, Number(created.id), { website_approval_status: 'Live on Website', website_listing_id: website.listing.id }, SYSTEM_CTX)
  } else if (input.submit_for_website) {
    approval = await submitListingsForWebsite([Number(created.id)], ctx)
  }
  return { ok: true, listing: getRecord(def, Number(created.id), SYSTEM_CTX, { children: false }), record: { entity: home.entity, id: home.id, title: home.title }, propertyId: home.propertyId, approval, website }
}

// ── 2-Gate Website Approval Pipeline (Manager Haseeb -> Owner Shabib -> Live Website) ──

/** Submit 1 or more portal/Bayut/quick-add listings for the 2-gate Website Approval Queue. */
export async function submitListingsForWebsite(listingIds: number[], ctx: Ctx) {
  const user = ctx.user
  if (!user || user.party_id) throw forbidden('Staff sign-in required')
  const ids = [...new Set(listingIds.map(Number).filter(n => Number.isInteger(n) && n > 0))]
  if (!ids.length) throw bad('Select at least one listing to submit for the website.')

  const def = getDef('portal_listings')
  const now = nowIso()
  const isManager = isManagerSwkUser(user)
  const isOwner = canOwnerApproveWebsite(user)
  const updated: any[] = []
  const rows = ids.map(id => q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE id = ? AND deleted_at IS NULL`, id)).filter(r => r !== undefined)
  rows.forEach(assertNoWebsiteHold)

  for (const row of rows) {
    const id = Number(row.id)

    // If Manager Haseeb submits directly, Stage 1 (Manager) is auto-approved and it goes straight to Owner Shabib!
    const nextStatus = isManager ? 'Pending Owner Approval' : 'Pending Manager Approval'
    const patch: Record<string, any> = {
      website_approval_status: nextStatus,
      submitted_by_id: user.id,
      submitted_by_name: user.name,
      submitted_at: now,
      rejection_reason: '',
    }
    if (isManager) {
      patch.manager_approved_by = user.name
      patch.manager_approved_at = now
    }
    const saved = patchRecord(def, id, patch, SYSTEM_CTX)
    updated.push(saved)
    emitChange('portal_listings', 'properties', id, 'update', user.id)
    audit(ctx, def, id, 'website-approval-submitted', { website_approval_status: [row.website_approval_status, nextStatus] }, row.title)
  }

  // Real-time notifications to Manager Haseeb (Stage 1) and Owner Shabib (Stage 2)
  const summary = updated.length === 1 ? updated[0].title : `${updated.length} listings`
  if (isManager) {
    for (const uid of findUserIdsByEmails(['shabib@swk.properties', 'demo@swkpropertiesuae.com'])) {
      notify(uid, 'Website Approval Needed (Owner Final Gate)', `${user.name} approved & submitted ${summary} for live publication on swkpropertiesuae.com.`, '/portals?tab=approvals', 'approval')
    }
  } else {
    for (const uid of findUserIdsByEmails(['haseeb@swk.properties', 'admin@swk.properties', 'demo@swkpropertiesuae.com'])) {
      notify(uid, 'Manager Approval Needed — Website Listing', `${user.name} submitted ${summary} for website publication. Review Stage 1 approval.`, '/portals?tab=approvals', 'approval')
    }
    if (!isOwner) {
      for (const uid of findUserIdsByEmails(['shabib@swk.properties'])) {
        notify(uid, 'New Website Listing Request', `${user.name} submitted ${summary} (pending Manager Haseeb Stage 1 review).`, '/portals?tab=approvals', 'info')
      }
    }
  }

  return { ok: true, count: updated.length, status: isManager ? 'Pending Owner Approval' : 'Pending Manager Approval', listings: updated }
}

/** Stage 1 Approval — Manager (Mohammad Haseeb), Admin, or Owner advances listing to Pending Owner Approval. */
export async function managerApproveWebsiteListing(id: number, ctx: Ctx, note?: string) {
  const user = ctx.user
  if (!canManagerApproveWebsite(user)) {
    throw forbidden('Only Operations Manager Mohammad Haseeb, Admin, or Owner can complete Stage 1 Manager approval.')
  }
  const def = getDef('portal_listings')
  const row = q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE id = ? AND deleted_at IS NULL`, id)
  if (!row) throw bad('Listing not found')
  assertNoWebsiteHold(row)

  const now = nowIso()
  const patch: Record<string, any> = {
    website_approval_status: 'Pending Owner Approval',
    manager_approved_by: user!.name,
    manager_approved_at: now,
    rejection_reason: '',
  }
  if (note?.trim()) {
    const prev = String(row.followup_notes || '').trim()
    patch.followup_notes = `${prev ? `${prev}\n` : ''}[${now.slice(0, 10)} · Manager ${user!.name}] ${note.trim()}`
  }
  const saved = patchRecord(def, id, patch, SYSTEM_CTX)
  emitChange('portal_listings', 'properties', id, 'update', user!.id)
  audit(ctx, def, id, 'website-manager-approved', { website_approval_status: [row.website_approval_status, 'Pending Owner Approval'] }, row.title)

  // Notify Owner Shabib for final approval + notify submitter
  for (const uid of findUserIdsByEmails(['shabib@swk.properties', 'demo@swkpropertiesuae.com'])) {
    if (uid !== user!.id) {
      notify(uid, 'Owner Final Approval Required — Website Listing', `Manager ${user!.name} approved "${row.title}". Give final Owner approval to publish live.`, '/portals?tab=approvals', 'approval')
    }
  }
  if (row.submitted_by_id && Number(row.submitted_by_id) !== user!.id) {
    notify(Number(row.submitted_by_id), 'Manager Approved Your Website Listing', `${user!.name} approved "${row.title}". Now awaiting Owner Shabib final approval.`, '/portals?tab=approvals', 'info')
  }
  return { ok: true, listing: saved }
}

/** Stage 2 Final Approval — Owner (Shabib Siraj) publishes the listing live onto website_listings & live public feed. */
export async function ownerApproveWebsiteListing(id: number, ctx: Ctx, opts?: { hotOffer?: boolean; badge?: string | null; note?: string; deployNow?: boolean; permitVerified?: boolean }) {
  const user = ctx.user
  if (!canOwnerApproveWebsite(user)) {
    throw forbidden('Final Website Publication requires Owner (Shabib Siraj) approval.')
  }
  const def = getDef('portal_listings')
  const row = q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE id = ? AND deleted_at IS NULL`, id)
  if (!row) throw bad('Listing not found')
  assertNoWebsiteHold(row)

  const now = nowIso()
  const gallery = safeJson<string[]>(row.gallery_json, [])
  const cleanPhotos = [...new Set([sanitizeImageUrl(row.image_url), ...gallery.map(sanitizeImageUrl)].filter(Boolean) as string[])]
  const finalGallery = cleanPhotos.length ? cleanPhotos : defaultGalleryFor(`${row.community || ''} ${row.building || ''}`, row.property_type || 'Apartment')

  const purpose: 'off-plan' | 'rent' | 'buy' =
    row.department === 'Off-Plan' || /off-plan/i.test(String(row.completion || '')) ? 'off-plan'
      : String(row.purpose || '').toLowerCase() === 'rent' ? 'rent'
        : 'buy'

  const wlDef = getDef('website_listings')
  const existingWl = row.website_listing_id
    ? q.get<Record<string, any>>(`SELECT * FROM website_listings WHERE id = ? AND deleted_at IS NULL`, Number(row.website_listing_id))
    : null

  let slug = existingWl?.slug || slugify(`${row.title}-${row.portal_ref || row.id}`) || `listing-${row.id}`
  if (!existingWl) {
    const base = slug
    let n = 1
    while (q.val(`SELECT 1 FROM website_listings WHERE slug = ? AND deleted_at IS NULL`, slug)) slug = `${base}-${++n}`
  }

  let reference = existingWl?.reference || String(row.portal_ref || `SWK-WEB-${row.id}`).toUpperCase()
  if (!existingWl) {
    const base = reference
    let n = 1
    while (q.val(`SELECT 1 FROM website_listings WHERE reference = ? AND deleted_at IS NULL`, reference)) reference = `${base}-${++n}`
  }

  // Price in portal_listings is stored in cents via M() field — convert cleanly to AED for createRecord(wlDef)
  const priceAed = Number(fromCents(row.price)) || 0
  const submitterEmail = row.submitted_by_id ? q.val<string>(`SELECT email FROM users WHERE id = ?`, Number(row.submitted_by_id)) : null
  const safeAgentSlug = resolveSafePublicAdvisor(row.agent_name, submitterEmail)

  // Clean public description — never leak Owner name into public website copy
  const safeDesc = String(row.description || `${row.title} in ${row.community || 'Dubai'}. Verified advisory by SWK Properties LLC, Dubai (RERA ORN 51517).`)
    .replace(/shabib\s+siraj(uddin)?/gi, 'SWK Properties Advisory')
    .replace(/shabib@swk\.[a-z.]+/gi, 'info@swkpropertiesuae.com')

  const wlPayload: Record<string, any> = {
    reference,
    slug,
    title: String(row.title || 'SWK Dubai Listing'),
    subtitle: String(row.location_path || `${row.community || 'Dubai'} · ${row.property_type || 'Apartment'}`).slice(0, 180),
    purpose,
    status: 'available',
    property_type: mapWebsiteType(row.property_type),
    published: true,
    hot_offer: Boolean(opts?.hotOffer ?? row.featured ?? false),
    badge: opts?.badge !== undefined ? opts.badge : (row.verified ? 'TruCheck Verified' : purpose === 'off-plan' ? 'New Launch' : 'SWK Verified'),
    community: String(row.community || 'Dubai'),
    community_slug: slugify(String(row.community || 'Dubai')),
    building: String(row.building || row.community || ''),
    developer: '',
    developer_slug: '',
    price_aed: priceAed,
    bedrooms: Number(row.bedrooms || 0),
    bathrooms: Number(row.bathrooms || 0),
    area_sqft: Number(row.size_sqft || 0),
    furnished: 'Unfurnished',
    completion: purpose === 'off-plan' ? 'Off-Plan' : 'Ready',
    handover: String(row.handover || '').trim() || undefined,
    payment_plan: String(row.payment_plan || '').trim() || undefined,
    agent_slug: safeAgentSlug,
    image_url: finalGallery[0],
    description: safeDesc,
    features: [row.verified ? 'Bayut TruCheck™ Verified' : '', row.permit_no ? `Permit: ${row.permit_no}` : '', row.department ? `Division: ${row.department}` : ''].filter(Boolean).join('\n'),
    listed_at: row.published_date || now.slice(0, 10),
    media: finalGallery.map((url, idx) => ({ kind: 'photo', url, title: `${row.title} · Photo ${idx + 1}` })),
    payload: {
      source_entity: 'portal_listings',
      source_id: Number(row.id),
      bayut_listing_id: row.bayut_listing_id || null,
      bayut_url: row.listing_url || null,
      department: row.department || 'Leasing',
      images: finalGallery,
      ...(row.permit_no ? { dld: { permitNumber: String(row.permit_no), permitIssued: '', permitExpiry: q.val<string>(`SELECT expiry_date FROM trakheesi_permits WHERE deleted_at IS NULL AND permit_no = ?`, row.permit_no) || '', orn: '51517', brn: '', madmounQrId: '', verificationUrl: 'https://dubailand.gov.ae', permitVerified: Boolean(opts?.permitVerified) } } : {}),
      approved_flow: 'Manager + Owner 2-Gate Approved',
      published_live_at: now,
    },
  }

  // Hard Zero-Shabib public privacy lock
  assertZeroShabibPublicPayload(wlPayload, 'Portal Listing 2-Gate Website Publish')

  // Quick-added homes have a record of their own: the website follows that record from now on.
  const own = row.portal !== 'SWK Direct' ? null : row.unit_id ? { entity: 'units' as const, id: Number(row.unit_id) } : row.property_id ? { entity: 'properties' as const, id: Number(row.property_id) } : null
  const priced = own && q.val(`SELECT 1 FROM ${own.entity} WHERE id = ? AND deleted_at IS NULL AND (${own.entity === 'units' ? 'sale_price' : 'price'} > 0 OR rent_annual > 0)`, own.id)
  const savedWl = own && priced
    ? saveWebsiteListing(own.entity, own.id, ctx, { hotOffer: opts?.hotOffer, badge: opts?.badge, agentSlug: safeAgentSlug, permit: { ...(own.entity === 'units' && row.permit_no ? { no: String(row.permit_no) } : {}), verified: opts?.permitVerified } }).saved
    : existingWl
      ? patchRecord(wlDef, existingWl.id, wlPayload, SYSTEM_CTX)
      : createRecord(wlDef, wlPayload, SYSTEM_CTX)

  const patch: Record<string, any> = {
    website_approval_status: 'Live on Website',
    manager_approved_by: row.manager_approved_by || 'Mohammad Haseeb (Owner Fast-Track)',
    manager_approved_at: row.manager_approved_at || now,
    owner_approved_by: user!.name,
    owner_approved_at: now,
    website_listing_id: Number(savedWl.id),
    rejection_reason: '',
  }
  if (opts?.note?.trim()) {
    const prev = String(row.followup_notes || '').trim()
    patch.followup_notes = `${prev ? `${prev}\n` : ''}[${now.slice(0, 10)} · Owner ${user!.name}] ${opts.note.trim()}`
  }
  const savedPortal = patchRecord(def, id, patch, SYSTEM_CTX)

  emitChange('website_listings', 'website', Number(savedWl.id), existingWl ? 'update' : 'create', user!.id)
  emitChange('portal_listings', 'properties', id, 'update', user!.id)
  audit(ctx, def, id, 'website-owner-approved', { website_listing_id: [existingWl?.id ?? null, savedWl.id], slug: [null, savedWl.slug] }, row.title)

  const deploy = await sendToWebsite(user ?? null, opts?.deployNow)
  const missing = websiteBlockedReason(Number(savedWl.id))

  // Notify submitter + Manager Haseeb
  if (row.submitted_by_id && Number(row.submitted_by_id) !== user!.id) {
    notify(Number(row.submitted_by_id), missing ? 'Approved, but not on the website yet' : 'Listing approved for the website', missing ? `"${row.title}" is approved. Before it can go on the website: ${missing}.` : `"${row.title}" received final Owner approval and goes to swkpropertiesuae.com.`, '/portals?tab=approvals', 'success')
  }
  for (const uid of findUserIdsByEmails(['haseeb@swk.properties'])) {
    if (uid !== user!.id) {
      notify(uid, 'Owner approved a website listing', missing ? `"${row.title}" is approved. Before it can go on the website: ${missing}.` : `"${row.title}" goes to the website.`, '/portals?tab=approvals', 'info')
    }
  }

  return {
    ok: true,
    listing: savedPortal,
    websiteListing: {
      id: savedWl.id,
      slug: savedWl.slug,
      reference: savedWl.reference,
      liveUrl: `${WEBSITE_URL}/properties/${savedWl.slug}`,
      publicFeedUrl: '/api/public/website/listings',
    },
    missing,
    deploy,
  }
}

export async function rejectWebsiteListing(id: number, reason: string, ctx: Ctx) {
  const user = ctx.user
  if (!canManagerApproveWebsite(user) && !canOwnerApproveWebsite(user)) {
    throw forbidden('Only Operations Manager Mohammad Haseeb, Admin, or Owner can reject a website submission.')
  }
  if (!reason.trim()) throw bad('Please enter a short reason or revision note.')
  const def = getDef('portal_listings')
  const row = q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE id = ? AND deleted_at IS NULL`, id)
  if (!row) throw bad('Listing not found')

  const now = nowIso()
  const prev = String(row.followup_notes || '').trim()
  const saved = patchRecord(def, id, {
    website_approval_status: 'Rejected',
    rejection_reason: reason.trim(),
    followup_notes: `${prev ? `${prev}\n` : ''}[${now.slice(0, 10)} · Revision by ${user!.name}] ${reason.trim()}`,
  }, SYSTEM_CTX)

  emitChange('portal_listings', 'properties', id, 'update', user!.id)
  audit(ctx, def, id, 'website-approval-rejected', { rejection_reason: [null, reason.trim()] }, row.title)

  if (row.submitted_by_id && Number(row.submitted_by_id) !== user!.id) {
    notify(Number(row.submitted_by_id), 'Website Listing Needs Revision', `${user!.name} returned "${row.title}": ${reason.trim()}`, '/portals?tab=approvals', 'warning')
  }
  return { ok: true, listing: saved }
}

/** Update photo gallery on any Bayut / Portal listing. */
export function updateListingPhotos(id: number, photos: string[], ctx: Ctx) {
  if (!ctx.user || ctx.user.party_id) throw forbidden('Staff sign-in required')
  const clean = [...new Set(photos.map(sanitizeImageUrl).filter(Boolean) as string[])]
  if (!clean.length) throw bad('Provide at least one valid photo URL or uploaded file path.')
  const def = getDef('portal_listings')
  const row = q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE id = ? AND deleted_at IS NULL`, id)
  if (!row) throw bad('Listing not found')

  const saved = patchRecord(def, id, { image_url: clean[0], gallery_json: clean }, SYSTEM_CTX)
  // If already live on website, immediately sync gallery to website_listings too!
  if (row.website_listing_id) {
    const wl = q.get<Record<string, any>>(`SELECT * FROM website_listings WHERE id = ? AND deleted_at IS NULL`, Number(row.website_listing_id))
    if (wl) {
      const payload = safeJson<Record<string, any>>(wl.payload, {})
      patchRecord(getDef('website_listings'), wl.id, {
        image_url: clean[0],
        media: clean.map((url, idx) => ({ kind: 'photo', url, title: `${row.title} · Photo ${idx + 1}` })),
        payload: { ...payload, images: clean },
      }, SYSTEM_CTX)
      emitChange('website_listings', 'website', Number(wl.id), 'update', ctx.user.id)
    }
  }
  emitChange('portal_listings', 'properties', id, 'update', ctx.user.id)
  return { ok: true, listing: saved, gallery: clean }
}

/** Log a follow-up date and note on a listing (tracks staff follow-up cleanly). */
export function updateListingFollowup(id: number, followupDate: string | null, note: string, ctx: Ctx) {
  if (!ctx.user || ctx.user.party_id) throw forbidden('Staff sign-in required')
  const def = getDef('portal_listings')
  const row = q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE id = ? AND deleted_at IS NULL`, id)
  if (!row) throw bad('Listing not found')

  const prev = String(row.followup_notes || '').trim()
  const stamp = `[${nowIso().slice(0, 10)} · ${ctx.user.name}] ${note.trim()}`
  const saved = patchRecord(def, id, {
    followup_date: followupDate || row.followup_date || null,
    followup_notes: note.trim() ? `${prev ? `${prev}\n` : ''}${stamp}` : prev,
  }, SYSTEM_CTX)
  emitChange('portal_listings', 'properties', id, 'update', ctx.user.id)
  return { ok: true, listing: saved }
}

/** Full enriched Bayut & Portal listings query with parsed gallery, Bayut metadata, and 2-gate approval summary. */
export function listEnrichedPortalListings(opts?: {
  department?: string
  approvalStatus?: string
  portal?: string
  q?: string
  mineUserId?: number
  limit?: number
}) {
  const rows = q.all<Record<string, any>>(
    `SELECT * FROM portal_listings WHERE deleted_at IS NULL ORDER BY
      CASE website_approval_status
        WHEN 'Pending Owner Approval' THEN 1
        WHEN 'Pending Manager Approval' THEN 2
        WHEN 'Live on Website' THEN 3
        WHEN 'Rejected' THEN 4
        ELSE 5
      END,
      COALESCE(published_date, created_at) DESC, id DESC LIMIT ?`,
    opts?.limit ?? 500,
  )

  const items: Record<string, any>[] = rows.map((r): Record<string, any> => {
    const gallery = safeJson<string[]>(r.gallery_json, [])
    const meta = safeJson<Record<string, any>>(r.bayut_meta_json, {})
    const cleanGallery = gallery.length ? gallery : (r.image_url ? [String(r.image_url)] : defaultGalleryFor(`${r.community || ''} ${r.building || ''}`, r.property_type || 'Apartment'))
    return {
      ...r,
      price: Number(fromCents(r.price)) || 0,
      verified: Boolean(r.verified),
      featured: Boolean(r.featured),
      gallery: cleanGallery,
      bayut_meta: meta,
      website_approval_status: r.website_approval_status || 'Not Submitted',
      website_hold: websiteHold(r),
    }
  })

  const qlow = (opts?.q || '').trim().toLowerCase()
  const filtered = items.filter(i => {
    if (opts?.department && opts.department !== 'all' && i.department !== opts.department) return false
    if (opts?.portal && opts.portal !== 'all' && i.portal !== opts.portal) return false
    if (opts?.approvalStatus && opts.approvalStatus !== 'all' && i.website_approval_status !== opts.approvalStatus) return false
    if (opts?.mineUserId && Number(i.submitted_by_id) !== opts.mineUserId) return false
    if (qlow) {
      const hay = `${i.title} ${i.portal_ref || ''} ${i.bayut_listing_id || ''} ${i.community || ''} ${i.building || ''} ${i.location_path || ''} ${i.agent_name || ''} ${i.department || ''}`.toLowerCase()
      if (!hay.includes(qlow)) return false
    }
    return true
  })

  const counts = {
    total: items.length,
    bayut: items.filter(i => i.portal === 'Bayut').length,
    offPlan: items.filter(i => i.department === 'Off-Plan').length,
    secondary: items.filter(i => i.department === 'Secondary').length,
    leasing: items.filter(i => i.department === 'Leasing').length,
    pendingManager: items.filter(i => i.website_approval_status === 'Pending Manager Approval').length,
    pendingOwner: items.filter(i => i.website_approval_status === 'Pending Owner Approval').length,
    liveOnWebsite: items.filter(i => i.website_approval_status === 'Live on Website').length,
    rejected: items.filter(i => i.website_approval_status === 'Rejected').length,
    totalImpressions: items.reduce((s, i) => s + Number(i.views || 0), 0),
    totalClicks: items.reduce((s, i) => s + Number(i.clicks || 0), 0),
    totalLeads: items.reduce((s, i) => s + Number(i.leads || 0), 0),
  }

  return { rows: filtered, counts }
}

// Keep unused imports clean
void toCents
void notifyLeadership
