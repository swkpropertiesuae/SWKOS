/**
 * Universal Off-Plan Deal Room & Promoter Showcase API (`/api/public/promo/:slug`)
 *
 * Serves every active off-plan project in SWK OS — flagship launches (KYOMI by ANAX,
 * The Arts District by Binghatti, V-Suites, The Hudson, Zoya, Acube, Imtiaz, Reef,
 * Tiger, Wasl), all 202+ UAE catalog / DLD trending projects, and any staff-created
 * off-plan property (`/p/os-<id>`) — with strict SWK Properties LLC zero-leak governance.
 *
 * Zero owner PII, zero tenant PII, zero internal CRM notes, zero developer direct contacts,
 * and zero raw `/api/files/*` PDFs ever leave the OS through these endpoints.
 */
import type { FastifyInstance } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { q, tableExists } from '../db'
import { config } from '../config'
import { bad, fromCents, HttpError, nowIso } from '../util'
import { need } from './helpers'
import { ingestLead } from './integrations'
import { notify } from '../notify'
import { normalizeMediaList } from '../../shared/media'
import { offPlanShare, openOffPlan, publicOffPlan, publicPhotos } from '../domain/launch-pages'
import { sharePhoto, websitePhoto } from '../website'
import { UAE_PROJECTS_BY_SLUG } from '../../shared/uae-catalog/projects'
import { LAUNCH_PAGES, launchUrl, projectPageUrl, type LaunchPage } from '../../shared/uae-catalog/launch-pages'
import { TRENDING, plannedHandover, quarterOf, type TrendingProject } from '../../shared/uae-catalog/trending'
import { clientContact, ourContactOnly } from '../../shared/client-contact'
import { SWK_COMPANY_ADDRESS, SWK_TRADE_LICENSE, SWK_RERA_ORN } from '../../shared/corporate-footer'
import {
  DLD_MEDIAN_DISCLOSURE,
  SWK_BRAND_2026,
  normalizeShowcaseSlug,
  type LegacyPromoTypology,
  type PricingSource,
  type PromoShowcasePayload,
  type ShowcaseAmenityGroup,
  type ShowcaseDestination,
  type ShowcaseMilestone,
  type ShowcaseUnit,
  type ShowcaseUnitCategory,
} from '../../shared/offplan-showcase'
import { pickProjectMoodEmoji } from '../../shared/whatsapp-offplan-message'
import { signShowcaseRef, verifyShowcaseRef } from '../lib/showcase-ref'
import {
  ARTS_DISTRICT_DLD_PROOF,
  ARTS_DISTRICT_DRIVE_TIMES,
  ARTS_DISTRICT_TYPOLOGIES,
  findShowcaseProfile,
  type FlagshipShowcaseProfile,
} from '../domain/showcase-profiles'
import {
  buildCatalogBrochurePdf,
  buildCatalogDeckPptx,
  buildPaymentPlanPdf,
} from '../domain/catalog-kit'

export type PromoTypology = LegacyPromoTypology

const TRENDING_BY_SLUG = new Map<string, TrendingProject>(TRENDING.map(t => [t.slug, t]))
const TRENDING_BY_CAT = new Map<string, TrendingProject>(TRENDING.filter(t => t.cat).map(t => [t.cat!, t]))
const LAUNCH_BY_SLUG = new Map<string, LaunchPage>(LAUNCH_PAGES.map(l => [l.slug, l]))

const ACTIVE_PROP_FILTER = `deleted_at IS NULL AND COALESCE(active, 1) = 1 AND COALESCE(status, 'Available') NOT IN ('Sold', 'Rented', 'Withdrawn', 'Archived', 'Cancelled')`

