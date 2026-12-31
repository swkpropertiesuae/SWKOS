import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-showcase-api-'))
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.NODE_ENV = 'test'
process.env.APP_SECRET = 'test-showcase-api-secret-2026'

const { ensureDirs } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { createRecord, getDef, SYSTEM_CTX } = await import('../src/server/engine')
const { runUaeCatalogMigrationAndSeed } = await import('../src/server/domain/uae-catalog-sync')
const { seedTrendingProjects } = await import('../src/server/domain/trending')
const { applyLaunchPages } = await import('../src/server/domain/launch-pages')
const { seedShowcaseLaunches } = await import('../src/server/domain/showcase-seed')
const { buildApp } = await import('../src/server/app')
const { buildPromoOgMeta } = await import('../src/server/routes/promo')
const { DLD_MEDIAN_DISCLOSURE } = await import('../src/shared/offplan-showcase')
const { TRENDING } = await import('../src/shared/uae-catalog/trending')
const { LAUNCH_PAGES } = await import('../src/shared/uae-catalog/launch-pages')

ensureDirs()
syncSchema()
await seedReference()
await runUaeCatalogMigrationAndSeed({ seedProjects: true })
seedTrendingProjects()
applyLaunchPages()
seedShowcaseLaunches()

// Pick an active staff user for authenticated sign-link test
const staff = q.get<any>(`SELECT id, email, name FROM users WHERE deleted_at IS NULL AND party_id IS NULL ORDER BY id ASC LIMIT 1`)!
assert.ok(staff, 'Must have at least one staff user')
const { createSession } = await import('../src/server/auth')
const { token: staffCookie } = createSession(staff.id)

// Create a fresh staff-added off-plan project with NO promoter_name and a raw /api/files/ brochure_url
const customProp = createRecord(
  getDef('properties'),
  {
    title: 'SWK Custom Waterfront Launch',
    project_name: 'SWK Custom Waterfront',
    property_type: 'Apartment',
    status: 'Available',
    is_off_plan: true,
    emirate: 'Dubai',
    community_id: 'Dubai Maritime City',
    developer_id: 'SWK Partner Dev',
    price: 1_850_000,
    handover_quarter: 'Q4 2029',
    payment_plan: '60/40',
    unit_mix: '1BR & 2BR Waterfront Suites',
    brochure_url: '/api/files/99999/download',
    payment_plan_pdf_url: '/api/files/99998/download',
    ppt_url: '/api/files/99997/download',
    amenities: 'Infinity Pool\nPadel Court\nPrivate Cinema',
    description: 'Waterfront residential tower in Dubai Maritime City.',
  },
  SYSTEM_CTX,
)

