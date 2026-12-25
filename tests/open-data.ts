/** Data.Dubai connection and the night check of permits and adverts, against a stand-in gateway (the real one needs SWK's key). */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'swk-open-data-'))
if (!process.env.DATABASE_URL) { process.env.DATABASE_URL = ''; process.env.REQUIRE_DATABASE_URL = 'false' }
Object.assign(process.env, { DEMO_ENABLED: 'false', STARTER_DATA: 'false', OFFPLAN_LAUNCHES: 'false', NODE_ENV: 'test' })
delete process.env.DATA_DUBAI_API_KEY

const { ensureDirs, config } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { buildApp } = await import('../src/server/app')
const { createRecord, getDef, SYSTEM_CTX } = await import('../src/server/engine')
const od = await import('../src/server/domain/open-data')
const night = await import('../src/server/domain/permit-night')
const { savePermit, saveAdvert, answerAlert } = await import('../src/server/domain/permits')
const { DLD_PERMITS, DLD_RENTS, DLD_TRANSACTIONS } = await import('../src/shared/open-data')
const { addDays, todayStr } = await import('../src/server/util')

ensureDirs(); syncSchema(); await seedReference(); syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)
let passed = 0
const check = (name: string, cond: unknown, more?: unknown) => { assert.ok(cond, `FAILED: ${name}${more === undefined ? '' : `\n${JSON.stringify(more).slice(0, 1500)}`}`); passed++; console.log(`  [PASS] ${name}`) }
const app = await buildApp()
const login = async (email: string, password: string) => { const r = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email, password } }); assert.equal(r.statusCode, 200, r.body); return { cookie: String(r.headers['set-cookie']).split(';')[0]!, 'x-swk-client': 'web' } }
const owner = await login('shabib@swk.properties', config.accounts.ownerPassword), staff = await login('fareed@swk.rent', config.accounts.bdmPassword)
const call = async (h: Record<string, string>, method: 'GET' | 'POST', url: string, payload?: any) => { const r = await app.inject({ method, url, headers: h, ...(payload ? { payload } : {}) }); return { code: r.statusCode, body: r.json() as any } }

