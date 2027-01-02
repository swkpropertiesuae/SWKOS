// Secondary (resale) homes: the whole record stays with its advisor and the management, clients see only the safe facts.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createCanvas } from '@napi-rs/canvas'

process.env.DATA_DIR = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-secondary-'))
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-secondary-secret-0123456789'
if (!process.env.DATABASE_URL) { process.env.DATABASE_URL = ''; process.env.REQUIRE_DATABASE_URL = 'false' }
process.env.DEMO_ENABLED = 'false'; process.env.STARTER_DATA = 'false'; process.env.NODE_ENV = 'test'

const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { hashPassword } = await import('../src/server/auth')
const { buildApp } = await import('../src/server/app')
syncSchema()
await seedReference()
const pw = 'SwkSecondary-2027!'
q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
q.run(`UPDATE users SET phone = '+971501112233' WHERE lower(email) = 'haseeb@swk.properties'`)
const app = await buildApp()
await app.ready()

const PEOPLE = { owner: 'shabib@swk.properties', manager: 'haseeb@swk.properties', rex: 'rex@swk.properties', agent: 'talha@swk.properties' }
type Who = keyof typeof PEOPLE
const cookie = {} as Record<Who, string>, uid = {} as Record<Who, number>
for (const [w, email] of Object.entries(PEOPLE) as [Who, string][]) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: 'http://localhost', host: 'localhost' }, payload: { email, password: pw } })
  assert.equal(r.statusCode, 200, `${w}: ${r.body.slice(0, 200)}`)
  cookie[w] = ([] as string[]).concat(r.headers['set-cookie'] as string | string[]).map(c => c.split(';')[0]).join('; ')
  uid[w] = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email)!
}
const call = async (w: Who | null, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: any, headers: Record<string, string> = {}) => {
  const r = await app.inject({ method, url, payload, headers: { 'x-swk-client': 'web', origin: 'http://localhost', host: 'localhost', ...(w ? { cookie: cookie[w] } : {}), ...headers } })
  let json: any = null; try { json = r.json() } catch { /* a file */ }
  return { status: r.statusCode, json, body: r.body, raw: r.rawPayload, headers: r.headers }
}
const attach = (w: Who, url: string, fields: Record<string, string>, name: string, mime: string, data: Buffer) => {
  const b = 'swkboundary'
  const payload = Buffer.concat([...Object.entries(fields).map(([k, v]) => Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`)), Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${mime}\r\n\r\n`), data, Buffer.from(`\r\n--${b}--\r\n`)])
  return call(w, 'POST', url, payload, { 'content-type': `multipart/form-data; boundary=${b}` })
}

// Everything in capitals is private and must never leave the record.
const SECRET = { owner_name: 'OWNERNAME', owner_phone: '+971509998877', owner_email: 'owner.private@example.com', third_party_name: 'THIRDNAME', third_party_phone: '+971507776655', third_party_email: 'third.private@example.com', unit_no: 'UNIT-4711', full_address: 'ADDRESS LINE 9', floor: 'FLOOR-33', comments: 'COMMENTTEXT', other: 'OTHERTEXT', discount: 'DISCOUNTTEXT', form_f_no: 'FORMF-22', purchase_price: 1111111, last_price: 2222222, paid_to_developer: 3333333, remaining_to_developer: 444444, remaining_to_owner: 555555 }
const made = await call('manager', 'POST', '/api/e/secondary_listings', { ...SECRET, sale_type: 'Resale ready', project_name: 'Marina Gate', bedrooms: '2 Bedroom', unit_type: 'Apartment', usage: 'Residential', community: 'Dubai Marina', developer_name: 'Select Group', area_sqft: 1200, bathrooms: 3, view: 'Sea', maid_study: 'Maid room', rented: 'Yes', rent_amount: 666666, rent_expiry: '2027-06-30', completion: '2018', asking_price: 2950000, service_charge: 18000, finance: 'Mortgaged' })
assert.ok(made.status < 300, made.body)
const id = made.json.id as number, url = `/api/e/secondary_listings/${id}`
assert.match(made.json.listing_no, /^SEC-\d{2}\d{5}$/)
assert.equal(made.json.advisor_id, uid.manager, 'whoever adds the home is its advisor')
assert.equal(made.json.advisor_phone, '+971501112233', 'with the number of his profile')
assert.equal(made.json.area_sqm, 111.48, 'sq m is worked out')
const change = async (w: Who, patch: Record<string, unknown>) => { const now = (await call(w, 'GET', url)).json; const r = await call(w, 'PUT', url, { ...patch, version: now.version, _audit_reason: 'test' }); assert.equal(r.status, 200, r.body); return r.json }
assert.equal((await change('manager', { area_sqm: 100 })).area_sqft, 1076.39, 'and the other way round')

