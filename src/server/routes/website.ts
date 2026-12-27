import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { dirs } from '../config'
import { q } from '../db'
import { getDef, patchRecord, SYSTEM_CTX } from '../engine'
import { setSettings } from '../settings'
import { idOf } from './helpers'
import {
  buildWebsiteExport,
  deployWebsite,
  getWebsiteSiteUpdates,
  inspectLiveWebsite,
  lastWebsiteDeploy,
  lastWebsitePull,
  pullSyncFromWebsite,
  saveWebsiteSiteUpdates,
  websiteConnection,
} from '../website'
import {
  assertCanPublishToWebsite,
  canManageWebsiteAccess,
  canPublishToWebsite,
  getWebsitePublisherConfig,
  listPublishableOsInventory,
  publishOsRecordToWebsite,
  saveWebsitePublisherConfig,
  unpublishOsRecordFromWebsite,
  websiteListingStatusForRecord,
} from '../domain/website-sync'
import {
  canManagerApproveWebsite,
  canOwnerApproveWebsite,
  createQuickInventory,
  importBayutWorkbookBuffer,
  listEnrichedPortalListings,
  managerApproveWebsiteListing,
  ownerApproveWebsiteListing,
  rejectWebsiteListing,
  submitListingsForWebsite,
  updateListingFollowup,
  updateListingPhotos,
} from '../domain/bayut-sync'
import { bad, forbidden } from '../util'
import { assertSafeExternalUrl } from '../lib/net-guard'
import { liveScope } from '../notify'
import { assertZeroShabibPublicPayload } from '../../shared/zero-shabib-guard'

const siteUpdatesPatchSchema = z.object({
  announcement: z.string().trim().max(500).optional(),
  hero_offer_badge: z.string().trim().max(120).optional(),
  hero_offer_title: z.string().trim().max(240).optional(),
  hero_offer_subtitle: z.string().trim().max(500).optional(),
  hero_offer_cta_label: z.string().trim().max(120).optional(),
  hero_offer_cta_href: z.string().trim().max(500).optional(),
}).strict()

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date from the calendar')

const CMS_CACHE_TTL_MS = 30_000
const cmsCache = new Map<string, { payload: any; expiresAt: number }>()

