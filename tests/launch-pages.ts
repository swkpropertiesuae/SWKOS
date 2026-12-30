// SWK OS and projects.swk.properties show the same off-plan projects.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-launch-pages-'))
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-launch-pages-secret-0123456789'
if (!process.env.DATABASE_URL) { process.env.DATABASE_URL = ''; process.env.REQUIRE_DATABASE_URL = 'false' }
process.env.DEMO_ENABLED = 'false'; process.env.STARTER_DATA = 'false'; process.env.NODE_ENV = 'test'

const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { dirs, ensureDirs } = await import('../src/server/config')
const { q } = await import('../src/server/db')
const { runUaeCatalogMigrationAndSeed } = await import('../src/server/domain/uae-catalog-sync')
const { seedTrendingProjects } = await import('../src/server/domain/trending')
const { applyLaunchPages, publicOffPlan, retireOldOffPlan, RETIRE_KEY } = await import('../src/server/domain/launch-pages')
const { LAUNCH_PAGES, launchUrl, projectPageUrl } = await import('../src/shared/uae-catalog/launch-pages')
const { TRENDING, trendingTitle } = await import('../src/shared/uae-catalog/trending')
const { UAE_OFFPLAN_PROJECTS } = await import('../src/shared/uae-catalog')
const { buildApp } = await import('../src/server/app')

// the list
assert.deepEqual(new Set(LAUNCH_PAGES.map(p => p.slug)), new Set(['the-arts-district-by-binghatti', ...TRENDING.map(p => p.slug)]), 'one page for each project')
for (const p of LAUNCH_PAGES) {
  assert.ok(p.pics >= 1, p.slug)
  assert.equal(p.plan.reduce((n, s) => n + s[0], 0), p.plan.length ? 100 : 0, `${p.slug}: the plan adds up`)
}
assert.equal(UAE_OFFPLAN_PROJECTS.length, 1 + TRENDING.filter(p => p.cat).length, 'the rest of the catalogue is out')

ensureDirs(); syncSchema(); await seedReference()
await runUaeCatalogMigrationAndSeed({ seedProjects: true, skipBackup: true })

// a live system still has old catalogue projects: one untouched, one with a unit in it, one somebody edited, one of the 202
const ts = '2026-11-28T00:00:00.000Z', old = (title: string, slug: string) => q.insert(`INSERT INTO properties (title, project_name, status, is_off_plan, active, price, latitude, longitude, amenities, media, notes, created_at, updated_at, version) VALUES (?, ?, 'Off-Plan', 1, 1, 120000000, '25.1', '55.2', 'Pool', '[{"id":"a","kind":"photo","url":"/media/communities/jvc.webp"}]', ?, ?, ?, 1)`, title, title, `SWK Master UAE Catalog (v5). Source: test. Slug: ${slug}. phone 050 123 4567`, ts, ts)
const gone = old('Old Tower', 'old-tower'), asked = old('Asked Tower', 'asked-tower'), edited = old('Edited Tower', 'edited-tower')
q.run(`INSERT INTO units (unit_no, property_id, created_at, updated_at) VALUES ('101', ?, ?, ?)`, asked, ts, ts)
q.run(`INSERT INTO audit_log(at, user_id, entity, record_id, action) VALUES (?, 1, 'properties', ?, 'update')`, ts, edited)

seedTrendingProjects()
const rowOf = (title: string) => q.get<any>(`SELECT * FROM properties WHERE lower(title) = ? AND deleted_at IS NULL`, title.toLowerCase())
const fresh = TRENDING.find(p => !p.cat)!, staffPhoto = { id: 'mine', kind: 'photo', url: 'https://example.com/mine.jpg', order: 0, is_cover: true }
const other = TRENDING.filter(p => !p.cat)[1]!
q.run(`UPDATE properties SET media = ?, brochure_url = 'https://example.com/staff.pdf' WHERE id = ?`, JSON.stringify([staffPhoto]), rowOf(trendingTitle(other)).id)

assert.equal(applyLaunchPages(), LAUNCH_PAGES.length)
assert.equal(applyLaunchPages(), 0, 'only once')
assert.deepEqual(retireOldOffPlan(), { removed: 1, kept: 2 })
assert.equal(retireOldOffPlan(), null, 'only once')
const deleted = (id: number) => q.val(`SELECT deleted_at FROM properties WHERE id = ?`, id)
assert.equal(deleted(gone), q.val(`SELECT value FROM settings WHERE key = ?`, RETIRE_KEY), 'the date in settings brings them back')
assert.ok(!deleted(asked) && !deleted(edited))

