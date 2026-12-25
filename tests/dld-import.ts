import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dataDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-dld-'))
process.env.DATA_DIR = dataDir
if (!process.env.DATABASE_URL) { process.env.DATABASE_URL = ''; process.env.REQUIRE_DATABASE_URL = 'false' }
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.OFFPLAN_LAUNCHES = 'false'
process.env.NODE_ENV = 'test'

const { ensureDirs, config } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { buildApp } = await import('../src/server/app')
const dld = await import('../src/server/domain/dld-import')
const { syncDailyDldTransactionsAndNews } = await import('../src/server/routes/swk-ops')

ensureDirs(); syncSchema(); await seedReference(); syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)
const app = await buildApp()

async function loginAs(email: string, password: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email, password } })
  assert.equal(res.statusCode, 200, `Login failed for ${email}: ${res.body}`)
  return { cookie: String(res.headers['set-cookie'] || '').split(';')[0], 'x-swk-client': 'web' }
}

function multipart(fileName: string, content: string, mapping?: Record<string, number>) {
  const b = '----swkdld' + Math.random().toString(16).slice(2)
  let body = ''
  if (mapping) body += `--${b}\r\nContent-Disposition: form-data; name="mapping"\r\n\r\n${JSON.stringify(mapping)}\r\n`
  body += `--${b}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: text/csv\r\n\r\n${content}\r\n--${b}--\r\n`
  return { payload: body, headers: { 'content-type': `multipart/form-data; boundary=${b}` } }
}

// DLD website layout (sizes in sq m, quoted values with commas, a bad row, a duplicate row).
const WEBSITE_CSV = [
  'Transaction Number,Transaction Date,Transaction Type,Transaction sub type,Registration type,Is Free Hold?,Usage,Area,Property Type,Property Sub Type,Amount,Transaction Size (sq.m),Property Size (sq.m),Room(s),Parking,Nearest Metro,Nearest Mall,Nearest Landmark,No. of Buyer,No. of Seller,Master Project,Project',
  '1-11-2026-1001,2026-11-20 10:15:00,Sales,Sell - Pre registration,Off-Plan Properties,Free Hold,Residential,Al Barsha South Fourth,Unit,Flat,"1,150,000",72.9,72.9,1 B/R,1,Dubai Internet City,Mall of the Emirates,Al Barsha Pond Park,1,0,Jumeirah Village Circle,Binghatti Royale',
  '1-11-2026-1002,20-11-2026,Sales,Sell,Existing Properties,Free Hold,Residential,Marsa Dubai,Unit,Flat,3200000,120,120,2 B/R,1,DMCC Metro Station,Marina Mall,Dubai Marina Walk,1,1,Dubai Marina,Marina Gate 1',
  '1-11-2026-1003,21/11/2026,Mortgages,Mortgage Registration,Existing Properties,Free Hold,Residential,Hadaeq Sheikh Mohammed Bin Rashid,Villa,Villa,9800000,450,450,4 B/R,2,,Dubai Hills Mall,,1,1,Dubai Hills,Maple 2',
  '1-11-2026-1004,not-a-date,Sales,Sell,Existing Properties,Free Hold,Residential,Business Bay,Unit,Flat,1500000,80,80,1 B/R,1,,,,1,1,,Executive Towers',
  '1-11-2026-1002,20-11-2026,Sales,Sell,Existing Properties,Free Hold,Residential,Marsa Dubai,Unit,Flat,3200000,120,120,2 B/R,1,DMCC Metro Station,Marina Mall,Dubai Marina Walk,1,1,Dubai Marina,Marina Gate 1',
].join('\r\n')

// Dubai Pulse layout (snake_case, different date format).
const PULSE_CSV = [
  'transaction_id,procedure_id,trans_group_en,procedure_name_en,instance_date,property_type_en,property_sub_type_en,property_usage_en,reg_type_en,area_name_en,building_name_en,project_name_en,master_project_en,rooms_en,has_parking,procedure_area,actual_worth,meter_sale_price',
  '1-11-2026-2001,11,Sales,Sell,2026-11-19 00:00:00,Unit,Flat,Residential,Existing Properties,Burj Khalifa,Burj Vista 1,Burj Vista,Downtown Dubai,2 B/R,1,110.5,4100000,37104',
  '1-11-2026-1002,11,Sales,Sell,2026-11-20 00:00:00,Unit,Flat,Residential,Existing Properties,Marsa Dubai,Marina Gate 1,Marina Gate,Dubai Marina,2 B/R,1,120,3200000,26667',
].join('\n')

