import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { q } from '../db'
import { fromCents, nowIso } from '../util'
import { SWK_COMPANY_ADDRESS, SWK_COMPANY_EMAIL, SWK_COMPANY_NAME, SWK_COMPANY_PHONE, SWK_OFFICIAL_WEBSITES_TEXT, SWK_COMPANY_PRIMARY_WEBSITE, SWK_RERA_ORN, SWK_TRADE_LICENSE, splitAddressLines } from '../../shared/corporate-footer'
import { normalizeMediaList } from '../../shared/media'
import { generateSocialMediaKit, type SocialKitBundle } from '../../shared/social-templates'
import { UAE_COMMUNITIES } from '../../shared/uae-catalog/communities'
import { UAE_DEVELOPERS } from '../../shared/uae-catalog/developers'
import { UAE_PROJECTS } from '../../shared/uae-catalog/projects'
import { assertZeroShabibPublicPayload } from '../../shared/zero-shabib-guard'
import {
  DEFAULT_BROCHURE_THEME,
  hexNoHash,
  hexToRgbUnit,
  normalizeBrochureTheme,
  type BrochureThemeConfig,
} from '../../shared/brochure-theme'
import { buildPptxBuffer, type PptxSlideSpec } from './pptx-builder'
import { embedPdfLetterheadImages, type EmbeddedPdfLetterhead } from '../lib/letterhead-assets'

export type CatalogKitEntity = 'properties' | 'developers' | 'communities' | 'units'

const DEFAULT_THEME_SETTING_KEY = 'catalog:default_brochure_theme'
const EXTRA_OWNER_PII_RE = /(?:\+?971|0)?[\s-]?55[\s-]?155[\s-]?4680|شبيب/

function assertCatalogPublicSafe(payload: unknown, label: string): void {
  assertZeroShabibPublicPayload(payload, label)
  const checkExtra = (val: unknown, loc: string): void => {
    if (typeof val === 'string') {
      if (EXTRA_OWNER_PII_RE.test(val)) {
        throw new Error(`HARD LOCK BLOCKED: Public catalog content cannot expose restricted owner personal identity or phone (${loc}).`)
      }
      return
    }
    if (Array.isArray(val)) {
      val.forEach((item, idx) => checkExtra(item, `${loc}[${idx}]`))
      return
    }
    if (val && typeof val === 'object') {
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        checkExtra(v, `${loc}.${k}`)
      }
    }
  }
  checkExtra(payload, label)
}

function safeCatalogUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const u = raw.trim()
  if (!u || /[\x00-\x1f]/.test(u)) return null
  if (/^(?:https:\/\/|\/(?!\/))/i.test(u)) return u
  return null
}

export function getCompanyDefaultBrochureTheme(): BrochureThemeConfig {
  try {
    const raw = q.val<string>(`SELECT value FROM settings WHERE key = ?`, DEFAULT_THEME_SETTING_KEY)
    if (raw) return normalizeBrochureTheme(raw, DEFAULT_BROCHURE_THEME)
  } catch {
    /* ignore if settings table unavailable */
  }
  return { ...DEFAULT_BROCHURE_THEME }
}

export function saveCompanyDefaultBrochureTheme(input: unknown): BrochureThemeConfig {
  const theme = normalizeBrochureTheme(input, DEFAULT_BROCHURE_THEME)
  const ts = nowIso()
  q.run(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    DEFAULT_THEME_SETTING_KEY,
    JSON.stringify(theme),
    ts,
  )
  return theme
}

export function resolveEffectiveBrochureTheme(
  rec: Record<string, any> | null | undefined,
  override?: Partial<BrochureThemeConfig> | null,
): BrochureThemeConfig {
  const companyDef = getCompanyDefaultBrochureTheme()
  const recTheme = rec?.brochure_theme_json
    ? normalizeBrochureTheme(rec.brochure_theme_json, companyDef)
    : companyDef
  return override && Object.keys(override).length > 0
    ? normalizeBrochureTheme(override, recTheme)
    : recTheme
}

/** Sanitize arbitrary UTF-8 strings for pdf-lib StandardFonts (WinAnsi encoding) so non-WinAnsi glyphs or control chars never throw. */
export function toPdfSafeText(input: unknown): string {
  return String(input ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u00B7/g, ' | ')
    .replace(/\u2026/g, '...')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2192/g, '->')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
}

const aed = (n?: number | null) => (n && n > 0 ? `AED ${Math.round(n).toLocaleString('en-US')}` : 'Price on Request')
const splitLines = (v: unknown) => String(v ?? '').split(/\r?\n|•/).map(s => s.trim()).filter(Boolean)

export interface EmirateFeeSummary {
  emirate: string
  authority: string
  registrationFeePct: number
  registrationFeeAed: number
  adminFeeAed: number
  trusteeFeeAed: number
  totalClosingFeesAed: number
  goldenVisaEligible: boolean
  investorVisaEligible: boolean
}

export interface PaymentMilestoneRow {
  stage: string
  timing: string
  pct: number
  amountAed: number
}

export function computeEmirateFeeSummary(emirateRaw: string | null | undefined, priceAed: number): EmirateFeeSummary {
  const isAbuDhabi = /abu\s*dhabi/i.test(String(emirateRaw || ''))
  const emirate = isAbuDhabi ? 'Abu Dhabi' : 'Dubai'
  const registrationFeePct = isAbuDhabi ? 2 : 4
  const registrationFeeAed = Math.round(priceAed * (registrationFeePct / 100))
  const adminFeeAed = isAbuDhabi ? 500 : 580
  const trusteeFeeAed = isAbuDhabi ? 0 : priceAed >= 500_000 ? 4_200 : 2_100
  return {
    emirate,
    authority: isAbuDhabi ? 'Abu Dhabi Municipality (ADM / DMT)' : 'Dubai Land Department (DLD / RERA)',
    registrationFeePct,
    registrationFeeAed,
    adminFeeAed,
    trusteeFeeAed,
    totalClosingFeesAed: registrationFeeAed + adminFeeAed + trusteeFeeAed,
    goldenVisaEligible: priceAed >= 2_000_000,
    investorVisaEligible: priceAed >= 750_000,
  }
}

