/**
 * Dedicated WhatsApp Broadcast Message Formatter for every SWK Properties Off-Plan Showcase Link.
 * Produces the exact high-converting SWK emoji broadcast template, enforces canonical SWK contacts
 * via `ourContactOnly()`, scrubs developer toll-free lines, and clearly discloses DLD medians.
 */
import { clientContact, ourContactOnly } from './client-contact'
import { SWK_COMPANY_EMAIL } from './corporate-footer'
import type { PricingSource } from './offplan-showcase'

export interface WhatsAppTypePrice {
  label: string
  priceAed: number | null
}

export interface WhatsAppBroadcastInput {
  title: string
  subtitle?: string | null
  community: string
  emirate?: string | null
  emoji?: string | null
  unitTypes?: string[]
  typePrices?: WhatsAppTypePrice[]
  fromPriceAed?: number | null
  pricingSource?: PricingSource
  hasDldMedianPrices?: boolean
  paymentPlanLabel?: string | null
  bookingPct?: number | null
  handover?: string | null
  eoiSummary?: string | null
  highlights?: string[]
  url: string
  closerLine?: string | null
}

export interface WhatsAppBroadcastOptions {
  includePhone?: boolean
  advisorName?: string | null
}

const DEVELOPER_TOLLFREE = /\b800[\s-]*(?:[A-Z]{3,10}|\d{3,6})\b/gi

