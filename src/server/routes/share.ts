/**
 * Client listing links: staff pick one or more inventory records and get a public link (/l/<token>) that shows
 * them as a world-class branded SWK luxury brochure. Every shared image is STRICTLY watermarked server-side
 * with BOTH the SWK App Icon and SWK Logo. Only client-safe fields leave the OS: no owner, tenant, internal notes,
 * commission or permit internals. Links expire, can be revoked, count views, and enquiries become leads.
 */
import type { FastifyInstance } from 'fastify'
import crypto from 'node:crypto'
import { z } from 'zod'
import { q } from '../db'
import { bad, HttpError, nowIso, safeJson } from '../util'
import { assertSafeExternalUrl } from '../lib/net-guard'
import { getDef, getRecord } from '../engine'
import { idOf, need } from './helpers'
import { ingestLead } from './integrations'
import { notify } from '../notify'
import { websiteImage } from '../../shared/entities/website'
import { canUseSalesDesk, hardcodedAccountFor, isAdminSwkUser, isOwnerSwkUser } from '../staff-access'
import { teamProfileByEmail } from '../team-profiles'
import { watermarkPropertyImage } from '../domain/watermark'
import { sendStoredAttachment } from './files'
import { normalizeMediaList, type ProjectMediaKind } from '../../shared/media'
import { buildCatalogBrochurePdf, buildCatalogDeckPptx, buildPaymentPlanPdf, type CatalogKitEntity } from '../domain/catalog-kit'
import { clientContact, ourContactOnly } from '../../shared/client-contact'
import { UAE_PROJECTS_BY_SLUG } from '../../shared/uae-catalog/projects'
import { parseCoordPair, resolveCommunityCoords } from '../../shared/geo'
import { companyDetails } from '../settings'
import { offPlanShare } from '../domain/launch-pages'
import { secondaryShare } from '../domain/secondary'

export const SHAREABLE = ['properties', 'units', 'website_listings', 'developers', 'communities'] as const
const SHAREABLE_SET = new Set<string>(SHAREABLE)
const KIT_ENTITIES = new Set<string>(['properties', 'units', 'developers', 'communities'])

type SharedAssetRef = {
  kind: ProjectMediaKind
  title: string
  category?: string
  url: string
  attachmentId?: number
  mime?: string
}

const CURATED_DUBAI_GALLERY = [
  '/media/properties/marina-sky-penthouse-1.webp',
  '/media/properties/palm-garden-homes-1.webp',
  '/media/properties/hills-estate-golf-mansion-1.webp',
  '/media/properties/business-bay-executive-tower-2.webp',
  '/media/properties/creek-harbour-waterside-townhouse-1.webp',
  '/media/properties/jvc-boulevard-residences-2.webp',
  '/media/properties/arabian-ranches-courtyard-villa-2.webp',
  '/media/properties/villa-sanctuary-6.webp',
  '/media/properties/islands-2-1.webp',
  '/media/properties/river-cove-residences-1.webp',
  '/media/properties/golf-fields-1.webp',
] as const

type RawItem = {
  id: number
  parentPropertyId?: number | null
  title: string
  subtitle?: string
  purpose: string
  status?: string
  type?: string
  location?: string
  community?: string
  building_name?: string
  developer?: string
  price?: number
  price_label: string
  price_per_sqft?: number | null
  beds?: number | null
  baths?: number | null
  area?: number | null
  furnishing?: string
  tenure?: string
  completion?: string
  year_built?: number | null
  floor_no?: string | null
  parking_slots?: number | null
  view?: string | null
  payment_plan?: string
  rera_permit_no?: string | null
  roi_percent?: number | null
  is_off_plan?: boolean
  description: string[]
  features: string[]
  rawImages: string[]
  rawAssets: SharedAssetRef[]
  reference?: string
  floor_plan?: string
  tour?: string
  model_3d_url?: string
  brochure_url?: string
  ppt_url?: string
  payment_plan_pdf_url?: string
  video_url?: string
  emirate?: string
  latitude?: number | null
  longitude?: number | null
}

const lines = (v: unknown) => String(v ?? '').split(/\r?\n|•|,/).map(s => s.trim()).filter(Boolean)
const aed = (n?: number | null) => (n ? `AED ${Math.round(n).toLocaleString('en-US')}` : '')

function attachmentIdFromUrl(url: string | null | undefined): number | undefined {
  if (!url) return undefined
  const m = /^\/api\/files\/(\d+)\/download(?:$|\?)/.exec(url.trim())
  return m?.[1] ? Number(m[1]) : undefined
}