try {
  // ---- parsing helpers
  assert.deepEqual(dld.parseCsv('a,b\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']])
  assert.equal(dld.parseDldDate('2026-11-20 10:15:00'), '2026-11-20')
  assert.equal(dld.parseDldDate('20-11-2026'), '2026-11-20')
  assert.equal(dld.parseDldDate('11/20/2026'), '2026-11-20', 'month-first when the second part cannot be a month')
  assert.equal(dld.parseDldDate('31-02-2026'), null, 'impossible dates are rejected')
  assert.equal(dld.parseNumber('AED 1,150,000.50'), 1150000.5)
  assert.equal(dld.marketAreaCode('Marsa Dubai', '', ''), 'MARINA')
  assert.equal(dld.marketAreaCode('Some Area', 'Jumeirah Village Circle', 'Binghatti Royale'), 'JVC')
  // DLD website export with the raw field names its open-data page uses as headers (TRANSACTION_NUMBER, AREA_EN, TRANS_VALUE…).
  const RAW_HEADERS = ['TRANSACTION_NUMBER', 'INSTANCE_DATE', 'PROPERTY_ID', 'GROUP_EN', 'PROCEDURE_EN', 'IS_OFFPLAN_EN', 'IS_FREE_HOLD_EN', 'USAGE_EN', 'AREA_EN', 'PROP_TYPE_EN', 'PROP_SB_TYPE_EN', 'TRANS_VALUE', 'PROCEDURE_AREA', 'ACTUAL_AREA', 'ROOMS_EN', 'FLOOR', 'PARKING', 'BUILDING_AGE', 'NEAREST_METRO_EN', 'NEAREST_MALL_EN', 'NEAREST_LANDMARK_EN', 'TOTAL_BUYER', 'TOTAL_SELLER', 'MASTER_PROJECT_EN', 'PROJECT_EN']
  const rawMap = dld.detectColumns(RAW_HEADERS)
  for (const f of ['ref', 'date', 'group', 'procedure', 'reg_type', 'freehold', 'usage', 'area', 'property_type', 'property_sub_type', 'amount', 'size_sqm', 'rooms', 'parking', 'master_project', 'project'] as const) {
    assert.notEqual(rawMap[f], undefined, `raw DLD header for ${f} should be recognised`)
  }
  assert.equal(RAW_HEADERS[rawMap.area!], 'AREA_EN')
  assert.equal(RAW_HEADERS[rawMap.amount!], 'TRANS_VALUE')
  assert.equal(RAW_HEADERS[rawMap.size_sqm!], 'PROCEDURE_AREA')
  const rawRow = dld.mapDldRow(['1-11-2026-3001', '2026-11-22', '', 'Sales', 'Sell - Pre registration', 'Off-Plan', 'Free Hold', 'Residential', 'Al Barsha South Fourth', 'Unit', 'Flat', '1150000', '72.9', '72.9', '1 B/R', '', '1', '', '', '', '', '1', '0', 'Jumeirah Village Circle', 'Binghatti Royale'], rawMap, false)
  assert.ok(!('reason' in rawRow), 'raw-header row should map')
  if (!('reason' in rawRow)) {
    assert.equal(rawRow.procedure_type, 'Off-Plan Sale (Oqood)')
    assert.equal(rawRow.property_type, 'Apartment')
    assert.equal(rawRow.building_or_project, 'Binghatti Royale')
    assert.equal(rawRow.area_sqft, Math.round(72.9 * dld.SQM_TO_SQFT * 100) / 100)
  }
  console.log('dld-import [1/6] CSV, dates, amounts and DLD area names: OK')

  const ownerH = await loginAs(config.accounts.ownerEmail, config.accounts.ownerPassword)

  // ---- preview saves nothing and explains rejected rows
  const mp0 = multipart('transactions.csv', WEBSITE_CSV)
  const pv = await app.inject({ method: 'POST', url: '/api/dld/preview', payload: mp0.payload, headers: { ...ownerH, ...mp0.headers } })
  assert.equal(pv.statusCode, 200, pv.body)
  const p = pv.json()
  assert.equal(p.format, 'DLD website (transactions)')
  assert.deepEqual(p.missing, [])
  assert.equal(p.rows_total, 5)
  assert.equal(p.rows_valid, 3)
  assert.equal(p.duplicates_in_file, 1)
  assert.equal(p.rows_rejected, 1)
  assert.match(p.issues[0].reason, /not a valid date/)
  assert.equal(q.val(`SELECT COUNT(*) FROM dld_market_transactions WHERE deleted_at IS NULL`), 0, 'preview must not save')
  console.log('dld-import [2/6] Preview checks the file without saving: OK')

  // ---- import
  const mp = multipart('transactions.csv', WEBSITE_CSV)
  const im2 = await app.inject({ method: 'POST', url: '/api/dld/import', payload: mp.payload, headers: { ...ownerH, ...mp.headers } })
  assert.equal(im2.statusCode, 200, im2.body)
  const batch = im2.json()
  assert.equal(batch.rows_added, 3)
  const offplan = q.get<any>(`SELECT * FROM dld_market_transactions WHERE dld_ref = '1-11-2026-1001'`)
  assert.equal(offplan.procedure_type, 'Off-Plan Sale (Oqood)')
  assert.equal(offplan.department_division, 'Sales of Off-Plan Projects')
  assert.equal(offplan.community_code, 'JVC')
  assert.equal(offplan.transacted_value_aed, 115000000, 'stored in fils')
  assert.ok(Math.abs(offplan.area_sqft - 72.9 * dld.SQM_TO_SQFT) < 0.01, 'sq m converted to sq ft')
  const mortgage = q.get<any>(`SELECT * FROM dld_market_transactions WHERE dld_ref = '1-11-2026-1003'`)
  assert.equal(mortgage.procedure_type, 'Mortgage Registration')
  assert.equal(mortgage.price_per_sqft_aed, null, 'mortgages do not count as a sale price')
  assert.equal(mortgage.community_code, 'DHILLS')
  console.log('dld-import [3/6] Import maps type, market, area and units: OK')

  // ---- the other layout, re-import is safe
  const mp2 = multipart('dubai-pulse.csv', PULSE_CSV)
  const im3 = await app.inject({ method: 'POST', url: '/api/dld/import', payload: mp2.payload, headers: { ...ownerH, ...mp2.headers } })
  assert.equal(im3.statusCode, 200, im3.body)
  assert.equal(im3.json().rows_added, 1, 'only the new transaction is added; 1-11-2026-1002 is already imported')
  assert.equal(im3.json().file_format, 'Dubai Pulse open data')
  assert.equal(q.get<any>(`SELECT community_code FROM dld_market_transactions WHERE dld_ref = '1-11-2026-2001'`).community_code, 'DOWNTOWN')
  console.log('dld-import [4/6] Dubai Pulse layout and duplicate protection: OK')

  // ---- unknown column names: the user points the required fields at the right columns
  const custom = 'Ref,When,Where,Price,Building\nX-1,2026-11-18,Business Bay,2000000,Executive Towers\n'
  const mp3 = multipart('custom.csv', custom)
  const pv2 = (await app.inject({ method: 'POST', url: '/api/dld/preview', payload: mp3.payload, headers: { ...ownerH, ...mp3.headers } })).json()
  assert.ok(pv2.missing.includes('ref') && pv2.missing.includes('date'), 'unknown names are reported as missing')
  const mp4 = multipart('custom.csv', custom, { ref: 0, date: 1, area: 2, amount: 3, building: 4 })
  const im4 = await app.inject({ method: 'POST', url: '/api/dld/import', payload: mp4.payload, headers: { ...ownerH, ...mp4.headers } })
  assert.equal(im4.statusCode, 200, im4.body)
  assert.equal(im4.json().rows_added, 1)
  console.log('dld-import [5/6] Manual column choice: OK')

  // ---- undo, permissions, and the old daily sample rows
  const undo = await app.inject({ method: 'POST', url: `/api/dld/imports/${batch.id}/undo`, headers: ownerH })
  assert.equal(undo.statusCode, 200, undo.body)
  assert.equal(undo.json().removed, 3)
  assert.equal((await app.inject({ method: 'POST', url: `/api/dld/imports/${batch.id}/undo`, headers: ownerH })).statusCode, 400, 'cannot undo twice')
  const staffH = await loginAs('shahid@swk.rent', config.accounts.bdmPassword)
  const mp5 = multipart('transactions.csv', WEBSITE_CSV)
  assert.equal((await app.inject({ method: 'POST', url: '/api/dld/import', payload: mp5.payload, headers: { ...staffH, ...mp5.headers } })).statusCode, 403, 'restricted staff cannot import')
  const now = new Date().toISOString()
  q.run(`INSERT INTO dld_market_transactions(dld_txn_no, txn_date, area_name, procedure_type, building_or_project, area_sqft, transacted_value_aed, source_repo, version, created_at, updated_at) VALUES ('DLDTX-OLD', '2026-01-01', 'Palm Jumeirah', 'Off-Plan Sale (Oqood)', 'Como Residences', 4420, 2850000000, 'Dubai Pulse / DLD Open Data GitHub Sync', 1, ?, ?)`, now, now)
  const res = syncDailyDldTransactionsAndNews()
  assert.equal(res.inserted_count, 0, 'the daily job no longer invents transactions')
  assert.equal(q.val(`SELECT COUNT(*) FROM dld_market_transactions WHERE dld_txn_no = 'DLDTX-OLD' AND deleted_at IS NULL`), 0, 'old sample rows are hidden')
  const st = (await app.inject({ method: 'GET', url: '/api/dld/status', headers: ownerH })).json()
  assert.equal(st.transactions, 2)
  console.log('dld-import [6/6] Undo, permissions and retiring invented rows: OK')
  console.log('ALL DLD IMPORT TESTS PASSED')
} finally {
  await app.close()
}
process.exit(0)