export function buildPaymentMilestones(rec: Record<string, any>): { planLabel: string; rows: PaymentMilestoneRow[] } {
  const price = Number(rec.price || 0)
  const isOffPlan = Boolean(rec.is_off_plan)
  const planSummary = String(rec.payment_plan_summary || '').trim()
  const planOption = String(rec.payment_plan || '').trim()
  const planLabel = planSummary || planOption || (isOffPlan ? '60/40' : '100% on completion')
  const combined = `${planOption} ${planSummary}`.trim()
  const handover = String(rec.handover_quarter || (rec.completion_year ? `Q4 ${rec.completion_year}` : 'On Handover'))

  if (!isOffPlan || /100%\s*on\s*completion/i.test(combined)) {
    return {
      planLabel,
      rows: [
        { stage: 'MOU / Booking Deposit (Form F)', timing: 'Upon Signing', pct: 10, amountAed: Math.round(price * 0.1) },
        { stage: 'Down Payment Balance / Mortgage Equity', timing: 'At Transfer Prep', pct: 10, amountAed: Math.round(price * 0.1) },
        { stage: 'Final Balance (Cash or Up to 80% UAE Bank Finance)', timing: 'At Trustee Transfer', pct: 80, amountAed: Math.round(price * 0.8) },
      ],
    }
  }

  let booking = 10
  let construction = 50
  let handoverPct = 40
  let postPct = 0

  // 1) Parse explicit percentages from summary if present (e.g. "10% Booking · 50% Construction · 15% Handover · 25% Post-Handover")
  const mBook = combined.match(/(\d+(?:\.\d+)?)%\s*(?:booking|down)/i)
  const mConst = combined.match(/(\d+(?:\.\d+)?)%\s*(?:during\s+)?construction/i)
  const mHand = combined.match(/(\d+(?:\.\d+)?)%\s*(?:on\s+)?handover(?!\s*-)/i)
  const mPost = combined.match(/(\d+(?:\.\d+)?)%\s*post[\s-]*handover/i)
  if (mBook || mConst || mHand || mPost) {
    booking = mBook ? Number(mBook[1]) : 10
    construction = mConst ? Number(mConst[1]) : 0
    handoverPct = mHand ? Number(mHand[1]) : 0
    postPct = mPost ? Number(mPost[1]) : 0
    const sum = booking + construction + handoverPct + postPct
    if (Math.abs(sum - 100) > 0.1) {
      // Normalize rounding drift cleanly onto construction/handover
      const diff = Number((100 - sum).toFixed(2))
      if (construction > 0) construction = Math.max(0, Number((construction + diff).toFixed(2)))
      else handoverPct = Math.max(0, Number((handoverPct + diff).toFixed(2)))
    }
  } else if (/1%\s*monthly/i.test(combined)) {
    booking = 10; construction = 55; handoverPct = 0; postPct = 35
  } else if (/post[\s-]*handover\s*3y|3[\s-]*year\s+post[\s-]*handover|65\/35/i.test(combined)) {
    booking = 10; construction = 55; handoverPct = 10; postPct = 25
  } else if (/post[\s-]*handover\s*2y|2[\s-]*year\s+post[\s-]*handover/i.test(combined)) {
    booking = 10; construction = 50; handoverPct = 15; postPct = 25
  } else if (/80\/20/.test(combined)) {
    booking = 10; construction = 70; handoverPct = 20; postPct = 0
  } else if (/70\/30/.test(combined)) {
    booking = 10; construction = 60; handoverPct = 30; postPct = 0
  } else if (/50\/50/.test(combined)) {
    booking = 10; construction = 40; handoverPct = 50; postPct = 0
  } else if (/60\/40/.test(combined)) {
    booking = 10; construction = 50; handoverPct = 40; postPct = 0
  }

  const rows: PaymentMilestoneRow[] = []
  if (booking > 0) {
    rows.push({ stage: 'Booking / EOI Reservation', timing: 'Immediate', pct: booking, amountAed: Math.round(price * booking / 100) })
  }
  // Dynamically split construction share so total ALWAYS equals exactly 100%
  if (construction >= 30) {
    const first = 10
    const last = 10
    const mid = Number((construction - first - last).toFixed(2))
    rows.push({ stage: 'SPA Signing & First Construction Milestone', timing: 'Within 60 Days', pct: first, amountAed: Math.round(price * first / 100) })
    rows.push({ stage: 'Mid-Construction Progress Instalments', timing: 'Construction Phase', pct: mid, amountAed: Math.round(price * mid / 100) })
    rows.push({ stage: 'Structure Top-Out & Fit-Out Milestone', timing: 'Pre-Completion', pct: last, amountAed: Math.round(price * last / 100) })
  } else if (construction >= 10) {
    const first = Math.round(construction / 2)
    const rest = Number((construction - first).toFixed(2))
    rows.push({ stage: 'SPA Signing & Construction Milestone 1', timing: 'Within 60 Days', pct: first, amountAed: Math.round(price * first / 100) })
    rows.push({ stage: 'Construction Progress Milestone 2', timing: 'Pre-Completion', pct: rest, amountAed: Math.round(price * rest / 100) })
  } else if (construction > 0) {
    rows.push({ stage: 'Construction Progress Instalment', timing: 'Construction Phase', pct: construction, amountAed: Math.round(price * construction / 100) })
  }
  if (handoverPct > 0) {
    rows.push({ stage: 'On Completion & Key Handover', timing: handover, pct: handoverPct, amountAed: Math.round(price * handoverPct / 100) })
  }
  if (postPct > 0) {
    const postWindow = /2y|2[\s-]*year/i.test(combined) ? '24 Months Post-Handover' : '36 Months Post-Handover'
    rows.push({ stage: 'Post-Handover Monthly Instalments (0% Interest)', timing: postWindow, pct: postPct, amountAed: Math.round(price * postPct / 100) })
  }
  return { planLabel, rows }
}

interface EnrichedCatalogContext {
  title: string
  subtitle: string
  projectName: string
  developerName: string
  communityName: string
  emirate: string
  price: number
  priceLabel: string
  isOffPlan: boolean
  handover: string
  yieldPct: number
  unitMix: string
  areaSqft: number
  description: string
  amenities: string[]
  features: string[]
  promoHeadline: string
  promoBadge: string
  promoBenefits: string[]
  images: string[]
  media: ReturnType<typeof normalizeMediaList>
  payment: { planLabel: string; rows: PaymentMilestoneRow[] }
  fees: ReturnType<typeof computeEmirateFeeSummary>
  commRow: any
  devRow: any
  relatedProjects: any[]
  spec: any
}