// attachments: papers stay on the record, pictures go in the gallery
const c = createCanvas(900, 600); c.getContext('2d').fillRect(0, 0, 900, 600)
const png = await c.encode('png'), pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')
const deed = await attach('manager', '/api/files', { link_entity: 'secondary_listings', link_id: String(id), category: 'Title deed' }, 'OWNERNAME title deed.pdf', 'application/pdf', pdf)
assert.ok(deed.status < 300, deed.body)
for (const [kind, name, mime, data] of [['photo', 'UNIT-4711 a.png', 'image/png', png], ['photo', 'b.png', 'image/png', png], ['floorplan', 'OWNERNAME plan.pdf', 'application/pdf', pdf]] as const) {
  const r = await attach('manager', `/api/media/secondary_listings/${id}/upload`, { kind }, name, mime, data)
  assert.ok(r.status < 300, r.body)
}

// who opens the record
for (const w of ['owner', 'manager'] as Who[]) assert.equal((await call(w, 'GET', url)).status, 200, w)
assert.ok((await call('rex', 'GET', url)).status >= 400, 'another advisor does not open the record')
assert.equal((await call('rex', 'GET', '/api/e/secondary_listings')).json.rows.length, 0)
assert.ok((await call('rex', 'GET', `/api/files?link_entity=secondary_listings&link_id=${id}`)).status >= 400, 'nor its papers')
const deedId = (Array.isArray(deed.json) ? deed.json : deed.json.rows)[0].id
assert.ok((await call('rex', 'GET', `/api/files/${deedId}/download`)).status >= 400, 'nor the title deed')
assert.ok((await call('rex', 'POST', `/api/media/secondary_listings/${id}/link`, { url: 'https://example.com/a.jpg', kind: 'photo' })).status >= 400, 'nor changes its pictures')

const clean = (text: string, where: string) => { for (const v of Object.values(SECRET)) for (const form of typeof v === 'number' ? [String(v), v.toLocaleString('en-US'), String(v * 100)] : [v]) assert.ok(!text.includes(form), `${where} shows ${form}`); assert.ok(!/666,?666|Mortgaged|title deed/i.test(text), `${where} shows the rent, the loan or the deed`) }

// the whole team sees the stock, without the private part
const staff = await call('rex', 'GET', '/api/secondary'), seen = staff.json.items[0]
assert.equal(staff.json.items.length, 1)
assert.deepEqual([seen.mine, seen.title, seen.priceText], [false, '2 Bedroom Apartment in Marina Gate', 'AED 2,950,000'])
assert.equal((await call('manager', 'GET', '/api/secondary')).json.items[0].mine, true)
clean(staff.body.replaceAll(SECRET.floor, ''), 'the team list')
assert.equal((await call('rex', 'GET', seen.media[0].url)).status, 200, 'its photos open for the team')
assert.ok((await call(null, 'GET', '/api/secondary')).status >= 400, 'not without signing in')
for (const u of ['/api/secondary', seen.media[0].url, url, `/api/share-message?entity=secondary_listings&ids=${id}`]) assert.ok((await call('agent', 'GET', u)).status >= 400, `a sales agent without the property section does not open ${u}`)
assert.ok((await call(null, 'GET', seen.media[0].url)).status >= 400)

// online only with Form A, an open status and a yes
const online = async () => (await call(null, 'GET', '/api/public/secondary')).json.items.length
const share = (w: Who) => call(w, 'GET', `/api/share-message?entity=secondary_listings&ids=${id}`)
assert.equal(await online(), 0); assert.match(seen.offline, /Form A/)
assert.match((await share('manager')).json.error, /not online.*Form A/, 'no message for a page that is not there')
assert.equal((await call(null, 'GET', `/api/public/secondary/${id}/photo/0`)).status, 404)
await change('manager', { form_a: 'Yes' }); assert.equal(await online(), 1)
await change('manager', { on_site: 'No' }); assert.equal(await online(), 0)
await change('manager', { on_site: 'Yes', status: 'Sold' }); assert.equal(await online(), 0)
await change('manager', { status: 'Available' })

