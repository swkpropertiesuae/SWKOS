import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { need } from './helpers'
import {
  buildWebsiteExport,
  deployWebsite,
  getWebsiteSiteUpdates,
  lastWebsiteDeploy,
  saveWebsiteSiteUpdates,
  websiteDeployConfig,
} from '../website'
import { bad } from '../util'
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

/** Website inventory, promotions, live site updates and deploy. Module 'website' is held only by '*' roles: Owner and Admin. */
export default async function (app: FastifyInstance) {
  app.get('/api/website/status', async (req) => {
    need(req, 'website', 'view')
    const { listings, promotions, siteUpdates, problems } = buildWebsiteExport()
    return {
      config: websiteDeployConfig(),
      last: lastWebsiteDeploy(),
      published: listings.length,
      hot: promotions.filter(p => String(p.id).startsWith('hot-')).length,
      promotions: promotions.length,
      siteUpdates,
      zeroShabibGuard: true,
      problems,
    }
  })

  app.get('/api/website/site-updates', async (req) => {
    need(req, 'website', 'view')
    return getWebsiteSiteUpdates()
  })

  app.put('/api/website/site-updates', async (req) => {
    need(req, 'website', 'edit')
    const parsed = siteUpdatesPatchSchema.parse(req.body ?? {})
    const href = await validateSiteCtaHref(parsed.hero_offer_cta_href)
    const patch = href !== undefined ? { ...parsed, hero_offer_cta_href: href } : parsed
    assertZeroShabibPublicPayload(patch, 'Website Site Updates')
    cmsCache.delete(liveScope())
    return saveWebsiteSiteUpdates(patch)
  })

  app.get('/api/website/export.json', async (req, reply) => {
    need(req, 'website', 'export')
    const { listings, promotions, siteUpdates, publicTeam } = buildWebsiteExport()
    assertZeroShabibPublicPayload({ listings, promotions, siteUpdates, publicTeam }, 'Website Export JSON')
    reply.header('Content-Disposition', 'attachment; filename="swk-website-data.json"')
    return { listings, promotions, siteUpdates, team: publicTeam }
  })

  app.post('/api/website/deploy', { config: { rateLimit: { max: 6, timeWindow: '10 minutes' } } }, async (req) => {
    need(req, 'website', 'edit')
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
    const { listings, promotions, siteUpdates, publicTeam } = buildWebsiteExport()
    const payload = {
      company: 'SWK Properties LLC',
      orn: '51517',
      updatedAt: siteUpdates.updated_at,
      siteUpdates,
      promotions,
      featuredListings: listings.slice(0, 24),
      teamCount: publicTeam.length,
    }
    assertZeroShabibPublicPayload(payload, 'Public Website CMS')
    cmsCache.set(scope, { payload, expiresAt: Date.now() + CMS_CACHE_TTL_MS })
    reply.header('cache-control', 'public, max-age=60, s-maxage=120')
    return payload
  })
}
