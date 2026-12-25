/** SWK's own Dubizzle adverts in the inventory: real photos on the Bayut rows, new rows added, staff edits kept, nothing on the website. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-dubizzle-'))
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = ''
  process.env.REQUIRE_DATABASE_URL = 'false'
}
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.OFFPLAN_LAUNCHES = 'false'
process.env.NODE_ENV = 'test'

const { ensureDirs } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { getDef, patchRecord, SYSTEM_CTX } = await import('../src/server/engine')
const { seedBayutListingsFromWorkbook, syncDubizzleUnits } = await import('../src/server/domain/bayut-sync')
const units = JSON.parse(fs.readFileSync('src/server/seed/dubizzle-units.json', 'utf8')) as { bayut_listing_id: string; portal_ref: string; price: number; photos: string[]; record?: unknown }[]

ensureDirs()
syncSchema()
await seedReference()
seedBayutListingsFromWorkbook()

const byBayut = (id: string) => q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE bayut_listing_id = ?`, id)!
const matched = units.filter(u => !u.record)
const [edited, plain] = [matched[0]!, matched[1]!]
patchRecord(getDef('portal_listings'), byBayut(edited.bayut_listing_id).id, { price: 12345, image_url: '/media/uploads/own.webp', gallery_json: ['/media/uploads/own.webp'] }, SYSTEM_CTX)
const websiteBefore = q.val<number>(`SELECT COUNT(*) FROM website_listings`)

assert.deepEqual(syncDubizzleUnits(), { updated: matched.length, added: units.length - matched.length })
assert.deepEqual(syncDubizzleUnits(), { updated: 0, added: 0 }, 'runs once')

const kept = byBayut(edited.bayut_listing_id)
assert.equal(Number(kept.price), 1234500, 'a price staff changed is kept')
assert.equal(kept.image_url, '/media/uploads/own.webp', 'a photo staff uploaded stays the main photo')
const row = byBayut(plain.bayut_listing_id)
assert.deepEqual(JSON.parse(row.gallery_json), plain.photos.map(p => `/media/units/${p}.webp`), 'stock pictures are replaced, in advert order')
assert.equal(Number(row.price), plain.price * 100)

const added = q.all<Record<string, any>>(`SELECT * FROM portal_listings WHERE portal = 'Dubizzle'`)
assert.equal(added.length, units.length - matched.length)
assert.ok(added.every(r => r.department === 'Leasing' && r.website_approval_status === 'Not Submitted' && !r.website_listing_id))
assert.equal(q.val<number>(`SELECT COUNT(*) FROM website_listings`), websiteBefore, 'nothing is published to the website')

const files = new Set(fs.readdirSync('public/media/units').map(f => f.replace(/\.webp$/, '')))
const used = new Set(units.flatMap(u => u.photos))
assert.deepEqual([...used].filter(p => !files.has(p)), [], 'every photo file is in the repository')
assert.deepEqual([...files].filter(f => !used.has(f)), [], 'no unused photo files')
console.log(`Dubizzle units: ${matched.length} updated, ${added.length} added, ${used.size} photos. All checks passed.`)
process.exit(0)