const pub = await call(null, 'GET', '/api/public/secondary'), home = pub.json.items[0]
clean(pub.body, 'the website feed'); assert.ok(!pub.body.includes('971501112233') && !pub.body.includes('Haseeb'), 'clients get the company contact only')
assert.deepEqual([home.slug, home.pics.length, home.plans.length], [`sec-${id}`, 2, 1])
const facts = Object.fromEntries(home.facts)
assert.deepEqual([facts.View, facts.Rented, facts['Service charge'], facts.Completed], ['Sea', 'Yes, until 30/06/2027', 'AED 18,000 a year', '2018'])
const photo = await call(null, 'GET', `/api/public/secondary/${id}/photo/0`), card = await call(null, 'GET', `/api/public/secondary/${id}/share.jpg`), plan = await call(null, 'GET', `/api/public/secondary/${id}/plan/0`)
assert.deepEqual([photo.status, photo.headers['content-type'], card.status, card.headers['content-type'], plan.status], [200, 'image/webp', 200, 'image/jpeg', 200])
assert.ok(!/OWNERNAME|UNIT/.test(String(plan.headers['content-disposition'])), 'the file name stays private')
assert.equal((await call(null, 'GET', `/api/public/secondary/${id}/photo/2`)).status, 404)
assert.equal((await call(null, 'GET', `/api/public/secondary/${id}/video`)).status, 404)

// a picture that is taken away is gone from the website too, and a file of another record cannot be put in the gallery
const gone = JSON.parse(q.val<string>(`SELECT media FROM secondary_listings WHERE id = ?`, id)!).find((m: any) => m.kind === 'photo')
assert.equal((await call('manager', 'DELETE', `/api/files/${gone.attachment_id}`)).status, 200)
assert.equal((await call(null, 'GET', '/api/public/secondary')).json.items[0].pics.length, 1)
for (const [file, kind] of [[deedId + 999, 'photo'], [deedId, 'photo'], [deedId, 'floorplan']]) await call('manager', 'POST', `/api/media/secondary_listings/${id}/link`, { url: `/api/files/${file}/download`, kind })
const after = (await call(null, 'GET', '/api/public/secondary')).json.items[0]
assert.deepEqual([after.pics.length, after.plans.length], [1, 1], 'and the title deed neither')

// the message
const m = await share('rex')
assert.equal(m.status, 200, m.body); clean(m.json.message, 'the message')
for (const part of ['MARINA GATE', 'Resale ready: 2 Bedroom Apartment in Dubai Marina, Dubai', '💰 AED 2.95M', `https://projects.swk.properties/secondary/?p=sec-${id}&by=`, '+971 55 155 4680', 'RERA ORN 51517']) assert.ok(m.json.message.includes(part), `${part}\n${m.json.message}`)
assert.doesNotMatch(m.json.message, /From AED|New off-plan|undefined|null|NaN/)
assert.ok((await call('manager', 'POST', '/api/share-links', { entity: 'secondary_listings', ids: [id] })).status >= 400, 'never as a dossier of the record')

// the Owner changes the form: choices, names, hidden fields; nobody else does
const layout = '/api/owner/entity-layouts/secondary_listings', wish = { labels: { view: 'Outlook' }, hideForm: ['other'], options: { bedrooms: ['Studio', '1 Bedroom', '2 Bedroom + Maid', '9 Bedroom'], status: ['Nothing'] } }
assert.ok((await call('manager', 'PUT', layout, wish)).status >= 400)
assert.equal((await call('owner', 'PUT', layout, wish)).status, 200)
const form = (await call('manager', 'GET', '/api/meta')).json.entities.find((e: any) => e.key === 'secondary_listings'), field = (n: string) => form.fields.find((f: any) => f.name === n)
assert.deepEqual(field('bedrooms').options, wish.options.bedrooms)
assert.ok(field('status').options.length === 5, 'the status decides what is online, so its list stays')
assert.equal(field('view').label, 'Outlook')
assert.equal((await change('manager', { bedrooms: '9 Bedroom' })).bedrooms, '9 Bedroom')
assert.equal((await call('owner', 'PUT', '/api/owner/entity-layouts/invoices', { options: { status: ['Paid'] } })).status, 200)
assert.ok((await call('owner', 'GET', '/api/meta')).json.entities.find((e: any) => e.key === 'invoices').fields.find((f: any) => f.name === 'status').options.length > 1, 'the lists that accounting needs stay')

await app.close()
console.log('secondary: ok')
process.exit(0)
