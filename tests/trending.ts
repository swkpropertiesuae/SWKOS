// The trending off-plan list: every project lands in Projects once, staff changes stay, and a presentation only says what the register says.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-trending-'))
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-trending-secret-0123456789'
if (!process.env.DATABASE_URL) { process.env.DATABASE_URL = ''; process.env.REQUIRE_DATABASE_URL = 'false' }
process.env.DEMO_ENABLED = 'false'; process.env.STARTER_DATA = 'false'; process.env.NODE_ENV = 'test'

const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { ensureDirs } = await import('../src/server/config')
const { q } = await import('../src/server/db')
const { hashPassword } = await import('../src/server/auth')
const { runUaeCatalogMigrationAndSeed } = await import('../src/server/domain/uae-catalog-sync')
const { UAE_PROJECTS, UAE_COMMUNITIES_BY_CODE, UAE_DEVELOPERS_BY_CODE } = await import('../src/shared/uae-catalog')
const { TRENDING, plannedHandover, solidPrices, trendingPhoto, trendingTitle } = await import('../src/shared/uae-catalog/trending')
const { buildTrendingPack, listTrending, seedTrendingProjects } = await import('../src/server/domain/trending')
const { assetsOf, buildPdfPack, fmtAedGuide, getAsset, getEcoFor, newAsset, readStored, redrawOldContact } = await import('../src/server/domain/ecosystem')
const { offPlanShare } = await import('../src/server/domain/launch-pages')
const { hmacWithAppSecret } = await import('../src/server/settings')
const { buildApp } = await import('../src/server/app')