const a = rowOf(trendingTitle(fresh)), media = JSON.parse(a.media)
assert.equal(a.project_page_url, launchUrl(fresh.slug))
assert.equal(media[0].url, launchUrl(fresh.slug, 'p01.jpg'))
assert.ok(media[0].is_cover && media.some((m: any) => m.kind === 'floorplan') && media.some((m: any) => m.kind === 'video') && !media.some((m: any) => m.url.startsWith('/media/')), 'the page pictures replace the placeholder')
assert.equal(a.video_url, launchUrl(fresh.slug, 'film.mp4'))
const b = rowOf(trendingTitle(other)), mineFirst = JSON.parse(b.media)
assert.equal(b.brochure_url, 'https://example.com/staff.pdf', 'what staff typed stays')
assert.deepEqual(mineFirst.filter((m: any) => m.is_cover).map((m: any) => m.id), ['mine'], 'the cover staff chose stays')
const arts = rowOf('The Arts District by Binghatti')
assert.equal(arts.project_page_url, launchUrl('the-arts-district-by-binghatti'))
assert.ok(JSON.parse(arts.media)[0].url.startsWith('/media/launches/'), 'The Arts District keeps its own pictures')
assert.equal(projectPageUrl({ id: 7 }, 'Talha S'), 'https://projects.swk.properties/new/?p=os-7&by=Talha%20S')

// the public list: what staff add shows up by itself, and only what a client may see
const items = () => publicOffPlan().items
assert.deepEqual(items().map(i => i.name).sort(), ['Asked Tower', 'Edited Tower'], 'projects with their own page are not listed twice')
const one = items().find(i => i.name === 'Asked Tower')!
assert.equal(one.price, 1_200_000)
assert.equal(one.intro, '')
assert.deepEqual(one.pics, [[`/live/${asked}/0`, `/live/${asked}/0`]])
assert.doesNotMatch(JSON.stringify(publicOffPlan()), /050 123|Slug:|notes|commission/)
q.run(`UPDATE properties SET status = 'Sold' WHERE id = ?`, asked)
q.run(`UPDATE properties SET deleted_at = ? WHERE id = ?`, ts, a.id)
assert.deepEqual(items().map(i => i.name), ['Edited Tower'])
assert.deepEqual(publicOffPlan().off, [fresh.slug], 'a listed project that staff took out leaves the website')

const app = await buildApp(); await app.ready()
const list = await app.inject({ method: 'GET', url: '/api/public/offplan' })
assert.equal(list.statusCode, 200); assert.equal(list.json().items.length, 1)
const photo = await app.inject({ method: 'GET', url: `/api/public/offplan/${edited}/photo/0` })
assert.equal(photo.statusCode, 200); assert.equal(photo.rawPayload.subarray(8, 12).toString(), 'WEBP')
for (const url of [`/api/public/offplan/${edited}/photo/9`, `/api/public/offplan/${asked}/photo/0`, `/api/public/offplan/x/photo/0`]) assert.equal((await app.inject({ method: 'GET', url })).statusCode, 404, url)
// phones send photos without their type: the photo shows, any other file does not
const stored = (name: string, data: string | Buffer) => { fs.writeFileSync(path.join(dirs.uploads, name), data); return `/api/files/${q.insert(`INSERT INTO attachments (file_name, stored_name, mime, link_entity, link_id, created_at, updated_at) VALUES (?, ?, 'application/octet-stream', 'properties', ?, ?, ?)`, name, name, edited, ts, ts)}/download` }
q.run(`UPDATE properties SET media = ? WHERE id = ?`, JSON.stringify([stored('phone.webp', fs.readFileSync('public/media/communities/jvc.webp')), stored('notes.pdf', '%PDF-1.4 private')].map((url, i) => ({ id: `p${i}`, kind: 'photo', url, order: i }))), edited)
assert.deepEqual(await Promise.all([0, 1].map(async n => (await app.inject({ method: 'GET', url: `/api/public/offplan/${edited}/photo/${n}` })).statusCode)), [200, 404])
await app.close()
console.log(`launch-pages: ${LAUNCH_PAGES.length} projects — ok`)
process.exit(0)