function resolveEnrichedContext(entity: CatalogKitEntity, rec: Record<string, any>): EnrichedCatalogContext {
  if (entity === 'units') {
    const parentRaw = rec.property_id
      ? q.get<any>(`SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL`, rec.property_id)
      : null
    const parentCtx = parentRaw
      ? resolveEnrichedContext('properties', { ...parentRaw, price: fromCents(parentRaw.price), rent_annual: fromCents(parentRaw.rent_annual) })
      : null
    const unitSale = Number(rec.sale_price || 0)
    const unitRent = Number(rec.rent_annual || 0)
    const isRentalOnly = unitSale <= 0 && unitRent > 0
    const unitPrice = unitSale > 0 ? unitSale : (isRentalOnly ? unitRent : (parentCtx?.price || 0))
    const emirate = parentCtx?.emirate || 'Dubai'
    const media = normalizeMediaList(rec.media)
    const unitImgs = media.filter(m => m.kind === 'photo').map(m => m.url)
    const title = parentCtx
      ? `Unit ${rec.unit_no || rec.id} · ${parentCtx.title}`
      : `Unit ${rec.unit_no || rec.id}`
    const payment = buildPaymentMilestones({
      price: unitPrice,
      is_off_plan: isRentalOnly ? false : (parentCtx?.isOffPlan ?? false),
      payment_plan: parentRaw?.payment_plan,
      payment_plan_summary: parentRaw?.payment_plan_summary,
      handover_quarter: parentRaw?.handover_quarter,
      completion_year: parentRaw?.completion_year,
    })
    return {
      title,
      subtitle: `${rec.unit_type || 'Residential'} · ${rec.bedrooms ?? 1} BR · ${rec.area_sqft || parentCtx?.areaSqft || 0} sq ft · ${parentCtx?.communityName || emirate}`,
      projectName: parentCtx?.projectName || title,
      developerName: parentCtx?.developerName || '',
      communityName: parentCtx?.communityName || emirate,
      emirate,
      price: unitPrice,
      priceLabel: isRentalOnly ? `${aed(unitRent)} / yr` : aed(unitPrice),
      isOffPlan: parentCtx?.isOffPlan ?? false,
      handover: parentCtx?.handover || 'Ready',
      yieldPct: parentCtx?.yieldPct || 6.8,
      unitMix: `${rec.bedrooms ?? 1}BR / ${rec.bathrooms ?? 1}BA · Floor ${rec.floor_no ?? 'Mid'} · ${rec.view || 'Signature View'}`,
      areaSqft: Number(rec.area_sqft || parentCtx?.areaSqft || 0),
      description: String(rec.unit_notes || parentCtx?.description || ''),
      amenities: parentCtx?.amenities || ['Swimming Pool', 'Fitness Studio', '24/7 Concierge', 'Covered Parking'],
      features: [
        rec.view ? `View: ${rec.view}` : '',
        rec.floor_no ? `Floor: ${rec.floor_no}` : '',
        rec.parking_slots ? `Parking: ${rec.parking_slots}` : '',
        rec.furnishing ? `Furnishing: ${rec.furnishing}` : '',
        rec.has_balcony ? 'Private Balcony' : '',
        rec.has_maid_room ? "Maid's Room" : '',
        ...(parentCtx?.features || []).slice(0, 4),
      ].filter(Boolean),
      promoHeadline: parentCtx?.promoHeadline || `${title} — Exclusive SWK Unit Offering`,
      promoBadge: `Unit ${rec.unit_no || rec.id} · ${rec.status || 'Available'}`,
      promoBenefits: parentCtx?.promoBenefits || ['Direct Verified Allocation via SWK Properties', 'Full Brochure, Payment Plan & Viewing Pack'],
      images: unitImgs.length ? unitImgs : (parentCtx?.images || []),
      media: media.length ? media : (parentCtx?.media || []),
      payment,
      fees: computeEmirateFeeSummary(emirate, unitPrice),
      commRow: parentCtx?.commRow || null,
      devRow: parentCtx?.devRow || null,
      relatedProjects: [] as any[],
      spec: parentCtx?.spec,
    }
  }

  if (entity === 'properties') {
    const devRow = rec.developer_ref ? q.get<any>(`SELECT id, code, name, short_name, tier, rera_id, website FROM developers WHERE id = ?`, rec.developer_ref) : null
    const commRow = rec.community_ref ? q.get<any>(`SELECT id, code, name, emirate, segment, avg_price_sqft, gross_yield_pct, service_charge_sqft, metro_transit, key_landmarks, schools, hospitals FROM communities WHERE id = ?`, rec.community_ref) : null
    const spec = UAE_PROJECTS.find(p => p.title.toLowerCase() === String(rec.title || '').toLowerCase())
    const emirate = String(rec.emirate || commRow?.emirate || spec?.emirate || 'Dubai')
    const devName = devRow?.name || rec._labels?.developer_ref || (typeof rec.developer_id === 'string' ? rec.developer_id : '') || ''
    const commName = commRow?.name || rec._labels?.community_ref || rec.community_id || rec.sub_community || emirate
    const price = Number(rec.price || 0)
    const media = normalizeMediaList(rec.media)
    const images = media.filter(m => m.kind === 'photo').map(m => m.url)
    const amenities = splitLines(rec.amenities).length ? splitLines(rec.amenities) : (spec?.amenities || ['Swimming Pool', 'State-of-the-Art Gym', 'Landscaped Podium', '24/7 Concierge & Security'])
    const features = splitLines(rec.features).length ? splitLines(rec.features) : (spec?.features || [])
    const promoBenefits = splitLines(rec.promo_benefits).length ? splitLines(rec.promo_benefits) : (spec?.promoBenefits || [])
    const payment = buildPaymentMilestones(rec)
    const fees = computeEmirateFeeSummary(emirate, price)
    return {
      title: String(rec.title || 'UAE Project'),
      subtitle: `${commName}, ${emirate} · ${devName || 'Master Developer'}`,
      projectName: String(rec.project_name || rec.title || ''),
      developerName: devName,
      communityName: commName,
      emirate,
      price,
      priceLabel: aed(price),
      isOffPlan: Boolean(rec.is_off_plan),
      handover: String(rec.handover_quarter || (rec.completion_year ? String(rec.completion_year) : '')),
      yieldPct: Number(rec.roi_percent || commRow?.gross_yield_pct || spec?.expectedYieldPct || 6.8),
      unitMix: String(rec.unit_mix || `${rec.bedrooms ?? 1}BR ${rec.property_type || 'Residences'}`),
      areaSqft: Number(rec.area_sqft || spec?.areaSqftMin || 0),
      description: String(rec.description || spec?.description || ''),
      amenities,
      features,
      promoHeadline: String(rec.promo_headline || spec?.promoHeadline || ''),
      promoBadge: String(rec.promo_badge || spec?.promoBadge || ''),
      promoBenefits,
      images,
      media,
      payment,
      fees,
      commRow,
      devRow,
      relatedProjects: [] as any[],
      spec,
    }
  }

  if (entity === 'developers') {
    const spec = UAE_DEVELOPERS.find(d => d.code.toLowerCase() === String(rec.code || '').toLowerCase() || d.name.toLowerCase() === String(rec.name || '').toLowerCase())
    const emirate = String(rec.emirate || spec?.emirate || 'Dubai')
    const media = normalizeMediaList(rec.media)
    const images = media.filter(m => m.kind === 'photo').map(m => m.url)
    const amenities = splitLines(rec.amenities_standard).length ? splitLines(rec.amenities_standard) : (spec?.amenitiesStandard || [])
    const flagships = splitLines(rec.flagship_projects).length ? splitLines(rec.flagship_projects) : (spec?.flagshipProjects || [])
    const relatedProjects = q.all<any>(`SELECT id, title, community_id, emirate, price, handover_quarter, is_off_plan, payment_plan FROM properties WHERE developer_ref = ? AND deleted_at IS NULL ORDER BY is_off_plan DESC, id ASC LIMIT 12`, rec.id)
    return {
      title: String(rec.name || 'UAE Developer'),
      subtitle: `${rec.tier || spec?.tier || 'Master Developer'} · ${emirate}, UAE · ${rec.rera_id || spec?.reraId || ''}`,
      projectName: String(rec.short_name || rec.name || ''),
      developerName: String(rec.name || ''),
      communityName: emirate,
      emirate,
      price: 0,
      priceLabel: relatedProjects.length ? `${relatedProjects.length}+ Active UAE Projects` : 'Full UAE Portfolio',
      isOffPlan: true,
      handover: `Founded ${rec.founded_year || spec?.foundedYear || 2005}`,
      yieldPct: 7.0,
      unitMix: String(rec.specialties || spec?.specialties || 'Master Communities & Branded Residences'),
      areaSqft: 0,
      description: String(rec.description || spec?.description || ''),
      amenities,
      features: flagships.map(f => `Flagship: ${f}`),
      promoHeadline: `${rec.name} — Direct Developer Priority Allocation via SWK Properties (0% Buyer Commission)`,
      promoBadge: `${rec.tier || spec?.tier || 'Verified Developer'} · ${emirate}`,
      promoBenefits: [
        `Official RERA / DMT Developer ID: ${rec.rera_id || spec?.reraId || 'Registered'}`,
        `Headquarters: ${rec.headquarters || spec?.headquarters || emirate}`,
        `Direct EOI & Priority Launch Allocation via SWK Properties (RERA ORN ${SWK_RERA_ORN})`,
        `Dedicated Brochures, Payment Plans, 3D Tours & Investor Decks for Every Project`,
      ],
      images: images.length ? images : (spec?.logo ? [spec.logo] : []),
      media,
      payment: { planLabel: 'Developer Milestone Payment Plans (50/50 · 60/40 · 70/30 · 80/20)', rows: [] as PaymentMilestoneRow[] },
      fees: computeEmirateFeeSummary(emirate, 2_000_000),
      commRow: null,
      devRow: rec,
      relatedProjects,
      spec,
    }
  }

  // communities
  const spec = UAE_COMMUNITIES.find(c => c.code.toLowerCase() === String(rec.code || '').toLowerCase() || c.name.toLowerCase() === String(rec.name || '').toLowerCase())
  const emirate = String(rec.emirate || spec?.emirate || 'Dubai')
  const media = normalizeMediaList(rec.media)
  const images = media.filter(m => m.kind === 'photo').map(m => m.url)
  const amenities = splitLines(rec.amenities).length ? splitLines(rec.amenities) : (spec?.amenities || [])
  const landmarks = splitLines(rec.key_landmarks).length ? splitLines(rec.key_landmarks) : (spec?.nearby.landmarks || [])
  const schools = splitLines(rec.schools).length ? splitLines(rec.schools) : (spec?.nearby.schools || [])
  const hospitals = splitLines(rec.hospitals).length ? splitLines(rec.hospitals) : (spec?.nearby.hospitals || [])
  const relatedProjects = q.all<any>(`SELECT id, title, developer_id, emirate, price, handover_quarter, is_off_plan, payment_plan FROM properties WHERE (community_ref = ? OR lower(community_id) = lower(?)) AND deleted_at IS NULL ORDER BY is_off_plan DESC, id ASC LIMIT 12`, rec.id, rec.name || '')
  return {
    title: String(rec.name || 'UAE Community'),
    subtitle: `${rec.segment || spec?.segment || 'Prime'} Community · ${emirate}, UAE · Master Developer: ${rec.master_developer || spec?.masterDeveloper || 'Master Planned'}`,
    projectName: String(rec.name || ''),
    developerName: String(rec.master_developer || spec?.masterDeveloper || ''),
    communityName: String(rec.name || ''),
    emirate,
    price: Number(rec.avg_price_sqft || spec?.ppsf || 0),
    priceLabel: `Avg AED ${Number(rec.avg_price_sqft || spec?.ppsf || 1800).toLocaleString('en-US')}/sq ft`,
    isOffPlan: true,
    handover: `Avg Yield ${Number(rec.gross_yield_pct || spec?.yieldPct || 6.5)}% p.a.`,
    yieldPct: Number(rec.gross_yield_pct || spec?.yieldPct || 6.5),
    unitMix: `${rec.segment || spec?.segment || 'Prime'} · Service Charge ~AED ${rec.service_charge_sqft || spec?.serviceCharge || 15}/sq ft`,
    areaSqft: 0,
    description: String(rec.description || spec?.description || ''),
    amenities,
    features: [
      ...landmarks.slice(0, 3).map(l => `Landmark: ${l}`),
      rec.metro_transit || spec?.nearby.metro ? `Transit: ${rec.metro_transit || spec?.nearby.metro}` : '',
      ...schools.slice(0, 2).map(s => `School: ${s}`),
      ...hospitals.slice(0, 2).map(h => `Healthcare: ${h}`),
    ].filter(Boolean),
    promoHeadline: `${rec.name} (${emirate}) — ${Number(rec.gross_yield_pct || spec?.yieldPct || 6.5)}% Est. Yield · AED ${Number(rec.avg_price_sqft || spec?.ppsf || 1800).toLocaleString('en-US')}/sq ft`,
    promoBadge: `${rec.ticker || spec?.ticker || emirate} · ${rec.segment || spec?.segment || 'Prime'}`,
    promoBenefits: [
      `15-Year Outlook: ${rec.future_outlook || spec?.future15YearOutlook || 'Sustained UAE 2040 growth corridor.'}`,
      `Closing Keywords: ${rec.closing_keywords || spec?.closingKeywords.join(' · ') || 'High Liquidity · Tax-Free Yield'}`,
      `Avg Annual Rent: ${aed(Number(rec.avg_rent_annual || spec?.avgRentAnnual || 120_000))}`,
    ],
    images: images.length ? images : (spec?.image ? [spec.image] : []),
    media,
    payment: { planLabel: 'Off-Plan & Ready Opportunities Available Across Community', rows: [] as PaymentMilestoneRow[] },
    fees: computeEmirateFeeSummary(emirate, 2_000_000),
    commRow: rec,
    devRow: null,
    relatedProjects,
    spec,
  }
}