// the list itself
const slugs = new Set(UAE_PROJECTS.map(p => p.slug))
assert.equal(new Set(TRENDING.map(p => p.slug)).size, TRENDING.length, 'no project twice')
assert.equal(new Set(TRENDING.map(p => trendingTitle(p).toLowerCase())).size, TRENDING.length, 'no title twice')
TRENDING.forEach((p, i) => {
  assert.ok(p.sales >= 100, `${p.slug} has 100 sales`)
  assert.ok(!i || TRENDING[i - 1]!.sales >= p.sales, 'ranked by sales')
  assert.ok(!p.cat || slugs.has(p.cat), `${p.cat} is in the catalogue`)
  assert.ok(!p.comm || UAE_COMMUNITIES_BY_CODE.has(p.comm), `${p.comm} is a community`)
  assert.ok(p.dev ? UAE_DEVELOPERS_BY_CODE.has(p.dev) : p.devName, `${p.slug} has a developer`)
  assert.match(p.src, /^https:\/\/www\.dubairealestatedata\.com\/projects\//)
})
for (const p of TRENDING) assert.ok(fs.existsSync(path.join('public', trendingPhoto(p))), trendingPhoto(p))
for (const dev of ['EMAAR', 'SOBHA', 'BINGHATTI', 'AZIZI', 'DAMAC', 'DANUBE']) assert.ok(TRENDING.some(p => p.dev === dev), dev)

ensureDirs(); syncSchema(); await seedReference()
await runUaeCatalogMigrationAndSeed({ seedProjects: true, skipBackup: true })
const before = Number(q.val(`SELECT COUNT(*) FROM properties`))
const matched = TRENDING.filter(p => p.cat && plannedHandover(p))
const specOf = (slug: string) => UAE_PROJECTS.find(x => x.slug === slug)!
const edited = matched[0]!, untouched = matched[1]!
q.run(`UPDATE properties SET handover_quarter = 'Q1 2031', total_units = 77 WHERE title = ?`, specOf(edited.cat!).title)
const renamed = matched[2]!, removed = matched[3]!
q.run(`UPDATE properties SET title = 'Renamed by staff' WHERE title = ?`, specOf(renamed.cat!).title)
q.run(`UPDATE properties SET deleted_at = '2026-12-01' WHERE title = ?`, specOf(removed.cat!).title)

const first = seedTrendingProjects()
assert.equal(first.added, TRENDING.filter(p => !p.cat).length, 'a project that staff renamed or removed is not added again')
assert.equal(listTrending().find(p => p.slug === renamed.slug)!.record_id, Number(q.val(`SELECT id FROM properties WHERE title = 'Renamed by staff'`)))
assert.equal(listTrending().find(p => p.slug === removed.slug)!.record_id, null)
assert.equal(Number(q.val(`SELECT COUNT(*) FROM properties`)), before + first.added)
assert.deepEqual(seedTrendingProjects(), { added: 0, corrected: 0 }, 'a second start adds nothing')
const row = (title: string) => q.get<any>(`SELECT * FROM properties WHERE title = ? AND deleted_at IS NULL`, title)
assert.equal(row(specOf(edited.cat!).title).handover_quarter, 'Q1 2031', 'what staff typed stays')
assert.equal(Number(row(specOf(edited.cat!).title).total_units), 77)
assert.equal(Number(row(specOf(untouched.cat!).title).total_units), untouched.homes, 'a guessed figure becomes the registered one')
assert.equal(row(specOf(untouched.cat!).title).available_units, null, 'available units are not on the register')

const fresh = TRENDING.find(p => !p.cat && solidPrices(p).length && plannedHandover(p))!
const added = row(trendingTitle(fresh))
assert.equal(added.price, null, 'no starting price is made up')
assert.equal(added.payment_plan, null)
assert.ok(!added.syndicate_bayut && !added.syndicate_pf && !added.syndicate_dubizzle, 'stays off the portals')
assert.equal(new Set(q.all<any>(`SELECT property_no FROM properties`).map(r => r.property_no)).size, before + first.added, 'every project number is its own')

// one presentation
await buildTrendingPack(fresh, null)
const eco = getEcoFor('properties', added.id)!
const made = assetsOf(eco.id)
assert.deepEqual(made.map(a => a.kind).sort(), ['corporate_poster', 'corporate_poster', 'corporate_poster', 'corporate_poster', 'model_3d', 'note', 'note', 'pdf_pack'])
assert.ok(made.every(a => a.status === 'ready'), JSON.stringify(made.map(a => [a.kind, a.status, a.error])))
for (const a of made.filter(x => x.kind === 'corporate_poster')) {
  const buf = await readStored(a.stored)
  assert.equal(buf.subarray(0, 3).toString('hex'), 'ffd8ff')
  assert.ok(buf.length < 700_000, `a poster is ${buf.length} bytes`)
}
const pdf = made.find(a => a.kind === 'pdf_pack')!
assert.equal((await readStored(pdf.stored)).subarray(0, 5).toString(), '%PDF-')
assert.ok(listTrending().find(p => p.slug === fresh.slug)!.ready)
// again: same entries, so a link sent to a client still opens; staff files stay
q.run(`UPDATE ecosystem_assets SET meta_json = ? WHERE id = ?`, JSON.stringify({ trending: true, share_token: 'sent-to-client' }), pdf.id)
const own = newAsset(eco.id, { kind: 'note', title: 'My note', prompt: 'keep', status: 'ready' })
await buildTrendingPack(fresh, null)
const after = assetsOf(eco.id)
assert.equal(after.length, made.length + 1)
assert.ok(after.some(a => a.id === own))
assert.equal(JSON.parse(after.find(a => a.id === pdf.id)!.meta_json).share_token, 'sent-to-client')

// words that go to clients: real figures, no promises
for (const { slug, record_id } of listTrending()) {
  if (slug === removed.slug) continue
  const id = Number(record_id), p = { slug }
  const { message: text } = offPlanShare('properties', [id], 'Talha Shabbir')!
  assert.ok(text.includes('Talha Shabbir, +971 55 155 4680') && offPlanShare('properties', [id])!.message.includes('Shabib Siraj, +971 55 155 4680'), 'staff name, one number')
  assert.doesNotMatch(text, /guarantee|exclusive|\b(yield|ROI|undefined|null|NaN)\b/i, p.slug)
}
assert.equal(fmtAedGuide(120_000_000), 'AED 120M', 'a price above 100 million is not cut by 100')

// a normal listing gets the same look
const other = row('Greenway 2 at Emaar South by Emaar') ?? q.get<any>(`SELECT * FROM properties WHERE price IS NOT NULL AND deleted_at IS NULL ORDER BY id LIMIT 1`)
const { ensureEcosystem } = await import('../src/server/domain/ecosystem')
const eco2 = ensureEcosystem('properties', other.id)!, pdf2 = newAsset(eco2.id, { kind: 'pdf_pack', title: 'Pack' })
await buildPdfPack(eco2, pdf2)
assert.equal(assetsOf(eco2.id)[0]!.status, 'ready')

// posters and packs from before the one contact are drawn again in their place, once; one made around an AI picture is not offered any more
const oldPack = getAsset(pdf2)!, aiPoster = newAsset(eco2.id, { kind: 'corporate_poster', title: 'AI', status: 'ready', provider: 'gemini+swk-corporate-poster', stored: 'old.jpg' })
assert.ok(await redrawOldContact() > 0)
assert.notEqual(getAsset(pdf2)!.stored, oldPack.stored)
assert.equal(getAsset(pdf2)!.status, 'ready')
assert.equal(getAsset(aiPoster)!.status, 'failed')
assert.equal(await redrawOldContact(), 0, 'only once')

// who may do what
const pw = 'SwkTrending-2026!'
q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
const app = await buildApp(); await app.ready()
const login = async (email: string) => {
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email, password: pw } })
  assert.equal(r.statusCode, 200, r.body)
  return { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
}
const agent = await login('talha@swk.properties'), owner = await login('shabib@swk.properties')
assert.equal((await app.inject({ method: 'GET', url: '/api/ecosystem/trending' })).statusCode, 401)
const list = (await app.inject({ method: 'GET', url: '/api/ecosystem/trending', headers: agent })).json()
assert.equal(list.items.length, TRENDING.length)
assert.equal(list.manager, false)
assert.equal((await app.inject({ method: 'POST', url: '/api/ecosystem/trending/build', headers: agent, payload: {} })).statusCode, 403)

