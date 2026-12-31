// Unit tests for shared Off-Plan Showcase types, mood symbol & signed ref helper.
import assert from 'node:assert/strict'

process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-showcase-secret-0123456789abcdef'

const { normalizeShowcaseSlug, showcasePath } = await import('../src/shared/offplan-showcase')
const { pickProjectMoodEmoji } = await import('../src/shared/whatsapp-offplan-message')
const { signShowcaseRef, verifyShowcaseRef } = await import('../src/server/lib/showcase-ref')

// 1. Slug & URL helpers
assert.equal(normalizeShowcaseSlug('KYOMI Residences by ANAX'), 'kyomi-residences-by-anax')
assert.equal(normalizeShowcaseSlug('  The Arts District — Binghatti! '), 'the-arts-district-binghatti')
assert.equal(showcasePath('kyomi-by-anax'), '/p/kyomi-by-anax')
assert.equal(
  showcasePath('kyomi-by-anax', { by: 'Tariq Khan', ref: '7.abcdef012345' }),
  '/p/kyomi-by-anax?by=Tariq%20Khan&ref=7.abcdef012345',
)

// 3. Mood emoji selection
assert.equal(pickProjectMoodEmoji('Waterfront Living in Maritime City'), '🌊')
assert.equal(pickProjectMoodEmoji('Golf Villas at Cedarwood Estates'), '🌿')
assert.equal(pickProjectMoodEmoji('Luxury Tower in Business Bay'), '🏙️')
assert.equal(pickProjectMoodEmoji('Boutique Modern Living in Warsan Fourth'), '✨')

// the message itself: tests/launch-pages.ts and tests/offplan-showcase.ts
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