function extractMediaBundle(
  mediaRaw: unknown,
  extras: {
    video_url?: string | null
    virtual_tour_url?: string | null
    model_3d_url?: string | null
    floor_plan_url?: string | null
    brochure_url?: string | null
    ppt_url?: string | null
    payment_plan_pdf_url?: string | null
  },
) {
  const list = normalizeMediaList(mediaRaw)
  const photoUrls = list
    .filter(m => m.kind === 'photo')
    .sort((a, b) => Number(!!b.is_cover) - Number(!!a.is_cover) || a.order - b.order)
    .map(m => m.url)

  const rawAssets: SharedAssetRef[] = []
  const seen = new Set<string>()
  const pushAsset = (kind: ProjectMediaKind, url: string | null | undefined, title: string, category?: string, mime?: string, attId?: number) => {
    if (!url || !url.trim()) return
    const clean = url.trim()
    const key = `${kind}|${clean}`
    if (seen.has(key)) return
    seen.add(key)
    rawAssets.push({
      kind,
      title,
      category,
      url: clean,
      attachmentId: attId ?? attachmentIdFromUrl(clean),
      mime,
    })
  }

  for (const m of list) {
    if (m.kind === 'photo') continue
    pushAsset(m.kind, m.url, m.title || m.category || m.kind, m.category, m.mime, m.attachment_id)
  }
  pushAsset('video', extras.video_url, 'Official Project Video', 'Project Launch Film')
  pushAsset('tour3d', extras.virtual_tour_url, '360° / 3D Virtual Tour', '360° Virtual Tour')
  pushAsset('tour3d', extras.model_3d_url, 'Interactive 3D Model', 'Interactive 3D Model')
  pushAsset('floorplan', extras.floor_plan_url, 'Official Floor Plan', 'Floor Plan')
  pushAsset('brochure', extras.brochure_url, 'Developer Brochure', 'Official Brochure')
  pushAsset('ppt', extras.ppt_url, 'Presentation Deck (.PPTX)', 'Sales Deck (PPT)')
  pushAsset('payment_plan', extras.payment_plan_pdf_url, 'Payment Plan PDF', 'Payment Plan PDF')

  return { photoUrls, rawAssets }
}

function fallbackImagesFor(seed: number, text: string, existing: string[]): string[] {
  const out = [...new Set(existing)]
  if (out.length >= 4) return out.slice(0, 12)
  const low = text.toLowerCase()
  const primary =
    low.includes('marina') ? '/media/properties/marina-sky-penthouse-1.webp'
    : low.includes('palm') ? '/media/properties/palm-garden-homes-1.webp'
    : low.includes('hills') ? '/media/properties/hills-estate-golf-mansion-1.webp'
    : low.includes('business bay') || low.includes('downtown') ? '/media/properties/business-bay-executive-tower-2.webp'
    : low.includes('creek') ? '/media/properties/creek-harbour-waterside-townhouse-1.webp'
    : low.includes('jvc') || low.includes('jvt') ? '/media/properties/jvc-boulevard-residences-2.webp'
    : low.includes('ranches') || low.includes('villa') ? '/media/properties/arabian-ranches-courtyard-villa-2.webp'
    : CURATED_DUBAI_GALLERY[Math.abs(seed) % CURATED_DUBAI_GALLERY.length]!
  if (!out.includes(primary)) out.push(primary)
  for (let i = 0; i < CURATED_DUBAI_GALLERY.length && out.length < 4; i++) {
    const pick = CURATED_DUBAI_GALLERY[(Math.abs(seed) + i + 1) % CURATED_DUBAI_GALLERY.length]!
    if (!out.includes(pick)) out.push(pick)
  }
  return out.slice(0, 12)
}