// ------------------------------------------------------------------ PDF drawing helpers
function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const safe = toPdfSafeText(text)
  const words = safe.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (font.widthOfTextAtSize(test, size) <= maxWidth) {
      line = test
    } else {
      if (line) lines.push(line)
      line = w
    }
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

function drawFooter(
  page: PDFPage,
  font: PDFFont,
  bold: PDFFont,
  pageNo: number,
  totalPages: number,
  theme: BrochureThemeConfig,
  lhImgs?: EmbeddedPdfLetterhead | null,
) {
  const { width } = page.getSize()
  const [pr, pg, pb] = hexToRgbUnit(theme.primaryHex)
  const [ar, ag, ab] = hexToRgbUnit(theme.accentHex)
  const primaryCol = rgb(pr, pg, pb)
  const accentCol = rgb(ar, ag, ab)
  const slateCol = rgb(74 / 255, 85 / 255, 104 / 255)
  const M = 36

  // Diamond letterhead footer divider
  if (lhImgs?.footerDivider) {
    page.drawImage(lhImgs.footerDivider, { x: M, y: 52, width: width - M * 2, height: 7 })
  } else {
    page.drawRectangle({ x: M, y: 55, width: width - M * 2, height: 0.9, color: accentCol })
  }

  const [addr1, addr2] = splitAddressLines(SWK_COMPANY_ADDRESS)
  // Col 1: HEADQUARTERS
  page.drawText('HEADQUARTERS', { x: M, y: 42, size: 6.5, font: bold, color: primaryCol })
  page.drawText(toPdfSafeText(addr1), { x: M, y: 32, size: 6.8, font, color: slateCol })
  if (addr2) page.drawText(toPdfSafeText(addr2), { x: M, y: 23, size: 6.8, font, color: slateCol })

  // Col 2: DIRECT CONTACT (centered)
  const drawCenter = (txt: string, y: number, size: number, f: PDFFont, col: any) => {
    const safe = toPdfSafeText(txt)
    if (!safe) return
    const tw = f.widthOfTextAtSize(safe, size)
    page.drawText(safe, { x: (width - tw) / 2, y, size, font: f, color: col })
  }
  drawCenter('DIRECT CONTACT', 42, 6.5, bold, primaryCol)
  drawCenter(`${SWK_COMPANY_PHONE}  |  ${SWK_COMPANY_EMAIL}`, 32, 6.8, font, slateCol)
  drawCenter(theme.footerNote ? `${SWK_COMPANY_PRIMARY_WEBSITE}  |  ${theme.footerNote}`.slice(0, 62) : SWK_COMPANY_PRIMARY_WEBSITE, 23, 6.8, bold, accentCol)

  // Col 3: REGULATORY (right-aligned)
  const drawRight = (txt: string, y: number, size: number, f: PDFFont, col: any) => {
    const safe = toPdfSafeText(txt)
    if (!safe) return
    const tw = f.widthOfTextAtSize(safe, size)
    page.drawText(safe, { x: width - M - tw, y, size, font: f, color: col })
  }
  drawRight('REGULATORY', 42, 6.5, bold, primaryCol)
  drawRight(`DED License: ${SWK_TRADE_LICENSE}`, 32, 6.8, font, slateCol)
  drawRight(`RERA ORN: ${SWK_RERA_ORN} | Page ${pageNo}/${totalPages}`, 23, 6.8, font, slateCol)

  // Reversed bottom architectural bar
  if (lhImgs?.bottomBar) {
    const bh = width * (lhImgs.bottomBar.height / Math.max(1, lhImgs.bottomBar.width))
    page.drawImage(lhImgs.bottomBar, { x: 0, y: 0, width, height: bh })
  } else {
    page.drawRectangle({ x: 0, y: 0, width: width * 0.33, height: 10, color: accentCol })
    page.drawRectangle({ x: width * 0.34, y: 0, width: width * 0.66, height: 10, color: primaryCol })
  }
}

function drawInteriorLetterheadHeader(
  page: PDFPage,
  font: PDFFont,
  bold: PDFFont,
  title: string,
  eyebrow: string,
  theme: BrochureThemeConfig,
  lhImgs: EmbeddedPdfLetterhead,
) {
  const { width: W, height: H } = page.getSize()
  const [pr, pg, pb] = hexToRgbUnit(theme.primaryHex)
  const [ar, ag, ab] = hexToRgbUnit(theme.accentHex)
  const primaryCol = rgb(pr, pg, pb)
  const accentCol = rgb(ar, ag, ab)
  const slateCol = rgb(74 / 255, 85 / 255, 104 / 255)
  const M = 36

  // Centered subtle brand watermark
  if (lhImgs.watermark) {
    const wmW = 230
    const wmH = wmW * (lhImgs.watermark.height / Math.max(1, lhImgs.watermark.width))
    page.drawImage(lhImgs.watermark, { x: (W - wmW) / 2, y: (H - wmH) / 2, width: wmW, height: wmH })
  }

  // Top full-bleed architectural bar
  if (lhImgs.topBar) {
    const barH = W * (lhImgs.topBar.height / Math.max(1, lhImgs.topBar.width))
    page.drawImage(lhImgs.topBar, { x: 0, y: H - barH, width: W, height: barH })
  } else {
    page.drawRectangle({ x: 0, y: H - 14, width: W * 0.7, height: 14, color: primaryCol })
    page.drawRectangle({ x: W * 0.708, y: H - 14, width: W * 0.292, height: 14, color: accentCol })
  }

  // Logo left + Document title/eyebrow right
  if (lhImgs.logo) {
    const logoW = 148
    const logoH = logoW * (lhImgs.logo.height / Math.max(1, lhImgs.logo.width))
    page.drawImage(lhImgs.logo, { x: M, y: H - 24 - logoH, width: logoW, height: logoH })
  } else {
    page.drawText(toPdfSafeText(SWK_COMPANY_NAME.toUpperCase()), { x: M, y: H - 46, size: 11, font: bold, color: primaryCol })
  }

  const drawRight = (txt: string, y: number, size: number, f: PDFFont, col: any) => {
    const safe = toPdfSafeText(txt)
    if (!safe) return
    const tw = f.widthOfTextAtSize(safe, size)
    page.drawText(safe, { x: W - M - tw, y, size, font: f, color: col })
  }
  drawRight(title.slice(0, 56), H - 38, 11.5, bold, primaryCol)
  drawRight(eyebrow.slice(0, 74), H - 52, 7.6, bold, accentCol)
  if (theme.clientName) {
    drawRight(`Prepared for: ${theme.clientName}`, H - 64, 7.6, font, slateCol)
  }

  // Letterhead header divider
  if (lhImgs.headerDivider) {
    page.drawImage(lhImgs.headerDivider, { x: M, y: H - 76, width: W - M * 2, height: 3.5 })
  } else {
    page.drawRectangle({ x: M, y: H - 75, width: (W - M * 2) * 0.17, height: 2.2, color: accentCol })
    page.drawRectangle({ x: M + (W - M * 2) * 0.17, y: H - 74.5, width: (W - M * 2) * 0.83, height: 0.8, color: rgb(214 / 255, 222 / 255, 230 / 255) })
  }
}