// everybody on the team shares any project in their own name, also one whose presentation is not built yet
const other2 = TRENDING.find(p => p.slug !== fresh.slug && !list.items.find((i: any) => i.slug === p.slug).ready)!
for (const p of [fresh, other2]) {
  const s = await app.inject({ method: 'GET', url: `/api/ecosystem/trending/${p.slug}/share`, headers: agent })
  assert.equal(s.statusCode, 200, s.body)
  const { contact, message, link } = s.json()
  assert.deepEqual([contact.name, contact.phone], ['Talha Shabbir', '+971 55 155 4680'])
  assert.ok(message.includes(link) && message.includes('Talha Shabbir, +971 55 155 4680'))
  assert.match(link, /^https:\/\/projects\.swk\.properties\/.+by=Talha%20Shabbir$/)
  // a PDF link that was sent before 31/12/2026 keeps working
  const n = TRENDING.indexOf(p), uid = q.val<number>(`SELECT id FROM users WHERE email = 'talha@swk.properties'`), at = `/pack/${n}-${uid}-${hmacWithAppSecret(`pack:${p.slug}:${uid}`).slice(0, 20)}`, pack = await app.inject({ method: 'GET', url: at })
  assert.equal(pack.statusCode, 200, pack.body)
  assert.equal(pack.rawPayload.subarray(0, 5).toString(), '%PDF-', 'the client opens the pack without a login')
  assert.equal((await app.inject({ method: 'GET', url: at.replace(/-(\d+)-/, '-999-') })).statusCode, 404, 'the link cannot be changed to another name')
}
assert.equal((await app.inject({ method: 'GET', url: `/api/ecosystem/trending/${fresh.slug}/share` })).statusCode, 401)
const poster = await app.inject({ method: 'GET', url: `/api/ecosystem/trending/${fresh.slug}/files/story`, headers: agent })
assert.equal(poster.rawPayload.subarray(0, 3).toString('hex'), 'ffd8ff')
assert.equal((await app.inject({ method: 'GET', url: `/api/ecosystem/trending/${fresh.slug}/files/constructor`, headers: agent })).statusCode, 404)
assert.equal(assetsOf(eco.id).length, after.length, 'sharing stores nothing')
const started = (await app.inject({ method: 'POST', url: '/api/ecosystem/trending/build', headers: owner, payload: { slugs: [TRENDING[0]!.slug] } })).json()
assert.equal(started.total, 1)
for (let i = 0; i < 60; i++) {
  const r = (await app.inject({ method: 'GET', url: '/api/ecosystem/trending', headers: owner })).json()
  if (!r.run.running) { assert.equal(r.run.done, 1, r.run.error); assert.ok(r.items[0].ready); break }
  await new Promise(r2 => setTimeout(r2, 250))
}
await app.close()
console.log(`trending: ${TRENDING.length} projects, ${first.added} added, ${first.corrected} corrected — ok`)
process.exit(0)
