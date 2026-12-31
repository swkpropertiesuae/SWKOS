import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dataDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-uae-catalog-'))
process.env.DATA_DIR = dataDir
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = ''
  process.env.REQUIRE_DATABASE_URL = 'false'
}
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.NODE_ENV = 'test'

const { ensureDirs, config } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { q, db } = await import('../src/server/db')
const { createRecord, updateRecord, getDef, SYSTEM_CTX } = await import('../src/server/engine')
const { buildApp } = await import('../src/server/app')
const { inferMediaKindFromFile, normalizeMediaList, MEDIA_CATEGORIES } = await import('../src/shared/media')

ensureDirs()
syncSchema()
await seedReference()

// --- Task 1: Entity Rename, Extended Media Kinds & Archived Ref Safety ---
const propDef = getDef('properties')
assert.equal(propDef.label, 'Project', 'properties entity label must be renamed to Project')
assert.equal(propDef.plural, 'Projects', 'properties entity plural must be renamed to Projects')
for (const fname of ['project_name', 'emirate', 'handover_quarter', 'payment_plan_summary', 'unit_mix', 'launch_status', 'promo_headline', 'promo_badge', 'promo_benefits', 'ppt_url', 'payment_plan_pdf_url']) {
  assert.ok(propDef.fields.some(f => f.name === fname), `properties missing field ${fname}`)
}
for (const fname of ['short_name', 'tier', 'headquarters', 'amenities_standard', 'flagship_projects', 'video_url', 'virtual_tour_url', 'brochure_url', 'ppt_url']) {
  assert.ok(getDef('developers').fields.some(f => f.name === fname), `developers missing field ${fname}`)
}
for (const fname of ['ticker', 'segment', 'service_charge_sqft', 'amenities', 'schools', 'hospitals', 'metro_transit', 'future_outlook', 'closing_keywords', 'video_url', 'virtual_tour_url', 'brochure_url', 'ppt_url']) {
  assert.ok(getDef('communities').fields.some(f => f.name === fname), `communities missing field ${fname}`)
}

// Media kinds include ppt & payment_plan
assert.equal(inferMediaKindFromFile('Shahrukhz-Presentation.pptx'), 'ppt')
assert.equal(inferMediaKindFromFile('Payment-Plan-Schedule.pdf', 'application/pdf'), 'payment_plan')
assert.ok((MEDIA_CATEGORIES as any).ppt?.length > 0, 'MEDIA_CATEGORIES.ppt must exist')
assert.ok((MEDIA_CATEGORIES as any).payment_plan?.length > 0, 'MEDIA_CATEGORIES.payment_plan must exist')
const normPpt = normalizeMediaList([{ id: 'p1', kind: 'ppt' as any, url: '/api/files/1/download', order: 0 }])
assert.equal(normPpt[0]?.kind, 'ppt')

// Archived ref safety: existing job pointing to a soft-archived property remains editable
const branchId = q.val<number>(`SELECT id FROM branches WHERE deleted_at IS NULL LIMIT 1`)!
const party = createRecord(getDef('parties'), { name: 'Archived Ref Test Buyer', is_customer: true, status: 'Active' }, SYSTEM_CTX)
const legacyProp = createRecord(propDef, { title: 'Legacy Tower 101', property_type: 'Apartment', status: 'Available' }, SYSTEM_CTX)
const liveJob = createRecord(getDef('jobs'), { deal_name: 'Legacy Deal #1', deal_type: 'Sale', client_id: party.id, branch_id: branchId, property_id: legacyProp.id, deal_date: '2026-11-20' }, SYSTEM_CTX)

// Soft-archive the legacy property
q.run(`UPDATE properties SET deleted_at = '2026-11-27T00:00:00.000Z', active = 0 WHERE id = ?`, legacyProp.id)

// Updating liveJob without changing property_id MUST succeed
const updatedJob = updateRecord(getDef('jobs'), liveJob.id, { notes: 'Moved to Form F stage', stage_12: '06_form_f' }, SYSTEM_CTX)
assert.equal(updatedJob.property_id, legacyProp.id)
assert.equal(updatedJob.stage_12, '06_form_f')

// Creating a brand-new job referencing the soft-archived property MUST still fail
let failedNewRef = false
try {
  createRecord(getDef('jobs'), { deal_name: 'Invalid New Deal', deal_type: 'Sale', client_id: party.id, branch_id: branchId, property_id: legacyProp.id, deal_date: '2026-11-27' }, SYSTEM_CTX)
} catch {
  failedNewRef = true
}
assert.ok(failedNewRef, 'New records must still reject soft-archived ref targets')