export async function buildCatalogBrochurePdf(
  entity: CatalogKitEntity,
  rec: Record<string, any>,
  themeOverride?: Partial<BrochureThemeConfig> | null,
): Promise<Buffer> {
  const ctx = resolveEnrichedContext(entity, rec)
  const theme = resolveEffectiveBrochureTheme(rec, themeOverride)
  const effTitle = theme.customTitle || ctx.title
  const effSubtitle = theme.customSubtitle || ctx.subtitle
  const effPromoHeadline = theme.customPromoHeadline || ctx.promoHeadline
  assertCatalogPublicSafe(
    {
      title: effTitle,
      subtitle: effSubtitle,
      projectName: ctx.projectName,
      developerName: ctx.developerName,
      communityName: ctx.communityName,
      emirate: ctx.emirate,
      priceLabel: ctx.priceLabel,
      handover: ctx.handover,
      unitMix: ctx.unitMix,
      description: ctx.description,
      promoHeadline: effPromoHeadline,
      promoBadge: ctx.promoBadge,
      promoBenefits: ctx.promoBenefits,
      amenities: ctx.amenities,
      features: ctx.features,
      payment: ctx.payment,
      relatedProjects: ctx.relatedProjects.map(rp => rp.title),
      theme,
    },
    `Brochure PDF (${effTitle})`,
  )
  const pdf = await PDFDocument.create({ updateMetadata: false })
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const lhImgs = await embedPdfLetterheadImages(pdf)

  const [pr, pg, pb] = hexToRgbUnit(theme.primaryHex)
  const [ar, ag, ab] = hexToRgbUnit(theme.accentHex)
  const [sr, sg, sb] = hexToRgbUnit(theme.surfaceHex)
  const [ir, ig, ib] = hexToRgbUnit(theme.inkHex)
  const forest = rgb(pr, pg, pb)
  const gold = rgb(ar, ag, ab)
  const ivory = rgb(sr, sg, sb)
  const ink = rgb(ir, ig, ib)
  const muted = rgb(74 / 255, 85 / 255, 104 / 255)
  const lightAccent = rgb(Math.min(1, ar + 0.35), Math.min(1, ag + 0.35), Math.min(1, ab + 0.35))

  // Page 1 — Executive Corporate Cover aligned to SWK Letterhead
  const p1 = pdf.addPage([595.28, 841.89])
  if (theme.coverLayout === 'minimal_frame') {
    p1.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) })
    p1.drawRectangle({ x: 24, y: 24, width: 547.28, height: 793.89, borderColor: forest, borderWidth: 1.5, color: ivory })
    p1.drawRectangle({ x: 24, y: 610, width: 547.28, height: 207.89, color: forest })
    p1.drawRectangle({ x: 24, y: 604, width: 547.28, height: 6, color: gold })
  } else if (theme.coverLayout === 'editorial_split') {
    p1.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: forest })
    p1.drawRectangle({ x: 0, y: 0, width: 16, height: 841.89, color: gold })
    p1.drawRectangle({ x: 16, y: 0, width: 579.28, height: 320, color: rgb(1, 1, 1) })
  } else {
    p1.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: forest })
    if (lhImgs.topBar) {
      const barH = 595.28 * (lhImgs.topBar.height / Math.max(1, lhImgs.topBar.width))
      p1.drawImage(lhImgs.topBar, { x: 0, y: 841.89 - barH, width: 595.28, height: barH })
    } else {
      p1.drawRectangle({ x: 0, y: 824, width: 595.28, height: 18, color: gold })
    }
    p1.drawRectangle({ x: 36, y: 744, width: 120, height: 2.5, color: lightAccent })
  }

  // White header badge strip for official logo on cover
  if (lhImgs.logo) {
    const logoW = 144
    const logoH = logoW * (lhImgs.logo.height / Math.max(1, lhImgs.logo.width))
    p1.drawRectangle({ x: 36, y: 766, width: logoW + 18, height: logoH + 12, color: rgb(1, 1, 1) })
    p1.drawImage(lhImgs.logo, { x: 45, y: 772, width: logoW, height: logoH })
  }

  const kindLbl = entity === 'developers' ? 'DEVELOPER' : entity === 'communities' ? 'COMMUNITY' : entity === 'units' ? 'UNIT' : 'PROJECT'
  p1.drawText(toPdfSafeText(`${theme.headerTagline} · ${kindLbl} BROCHURE`).slice(0, 72), { x: 36, y: 726, size: 9.2, font: bold, color: lightAccent })
  let y = 684
  for (const l of wrapText(effTitle, bold, 25, 520).slice(0, 2)) {
    p1.drawText(l, { x: 36, y, size: 25, font: bold, color: rgb(1, 1, 1) })
    y -= 32
  }
  for (const l of wrapText(effSubtitle, font, 12, 520).slice(0, 2)) {
    p1.drawText(l, { x: 36, y, size: 12, font, color: rgb(0.84, 0.90, 0.96) })
    y -= 17
  }
  if (theme.clientName) {
    p1.drawText(toPdfSafeText(`Prepared exclusively for: ${theme.clientName}`), { x: 36, y: y - 4, size: 10.5, font: bold, color: lightAccent })
  }

  // Highlight KPI band
  const kpiFill = theme.coverLayout === 'minimal_frame' ? forest : rgb(Math.min(1, pr + 0.05), Math.min(1, pg + 0.07), Math.min(1, pb + 0.10))
  p1.drawRectangle({ x: 36, y: 455, width: 523, height: 118, color: kpiFill, borderColor: lightAccent, borderWidth: 1 })
  const kpis = [
    ['PRICE / GUIDE', ctx.priceLabel],
    ['EMIRATE', ctx.emirate],
    ['YIELD / STAGE', ctx.handover || `~${ctx.yieldPct}% Yield`],
    ['REGISTRATION', `${ctx.fees.registrationFeePct}% ${ctx.emirate === 'Abu Dhabi' ? 'ADM' : 'DLD'}`],
  ]
  kpis.forEach(([lbl, val], i) => {
    const col = i % 2
    const row = Math.floor(i / 2)
    const kx = 54 + col * 255
    const ky = 545 - row * 52
    p1.drawText(toPdfSafeText(lbl), { x: kx, y: ky, size: 8.5, font: bold, color: lightAccent })
    p1.drawText(toPdfSafeText(val).slice(0, 32), { x: kx, y: ky - 18, size: 13, font: bold, color: rgb(1, 1, 1) })
  })

  // Promo Banner (optional)
  if (theme.showPromo !== false) {
    p1.drawRectangle({ x: 36, y: 332, width: 523, height: 96, color: rgb(1, 1, 1), borderColor: gold, borderWidth: 0.9 })
    p1.drawRectangle({ x: 36, y: 332, width: 4, height: 96, color: gold })
    p1.drawText(toPdfSafeText(ctx.promoBadge || 'SWK PROPERTIES EXCLUSIVE ALLOCATION'), { x: 52, y: 404, size: 9, font: bold, color: gold })
    let py = 384
    for (const l of wrapText(effPromoHeadline || ctx.description, bold, 11.5, 490).slice(0, 3)) {
      p1.drawText(l, { x: 52, y: py, size: 11.5, font: bold, color: ink })
      py -= 16
    }
  }

  // Cover advisory box
  const advLightBg = theme.coverLayout === 'minimal_frame' || theme.coverLayout === 'editorial_split'
  const advTextCol = advLightBg ? ink : rgb(0.88, 0.92, 0.96)
  const advHeadCol = advLightBg ? forest : lightAccent
  p1.drawText(toPdfSafeText(`Prepared exclusively by ${SWK_COMPANY_NAME}`), { x: 36, y: 122, size: 11, font: bold, color: advHeadCol })
  p1.drawText(toPdfSafeText(`DED License: ${SWK_TRADE_LICENSE} | RERA ORN: ${SWK_RERA_ORN} | ${SWK_COMPANY_PHONE}`), { x: 36, y: 103, size: 9.2, font, color: advTextCol })
  p1.drawText(toPdfSafeText(`${SWK_COMPANY_ADDRESS}`), { x: 36, y: 87, size: 9, font, color: advTextCol })
  p1.drawText(toPdfSafeText(SWK_OFFICIAL_WEBSITES_TEXT), { x: 36, y: 69, size: 9.2, font: bold, color: advHeadCol })

  if (lhImgs.bottomBar) {
    const bh = 595.28 * (lhImgs.bottomBar.height / Math.max(1, lhImgs.bottomBar.width))
    p1.drawImage(lhImgs.bottomBar, { x: 0, y: 0, width: 595.28, height: bh })
  }

  // Page 2 — Overview, Amenities, Location & Highlights (on Official SWK Corporate Letterhead)
  const hasPage2 =
    theme.showOverview !== false ||
    (theme.showAmenities && ctx.amenities.length > 0) ||
    theme.showSpecs !== false ||
    (theme.showPromo !== false && ctx.promoBenefits.length > 0)

  if (hasPage2) {
    const p2 = pdf.addPage([595.28, 841.89])
    p2.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) })
    drawInteriorLetterheadHeader(p2, font, bold, effTitle, 'EXECUTIVE OVERVIEW, AMENITIES & INVESTMENT HIGHLIGHTS', theme, lhImgs)

    let cy = 742
    if (theme.showOverview !== false) {
      p2.drawText('PROJECT & PORTFOLIO OVERVIEW', { x: 36, y: cy, size: 10.5, font: bold, color: forest })
      cy -= 17
      for (const l of wrapText(ctx.description, font, 9.8, 520).slice(0, 10)) {
        p2.drawText(l, { x: 36, y: cy, size: 9.8, font, color: ink })
        cy -= 14.5
      }
      cy -= 12
    }

    if (theme.showAmenities && ctx.amenities.length > 0) {
      p2.drawText('SIGNATURE AMENITIES & LIFESTYLE', { x: 36, y: cy, size: 10.5, font: bold, color: forest })
      cy -= 17
      ctx.amenities.slice(0, 10).forEach((am, idx) => {
        const col = idx % 2
        const row = Math.floor(idx / 2)
        p2.drawText(toPdfSafeText(`* ${am}`).slice(0, 44), { x: 36 + col * 265, y: cy - row * 16, size: 9.5, font, color: ink })
      })
      cy -= Math.ceil(Math.min(10, ctx.amenities.length) / 2) * 16 + 18
    }

    if (theme.showSpecs !== false && ctx.features.length > 0 && cy > 150) {
      p2.drawText('KEY SPECIFICATIONS & CONNECTIVITY', { x: 36, y: cy, size: 10.5, font: bold, color: forest })
      cy -= 17
      for (const feat of ctx.features.slice(0, 8)) {
        for (const l of wrapText(`- ${feat}`, font, 9.5, 520).slice(0, 2)) {
          if (cy < 150) break
          p2.drawText(l, { x: 36, y: cy, size: 9.5, font, color: muted })
          cy -= 14
        }
      }
      cy -= 10
    }

    if (theme.showPromo !== false && ctx.promoBenefits.length > 0 && cy > 140) {
      p2.drawText('PROMOTION & INVESTOR ADVANTAGES', { x: 36, y: cy, size: 10.5, font: bold, color: forest })
      cy -= 17
      for (const b of ctx.promoBenefits.slice(0, 6)) {
        for (const l of wrapText(`+ ${b}`, font, 9.5, 520).slice(0, 2)) {
          if (cy < 78) break
          p2.drawText(l, { x: 36, y: cy, size: 9.5, font, color: ink })
          cy -= 14
        }
      }
    }
  }

  // Page 3 — Payment Plan / Related Portfolio & UAE Fee Summary (on Official SWK Corporate Letterhead)
  const hasFinancialPage =
    (theme.showPaymentPlan && ctx.payment.rows.length > 0) ||
    ctx.relatedProjects.length > 0 ||
    theme.showFees !== false

  if (hasFinancialPage) {
    const p3 = pdf.addPage([595.28, 841.89])
    p3.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) })
    drawInteriorLetterheadHeader(
      p3,
      font,
      bold,
      `${effTitle} — FINANCIAL SUMMARY`,
      `${ctx.fees.authority} | ZERO TAX RENTAL INCOME & CAPITAL GAINS`,
      theme,
      lhImgs,
    )

    let y3 = 740
    if (theme.showPaymentPlan && ctx.payment.rows.length > 0) {
      p3.drawText(toPdfSafeText(`PAYMENT SCHEDULE: ${ctx.payment.planLabel}`), { x: 36, y: y3, size: 10.5, font: bold, color: forest })
      y3 -= 22
      p3.drawRectangle({ x: 36, y: y3 - 4, width: 523, height: 20, color: forest })
      p3.drawText('MILESTONE', { x: 44, y: y3 + 2, size: 8.5, font: bold, color: rgb(1, 1, 1) })
      p3.drawText('TIMING', { x: 270, y: y3 + 2, size: 8.5, font: bold, color: rgb(1, 1, 1) })
      p3.drawText('%', { x: 415, y: y3 + 2, size: 8.5, font: bold, color: rgb(1, 1, 1) })
      p3.drawText('AMOUNT (AED)', { x: 455, y: y3 + 2, size: 8.5, font: bold, color: rgb(1, 1, 1) })
      y3 -= 24
      ctx.payment.rows.forEach((row, rIdx) => {
        if (y3 < 86) return
        if (rIdx % 2 === 1) p3.drawRectangle({ x: 36, y: y3 - 5, width: 523, height: 19, color: ivory })
        p3.drawText(toPdfSafeText(row.stage).slice(0, 38), { x: 44, y: y3, size: 9, font, color: ink })
        p3.drawText(toPdfSafeText(row.timing).slice(0, 24), { x: 270, y: y3, size: 9, font, color: muted })
        p3.drawText(`${row.pct}%`, { x: 415, y: y3, size: 9, font: bold, color: gold })
        p3.drawText(toPdfSafeText(aed(row.amountAed)), { x: 455, y: y3, size: 9, font: bold, color: ink })
        y3 -= 20
      })
      y3 -= 16
    } else if (ctx.relatedProjects.length > 0) {
      p3.drawText(toPdfSafeText(`FEATURED PROJECTS (${ctx.relatedProjects.length} LINKED IN SWK OS)`), { x: 36, y: y3, size: 10.5, font: bold, color: forest })
      y3 -= 22
      for (const rp of ctx.relatedProjects.slice(0, 12)) {
        const rpPrice = fromCents(rp.price)
        p3.drawText(toPdfSafeText(`* ${rp.title} — ${aed(rpPrice)} (${rp.handover_quarter || (rp.is_off_plan ? 'Off-Plan' : 'Ready')})`).slice(0, 88), { x: 40, y: y3, size: 9.5, font, color: ink })
        y3 -= 17
      }
      y3 -= 16
    }

    // Government Registration & Visa Summary Box — spill to a clean 4th page if needed
    if (theme.showFees !== false) {
      let regPage = p3
      let boxBottom = y3 - 150
      if (boxBottom < 76) {
        regPage = pdf.addPage([595.28, 841.89])
        regPage.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) })
        drawInteriorLetterheadHeader(
          regPage,
          font,
          bold,
          `${effTitle} — REGISTRATION GUIDE`,
          `${ctx.fees.authority} | ZERO TAX RENTAL INCOME & CAPITAL GAINS`,
          theme,
          lhImgs,
        )
        boxBottom = 590
      }
      regPage.drawRectangle({ x: 36, y: boxBottom, width: 523, height: 145, color: ivory, borderColor: rgb(214 / 255, 222 / 255, 230 / 255), borderWidth: 1 })
      regPage.drawRectangle({ x: 36, y: boxBottom, width: 4, height: 145, color: gold })
      const boxTop = boxBottom + 122
      regPage.drawText(toPdfSafeText(`${ctx.emirate.toUpperCase()} GOVERNMENT REGISTRATION & GOLDEN VISA GUIDE`), { x: 48, y: boxTop, size: 10, font: bold, color: forest })
      regPage.drawText(toPdfSafeText(`Authority: ${ctx.fees.authority}`), { x: 48, y: boxTop - 20, size: 9.5, font, color: ink })
      regPage.drawText(toPdfSafeText(`Transfer / Oqood Registration Fee (${ctx.fees.registrationFeePct}%): ${aed(ctx.fees.registrationFeeAed)}`), { x: 48, y: boxTop - 38, size: 9.5, font: bold, color: ink })
      regPage.drawText(toPdfSafeText(`Admin & Trustee Estimate: ${aed(ctx.fees.adminFeeAed + ctx.fees.trusteeFeeAed)}   |   Total Closing Fees: ${aed(ctx.fees.totalClosingFeesAed)}`), { x: 48, y: boxTop - 56, size: 9.5, font, color: muted })
      regPage.drawText(toPdfSafeText(`10-Year UAE Golden Visa (AED 2M+): ${ctx.fees.goldenVisaEligible ? 'ELIGIBLE' : 'Combine with portfolio to reach AED 2M'}`), { x: 48, y: boxTop - 76, size: 9.5, font: bold, color: gold })
      regPage.drawText(toPdfSafeText(`Advisory Desk: ${SWK_COMPANY_NAME} · ${SWK_COMPANY_PHONE} · ${SWK_COMPANY_EMAIL}`), { x: 48, y: boxTop - 98, size: 9, font, color: muted })
    }
  }

  const allPages = pdf.getPages()
  for (let idx = 1; idx < allPages.length; idx++) {
    drawFooter(allPages[idx]!, font, bold, idx + 1, allPages.length, theme, lhImgs)
  }

  return Buffer.from(await pdf.save())
}

