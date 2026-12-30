/** One click from a property or unit to swkpropertiesuae.com, against a stand-in for the website source: what is sent, what is refused, what stays as it is there. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-website-'))
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = ''
  process.env.REQUIRE_DATABASE_URL = 'false'
}
Object.assign(process.env, { DEMO_ENABLED: 'false', STARTER_DATA: 'false', OFFPLAN_LAUNCHES: 'false', NODE_ENV: 'test', WEBSITE_GITHUB_TOKEN: '', WEBSITE_GITHUB_REPO: 'test/website', WEBSITE_DEPLOY_HOOK_URL: '' })

const { ensureDirs, dirs } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { createRecord, deleteRecord, getDef, patchRecord, SYSTEM_CTX } = await import('../src/server/engine')
const { loadUser } = await import('../src/server/auth')
const { deployWebsite, pullSyncFromWebsite, seedWebsiteContent, unpublishOldBuyRentListings } = await import('../src/server/website')
const { listPublishableOsInventory, publishOsRecordToWebsite, syncWebsite, unpublishOsRecordFromWebsite, websiteListingStatusForRecord } = await import('../src/server/domain/website-sync')
const { createQuickInventory, managerApproveWebsiteListing, ownerApproveWebsiteListing } = await import('../src/server/domain/bayut-sync')

ensureDirs()
syncSchema()
await seedReference()
seedWebsiteContent()
unpublishOldBuyRentListings()

// ------------------------------------------------------------------ the stand-in for the website
const seed = JSON.parse(fs.readFileSync('src/server/seed/website/listings.json', 'utf8')) as Record<string, any>[]
const offPlan = seed.filter(l => l.purpose === 'off-plan')
const corrected: Record<string, any> = { ...offPlan[0], description: ['Corrected on the website.'], dld: { ...offPlan[0]!.dld, permitNumber: '' } }
const siteOnly = { ...offPlan[1], slug: 'only-on-the-website', reference: 'SITE-1' }
const site: Record<string, any> = {
  'src/data/listings-expanded.json': [corrected, ...offPlan.slice(1), siteOnly],
  'src/data/promotions.json': [{ id: 'site-promo', title: 'Written on the website' }],
  'src/data/site-updates.json': { announcement: 'Written on the website' },
  'src/data/team.json': [{ name: 'Written on the website' }],
}
const pages = new Set<string>()
const blobs = new Map<string, Buffer>()
let version = 1, commits = 0, moveRefused = 0, keyRefused = false, next: Record<string, any> = {}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = new URL(String(input?.url ?? input)), call = `${init.method ?? 'GET'} ${url.pathname.replace('/repos/test/website/', '')}`
  if (url.hostname === 'www.swkpropertiesuae.com') return new Response('', { status: pages.has(url.pathname) ? 200 : 404 })
  assert.equal(url.hostname, 'api.github.com', `unexpected call to ${url}`)
  if (keyRefused) return json({ message: 'Bad credentials' }, 401)
  const body = init.body ? JSON.parse(init.body) : null
  if (call.startsWith('GET contents/')) return json(site[url.pathname.split('/contents/')[1]!])
  if (call.startsWith('GET git/ref/')) return json({ object: { sha: `c${version}` } })
  if (call.startsWith('GET git/commits/')) return json({ sha: `c${version}`, tree: { sha: `t${version}` } })
  if (call.startsWith('GET git/trees/')) return json({ tree: Object.keys(site).map(p => ({ path: p })) })
  if (call === 'POST git/blobs') { const sha = `b${blobs.size}`; blobs.set(sha, Buffer.from(body.content, 'base64')); return json({ sha }) }
  if (call === 'POST git/trees') { next = Object.fromEntries(body.tree.map((f: any) => [f.path, f.sha ? blobs.get(f.sha) : JSON.parse(f.content)])); return json({ sha: 'new' }) }
  if (call === 'POST git/commits') return json({ sha: 'new' })
  if (call.startsWith('PATCH git/refs/')) {
    if (moveRefused-- > 0) { version++; return json({ message: 'Update is not a fast forward' }, 422) }
    Object.assign(site, next); version++; commits++
    return json({})
  }
  throw new Error(`unexpected ${call}`)
}) as typeof fetch
const onSite = (slug: string) => (site['src/data/listings-expanded.json'] as Record<string, any>[]).find(l => l.slug === slug)

const user = (email: string) => loadUser(q.val<number>(`SELECT id FROM users WHERE email = ?`, email)!)
const owner = { user: user('shabib@swk.properties'), system: false } as any
const agent = { user: { ...user('rex@swk.properties'), permissions: {} }, system: false } as any
const photo = async (name: string, w: number, h: number) => {
  const c = createCanvas(w, h)
  c.getContext('2d').fillRect(0, 0, w / 2, h)
  fs.mkdirSync(path.join(dirs.uploads, 'listing-media'), { recursive: true })
  fs.writeFileSync(path.join(dirs.uploads, 'listing-media', name), await c.encode('jpeg'))
  return `/api/public/listing-media/${name}`
}
const big = await photo('aaaaaaaaaaaaaaaaaaaaaaaa.jpg', 3200, 2400), small = await photo('bbbbbbbbbbbbbbbbbbbbbbbb.jpg', 800, 600)

// ------------------------------------------------------------------ off-plan: quick add, not connected, connected
const quick = { property_type: 'Apartment', submit_for_website: true } as const
const launch = await createQuickInventory({ ...quick, department: 'Off-Plan', title: 'Alpha Heights by Danube', developer: 'Danube', community: 'Business Bay', price: 1_500_000, bedrooms: 1, payment_plan: '60/40', handover: 'Q4 2029', photos: [big, small] }, owner)
const slug = launch.website.listing.slug
assert.equal(slug, 'alpha-heights-by-danube')
assert.equal(launch.website.deploy.status, 'not_connected')
let status = await websiteListingStatusForRecord('properties', launch.record.id)
assert.equal(status.state, 'waiting')
assert.match(status.reason!, /publishing key/)
assert.equal((await syncWebsite()).sent, false, 'nothing is sent before the website is connected')

process.env.WEBSITE_GITHUB_TOKEN = 'test'
moveRefused = 1
const first = await publishOsRecordToWebsite({ entity: 'properties', recordId: launch.record.id, ctx: owner })
assert.equal(first.deploy!.status, 'deployed', 'the Owner can publish, and a change on the website at the same moment is built upon')
const alpha = onSite(slug)!
assert.deepEqual([alpha.purpose, alpha.priceAed, alpha.community, alpha.developer, alpha.bedrooms, alpha.paymentPlan, alpha.handover, alpha.completion, alpha.mapZone], ['off-plan', 1_500_000, 'Business Bay', 'Danube', 1, '60/40', 'Q4 2029', 'Off-Plan', 'central'])
assert.equal(alpha.images.length, 2)
for (const [i, width] of [[0, 1600], [1, 800]] as const) {
  assert.match(alpha.images[i], /^\/img\/os\/[0-9a-f]{24}\.webp$/, 'photos are copied into the website')
  assert.equal((await loadImage(site[`public${alpha.images[i]}`])).width, width)
}
assert.ok(!/source_|facts|synced|shabib|\/api\//i.test(JSON.stringify(alpha)), 'nothing internal is on the public page')
assert.deepEqual(site['src/data/listings-expanded.json'].filter((l: any) => l.slug !== slug), [corrected, ...offPlan.slice(1), siteOnly], 'what was corrected on the website stays, with its agent')
assert.deepEqual(onSite('only-on-the-website'), siteOnly, 'what only the website has stays')
assert.equal((site['src/data/listings-expanded.json'] as any[]).length, offPlan.length + 2)
assert.deepEqual([site['src/data/promotions.json'], site['src/data/team.json'], site['src/data/site-updates.json']], [[{ id: 'site-promo', title: 'Written on the website' }], [{ name: 'Written on the website' }], { announcement: 'Written on the website' }])

// ------------------------------------------------------------------ the status is what the public page says
assert.match((await websiteListingStatusForRecord('properties', launch.record.id)).reason!, /building the page/)
pages.add(`/properties/${slug}`)
assert.equal((await websiteListingStatusForRecord('properties', launch.record.id)).state, 'live')

// ------------------------------------------------------------------ later changes go by themselves; what was typed for the website stays
const listingId = launch.website.listing.id
patchRecord(getDef('website_listings'), listingId, { description: 'Typed in Website Studio' }, SYSTEM_CTX)
patchRecord(getDef('properties'), launch.record.id, { price: 1_650_000, status: 'Reserved' }, SYSTEM_CTX)
assert.deepEqual(await syncWebsite(), { changed: 1, sent: true })
assert.deepEqual([onSite(slug)!.priceAed, onSite(slug)!.status, onSite(slug)!.description], [1_650_000, 'reserved', ['Typed in Website Studio']])
// the website's build refuses the Owner's name, so a text that has it takes the listing off until it is changed
const typed = (description: string) => patchRecord(getDef('website_listings'), listingId, { description }, SYSTEM_CTX)
typed('Call Shabib Siraj')
await syncWebsite()
assert.equal(onSite(slug), undefined)
typed('Typed in Website Studio')
await syncWebsite()
assert.ok(onSite(slug))
const before = commits
assert.deepEqual(await syncWebsite(), { changed: 0, sent: false })
assert.equal(commits, before, 'nothing new, nothing sent')
keyRefused = true
patchRecord(getDef('properties'), launch.record.id, { price: 1_700_000 }, SYSTEM_CTX)
await assert.rejects(syncWebsite(), /key was refused/)
status = await websiteListingStatusForRecord('properties', launch.record.id)
assert.equal(status.state, 'waiting')
assert.match(status.reason!, /key was refused/)
keyRefused = false
assert.equal((await syncWebsite()).sent, true, 'a failed update is sent again')
assert.equal(onSite(slug)!.priceAed, 1_700_000)
await pullSyncFromWebsite({ name: 'Admin' })
patchRecord(getDef('properties'), launch.record.id, { price: 1_750_000 }, SYSTEM_CTX)
await syncWebsite()
assert.equal(onSite(slug)!.priceAed, 1_750_000, 'reading from the website does not cut the link')

// ------------------------------------------------------------------ what is not ready is refused in plain words, and the home is still saved
const bare = await createQuickInventory({ ...quick, department: 'Off-Plan', title: 'No photo yet', community: 'JVC', price: 900_000 }, owner)
assert.match(bare.website.error, /add a photo of the property/)
assert.ok(q.val(`SELECT 1 FROM properties WHERE id = ? AND deleted_at IS NULL`, bare.record.id))
assert.equal(q.val(`SELECT 1 FROM website_listings WHERE title = 'No photo yet'`) ?? null, null)

const unknown = await createQuickInventory({ ...quick, department: 'Off-Plan', title: 'Bedrooms not known', community: 'JVC', price: 900_000, photos: [small] }, owner)
assert.match(unknown.website.error, /number of bedrooms/, 'never advertised as a studio by accident')

// The same for a launch published before SWK OS noted what the record said: it waits until somebody enters the number.
const old = createRecord(getDef('properties'), { title: 'Old Launch', property_type: 'Apartment', department_division: 'Sales of Off-Plan Projects', is_off_plan: true, community_id: 'JVC', price: 700_000, media: [{ kind: 'photo', url: small }] }, SYSTEM_CTX)
createRecord(getDef('website_listings'), { reference: `SWK-OP-2026-${old.id}`, slug: 'old-launch', title: 'Old Launch', purpose: 'off-plan', property_type: 'Apartment', published: true, community: 'JVC', price_aed: 700_000, bedrooms: 0, image_url: small, payload: {} }, SYSTEM_CTX)
await syncWebsite()
assert.equal(onSite('old-launch'), undefined)
patchRecord(getDef('properties'), Number(old.id), { bedrooms: 2 }, SYSTEM_CTX)
await publishOsRecordToWebsite({ entity: 'properties', recordId: Number(old.id), ctx: owner })
assert.equal(onSite('old-launch')!.bedrooms, 2)

const rental = { ...quick, bedrooms: 2, department: 'Leasing' as const, title: 'Two bedroom in Al Barsha', community: 'Al Barsha', price: 8_000, rent_frequency: 'Month' as const, photos: [small] }
assert.match((await createQuickInventory(rental, owner)).website.error, /permit number/)
assert.match((await createQuickInventory({ ...rental, permit_no: '7100001', permit_expiry: '2099-01-31' }, owner)).website.error, /confirm that it was checked/)
assert.match((await createQuickInventory({ ...rental, permit_no: '7100002', permit_verified: true }, owner)).website.error, /end date/)
assert.match((await createQuickInventory({ ...rental, permit_no: '7100003', permit_expiry: '2020-01-31', permit_verified: true }, owner)).website.error, /ended on 31\/01\/2020/)
const rent = await createQuickInventory({ ...rental, permit_no: '7100004', permit_expiry: '2099-01-31', permit_verified: true }, owner)
const flat = onSite(rent.website.listing.slug)!
assert.deepEqual([flat.purpose, flat.priceAed, flat.dld.permitNumber, flat.dld.permitVerified, flat.badge], ['rent', 96_000, '7100004', true, 'Verified Permit'])

// A new permit number has to be checked again: until then the home is not advertised.
patchRecord(getDef('properties'), rent.record.id, { rera_permit_no: '7100005' }, SYSTEM_CTX)
await syncWebsite()
assert.equal(onSite(rent.website.listing.slug), undefined)
assert.equal((await websiteListingStatusForRecord('properties', rent.record.id)).state, 'blocked')
await publishOsRecordToWebsite({ entity: 'properties', recordId: rent.record.id, permit: { no: '7100005', expiry: '2099-02-28', verified: true }, ctx: owner })
assert.equal(onSite(rent.website.listing.slug)!.dld.permitNumber, '7100005')
// A permit that is closed in the permit list takes its advert down.
q.run(`UPDATE trakheesi_permits SET status = 'Closed' WHERE permit_no = '7100005'`)
await syncWebsite()
assert.equal(onSite(rent.website.listing.slug), undefined)
await assert.rejects(publishOsRecordToWebsite({ entity: 'properties', recordId: rent.record.id, permit: { no: '7100005', expiry: '2099-02-28', verified: true }, ctx: owner }), /closed in the permit list/)

// ------------------------------------------------------------------ a unit in a project
const tower = createRecord(getDef('properties'), { title: 'Bay Tower', property_type: 'Apartment', department_division: 'Secondary Projects', community_id: 'Business Bay', price: 1, rera_permit_no: '9999999' }, SYSTEM_CTX)
const inTower = { ...quick, department: 'Secondary' as const, title: '', community: '', project_id: Number(tower.id), price: 2_400_000, bedrooms: 2, photos: [small] }
await assert.rejects(createQuickInventory(inTower, owner), /unit number/)
const unit = await createQuickInventory({ ...inTower, unit_no: '1204', permit_no: '7200001', permit_expiry: '2099-01-31', permit_verified: true }, owner)
const home = onSite(unit.website.listing.slug)!
assert.deepEqual([home.title, home.purpose, home.priceAed, home.building, home.dld.permitNumber], ['2 BR Apartment in Bay Tower', 'buy', 2_400_000, 'Bay Tower', '7200001'])
assert.ok(!JSON.stringify(home).includes('1204'), 'the door number stays inside SWK OS')
await assert.rejects(createQuickInventory({ ...inTower, unit_no: '1204' }, owner), /already in Bay Tower/)
await assert.rejects(createQuickInventory({ ...inTower, unit_no: '1205', permit_no: '7200001', permit_verified: true }, owner), /belongs to Unit 1204/)
assert.equal(q.val(`SELECT 1 FROM units WHERE unit_no = '1205'`) ?? null, null, 'a refused permit saves nothing')
patchRecord(getDef('units'), unit.record.id, { status: 'Blocked' }, SYSTEM_CTX)
await syncWebsite()
assert.equal(onSite(unit.website.listing.slug), undefined, 'a blocked unit comes off')

// ------------------------------------------------------------------ staff who may not publish still need both approvals
await assert.rejects(publishOsRecordToWebsite({ entity: 'properties', recordId: launch.record.id, ctx: agent }), /Only the Owner/)
const asked = await createQuickInventory({ ...quick, department: 'Off-Plan', title: 'Beta Gardens', community: 'JVC', price: 800_000, bedrooms: 0, photos: [small] }, agent)
assert.equal(asked.approval.status, 'Pending Manager Approval')
assert.equal(asked.website, null)
await managerApproveWebsiteListing(Number(asked.listing.id), owner)
const approved = await ownerApproveWebsiteListing(Number(asked.listing.id), owner)
assert.equal(approved.missing, null)
assert.equal(onSite(approved.websiteListing.slug)!.priceAed, 800_000)
patchRecord(getDef('properties'), asked.record.id, { price: 850_000 }, SYSTEM_CTX)
await syncWebsite()
assert.equal(onSite(approved.websiteListing.slug)!.priceAed, 850_000, 'an approved home follows its record too')

// ------------------------------------------------------------------ taking down; the list to publish from; the full deploy
await unpublishOsRecordFromWebsite({ entity: 'properties', recordId: launch.record.id, ctx: owner })
assert.equal(onSite(slug), undefined)
assert.equal((await websiteListingStatusForRecord('properties', launch.record.id)).state, 'off')
deleteRecord(getDef('portal_listings'), Number(asked.listing.id), SYSTEM_CTX)
deleteRecord(getDef('properties'), asked.record.id, SYSTEM_CTX)
await syncWebsite()
assert.equal(onSite(approved.websiteListing.slug), undefined, 'a removed property comes off')
const item = listPublishableOsInventory('bay tower').find(i => i.entity === 'units')!
assert.deepEqual([item.price_aed, item.property_type, item.needs_permit], [2_400_000, 'Apartment', true])
await deployWebsite(owner.user)
assert.ok(site['src/data/team.json'].length > 1, '"Publish & Deploy" still replaces the team page')
assert.deepEqual(onSite(corrected.slug)!.dld, corrected.dld)
console.log('Website publishing: quick add, launch, unit, permits, photos, approvals, automatic sync. All checks passed.')
process.exit(0)
