/** Inventory lists from upload to use, the open units for all staff, Trakheesi permits and the alerts to Manager and Owner. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'swk-inv-lists-'))
if (!process.env.DATABASE_URL) { process.env.DATABASE_URL = ''; process.env.REQUIRE_DATABASE_URL = 'false' }
Object.assign(process.env, { DEMO_ENABLED: 'false', STARTER_DATA: 'false', OFFPLAN_LAUNCHES: 'false', NODE_ENV: 'test' })

const { ensureDirs, config } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { buildApp } = await import('../src/server/app')
const { buildXlsxBuffer } = await import('../src/server/domain/xlsx-builder')
const { alertTick, closedUnitsWithAdverts, permitExpiry, permitsFromAdverts, raiseAlert } = await import('../src/server/domain/permits')
const { addDays, todayStr } = await import('../src/server/util')

ensureDirs(); syncSchema(); await seedReference(); syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)
let passed = 0
const check = (name: string, cond: unknown, more?: unknown) => { assert.ok(cond, `FAILED: ${name}${more === undefined ? '' : `\n${JSON.stringify(more).slice(0, 1200)}`}`); passed++; console.log(`  [PASS] ${name}`) }

const app = await buildApp()
const login = async (email: string, password: string) => {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email, password } })
  assert.equal(r.statusCode, 200, `${email}: ${r.body}`)
  return { cookie: String(r.headers['set-cookie']).split(';')[0]!, 'x-swk-client': 'web' }
}
const { hashPassword } = await import('../src/server/auth')
q.run(`UPDATE users SET password_hash = ? WHERE email IN ('haseeb@swk.properties')`, hashPassword('Manager#Lists2026'))
const owner = await login('shabib@swk.properties', config.accounts.ownerPassword), manager = await login('haseeb@swk.properties', 'Manager#Lists2026'), staff = await login('fareed@swk.rent', config.accounts.bdmPassword)
type H = Record<string, string>
const call = async (h: H, method: 'GET' | 'POST' | 'PUT', url: string, payload?: any) => { const r = await app.inject({ method, url, headers: h, ...(payload ? { payload } : {}) }); return { code: r.statusCode, body: r.json() as any } }
async function upload(h: H, files: { name: string; body: Buffer | string }[], fields: Record<string, string>) {
  const b = `----swk${Math.random().toString(16).slice(2)}`, parts: Buffer[] = []
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`))
  for (const f of files) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="files"; filename="${f.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), Buffer.from(f.body as any), Buffer.from('\r\n'))
  parts.push(Buffer.from(`--${b}--\r\n`))
  const r = await app.inject({ method: 'POST', url: '/api/inventory-lists', headers: { ...h, 'content-type': `multipart/form-data; boundary=${b}` }, payload: Buffer.concat(parts) })
  return { code: r.statusCode, body: r.json() as any }
}
const ready = async (id: number) => { for (let i = 0; i < 200; i++) { const r = await call(owner, 'GET', `/api/inventory-lists/${id}`); if (r.body.list?.status !== 'Reading') return r.body; await new Promise(x => setTimeout(x, 50)) } throw new Error('still reading') }
const today = todayStr(), unitOf = (no: string) => q.get<any>(`SELECT * FROM units WHERE unit_no = ? AND deleted_at IS NULL`, no)

// ---------------------------------------------------------------- who may do what
check('Staff cannot upload or open lists', (await upload(staff, [{ name: 'a.csv', body: 'Unit,Price\n1,2' }], { source_name: 'Test Dev' })).code === 403 && (await call(staff, 'GET', '/api/inventory-lists')).code === 403)
check('The Manager can', (await call(manager, 'GET', '/api/inventory-lists')).code === 200)
check('A list needs its sender', (await upload(owner, [{ name: 'a.csv', body: 'Unit,Price\n1,2' }], {})).code === 400)
check('A list needs a file or a message', /Choose the file/.test((await upload(owner, [], { source_name: 'Test Dev' })).body.error))
check('The old address says where the lists are now', (await call(owner, 'GET', '/api/inventory-import/projects')).code === 410)

// ---------------------------------------------------------------- first list
const first = buildXlsxBuffer([{ name: 'Stock', headers: ['Tower', 'Unit No', 'Type', 'Size sq ft', 'Price AED', 'Status', 'Floor', 'View', 'Payment plan', 'Owner mobile'], rows: [
  ['Sky Canal', '1501', 'Studio', 430, 720000, 'Available', 15, 'Canal', '60/40', '+971 50 123 4567'],
  ['Sky Canal', '1502', '1 BR', 780, 1200000, 'Available', 15, 'Burj', '60/40', ''],
  ['Sky Canal', '1503', '2 BR', 1210, '1.95 or 2M', 'Available', 15, 'Burj', '60/40', ''],
  ['Sky Canal', '1504', '2 BR', 1190, 1900000, 'Reserved', 15, 'Burj', '60/40', ''],
] }])
const up1 = await upload(manager, [{ name: 'Sky stock.xlsx', body: first }], { source_name: 'Test Developer', received_date: addDays(today, -7) })
check('Manager uploads a list', up1.code === 200, up1)
const l1 = await ready(up1.body.id)
check('Every unit is read', l1.list.status === 'To check' && l1.read.units.length === 4, l1)
check('The one unreadable cell is named: place, column, value, reason', l1.read.not_read.length === 1 && /4/.test(l1.read.not_read[0].at) && l1.read.not_read[0].column === 'Price AED' && l1.read.not_read[0].value === '1.95 or 2M' && l1.read.not_read[0].why && l1.read.not_read[0].unit === 2, l1.read.not_read)
check('A new building is offered as a new project', l1.buildings.length === 1 && l1.buildings[0].property_id === null && l1.buildings[0].new_title === 'Sky Canal', l1.buildings)
const apply = (id: number, b: any, h = owner) => call(h, 'POST', `/api/inventory-lists/${id}/apply`, b)
const buildings = [{ name: 'Sky Canal', new_title: 'Sky Canal', line: 'Off-Plan' }]
const refused = await apply(up1.body.id, { buildings })
check('It cannot be used while a cell is unchecked', refused.code === 400 && /need/.test(refused.body.error), refused)
check('A typed value follows the same rules', /not a price/.test((await apply(up1.body.id, { buildings, checked: [0], edits: [{ unit: 2, field: 'sale_price', value: '1.95 or so' }] })).body.error))
const a1 = await apply(up1.body.id, { buildings, checked: [0], edits: [{ unit: 2, field: 'sale_price', value: '1,950,000' }] })
check('Then it is used', a1.code === 200 && a1.body.created === 4, a1)
check('A list is only used once', (await apply(up1.body.id, { buildings, checked: [0] })).code === 400)

// ---------------------------------------------------------------- what staff see
let stock = (await call(staff, 'GET', '/api/available-inventory')).body
check('All staff see the open units', stock.total === 4 && stock.can_edit === false, stock)
const s1501 = stock.units.find((u: any) => u.unit_no === '1501')
check('With price, size, sender and the other columns of the list', s1501.sale_price === 720000 && s1501.area_sqft === 430 && s1501.source === 'Test Developer' && s1501.details['Payment plan'] === '60/40', s1501)
check('Staff never get the contacts on a list', !JSON.stringify(stock).includes('123 4567') && !('contacts' in s1501))
check('The Manager does', JSON.stringify((await call(manager, 'GET', '/api/available-inventory')).body).includes('123 4567'))
check('The generic record never shows them', !JSON.stringify((await call(owner, 'GET', `/api/e/units/${s1501.id}`)).body).includes('123 4567'))
check('Search and filters', (await call(staff, 'GET', '/api/available-inventory?q=sky%20burj&beds=2&status=Available')).body.total === 1 && (await call(staff, 'GET', '/api/available-inventory?offered=Rent')).body.total === 0 && (await call(staff, 'GET', '/api/available-inventory?q=100%25')).body.total === 0)
check('Sorted by price', (await call(staff, 'GET', '/api/available-inventory?sort=price_desc')).body.units.map((u: any) => u.unit_no).join() === '1503,1504,1502,1501')
const feed = (await call(staff, 'GET', '/api/sales-desk/inventory?line=Off-Plan')).body.rows
check('The Sales Desk offers the same units', feed.filter((r: any) => r.ref.startsWith('unit:')).length === 4 && !feed.some((r: any) => r.ref === `os:${s1501.project_id}`))
check('A deal can start from a listed unit', (await call(staff, 'POST', '/api/sales-desk/entries', { kind: 'deal', purpose: 'Off-Plan', contact_name: 'Buyer Test', project: 'Sky Canal', unit_ref: '1502', inventory_ref: feed.find((r: any) => r.unit_ref === '1502').ref })).code === 200)

// ---------------------------------------------------------------- permits and adverts
const u1502 = unitOf('1502'), u1503 = unitOf('1503'), u1504 = unitOf('1504')
check('Staff cannot add permits', (await call(staff, 'POST', '/api/permits', { permit_no: '7112345678' })).code === 403)
const p1 = await call(manager, 'POST', '/api/permits', { permit_no: '7112345678', unit_id: Number(u1502.id), purpose: 'Sale', issue_date: addDays(today, -5), expiry_date: addDays(today, 60) })
check('Manager adds a permit for a unit', p1.code === 200, p1)
check('The same permit twice is refused', /already in the OS/.test((await call(manager, 'POST', '/api/permits', { permit_no: '7112 345 678' })).body.error))
check('Adverts are kept per platform', (await call(manager, 'POST', `/api/permits/${p1.body.id}/adverts`, { portal: 'Bayut', listing_url: 'https://www.bayut.com/property/details-1.html' })).code === 200 && (await call(manager, 'POST', `/api/permits/${p1.body.id}/adverts`, { portal: 'Property Finder', listing_url: 'https://www.propertyfinder.ae/en/plp/buy/apartment-1.html' })).code === 200)
check('A bad link is refused', (await call(manager, 'POST', `/api/permits/${p1.body.id}/adverts`, { portal: 'Bayut', listing_url: 'javascript:alert(1)' })).code === 400)
const p2 = await call(manager, 'POST', '/api/permits', { permit_no: '7199999999', unit_id: Number(u1503.id), purpose: 'Sale', expiry_date: addDays(today, 60) })
const seen = (await call(staff, 'GET', '/api/available-inventory?permit=yes')).body
check('Staff see the permit and where the advert is', seen.total === 2 && seen.units.find((u: any) => u.unit_no === '1502').adverts.map((a: any) => a.portal).sort().join() === 'Bayut,Property Finder' && seen.units.find((u: any) => u.unit_no === '1502').permits[0].permit_no === '7112345678', seen)
check('Staff can open the permit section', (await call(staff, 'GET', '/api/permits')).body.permits.length === 2)

// ---------------------------------------------------------------- the next list
const second = 'Tower;Unit No;Type;Size sq ft;Price AED;Status\nSky Canal;1501;Studio;430;735,000;Available\nSky Canal;1503;2 BR;1210;1,950,000;Sold\nSky Canal;1504;2 BR;1190;1,900,000;Available\nSky Canal;1601;3 BR;1650;2.9M;Available\n'
const up2 = await upload(owner, [{ name: 'update.csv', body: second }], { source_name: 'test  developer', received_date: today })
const l2 = await ready(up2.body.id)
check('The building is recognised from the last list', l2.buildings[0].property_id === Number(u1502.property_id) && l2.buildings[0].sure, l2.buildings)
const b2 = [{ name: 'Sky Canal', property_id: l2.buildings[0].property_id }]
const plan = (await call(owner, 'POST', `/api/inventory-lists/${up2.body.id}/preview`, { buildings: b2 })).body
check('The preview shows new, changed and missing units', plan.new_units === 1 && plan.changed.length === 3 && plan.gone.length === 1 && plan.gone[0].unit_no === '1502' && plan.gone[0].permits[0] === '7112345678', plan)
const a2 = await apply(up2.body.id, { buildings: b2, checked: l2.read.not_read.map((_: any, i: number) => i), gone: 'Sold' })
check('The list is used and two alerts are raised', a2.code === 200 && a2.body.created === 1 && a2.body.closed === 1 && a2.body.alerts === 2, a2)
check('Unit statuses follow the list', unitOf('1502').status === 'Sold' && unitOf('1503').status === 'Sold' && unitOf('1504').status === 'Available' && unitOf('1601').status === 'Available')
check('The earlier list is replaced', q.val(`SELECT status FROM inventory_lists WHERE id = ?`, up1.body.id) === 'Replaced')
const older = await upload(owner, [{ name: 'old.csv', body: 'Tower,Unit No,Price AED\nSky Canal,1501,1' }], { source_name: 'Test Developer', received_date: addDays(today, -3) })
await ready(older.body.id)
check('An older list cannot overwrite a newer one', /newer list/.test((await apply(older.body.id, { buildings: b2, checked: [0, 1, 2, 3] })).body.error))

// ---------------------------------------------------------------- Manager first, Owner after three hours
const uid = (email: string) => q.val<number>(`SELECT id FROM users WHERE email = ?`, email)
const got = (email: string, like: string) => q.all<any>(`SELECT title, body, link FROM notifications WHERE user_id = ? AND title LIKE ?`, uid(email), like)
const toManager = got('haseeb@swk.properties', 'Remove the adverts%')
check('The Manager is told at once, with unit, permit and platforms', toManager.length === 2 && toManager.some(n => /1502/.test(n.title) && /7112345678/.test(n.body) && /Bayut, Property Finder/.test(n.body)), toManager)
check('The Owner is not told yet', got('shabib@swk.properties', '%adverts%').length === 0)
const now = Date.now()
alertTick(new Date(now + 2.9 * 3600_000))
check('Nor before three hours', got('shabib@swk.properties', '%adverts%').length === 0)
const alerts = (await call(manager, 'GET', '/api/permits')).body.alerts
const a1502 = alerts.find((a: any) => /1502/.test(a.title)), a1503 = alerts.find((a: any) => /1503/.test(a.title))
check('Staff cannot answer', (await call(staff, 'POST', `/api/permits/alerts/${a1502.id}`, { answer: 'removed' })).code === 403)
check('Manager answers: adverts removed', (await call(manager, 'POST', `/api/permits/alerts/${a1502.id}`, { answer: 'removed' })).code === 200)
check('The adverts and the permit are closed in the OS', q.all<any>(`SELECT status FROM portal_listings WHERE permit_no = '7112345678'`).every(r => r.status === 'Sold / rented') && q.val(`SELECT status FROM trakheesi_permits WHERE permit_no = '7112345678'`) === 'Closed')
alertTick(new Date(now + 3.1 * 3600_000)); alertTick(new Date(now + 4 * 3600_000))
const toOwner = got('shabib@swk.properties', 'No answer from the Manager%')
check('After three hours the Owner is told, once, only about the unanswered one', toOwner.length === 1 && /1503/.test(toOwner[0].title), toOwner)
check('"Still available" needs a reason', (await call(owner, 'POST', `/api/permits/alerts/${a1503.id}`, { answer: 'available' })).code === 400)
check('With a reason the unit is open again', (await call(owner, 'POST', `/api/permits/alerts/${a1503.id}`, { answer: 'available', note: 'Developer confirmed by phone' })).code === 200 && unitOf('1503').status === 'Available')
check('And the same alert does not come back', closedUnitsWithAdverts() === 0)
q.run(`UPDATE units SET status = 'Sold' WHERE id = ?`, u1503.id)
check('A unit closed by hand raises the alert too', closedUnitsWithAdverts() === 1 && closedUnitsWithAdverts() === 0)

// ---------------------------------------------------------------- found at night, and permits that end
raiseAlert({ key: 'night-test', kind: 'DLD record', title: 'Night test', details: 'x', sure: false, night: true })
const at = (h: number) => new Date(Date.parse(`${addDays(today, 1)}T00:00:00Z`) + (h - 4) * 3600_000)
alertTick(at(3))
check('Night findings wait until 07:00', got('haseeb@swk.properties', 'Night test').length === 0)
alertTick(at(7)); alertTick(at(9.9))
check('Then the Manager gets them, and the three hours start', got('haseeb@swk.properties', 'Night test').length === 1 && got('shabib@swk.properties', '%Night test').length === 0)
alertTick(at(10))
check('Then the Owner', got('shabib@swk.properties', '%Night test').length === 1)
const p3 = await call(manager, 'POST', '/api/permits', { permit_no: '7133333333', unit_id: Number(u1504.id), expiry_date: addDays(today, 6) })
await call(manager, 'POST', `/api/permits/${p3.body.id}/adverts`, { portal: 'Dubizzle', listing_url: 'https://dubai.dubizzle.com/x' })
permitExpiry(); permitExpiry()
check('A permit near its end is announced once', got('haseeb@swk.properties', 'Permit ends in 6 days%').length === 1)
check('A permit that ended with a live advert becomes an alert', permitExpiry(addDays(today, 7)) === 1 && permitExpiry(addDays(today, 8)) === 0)
check('Renewing it answers the alert', (await call(manager, 'PUT', `/api/permits/${p3.body.id}`, { expiry_date: addDays(today, 90) })).code === 200 && q.val(`SELECT status FROM permit_alerts WHERE kind = 'Permit ended'`) === 'Still available')

// ---------------------------------------------------------------- other cases
const part = await upload(owner, [], { source_name: 'Test Developer', full_list: 'no', message: 'Sky Canal\nUnit 1701 3BR 1700 sqft AED 3,100,000 available' })
const l3 = await ready(part.body.id)
check('A pasted message is read', l3.list.status === 'To check' && l3.read.units.some((u: any) => /1701/.test(u.unit_no)), l3)
const names = [...new Set(l3.read.units.map((u: any) => u.project ?? ''))] as string[]
const a3 = await apply(part.body.id, { buildings: names.map(name => ({ name, property_id: Number(u1502.property_id) })), checked: l3.read.not_read.map((_: any, i: number) => i) })
check('A list of only some units closes nothing', a3.code === 200 && a3.body.closed === 0 && unitOf('1601').status === 'Available' && q.val(`SELECT status FROM inventory_lists WHERE id = ?`, up2.body.id) === 'In use', a3)
const next = await upload(owner, [{ name: 'other.csv', body: 'Building,Unit No,Price AED,Status\nOther Tower,11,900000,Available' }], { source_name: 'Test Developer', received_date: today })
const l4 = await ready(next.body.id), b4 = [{ name: 'Other Tower', new_title: 'Other Tower', line: 'Off-Plan' }]
const ask = await apply(next.body.id, { buildings: b4, checked: l4.read.not_read.map((_: any, i: number) => i) })
check('A building missing from the new list must be answered', ask.code === 400 && /Sky Canal/.test(ask.body.error), ask)
const a4 = await apply(next.body.id, { buildings: b4, checked: l4.read.not_read.map((_: any, i: number) => i), absent: { [String(u1502.property_id)]: 'keep' } })
check('"Not covered" keeps its units', a4.code === 200 && a4.body.closed === 0 && unitOf('1601').status === 'Available', a4)
const broken = await upload(owner, [{ name: 'photo.heic', body: Buffer.from('000000186674797068656963', 'hex') }], { source_name: 'Test Developer' })
const l5 = await ready(broken.body.id)
check('A file that cannot be read says why', l5.list.status === 'Not readable' && /HEIC|JPG/i.test(l5.list.error), l5.list)
check('It can be put away', (await call(owner, 'POST', `/api/inventory-lists/${broken.body.id}/discard`)).code === 200)
check('A list in use cannot', (await call(owner, 'POST', `/api/inventory-lists/${next.body.id}/discard`)).code === 400)
const file = await app.inject({ url: `/api/inventory-lists/files/${l1.files[0].id}`, headers: owner })
check('The uploaded file stays available to the managers only', file.statusCode === 200 && file.rawPayload.equals(first) && (await app.inject({ url: `/api/inventory-lists/files/${l1.files[0].id}`, headers: staff })).statusCode === 403 && (await app.inject({ url: `/api/files/${l1.files[0].id}/download`, headers: staff })).statusCode === 403)

// ---------------------------------------------------------------- a file store that does not answer
{
  const { setSettings } = await import('../src/server/settings'), before = Number(q.val(`SELECT COUNT(*) FROM inventory_lists`))
  process.env.R2_ENDPOINT = 'http://127.0.0.1:9'
  setSettings({ storage_provider: 'r2', r2_account_id: 'a'.repeat(32), r2_access_key_id: 'x', r2_secret_access_key: 'y', r2_bucket: 'z' })
  const r = await upload(owner, [{ name: 'a.csv', body: 'Unit No,Price\n1,2' }], { source_name: 'Test Dev' })
  setSettings({ storage_provider: 'local' })
  check('A file that cannot be stored says so, and leaves nothing behind', r.code === 500 && /Cloudflare R2/.test(r.body.error) && Number(q.val(`SELECT COUNT(*) FROM inventory_lists`)) === before, r)
}

// ---------------------------------------------------------------- permits that only stand on an advert
const { insertRow, getDef } = await import('../src/server/engine')
insertRow(getDef('portal_listings'), { portal: 'Bayut', title: 'Old advert', reference: 'OLD-1', permit_no: '7199 887 766', status: 'Live', purpose: 'Rent' })
check('A permit number on an advert becomes a permit once', permitsFromAdverts() === 1 && permitsFromAdverts() === 0 && q.val(`SELECT purpose FROM trakheesi_permits WHERE permit_no = '7199 887 766'`) === 'Rent')

// ---------------------------------------------------------------- a long list, with what old Excel systems leave in the cells
{
  const { mainDb } = await import('../src/server/db')
  const csv = (price: number, n = 300) => ['Unit No,Project,Price AED,Size sq ft,Status,Remarks', ...Array.from({ length: n }, (_, i) => `${2000 + i},Long\u0000 Tower,${price + i},700,Available,a\u0000b`)].join('\n')
  const use = async (price: number, n?: number) => {
    const up = await upload(owner, [{ name: 'long.csv', body: csv(price, n) }], { source_name: 'Long List Dev' }), l = await ready(up.body.id)
    const real = mainDb.prepare; let calls = 0
    mainDb.prepare = function (this: any, sql: string) { calls++; return real.call(this, sql) } as any
    const r = await apply(up.body.id, { buildings: l.buildings.map((b: any) => ({ name: b.name, property_id: b.property_id, new_title: b.new_title })), checked: [] }).finally(() => { mainDb.prepare = real })
    return { ...r, calls }
  }
  const made = await use(1_000_000), u = unitOf('2000'), history = () => q.all<any>(`SELECT action, changes FROM audit_log WHERE entity = 'units' AND record_id = ? ORDER BY id`, unitOf('2000').id)
  check('Zero characters inside cells do not stop a list', made.code === 200 && made.body.created === 300, made)
  check('and are not stored', q.val(`SELECT title FROM properties WHERE id = ?`, u.property_id) === 'Long Tower' && JSON.parse(u.list_details_json).Remarks === 'ab', u)
  check('300 new units take few trips to the database', made.calls < 150, made.calls)
  const again = await use(1_000_000)
  check('The same list again changes nothing', again.body.unchanged === 300 && again.calls < 150 && history().length === 1, again)
  const dearer = await use(1_100_000, 299)
  check('New prices are saved with their history, and the missing unit is closed', dearer.body.changed === 299 && dearer.body.closed === 1 && Number(unitOf('2000').sale_price) === 110_000_000 && JSON.stringify(JSON.parse(history()[1].changes).sale_price) === '[1000000,1100000]' && unitOf('2299').status === 'Sold', dearer)
  check('with about one trip for each changed unit', dearer.calls < 500, dearer.calls)
}

// ---------------------------------------------------------------- clearing the business data
const { resetBusinessData } = await import('../src/server/domain/business-data')
await resetBusinessData(undefined, { backup: false })
const left = ['units', 'inventory_lists', 'trakheesi_permits', 'permit_alerts'].map(t => Number(q.val(`SELECT COUNT(*) FROM ${t}`))), files = Number(q.val(`SELECT COUNT(*) FROM attachments WHERE link_entity = 'inventory_lists'`))
check('A reset clears lists, permits and alerts with the units', left.every(n => n === 0) && files === 0, { left, files })

console.log(`\nInventory lists, permits and alerts: ${passed} passed`)
await app.close()
process.exit(0)