export async function buildPaymentPlanPdf(
  rec: Record<string, any>,
  entity: 'properties' | 'units' = 'properties',
  themeOverride?: Partial<BrochureThemeConfig> | null,
): Promise<Buffer> {
  const ctx = resolveEnrichedContext(entity, rec)
  const theme = resolveEffectiveBrochureTheme(rec, themeOverride)
  const effTitle = theme.customTitle || ctx.title
  const effSubtitle = theme.customSubtitle || ctx.subtitle
  assertCatalogPublicSafe(
    {
      title: effTitle,
      subtitle: effSubtitle,
      projectName: ctx.projectName,
      developerName: ctx.developerName,
      communityName: ctx.communityName,
      emirate: ctx.emirate,
      priceLabel: ctx.priceLabel,
      handover: ctx.handover,
      unitMix: ctx.unitMix,
      payment: ctx.payment,
      theme,
    },
    `Payment Plan PDF (${effTitle})`,
  )
  const pdf = await PDFDocument.create({ updateMetadata: false })
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const lhImgs = await embedPdfLetterheadImages(pdf)

  const [pr, pg, pb] = hexToRgbUnit(theme.primaryHex)
  const [ar, ag, ab] = hexToRgbUnit(theme.accentHex)
  const [sr, sg, sb] = hexToRgbUnit(theme.surfaceHex)
  const [ir, ig, ib] = hexToRgbUnit(theme.inkHex)
  const forest = rgb(pr, pg, pb)
  const gold = rgb(ar, ag, ab)
  const ivory = rgb(sr, sg, sb)
  const ink = rgb(ir, ig, ib)
  const muted = rgb(74 / 255, 85 / 255, 104 / 255)

  const page = pdf.addPage([595.28, 841.89])
  page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(1, 1, 1) })
  drawInteriorLetterheadHeader(
    page,
    font,
    bold,
    effTitle,
    'OFFICIAL PAYMENT PLAN & UAE CLOSING FEE SCHEDULE',
    theme,
    lhImgs,
  )

  // Subject bar matching SWK letterhead
  page.drawRectangle({ x: 36, y: 722, width: 523, height: 30, color: ivory })
  page.drawRectangle({ x: 36, y: 722, width: 3.5, height: 30, color: gold })
  page.drawText(toPdfSafeText(`${effSubtitle}  |  ${ctx.unitMix}`).slice(0, 92), { x: 46, y: 733, size: 9.2, font: bold, color: forest })

  // Summary KPIs
  let y = 696
  const boxes = [
    ['STARTING PRICE', ctx.priceLabel],
    ['PAYMENT PLAN', ctx.payment.planLabel.split('(')[0].trim()],
    ['HANDOVER', ctx.handover || 'Ready'],
    [`${ctx.emirate === 'Abu Dhabi' ? 'ADM' : 'DLD'} FEE (${ctx.fees.registrationFeePct}%)`, aed(ctx.fees.registrationFeeAed)],
  ]
  boxes.forEach(([k, v], i) => {
    const bx = 36 + i * 132
    page.drawRectangle({ x: bx, y: y - 34, width: 124, height: 50, color: ivory, borderColor: rgb(214 / 255, 222 / 255, 230 / 255), borderWidth: 0.8 })
    page.drawRectangle({ x: bx, y: y + 13, width: 124, height: 3, color: gold })
    page.drawText(toPdfSafeText(k), { x: bx + 8, y: y - 1, size: 7.2, font: bold, color: gold })
    page.drawText(toPdfSafeText(v).slice(0, 18), { x: bx + 8, y: y - 20, size: 10.2, font: bold, color: forest })
  })

  // Milestone Table
  y = 634
  page.drawText('INSTALLMENT & MILESTONE BREAKDOWN', { x: 36, y, size: 10.5, font: bold, color: forest })
  y -= 22
  page.drawRectangle({ x: 36, y: y - 6, width: 523, height: 22, color: forest })
  page.drawText('#', { x: 44, y: y + 1, size: 8.5, font: bold, color: rgb(1, 1, 1) })
  page.drawText('PAYMENT MILESTONE', { x: 64, y: y + 1, size: 8.5, font: bold, color: rgb(1, 1, 1) })
  page.drawText('TIMING', { x: 300, y: y + 1, size: 8.5, font: bold, color: rgb(1, 1, 1) })
  page.drawText('SHARE', { x: 425, y: y + 1, size: 8.5, font: bold, color: rgb(1, 1, 1) })
  page.drawText('AMOUNT (AED)', { x: 472, y: y + 1, size: 8.5, font: bold, color: rgb(1, 1, 1) })
  y -= 26

  ctx.payment.rows.forEach((row, idx) => {
    if (idx % 2 === 1) page.drawRectangle({ x: 36, y: y - 6, width: 523, height: 22, color: ivory })
    page.drawText(String(idx + 1), { x: 44, y, size: 9, font: bold, color: gold })
    page.drawText(toPdfSafeText(row.stage).slice(0, 40), { x: 64, y, size: 9, font, color: ink })
    page.drawText(toPdfSafeText(row.timing).slice(0, 22), { x: 300, y, size: 9, font, color: muted })
    page.drawText(`${row.pct}%`, { x: 425, y, size: 9, font: bold, color: gold })
    page.drawText(toPdfSafeText(aed(row.amountAed)), { x: 472, y, size: 9, font: bold, color: ink })
    y -= 23
  })

  // Total row
  page.drawRectangle({ x: 36, y: y - 8, width: 523, height: 24, color: rgb(235 / 255, 241 / 255, 246 / 255) })
  page.drawText('TOTAL PURCHASE PRICE (100%)', { x: 64, y, size: 9.5, font: bold, color: forest })
  page.drawText(toPdfSafeText(aed(ctx.price)), { x: 472, y, size: 10, font: bold, color: forest })
  y -= 40

  // Government Closing Fees
  if (theme.showFees !== false) {
    page.drawText(toPdfSafeText(`${ctx.emirate.toUpperCase()} CLOSING COSTS (${ctx.fees.authority})`), { x: 36, y, size: 10.5, font: bold, color: forest })
    y -= 20
    const feeLines = [
      [`${ctx.emirate === 'Abu Dhabi' ? 'ADM' : 'DLD'} Registration Fee (${ctx.fees.registrationFeePct}%)`, aed(ctx.fees.registrationFeeAed)],
      ['Title Deed / Oqood Administration Fee', aed(ctx.fees.adminFeeAed)],
      ...(ctx.fees.trusteeFeeAed > 0 ? [['Registration Trustee Office Fee (incl. VAT)', aed(ctx.fees.trusteeFeeAed)]] : []),
      ['Total Estimated Government Closing Costs', aed(ctx.fees.totalClosingFeesAed)],
      ['Grand Total Acquisition Outlay (Price + Closing Fees)', aed(ctx.price + ctx.fees.totalClosingFeesAed)],
    ]
    for (const [label, val] of feeLines) {
      page.drawText(toPdfSafeText(label), { x: 44, y, size: 9.5, font, color: ink })
      page.drawText(toPdfSafeText(val), { x: 430, y, size: 9.5, font: bold, color: forest })
      y -= 18
    }
    y -= 16
  }

  // Mortgage Guide
  if (theme.showMortgage !== false && y > 100) {
    page.drawText('INDICATIVE UAE BANK MORTGAGE BENCHMARK (25-YEAR TENURE @ 3.99% FIXED)', { x: 36, y, size: 10, font: bold, color: forest })
    y -= 18
    const loan = Math.round(ctx.price * 0.8)
    const r = 0.0399 / 12
    const monthly = loan > 0 ? Math.round((loan * r * Math.pow(1 + r, 300)) / (Math.pow(1 + r, 300) - 1)) : 0
    page.drawText(toPdfSafeText(`80% LTV Financing: ${aed(loan)}   |   20% Equity: ${aed(Math.round(ctx.price * 0.2))}   |   Est. Monthly: ${aed(monthly)}/mo`), { x: 44, y, size: 9.5, font, color: ink })
    y -= 18
    page.drawText(toPdfSafeText(`Golden Visa Eligibility: ${ctx.fees.goldenVisaEligible ? 'YES — Qualifies for 10-Year UAE Golden Visa' : ctx.fees.investorVisaEligible ? 'Qualifies for 2-Year Investor Visa (AED 750K+)' : 'Standard Freehold Ownership'}`), { x: 44, y, size: 9.5, font: bold, color: gold })
  }

  drawFooter(page, font, bold, 1, 1, theme, lhImgs)
  return Buffer.from(await pdf.save())
}