const app = await buildApp()
try {
  // 1. KYOMI by ANAX flagship showcase
  const rKyomi = await app.inject({ method: 'GET', url: '/api/public/promo/kyomi-by-anax' })
  assert.equal(rKyomi.statusCode, 200, `Expected 200 for kyomi-by-anax, got ${rKyomi.statusCode}: ${rKyomi.body}`)
  const kyomi = rKyomi.json()
  assert.equal(kyomi.slug, 'kyomi-by-anax')
  assert.equal(kyomi.showcase.pricingSource, 'developer_launch')
  assert.equal(kyomi.showcase.unitCatalog.length, 11, 'KYOMI should expose all 11 unit types')
  assert.equal(kyomi.showcase.paymentSchedule.milestones.length, 5, 'KYOMI should expose 5 milestones')
  assert.equal(kyomi.showcase.location.destinations.length, 20, 'KYOMI should expose 20 drive times')
  assert.ok(kyomi.showcase.whatsappMessage.includes('SWK PROPERTIES'))
  assert.ok(kyomi.showcase.whatsappMessage.includes('info@swkpropertiesuae.com'))
  assert.ok(!/800\s*anax|anaxdevelopments\.com/i.test(JSON.stringify(kyomi)), 'Zero ANAX contact leak in KYOMI payload')
  assert.ok(kyomi.showcase.downloads.brochurePdf.includes('/api/public/promo/kyomi-by-anax/brochure.pdf'))

  // 2. The Arts District by Binghatti unification + backward compatibility
  const rArts = await app.inject({ method: 'GET', url: '/api/public/promo/the-arts-district-by-binghatti' })
  assert.equal(rArts.statusCode, 200)
  const arts = rArts.json()
  assert.equal(arts.typologies.length, 3, 'Arts District legacy typologies must remain length 3')
  assert.equal(arts.dldProof.length, 4, 'Arts District dldProof must remain length 4')
  assert.equal(arts.showcase.goldenVisaBundle?.totalPriceAed, 2_150_000)

  // 3. Partner flagships (V-Suites, The Hudson, Zoya, Acube Zeta, Imtiaz Archive)
  for (const slug of ['v-suites-by-anax', 'the-hudson-by-crystal', 'mirari-lagoons-by-zoya', 'eterea-by-zoya', 'zeta-by-acube', 'the-archive-by-imtiaz', 'reef-998-by-reef', 'lily-tower-by-tiger', 'nine-collective-by-wasl']) {
    const res = await app.inject({ method: 'GET', url: `/api/public/promo/${slug}` })
    assert.equal(res.statusCode, 200, `Expected 200 for ${slug}, got ${res.statusCode}`)
    const j = res.json()
    assert.ok(j.showcase.unitCatalog.length >= 1, `${slug} must have unitCatalog`)
    assert.ok(j.showcase.whatsappMessage.includes('SWK PROPERTIES'), `${slug} must include SWK WhatsApp message`)
  }

  // 4. DLD Registered Median synthesis on a trending project without a custom developer price list
  const lpBySlug = new Map(LAUNCH_PAGES.map(p => [p.slug, p]))
  const dldCandidate = TRENDING.find(t => t.prices.length >= 2 && !lpBySlug.get(t.slug)?.start)
  assert.ok(dldCandidate, 'Must find a trending DLD-median project without advertised start price')
  const rDld = await app.inject({ method: 'GET', url: `/api/public/promo/${dldCandidate.slug}` })
  assert.equal(rDld.statusCode, 200, `Expected 200 for DLD project ${dldCandidate.slug}, got ${rDld.statusCode}`)
  const dld = rDld.json()
  assert.equal(dld.showcase.pricingSource, 'dld_median')
  assert.equal(dld.showcase.pricingDisclosure, DLD_MEDIAN_DISCLOSURE)
  assert.ok(dld.showcase.unitCatalog.length >= 2, 'DLD median project should synthesize unit cards from trending.json')
  assert.match(dld.showcase.whatsappMessage, /Recent registered sales: .*\(a guide, not an offer\)/, 'registered prices must never look like an offer')

  // 5. Universal `os-<id>` resolution for staff-created off-plan project with NO promoter_name
  const osSlug = `os-${customProp.id}`
  const rOs = await app.inject({ method: 'GET', url: `/api/public/promo/${osSlug}` })
  assert.equal(rOs.statusCode, 200, `Expected 200 for ${osSlug}, got ${rOs.statusCode}`)
  const osData = rOs.json()
  assert.equal(osData.slug, osSlug)
  assert.equal(osData.project.title, 'SWK Custom Waterfront Launch')
  assert.equal(osData.promoter.phone, '+971 55 155 4680')

  // 6. Zero-leak public collateral endpoints: static KYOMI + dynamic catalog-kit fallback (NEVER raw /api/files/*)
  const kPdf = await app.inject({ method: 'GET', url: '/api/public/promo/kyomi-by-anax/brochure.pdf' })
  assert.equal(kPdf.statusCode, 200)
  assert.ok(kPdf.rawPayload.subarray(0, 5).toString() === '%PDF-', 'KYOMI brochure must stream valid PDF')

  const kPay = await app.inject({ method: 'GET', url: '/api/public/promo/kyomi-by-anax/payment-plan.pdf' })
  assert.equal(kPay.statusCode, 200)
  assert.ok(kPay.rawPayload.subarray(0, 5).toString() === '%PDF-')

  const kPpt = await app.inject({ method: 'GET', url: '/api/public/promo/kyomi-by-anax/presentation.pptx' })
  assert.equal(kPpt.statusCode, 200)
  assert.ok(kPpt.rawPayload.subarray(0, 2).toString() === 'PK', 'KYOMI PPTX must stream valid OOXML zip')

  // Raw /api/files/* on customProp must NEVER be proxied — must synthesize SWK-branded PDF & PPTX via catalog-kit
  const osPdf = await app.inject({ method: 'GET', url: `/api/public/promo/${osSlug}/brochure.pdf` })
  assert.equal(osPdf.statusCode, 200, `os-<id> brochure must synthesize dynamically, got ${osPdf.statusCode}`)
  assert.ok(osPdf.rawPayload.subarray(0, 5).toString() === '%PDF-')

  const osPay = await app.inject({ method: 'GET', url: `/api/public/promo/${osSlug}/payment-plan.pdf` })
  assert.equal(osPay.statusCode, 200)
  assert.ok(osPay.rawPayload.subarray(0, 5).toString() === '%PDF-')

  const osPpt = await app.inject({ method: 'GET', url: `/api/public/promo/${osSlug}/presentation.pptx` })
  assert.equal(osPpt.statusCode, 200)
  assert.ok(osPpt.rawPayload.subarray(0, 2).toString() === 'PK')

  // 7. Signed advisor link endpoint & HMAC enquiry attribution
  const unauthSign = await app.inject({ method: 'GET', url: '/api/promo/sign-link?slug=kyomi-by-anax' })
  assert.equal(unauthSign.statusCode, 401, 'sign-link must require authentication')

  const authSign = await app.inject({
    method: 'GET',
    url: '/api/promo/sign-link?slug=kyomi-by-anax',
    headers: { cookie: `swk_sid=${staffCookie}` },
  })
  assert.equal(authSign.statusCode, 200, `Expected 200 for authenticated sign-link, got ${authSign.statusCode}: ${authSign.body}`)
  const signed = authSign.json()
  assert.ok(signed.ref && signed.path.includes('ref='))
  assert.match(signed.url, /^https:\/\/projects\.swk\.properties\/new\/\?p=os-\d+/, 'staff only get the page on projects.swk.properties')
  assert.ok(signed.whatsappMessage.includes(signed.url))

  // Valid signed ref attributes new lead to staff.id
  const enqGood = await app.inject({
    method: 'POST',
    url: '/api/public/promo/kyomi-by-anax/enquiry',
    payload: {
      name: 'Signed Lead Buyer',
      phone: '+971501112233',
      unit_type: '1 Bedroom — Type 4',
      ref: signed.ref,
      favorites: ['Resort Swimming Pool', 'Rooftop Open-Air Amphitheatre'],
    },
  })
  assert.equal(enqGood.statusCode, 200)
  const goodId = enqGood.json().lead_id
  assert.ok(goodId)
  const goodRow = q.get<any>(`SELECT owner_id, promoter_id, notes FROM leads WHERE id = ?`, goodId)
  assert.equal(Number(goodRow.promoter_id), Number(staff.id), 'Valid signed ref must attribute promoter_id')
  assert.equal(Number(goodRow.owner_id), Number(staff.id), 'Valid signed ref must attribute owner_id')

  // Tampered ref must NOT attribute promoter_id (never spoofable!)
  const enqTampered = await app.inject({
    method: 'POST',
    url: '/api/public/promo/kyomi-by-anax/enquiry',
    payload: {
      name: 'Tampered Ref Buyer',
      phone: '+971509998877',
      ref: `${staff.id}.deadbeefdeadbeefdeadbeef`,
    },
  })
  assert.equal(enqTampered.statusCode, 200)
  const badId = enqTampered.json().lead_id
  assert.ok(badId)
  const badRow = q.get<any>(`SELECT promoter_id FROM leads WHERE id = ?`, badId)
  assert.equal(badRow.promoter_id, null, 'Tampered ref must never attribute promoter_id')

  // 8. OG meta helper works universally
  const ogKyomi = buildPromoOgMeta('kyomi-by-anax', 'https://os.swk.properties')
  assert.ok(ogKyomi && ogKyomi.title.includes('KYOMI') && ogKyomi.image.endsWith('/og.jpg'))
  const ogOs = buildPromoOgMeta(osSlug, 'https://os.swk.properties')
  assert.ok(ogOs && ogOs.title.includes('SWK Custom Waterfront'))

  // 9. Security regression: Path traversal in brochure_url must NOT escape /media/launches/
  q.run(`UPDATE properties SET brochure_url = '/media/launches/../../brand/swk-logo-gold.png' WHERE id = ?`, customProp.id)
  const travRes = await app.inject({ method: 'GET', url: `/api/public/promo/${osSlug}/brochure.pdf` })
  assert.equal(travRes.statusCode, 200)
  assert.equal(travRes.rawPayload.slice(0, 5).toString('utf8'), '%PDF-', 'Traversal brochure_url must fall back to generated PDF, never return PNG bytes')

  // 10. Security regression: ?by= query param must NEVER inject arbitrary phone/email/800 lines
  const injectRes = await app.inject({
    method: 'GET',
    url: `/api/public/promo/kyomi-by-anax?by=${encodeURIComponent('Fake Agent +971 50 999 8888 scam@evil.com')}`,
  })
  assert.equal(injectRes.statusCode, 200)
  const injectJson = injectRes.json()
  assert.ok(!JSON.stringify(injectJson).includes('999 8888') && !JSON.stringify(injectJson).includes('scam@evil.com'), 'Injected contact in ?by= must be rejected')
  const tollRes = await app.inject({
    method: 'GET',
    url: `/api/public/promo/kyomi-by-anax?by=${encodeURIComponent('Call 800 ANAX')}`,
  })
  assert.equal(tollRes.statusCode, 200)
  assert.ok(!tollRes.json().promoter.name.includes('800'), '800 toll-free injection in ?by= must be rejected')

  // 11. Security regression: Arts District must never leak /api/files/* even if staff uploads a raw file onto brochure_url
  q.run(`UPDATE properties SET brochure_url = '/api/files/999/download' WHERE lower(title) = 'the arts district by binghatti'`)
  const artsGuard = await app.inject({ method: 'GET', url: '/api/public/promo/the-arts-district-by-binghatti' })
  assert.equal(artsGuard.statusCode, 200)
  assert.ok(!String(artsGuard.json().project.brochureUrl).includes('/api/files/'), 'Arts District brochureUrl must never leak /api/files/*')

  // 12. Correctness: KYOMI exposes 3D satellite tour & hybrid trending project discloses DLD Registered Median
  assert.ok(kyomi.project.tourUrl && kyomi.project.tourUrl.includes('google.com/maps'), 'KYOMI must expose 3D satellite tour URL')
  const hybridRes = await app.inject({ method: 'GET', url: '/api/public/promo/damac-lagoons-valencia' })
  if (hybridRes.statusCode === 200) {
    const h = hybridRes.json()
    assert.match(h.showcase.whatsappMessage, /From AED 612K/, 'an advertised price goes before the registered ones')
  }

  // 13. Security regression: Deactivated staff signed ref must NOT receive lead attribution
  const inactiveRes = q.run(
    `INSERT INTO users (name, email, active, created_at, updated_at) VALUES ('Departed Broker', 'departed@swk.test', 0, datetime('now'), datetime('now'))`,
  )
  const inactiveId = Number(inactiveRes.lastInsertRowid)
  const { signShowcaseRef } = await import('../src/server/lib/showcase-ref')
  const inactiveRef = signShowcaseRef(inactiveId)
  const enqInactive = await app.inject({
    method: 'POST',
    url: '/api/public/promo/kyomi-by-anax/enquiry',
    payload: { name: 'Inactive Ref Buyer', phone: '+971507776655', ref: inactiveRef },
  })
  assert.equal(enqInactive.statusCode, 200)
  const inactLeadId = enqInactive.json().lead_id
  assert.ok(inactLeadId)
  const inactRow = q.get<any>(`SELECT promoter_id FROM leads WHERE id = ?`, inactLeadId)
  assert.equal(inactRow.promoter_id, null, 'Deactivated staff ref must not receive attribution')

  // 14. projects.swk.properties live feed (/api/public/offplan) exposes all seeded flagships with films, reels, SWK downloads, homes, units & CORP headers
  const feedRes = await app.inject({ method: 'GET', url: '/api/public/offplan' })
  assert.equal(feedRes.statusCode, 200)
  const feed = feedRes.json()
  assert.ok(Array.isArray(feed.items) && feed.items.length >= 40, `Expected >=40 live items for projects.swk.properties, got ${feed.items?.length}`)
  const kyomiFeed = feed.items.find((i: any) => i.title === 'KYOMI Residences by ANAX')
  assert.ok(kyomiFeed, 'KYOMI must appear in /api/public/offplan feed for projects.swk.properties')
  assert.deepEqual([kyomiFeed.facts.from[0], kyomiFeed.facts.plan.length, kyomiFeed.facts.hand], [['Studio', 560_000], 5, 'Q4 2027'])
  // every showcase project: the message has the right link, no price that no list gave, and a plan only when it is one
  const factsOf = (t: string) => feed.items.find((i: any) => i.title === t).facts
  assert.deepEqual(factsOf('Reef 995 by Reef').from, [['Studio', 753_000]])
  assert.deepEqual([factsOf('Orchid Towers by Tiger').plan, factsOf('Izel by Zoya').plan], [[[60, 'mid'], [40, 'hand']], []])
  assert.doesNotMatch(JSON.stringify(feed.items.map((i: any) => i.facts)), /undefined|NaN|Sharjah, Sharjah|Infinity"/)
  assert.ok(kyomiFeed.film && kyomiFeed.film.endsWith('/media/launches/kyomi-by-anax/film.mp4'), 'KYOMI feed must include narrated film URL')
  assert.ok(kyomiFeed.reel && kyomiFeed.reel.endsWith('/media/launches/kyomi-by-anax/reel.mp4'), 'KYOMI feed must include vertical reel URL')
  assert.ok(kyomiFeed.files.length >= 4, 'KYOMI feed must include Brochure, Payment Plan, PPTX, and Film downloads')
  assert.ok(kyomiFeed.homes.length >= 3 && kyomiFeed.units.length >= 6, 'KYOMI feed must include interactive Homes and Developer Price List units')
  assert.ok(kyomiFeed.pics.length >= 1, 'KYOMI feed must include /live/<id>/<n> photos')
  assert.equal(kPdf.headers['cross-origin-resource-policy'], 'cross-origin', 'Public brochure endpoint must allow cross-origin use by projects.swk.properties')

  console.log('offplan-showcase API integration tests: ALL PASSED')
} finally {
  await app.close()
}
