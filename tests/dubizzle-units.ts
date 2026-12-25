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
const { seedBayutListingsFromWorkbook, syncDubizzleUnits, submitListingsForWebsite, managerApproveWebsiteListing, ownerApproveWebsiteListing, listEnrichedPortalListings } = await import('../src/server/domain/bayut-sync')
const units = JSON.parse(fs.readFileSync('src/server/seed/dubizzle-units.json', 'utf8')) as { bayut_listing_id: string; portal_ref: string; price: number; photos: string[]; check: string; record?: unknown }[]

ensureDirs()
syncSchema()
await seedReference()
seedBayutListingsFromWorkbook()

const byBayut = (id: string) => q.get<Record<string, any>>(`SELECT * FROM portal_listings WHERE bayut_listing_id = ?`, id)!
const matched = units.filter(u => !u.record)
const [edited, plain] = [matched[0]!, matched[1]!]
patchRecord(getDef('portal_listings'), byBayut(edited.bayut_listing_id).id, { price: 12345, image_url: '/media/uploads/own.webp', gallery_json: ['/media/uploads/own.webp'] }, SYSTEM_CTX)
// One listing that is free to publish, and one on hold that was approved before the hold existed.
const owner = { user: q.get<any>(`SELECT * FROM users WHERE email = 'shabib@swk.properties'`), system: false } as any
const clear = byBayut(matched.find(u => !u.check)!.bayut_listing_id), wasLive = byBayut(matched.find(u => u.check)!.bayut_listing_id)
const publicId = (await ownerApproveWebsiteListing(clear.id, owner, { deployNow: false })).websiteListing.id
q.run(`UPDATE portal_listings SET website_approval_status = 'Live on Website', website_listing_id = ? WHERE id = ?`, publicId, wasLive.id)
const websiteBefore = q.val<number>(`SELECT COUNT(*) FROM website_listings`)

assert.deepEqual(syncDubizzleUnits(), { updated: matched.length, added: units.length - matched.length })
assert.deepEqual(syncDubizzleUnits(), { updated: 0, added: 0 }, 'runs once')

assert.equal(byBayut(wasLive.bayut_listing_id).website_approval_status, 'Not Submitted', 'a unit on hold loses its approval')
assert.equal(byBayut(clear.bayut_listing_id).website_approval_status, 'Live on Website', 'other approved listings stay')
assert.equal(Number(q.val(`SELECT published FROM website_listings WHERE id = ?`, publicId)), 0, 'a unit on hold comes off the website')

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

// The Owner's three groups: check note, changed rent (always has a note), no longer on Dubizzle. None can reach the website.
const rows = listEnrichedPortalListings().rows as Record<string, any>[]
const held = rows.filter(r => r.website_hold)
const gone = rows.filter(r => r.bayut_listing_id && !units.some(u => u.bayut_listing_id === r.bayut_listing_id))
assert.equal(gone.length, 33)
assert.equal(held.length, units.filter(u => u.check).length + gone.length)
assert.ok(gone.every(r => r.website_hold))
for (const r of held) {
  await assert.rejects(submitListingsForWebsite([r.id], owner), /on hold/)
  await assert.rejects(managerApproveWebsiteListing(r.id, owner), /on hold/)
  await assert.rejects(ownerApproveWebsiteListing(r.id, owner, { deployNow: false }), /on hold/)
}
const free = rows.find(r => !r.website_hold && r.website_approval_status === 'Not Submitted')!
assert.equal((await submitListingsForWebsite([free.id], owner)).count, 1, 'other listings can still be submitted')
assert.equal(q.val<number>(`SELECT COUNT(*) FROM website_listings`), websiteBefore)

// The old buy and rent listings of the first website import leave the public feed once; everything else stays.
const { seedWebsiteContent, unpublishOldBuyRentListings, buildWebsiteExport } = await import('../src/server/website')
q.run(`UPDATE website_listings SET deleted_at = '2026-12-26T00:00:00.000Z'`) // the import only runs on an empty table
seedWebsiteContent()
const clearRental = rows.find(r => !r.website_hold && r.website_approval_status === 'Not Submitted' && r.id !== free.id)!
const laterSlug = (await ownerApproveWebsiteListing(clearRental.id, owner, { deployNow: false })).websiteListing.slug
q.run(`UPDATE website_listings SET slug = '2-br-apartment-in-saleh-bin-lahej-building-341-al-barsha-109232-i5tnli' WHERE slug = ?`, laterSlug)
const staffSlug = (await ownerApproveWebsiteListing(clear.id, owner, { deployNow: false })).websiteListing.slug
assert.equal(unpublishOldBuyRentListings(), 45, 'the 44 of the import and the approved rental')
assert.equal(unpublishOldBuyRentListings(), 0, 'runs once')
const feed = buildWebsiteExport().listings as Record<string, any>[]
assert.deepEqual(feed.filter(l => l.purpose !== 'off-plan').map(l => l.slug), [staffSlug], 'a rental approved by staff is not touched')
assert.equal(feed.filter(l => l.purpose === 'off-plan').length, 13, 'off-plan stays')
assert.equal(q.val(`SELECT website_approval_status FROM portal_listings WHERE id = ?`, clearRental.id), 'Not Submitted')

const files = new Set(fs.readdirSync('public/media/units').map(f => f.replace(/\.webp$/, '')))
const used = new Set(units.flatMap(u => u.photos))
assert.deepEqual([...used].filter(p => !files.has(p)), [], 'every photo file is in the repository')
assert.deepEqual([...files].filter(f => !used.has(f)), [], 'no unused photo files')
console.log(`Dubizzle units: ${matched.length} updated, ${added.length} added, ${used.size} photos, ${held.length} on website hold. All checks passed.`)
process.exit(0)