function toRawItem(entity: string, r: any): RawItem {
  if (entity === 'website_listings') {
    const base = safeJson<any>(r.payload, {}) ?? {}
    const bundle = extractMediaBundle(r.media, {
      video_url: r.video_url || base.video_url || base.videoUrl,
      virtual_tour_url: r.virtual_tour_url || base.virtual_tour_url || base.virtualTourUrl,
      model_3d_url: r.model_3d_url || base.model_3d_url || base.model3dUrl,
      floor_plan_url: r.floor_plan_url || base.floor_plan_url || base.floorPlanUrl,
      brochure_url: r.brochure_url || base.brochure_url || base.brochureUrl,
    })
    const imgs = [...bundle.photoUrls, r.image_url, ...(base.images ?? [])]
      .filter(Boolean)
      .map((i: string) => (i.startsWith('/api/files/') || i.startsWith('/media/') ? i : websiteImage(i)))
    const price = Number(r.price_aed || 0) || undefined
    const area = Number(r.area_sqft || 0) || null
    const ppsf = price && area ? Math.round(price / area) : null
    const coords = parseCoordPair(r.latitude ?? base.latitude ?? base.lat, r.longitude ?? base.longitude ?? base.lng) ?? resolveCommunityCoords(r.community || r.building || r.title, 'Dubai')
    return {
      id: Number(r.id || 0),
      title: r.title,
      subtitle: r.subtitle,
      purpose: r.purpose === 'rent' ? 'For rent' : r.purpose === 'off-plan' ? 'Off-plan' : 'For sale',
      status: r.status,
      type: r.property_type || 'Residence',
      location: [r.building, r.community].filter(Boolean).join(', '),
      community: r.community || undefined,
      building_name: r.building || undefined,
      developer: r.developer,
      price,
      price_label: r.purpose === 'rent' ? `${aed(price)} / year` : aed(price),
      price_per_sqft: ppsf,
      beds: r.bedrooms,
      baths: r.bathrooms,
      area,
      furnishing: r.furnished,
      tenure: 'Freehold',
      completion: r.completion,
      payment_plan: r.payment_plan,
      rera_permit_no: r.permit_no || base.permit_no || null,
      roi_percent: base.roi_percent ? Number(base.roi_percent) : 6.8,
      is_off_plan: r.purpose === 'off-plan',
      description: String(r.description ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean),
      features: lines(r.features),
      rawImages: fallbackImagesFor(Number(r.id || 1), `${r.title} ${r.community}`, imgs),
      rawAssets: bundle.rawAssets,
      reference: r.reference,
      floor_plan: r.floor_plan_url || base.floor_plan_url || base.floorPlanUrl || undefined,
      tour: r.virtual_tour_url || base.virtual_tour_url || base.virtualTourUrl || undefined,
      model_3d_url: r.model_3d_url || base.model_3d_url || base.model3dUrl || undefined,
      brochure_url: r.brochure_url || base.brochure_url || base.brochureUrl || undefined,
      video_url: r.video_url || base.video_url || base.videoUrl || undefined,
      latitude: coords?.lat ?? null,
      longitude: coords?.lng ?? null,
    }
  }
  if (entity === 'developers') {
    const bundle = extractMediaBundle(r.media, {
      video_url: r.video_url,
      virtual_tour_url: r.virtual_tour_url,
      brochure_url: r.brochure_url,
      ppt_url: r.ppt_url,
    })
    const projCount = q.val<number>(`SELECT COUNT(*) FROM properties WHERE developer_ref = ? AND deleted_at IS NULL`, r.id) ?? 0
    const emirate = r.emirate || 'Dubai'
    return {
      id: Number(r.id || 0),
      title: r.name,
      subtitle: `${r.tier || 'Master Developer'} · ${emirate}, UAE`,
      purpose: 'Developer Profile',
      status: r.tier || 'Verified Developer',
      type: 'Master Developer',
      location: `${r.headquarters || emirate}, UAE`,
      developer: r.name,
      emirate,
      price_label: projCount > 0 ? `${projCount} Active UAE Projects` : 'UAE Master Portfolio',
      description: [
        r.description || `${r.name} is a premier real estate developer in ${emirate}, UAE.`,
        r.specialties ? `Core Specialties: ${r.specialties}` : '',
      ].filter(Boolean),
      features: [...lines(r.amenities_standard), ...lines(r.flagship_projects).map(f => `Flagship: ${f}`)].slice(0, 18),
      rawImages: fallbackImagesFor(Number(r.id || 1), `${r.name} ${emirate}`, bundle.photoUrls),
      rawAssets: bundle.rawAssets,
      reference: r.rera_id || r.code || `DEV-${r.id}`,
      tour: r.virtual_tour_url || undefined,
      brochure_url: r.brochure_url || undefined,
      ppt_url: r.ppt_url || undefined,
      video_url: r.video_url || undefined,
    }
  }
  if (entity === 'communities') {
    const bundle = extractMediaBundle(r.media, {
      video_url: r.video_url,
      virtual_tour_url: r.virtual_tour_url,
      brochure_url: r.brochure_url,
      ppt_url: r.ppt_url,
    })
    const emirate = r.emirate || 'Dubai'
    const ppsf = Number(r.avg_price_sqft || 0) || null
    const yieldPct = Number(r.gross_yield_pct || 0) || null
    const commCoords = parseCoordPair(r.latitude, r.longitude) ?? resolveCommunityCoords(r.name, emirate)
    return {
      id: Number(r.id || 0),
      title: r.name,
      subtitle: `${r.segment || 'Prime'} Community · ${emirate}, UAE`,
      purpose: 'Community Guide',
      status: r.segment || 'Prime',
      type: 'Master Community',
      location: `${r.area || r.name}, ${emirate}, UAE`,
      community: r.name,
      developer: r.master_developer || undefined,
      emirate,
      price_label: ppsf ? `Avg AED ${Math.round(ppsf).toLocaleString('en-US')} / sq ft` : `${emirate} Community`,
      price_per_sqft: ppsf,
      roi_percent: yieldPct,
      description: [
        r.description || '',
        r.future_outlook ? `15-Year Outlook: ${r.future_outlook}` : '',
        r.metro_transit ? `Transit & Connectivity: ${r.metro_transit}` : '',
      ].filter(Boolean),
      features: [...lines(r.amenities), ...lines(r.key_landmarks).map(l => `Landmark: ${l}`)].slice(0, 18),
      rawImages: fallbackImagesFor(Number(r.id || 1), `${r.name} ${emirate}`, bundle.photoUrls),
      rawAssets: bundle.rawAssets,
      reference: r.ticker || r.code || `COM-${r.id}`,
      tour: r.virtual_tour_url || undefined,
      brochure_url: r.brochure_url || undefined,
      ppt_url: r.ppt_url || undefined,
      video_url: r.video_url || undefined,
      latitude: commCoords?.lat ?? null,
      longitude: commCoords?.lng ?? null,
    }
  }
  if (entity === 'units') {
    const prop = r.property_id
      ? q.get<any>(`SELECT id, title, media, emirate, sub_community, building_name, address, latitude, longitude, rera_permit_no, tenure, video_url, virtual_tour_url, model_3d_url, floor_plan_url, brochure_url FROM properties WHERE id = ? AND deleted_at IS NULL`, r.property_id)
      : null
    const rent = r.rent_annual && !r.sale_price
    const price = Number(r.sale_price || r.rent_annual || 0) || undefined
    const area = Number(r.area_sqft || 0) || null
    const ppsf = !rent && price && area ? Math.round(price / area) : null
    const unitBundle = extractMediaBundle(r.media, {
      video_url: r.video_url || prop?.video_url,
      virtual_tour_url: r.virtual_tour_url || prop?.virtual_tour_url,
      model_3d_url: prop?.model_3d_url,
      floor_plan_url: r.floor_plan_url || prop?.floor_plan_url,
      brochure_url: prop?.brochure_url,
    })
    const propBundle = prop ? extractMediaBundle(prop.media, {}) : { photoUrls: [], rawAssets: [] }
    const rawImgs = fallbackImagesFor(
      Number(r.id || 1),
      `${prop?.title || ''} ${prop?.sub_community || ''}`,
      [...unitBundle.photoUrls, ...propBundle.photoUrls],
    )
    const unitCoords = parseCoordPair(r.latitude, r.longitude) ?? parseCoordPair(prop?.latitude, prop?.longitude) ?? resolveCommunityCoords(prop?.sub_community || prop?.building_name || prop?.title, prop?.emirate || 'Dubai')
    return {
      id: Number(r.id || 0),
      parentPropertyId: prop?.id ? Number(prop.id) : null,
      title: `${r.unit_type ?? 'Residence'} ${r.unit_no ?? ''}${prop ? ` · ${prop.title}` : ''}`.trim(),
      purpose: rent ? 'For rent' : 'For sale',
      status: r.status,
      type: r.unit_type || 'Apartment',
      location: prop ? [prop.building_name, prop.sub_community].filter(Boolean).join(', ') : '',
      community: prop?.sub_community || undefined,
      building_name: prop?.building_name || undefined,
      price,
      price_label: rent ? `${aed(r.rent_annual)} / year` : aed(r.sale_price),
      price_per_sqft: ppsf,
      beds: r.bedrooms,
      baths: r.bathrooms,
      area,
      furnishing: r.furnishing,
      tenure: prop?.tenure || 'Freehold',
      floor_no: r.floor_no ? String(r.floor_no) : null,
      parking_slots: r.parking_slots ? Number(r.parking_slots) : null,
      view: r.view || null,
      rera_permit_no: prop?.rera_permit_no || null,
      roi_percent: 6.9,
      description: [r.view ? `Panoramic ${r.view} view` : '', r.floor_no ? `Positioned on Floor ${r.floor_no}` : '', r.unit_notes ? String(r.unit_notes) : ''].filter(Boolean),
      features: [
        r.has_balcony && 'Private Balcony',
        r.has_maid_room && "Maid's Room",
        r.has_study && 'Dedicated Study',
        r.is_corner && 'Corner Unit',
        r.parking_slots && `${r.parking_slots} Covered Parking`,
      ].filter(Boolean) as string[],
      rawImages: rawImgs,
      rawAssets: [...unitBundle.rawAssets, ...propBundle.rawAssets],
      reference: r.unit_no ? `UNIT-${r.unit_no}` : `U-${r.id}`,
      floor_plan: r.floor_plan_url || prop?.floor_plan_url || undefined,
      tour: r.virtual_tour_url || prop?.virtual_tour_url || undefined,
      model_3d_url: prop?.model_3d_url || undefined,
      brochure_url: prop?.brochure_url || undefined,
      video_url: r.video_url || prop?.video_url || undefined,
      emirate: prop?.emirate || 'Dubai',
      latitude: unitCoords?.lat ?? null,
      longitude: unitCoords?.lng ?? null,
    }
  }
  const rent = r.department_division === 'Leasing' || (!r.price && r.rent_annual)
  const price = Number(rent ? r.rent_annual : r.price) || undefined
  const area = Number(r.area_sqft || 0) || null
  const ppsf = !rent && price && area ? Math.round(price / area) : Number(r.price_per_sqft || 0) || null
  const roi = r.price && r.rent_annual ? Math.round((Number(r.rent_annual) / Number(r.price)) * 1000) / 10 : 7.1
  const location = [r.building_name, r.sub_community, r._labels?.community_ref].filter(Boolean).join(', ')
  const bundle = extractMediaBundle(r.media, {
    video_url: r.video_url,
    virtual_tour_url: r.virtual_tour_url,
    model_3d_url: r.model_3d_url,
    floor_plan_url: r.floor_plan_url,
    brochure_url: r.brochure_url,
    ppt_url: r.ppt_url,
    payment_plan_pdf_url: r.payment_plan_pdf_url,
  })
  const rawImgs = fallbackImagesFor(Number(r.id || 1), `${r.title || ''} ${location}`, bundle.photoUrls)
  const propCoords = parseCoordPair(r.latitude, r.longitude) ?? resolveCommunityCoords(r._labels?.community_ref || r.sub_community || r.building_name || r.title, r.emirate || 'Dubai')
  return {
    id: Number(r.id || 0),
    title: r.title,
    purpose: r.is_off_plan ? 'Off-plan' : rent ? 'For rent' : 'For sale',
    status: r.status,
    type: r.property_type || 'Apartment',
    location,
    community: r._labels?.community_ref || r.sub_community || undefined,
    building_name: r.building_name || undefined,
    developer: r._labels?.developer_ref || (isNaN(Number(r.developer_id)) ? r.developer_id : undefined),
    price,
    price_label: rent ? `${aed(r.rent_annual)} / year` : aed(r.price),
    price_per_sqft: ppsf,
    beds: r.bedrooms,
    baths: r.bathrooms,
    area,
    furnishing: r.furnishing,
    tenure: r.tenure || 'Freehold',
    completion: r.completion_year ? String(r.completion_year) : undefined,
    year_built: r.year_built ? Number(r.year_built) : null,
    floor_no: r.floor_no ? String(r.floor_no) : null,
    parking_slots: r.parking_slots ? Number(r.parking_slots) : null,
    view: r.view || null,
    payment_plan: r.payment_plan,
    rera_permit_no: r.rera_permit_no || null,
    roi_percent: roi,
    is_off_plan: Boolean(r.is_off_plan),
    description: String(r.description ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean),
    features: [...lines(r.features), ...lines(r.amenities)].slice(0, 18),
    rawImages: rawImgs,
    rawAssets: bundle.rawAssets,
    reference: r.property_no || `SWK-${r.id}`,
    floor_plan: r.floor_plan_url || undefined,
    tour: r.virtual_tour_url || undefined,
    model_3d_url: r.model_3d_url || undefined,
    brochure_url: r.brochure_url || undefined,
    ppt_url: r.ppt_url || undefined,
    payment_plan_pdf_url: r.payment_plan_pdf_url || undefined,
    video_url: r.video_url || undefined,
    emirate: r.emirate || 'Dubai',
    latitude: propCoords?.lat ?? null,
    longitude: propCoords?.lng ?? null,
  }
}