// ---------------------------------------------------------------- stand-in for Data.Dubai
const today = todayStr(), KEY = 'test-key-123'
const txn = (n: number, date: string, project: string, sqm: number, rooms: string, extra = {}) => ({ transaction_id: `1-102-2026-${n}`, instance_date: date, trans_group_en: 'Sales', procedure_name_en: 'Sell', area_name_en: 'Business Bay', project_name_en: project, property_type_en: 'Unit', rooms_en: rooms, procedure_area: sqm, actual_worth: 1200000, ...extra })
const tables: Record<string, any[]> = {
  [DLD_TRANSACTIONS]: [txn(1, addDays(today, -200), 'SKY CANAL', 72.46, '1 B/R'), txn(3, addDays(today, -1), 'SKY CANAL', 72.46, '1 B/R'), txn(2, addDays(today, -3), 'OTHER TOWER', 72.46, '1 B/R'), txn(4, addDays(today, -1), 'Sky Canal', 72.4, '2 B/R'), txn(5, addDays(today, -40), 'Sky Canal', 72.4, '1 B/R'), txn(6, addDays(today, -2), 'Sky Canal', 90, '1 B/R')],
  [DLD_RENTS]: [{ contract_id: 'CRT1', contract_start_date: addDays(today, -2), contract_end_date: addDays(today, 363), area_name_en: 'Business Bay', project_name_en: 'Sky Canal', ejari_property_type_en: 'Flat', annual_amount: 90000, actual_area: 110.5, contract_reg_date: addDays(today, -2), contract_amount: 90000 }],
  [DLD_PERMITS]: [{ permit_id: 7112345678, permit_status_en: 'Active', start_date: addDays(today, -10), end_date: addDays(today, 45) }, { permit_id: 7122222222, permit_status_en: 'Cancelled', start_date: addDays(today, -10), end_date: addDays(today, 45) }, { permit_id: 9, permit_status_en: 'Active' }],
  'dld/dld_projects-open-api': Array.from({ length: 450 }, (_, i) => ({ project_id: i, project_name: i === 440 ? 'SKY CANAL RESIDENCE' : `Project ${i}`, developer_name: 'Test Developer' })),
}
let filterWorks = true, sortWord: 'order_dir' | 'none' = 'order_dir', asked: string[] = []
od.setOpenDataFetcherForTests(async (url, headers) => {
  const u = new URL(url), p = u.pathname.replace('/open/', ''), s = u.searchParams
  asked.push(url)
  assert.equal(u.hostname, 'apis.data.dubai')
  if (headers['x-gateway-apikey'] !== KEY) return { status: 401, text: '{"message":"Unauthorized"}' }
  if (Number(s.get('limit')) > 200) return { status: 400, text: '{"error":"limit"}' }
  let rows = tables[p]
  if (!rows) return { status: 404, text: '{}' }
  if (s.get('order_dir') === 'desc' && sortWord === 'order_dir') { const c = s.get('order_by')!; rows = [...rows].sort((a, b) => String(b[c]).localeCompare(String(a[c]))) }
  if (s.get('filter') && filterWorks) rows = rows.filter(r => s.get('filter')!.split(' OR ').some(c => { const [k, v] = c.split('='); return String(r[k!]) === v!.replace(/'/g, '') }))
  const from = Number(s.get('offset'))
  return { status: 200, text: JSON.stringify({ results: rows.slice(from, from + Number(s.get('limit'))) }) }
})

// ---------------------------------------------------------------- key
const page0 = (await call(staff, 'GET', '/api/open-data')).body
check('Staff see all DLD sets and that no key is saved', page0.connected === false && page0.sets.length === 18 && !page0.can_connect, page0)
check('Staff cannot save a key', (await call(staff, 'POST', '/api/open-data/key', { key: KEY })).code === 403)
const wrong = await call(owner, 'POST', '/api/open-data/key', { key: 'wrong' })
check('A wrong key is refused with the reason and not saved', wrong.code === 401 && /refused the key/.test(wrong.body.error) && !od.openDataKey(), wrong)
check('Fetching without a key is refused', (await call(owner, 'POST', '/api/open-data/fetch', {})).code === 400)
check('The right key connects', (await call(owner, 'POST', '/api/open-data/key', { key: KEY })).body.connected === true)
check('The key never leaves the server and is stored encrypted', !JSON.stringify((await call(owner, 'GET', '/api/open-data')).body).includes(KEY) && !JSON.stringify((await call(owner, 'GET', '/api/admin/settings')).body).includes(KEY) && !String(q.val(`SELECT value FROM settings WHERE key = 'data_dubai_api_key'`)).includes(KEY))

// ---------------------------------------------------------------- copying and searching
check('A small set is copied whole, page by page', await od.fetchSet('dld/dld_projects-open-api') === '450 rows' && Number(q.val(`SELECT COUNT(*) FROM open_data_rows`)) === 450)
await od.fetchSet('dld/dld_projects-open-api')
check('Copying again replaces it', Number(q.val(`SELECT COUNT(*) FROM open_data_rows`)) === 450)
const hit = (await call(staff, 'GET', '/api/open-data/search?q=sky%20residence')).body.rows
check('Staff can search it', hit.length === 1 && hit[0].set === 'Projects' && hit[0].row.project_id === 440, hit)
const live = await call(staff, 'GET', `/api/open-data/lookup?path=${encodeURIComponent(DLD_PERMITS)}&column=permit_id&value=7112345678`)
check('Large sets are asked live', live.code === 200 && live.body.rows.length === 1, live)
filterWorks = false
check('An answer that does not fit the question is not shown', (await call(staff, 'GET', `/api/open-data/lookup?path=${encodeURIComponent(DLD_PERMITS)}&column=permit_id&value=7112345678`)).code === 502)
filterWorks = true
check('An unknown data set is refused', (await call(owner, 'POST', '/api/open-data/sets', { code: 'dm/unknown-open-api' })).code === 404)
tables['dm/dm_permits-open-api'] = [{ a: 'one' }]
check('Another Data.Dubai set can be added and removed', (await call(owner, 'POST', '/api/open-data/sets', { code: 'https://data.dubai/dm/dm_permits-open-api', label: 'Municipality permits' })).code === 200 && od.openDataSets().length === 19 && (await call(owner, 'POST', '/api/open-data/sets/remove', { path: 'dm/dm_permits-open-api' })).code === 200 && od.openDataSets().length === 18)

// ---------------------------------------------------------------- newest transactions
sortWord = 'none'
await assert.rejects(od.fetchSet(DLD_TRANSACTIONS), /newest rows first/)
check('Unsorted answers are not trusted', Number(q.val(`SELECT COUNT(*) FROM dld_market_transactions WHERE deleted_at IS NULL`)) === 0)
sortWord = 'order_dir'
const added = await od.fetchSet(DLD_TRANSACTIONS)
check('Only the last 90 days are added', /^5 new/.test(added), added)
check('A second fetch adds nothing twice', await od.fetchSet(DLD_TRANSACTIONS) === 'nothing new')

// ---------------------------------------------------------------- the night
const prop = createRecord(getDef('properties'), { title: 'Sky Canal by Test Developer', project_name: 'Sky Canal', property_type: 'Apartment' }, SYSTEM_CTX)
const unit = (unit_no: string, area_sqft: number, bedrooms: number) => Number(createRecord(getDef('units'), { unit_no, property_id: prop.id, area_sqft, bedrooms, sale_price: 1200000 }, SYSTEM_CTX).id)
const u1 = unit('1502', 780, 1), u2 = unit('1601', 1650, 3), u3 = unit('1701', 1700, 3)
const p1 = savePermit(null, { permit_no: '7112345678', unit_id: u1, issue_date: addDays(today, -10), expiry_date: addDays(today, 20) }, SYSTEM_CTX)
const p2 = savePermit(null, { permit_no: '71-2222-2222', unit_id: u2, expiry_date: addDays(today, 45) }, SYSTEM_CTX)
const p3 = savePermit(null, { permit_no: '7155555555', unit_id: u3, expiry_date: addDays(today, 45) }, SYSTEM_CTX)
saveAdvert(p1, { portal: 'Bayut', listing_url: 'https://www.bayut.com/property/details-1234567.html' }, SYSTEM_CTX)
saveAdvert(p1, { portal: 'Property Finder', listing_url: 'https://www.propertyfinder.ae/en/plp/buy/apartment-7654321.html' }, SYSTEM_CTX)
saveAdvert(p2, { portal: 'Property Finder', listing_url: 'https://www.propertyfinder.ae/en/plp/buy/apartment-1111111.html' }, SYSTEM_CTX)
saveAdvert(p3, { portal: 'Bayut', listing_url: 'https://www.bayut.com/property/details-2222222.html' }, SYSTEM_CTX)
const opened: string[] = []
night.setAdvertLookForTests(async url => {
  opened.push(url)
  if (url.includes('bayut')) return { status: 503, url, text: '' }
  if (url.includes('1111111')) return { status: 200, url: 'https://www.propertyfinder.ae/en/search', text: '<title>Search</title>' }
  return { status: 200, url, text: '<title>1 bedroom in Sky Canal</title>' }
})
const run = await night.nightCheck()
const alert = (key: string) => q.get<any>(`SELECT * FROM permit_alerts WHERE alert_key LIKE ?`, key)
const possible = alert(`dld:${u1}:%`)
check('A DLD sale with the same project, size and bedrooms after the permit raises a possible match', possible && Number(possible.sure) === 0 && /1-102-2026-3$/.test(possible.alert_key) && /does not publish unit numbers/.test(possible.details), q.all(`SELECT alert_key, title, details FROM permit_alerts`))
check('Other projects, sizes, bedrooms and older dates do not', Number(q.val(`SELECT COUNT(*) FROM permit_alerts WHERE kind = 'DLD record'`)) === 1)
check('A permit DLD shows as cancelled raises an alert', /Cancelled/.test(alert(`dld-permit:${p2}:%`)?.title))
const per = (id: number) => q.get<any>(`SELECT expiry_date, issue_date, dld_status, status FROM trakheesi_permits WHERE id = ?`, id)
check('Dates and status of a permit come from DLD', per(p1).expiry_date === addDays(today, 45) && per(p1).dld_status === 'Active' && per(p3).dld_status === 'Not in the DLD open data', [per(p1), per(p3)])
const link = (s: string) => q.val<string>(`SELECT link_check FROM portal_listings WHERE listing_url LIKE ?`, `%${s}%`)
check('Adverts: online, gone and refused are told apart', link('7654321') === 'Online' && link('1111111') === 'Not online any more' && /by hand/.test(link('1234567')!) && /by hand/.test(link('2222222')!))
check('A platform that refuses is asked once, not again', opened.filter(u => u.includes('bayut')).length === 1)
check('The report names what could not be checked', run.steps.some(s => s.list?.some(l => /bayut\.com: refuses automatic checks, 2 adverts/.test(l))), run)
check('Failures of single sets are named', run.steps.find(s => s.name === 'DLD open data')!.list!.some(l => /^Units: Data\.Dubai does not know/.test(l)), run)
const mgr = q.val<number>(`SELECT id FROM users WHERE email = 'haseeb@swk.properties'`)
night.morningNote(); night.morningNote()
check('In the morning the Manager reads once which adverts are gone', q.all<any>(`SELECT body FROM notifications WHERE user_id = ? AND title = 'Night check of the adverts'`, mgr).length === 1)
answerAlert(Number(possible.id), 'available', 'Another unit of the project', SYSTEM_CTX)
await night.nightCheck()
check('An answered match does not come back', Number(q.val(`SELECT COUNT(*) FROM permit_alerts WHERE kind = 'DLD record'`)) === 1)
check('Staff see the last night check', (await call(staff, 'GET', '/api/permits/night')).body.last.steps.length === 5)

// ---------------------------------------------------------------- without a key
await call(owner, 'POST', '/api/open-data/key', { key: '' })
asked = []
const bare = await night.nightCheck()
check('Without a key DLD is not asked, and the report says so', !asked.length && !bare.steps[0]!.ok && /No Data.Dubai key/.test(bare.steps[0]!.text), bare)

console.log(`\nOpen data and night check: ${passed} passed`)
await app.close()
process.exit(0)