async function validateSiteCtaHref(href: string | undefined): Promise<string | undefined> {
  if (href === undefined) return undefined
  const s = href.trim()
  if (!s) return ''
  if (/^\/(?!\/)[^\s"'<>]*$/.test(s)) return s
  if (/^https:\/\//i.test(s)) {
    const { url } = await assertSafeExternalUrl(s, { label: 'Website CTA link' })
    return url.toString()
  }
  throw bad('CTA link must be a safe relative path (/...) or an HTTPS URL')
}

/**
 * Main Website (swkpropertiesuae.com) direct connection, inventory sync, publisher roles/persons, and deploy.
 * Accessible to Owner (Shabib), Admin, AND any role or staff person explicitly assigned for Website Listings.
 */
export default async function (app: FastifyInstance) {
  const requirePublisher = (req: any) => assertCanPublishToWebsite(req.user)
  const requireManager = (req: any) => {
    if (!canManageWebsiteAccess(req.user)) throw forbidden('Only the Owner or Admin can manage Website connection & publisher access.')
  }

  /** Any signed-in staff member can check whether they are allowed to publish to the main website. */
  app.get('/api/website/access', async (req) => {
    if (!req.user || req.user.party_id) return { canPublish: false, canManage: false }
    return {
      canPublish: canPublishToWebsite(req.user),
      canManage: canManageWebsiteAccess(req.user),
      autoDeploy: getWebsitePublisherConfig().auto_deploy,
      tokenSet: websiteConnection().tokenSet,
    }
  })

  // ── Owner/Admin: Website Publisher Roles & Persons + Direct Connection Settings ──
  app.get('/api/website/publishers', async (req) => {
    requirePublisher(req)
    const publishers = getWebsitePublisherConfig()
    const staff = canManageWebsiteAccess(req.user)
      ? q.all(`SELECT u.id, u.name, u.email, r.name AS role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.active = 1 AND u.deleted_at IS NULL AND u.party_id IS NULL ORDER BY u.name`)
      : []
    const roles = canManageWebsiteAccess(req.user)
      ? q.all<{ name: string }>(`SELECT DISTINCT name FROM roles WHERE deleted_at IS NULL ORDER BY name`).map(r => r.name)
      : []
    return { publishers, staff, roles, canManage: canManageWebsiteAccess(req.user) }
  })

  app.put('/api/website/publishers', async (req) => {
    requireManager(req)
    const b = z.object({
      user_ids: z.array(z.number().int().positive()).max(200).optional(),
      role_names: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
      auto_deploy: z.boolean().optional(),
    }).parse(req.body ?? {})
    const saved = saveWebsitePublisherConfig(b, req.user)
    return { ok: true, publishers: saved }
  })

  app.put('/api/website/connection', async (req) => {
    requireManager(req)
    const b = z.object({
      website_github_token: z.string().max(400).optional(),
      website_github_repo: z.string().trim().max(160).optional(),
      website_github_branch: z.string().trim().max(80).optional(),
      website_deploy_hook_url: z.string().trim().max(500).optional(),
    }).parse(req.body ?? {})
    const patch: Record<string, any> = {}
    if (b.website_github_token !== undefined && b.website_github_token !== '********') patch.website_github_token = b.website_github_token.trim()
    if (b.website_github_repo !== undefined && b.website_github_repo) patch.website_github_repo = b.website_github_repo
    if (b.website_github_branch !== undefined && b.website_github_branch) patch.website_github_branch = b.website_github_branch
    if (b.website_deploy_hook_url !== undefined && b.website_deploy_hook_url !== '********') {
      if (b.website_deploy_hook_url) await assertSafeExternalUrl(b.website_deploy_hook_url, { label: 'Website deploy hook URL' })
      patch.website_deploy_hook_url = b.website_deploy_hook_url
    }
    if (Object.keys(patch).length) setSettings(patch)
    return { ok: true, config: websiteConnection() }
  })

  // ── Direct OS Inventory <-> Website Publishing ──
  app.get('/api/website/os-inventory', async (req) => {
    requirePublisher(req)
    const qstr = String((req.query as any)?.q || '')
    return { items: listPublishableOsInventory(qstr, 150) }
  })

  app.get('/api/website/record-status/:entity/:id', async (req) => {
    if (!req.user || req.user.party_id) throw forbidden('Staff only')
    const { entity, id } = req.params as any
    if (entity !== 'properties' && entity !== 'units') throw bad('Only properties and units can be published to the website')
    if (!canPublishToWebsite(req.user)) return { canPublish: false }
    return { ...(await websiteListingStatusForRecord(entity, idOf(id))), canPublish: true }
  })

  app.post('/api/website/publish-record', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    requirePublisher(req)
    const b = z.object({
      entity: z.enum(['properties', 'units']),
      record_id: z.number().int().positive(),
      hot_offer: z.boolean().optional(),
      badge: z.string().max(60).nullable().optional(),
      deploy_now: z.boolean().optional(),
      permit_no: z.string().trim().min(4).max(40).optional(),
      permit_expiry: isoDay.optional(),
      permit_verified: z.boolean().optional(),
    }).parse(req.body ?? {})
    cmsCache.delete(liveScope())
    return publishOsRecordToWebsite({
      entity: b.entity,
      recordId: b.record_id,
      hotOffer: b.hot_offer,
      badge: b.badge,
      deployNow: b.deploy_now,
      permit: { no: b.permit_no, expiry: b.permit_expiry, verified: b.permit_verified },
      ctx: req.ctx,
    })
  })

  app.post('/api/website/unpublish-record', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    requirePublisher(req)
    const b = z.object({
      entity: z.enum(['properties', 'units']),
      record_id: z.number().int().positive(),
      deploy_now: z.boolean().optional(),
    }).parse(req.body ?? {})
    cmsCache.delete(liveScope())
    return unpublishOsRecordFromWebsite({
      entity: b.entity,
      recordId: b.record_id,
      deployNow: b.deploy_now,
      ctx: req.ctx,
    })
  })

  /** Listings & promotions reader/toggler for Website Studio (works for both Owner/Admin AND assigned Website Publishers). */
  app.get('/api/website/studio-data', async (req) => {
    requirePublisher(req)
    const listings = q.all(`SELECT * FROM website_listings WHERE deleted_at IS NULL ORDER BY sort_order ASC, id DESC LIMIT 1000`)
    const promotions = q.all(`SELECT * FROM website_promotions WHERE deleted_at IS NULL ORDER BY sort_order ASC, id DESC LIMIT 500`)
    return { listings, promotions }
  })

  app.patch('/api/website/listings/:id/toggle', async (req) => {
    requirePublisher(req)
    const id = idOf((req.params as any).id)
    const b = z.object({
      entity: z.enum(['website_listings', 'website_promotions']).default('website_listings'),
      field: z.enum(['published', 'hot_offer', 'active']),
      value: z.boolean(),
    }).parse(req.body ?? {})
    cmsCache.delete(liveScope())
    const updated = patchRecord(getDef(b.entity), id, { [b.field]: b.value }, SYSTEM_CTX)
    return { ok: true, record: updated }
  })

  // ── Core Website Studio Status, Live Check, Pull-Sync, Site Updates & Deploy ──
  app.get('/api/website/status', async (req) => {
    requirePublisher(req)
    const { listings, promotions, siteUpdates, publicTeam, websiteTeam, problems } = buildWebsiteExport({ osPhotos: true })
    return {
      config: websiteConnection(),
      publishers: getWebsitePublisherConfig(),
      canManage: canManageWebsiteAccess(req.user),
      last: lastWebsiteDeploy(),
      lastPull: lastWebsitePull(),
      published: listings.length,
      hot: promotions.filter(p => String(p.id).startsWith('hot-')).length,
      promotions: promotions.length,
      teamCount: websiteTeam.length,
      team: publicTeam.map(({ email, ...m }) => m),
      siteUpdates,
      zeroShabibGuard: true,
      problems,
    }
  })

  app.get('/api/website/live-check', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    requirePublisher(req)
    return inspectLiveWebsite()
  })

  app.post('/api/website/pull-sync', { config: { rateLimit: { max: 6, timeWindow: '5 minutes' } } }, async (req) => {
    requirePublisher(req)
    cmsCache.delete(liveScope())
    return pullSyncFromWebsite(req.user ?? null)
  })

  app.get('/api/website/site-updates', async (req) => {
    requirePublisher(req)
    return getWebsiteSiteUpdates()
  })

  app.put('/api/website/site-updates', async (req) => {
    requirePublisher(req)
    const parsed = siteUpdatesPatchSchema.parse(req.body ?? {})
    const href = await validateSiteCtaHref(parsed.hero_offer_cta_href)
    const patch = href !== undefined ? { ...parsed, hero_offer_cta_href: href } : parsed
    assertZeroShabibPublicPayload(patch, 'Website Site Updates')
    cmsCache.delete(liveScope())
    return saveWebsiteSiteUpdates(patch)
  })

  app.get('/api/website/export.json', async (req, reply) => {
    requirePublisher(req)
    const { listings, promotions, siteUpdates, websiteTeam } = buildWebsiteExport()
    assertZeroShabibPublicPayload({ listings, promotions, siteUpdates, team: websiteTeam }, 'Website Export JSON')
    reply.header('Content-Disposition', 'attachment; filename="swk-website-data.json"')
    return { listings, promotions, siteUpdates, team: websiteTeam }
  })

  app.post('/api/website/deploy', { config: { rateLimit: { max: 6, timeWindow: '10 minutes' } } }, async (req) => {
    requirePublisher(req)
    cmsCache.delete(liveScope())
    return deployWebsite(req.user ?? null)
  })

  /** Public read-only live CMS feed consumed by swkpropertiesuae.com (100% hard-locked zero-Shabib). */
  app.get('/api/public/website/cms', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const scope = liveScope()
    const cached = cmsCache.get(scope)
    if (cached && cached.expiresAt > Date.now()) {
      reply.header('cache-control', 'public, max-age=60, s-maxage=120')
      return cached.payload
    }
    const { listings, promotions, siteUpdates, websiteTeam } = buildWebsiteExport()
    const payload = {
      company: 'SWK Properties LLC',
      orn: '51517',
      updatedAt: siteUpdates.updated_at,
      siteUpdates,
      promotions,
      featuredListings: listings.slice(0, 24),
      listingsCount: listings.length,
      team: websiteTeam,
      teamCount: websiteTeam.length,
    }
    assertZeroShabibPublicPayload(payload, 'Public Website CMS')
    cmsCache.set(scope, { payload, expiresAt: Date.now() + CMS_CACHE_TTL_MS })
    reply.header('cache-control', 'public, max-age=60, s-maxage=120')
    return payload
  })

  /** Full live public listings feed so swkpropertiesuae.com can read all OS-published listings in real time. */
  app.get('/api/public/website/listings', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const { listings, siteUpdates } = buildWebsiteExport()
    const payload = {
      company: 'SWK Properties LLC',
      orn: '51517',
      updatedAt: siteUpdates.updated_at,
      total: listings.length,
      listings,
    }
    assertZeroShabibPublicPayload(payload, 'Public Website Listings Feed')
    reply.header('cache-control', 'public, max-age=30, s-maxage=60')
    return payload
  })

  // ── Bayut Listings, Gallery Media, Simple All-Department Inventory Quick-Add & 2-Gate Website Approval (Haseeb -> Owner) ──

  const requireStaff = (req: any) => {
    if (!req.user || req.user.party_id) throw forbidden('Staff sign-in required')
  }

  /** Serve uploaded listing gallery images publicly for both SWK OS and live website listings. */
  app.get('/api/public/listing-media/:filename', async (req, reply) => {
    const raw = path.basename(String((req.params as any).filename || ''))
    if (!/^[a-f0-9]{16,40}\.(jpg|jpeg|png|webp|gif)$/i.test(raw)) return reply.code(404).send({ error: 'Not found' })
    const full = path.join(dirs.uploads, 'listing-media', raw)
    if (!fs.existsSync(full)) return reply.code(404).send({ error: 'Not found' })
    const ext = path.extname(raw).toLowerCase()
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg'
    reply.header('content-type', mime)
    reply.header('cache-control', 'public, max-age=604800, immutable')
    return reply.send(fs.createReadStream(full))
  })

  /** List all Bayut & SWK Direct portal listings with full Bayut insights, photos, and 2-gate approval statuses. */
  app.get('/api/website/portal-listings', async (req) => {
    requireStaff(req)
    const qparams = (req.query as any) || {}
    const res = listEnrichedPortalListings({
      department: qparams.department ? String(qparams.department) : undefined,
      approvalStatus: qparams.approvalStatus ? String(qparams.approvalStatus) : undefined,
      portal: qparams.portal ? String(qparams.portal) : undefined,
      q: qparams.q ? String(qparams.q) : undefined,
      mineUserId: qparams.mine === 'true' ? req.user!.id : undefined,
      limit: Math.min(Number(qparams.limit) || 500, 1000),
    })
    return {
      ...res,
      canManagerApprove: canManagerApproveWebsite(req.user),
      canOwnerApprove: canOwnerApproveWebsite(req.user),
      publicListingsUrl: '/api/public/website/listings',
    }
  })

  /** Upload a fresh Bayut Listing Insights .xlsx workbook and sync all Sale/Rental rows into SWK OS. */
  app.post('/api/website/import-bayut-xlsx', { config: { rateLimit: { max: 12, timeWindow: '5 minutes' } } }, async (req) => {
    requireStaff(req)
    let buf: Buffer | null = null
    if (req.isMultipart()) {
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          const chunks: Buffer[] = []
          for await (const ch of part.file) chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch))
          buf = Buffer.concat(chunks)
          break
        }
      }
    } else if (req.body && typeof (req.body as any).base64 === 'string') {
      buf = Buffer.from(String((req.body as any).base64), 'base64')
    }
    if (!buf || buf.length < 100) throw bad('Upload a valid Bayut Listing Insights .xlsx file.')
    return importBayutWorkbookBuffer(buf, req.ctx)
  })

  /** Upload 1 or more property photos (multipart) and return public URLs ready for listing galleries. */
  app.post('/api/website/upload-listing-photo', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    if (!req.isMultipart()) throw bad('Expected multipart image upload')
    const outDir = path.join(dirs.uploads, 'listing-media')
    fs.mkdirSync(outDir, { recursive: true })
    const urls: string[] = []
    const allowed = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif'])
    for await (const part of req.parts()) {
      if (part.type !== 'file') continue
      const ext = path.extname(part.filename || 'photo.jpg').slice(1).toLowerCase() || 'jpg'
      if (!allowed.has(ext)) {
        part.file.resume()
        throw bad(`Unsupported photo type .${ext}. Use JPG, PNG, or WEBP.`)
      }
      const chunks: Buffer[] = []
      let total = 0
      for await (const ch of part.file) {
        const b = Buffer.isBuffer(ch) ? ch : Buffer.from(ch)
        total += b.length
        if (total > 15 * 1024 * 1024) throw bad('Photo exceeds 15 MB limit')
        chunks.push(b)
      }
      const fname = `${crypto.randomBytes(12).toString('hex')}.${ext}`
      fs.writeFileSync(path.join(outDir, fname), Buffer.concat(chunks))
      urls.push(`/api/public/listing-media/${fname}`)
    }
    if (!urls.length) throw bad('Select at least one image file to upload')
    return { ok: true, urls }
  })

  /** Simple 1-step All-Department Inventory Quick-Add (Off-Plan, Secondary, Leasing) for any staff member. */
  app.post('/api/website/quick-inventory', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    const b = z.object({
      department: z.enum(['Off-Plan', 'Secondary', 'Leasing']),
      property_type: z.string().trim().min(1).max(60),
      title: z.string().trim().max(200).default(''),
      community: z.string().trim().max(120).default(''),
      developer: z.string().trim().max(140).optional(),
      project_id: z.coerce.number().int().positive().optional(),
      unit_no: z.string().trim().max(80).optional(),
      building: z.string().trim().max(120).optional(),
      emirate: z.string().trim().max(60).optional(),
      bedrooms: z.coerce.number().int().min(0).max(30).optional(),
      bathrooms: z.coerce.number().int().min(0).max(30).optional(),
      size_sqft: z.coerce.number().min(0).max(10_000_000).optional(),
      price: z.coerce.number().min(0).max(5_000_000_000),
      rent_frequency: z.enum(['Year', 'Month', 'Week', 'Day']).optional(),
      payment_plan: z.string().trim().max(120).optional(),
      handover: z.string().trim().max(80).optional(),
      permit_no: z.string().trim().max(40).optional(),
      permit_expiry: isoDay.optional(),
      permit_verified: z.boolean().optional(),
      portal_ref: z.string().trim().max(80).optional(),
      bayut_listing_id: z.string().trim().max(40).optional(),
      listing_url: z.string().trim().max(400).optional(),
      description: z.string().trim().max(4000).optional(),
      photos: z.array(z.string().trim().max(500)).max(20).optional(),
      followup_date: z.string().trim().max(20).optional(),
      followup_notes: z.string().trim().max(2000).optional(),
      submit_for_website: z.boolean().optional(),
    }).refine(v => v.project_id || (v.title.length >= 3 && v.community.length >= 2), 'Enter a title and the community').parse(req.body ?? {})
    cmsCache.delete(liveScope())
    return createQuickInventory(b, req.ctx)
  })

  /** Submit 1 or more Bayut / OS listings to the 2-gate Website Approval Queue (Haseeb -> Owner). */
  app.post('/api/website/approvals/submit', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    const b = z.object({
      listing_ids: z.array(z.coerce.number().int().positive()).min(1).max(50),
    }).parse(req.body ?? {})
    return submitListingsForWebsite(b.listing_ids, req.ctx)
  })

  /** Stage 1 Approval: Manager (Mohammad Haseeb), Admin, or Owner approves listing for Owner review. */
  app.post('/api/website/approvals/:id/manager-approve', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    const id = idOf((req.params as any).id)
    const b = z.object({ note: z.string().trim().max(500).optional() }).parse(req.body ?? {})
    return managerApproveWebsiteListing(id, req.ctx, b.note)
  })

  /** Stage 2 Final Approval: Owner (Shabib Siraj) approves & publishes listing live on swkpropertiesuae.com. */
  app.post('/api/website/approvals/:id/owner-approve', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    const id = idOf((req.params as any).id)
    const b = z.object({
      hot_offer: z.boolean().optional(),
      badge: z.string().trim().max(60).nullable().optional(),
      note: z.string().trim().max(500).optional(),
      deploy_now: z.boolean().optional(),
      permit_verified: z.boolean().optional(),
    }).parse(req.body ?? {})
    cmsCache.delete(liveScope())
    return ownerApproveWebsiteListing(id, req.ctx, {
      hotOffer: b.hot_offer,
      badge: b.badge,
      note: b.note,
      deployNow: b.deploy_now,
      permitVerified: b.permit_verified,
    })
  })

  /** Reject / return a website submission with revision reason. */
  app.post('/api/website/approvals/:id/reject', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    const id = idOf((req.params as any).id)
    const b = z.object({ reason: z.string().trim().min(2).max(500) }).parse(req.body ?? {})
    return rejectWebsiteListing(id, b.reason, req.ctx)
  })

  /** Update photos gallery on a portal listing (and live-syncs to website if already published). */
  app.post('/api/website/portal-listings/:id/photos', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    const id = idOf((req.params as any).id)
    const b = z.object({ photos: z.array(z.string().trim().min(1).max(600)).min(1).max(25) }).parse(req.body ?? {})
    cmsCache.delete(liveScope())
    return updateListingPhotos(id, b.photos, req.ctx)
  })

  /** Log follow-up date & notes on any portal / inventory listing. */
  app.post('/api/website/portal-listings/:id/followup', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    const id = idOf((req.params as any).id)
    const b = z.object({
      followup_date: z.string().trim().max(20).nullable().optional(),
      note: z.string().trim().min(1).max(1500),
    }).parse(req.body ?? {})
    return updateListingFollowup(id, b.followup_date ?? null, b.note, req.ctx)
  })
}