function scrubDeveloperText(raw: string): string {
  return ourContactOnly(raw)
    .replace(DEVELOPER_TOLLFREE, 'SWK Advisory')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function formatCompactAed(aed: number): string {
  if (!Number.isFinite(aed) || aed <= 0) return ''
  if (aed >= 1_000_000) {
    const m = aed / 1_000_000
    const formatted = (Math.round(m * 100) / 100).toString()
    return `AED ${formatted}M`
  }
  if (aed >= 1_000) {
    const k = Math.round(aed / 1_000)
    return `AED ${k}K`
  }
  return `AED ${Math.round(aed).toLocaleString('en-US')}`
}

export function pickProjectMoodEmoji(contextText: string): string {
  const s = contextText.toLowerCase()
  if (/(business bay|downtown|sheikh zayed|difc|financial|trade centre|burj)/.test(s)) {
    return '🏙️'
  }
  if (/(waterfront|maritime|island|beach|lagoon|creek|sea|marina|harbour|harbor|coast|palm|ocean|canal|venice|shore)/.test(s)) {
    return '🌊'
  }
  if (/(villa|townhouse|estate|golf|garden|woods|park|forest|green|oasis|hills|meadow|valley|reserve)/.test(s)) {
    return '🌿'
  }
  if (/(tower|skyline|suites|central)/.test(s)) {
    return '🏙️'
  }
  return '✨'
}

export function buildOffPlanWhatsAppMessage(
  input: WhatsAppBroadcastInput,
  opts?: WhatsAppBroadcastOptions,
): string {
  const includePhone = opts?.includePhone !== false
  const contact = clientContact(opts?.advisorName)
  const titleClean = scrubDeveloperText(input.title || 'SWK Off-Plan Launch')
  const communityClean = scrubDeveloperText(input.community || 'Dubai')
  const emirateClean = scrubDeveloperText(input.emirate || 'Dubai')
  const placeLine = communityClean.toLowerCase().includes(emirateClean.toLowerCase())
    ? communityClean
    : `${communityClean}, ${emirateClean}`
  const subtitleRaw = scrubDeveloperText(input.subtitle || '')
  const subtitleLine = subtitleRaw
    ? subtitleRaw.toLowerCase().includes(communityClean.toLowerCase())
      ? subtitleRaw
      : `${subtitleRaw} in ${placeLine}`
    : `Signature Off-Plan Living in ${placeLine}`

  const emoji =
    (input.emoji && input.emoji.trim()) ||
    pickProjectMoodEmoji(`${titleClean} ${subtitleRaw} ${communityClean}`)

  const unitTypes = (input.unitTypes || []).map(u => scrubDeveloperText(u)).filter(Boolean)
  const pricedTypes = (input.typePrices || []).filter(
    t => t.label && typeof t.priceAed === 'number' && Number.isFinite(t.priceAed) && t.priceAed > 0,
  )

  const showMedianDisclosure = input.pricingSource === 'dld_median' || Boolean(input.hasDldMedianPrices)
  const medianSuffix = showMedianDisclosure ? " (DLD median guide) — confirm today's developer price" : ''
  let priceLine = ''
  if (pricedTypes.length > 0) {
    priceLine =
      pricedTypes
        .slice(0, 5)
        .map(t => `${scrubDeveloperText(t.label)} from ${formatCompactAed(t.priceAed!)}`)
        .join(' | ') + medianSuffix
  } else if (typeof input.fromPriceAed === 'number' && Number.isFinite(input.fromPriceAed) && input.fromPriceAed > 0) {
    priceLine = `Starting from ${formatCompactAed(input.fromPriceAed)}${medianSuffix}`
  } else {
    priceLine = "Prices on request — ask for today's developer availability"
  }

  const planParts: string[] = []
  const planClean = scrubDeveloperText(input.paymentPlanLabel || '')
  if (planClean) {
    planParts.push(/plan/i.test(planClean) ? planClean : `${planClean} Payment Plan`)
  } else {
    planParts.push('Flexible Developer Payment Plan')
  }
  const handoverClean = scrubDeveloperText(input.handover || '')
  if (handoverClean) {
    planParts.push(/handover/i.test(handoverClean) ? handoverClean : `Handover ${handoverClean}`)
  }

  const eoiClean =
    scrubDeveloperText(input.eoiSummary || '') ||
    'Priority EOI Allocation Now Open — 0% Buyer Commission'

  const highlights = (input.highlights || [])
    .map(h => scrubDeveloperText(h))
    .filter(Boolean)
    .slice(0, 6)

  const bookingPct =
    typeof input.bookingPct === 'number' && Number.isFinite(input.bookingPct) && input.bookingPct > 0
      ? Math.round(input.bookingPct)
      : null
  const closer =
    scrubDeveloperText(input.closerLine || '') ||
    (bookingPct
      ? `Pay ${bookingPct}% and get priority allocation of units. Submit your EOI today!`
      : 'Reserve your preferred unit with 0% buyer fee. Submit your EOI today!')

  const contactLines = [
    '📲 For inquiries, contact:',
    opts?.advisorName && contact.name !== 'Shabib Siraj'
      ? `SWK PROPERTIES · ${contact.name}`
      : 'SWK PROPERTIES',
    ...(includePhone ? [`📞 ${contact.phone}`] : []),
    `✉️ ${SWK_COMPANY_EMAIL}`,
  ]

  const blocks: string[] = [
    `${emoji} ${titleClean.toUpperCase()} ${emoji}\n${subtitleLine}`,
    [
      unitTypes.length ? `🏢 ${unitTypes.join(' | ')}` : '',
      `💰 ${priceLine}`,
      `📆 ${planParts.join(' | ')}`,
      `🎯 EOI: ${eoiClean}`,
    ]
      .filter(Boolean)
      .join('\n'),
  ]

  if (highlights.length) {
    blocks.push(`✨ Project Highlights\n${highlights.join(' • ')} & more`)
  }

  blocks.push(
    `👉 Explore full listing, unit finder, floor plans, photos, films, brochure, PPT & payment plan here:\n🔗 ${String(input.url || '').trim()}`,
  )
  blocks.push(contactLines.join('\n'))
  blocks.push(closer)

  return ourContactOnly(blocks.join('\n\n')).replace(DEVELOPER_TOLLFREE, 'SWK Advisory')
}