function loadShareRawItems(l: any): RawItem[] {
  const entity = String(l.entity || '')
  if (!SHAREABLE_SET.has(entity)) return []
  const def = getDef(entity)
  return (safeJson<number[]>(l.ref_ids, []) ?? [])
    .map(id => q.get<any>(`SELECT * FROM "${entity}" WHERE id = ? AND deleted_at IS NULL`, id))
    .filter(Boolean)
    .map(r => {
      try {
        return toRawItem(entity, getRecord(def, r.id, { user: null, system: true }))
      } catch {
        return null
      }
    })
    .filter((x): x is RawItem => Boolean(x))
}

function isAttachmentOwnedBySharedItem(att: { link_entity?: string | null; link_id?: number | null }, shareEntity: string, item: RawItem): boolean {
  if (att.link_entity === shareEntity && Number(att.link_id) === Number(item.id)) return true
  if (shareEntity === 'units' && item.parentPropertyId && att.link_entity === 'properties' && Number(att.link_id) === Number(item.parentPropertyId)) {
    return true
  }
  return false
}

export default async function (app: FastifyInstance) {
  /** The page on projects.swk.properties and the message for off-plan projects. message is null when none of the records is off-plan. */
  app.get('/api/share-message', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req) => {
    if (!req.user || req.user.party_id) throw new HttpError(403, 'Staff only')
    const b = z.object({ entity: z.enum([...SHAREABLE, 'secondary_listings']), ids: z.string().regex(/^\d{1,9}(,\d{1,9}){0,29}$/), client: z.string().trim().max(120).optional() }).parse(req.query ?? {})
    const ids = b.ids.split(',').map(Number), def = getDef(b.entity)
    // the page of a secondary home is public too, and the message holds nothing that is not on it
    if (b.entity === 'secondary_listings') { need(req, 'properties', 'view'); return secondaryShare(ids, req.user.name, b.client) }
    // the page of a project is public, so everybody on the team may send it; a unit only by who can see units, here or on the Sales Desk
    if (b.entity !== 'properties' && !(b.entity === 'units' && canUseSalesDesk(req.user))) { need(req, def.module, 'view'); for (const id of ids) getRecord(def, id, req.ctx) }
    return offPlanShare(b.entity, ids, req.user.name, b.client) ?? { url: null, message: null, rest: ids }
  })

  app.post('/api/share-links', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const b = z
      .object({
        entity: z.enum(SHAREABLE),
        ids: z.array(z.number().int().positive()).min(1).max(30),
        title: z.string().trim().max(120).optional(),
        client_name: z.string().trim().max(120).optional(),
        expires_days: z.number().int().min(1).max(180).default(30),
      })
      .parse(req.body ?? {})
    const def = getDef(b.entity)
    need(req, def.module, 'view')
    for (const id of b.ids) getRecord(def, id, req.ctx) // enforces the sharer's own record visibility
    // an off-plan project always goes out as its page on projects.swk.properties, never as a link of SWK OS
    const off = offPlanShare(b.entity, b.ids, req.user!.name, b.client_name)
    if (off && !off.rest.length) return { url: off.url, message: off.message }
    const token = crypto.randomBytes(18).toString('base64url')
    const expires = new Date(Date.now() + b.expires_days * 864e5).toISOString()
    q.run(
      `INSERT INTO share_links (token, entity, ref_ids, title, client_name, created_by, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)`,
      token,
      b.entity,
      JSON.stringify(off?.rest ?? [...new Set(b.ids)]),
      b.title || null,
      b.client_name || null,
      req.user!.id,
      nowIso(),
      expires,
    )
    return { token, path: `/l/${token}`, expires_at: expires, message: off?.message }
  })

  app.get('/api/share-links', async (req) => {
    if (!req.user || req.user.party_id) throw new HttpError(403, 'Staff only')
    return q.all(
      `SELECT id, token, entity, ref_ids, title, client_name, created_at, expires_at, revoked_at, views, last_viewed_at FROM share_links WHERE created_by = ? ORDER BY id DESC LIMIT 200`,
      req.user.id,
    )
  })

  app.delete('/api/share-links/:id', async (req) => {
    if (!req.user || req.user.party_id) throw new HttpError(403, 'Staff only')
    const id = idOf((req.params as any).id)
    const canRevokeAny = isOwnerSwkUser(req.user) || isAdminSwkUser(req.user)
    if (canRevokeAny) {
      q.run(`UPDATE share_links SET revoked_at = ? WHERE id = ?`, nowIso(), id)
    } else {
      q.run(`UPDATE share_links SET revoked_at = ? WHERE id = ? AND created_by = ?`, nowIso(), id, req.user.id)
    }
    return { ok: true }
  })

  /** Who made the link: their name is on the page and in the files, with the company's number. */
  const sharedBy = (l: any) => (Number(l.created_by) > 0 ? q.get<any>(`SELECT name, email, designation FROM users WHERE id = ?`, l.created_by) : null)
  const load = (token: string) => {
    const l = q.get<any>(`SELECT * FROM share_links WHERE token = ?`, token)
    if (l) {
      if (l.revoked_at || (l.expires_at && l.expires_at < nowIso())) {
        throw new HttpError(404, 'This listing link has expired. Ask your SWK consultant for a new one.')
      }
      if (!SHAREABLE_SET.has(String(l.entity || ''))) {
        throw new HttpError(404, 'This listing link is not valid.')
      }
      return l
    }
    // Support permanent human-readable public launch slug links (e.g. /l/the-arts-district-by-binghatti) without mutating DB on GET
    const slugKey = token.trim().toLowerCase()
    const spec = UAE_PROJECTS_BY_SLUG.get(slugKey)
    if (spec && spec.isOffPlan) {
      const prop = q.get<{ id: number; title: string }>(
        `SELECT id, title FROM properties WHERE deleted_at IS NULL AND COALESCE(active, 1) = 1 AND COALESCE(status, 'Available') NOT IN ('Withdrawn', 'Sold', 'Rented') AND (lower(title) = ? OR notes LIKE ?) ORDER BY id DESC LIMIT 1`,
        spec.title.toLowerCase(),
        `%Slug: ${spec.slug}.%`,
      )
      if (prop?.id) {
        const ts = nowIso()
        const expires = '2029-12-31T23:59:59.000Z'
        const ownerId = Number(
          q.val<number>(`SELECT id FROM users WHERE party_id IS NULL AND active = 1 AND lower(email) NOT LIKE '%shabib%' ORDER BY id ASC LIMIT 1`) ??
          0,
        )
        return {
          id: 0,
          virtual: true,
          token: slugKey,
          entity: 'properties',
          ref_ids: JSON.stringify([Number(prop.id)]),
          title: `${spec.title} — Official SWK Off-Plan Launch Showcase`,
          client_name: null,
          created_by: ownerId,
          created_at: ts,
          expires_at: expires,
          revoked_at: null,
          views: 0,
        }
      }
    }
    throw new HttpError(404, 'This listing link has expired. Ask your SWK consultant for a new one.')
  }

  /** STRICT WATERMARKED IMAGE ENDPOINT: Every shared brochure photo is server-composited with SWK Logo + App Icon. */
  app.get(
    '/api/public/share/:token/image/:itemIdx/:imgIdx',
    { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const p = req.params as any
      const l = load(String(p.token))
      const itemIdx = Number(p.itemIdx)
      const imgIdx = Number(p.imgIdx)
      if (!Number.isInteger(itemIdx) || itemIdx < 0 || !Number.isInteger(imgIdx) || imgIdx < 0) {
        throw new HttpError(404, 'Image not found')
      }
      const items = loadShareRawItems(l)
      const item = items[itemIdx]
      const rawImg = item?.rawImages[imgIdx]
      if (!item || !rawImg) throw new HttpError(404, 'Image not found')
      // Verify attachment ownership before watermarking any internal /api/files/:id/download image
      const attId = attachmentIdFromUrl(rawImg)
      let ownerEntity: string | undefined
      let ownerEntityId: number | undefined
      if (attId) {
        const att = q.get<any>(`SELECT id, link_entity, link_id FROM attachments WHERE id = ? AND deleted_at IS NULL`, attId)
        if (!att || !isAttachmentOwnedBySharedItem(att, String(l.entity), item)) {
          throw new HttpError(404, 'Image not found')
        }
        ownerEntity = String(att.link_entity || '') || undefined
        ownerEntityId = Number(att.link_id) || undefined
      } else if (/^https?:\/\//i.test(rawImg)) {
        try {
          await assertSafeExternalUrl(rawImg, { label: 'Shared brochure image' })
        } catch {
          throw new HttpError(404, 'Image not found')
        }
      }
      const jpg = await watermarkPropertyImage(rawImg, {
        propertyRef: item.reference,
        title: item.title,
        entity: ownerEntity,
        entityId: ownerEntityId,
      })
      reply
        .header('content-type', 'image/jpeg')
        .header('cache-control', 'private, max-age=300')
        .header('x-swk-watermark', 'logo+icon')
      return jpg
    },
  )

  /** SCOPED PUBLIC MEDIA STREAMER: Streams uploaded videos, PDF floor plans, brochures, and .glb 3D files ONLY when bound to a valid share link and owned by the shared record. */
  app.get(
    '/api/public/share/:token/asset/:itemIdx/:assetIdx',
    { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const p = req.params as any
      const l = load(String(p.token))
      const itemIdx = Number(p.itemIdx)
      const assetIdx = Number(p.assetIdx)
      if (!Number.isInteger(itemIdx) || itemIdx < 0 || !Number.isInteger(assetIdx) || assetIdx < 0) {
        throw new HttpError(404, 'Asset not found')
      }
      const items = loadShareRawItems(l)
      const item = items[itemIdx]
      const asset = item?.rawAssets[assetIdx]
      if (!item || !asset?.attachmentId) throw new HttpError(404, 'Asset not found')
      const att = q.get<any>(`SELECT * FROM attachments WHERE id = ? AND deleted_at IS NULL`, asset.attachmentId)
      if (!att || !isAttachmentOwnedBySharedItem(att, String(l.entity), item)) {
        throw new HttpError(404, 'Asset not found')
      }
      return sendStoredAttachment(att, req, reply, { cachePublic: false })
    },
  )

  /** SCOPED PUBLIC CATALOG KIT DOWNLOADS: Token-gated PDF Brochure, PDF Payment Plan, and PowerPoint Deck (.pptx). */
  app.get(
    '/api/public/share/:token/kit/:itemIdx/:kind',
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const p = req.params as any
      const l = load(String(p.token))
      const entity = String(l.entity || '')
      if (!SHAREABLE_SET.has(entity) || !KIT_ENTITIES.has(entity)) throw new HttpError(404, 'Kit not available for this share type')
      const itemIdx = Number(p.itemIdx)
      const kind = String(p.kind || '')
      if (!Number.isInteger(itemIdx) || itemIdx < 0) throw new HttpError(404, 'Item not found')
      const ids = (safeJson<number[]>(l.ref_ids, []) ?? []).filter(id => q.val(`SELECT 1 FROM "${entity}" WHERE id = ? AND deleted_at IS NULL`, id))
      const recId = ids[itemIdx]
      if (!recId) throw new HttpError(404, 'Record not found')
      const def = getDef(entity)
      const rec = getRecord(def, recId, { user: null, system: true })
      const ent = entity as CatalogKitEntity, by = sharedBy(l)?.name
      const slug = String(rec.title || rec.name || 'swk-catalog').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'swk-catalog'
      try {
        if (kind === 'brochure.pdf') {
          const buf = await buildCatalogBrochurePdf(ent, rec, null, by)
          reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('content-disposition', `inline; filename="${slug}-swk-brochure.pdf"`).header('cache-control', 'private, max-age=300')
          return buf
        }
        if (kind === 'payment-plan.pdf') {
          if (ent !== 'properties' && ent !== 'units') throw new HttpError(404, 'Payment plan PDF applies to projects and units')
          const buf = await buildPaymentPlanPdf(rec, ent, null, by)
          reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('content-disposition', `inline; filename="${slug}-payment-plan.pdf"`).header('cache-control', 'private, max-age=300')
          return buf
        }
        if (kind === 'deck.pptx') {
          const buf = buildCatalogDeckPptx(ent, rec, null, by)
          reply.header('content-type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation').header('x-content-type-options', 'nosniff').header('content-disposition', `attachment; filename="${slug}-swk-deck.pptx"`).header('cache-control', 'private, max-age=300')
          return buf
        }
      } catch (e: any) {
        if (e instanceof HttpError) throw e
        throw e
      }
      throw new HttpError(404, 'Unsupported kit asset')
    },
  )

  app.get('/api/public/share/:token', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    reply.header('cache-control', 'no-store')
    const token = String((req.params as any).token)
    const l = load(token)
    const rawItems = loadShareRawItems(l)
    const supportsKit = KIT_ENTITIES.has(String(l.entity))
    // Strictly replace every image URL with our server-watermarked endpoint and proxy uploaded assets via token-scoped URLs!
    const items = rawItems.map((it, itemIdx) => {
      const { rawImages, rawAssets, ...rest } = it
      const kitBase = `/api/public/share/${encodeURIComponent(token)}/kit/${itemIdx}`
      const resolveAssetUrl = (asset: SharedAssetRef, assetIdx: number) => {
        if (asset.attachmentId) return `/api/public/share/${encodeURIComponent(token)}/asset/${itemIdx}/${assetIdx}`
        if (supportsKit && asset.url.startsWith('/api/catalog-kit/')) {
          if (asset.url.endsWith('/brochure.pdf')) return `${kitBase}/brochure.pdf`
          if (asset.url.endsWith('/payment-plan.pdf')) return `${kitBase}/payment-plan.pdf`
          if (asset.url.endsWith('/deck.pptx')) return `${kitBase}/deck.pptx`
        }
        return asset.url
      }
      const mappedAssets = rawAssets.map((a, assetIdx) => ({
        kind: a.kind,
        title: a.title,
        category: a.category,
        mime: a.mime,
        url: resolveAssetUrl(a, assetIdx),
      }))
      const resolveSingle = (rawUrl?: string) => {
        if (!rawUrl) return undefined
        const idx = rawAssets.findIndex(a => a.url === rawUrl)
        if (idx >= 0) return resolveAssetUrl(rawAssets[idx]!, idx)
        if (rawUrl.startsWith('/api/files/') || rawUrl.startsWith('/api/catalog-kit/')) return undefined
        return rawUrl
      }
      const isModel3dAsset = (a: { url: string; mime?: string }) =>
        /\.(glb|gltf|usdz)(\?|#|$)/i.test(a.url) || Boolean(a.mime && /gltf|model\//i.test(a.mime))
      const videos = mappedAssets.filter(a => a.kind === 'video')
      const tours3d = mappedAssets.filter(a => a.kind === 'tour3d')
      const floor_plans = mappedAssets.filter(a => a.kind === 'floorplan')
      const brochures = mappedAssets.filter(a => a.kind === 'brochure')
      const ppts = mappedAssets.filter(a => a.kind === 'ppt')
      const payment_plans = mappedAssets.filter(a => a.kind === 'payment_plan')
      const isUploadedOrExternal = (u?: string) => Boolean(u && !u.includes(`/kit/${itemIdx}/`))
      const resolvePreferUploaded = (rawField: string | undefined, list: typeof brochures, generatedFallback?: string) => {
        const direct = resolveSingle(rawField)
        if (isUploadedOrExternal(direct)) return direct
        const uploaded = list.find(a => isUploadedOrExternal(a.url))
        if (uploaded) return uploaded.url
        return generatedFallback || direct || list[0]?.url
      }
      return {
        ...rest,
        watermarked: true,
        images: rawImages.map((_, imgIdx) => `/api/public/share/${encodeURIComponent(token)}/image/${itemIdx}/${imgIdx}`),
        video_url: resolveSingle(rest.video_url) || videos[0]?.url,
        tour: resolveSingle(rest.tour) || tours3d.find(t => !isModel3dAsset(t))?.url || tours3d[0]?.url,
        model_3d_url: resolveSingle(rest.model_3d_url) || tours3d.find(isModel3dAsset)?.url,
        floor_plan: resolveSingle(rest.floor_plan) || floor_plans[0]?.url,
        brochure_url: resolvePreferUploaded(rest.brochure_url, brochures, supportsKit ? `${kitBase}/brochure.pdf` : undefined),
        ppt_url: resolvePreferUploaded(rest.ppt_url, ppts, supportsKit ? `${kitBase}/deck.pptx` : undefined),
        payment_plan_pdf_url: resolvePreferUploaded(rest.payment_plan_pdf_url, payment_plans, supportsKit && (l.entity === 'properties' || l.entity === 'units') ? `${kitBase}/payment-plan.pdf` : undefined),
        videos,
        tours3d,
        floor_plans,
        brochures,
        ppts,
        payment_plans,
      }
    })
    if (Number(l.id) > 0) {
      q.run(`UPDATE share_links SET views = views + 1, last_viewed_at = ? WHERE id = ?`, nowIso(), l.id)
    }
    const u = sharedBy(l)
    const contact = clientContact(u?.name)
    // a link made by the Owner, by a shared login or by the system shows the Owner; any other link the person who made it
    const email = contact.name === u?.name ? hardcodedAccountFor(u?.email)?.email ?? u?.email : 'shabib@swk.properties'
    const web = teamProfileByEmail(email)
    const company = companyDetails()
    const payload = {
      title: l.title,
      client_name: l.client_name,
      expires_at: l.expires_at,
      items,
      agent: {
        name: contact.name,
        title: web?.title || u?.designation || 'Private Client Advisor',
        phone: contact.phone,
        email: contact.email,
        photo: web?.photo || null,
      },
      company: {
        name: company.name,
        orn: company.orn,
        trade_license: company.tradeLicense,
        address: company.address,
        phone: company.phone,
        website: 'https://www.swkpropertiesuae.com',
      },
    }
    return ourContactOnly(payload)
  })

  app.post('/api/public/share/:token/enquiry', { config: { rateLimit: { max: 6, timeWindow: '10 minutes' } } }, async (req) => {
    const l = load(String((req.params as any).token))
    const b = z
      .object({
        name: z.string().trim().min(2).max(120),
        phone: z.string().trim().min(6).max(30),
        email: z.string().trim().email().max(200).optional().or(z.literal('')),
        message: z.string().trim().max(2000).optional(),
        item: z.string().trim().max(200).optional(),
        consent: z.boolean().optional(),
      })
      .parse(req.body ?? {})
    if (!/^\+?[\d\s()-]{6,}$/.test(b.phone)) throw bad('Enter a valid phone number')
    const r = ingestLead({
      name: b.name,
      phone: b.phone,
      email: b.email || undefined,
      message: `Enquiry from SWK luxury brochure${l.client_name ? ` (${l.client_name})` : ''}${b.item ? ` about: ${b.item}` : ''}\n${b.message ?? ''}`.trim(),
      source: 'Website',
      channel: 'Brochure link',
      consent: b.consent,
    })
    if (Number(l.created_by) > 0) {
      notify(l.created_by, `New brochure enquiry: ${b.name}`, b.item ?? l.title ?? '', `/e/leads/${r.lead_id}`, 'info')
    }
    return { ok: true }
  })
}
