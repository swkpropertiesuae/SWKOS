import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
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
  websiteDeployConfig,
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
      tokenSet: websiteDeployConfig().tokenSet,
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
    return { ok: true, config: websiteDeployConfig() }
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
    return {
      ...websiteListingStatusForRecord(entity, idOf(id)),
      canPublish: canPublishToWebsite(req.user),
    }
  })

  app.post('/api/website/publish-record', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    requirePublisher(req)
    const b = z.object({
      entity: z.enum(['properties', 'units']),
      record_id: z.number().int().positive(),
      hot_offer: z.boolean().optional(),
      badge: z.string().max(60).nullable().optional(),
      deploy_now: z.boolean().optional(),
    }).parse(req.body ?? {})
    cmsCache.delete(liveScope())
    return publishOsRecordToWebsite({
      entity: b.entity,
      recordId: b.record_id,
      hotOffer: b.hot_offer,
      badge: b.badge,
      deployNow: b.deploy_now,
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
    const { listings, promotions, siteUpdates, publicTeam, websiteTeam, problems } = buildWebsiteExport()
    return {
      config: websiteDeployConfig(),
      publishers: getWebsitePublisherConfig(),
      canManage: canManageWebsiteAccess(req.user),
      last: lastWebsiteDeploy(),
      lastPull: lastWebsitePull(),
      published: listings.length,
      hot: promotions.filter(p => String(p.id).startsWith('hot-')).length,
      promotions: promotions.length,
      teamCount: websiteTeam.length,
      team: publicTeam,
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
      repo: websiteDeployConfig().repo,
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
}
