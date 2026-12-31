// Unit tests for shared Off-Plan Showcase types, WhatsApp broadcast formatter & signed ref helper.
import assert from 'node:assert/strict'

process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-showcase-secret-0123456789abcdef'

const { normalizeShowcaseSlug, showcasePath } = await import('../src/shared/offplan-showcase')
const { buildOffPlanWhatsAppMessage, formatCompactAed, pickProjectMoodEmoji } = await import('../src/shared/whatsapp-offplan-message')
const { signShowcaseRef, verifyShowcaseRef } = await import('../src/server/lib/showcase-ref')

// 1. Slug & URL helpers
assert.equal(normalizeShowcaseSlug('KYOMI Residences by ANAX'), 'kyomi-residences-by-anax')
assert.equal(normalizeShowcaseSlug('  The Arts District — Binghatti! '), 'the-arts-district-binghatti')
assert.equal(showcasePath('kyomi-by-anax'), '/p/kyomi-by-anax')
assert.equal(
  showcasePath('kyomi-by-anax', { by: 'Tariq Khan', ref: '7.abcdef012345' }),
  '/p/kyomi-by-anax?by=Tariq%20Khan&ref=7.abcdef012345',
)

// 2. Compact AED formatting
assert.equal(formatCompactAed(560_000), 'AED 560K')
assert.equal(formatCompactAed(921_500), 'AED 922K')
assert.equal(formatCompactAed(1_600_000), 'AED 1.6M')
assert.equal(formatCompactAed(1_650_000), 'AED 1.65M')
assert.equal(formatCompactAed(15_000_000), 'AED 15M')

// 3. Mood emoji selection
assert.equal(pickProjectMoodEmoji('Waterfront Living in Maritime City'), '🌊')
assert.equal(pickProjectMoodEmoji('Golf Villas at Cedarwood Estates'), '🌿')
assert.equal(pickProjectMoodEmoji('Luxury Tower in Business Bay'), '🏙️')
assert.equal(pickProjectMoodEmoji('Boutique Modern Living in Warsan Fourth'), '✨')

// 4. Exact KYOMI broadcast template
const kyomiMsg = buildOffPlanWhatsAppMessage({
  title: 'KYOMI Residences by ANAX',
  subtitle: 'Boutique Modern Living',
  community: 'Warsan Fourth',
  emirate: 'Dubai',
  unitTypes: ['Studio', '1 BHK', '2 BHK', 'Retail'],
  typePrices: [
    { label: 'Studio', priceAed: 560_000 },
    { label: '1 BHK', priceAed: 921_500 },
    { label: '2 BHK', priceAed: 1_600_000 },
  ],
  fromPriceAed: 560_000,
  pricingSource: 'developer_launch',
  paymentPlanLabel: '30/70',
  bookingPct: 10,
  handover: 'Q4 2027',
  eoiSummary: 'Studio & 1 BHK AED 50K | 2 BHK AED 100K',
  highlights: [
    'Resort Swimming Pool',
    'Rooftop Outdoor Cinema',
    'Indoor & Outdoor Gym',
    'Outdoor Yoga Deck',
    'Zen Garden',
    '5 Min to Blue Line Metro',
  ],
  url: 'https://os.swk.properties/p/kyomi-by-anax',
})

assert.ok(kyomiMsg.includes('✨ KYOMI RESIDENCES BY ANAX ✨'), 'missing emoji uppercase title')
assert.ok(kyomiMsg.includes('Boutique Modern Living in Warsan Fourth, Dubai'), 'missing subtitle/location')
assert.ok(kyomiMsg.includes('🏢 Studio | 1 BHK | 2 BHK | Retail'), 'missing unit mix')
assert.ok(kyomiMsg.includes('💰 Studio from AED 560K | 1 BHK from AED 922K | 2 BHK from AED 1.6M'), `unexpected price line:\n${kyomiMsg}`)
assert.ok(kyomiMsg.includes('📆 30/70 Payment Plan | Handover Q4 2027'), 'missing plan/handover')
assert.ok(kyomiMsg.includes('🎯 EOI: Studio & 1 BHK AED 50K | 2 BHK AED 100K'), 'missing EOI')
assert.ok(kyomiMsg.includes('✨ Project Highlights\nResort Swimming Pool • Rooftop Outdoor Cinema'), 'missing highlights')
assert.ok(kyomiMsg.includes('🔗 https://os.swk.properties/p/kyomi-by-anax'), 'missing link')
assert.ok(kyomiMsg.includes('SWK PROPERTIES'), 'missing company name')
assert.ok(kyomiMsg.includes('📞 +971 55 155 4680'), 'missing canonical company phone')
assert.ok(kyomiMsg.includes('✉️ info@swkpropertiesuae.com'), 'missing canonical email')
assert.ok(kyomiMsg.includes('Pay 10% and get priority allocation of units. Submit your EOI today!'), 'missing EOI closer')