// Media Studio API must support developers and communities + ppt uploads
const app = await buildApp()
try {
  const loginRes = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { 'content-type': 'application/json', 'x-swk-client': 'web' },
    payload: { email: config.accounts.adminSwkEmail, password: config.accounts.adminSwkPassword },
  })
  assert.equal(loginRes.statusCode, 200)
  const sidCookie = String(loginRes.headers['set-cookie'] || '').split(';')[0]
  const authHeaders = { cookie: sidCookie, 'x-swk-client': 'web' }

  const devId = q.val<number>(`SELECT id FROM developers WHERE deleted_at IS NULL LIMIT 1`)!
  const commId = q.val<number>(`SELECT id FROM communities WHERE deleted_at IS NULL LIMIT 1`)!
  const devMedia = await app.inject({ method: 'GET', url: `/api/media/developers/${devId}`, headers: authHeaders })
  assert.equal(devMedia.statusCode, 200, `Expected 200 for /api/media/developers/${devId}, got ${devMedia.statusCode}: ${devMedia.body}`)
  const commMedia = await app.inject({ method: 'GET', url: `/api/media/communities/${commId}`, headers: authHeaders })
  assert.equal(commMedia.statusCode, 200, `Expected 200 for /api/media/communities/${commId}, got ${commMedia.statusCode}: ${commMedia.body}`)

  // Add a PPT link on Developer via /api/media/developers/:id/link
  const pptLink = await app.inject({
    method: 'POST',
    url: `/api/media/developers/${devId}/link`,
    headers: { ...authHeaders, 'content-type': 'application/json' },
    payload: { kind: 'ppt', url: 'https://example.com/developer-deck.pptx', title: 'Corporate Deck', set_primary: true },
  })
  assert.equal(pptLink.statusCode, 200, `PPT link failed: ${pptLink.body}`)
  assert.equal(pptLink.json().record.ppt_url, 'https://example.com/developer-deck.pptx')

  console.log('uae-projects-catalog Task 1 checks: OK')

  // --- Task 2: UAE Developers (55+ Dubai, 22+ Abu Dhabi) & Communities (110+ Dubai, 45+ Abu Dhabi) ---
  const { UAE_DEVELOPERS } = await import('../src/shared/uae-catalog/developers')
  const { UAE_COMMUNITIES } = await import('../src/shared/uae-catalog/communities')
  const { COMMUNITIES, DEVELOPERS } = await import('../src/web/swk/uae')

  const dubaiDevs = UAE_DEVELOPERS.filter((d: any) => d.emirate === 'Dubai')
  const adDevs = UAE_DEVELOPERS.filter((d: any) => d.emirate === 'Abu Dhabi')
  assert.ok(dubaiDevs.length >= 55, `Expected >= 55 Dubai developers, got ${dubaiDevs.length}`)
  assert.ok(adDevs.length >= 22, `Expected >= 22 Abu Dhabi developers, got ${adDevs.length}`)
  assert.equal(new Set(UAE_DEVELOPERS.map((d: any) => d.code)).size, UAE_DEVELOPERS.length, 'Duplicate developer codes')
  assert.equal(new Set(UAE_DEVELOPERS.map((d: any) => d.name.toLowerCase())).size, UAE_DEVELOPERS.length, 'Duplicate developer names')
  for (const d of UAE_DEVELOPERS) {
    assert.ok(d.shortName && d.description && d.amenitiesStandard.length >= 3, `Developer ${d.name} missing rich details`)
    assert.ok(fs.existsSync(path.join('public', d.logo)), `Missing developer logo on disk: ${d.logo}`)
  }

  const dubaiComms = UAE_COMMUNITIES.filter((c: any) => c.emirate === 'Dubai')
  const adComms = UAE_COMMUNITIES.filter((c: any) => c.emirate === 'Abu Dhabi')
  assert.ok(dubaiComms.length >= 110, `Expected >= 110 Dubai communities, got ${dubaiComms.length}`)
  assert.ok(adComms.length >= 45, `Expected >= 45 Abu Dhabi communities, got ${adComms.length}`)
  assert.equal(new Set(UAE_COMMUNITIES.map((c: any) => c.code)).size, UAE_COMMUNITIES.length, 'Duplicate community codes')
  assert.equal(new Set(UAE_COMMUNITIES.map((c: any) => c.slug)).size, UAE_COMMUNITIES.length, 'Duplicate community slugs')
  for (const c of UAE_COMMUNITIES) {
    assert.ok(c.nearby.landmarks.length >= 2 && c.nearby.schools.length >= 1 && c.nearby.hospitals.length >= 1, `Community ${c.name} missing nearby details`)
    assert.ok(c.amenities.length >= 4 && c.closingKeywords.length >= 3 && c.fieldVisitPitchScript.length >= 2, `Community ${c.name} missing amenities/pitch`)
    assert.equal(c.forecast15Y.length, 5, `Community ${c.name} must have 5-point 15-year forecast`)
    assert.ok(fs.existsSync(path.join('public', c.image)), `Missing community image on disk: ${c.image}`)
  }
  assert.ok(COMMUNITIES.length >= 155, 'src/web/swk/uae.ts COMMUNITIES must reflect full UAE catalog')
  assert.ok(DEVELOPERS.length >= 77, 'src/web/swk/uae.ts DEVELOPERS must reflect full UAE catalog')

  // Market pulse endpoint returns both Dubai and Abu Dhabi areas
  const pulseRes = await app.inject({ method: 'GET', url: '/api/swk-ops/market-pulse', headers: authHeaders })
  assert.equal(pulseRes.statusCode, 200)
  const pulseAreas = pulseRes.json().areas as any[]
  assert.ok(pulseAreas.some(a => a.emirate === 'Abu Dhabi'), 'Market pulse must include Abu Dhabi communities')
  assert.ok(pulseAreas.length >= 155, `Market pulse expected >= 155 areas, got ${pulseAreas.length}`)
  console.log(`uae-projects-catalog Task 2 checks: OK (${dubaiDevs.length} Dubai + ${adDevs.length} Abu Dhabi devs, ${dubaiComms.length} Dubai + ${adComms.length} Abu Dhabi communities)`)

  // --- Task 3: ready projects, and only the off-plan projects that have a page on projects.swk.properties (<Project> by <Developer>) ---
  const { UAE_PROJECTS, UAE_OFFPLAN_PROJECTS, UAE_READY_PROJECTS, UAE_CATALOG_STATS } = await import('../src/shared/uae-catalog/index')
  const { OFFPLAN_LAUNCHES } = await import('../src/shared/offplan-launches')

  const { LAUNCH_PAGES } = await import('../src/shared/uae-catalog/launch-pages')
  const { TRENDING } = await import('../src/shared/uae-catalog/trending')
  const withPage = new Set(['the-arts-district-by-binghatti', ...TRENDING.map(p => p.cat).filter(Boolean)])
  assert.deepEqual(new Set(UAE_OFFPLAN_PROJECTS.map((p: any) => p.slug)), withPage, 'off-plan projects in the catalogue are the ones with a page')
  assert.ok(withPage.size <= LAUNCH_PAGES.length)
  const dxbOff = UAE_OFFPLAN_PROJECTS.filter((p: any) => p.emirate === 'Dubai')
  const auhOff = UAE_OFFPLAN_PROJECTS.filter((p: any) => p.emirate === 'Abu Dhabi')
  assert.ok(UAE_READY_PROJECTS.length >= 100, `Expected >= 100 flagship ready projects, got ${UAE_READY_PROJECTS.length}`)

  const devCodeMap = new Map(UAE_DEVELOPERS.map((d: any) => [d.code, d]))
  const commCodeMap = new Map(UAE_COMMUNITIES.map((c: any) => [c.code, c]))
  const seenSlugs = new Set<string>()
  for (const p of UAE_PROJECTS) {
    assert.ok(!seenSlugs.has(p.slug), `Duplicate project slug: ${p.slug}`)
    seenSlugs.add(p.slug)
    const dev = devCodeMap.get(p.developerCode)
    const comm = commCodeMap.get(p.communityCode)
    assert.ok(dev, `Project ${p.title} references unknown developerCode ${p.developerCode}`)
    assert.ok(comm, `Project ${p.title} references unknown communityCode ${p.communityCode}`)
    assert.ok(p.title.toLowerCase().includes(` by ${dev.shortName.toLowerCase()}`), `Project title "${p.title}" must follow "<Project Name> by ${dev.shortName}"`)
    assert.ok(p.projectName && !p.projectName.toLowerCase().endsWith(` by ${dev.shortName.toLowerCase()}`), `Project ${p.title} projectName should be pure project name without trailing "by ${dev.shortName}"`)
    assert.ok(p.fromPrice > 0 && p.amenities.length >= 4 && p.promoHeadline && p.promoBadge, `Project ${p.title} missing price/amenities/promo`)
    assert.ok(p.images.length >= 1 && fs.existsSync(path.join('public', p.cover)), `Project ${p.title} cover missing on disk: ${p.cover}`)
    if (p.isOffPlan) {
      assert.ok(p.handoverDate >= '2026-12-01', `Off-plan project ${p.title} has already-handed-over date ${p.handoverDate}`)
    }
  }

  // Flagship example required by user: "Shahrukhz by Danube"
  const shahrukhz = UAE_PROJECTS.find((p: any) => p.title === 'Shahrukhz by Danube')
  assert.ok(shahrukhz, 'Must include exact flagship project "Shahrukhz by Danube"')
  assert.equal(shahrukhz.projectName, 'Shahrukhz')
  assert.equal(shahrukhz.developerCode, 'DANUBE')
  assert.equal(shahrukhz.isOffPlan, true)
  assert.ok(shahrukhz.cover.includes('shahrukhz'), `Expected Shahrukhz render, got ${shahrukhz.cover}`)

  // Legacy OFFPLAN_LAUNCHES module derives directly from UAE_OFFPLAN_PROJECTS
  assert.equal(OFFPLAN_LAUNCHES.length, UAE_OFFPLAN_PROJECTS.length, 'OFFPLAN_LAUNCHES must match UAE_OFFPLAN_PROJECTS')
  assert.ok(UAE_CATALOG_STATS.totalProjects === UAE_PROJECTS.length)
  console.log(`uae-projects-catalog Task 3 checks: OK (${UAE_PROJECTS.length} total projects, ${UAE_OFFPLAN_PROJECTS.length} off-plan [${dxbOff.length} DXB / ${auhOff.length} AUH], ${UAE_READY_PROJECTS.length} ready)`)

  // --- Task 4: Safe Catalog-Only Reset + Batched UAE Catalog Seeder (Zero-Loss Preservation) ---
  const { runUaeCatalogMigrationAndSeed, CATALOG_RESET_KEY } = await import('../src/server/domain/uae-catalog-sync')
  const { seedWebsiteContent } = await import('../src/server/website')
  seedWebsiteContent()

  // Seed legacy data to test safe reset vs preservation:
  // 1) 12 unreferenced legacy properties (should be hard-deleted to 0)
  for (let i = 0; i < 12; i++) {
    createRecord(propDef, { title: `Old Legacy Junk Property #${i}`, property_type: 'Apartment', status: 'Available', price: 900_000 }, SYSTEM_CTX)
  }
  // 2) Legacy property actively referenced by liveJob (must be soft-archived, NOT hard-deleted, and liveJob stays intact & editable)
  const linkedLegacyProp = createRecord(propDef, { title: 'Legacy Referenced Tower 99', property_type: 'Apartment', status: 'Available', price: 1_500_000 }, SYSTEM_CTX)
  const preservedJob = createRecord(getDef('jobs'), { deal_name: 'Preserved Deal #2', deal_type: 'Sale', client_id: party.id, branch_id: branchId, property_id: linkedLegacyProp.id, deal_date: '2026-11-25' }, SYSTEM_CTX)
  // 3) Preserved website, lead, employee, invoice records
  const preservedLead = createRecord(getDef('leads'), { company: 'VIP Preserved Lead', contact_name: 'VIP Preserved Lead', phone: '+971501112233', status: 'New' }, SYSTEM_CTX)
  const websiteCountBefore = q.val<number>(`SELECT COUNT(*) FROM website_listings WHERE deleted_at IS NULL`)!
  const usersCountBefore = q.val<number>(`SELECT COUNT(*) FROM users`)!
  assert.ok(websiteCountBefore > 0, 'Precondition: website_listings must be non-empty before migration')
  assert.ok(usersCountBefore > 0, 'Precondition: users must be non-empty before migration')

  // Run migration + seed
  const syncRes1 = await runUaeCatalogMigrationAndSeed({ seedProjects: true, skipBackup: true })
  assert.equal(syncRes1.resetRan, true, 'First migration run must execute catalog reset')
  assert.ok(syncRes1.cleared.properties >= 12, `Expected >= 12 unreferenced legacy properties cleared, got ${syncRes1.cleared.properties}`)
  assert.ok(syncRes1.archived.properties >= 1, `Expected >= 1 referenced legacy property soft-archived, got ${syncRes1.archived.properties}`)
  assert.equal(syncRes1.seeded.developers, UAE_DEVELOPERS.length)
  assert.equal(syncRes1.seeded.communities, UAE_COMMUNITIES.length)
  assert.equal(syncRes1.seeded.projects, UAE_PROJECTS.length)

  // Verify ZERO legacy junk properties remain active
  const junkLeft = q.val<number>(`SELECT COUNT(*) FROM properties WHERE deleted_at IS NULL AND title LIKE 'Old Legacy Junk Property%'`)
  assert.equal(junkLeft, 0, 'All unreferenced legacy properties must be removed')
  // Verify referenced legacy property was soft-archived (row exists for FK/history, deleted_at IS NOT NULL)
  const archivedRow = q.get<any>(`SELECT id, deleted_at, active FROM properties WHERE id = ?`, linkedLegacyProp.id)
  assert.ok(archivedRow && archivedRow.deleted_at, 'Referenced legacy property must be soft-archived, not hard-deleted')
  // Verify preserved operational tables are 100% untouched
  assert.equal(q.val<number>(`SELECT COUNT(*) FROM website_listings WHERE deleted_at IS NULL`), websiteCountBefore, 'website_listings MUST NOT be wiped')
  assert.equal(q.val<number>(`SELECT COUNT(*) FROM users`), usersCountBefore, 'users MUST NOT be wiped')
  assert.ok(q.val<number>(`SELECT id FROM leads WHERE id = ? AND deleted_at IS NULL`, preservedLead.id), 'leads MUST NOT be wiped')
  assert.ok(q.val<number>(`SELECT id FROM jobs WHERE id = ? AND deleted_at IS NULL`, preservedJob.id), 'jobs MUST NOT be wiped')
  // Verify preservedJob remains editable even though its legacy property was soft-archived
  const editedPreservedJob = updateRecord(getDef('jobs'), preservedJob.id, { notes: 'Still editable post-migration' }, SYSTEM_CTX)
  assert.equal(editedPreservedJob.property_id, linkedLegacyProp.id)

  // Verify seeded Shahrukhz by Danube record in DB has proper money cents, developer_ref, community, media, and kit URLs
  const shahrukhzRow = q.get<any>(`SELECT * FROM properties WHERE title = 'Shahrukhz by Danube' AND deleted_at IS NULL`)
  assert.ok(shahrukhzRow, 'Shahrukhz by Danube must be seeded into properties table')
  assert.equal(shahrukhzRow.project_name, 'Shahrukhz')
  assert.equal(shahrukhzRow.emirate, 'Dubai')
  assert.equal(Number(shahrukhzRow.price), 1_650_000 * 100, 'Price must be stored in cents matching engine.ts')
  assert.ok(String(shahrukhzRow.brochure_url || '').includes('/api/catalog-kit/properties/'), 'Must populate brochure_url')
  assert.ok(String(shahrukhzRow.ppt_url || '').includes('/api/catalog-kit/properties/'), 'Must populate ppt_url')
  assert.ok(String(shahrukhzRow.payment_plan_pdf_url || '').includes('/api/catalog-kit/properties/'), 'Must populate payment_plan_pdf_url')

  // Verify idempotency & staff-delete protection
  const syncRes2 = await runUaeCatalogMigrationAndSeed({ seedProjects: true, skipBackup: true })
  assert.equal(syncRes2.resetRan, false, 'Second run must NOT re-run catalog reset')
  assert.equal(syncRes2.seeded.projects, 0, 'Second run must NOT duplicate projects')
  assert.ok(q.val(`SELECT 1 FROM settings WHERE key = ?`, CATALOG_RESET_KEY))

  // Staff deletes a seeded project -> next startup must NOT re-add it
  q.run(`UPDATE properties SET deleted_at = '2026-11-27T12:00:00.000Z' WHERE id = ?`, shahrukhzRow.id)
  const syncRes3 = await runUaeCatalogMigrationAndSeed({ seedProjects: true, skipBackup: true })
  assert.equal(syncRes3.seeded.projects, 0, 'Staff-deleted project must NOT be re-inserted on reboot')
  // Restore Shahrukhz for downstream Task 5+ tests
  q.run(`UPDATE properties SET deleted_at = NULL WHERE id = ?`, shahrukhzRow.id)

  console.log(`uae-projects-catalog Task 4 checks: OK (cleared=${syncRes1.cleared.properties}, archived=${syncRes1.archived.properties}, seeded=${syncRes1.seeded.projects} projects)`)

  // --- Task 5: PDF Brochures, PDF Payment Plans, Pure-TS PPTX Decks, 8-Platform Social & Safe Website Promote ---
  const { ourContactOnly } = await import('../src/shared/client-contact')
  const onlyOurContact = (v: unknown, label: string) => assert.deepEqual(ourContactOnly(v), v, `${label}: another phone number or e-mail is in it`)
  const auhProjRow = q.get<any>(`SELECT * FROM properties WHERE emirate = 'Abu Dhabi' AND deleted_at IS NULL LIMIT 1`)
  const danubeDevRow = q.get<any>(`SELECT * FROM developers WHERE code = 'DANUBE' AND deleted_at IS NULL`)
  const saadCommRow = q.get<any>(`SELECT * FROM communities WHERE code = 'SAAD' AND deleted_at IS NULL`)
  assert.ok(auhProjRow && danubeDevRow && saadCommRow, 'Seeded AUH project, Danube dev, and Saadiyat community must exist')

  // 1) Manifest JSON for Project, Developer, Community
  for (const [ent, rid] of [['properties', shahrukhzRow.id], ['developers', danubeDevRow.id], ['communities', saadCommRow.id]] as const) {
    const mRes = await app.inject({ method: 'GET', url: `/api/catalog-kit/${ent}/${rid}`, headers: authHeaders })
    assert.equal(mRes.statusCode, 200, `Catalog kit manifest failed for ${ent}/${rid}: ${mRes.body}`)
    const mBody = mRes.json()
    assert.ok(mBody.brochureUrl && mBody.pptUrl && mBody.social?.platforms?.length === 8, `${ent} manifest missing kit urls or 8 social platforms`)
    onlyOurContact(mBody, `Catalog Kit ${ent}/${rid}`)
  }

  // 2) Brochure PDF for Project (with Arabic/Unicode sanitizer safety), Developer & Community
  for (const [ent, rid] of [['properties', shahrukhzRow.id], ['developers', danubeDevRow.id], ['communities', saadCommRow.id]] as const) {
    const pdfRes = await app.inject({ method: 'GET', url: `/api/catalog-kit/${ent}/${rid}/brochure.pdf`, headers: authHeaders })
    assert.equal(pdfRes.statusCode, 200, `Brochure PDF failed for ${ent}/${rid}: ${pdfRes.body}`)
    assert.ok(String(pdfRes.headers['content-type']).includes('application/pdf'))
    assert.equal(pdfRes.rawPayload.subarray(0, 5).toString('utf8'), '%PDF-', `Invalid PDF header for ${ent}`)
    assert.ok(pdfRes.rawPayload.length > 1500, `Brochure PDF too small for ${ent}`)
  }

  // 3) Payment Plan PDF + Emirate registration fee math (Dubai 4% DLD vs Abu Dhabi 2% ADM)
  const dxbPayRes = await app.inject({ method: 'GET', url: `/api/catalog-kit/properties/${shahrukhzRow.id}/payment-plan.pdf`, headers: authHeaders })
  assert.equal(dxbPayRes.statusCode, 200)
  assert.equal(dxbPayRes.rawPayload.subarray(0, 5).toString('utf8'), '%PDF-')
  const dxbManifest = (await app.inject({ method: 'GET', url: `/api/catalog-kit/properties/${shahrukhzRow.id}`, headers: authHeaders })).json()
  assert.equal(dxbManifest.emirateFeeSummary.registrationFeePct, 4, 'Dubai must use 4% DLD fee')
  const auhManifest = (await app.inject({ method: 'GET', url: `/api/catalog-kit/properties/${auhProjRow.id}`, headers: authHeaders })).json()
  assert.equal(auhManifest.emirateFeeSummary.registrationFeePct, 2, 'Abu Dhabi must use 2% ADM fee')
  const auhPayRes = await app.inject({ method: 'GET', url: `/api/catalog-kit/properties/${auhProjRow.id}/payment-plan.pdf`, headers: authHeaders })
  assert.equal(auhPayRes.statusCode, 200)
  assert.equal(auhPayRes.rawPayload.subarray(0, 5).toString('utf8'), '%PDF-')

  // 4) Pure-TS OOXML PPTX deck (valid ZIP containing ppt/presentation.xml and ppt/slides/slide1.xml)
  const pptxRes = await app.inject({ method: 'GET', url: `/api/catalog-kit/properties/${shahrukhzRow.id}/deck.pptx`, headers: authHeaders })
  assert.equal(pptxRes.statusCode, 200, `PPTX failed: ${pptxRes.body}`)
  assert.ok(String(pptxRes.headers['content-type']).includes('presentationml.presentation'))
  assert.equal(pptxRes.rawPayload.subarray(0, 2).toString('utf8'), 'PK', 'PPTX must be a valid ZIP archive')
  const zipStr = pptxRes.rawPayload.toString('latin1')
  assert.ok(zipStr.includes('ppt/presentation.xml') && zipStr.includes('ppt/slides/slide1.xml'), 'PPTX missing OOXML slide entries')

  // 5) 8-Platform EN + AR Social Media Templates
  const socRes = await app.inject({ method: 'GET', url: `/api/catalog-kit/properties/${shahrukhzRow.id}/social`, headers: authHeaders })
  assert.equal(socRes.statusCode, 200)
  const soc = socRes.json()
  assert.equal(soc.platforms.length, 8, 'Expected all 8 social media platforms')
  for (const pl of soc.platforms) {
    assert.ok(pl.english?.body && pl.arabic?.body && `${pl.english.headline} ${pl.english.body}`.toLowerCase().includes('shahrukhz by danube'), `Platform ${pl.platform} missing EN/AR draft`)
  }
  onlyOurContact(soc, 'Social Media Kit')
  assert.match(soc.platforms.find((p: any) => p.platform === 'whatsapp').english.body, /🔗 https:\/\/projects\.swk\.properties\//, 'WhatsApp has the full message with the project page')

  // 6) Safe draft-first idempotent Promote to Website Studio (never auto-publishes; never overwrites live rows)
  const promoRes1 = await app.inject({
    method: 'POST',
    url: `/api/catalog-kit/offplan/${shahrukhzRow.id}/promote-website`,
    headers: { ...authHeaders, 'content-type': 'application/json' },
    payload: {},
  })
  assert.equal(promoRes1.statusCode, 200, `promote-website failed: ${promoRes1.body}`)
  const promoBody1 = promoRes1.json()
  assert.equal(promoBody1.listing.published, false, 'Promoted listing must be created as draft (published=false)')
  assert.equal(promoBody1.promotion.active, false, 'Promoted spotlight must be created as draft (active=false)')
  const promoRes2 = await app.inject({
    method: 'POST',
    url: `/api/catalog-kit/offplan/${shahrukhzRow.id}/promote-website`,
    headers: { ...authHeaders, 'content-type': 'application/json' },
    payload: {},
  })
  assert.equal(promoRes2.statusCode, 200)
  assert.equal(promoRes2.json().listing.id, promoBody1.listing.id, 'Second promote must be idempotent by slug')

  // 7) Restricted staff RBAC enforcement (cannot call promote-website; cannot bypass properties RBAC)
  const restrictedLogin = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { 'content-type': 'application/json', 'x-swk-client': 'web' },
    payload: { email: 'shahid@swk.properties', password: config.accounts.bdmPassword },
  })
  if (restrictedLogin.statusCode === 200) {
    const rHeaders = { cookie: String(restrictedLogin.headers['set-cookie'] || '').split(';')[0], 'x-swk-client': 'web' }
    const forbiddenPromote = await app.inject({ method: 'POST', url: `/api/catalog-kit/offplan/${shahrukhzRow.id}/promote-website`, headers: { ...rHeaders, 'content-type': 'application/json' }, payload: {} })
    assert.equal(forbiddenPromote.statusCode, 403, 'Restricted staff MUST get 403 on promote-website')
  }

  console.log('uae-projects-catalog Task 5 checks: OK (PDF brochures, Dubai 4% / AUH 2% payment plans, PPTX ZIP, 8-platform EN+AR social, safe draft promote)')

  // links to off-plan projects that were sent before 31/12/2026 keep working
  const oldLink = (id: number) => { const token = `old-link-${id}-${Math.random().toString(36).slice(2)}`; q.run(`INSERT INTO share_links (token, entity, ref_ids, title, created_by, created_at) VALUES (?, 'properties', ?, 'Old', 1, ?)`, token, JSON.stringify([id]), new Date().toISOString()); return token }
  // --- Task 6: Public Watermarked Share Links for Projects, Developers & Communities + Token-Gated Kit Downloads ---
  for (const [ent, rid, expectPayPlan] of [
    ['properties', shahrukhzRow.id, true],
    ['developers', danubeDevRow.id, false],
    ['communities', saadCommRow.id, false],
  ] as const) {
    const createShare = await app.inject({
      method: 'POST',
      url: '/api/share-links',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      payload: { entity: ent, ids: [rid], title: `VIP ${ent} Dossier`, client_name: 'Global Investor' },
    })
    assert.equal(createShare.statusCode, 200, `Share link create failed for ${ent}: ${createShare.body}`)
    if (ent === 'properties') assert.match(createShare.json().url, /^https:\/\/projects\.swk\.properties\//, 'an off-plan project goes out as its page')
    const token = ent === 'properties' ? oldLink(rid) : createShare.json().token
    assert.ok(token)

    // Unauthenticated public viewer fetches /api/public/share/:token
    const pubView = await app.inject({ method: 'GET', url: `/api/public/share/${token}` })
    assert.equal(pubView.statusCode, 200, `Public share view failed for ${ent}: ${pubView.body}`)
    const pubData = pubView.json()
    assert.equal(pubData.items.length, 1)
    assert.ok(pubData.items[0].brochure_url?.includes(`/api/public/share/${token}/kit/0/brochure.pdf`), `Missing public brochure_url on ${ent}`)
    assert.ok(pubData.items[0].ppt_url?.includes(`/api/public/share/${token}/kit/0/deck.pptx`), `Missing public ppt_url on ${ent}`)
    onlyOurContact(pubData, `Public Share ${ent}`)

    // Unauthenticated public download of PDF Brochure & PPTX Deck via token-gated route
    const pubBrochure = await app.inject({ method: 'GET', url: `/api/public/share/${token}/kit/0/brochure.pdf` })
    assert.equal(pubBrochure.statusCode, 200)
    assert.equal(pubBrochure.rawPayload.subarray(0, 5).toString('utf8'), '%PDF-')
    const pubDeck = await app.inject({ method: 'GET', url: `/api/public/share/${token}/kit/0/deck.pptx` })
    assert.equal(pubDeck.statusCode, 200)
    assert.equal(pubDeck.rawPayload.subarray(0, 2).toString('utf8'), 'PK')

    if (expectPayPlan) {
      assert.ok(pubData.items[0].payment_plan_pdf_url?.includes(`/api/public/share/${token}/kit/0/payment-plan.pdf`))
      const pubPay = await app.inject({ method: 'GET', url: `/api/public/share/${token}/kit/0/payment-plan.pdf` })
      assert.equal(pubPay.statusCode, 200)
      assert.equal(pubPay.rawPayload.subarray(0, 5).toString('utf8'), '%PDF-')
    }
  }
  console.log('uae-projects-catalog Task 6 checks: OK (watermarked share links + token-gated brochure/payment-plan/PPTX downloads for projects, developers & communities)')

  // --- Review-Fix Regression Tests ---
  const { buildPaymentMilestones } = await import('../src/server/domain/catalog-kit')
  const { watermarkPropertyImage } = await import('../src/server/domain/watermark')
  const { loadImage } = await import('@napi-rs/canvas')

  // R1: Every payment plan variant sums strictly to 100%, and Post-handover 2y matches 10/50/15/25
  const planCases: Array<{ label: string; rec: Record<string, any>; expectHandover?: number; expectPost?: number }> = [
    { label: 'Post-handover 2y', rec: { price: 1_000_000, is_off_plan: 1, payment_plan: 'Post-handover 2y', payment_plan_summary: '2-Year Post-Handover Plan' }, expectHandover: 15, expectPost: 25 },
    { label: 'Post-handover 3y', rec: { price: 1_000_000, is_off_plan: 1, payment_plan: 'Post-handover 3y', payment_plan_summary: '3-Year Post-Handover Plan' }, expectHandover: 10, expectPost: 25 },
    { label: '1% Monthly', rec: { price: 1_000_000, is_off_plan: 1, payment_plan: '1% Monthly', payment_plan_summary: '1% Monthly · 65/35' }, expectHandover: 0, expectPost: 35 },
    { label: '50/50', rec: { price: 1_000_000, is_off_plan: 1, payment_plan: '50/50', payment_plan_summary: '50/50' }, expectHandover: 50, expectPost: 0 },
    { label: '60/40', rec: { price: 1_000_000, is_off_plan: 1, payment_plan: '60/40', payment_plan_summary: '60/40' }, expectHandover: 40, expectPost: 0 },
    { label: '70/30', rec: { price: 1_000_000, is_off_plan: 1, payment_plan: '70/30', payment_plan_summary: '70/30' }, expectHandover: 30, expectPost: 0 },
    { label: '80/20', rec: { price: 1_000_000, is_off_plan: 1, payment_plan: '80/20', payment_plan_summary: '80/20' }, expectHandover: 20, expectPost: 0 },
    { label: '100% on completion', rec: { price: 1_000_000, is_off_plan: 0, payment_plan: '100% on completion', payment_plan_summary: '100% on completion' } },
    { label: 'Explicit summary', rec: { price: 1_000_000, is_off_plan: 1, payment_plan: 'Custom', payment_plan_summary: '20% Booking · 40% Construction · 15% Handover · 25% Post-Handover' }, expectHandover: 15, expectPost: 25 },
  ]
  for (const tc of planCases) {
    const { rows } = buildPaymentMilestones(tc.rec)
    const totalPct = Number(rows.reduce((s, r) => s + r.pct, 0).toFixed(2))
    assert.equal(totalPct, 100, `Payment plan "${tc.label}" must sum to 100%, got ${totalPct}%`)
    if (tc.expectHandover !== undefined) {
      const hRow = rows.find(r => /handover/i.test(r.stage) && !/post/i.test(r.stage))
      assert.equal(hRow?.pct ?? 0, tc.expectHandover, `Plan "${tc.label}" handover pct mismatch`)
    }
    if (tc.expectPost !== undefined) {
      const pRow = rows.find(r => /post-handover/i.test(r.stage))
      assert.equal(pRow?.pct ?? 0, tc.expectPost, `Plan "${tc.label}" post-handover pct mismatch`)
    }
  }

  // R2: promote-website MUST NOT write auth-gated /api/catalog-kit/ URLs into public website_listings
  const promotedListingRow = q.get<any>(`SELECT brochure_url, floor_plan_url, image_url FROM website_listings WHERE id = ?`, promoBody1.listing.id)
  assert.ok(promotedListingRow, 'Promoted website_listing must exist')
  assert.ok(!String(promotedListingRow.brochure_url || '').includes('/api/catalog-kit/'), `website_listings.brochure_url leaked auth-gated URL: ${promotedListingRow.brochure_url}`)
  assert.ok(!String(promotedListingRow.floor_plan_url || '').includes('/api/catalog-kit/'), `website_listings.floor_plan_url leaked auth-gated URL: ${promotedListingRow.floor_plan_url}`)

  // R3: Canonical payment_plan_templates seeded during catalog sync
  const tplCount = q.val<number>(`SELECT COUNT(*) FROM payment_plan_templates WHERE deleted_at IS NULL`)!
  assert.ok(tplCount >= 8, `Expected >= 8 seeded payment_plan_templates, got ${tplCount}`)

  // R4: Uploaded custom official brochure replaces /api/catalog-kit/ default on record, manifest, and /api/public/share/:token
  const boundary = '----SWKRegressionPdfBoundary'
  const fakePdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8')
  const mpBody = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="kind"\r\n\r\nbrochure\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="title"\r\n\r\nOfficial Danube Brochure\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="shahrukhz-official.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
    fakePdf,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  const uploadBrochureRes = await app.inject({
    method: 'POST',
    url: `/api/media/properties/${shahrukhzRow.id}/upload`,
    headers: { ...authHeaders, 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: mpBody,
  })
  assert.equal(uploadBrochureRes.statusCode, 200, `Official brochure upload failed: ${uploadBrochureRes.body}`)
  const uploadedUrl = String(uploadBrochureRes.json().record?.brochure_url || '')
  assert.ok(uploadedUrl.startsWith('/api/files/'), `Uploaded brochure should replace /api/catalog-kit/ default on record, got ${uploadedUrl}`)
  const manifestAfterUpload = (await app.inject({ method: 'GET', url: `/api/catalog-kit/properties/${shahrukhzRow.id}`, headers: authHeaders })).json()
  assert.equal(manifestAfterUpload.brochureUrl, uploadedUrl, 'Catalog kit manifest must prefer uploaded brochureUrl')
  assert.ok(manifestAfterUpload.generatedBrochureUrl?.includes('/api/catalog-kit/'), 'Catalog kit manifest must still expose generatedBrochureUrl')
  const customShare = await app.inject({
    method: 'POST',
    url: '/api/share-links',
    headers: { ...authHeaders, 'content-type': 'application/json' },
    payload: { entity: 'properties', ids: [shahrukhzRow.id], title: 'Custom Brochure Share' },
  })
  assert.ok(customShare.json().url && !customShare.json().token)
  const customToken = oldLink(shahrukhzRow.id)
  const customPub = (await app.inject({ method: 'GET', url: `/api/public/share/${customToken}` })).json()
  assert.ok(String(customPub.items[0]?.brochure_url || '').includes(`/api/public/share/${customToken}/asset/`), `Public share must prioritize uploaded brochure asset, got ${customPub.items[0]?.brochure_url}`)

  // R5: Wide SVG developer emblem renders onto 960x600 non-stretched watermark plate
  const wmBuf = await watermarkPropertyImage('/media/developers/aldar-properties.svg', { propertyRef: 'DEV-ALDAR' })
  assert.ok(wmBuf.length > 5000, 'Watermarked SVG emblem buffer too small')
  const wmImg = await loadImage(wmBuf)
  assert.equal(wmImg.width, 960, `Expected 960px emblem plate width, got ${wmImg.width}`)
  assert.equal(wmImg.height, 600, `Expected 600px emblem plate height, got ${wmImg.height}`)

  // R6: Internal CRM Promoter (Shabib Siraj) registered in CRM properties, agents & campaigns; the same contact is on the public link and in the kit
  const artsRow = q.get<any>(`SELECT id, promoter_id, promoter_name, promoter_phone, agent_id FROM properties WHERE lower(title) = 'the arts district by binghatti' AND deleted_at IS NULL LIMIT 1`)
  assert.ok(artsRow, 'The Arts District by Binghatti must be seeded')
  assert.equal(artsRow.promoter_name, 'Shabib Siraj', 'Internal CRM promoter_name must be Shabib Siraj')
  assert.equal(artsRow.promoter_phone, '+971 55 155 4680', 'Internal CRM promoter_phone must be +971 55 155 4680')
  assert.ok(artsRow.agent_id, 'Internal CRM agent_id must be linked for The Arts District by Binghatti')
  const shabibAgent = q.get<any>(`SELECT id, name, phone, status FROM agents WHERE id = ? AND deleted_at IS NULL`, artsRow.agent_id)
  assert.equal(shabibAgent?.name, 'Shabib Siraj', 'Shabib Siraj must be registered in CRM agents')
  assert.equal(shabibAgent?.phone, '+971 55 155 4680')
  const artsCampaign = q.get<any>(`SELECT id, name, status, promoter_name, promoter_phone, property_id FROM campaigns WHERE property_id = ? AND deleted_at IS NULL LIMIT 1`, artsRow.id)
  assert.ok(artsCampaign, 'Active CRM campaign for The Arts District by Binghatti must exist')
  assert.equal(artsCampaign.status, 'Running')
  assert.equal(artsCampaign.promoter_name, 'Shabib Siraj')
  assert.equal(artsCampaign.promoter_phone, '+971 55 155 4680')
  const artsPubRes = await app.inject({ method: 'GET', url: '/api/public/share/the-arts-district-by-binghatti' })
  assert.equal(artsPubRes.statusCode, 200, `Public share for Arts District failed: ${artsPubRes.body}`)
  onlyOurContact(artsPubRes.json(), 'Public Share Arts District')
  assert.equal(artsPubRes.json().agent.name, 'Shabib Siraj')
  assert.equal(artsPubRes.json().agent.phone, '+971 55 155 4680')
  const artsKitRes = await app.inject({ method: 'GET', url: `/api/catalog-kit/properties/${artsRow.id}`, headers: authHeaders })
  assert.equal(artsKitRes.statusCode, 200, `Catalog kit for Arts District failed: ${artsKitRes.body}`)
  onlyOurContact(artsKitRes.json(), 'Catalog Kit Arts District')

  // R7: Dedicated CRM Promoter Showcase Link (/api/public/promo/the-arts-district-by-binghatti) serves Shabib Siraj (+971 55 155 4680) + routes VIP enquiries to Shabib in CRM
  const promoGet = await app.inject({ method: 'GET', url: '/api/public/promo/the-arts-district-by-binghatti' })
  assert.equal(promoGet.statusCode, 200, `Public promo API failed: ${promoGet.body}`)
  const promoBody = promoGet.json()
  assert.equal(promoBody.promoter?.name, 'Shabib Siraj')
  assert.equal(promoBody.promoter?.phone, '+971 55 155 4680')
  assert.equal(promoBody.typologies?.length, 3, 'Expected 3 Arts District unit typologies')
  assert.ok(promoBody.project?.videoUrl?.includes('the-arts-district-by-binghatti-film'), 'Promo payload missing narrated film URL')
  assert.ok(promoBody.project?.brochureUrl?.includes('the-arts-district-by-binghatti-brochure'), 'Promo payload missing brochure PDF URL')
  const promoEnq = await app.inject({
    method: 'POST',
    url: '/api/public/promo/the-arts-district-by-binghatti/enquiry',
    headers: { 'content-type': 'application/json' },
    payload: { name: 'VIP Launch Buyer', phone: '+971 50 987 6543', unit_type: '2-Bedroom Corner (AED 1,300,000)', consent: true },
  })
  assert.equal(promoEnq.statusCode, 200, `Promo enquiry failed: ${promoEnq.body}`)
  const createdLeadId = promoEnq.json().lead_id
  assert.ok(createdLeadId, 'Promo enquiry must create a CRM lead')
  const promoLead = q.get<any>(`SELECT id, promoter_id, campaign_id, destination FROM leads WHERE id = ?`, createdLeadId)
  assert.equal(promoLead?.promoter_id, artsRow.promoter_id, 'Promo lead must be attributed to Shabib Siraj as CRM promoter')
  assert.equal(promoLead?.campaign_id, artsCampaign.id, 'Promo lead must link to the active Arts District CRM campaign')

  console.log('uae-projects-catalog Review-Fix regression checks: OK (payment milestones 100%, website URL hygiene, 8 payment templates, uploaded brochure precedence, 960x600 SVG watermark plate, CRM Promoter Shabib Siraj + /p/ promo link + zero public share leak)')
} finally {
  await app.close()
  db.close()
  fs.rmSync(dataDir, { recursive: true, force: true })
}
process.exit(0)