export function buildCatalogDeckPptx(
  entity: CatalogKitEntity,
  rec: Record<string, any>,
  themeOverride?: Partial<BrochureThemeConfig> | null,
): Buffer {
  const ctx = resolveEnrichedContext(entity, rec)
  const theme = resolveEffectiveBrochureTheme(rec, themeOverride)
  const effTitle = theme.customTitle || ctx.title
  const effSubtitle = theme.customSubtitle || ctx.subtitle
  const effPromoHeadline = theme.customPromoHeadline || ctx.promoHeadline
  const footer = `${theme.footerNote ? `${theme.footerNote} · ` : ''}${SWK_COMPANY_NAME} · RERA ORN ${SWK_RERA_ORN} · ${SWK_COMPANY_PHONE} · ${SWK_OFFICIAL_WEBSITES_TEXT}`

  const slides: PptxSlideSpec[] = [
    {
      dark: true,
      eyebrow: `${theme.headerTagline.toUpperCase()} · ${ctx.emirate.toUpperCase()} REAL ESTATE`,
      title: effTitle,
      subtitle: theme.clientName ? `${effSubtitle} · Prepared for ${theme.clientName}` : effSubtitle,
      metrics: [
        { label: 'Starting / Guide', value: ctx.priceLabel },
        { label: 'Emirate', value: ctx.emirate },
        { label: 'Handover / Yield', value: ctx.handover || `~${ctx.yieldPct}% Yield` },
        { label: 'Registration', value: `${ctx.fees.registrationFeePct}% ${ctx.emirate === 'Abu Dhabi' ? 'ADM' : 'DLD'}` },
      ],
      footer,
    },
    ...(theme.showOverview !== false
      ? [
          {
            eyebrow: '01 · EXECUTIVE OVERVIEW',
            title: `Why ${effTitle}`,
            subtitle: effPromoHeadline || effSubtitle,
            bullets: [
              ctx.description.slice(0, 260),
              `Unit Mix & Positioning: ${ctx.unitMix}`,
              ...(theme.showSpecs !== false ? ctx.features.slice(0, 5) : []),
            ],
            footer,
          },
        ]
      : []),
    ...(theme.showPaymentPlan
      ? [
          {
            eyebrow: '02 · PAYMENT PLAN & FINANCIAL STRUCTURE',
            title: `${ctx.emirate} Investment & Fee Breakdown`,
            subtitle: ctx.payment.planLabel,
            metrics: [
              { label: 'Purchase Guide', value: ctx.priceLabel },
              { label: `${ctx.emirate === 'Abu Dhabi' ? 'ADM' : 'DLD'} Fee`, value: `${ctx.fees.registrationFeePct}% (${aed(ctx.fees.registrationFeeAed)})` },
              { label: 'Est. Gross Yield', value: `~${ctx.yieldPct}% p.a.` },
              { label: 'Golden Visa', value: ctx.fees.goldenVisaEligible ? '10-Yr Eligible' : 'AED 2M+ Rule' },
            ],
            bullets: ctx.payment.rows.length
              ? ctx.payment.rows.map(r => `${r.stage} (${r.timing}): ${r.pct}% — ${aed(r.amountAed)}`)
              : ctx.relatedProjects.slice(0, 6).map(rp => `${rp.title} — ${rp.handover_quarter || 'Ready'}`),
            footer,
          },
        ]
      : []),
    ...(theme.showAmenities
      ? [
          {
            eyebrow: '03 · LIFESTYLE, AMENITIES & CONNECTIVITY',
            title: 'Curated Amenities & Community Advantage',
            columns: [
              { heading: 'Signature Amenities', items: ctx.amenities.slice(0, 8) },
              { heading: 'Key Highlights & Access', items: (ctx.features.length ? ctx.features : ctx.promoBenefits).slice(0, 8) },
            ],
            footer,
          },
        ]
      : []),
    ...(theme.showPromo !== false
      ? [
          {
            eyebrow: '04 · OFF-PLAN LAUNCH & PROMOTION',
            title: ctx.promoBadge || 'Direct Developer Priority Allocation',
            subtitle: 'Zero Buyer Commission · DLD / ADM Escrow Protected · Full Documentation Pack',
            bullets: ctx.promoBenefits,
            footer,
          },
        ]
      : []),
    {
      dark: true,
      eyebrow: '05 · PRIVATE CLIENT ADVISORY DESK',
      title: 'Reserve Your Priority Allocation Today',
      subtitle: `${SWK_COMPANY_NAME} — Your Trusted Dubai & Abu Dhabi Real Estate Partner`,
      bullets: [
        `Direct Advisory Line & WhatsApp: ${SWK_COMPANY_PHONE}`,
        `Official Email: ${SWK_COMPANY_EMAIL}`,
        `Head Office: ${SWK_COMPANY_ADDRESS}`,
        `RERA ORN: ${SWK_RERA_ORN} | DED License: ${SWK_TRADE_LICENSE}`,
        `Websites: ${SWK_OFFICIAL_WEBSITES_TEXT}`,
      ],
      footer,
    },
  ]

  assertCatalogPublicSafe(slides, `PPTX Deck (${effTitle})`)
  return buildPptxBuffer(slides, {
    primary: hexNoHash(theme.primaryHex, '0A192F'),
    accent: hexNoHash(theme.accentHex, '144272'),
    surface: hexNoHash(theme.surfaceHex, 'F4F7FA'),
    ink: hexNoHash(theme.inkHex, '1A202C'),
  })
}

