import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-showcase-seed-'))
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.NODE_ENV = 'test'

const { ensureDirs } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { seedUaeDevelopersAndCommunities } = await import('../src/server/domain/uae-catalog-sync')
const { seedShowcaseLaunches } = await import('../src/server/domain/showcase-seed')
const { ALL_SHOWCASE_PROFILES, findShowcaseProfile } = await import('../src/server/domain/showcase-profiles')

ensureDirs()
syncSchema()
await seedReference()
seedUaeDevelopersAndCommunities()

// 1. All flagship profiles pass zero-leak & canonical checks
const LEAK_RE = /800\s*anax|800\s*2629|anaxdevelopments\.com|sales@anax|\+971\s*55\s*551\s*8117|basem\s+nassar/i
assert.ok(ALL_SHOWCASE_PROFILES.length >= 40, `Expected >=40 showcase profiles, got ${ALL_SHOWCASE_PROFILES.length}`)
for (const p of ALL_SHOWCASE_PROFILES) {
  const dump = JSON.stringify(p)
  assert.ok(!LEAK_RE.test(dump), `Developer contact leak detected in profile ${p.slug}`)
  assert.ok(p.units.length >= 1, `Profile ${p.slug} must have at least 1 unit type`)
  assert.ok(p.milestones.length >= 2, `Profile ${p.slug} must have payment milestones`)
}

// 2. Alias lookup works
assert.equal(findShowcaseProfile('kyomi')?.slug, 'kyomi-by-anax')
assert.equal(findShowcaseProfile('KYOMI Residences by ANAX')?.slug, 'kyomi-by-anax')
assert.equal(findShowcaseProfile('v-suites')?.slug, 'v-suites-by-anax')
assert.equal(findShowcaseProfile('the-hudson-jvc')?.slug, 'the-hudson-by-crystal')
assert.equal(findShowcaseProfile('zeta')?.slug, 'zeta-by-acube')
assert.equal(findShowcaseProfile('the-archive')?.slug, 'the-archive-by-imtiaz')

// 3. First seed adds all seedInOs profiles; second seed is 100% idempotent
const expectedSeeded = ALL_SHOWCASE_PROFILES.filter(p => p.seedInOs).length
const r1 = seedShowcaseLaunches()
assert.equal(r1.added, expectedSeeded, `Expected ${expectedSeeded} added on first run, got ${r1.added}`)

const r2 = seedShowcaseLaunches()
assert.equal(r2.added, 0, 'Second seedShowcaseLaunches() run must be idempotent (0 added)')

// 4. Verify KYOMI row & project_page_url invariant
const kyomi = q.get<any>(`SELECT * FROM properties WHERE lower(title) = ? AND deleted_at IS NULL`, 'kyomi residences by anax')
assert.ok(kyomi, 'KYOMI Residences by ANAX must be seeded in properties')
assert.equal(kyomi.is_off_plan, 1)
assert.equal(kyomi.project_page_url, null, 'the seed leaves the link to applyLaunchPages()')
assert.equal(kyomi.handover_quarter, 'Q1 2028', 'the date of the project page')
assert.equal(kyomi.payment_plan, '30/70')
assert.ok(kyomi.developer_ref, 'KYOMI must resolve developer_ref to ANAX Developments')
assert.equal(kyomi.brochure_url, 'https://projects.swk.properties/kyomi-by-anax/brochure.pdf')
assert.equal(kyomi.video_url, 'https://projects.swk.properties/kyomi-by-anax/film.mp4')

// 5. Verify Zoya, Wasl, Tiger, Reef, Acube, Imtiaz, Crystal rows present
for (const title of [
  'V-Suites by ANAX',
  'The Hudson by Crystal',
  'Mirari Lagoons by Zoya',
  'Eterea by Zoya',
  'Siana by Zoya',
  'Zeta by Acube',
  'The Archive by Imtiaz',
  'Reef 998 by Reef',
  'Lily Tower by Tiger',
  'Nine Collective by Wasl',
  'Cedarwood Estates South by Wasl',
]) {
  const row = q.get<any>(`SELECT id, is_off_plan, project_page_url FROM properties WHERE lower(title) = ? AND deleted_at IS NULL`, title.toLowerCase())
  assert.ok(row, `Expected seeded flagship property: ${title}`)
  assert.equal(row.is_off_plan, 1)
  assert.equal(row.project_page_url, null)
}

// 6. Verify existing bare live OS row ("KYOMI by ANAX" with empty media) is enriched in-place without duplicating
q.run(`DELETE FROM properties WHERE lower(title) = 'kyomi residences by anax'`)
const bareId = Number(
  q.run(
    `INSERT INTO properties (title, project_name, status, is_off_plan, active, price, media, notes, created_at, updated_at) VALUES ('KYOMI by ANAX', 'KYOMI', 'Available', 1, 1, 0, '[]', '', datetime('now'), datetime('now'))`,
  ).lastInsertRowid,
)
const r3 = seedShowcaseLaunches()
assert.equal(r3.added, 0, 'Enriching existing KYOMI by ANAX row must NOT insert a duplicate row')
const enriched = q.get<any>(`SELECT * FROM properties WHERE id = ?`, bareId)
assert.equal(enriched.brochure_url, 'https://projects.swk.properties/kyomi-by-anax/brochure.pdf')
assert.equal(enriched.video_url, 'https://projects.swk.properties/kyomi-by-anax/film.mp4')
assert.ok(JSON.parse(enriched.media).length >= 10, 'Bare row must be enriched with KYOMI renders and floorplans')
assert.ok(String(enriched.notes).includes('ShowcaseSlug: kyomi-by-anax.'))

console.log(`offplan-showcase-seed: ${r1.added} seeded flagships (${ALL_SHOWCASE_PROFILES.length} total profiles) — ok`)