function findPublicAssetPath(
  relUrl: string | null | undefined,
  opts?: { launchesOnly?: boolean; ext?: '.pdf' | '.pptx' },
): string | null {
  if (!relUrl || typeof relUrl !== 'string') return null
  if (relUrl.includes('..') || relUrl.includes('\\') || relUrl.includes('\0') || /[?#]/.test(relUrl)) return null
  const requiredPrefix = opts?.launchesOnly ? '/media/launches/' : '/media/'
  if (!relUrl.startsWith(requiredPrefix)) return null
  if (opts?.ext && !relUrl.toLowerCase().endsWith(opts.ext)) return null

  const clean = relUrl.replace(/^\/+/, '')
  for (const base of [path.resolve('dist/web'), path.resolve('public')]) {
    const allowedRoot = path.resolve(base, opts?.launchesOnly ? path.join('media', 'launches') : 'media')
    if (!fs.existsSync(allowedRoot)) continue
    const abs = path.resolve(base, clean)
    if (!abs.startsWith(allowedRoot + path.sep)) continue
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue
    try {
      const realRoot = fs.realpathSync(allowedRoot)
      const realAbs = fs.realpathSync(abs)
      if (realAbs.startsWith(realRoot + path.sep)) return realAbs
    } catch {
      continue
    }
  }
  return null
}

function publicAssetIfExists(relUrl: string): string | null {
  return findPublicAssetPath(relUrl) ? relUrl : null
}

/** Whitelist human advisor names for public `?by=` personalization so phones/emails/800-lines can never be injected. */
function sanitizeAdvisorName(raw: unknown): string | null {
  const s = String(raw ?? '')
    .replace(/[\r\n\t<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!s || s.length < 2 || s.length > 60) return null
  if (/\d|@|:\/\/|\+/.test(s)) return null
  if (!/^[\p{L}][\p{L}\s.'-]{1,59}$/u.test(s)) return null
  return s
}

function resolveActiveStaffNameByRef(refParam: unknown): string | null {
  if (!refParam) return null
  const uid = verifyShowcaseRef(refParam)
  if (!uid) return null
  const name = q.val<string>(
    `SELECT name FROM users WHERE id = ? AND deleted_at IS NULL AND COALESCE(active, 1) = 1 AND party_id IS NULL`,
    uid,
  )
  return sanitizeAdvisorName(name)
}

function registrationFeeForEmirate(emirate: string): { pct: number; note: string } {
  const em = String(emirate || 'Dubai').trim()
  if (/abu\s*dhabi/i.test(em)) {
    return { pct: 2, note: '2% Abu Dhabi Municipality (ADM) registration fee applies.' }
  }
  if (/dubai/i.test(em)) {
    return { pct: 4, note: '4% DLD Oqood registration fee applies per Dubai Land Department regulations.' }
  }
  return { pct: 4, note: `Applicable ${em} Land Department registration fee applies (confirm exact tier on SPA).` }
}

function isVerifiedSwkLaunchAssetUrl(raw: unknown, ext: '.pdf' | '.pptx'): boolean {
  if (typeof raw !== 'string') return false
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && u.hostname === 'projects.swk.properties' && u.pathname.toLowerCase().endsWith(ext)
  } catch {
    return false
  }
}

function trustedPublicOrigin(fallbackOrigin?: string): string {
  const configured = String(config.baseUrl || process.env.APP_PUBLIC_URL || '').trim().replace(/\/+$/, '')
  if (configured && /^https?:\/\//i.test(configured)) return configured
  if (!config.isProd && fallbackOrigin && /^https?:\/\//i.test(fallbackOrigin)) {
    return fallbackOrigin.trim().replace(/\/+$/, '')
  }
  return 'https://os.swk.properties'
}

export interface ResolvedPromoProject {
  prop: Record<string, any>
  spec: ReturnType<typeof UAE_PROJECTS_BY_SLUG.get> | undefined
  profile: FlagshipShowcaseProfile | null
  trending: TrendingProject | null
  launchPage: LaunchPage | null
  slug: string
  promoterName: string
  contact: ReturnType<typeof clientContact>
}

export function resolvePromoProjectBySlug(rawSlug: string): ResolvedPromoProject | null {
  const slug = String(rawSlug || '').trim().toLowerCase()
  if (!slug || slug.length > 100 || !/^[a-z0-9-]+$/.test(slug)) return null

  let prop: any = null
  let canonicalSlug = slug

  // 1. Direct `os-<id>` lookup for any active off-plan property in SWK OS
  const osMatch = /^os-(\d{1,9})$/.exec(slug)
  if (osMatch) {
    prop = q.get<any>(
      `SELECT * FROM properties WHERE id = ? AND (is_off_plan = 1 OR lower(COALESCE(status, '')) = 'off-plan') AND ${ACTIVE_PROP_FILTER} LIMIT 1`,
      Number(osMatch[1]),
    )
  }

  let profile = findShowcaseProfile(slug)
  let spec = UAE_PROJECTS_BY_SLUG.get(slug)
  let launchPage = LAUNCH_BY_SLUG.get(slug) || null
  let trending = TRENDING_BY_SLUG.get(slug) || TRENDING_BY_CAT.get(slug) || null

  if (!prop && profile) {
    canonicalSlug = profile.slug
    prop = q.get<any>(
      `SELECT * FROM properties WHERE ${ACTIVE_PROP_FILTER} AND (lower(title) = ? OR notes LIKE ? OR notes LIKE ?) ORDER BY id DESC LIMIT 1`,
      profile.title.toLowerCase(),
      `%ShowcaseSlug: ${profile.slug}.%`,
      `%Slug: ${profile.slug}.%`,
    )
  }

  if (!prop && spec) {
    prop = q.get<any>(
      `SELECT * FROM properties WHERE ${ACTIVE_PROP_FILTER} AND (lower(title) = ? OR notes LIKE ?) ORDER BY id DESC LIMIT 1`,
      spec.title.toLowerCase(),
      `%Slug: ${spec.slug}.%`,
    )
  }

  if (!prop && (trending || launchPage)) {
    const lpSlug = (trending || launchPage)!.slug
    const settingId =
      Number(q.val(`SELECT value FROM settings WHERE key = ?`, `launch-page:${lpSlug}`) || 0) ||
      Number(q.val(`SELECT value FROM settings WHERE key = ?`, `trending:${lpSlug}`) || 0)
    if (settingId > 0) {
      prop = q.get<any>(`SELECT * FROM properties WHERE id = ? AND ${ACTIVE_PROP_FILTER} LIMIT 1`, settingId)
    }
    if (!prop && launchPage) {
      prop = q.get<any>(
        `SELECT * FROM properties WHERE ${ACTIVE_PROP_FILTER} AND (project_page_url = ? OR lower(title) = ?) ORDER BY id DESC LIMIT 1`,
        launchUrl(launchPage.slug),
        launchPage.title.toLowerCase(),
      )
    }
  }

  if (!prop) {
    const titleGuess = slug.replace(/-/g, ' ')
    prop = q.get<any>(
      `SELECT * FROM properties WHERE ${ACTIVE_PROP_FILTER} AND lower(title) = ? ORDER BY id DESC LIMIT 1`,
      titleGuess,
    )
  }

  if (!prop && !osMatch) {
    // Fallback: match normalized title/project_name across active off-plan properties
    const rows = q.all<{ id: number; title: string; project_name: string | null }>(
      `SELECT id, title, project_name FROM properties WHERE is_off_plan = 1 AND ${ACTIVE_PROP_FILTER}`,
    )
    const match = rows.find(
      r => normalizeShowcaseSlug(r.title) === slug || (r.project_name && normalizeShowcaseSlug(r.project_name) === slug),
    )
    if (match) {
      prop = q.get<any>(`SELECT * FROM properties WHERE id = ? LIMIT 1`, match.id)
    }
  }

  if (!prop) return null

  // For non-off-plan properties, preserve explicit promoter_name opt-in gate;
  // for off-plan projects (`is_off_plan = 1`), EVERY active launch resolves universally!
  const explicitPromoter = String(prop.promoter_name || '').trim()
  if (Number(prop.is_off_plan) !== 1 && !explicitPromoter) return null

  // Cross-enrich if resolved via `os-<id>` or title fallback
  if (!profile) {
    const marker = /ShowcaseSlug:\s*([a-z0-9-]+)\./i.exec(String(prop.notes || ''))?.[1]
    profile = (marker && findShowcaseProfile(marker)) || findShowcaseProfile(prop.title) || null
  }
  if (!launchPage && prop.project_page_url) {
    const lpSlug = String(prop.project_page_url).replace(/^https?:\/\/projects\.swk\.properties\//i, '').replace(/\/.*$/, '')
    launchPage = LAUNCH_BY_SLUG.get(lpSlug) || null
  }
  if (!trending && launchPage) trending = TRENDING_BY_SLUG.get(launchPage.slug) || null
  if (!spec && trending?.cat) spec = UAE_PROJECTS_BY_SLUG.get(trending.cat)
  if (!spec) {
    const catMarker = /Slug:\s*([a-z0-9-]+)\./i.exec(String(prop.notes || ''))?.[1]
    if (catMarker) spec = UAE_PROJECTS_BY_SLUG.get(catMarker)
  }

  const promoterName = explicitPromoter || 'SWK Properties'
  return {
    prop,
    spec,
    profile,
    trending,
    launchPage,
    slug: osMatch ? slug : (profile?.slug || canonicalSlug),
    promoterName,
    contact: clientContact(promoterName),
  }
}

function bedCategory(raw: string): ShowcaseUnitCategory {
  const s = raw.toLowerCase()
  if (/studio/.test(s)) return 'studio'
  if (/penthouse|\bph\b/.test(s)) return 'ph'
  if (/retail|shop/.test(s)) return 'retail'
  if (/office/.test(s)) return 'office'
  if (/villa|townhouse|mansion/.test(s)) return 'villa'
  if (/\b1\b|1\s*bed|1\s*br|1\s*bhk|one/.test(s)) return '1'
  if (/\b2\b|2\s*bed|2\s*br|2\s*bhk|two/.test(s)) return '2'
  return '3+'
}

function parsePaymentSplitMilestones(planText: string, handover: string): ShowcaseMilestone[] {
  const m = /(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{1,2}))?/.exec(planText || '')
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    const c = m[3] ? Number(m[3]) : 0
    if (c > 0 && a + b + c === 100) {
      const book = Math.min(20, a)
      const mid = a - book
      const out: ShowcaseMilestone[] = [{ pct: book, label: 'On Booking (+ 4% DLD)', timing: 'Immediate Reservation', phase: 'book' }]
      if (mid > 0) out.push({ pct: mid, label: 'During Construction', timing: `Up to ${handover}`, phase: 'mid' })
      out.push({ pct: b, label: 'On Key Handover', timing: handover, phase: 'hand' })
      out.push({ pct: c, label: 'Post-Handover Instalments', timing: 'After Completion', phase: 'after' })
      return out
    }
    if (a + b === 100 && a > 0 && b > 0) {
      const book = Math.min(20, Math.max(10, Math.round(a / 3 / 5) * 5))
      const mid = Math.max(0, a - book)
      const out: ShowcaseMilestone[] = [{ pct: book, label: 'On Booking (+ 4% DLD)', timing: 'Immediate Reservation', phase: 'book' }]
      if (mid > 0) out.push({ pct: mid, label: 'During Construction', timing: `To ${handover}`, phase: 'mid' })
      out.push({ pct: b, label: 'On Completion & Handover', timing: handover, phase: 'hand' })
      return out
    }
  }
  return [
    { pct: 20, label: 'On Booking & Reservation (+ 4% DLD)', timing: 'Immediate', phase: 'book' },
    { pct: 40, label: 'During Construction', timing: `Up to ${handover}`, phase: 'mid' },
    { pct: 40, label: 'On Completion & Handover', timing: handover, phase: 'hand' },
  ]
}

function buildShowcasePayload(
  hit: ResolvedPromoProject,
  origin: string,
  byParam?: string | null,
  refParam?: string | null,
): PromoShowcasePayload {
  const { prop, spec, profile, trending, launchPage, slug } = hit
  const isArts = slug === 'the-arts-district-by-binghatti'

  const cleanBy = resolveActiveStaffNameByRef(refParam) || sanitizeAdvisorName(byParam)
  const effectiveContact = cleanBy ? clientContact(cleanBy) : hit.contact

  const devName =
    profile?.developerName ||
    (prop.developer_ref && q.val<string>(`SELECT name FROM developers WHERE id = ?`, prop.developer_ref)) ||
    (typeof prop.developer_id === 'string' && isNaN(Number(prop.developer_id)) ? prop.developer_id : null) ||
    trending?.devName ||
    'SWK Partner Developer'

  const commName =
    profile?.community ||
    (prop.community_ref && q.val<string>(`SELECT name FROM communities WHERE id = ?`, prop.community_ref)) ||
    trending?.area ||
    prop.community_id ||
    prop.sub_community ||
    'Dubai'

  const emirate = profile?.emirate || prop.emirate || 'Dubai'

  // Safe photos: rewrite any `/api/files/*` to public `/api/public/promo/:slug/photo/:n` (sliced to 12 matching publicPhotos)
  const rawMedia = normalizeMediaList(prop.media)
  const rawPhotos = rawMedia
    .filter(m => m.kind === 'photo')
    .sort((a, b) => Number(!!b.is_cover) - Number(!!a.is_cover) || a.order - b.order)
    .slice(0, 12)

  let photos = rawPhotos.map((m, idx) => ({
    url: m.url.startsWith('/api/files/') ? `/api/public/promo/${slug}/photo/${idx}` : m.url,
    title: m.title || `${prop.title} — Render ${idx + 1}`,
    category: m.category || (idx === 0 ? 'Exterior' : '3D Render'),
  }))
  if (!photos.length && profile?.photos.length) {
    photos = profile.photos.slice()
  }
  if (!photos.length && launchPage && launchPage.pics > 0) {
    photos = Array.from({ length: Math.min(launchPage.pics, 12) }, (_, i) => ({
      url: launchUrl(launchPage.slug, `p${String(i + 1).padStart(2, '0')}.jpg`),
      title: `${prop.title} — Visual ${i + 1}`,
      category: i === 0 ? 'Exterior' : '3D Render',
    }))
  }
  if (!photos.length) {
    photos = [{ url: '/media/communities/dubai-hills-estate.webp', title: `${prop.title} — Dubai Overview`, category: 'Exterior' }]
  }

  let floorPlans = rawMedia
    .filter(m => m.kind === 'floorplan' && !m.url.startsWith('/api/files/'))
    .map(m => ({ url: m.url, title: m.title || 'Official Floor Plan', category: m.category || 'Floor Plan' }))
  if (!floorPlans.length && profile?.floorPlans.length) {
    floorPlans = profile.floorPlans.slice()
  }
  if (!floorPlans.length && launchPage?.homes.length) {
    floorPlans = launchPage.homes.map(([k, name]) => ({
      url: launchUrl(launchPage.slug, `home-${k}.webp`),
      title: `${name} — Floor Plan`,
      category: name,
    }))
  }

  const handover =
    profile?.handover ||
    prop.handover_quarter ||
    (trending && plannedHandover(trending) ? quarterOf(plannedHandover(trending)!) : null) ||
    (prop.completion_year ? `Q4 ${prop.completion_year}` : 'TBC')

  // Unit catalog + Pricing source hierarchy
  let pricingSource: PricingSource = 'on_request'
  let pricingDisclosure: string | null = null
  let unitCatalog: ShowcaseUnit[] = []

  if (profile && profile.units.length > 0) {
    pricingSource = 'developer_launch'
    unitCatalog = profile.units
  } else {
    // Check live OS child units
    const childUnits = tableExists('units')
      ? q.all<any>(
          `SELECT * FROM units WHERE property_id = ? AND deleted_at IS NULL AND COALESCE(status, 'Available') NOT IN ('Sold', 'Rented', 'Archived') AND sale_price > 0 ORDER BY sale_price ASC LIMIT 40`,
          prop.id,
        )
      : []

    if (childUnits.length > 0) {
      pricingSource = 'os_inventory'
      unitCatalog = childUnits.map((u, idx) => {
        const priceAed = Math.round(fromCents(u.sale_price))
        const area = Number(u.area_sqft || 0) || null
        const label = u.unit_no ? `${u.bedrooms ? `${u.bedrooms}BR ` : ''}${u.unit_type || 'Unit'} #${u.unit_no}` : `${u.unit_type || 'Residence'} #${idx + 1}`
        return {
          id: `os-unit-${u.id}`,
          category: bedCategory(`${u.bedrooms ?? ''} ${u.unit_type || ''}`),
          title: label,
          subtitle: [u.view, u.floor ? `Floor ${u.floor}` : ''].filter(Boolean).join(' · ') || 'Available Inventory Unit',
          view: u.view || null,
          levels: u.floor ? `Floor ${u.floor}` : null,
          areaMinSqft: area,
          areaMaxSqft: area,
          priceAed,
          pricePerSqft: area && priceAed ? Math.round(priceAed / area) : null,
          features: ['Live OS Inventory', 'Freehold Title', '0% Buyer Commission'],
          floorPlans: floorPlans.slice(0, 1).map(fp => ({ url: fp.url, label: fp.title })),
        }
      })
    } else if (trending && trending.prices.length > 0 && !launchPage?.start) {
      // Option A: DLD Registered Median synthesis!
      pricingSource = 'dld_median'
      pricingDisclosure = DLD_MEDIAN_DISCLOSURE
      const homesByKey = new Map<string, string>(
        (launchPage?.homes || []).map(([k, name]) => [bedCategory(name), launchUrl(launchPage!.slug, `home-${k}.webp`)]),
      )
      unitCatalog = trending.prices.map((tp, idx) => {
        const cat = bedCategory(tp.unit)
        const fpUrl = homesByKey.get(cat) || floorPlans[idx % Math.max(1, floorPlans.length)]?.url || null
        return {
          id: `dld-${slug}-${idx + 1}`,
          category: cat,
          title: tp.unit,
          subtitle: `DLD Registered Median · ${tp.sales.toLocaleString('en-US')} sales (12m)`,
          areaMinSqft: tp.sqft ? Math.round(tp.sqft) : null,
          areaMaxSqft: tp.sqft ? Math.round(tp.sqft) : null,
          priceAed: Math.round(tp.price),
          pricePerSqft: tp.psf ? Math.round(tp.psf) : null,
          salesCount12m: tp.sales,
          priceBasisLabel: 'DLD Registered Median',
          features: [
            `${tp.sales.toLocaleString('en-US')} DLD Sales (12m)`,
            tp.psf ? `AED ${Math.round(tp.psf).toLocaleString('en-US')} / sq ft median` : 'Verified DLD Registry',
            'Confirm Today’s Developer Price',
          ],
          floorPlans: fpUrl ? [{ url: fpUrl, label: `${tp.unit} — Typical Layout`, areaSqft: tp.sqft ? Math.round(tp.sqft) : null }] : [],
        }
      })
    } else if (launchPage?.start || fromCents(prop.price) > 0) {
      const basePrice = Math.round(launchPage?.start || fromCents(prop.price))
      pricingSource = launchPage?.start ? 'developer_launch' : 'os_starting_price'
      if (trending && trending.prices.length > 0) {
        pricingDisclosure = `Launch starting from AED ${basePrice.toLocaleString('en-US')} · Unit breakdown guided by DLD Registered Medians — confirm today's developer price`
        unitCatalog = trending.prices.map((tp, idx) => ({
          id: `mix-${slug}-${idx + 1}`,
          category: bedCategory(tp.unit),
          title: tp.unit,
          subtitle: `DLD Registered Median · ${tp.sales.toLocaleString('en-US')} sales (12m)`,
          areaMinSqft: tp.sqft ? Math.round(tp.sqft) : null,
          areaMaxSqft: tp.sqft ? Math.round(tp.sqft) : null,
          priceAed: Math.round(tp.price),
          pricePerSqft: tp.psf ? Math.round(tp.psf) : null,
          salesCount12m: tp.sales,
          priceBasisLabel: 'DLD Registered Median',
          features: ['Freehold Ownership', '0% Buyer Commission', 'Confirm Today’s Developer Price'],
          floorPlans: floorPlans[idx] ? [{ url: floorPlans[idx]!.url, label: floorPlans[idx]!.title }] : [],
        }))
      } else {
        unitCatalog = [
          {
            id: `start-${slug}`,
            category: bedCategory(prop.unit_mix || prop.property_type || '1BR'),
            title: prop.unit_mix || prop.property_type || 'Featured Residence',
            subtitle: `${commName}, ${emirate} · Confirm Today’s Live Availability`,
            areaMinSqft: Number(prop.area_sqft) || null,
            areaMaxSqft: Number(prop.area_sqft) || null,
            priceAed: basePrice,
            features: ['Direct Developer Allocation', '0% Buyer Commission', 'Freehold Title'],
            floorPlans: floorPlans.slice(0, 1).map(fp => ({ url: fp.url, label: fp.title })),
          },
        ]
      }
    }
  }

  const pricedUnits = unitCatalog.map(u => u.priceAed).filter((n): n is number => typeof n === 'number' && n > 0)
  const fromPrice =
    profile?.fromPriceAed ??
    (launchPage?.start || Math.round(fromCents(prop.price)) || (pricedUnits.length ? Math.min(...pricedUnits) : null) || null)

  // Milestones
  const milestones: ShowcaseMilestone[] =
    profile?.milestones ||
    (launchPage?.plan.length
      ? launchPage.plan.map(([pct, words, phase]) => ({
          pct,
          label: words,
          timing: phase === 'hand' ? handover : undefined,
          phase: (['book', 'mid', 'hand', 'after'].includes(phase) ? phase : 'mid') as ShowcaseMilestone['phase'],
        }))
      : parsePaymentSplitMilestones(String(prop.payment_plan || prop.payment_plan_summary || '60/40'), handover))

  const paymentPlanLabel =
    profile?.paymentPlan ||
    prop.payment_plan ||
    (launchPage?.plan.length ? launchPage.plan.map(p => p[0]).join('/') : '60/40')

  // Amenities grouped
  const rawAmenities = String(prop.amenities || '')
    .split(/\r?\n|,/)
    .map(s => s.trim())
    .filter(Boolean)
  const amenityGroups: ShowcaseAmenityGroup[] =
    profile?.amenityGroups ||
    (rawAmenities.length
      ? [{ key: 'all', label: 'Project Amenities', image: photos[1]?.url || photos[0]?.url || null, items: rawAmenities }]
      : [
          {
            key: 'lifestyle',
            label: 'Signature Amenities',
            image: photos[0]?.url || null,
            items: ['Resort Swimming Pool', 'Modern Fitness Studio', 'Landscaped Gardens', 'Children’s Play Area', '24/7 Security & Covered Parking'],
          },
        ])

  // Destinations
  const destinations: ShowcaseDestination[] =
    profile?.destinations || [
      { name: 'Downtown Dubai & Burj Khalifa', mins: 18, note: 'Central business & retail' },
      { name: 'Dubai International Airport (DXB)', mins: 20, note: 'Direct expressway access' },
      { name: 'Dubai Marina & JBR Beach', mins: 22, note: 'Waterfront dining & leisure' },
      { name: 'DIFC Financial Centre', mins: 19, note: 'Financial & art district' },
    ]

  // DLD Proof cards
  const dldProof =
    profile?.dldProof ||
    (trending
      ? [
          { metric: trending.sales.toLocaleString('en-US'), label: 'DLD Off-Plan Sales (12m)', sub: 'Verified Dubai Land Department open register' },
          ...(trending.built != null ? [{ metric: `${Math.round(trending.built)}%`, label: 'DLD Construction Progress', sub: `Verified as of ${trending.builtAsOf}` }] : []),
          ...(trending.homes ? [{ metric: trending.homes.toLocaleString('en-US'), label: 'Total Registered Homes', sub: `${commName}, Dubai` }] : []),
          { metric: '0% Fee', label: 'Direct Developer Allocation', sub: `SWK Properties LLC · RERA ORN ${SWK_RERA_ORN}` },
        ]
      : [
          { metric: '0% Fee', label: 'Direct Primary Allocation', sub: `SWK Properties LLC · RERA ORN ${SWK_RERA_ORN}` },
          { metric: 'Escrow', label: 'DLD Protected Payments', sub: 'Remitted directly to regulated project escrow' },
          { metric: handover, label: 'Target Handover', sub: `${paymentPlanLabel} payment schedule` },
        ])

  // Videos: local static /media/launches/ OR projects.swk.properties film/reel
  const staticDir = `/media/launches/${slug}`
  const localFilm =
    (launchPage && !isArts ? launchUrl(launchPage.slug, 'film.mp4') : null) ||
    (profile?.videoUrl && findPublicAssetPath(profile.videoUrl, { launchesOnly: true }) ? profile.videoUrl : null) ||
    publicAssetIfExists(`${staticDir}/film.mp4`) ||
    (prop.video_url && String(prop.video_url).startsWith('/media/launches/') && findPublicAssetPath(prop.video_url, { launchesOnly: true }) ? prop.video_url : null) ||
    (launchPage ? launchUrl(launchPage.slug, 'film.mp4') : null) ||
    (prop.video_url && /^https:\/\/projects\.swk\.properties\/[^\r\n]+$/i.test(String(prop.video_url)) ? prop.video_url : null)

  const localReel =
    (launchPage?.reel && !isArts ? launchUrl(launchPage.slug, 'reel.mp4') : null) ||
    (profile?.reelUrl && findPublicAssetPath(profile.reelUrl, { launchesOnly: true }) ? profile.reelUrl : null) ||
    publicAssetIfExists(`${staticDir}/reel.mp4`) ||
    (launchPage?.reel ? launchUrl(launchPage.slug, 'reel.mp4') : null)

  // Public zero-leak collateral endpoints
  const brochureApiUrl = `/api/public/promo/${slug}/brochure.pdf`
  const paymentPlanApiUrl = `/api/public/promo/${slug}/payment-plan.pdf`
  const pptApiUrl = `/api/public/promo/${slug}/presentation.pptx`

  // Keep legacy Arts District direct static /media/ links on project.* while NEVER leaking raw /api/files/*
  const safeStaticMediaUrl = (raw: unknown, ext: '.pdf' | '.pptx') =>
    typeof raw === 'string' && findPublicAssetPath(raw, { launchesOnly: true, ext }) ? raw : null
  const projectBrochureUrl = isArts
    ? (safeStaticMediaUrl(prop.brochure_url, '.pdf') || profile?.brochureUrl || brochureApiUrl)
    : brochureApiUrl
  const projectPaymentUrl = isArts
    ? (safeStaticMediaUrl(prop.payment_plan_pdf_url, '.pdf') || profile?.paymentPlanPdfUrl || paymentPlanApiUrl)
    : paymentPlanApiUrl
  const projectPptUrl = isArts
    ? (safeStaticMediaUrl(prop.ppt_url, '.pptx') || profile?.pptUrl || pptApiUrl)
    : pptApiUrl

  const coords: [number, number] | null =
    profile?.mapCoords ||
    launchPage?.geo ||
    (prop.latitude && prop.longitude ? [Number(prop.latitude), Number(prop.longitude)] : null)

  const safeOrigin = trustedPublicOrigin(origin)
  // clients only get the page on projects.swk.properties; this address is for a project that has no page there
  const share = openOffPlan(Number(prop.id)) ? offPlanShare('properties', [Number(prop.id)], cleanBy) : null
  const shareUrl = share?.url ?? `${safeOrigin}/p/${slug}${cleanBy ? `?by=${encodeURIComponent(cleanBy)}` : ''}`

  const highlights =
    profile?.highlights ||
    (rawAmenities.length ? rawAmenities.slice(0, 8) : ['Resort Swimming Pool', 'Modern Fitness Club', '0% Buyer Commission', `${paymentPlanLabel} Plan`])

  const eoiTiers = profile?.eoi.tiers || [
    { label: 'Studio & 1 Bedroom', amount: 'AED 50,000 EOI' },
    { label: '2 Bedroom & Above', amount: 'AED 100,000 EOI' },
  ]

  const unitMixText =
    profile?.unitMix ||
    prop.unit_mix ||
    (unitCatalog.length ? [...new Set(unitCatalog.map(u => u.title.split(' — ')[0]!.split(' (')[0]!))].slice(0, 5).join(' | ') : 'Apartments')

  const whatsappMessage = share?.message ?? `${prop.title}\n🔗 ${shareUrl}\n\n${effectiveContact.name}, ${effectiveContact.phone}`

  const kpis = [
    {
      value: fromPrice ? `AED ${fromPrice >= 1_000_000 ? `${(fromPrice / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M` : `${Math.round(fromPrice / 1000)}K`}` : 'On Request',
      label: pricingSource === 'dld_median' ? 'DLD Median From' : 'Starting Price',
      sub: pricingSource === 'dld_median' ? 'Registered median' : '0% Buyer Fee',
    },
    { value: paymentPlanLabel, label: 'Payment Plan', sub: 'Escrow Protected' },
    { value: handover, label: 'Handover', sub: profile?.configuration || `${emirate} Freehold` },
  ]

  const regFee = registrationFeeForEmirate(emirate)
  const resolvedTourUrl =
    prop.virtual_tour_url ||
    profile?.tourUrl ||
    rawMedia.find(m => m.kind === 'tour3d' && m.url && !m.url.startsWith('/api/files/'))?.url ||
    null

  const payload: PromoShowcasePayload = {
    slug,
    theme: isArts ? 'binghatti-arts-district' : 'swk-executive-2026',
    brandAssets: isArts
      ? {
          logoWhite: publicAssetIfExists('/media/launches/the-arts-district-by-binghatti-logo-white.png'),
          logoBurgundy: publicAssetIfExists('/media/launches/the-arts-district-by-binghatti-logo-burgundy.png'),
          sunburstOrange: publicAssetIfExists('/media/launches/the-arts-district-by-binghatti-sunburst-orange.png'),
          sunburstGold: publicAssetIfExists('/media/launches/the-arts-district-by-binghatti-sunburst-gold.png'),
          desertSilkBg: publicAssetIfExists('/media/launches/the-arts-district-by-binghatti-desert-silk.jpg'),
        }
      : null,
    project: {
      id: Number(prop.id),
      reference: prop.property_no || `PRJ-${prop.id}`,
      title: prop.title,
      subtitle: profile?.tagline || prop.promo_headline || `${unitMixText} in ${commName}, ${emirate}`,
      developer: devName,
      community: commName,
      emirate,
      handover,
      paymentPlan: paymentPlanLabel,
      paymentPlanSummary: profile?.paymentPlanSummary || prop.payment_plan_summary || `${paymentPlanLabel} Flexible Plan · Handover ${handover}`,
      fromPrice,
      unitMix: unitMixText,
      roiPercent: Number(prop.roi_percent || profile?.roiPercent || spec?.expectedYieldPct || 8.0),
      tenure: prop.tenure || profile?.tenure || 'Freehold',
      furnishing: prop.furnishing || profile?.furnishing || 'Modern Turnkey Spec',
      promoBadge: profile?.statusBadge || prop.promo_badge || 'OFF-PLAN LAUNCH · 0% COMMISSION',
      promoHeadline: profile?.promoHeadline || prop.promo_headline || `${prop.title} · ${paymentPlanLabel} · ${handover}`,
      description: String(profile?.description || prop.description || `${prop.title} in ${commName}, ${emirate}.`),
      amenities: amenityGroups.flatMap(g => g.items),
      features: highlights,
      tourUrl: resolvedTourUrl,
      photos,
      floorPlans,
      videoUrl: localFilm,
      brochureUrl: projectBrochureUrl,
      paymentPlanPdfUrl: projectPaymentUrl,
      pptUrl: projectPptUrl,
    },
    typologies: isArts ? ARTS_DISTRICT_TYPOLOGIES : [],
    driveTimes: isArts
      ? ARTS_DISTRICT_DRIVE_TIMES
      : destinations.map(d => ({ mins: String(d.mins), place: d.name, note: d.note || d.category || '' })),
    dldProof,
    promoter: {
      name: effectiveContact.name,
      title: 'Private Client Advisory Desk · SWK Properties',
      phone: effectiveContact.phone,
      whatsappDigits: effectiveContact.whatsapp.replace(/\D/g, ''),
      whatsappUrl: effectiveContact.whatsapp,
      email: effectiveContact.email,
      location: 'Dubai, United Arab Emirates',
      reraOrn: SWK_RERA_ORN,
      detLicense: SWK_TRADE_LICENSE,
      address: SWK_COMPANY_ADDRESS,
    },
    showcase: {
      shortName: profile?.shortName || prop.project_name || prop.title,
      tagline: profile?.tagline || prop.promo_headline || `${unitMixText} in ${commName}, ${emirate}`,
      heroEmoji: profile?.heroEmoji || pickProjectMoodEmoji(`${prop.title} ${commName} ${prop.description || ''}`),
      configuration: profile?.configuration || null,
      totalUnitsLabel: profile?.totalUnitsLabel || (trending?.homes ? `${trending.homes.toLocaleString('en-US')} Registered Homes` : null),
      dldProjectNo: profile?.dldProjectNo || null,
      constructionPct: profile?.constructionPct ?? (trending?.built != null ? Math.round(trending.built) : null),
      statusBadge: profile?.statusBadge || prop.promo_badge || 'OFF-PLAN LAUNCH · PRIORITY ALLOCATION',
      pricingSource,
      pricingDisclosure,
      highlights,
      kpis,
      unitCatalog,
      amenityGroups,
      films: {
        launchUrl: localFilm,
        reelUrl: localReel,
        posterUrl: photos[0]?.url || '/media/communities/dubai-hills-estate.webp',
        reelPosterUrl: photos[1]?.url || photos[0]?.url || null,
        narrated: Boolean(localFilm && localFilm.startsWith('/media/launches/')),
        slides: photos.slice(0, 6).map(ph => ({ url: ph.url, caption: ph.title })),
      },
      paymentSchedule: {
        label: paymentPlanLabel,
        headline: profile?.paymentPlanSummary || prop.payment_plan_summary || `${paymentPlanLabel} structured schedule through ${handover}`,
        dldFeePct: profile?.dldFeePct ?? regFee.pct,
        adminFeeNote: profile?.adminFeeNote || regFee.note,
        milestones,
      },
      goldenVisaBundle: profile?.goldenVisaBundle || null,
      location: {
        area: `${commName}, ${emirate}`,
        summary: profile?.locationSummary || `${commName} offers strategic connectivity across ${emirate} with high rental demand and strong capital appreciation fundamentals.`,
        highlights: profile?.locationHighlights || highlights.slice(0, 4),
        mapCoords: coords,
        googleMapsUrl: coords ? `https://www.google.com/maps/search/?api=1&query=${coords[0]},${coords[1]}` : null,
        destinations,
      },
      eoi: profile?.eoi || {
        headline: 'Submit Your Expression of Interest',
        subtitle: 'Priority Allocation · Direct Developer Escrow · 0% Buyer Commission',
        tiers: eoiTiers,
        priorityNote: 'Pay 10% and secure priority floor & view selection via SWK Properties LLC.',
      },
      downloads: {
        brochurePdf: brochureApiUrl,
        paymentPlanPdf: paymentPlanApiUrl,
        presentationPptx: pptApiUrl,
        launchFilm: localFilm,
        verticalReel: localReel,
      },
      whatsappMessage,
      shareUrl,
      brand: {
        navy: SWK_BRAND_2026.navy,
        royalNavy: SWK_BRAND_2026.royalNavy,
        cerulean: SWK_BRAND_2026.cerulean,
        luminousSky: SWK_BRAND_2026.luminousSky,
        champagne: SWK_BRAND_2026.champagne,
        warmStone: SWK_BRAND_2026.warmStone,
      },
    },
  }

  return ourContactOnly(payload)
}

export function buildPromoOgMeta(slug: string, origin: string) {
  try {
    const hit = resolvePromoProjectBySlug(slug)
    if (!hit) return null
    const { prop, spec, profile, trending, launchPage, promoterName, contact } = hit
    const safeOrigin = trustedPublicOrigin(origin)
    const isArts = hit.slug === 'the-arts-district-by-binghatti'
    const advisorSuffix = promoterName && promoterName !== 'SWK Properties' ? ` with ${promoterName}` : ' — SWK Properties Dubai'
    const title = isArts
      ? `The Arts District by Binghatti — Exclusive Launch with ${promoterName}`
      : `${prop.title}${advisorSuffix}`

    const devStart = profile?.fromPriceAed || launchPage?.start || Math.round(fromCents(prop.price) || spec?.fromPrice || 0)
    const dldMedianMin = !devStart && trending?.prices.length ? Math.round(Math.min(...trending.prices.map(p => p.price))) : 0
    const priceSnippet =
      devStart > 0
        ? `From AED ${devStart.toLocaleString('en-US')}`
        : dldMedianMin > 0
          ? `DLD Median Guide From AED ${dldMedianMin.toLocaleString('en-US')}`
          : 'Live Off-Plan Launch'
    const description = isArts
      ? `EOI Now Open · Studios from AED 525,000 (AED 2,500/mo), 1BR from AED 850K, 2BR Corner from AED 1.30M on 60/40 Plan. Watch Official Film, explore 3D Floor Plans & reserve directly with ${promoterName} (${contact.phone}).`
      : `${priceSnippet} · ${profile?.paymentPlan || prop.payment_plan || 'Flexible'} Plan · Handover ${profile?.handover || prop.handover_quarter || 'Upcoming'} · Floor plans, film, brochure & payment calculator via SWK Properties (${contact.phone}).`

    const media = normalizeMediaList(prop.media)
    const firstPublicPhoto =
      (profile?.ogImage && publicAssetIfExists(profile.ogImage)) ||
      publicAssetIfExists(`/media/launches/${hit.slug}/og.jpg`) ||
      media.find(m => m.kind === 'photo' && !m.url.startsWith('/api/files/'))?.url ||
      (launchPage ? launchUrl(launchPage.slug, 'p01.jpg') : null) ||
      spec?.cover ||
      (publicPhotos(hit.prop).length > 0 ? `/api/public/promo/${hit.slug}/photo/0` : '/media/communities/dubai-hills-estate.webp')
    const image = firstPublicPhoto.startsWith('http') ? firstPublicPhoto : `${safeOrigin}${firstPublicPhoto}`
    return { title, description, image, url: `${safeOrigin}/p/${hit.slug}` }
  } catch {
    return null
  }
}

async function servePublicCollateral(
  hit: ResolvedPromoProject,
  kind: 'brochure' | 'payment-plan' | 'presentation',
  reply: any,
  advisorName?: string | null,
  refParam?: string | null,
) {
  const { prop, profile, launchPage, slug } = hit
  const meta = {
    brochure: {
      filename: 'brochure.pdf',
      ext: '.pdf' as const,
      mime: 'application/pdf',
      profileUrl: profile?.brochureUrl,
      propCol: prop.brochure_url,
      allowLaunchRedirect: Boolean(launchPage),
    },
    'payment-plan': {
      filename: 'payment-plan.pdf',
      ext: '.pdf' as const,
      mime: 'application/pdf',
      profileUrl: profile?.paymentPlanPdfUrl,
      propCol: prop.payment_plan_pdf_url,
      allowLaunchRedirect: Boolean(launchPage && launchPage.plan.length > 0),
    },
    presentation: {
      filename: 'presentation.pptx',
      ext: '.pptx' as const,
      mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      profileUrl: profile?.pptUrl,
      propCol: prop.ppt_url,
      allowLaunchRedirect: Boolean(launchPage),
    },
  }[kind]

  // 0. A project with a page: the paper of that page, so every place shows the same one
  if (meta.allowLaunchRedirect && launchPage && slug !== 'the-arts-district-by-binghatti') return reply.redirect(launchUrl(launchPage.slug, meta.filename))

  // 1. Static pre-built SWK file strictly inside /media/launches/ with expected extension (NEVER raw /api/files/* or path traversal)
  const staticCandidates = [
    meta.profileUrl,
    typeof meta.propCol === 'string' && meta.propCol.startsWith('/media/launches/') ? meta.propCol : null,
    `/media/launches/${slug}/${meta.filename}`,
  ]
  for (const cand of staticCandidates) {
    const abs = findPublicAssetPath(cand, { launchesOnly: true, ext: meta.ext })
    if (abs) {
      const buf = fs.readFileSync(abs)
      return reply
        .header('content-type', meta.mime)
        .header('content-disposition', `inline; filename="${slug}-${meta.filename}"`)
        .header('cache-control', 'public, max-age=3600')
        .header('cross-origin-resource-policy', 'cross-origin')
        .send(buf)
    }
  }

  // 2. Verified projects.swk.properties URL (only when file is known to exist there)
  if (meta.allowLaunchRedirect && launchPage) {
    return reply.redirect(launchUrl(launchPage.slug, meta.filename))
  }
  if (isVerifiedSwkLaunchAssetUrl(meta.propCol, meta.ext)) {
    return reply.redirect(String(meta.propCol))
  }

  // 3. On-demand zero-leak SWK-branded generation via catalog-kit.ts (advisor name strictly verified or whitelisted)
  const verifiedStaff = resolveActiveStaffNameByRef(refParam)
  const safeBy = verifiedStaff || sanitizeAdvisorName(advisorName)
  const who = safeBy || (hit.promoterName !== 'SWK Properties' ? sanitizeAdvisorName(hit.promoterName) : null)
  const buf =
    kind === 'brochure'
      ? await buildCatalogBrochurePdf('properties', prop, null, who)
      : kind === 'payment-plan'
        ? await buildPaymentPlanPdf(prop, 'properties', null, who)
        : buildCatalogDeckPptx('properties', prop, null, who)

  return reply
    .header('content-type', meta.mime)
    .header('content-disposition', `inline; filename="${slug}-${meta.filename}"`)
    .header('cache-control', safeBy ? 'private, max-age=300' : 'public, max-age=600')
    .header('cross-origin-resource-policy', 'cross-origin')
    .send(buf)
}

export default async function (app: FastifyInstance) {
  /** projects.swk.properties reads this list, so a project that staff add in SWK OS gets its page by itself. */
  app.get('/api/public/offplan', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=60')
    return publicOffPlan()
  })

  app.get('/api/public/offplan/:id/photo/:n', { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { id, n } = req.params as { id: string; n: string }
    const row = /^\d{1,9}$/.test(id) ? openOffPlan(Number(id)) : undefined
    const photo = row && /^\d{1,2}$/.test(n) ? publicPhotos(row)[Number(n)] : undefined
    const file = photo && (await websitePhoto(photo.url))
    if (!file) throw new HttpError(404, 'Photo not found')
    return reply
      .header('content-type', 'image/webp')
      .header('cache-control', 'public, max-age=3600')
      .header('cross-origin-resource-policy', 'cross-origin')
      .send(file)
  })

  app.get('/api/public/offplan/:id/share.jpg', { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const row = /^\d{1,9}$/.test(id) ? openOffPlan(Number(id)) : undefined
    const photo = row && publicPhotos(row)[0]
    const file = photo && (await sharePhoto(photo.url))
    if (!file) throw new HttpError(404, 'Photo not found')
    return reply
      .header('content-type', 'image/jpeg')
      .header('cache-control', 'public, max-age=3600')
      .header('cross-origin-resource-policy', 'cross-origin')
      .send(file)
  })

  /** Public photo proxy for showcase renders stored under OS `/api/files/*`. */
  app.get('/api/public/promo/:slug/photo/:n', { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { slug, n } = req.params as { slug: string; n: string }
    const hit = resolvePromoProjectBySlug(slug)
    const photo = hit && /^\d{1,2}$/.test(n) ? publicPhotos(hit.prop)[Number(n)] : undefined
    const file = photo && (await websitePhoto(photo.url))
    if (!file) throw new HttpError(404, 'Photo not found')
    return reply
      .header('content-type', 'image/webp')
      .header('cache-control', 'public, max-age=3600')
      .header('cross-origin-resource-policy', 'cross-origin')
      .send(file)
  })

  /** Zero-leak public SWK collateral downloads (never proxies raw /api/files/* PDFs). */
  app.get('/api/public/promo/:slug/brochure.pdf', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const hit = resolvePromoProjectBySlug(String((req.params as any).slug || ''))
    if (!hit) throw new HttpError(404, 'Project not found.')
    const qObj = (req.query ?? {}) as { by?: string; ref?: string }
    return servePublicCollateral(hit, 'brochure', reply, qObj.by ?? null, qObj.ref ?? null)
  })

  app.get('/api/public/promo/:slug/payment-plan.pdf', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const hit = resolvePromoProjectBySlug(String((req.params as any).slug || ''))
    if (!hit) throw new HttpError(404, 'Project not found.')
    const qObj = (req.query ?? {}) as { by?: string; ref?: string }
    return servePublicCollateral(hit, 'payment-plan', reply, qObj.by ?? null, qObj.ref ?? null)
  })

  app.get('/api/public/promo/:slug/presentation.pptx', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const hit = resolvePromoProjectBySlug(String((req.params as any).slug || ''))
    if (!hit) throw new HttpError(404, 'Project not found.')
    const qObj = (req.query ?? {}) as { by?: string; ref?: string }
    return servePublicCollateral(hit, 'presentation', reply, qObj.by ?? null, qObj.ref ?? null)
  })

  /** For staff: the page on projects.swk.properties, the message, and the signed ref of the older /p/ page. */
  app.get('/api/promo/sign-link', async req => {
    need(req, 'properties', 'view')
    const query = (req.query ?? {}) as { slug?: string; id?: string }
    const rawSlug = query.slug ? String(query.slug) : query.id && /^\d{1,9}$/.test(String(query.id)) ? `os-${query.id}` : ''
    const hit = resolvePromoProjectBySlug(rawSlug)
    if (!hit) throw new HttpError(404, 'Off-plan project not found.')

    const byName = sanitizeAdvisorName(req.user?.name) || 'SWK Properties'
    const ref = signShowcaseRef(req.user!.id)
    const origin = trustedPublicOrigin(`${req.protocol}://${req.headers.host || 'os.swk.properties'}`)
    const qp = new URLSearchParams({ by: byName, ref }).toString()
    const pathUrl = `/p/${hit.slug}?${qp}`
    const payload = buildShowcasePayload(hit, origin, byName, ref)

    return {
      slug: hit.slug,
      path: pathUrl,
      url: payload.showcase.shareUrl,
      ref,
      by: byName,
      whatsappMessage: payload.showcase.whatsappMessage,
    }
  })

  /** Older links to a project's page here open its page on projects.swk.properties, the only one clients get. */
  app.get('/p/:slug', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    const hit = resolvePromoProjectBySlug(String((req.params as any).slug || ''))
    const row = hit && (openOffPlan(Number(hit.prop.id)) ?? (hit.launchPage && { id: 0, project_page_url: launchUrl(hit.launchPage.slug) }))
    if (!row) return reply.callNotFound()
    return reply.redirect(projectPageUrl(row as { id: number }, sanitizeAdvisorName(((req.query ?? {}) as { by?: string }).by)))
  })

  app.get('/api/public/promo/:slug', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    reply.header('cache-control', 'no-store')
    const hit = resolvePromoProjectBySlug(String((req.params as any).slug || ''))
    if (!hit) throw new HttpError(404, 'Promoter showcase not found.')

    const query = (req.query ?? {}) as { by?: string; ref?: string }
    const origin = trustedPublicOrigin(`${req.protocol}://${req.headers.host || 'os.swk.properties'}`)
    return buildShowcasePayload(hit, origin, query.by, query.ref)
  })

  app.post('/api/public/promo/:slug/enquiry', { config: { rateLimit: { max: 6, timeWindow: '10 minutes' } } }, async req => {
    const hit = resolvePromoProjectBySlug(String((req.params as any).slug || ''))
    if (!hit) throw new HttpError(404, 'Promoter showcase not found.')

    const b = z
      .object({
        name: z.string().trim().min(2).max(120),
        phone: z.string().trim().min(6).max(30),
        email: z.string().trim().email().max(200).optional().or(z.literal('')),
        unit_type: z.string().trim().max(80).optional(),
        budget: z.string().trim().max(80).optional(),
        message: z.string().trim().max(2000).optional(),
        ref: z.string().trim().max(120).optional(),
        favorites: z.array(z.string().trim().max(80)).max(25).optional(),
        consent: z.boolean().optional(),
      })
      .parse(req.body ?? {})

    if (!/^\+?[\d\s()-]{6,}$/.test(b.phone)) throw bad('Enter a valid phone number')

    // Strict precedence: explicit CRM promoter_id on property -> HMAC-verified active staff ref -> null (never spoofable)
    let attributedPromoterId: number | null = hit.prop.promoter_id ? Number(hit.prop.promoter_id) : null
    if (!attributedPromoterId && b.ref) {
      const verifiedUid = verifyShowcaseRef(b.ref)
      if (verifiedUid) {
        const validStaff = q.val<number>(
          `SELECT id FROM users WHERE id = ? AND deleted_at IS NULL AND COALESCE(active, 1) = 1 AND party_id IS NULL`,
          verifiedUid,
        )
        if (validStaff) attributedPromoterId = Number(validStaff)
      }
    }

    const details = [
      `VIP Off-Plan Showcase Enquiry (${hit.prop.title})`,
      `Desk: ${hit.promoterName} (${hit.contact.phone})`,
      b.unit_type ? `Interested Unit: ${b.unit_type}` : '',
      b.budget ? `Budget / Plan: ${b.budget}` : '',
      b.favorites?.length ? `Saved Amenities: ${b.favorites.join(', ')}` : '',
      b.message || '',
    ]
      .filter(Boolean)
      .join('\n')

    const r = ingestLead({
      name: b.name,
      phone: b.phone,
      email: b.email || undefined,
      message: details,
      source: 'WhatsApp',
      channel: 'Promoter link',
      consent: b.consent,
    })

    // Only attribute ownership & division on newly created leads — NEVER hijack an existing broker's active lead!
    const isNewLead = Boolean(r && !r.duplicate && 'created' in r && r.created)
    if (isNewLead && r?.lead_id) {
      const campaignId = tableExists('campaigns')
        ? (q.val<number>(`SELECT id FROM campaigns WHERE property_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`, hit.prop.id) ?? null)
        : null
      q.run(
        `UPDATE leads SET owner_id = COALESCE(?, owner_id), promoter_id = COALESCE(?, promoter_id), campaign_id = COALESCE(?, campaign_id), destination = COALESCE(NULLIF(destination, ''), ?), department_division = 'Sales of Off-Plan Projects', updated_at = ? WHERE id = ?`,
        attributedPromoterId,
        attributedPromoterId,
        campaignId,
        hit.prop.title,
        nowIso(),
        r.lead_id,
      )
    }

    // For follow-ups on existing leads, notify the lead's existing owner/promoter rather than an unrelated incoming ?ref= broker
    let notifyTargetId: number | null = isNewLead ? attributedPromoterId : null
    if (!isNewLead && r?.lead_id) {
      const existingOwner = q.get<{ owner_id: number | null; promoter_id: number | null }>(
        `SELECT owner_id, promoter_id FROM leads WHERE id = ?`,
        r.lead_id,
      )
      notifyTargetId = existingOwner?.owner_id ?? existingOwner?.promoter_id ?? attributedPromoterId
    }

    if (notifyTargetId && r?.lead_id && !r.duplicate) {
      notify(
        notifyTargetId,
        `${isNewLead ? 'Off-Plan Showcase Lead' : 'Off-Plan Showcase Follow-up'}: ${b.name}`,
        `${hit.prop.title}${b.unit_type ? ` · ${b.unit_type}` : ''} (${b.phone})`,
        `/e/leads/${r.lead_id}`,
        'info',
      )
    }

    return { ok: true, ...(isNewLead && r?.lead_id ? { lead_id: r.lead_id } : {}) }
  })
}