export function buildCatalogSocialKit(entity: CatalogKitEntity, rec: Record<string, any>, shareUrl?: string): SocialKitBundle {
  const ctx = resolveEnrichedContext(entity, rec)
  const safeShareUrl = shareUrl ? (safeCatalogUrl(shareUrl) ?? undefined) : undefined
  const bundle = generateSocialMediaKit({
    entity,
    title: ctx.title,
    projectName: ctx.projectName,
    developerName: ctx.developerName,
    communityName: ctx.communityName,
    emirate: ctx.emirate,
    priceLabel: ctx.priceLabel,
    paymentPlan: ctx.payment.planLabel,
    handover: ctx.handover,
    yieldPct: ctx.yieldPct,
    unitMix: ctx.unitMix,
    promoBadge: ctx.promoBadge,
    promoHeadline: ctx.promoHeadline,
    amenities: ctx.amenities,
    highlights: ctx.promoBenefits,
    isOffPlan: ctx.isOffPlan,
    shareUrl: safeShareUrl,
  })
  assertCatalogPublicSafe(bundle, `Social Kit (${ctx.title})`)
  return bundle
}

export function buildCatalogKitManifest(entity: CatalogKitEntity, rec: Record<string, any>) {
  const id = Number(rec.id)
  const ctx = resolveEnrichedContext(entity, rec)
  const social = buildCatalogSocialKit(entity, rec)
  const base = `/api/catalog-kit/${entity}/${id}`
  const isCustomSafeUrl = (u: unknown) => {
    const clean = safeCatalogUrl(u)
    return !!clean && !clean.startsWith('/api/catalog-kit/')
  }
  const uploadedBrochure = isCustomSafeUrl(rec.brochure_url) ? safeCatalogUrl(rec.brochure_url) : safeCatalogUrl(ctx.media.find(m => m.kind === 'brochure' && isCustomSafeUrl(m.url))?.url)
  const uploadedPayPlan = isCustomSafeUrl(rec.payment_plan_pdf_url) ? safeCatalogUrl(rec.payment_plan_pdf_url) : safeCatalogUrl(ctx.media.find(m => m.kind === 'payment_plan' && isCustomSafeUrl(m.url))?.url)
  const uploadedPpt = isCustomSafeUrl(rec.ppt_url) ? safeCatalogUrl(rec.ppt_url) : safeCatalogUrl(ctx.media.find(m => m.kind === 'ppt' && isCustomSafeUrl(m.url))?.url)
  const manifest = {
    entity,
    id,
    title: ctx.title,
    subtitle: ctx.subtitle,
    emirate: ctx.emirate,
    developerName: ctx.developerName,
    communityName: ctx.communityName,
    isOffPlan: ctx.isOffPlan,
    price: ctx.price,
    priceLabel: ctx.priceLabel,
    handover: ctx.handover,
    yieldPct: ctx.yieldPct,
    unitMix: ctx.unitMix,
    amenities: ctx.amenities,
    features: ctx.features,
    images: ctx.images.map(safeCatalogUrl).filter((u): u is string => Boolean(u)),
    brochureUrl: uploadedBrochure || `${base}/brochure.pdf`,
    generatedBrochureUrl: `${base}/brochure.pdf`,
    paymentPlanUrl: (entity === 'properties' || entity === 'units') ? (uploadedPayPlan || `${base}/payment-plan.pdf`) : null,
    generatedPaymentPlanUrl: (entity === 'properties' || entity === 'units') ? `${base}/payment-plan.pdf` : null,
    pptUrl: uploadedPpt || `${base}/deck.pptx`,
    generatedPptUrl: `${base}/deck.pptx`,
    socialUrl: `${base}/social`,
    theme: resolveEffectiveBrochureTheme(rec),
    videoUrl: safeCatalogUrl(rec.video_url),
    virtualTourUrl: safeCatalogUrl(rec.virtual_tour_url),
    model3dUrl: safeCatalogUrl(rec.model_3d_url),
    floorPlanUrl: safeCatalogUrl(rec.floor_plan_url),
    promo: {
      badge: ctx.promoBadge,
      headline: ctx.promoHeadline,
      benefits: ctx.promoBenefits,
    },
    paymentBreakdown: ctx.payment,
    emirateFeeSummary: ctx.fees,
    social,
  }
  assertCatalogPublicSafe(manifest, `Catalog Kit Manifest (${ctx.title})`)
  return manifest
}