// 5. Optional phone hide toggle
const noPhoneMsg = buildOffPlanWhatsAppMessage(
  {
    title: 'KYOMI Residences by ANAX',
    community: 'Warsan Fourth',
    emirate: 'Dubai',
    url: 'https://os.swk.properties/p/kyomi-by-anax',
  },
  { includePhone: false },
)
assert.ok(!noPhoneMsg.includes('📞'), 'includePhone=false must omit phone line')
assert.ok(noPhoneMsg.includes('SWK PROPERTIES') && noPhoneMsg.includes('✉️ info@swkpropertiesuae.com'))

// 6. DLD registered median disclosure (Review Focus #4)
const dldMsg = buildOffPlanWhatsAppMessage({
  title: 'Azizi Venice 14 by Azizi',
  community: 'Dubai South',
  emirate: 'Dubai',
  unitTypes: ['Studio', '1 BHK'],
  typePrices: [
    { label: 'Studio', priceAed: 580_000 },
    { label: '1 BHK', priceAed: 1_050_000 },
  ],
  pricingSource: 'dld_median',
  paymentPlanLabel: '40/60',
  handover: 'Q1 2028',
  url: 'https://os.swk.properties/p/azizi-venice-14',
})
assert.ok(dldMsg.includes('(DLD median guide)'), `DLD median disclosure missing:\n${dldMsg}`)

// 7. Sparse newly added project (Review Focus #1)
const sparseMsg = buildOffPlanWhatsAppMessage({
  title: 'New Staff Tower',
  community: 'JVC',
  emirate: 'Dubai',
  fromPriceAed: null,
  pricingSource: 'on_request',
  url: 'https://os.swk.properties/p/os-999',
})
assert.ok(!/NaN|undefined|AED 0\b/i.test(sparseMsg), `sparse message contains invalid token:\n${sparseMsg}`)
assert.ok(sparseMsg.includes('Prices on request'), `sparse message missing on-request fallback:\n${sparseMsg}`)

// 8. Developer contact scrubbing (Review Focus #3)
const leakyMsg = buildOffPlanWhatsAppMessage({
  title: 'KYOMI Residences by ANAX',
  subtitle: 'Call 800 ANAX or +971 50 999 8888 or sales@anaxdevelopments.com',
  community: 'Warsan Fourth',
  emirate: 'Dubai',
  highlights: ['Direct 800-2629 desk', 'Pool'],
  url: 'https://os.swk.properties/p/kyomi-by-anax',
})
assert.ok(!/800[\s-]*ANAX|800[\s-]*2629|999\s*8888|anaxdevelopments\.com/i.test(leakyMsg), `developer contact leaked:\n${leakyMsg}`)

// 9. Signed ref anti-spoofing (Review Focus #2)
const sig = signShowcaseRef(42)
assert.match(sig, /^42\.[0-9a-f]{12}$/)
assert.equal(verifyShowcaseRef(sig), 42)
assert.equal(verifyShowcaseRef('42.000000000000'), null)
assert.equal(verifyShowcaseRef(`43.${sig.split('.')[1]}`), null)
assert.equal(verifyShowcaseRef(''), null)
assert.equal(verifyShowcaseRef(null), null)
assert.equal(verifyShowcaseRef('abc.def'), null)

console.log('offplan-showcase-unit: ok')
process.exit(0)
