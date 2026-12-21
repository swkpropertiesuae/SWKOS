/** Developer / management inventory lists: reading any format, review diff, apply into OS units, Sales Desk feed. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-inv-import-'))
process.env.DATA_DIR = tmpDir
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = ''
  process.env.REQUIRE_DATABASE_URL = 'false'
}
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.OFFPLAN_LAUNCHES = 'false'
process.env.NODE_ENV = 'test'

const { ensureDirs, config } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { buildApp } = await import('../src/server/app')
const { buildXlsxBuffer, createZip } = await import('../src/server/domain/xlsx-builder')
const { readXlsxSheets } = await import('../src/server/domain/bayut-sync')
const { gridToUnits, looseLines, money, bedroomsOf, statusOf } = await import('../src/server/domain/inventory-import')

ensureDirs()
syncSchema()
await seedReference()
syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)

let passed = 0
const check = (name: string, cond: unknown) => {
  assert.ok(cond, `FAILED: ${name}`)
  passed++
  console.log(`  [PASS] ${name}`)
}

// ---------------------------------------------------------------- Parsing
check('Money reads AED, commas, M and K', money('AED 1,250,000') === 1250000 && money('1.25M') === 1250000 && money('850K') === 850000 && money('-') === null)
check('Bedrooms read Studio, 1 BR, 2BHK, 3 Bed', bedroomsOf('Studio') === 0 && bedroomsOf('1 BR') === 1 && bedroomsOf('2BHK') === 2 && bedroomsOf('3 Bed + Maid') === 3 && bedroomsOf('Office') === null)
check('Status words normalise', statusOf('AVL') === 'Available' && statusOf('Booked') === 'Sold' && statusOf('On Hold') === 'Reserved' && statusOf('Leased') === 'Rented')
const grid = [
  ['Danube Sparklz — Price list', '', '', '', ''],
  ['Unit No', 'Type', 'Area (Sq.ft)', 'Price (AED)', 'Status'],
  ['A-101', 'Studio', '412', '690,000', 'Available'],
  ['A-102', '1 BR', '745.5', '1,150,000', 'Sold'],
  ['Unit No', 'Type', 'Area (Sq.ft)', 'Price (AED)', 'Status'],
  ['B-201', '2BR', '1,120', '1.8M', 'Hold'],
  ['Total', '', '', '3,640,000', ''],
]
const g = gridToUnits(grid)
check('Header row found under a title, repeated header and total skipped', g.units.length === 3 && g.units[0]!.unit_no === 'A-101')
check('Row values mapped', g.units[0]!.bedrooms === 0 && g.units[1]!.area_sqft === 745.5 && g.units[2]!.sale_price === 1800000 && g.units[2]!.status === 'Reserved')
check('Square metres become square feet', gridToUnits([['Unit', 'Size (sqm)'], ['101', '100']]).units[0]!.area_sqft === 1076)
// Header row of the SWK inventory sheet: lead Status before the unit's Status, Type before Bedrooms, Area Name, Op vs Asking price.
const swk = gridToUnits([
  ['No.', 'Advisor name', 'From 3rd Party', 'Status', 'Client Name', 'Direct from', 'For', 'Unit No', 'Status', 'Type', 'Bedrooms', 'Building Age', 'Location', 'Area Name', 'Build. Name', 'Project Name', 'Developer Name', 'Sqft', 'View', 'Washroom', 'Balcony', 'Op Price', 'Asking Price', 'Rent Amount', 'Cheques', 'Closed', 'Closed Amount', 'Closed Date', 'Commission %'],
  ['1', 'Rex', 'No', 'Hot', 'Owner A', 'Owner', 'Sale', '1205', 'Available', 'Apartment', '2', '5 yrs', 'Dubai', 'JVC', 'Binghatti Rose', '', 'Binghatti', '1,050', 'Pool', '2', 'Yes', '1,100,000', '1,050,000', '', '', '', '', '', '2'],
]).units[0]!
check('SWK inventory sheet columns map to the right fields', swk.unit_no === '1205' && swk.status === 'Available' && swk.bedrooms === 2 && swk.area_sqft === 1050 && swk.sale_price === 1050000 && swk.view === 'Pool' && swk.project === 'Binghatti Rose')
const loose = looseLines('Marina Heights availability\n1203 1BR 760 sqft AED 1,350,000 Available\n1204 2BR 1150 sqft AED 2,100,000 Sold\nCall 04 123 4567')
check('OCR lines without a header still read', loose.length === 2 && loose[1]!.sale_price === 2100000 && loose[1]!.status === 'Sold' && loose[0]!.area_sqft === 760)

// Real workbooks write empty styled cells and rows as <c .../> and <row .../>: they must not swallow the next cell.
const wb = createZip([
  { name: 'xl/workbook.xml', content: '<workbook xmlns:r="r"><sheets><sheet name="Inv" sheetId="1" r:id="rId1"/></sheets></workbook>' },
  { name: 'xl/_rels/workbook.xml.rels', content: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>' },
  { name: 'xl/sharedStrings.xml', content: '<sst><si><t>Unit</t></si><si><t>Price</t></si></sst>' },
  { name: 'xl/worksheets/sheet1.xml', content: '<worksheet><sheetData><row r="1"/><row r="2"><c r="A2" s="3"/><c r="B2" t="s"><v>0</v></c><c r="C2" s="1"/><c r="D2" t="s"><v>1</v></c></row><row r="3"><c r="B3"><v>101</v></c><c r="D3"><v>950000</v></c></row></sheetData></worksheet>' },
])
const wbRows = readXlsxSheets(wb).get('Inv')!
check('Empty self-closing cells keep the columns in place', wbRows.length === 2 && wbRows[0]![1] === 'Unit' && wbRows[0]![3] === 'Price' && wbRows[1]![3] === '950000')

// ---------------------------------------------------------------- Routes
const app = await buildApp()
async function loginAs(email: string, password: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email, password } })
  assert.equal(res.statusCode, 200, `Login failed for ${email}: ${res.body}`)
  return { cookie: String(res.headers['set-cookie'] || '').split(';')[0], 'x-swk-client': 'web' }
}
const ownerH = await loginAs('shabib@swk.properties', config.accounts.ownerPassword)
const fareedH = await loginAs('fareed@swk.rent', config.accounts.bdmPassword)
const json = (h: Record<string, string>) => ({ ...h, 'content-type': 'application/json' })

function multipart(file: { name: string; type: string; body: Buffer }, fields: Record<string, string> = {}) {
  const boundary = '----swk' + Math.random().toString(16).slice(2)
  const parts: Buffer[] = []
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`))
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`), file.body, Buffer.from(`\r\n--${boundary}--\r\n`))
  return { payload: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` }
}
const preview = async (h: Record<string, string>, file: { name: string; type: string; body: Buffer }, fields: Record<string, string> = {}) => {
  const m = multipart(file, fields)
  return app.inject({ method: 'POST', url: '/api/inventory-import/preview', headers: { ...h, 'content-type': m.contentType }, payload: m.payload })
}

const xlsx = buildXlsxBuffer([{ name: 'Availability', headers: ['Unit', 'Bedrooms', 'BUA sq ft', 'Selling Price', 'Status', 'Floor', 'View'], rows: [
  ['1501', 'Studio', 430, 720000, 'Available', 15, 'Canal'],
  ['1502', '1 BR', 780, 1200000, 'Available', 15, 'Burj'],
  ['1503', '2 BR', 1210, 1950000, 'Reserved', 15, 'Burj'],
] }])
const p1 = await preview(ownerH, { name: 'price-list.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: xlsx })
check('Excel list previews', p1.statusCode === 200 && p1.json().units.length === 3 && p1.json().plan.counts.new === 3)
check('Excel columns recognised', p1.json().units[1].area_sqft === 780 && p1.json().units[1].floor_no === 15 && p1.json().units[2].status === 'Reserved')
check('Agents without project rights cannot import', (await preview(fareedH, { name: 'x.csv', type: 'text/csv', body: Buffer.from('Unit,Price\n1,2') })).statusCode === 403)
check('Old .xls is refused with a clear message', /xlsx/.test((await preview(ownerH, { name: 'old.xls', type: 'application/vnd.ms-excel', body: Buffer.from('x') })).json().error ?? ''))

const apply1 = await app.inject({ method: 'POST', url: '/api/inventory-import/apply', headers: json(ownerH), payload: { new_project: { title: 'Sky Canal by Test Developer', line: 'Off-Plan', developer: 'Test Developer' }, units: p1.json().units } })
check('Apply creates the project and its units', apply1.statusCode === 200 && apply1.json().created === 3)
const projectId = apply1.json().project_id as number
const proj = q.get<any>(`SELECT is_off_plan, total_units, available_units FROM properties WHERE id = ?`, projectId)
check('Project counts follow the units', (proj.is_off_plan === true || Number(proj.is_off_plan) === 1) && Number(proj.total_units) === 3 && Number(proj.available_units) === 2)

// The developer's next update: 1501 sold, 1502 price up, 1503 dropped from the list, 1601 new.
const csv = 'Unit No;Type;Size;Price;Status\n1501;Studio;430;720000;Sold\n1502;1BR;780;1,260,000;Available\n1601;3 BR;1650;2.9M;Available\n'
const p2 = await preview(ownerH, { name: 'update.csv', type: 'text/csv', body: Buffer.from(csv) }, { project_id: String(projectId) })
const plan = p2.json().plan
check('Update diff: new, changed and missing found', plan.counts.new === 1 && plan.counts.update === 2 && plan.counts.missing === 1 && plan.missing[0].unit_no === '1503')
check('Changed fields are listed', plan.rows.find((r: any) => r.unit.unit_no === '1502').changes.sale_price[1] === 1260000)
const apply2 = await app.inject({ method: 'POST', url: '/api/inventory-import/apply', headers: json(ownerH), payload: { project_id: projectId, units: p2.json().units, missing_status: 'Sold' } })
check('Apply update', apply2.statusCode === 200 && apply2.json().created === 1 && apply2.json().updated === 2 && apply2.json().retired === 1)
const st = Object.fromEntries(q.all<any>(`SELECT unit_no, status FROM units WHERE property_id = ?`, projectId).map(r => [r.unit_no, r.status]))
check('Unit statuses updated', st['1501'] === 'Sold' && st['1503'] === 'Sold' && st['1601'] === 'Available')

const feed = (await app.inject({ method: 'GET', url: '/api/sales-desk/inventory?line=Off-Plan', headers: fareedH })).json() as any
const mine = feed.rows.filter((r: any) => r.ref.startsWith('unit:') && r.project.startsWith('Sky Canal'))
check('Sales Desk inventory shows only open units, not the project row', mine.length === 2 && !feed.rows.some((r: any) => r.ref === `os:${projectId}`))
const unitRef = mine.find((r: any) => r.unit_ref === '1601').ref
const deal = await app.inject({ method: 'POST', url: '/api/sales-desk/entries', headers: json(fareedH), payload: { kind: 'deal', purpose: 'Off-Plan', contact_name: 'Buyer Test', project: 'Sky Canal', unit_ref: '1601', inventory_ref: unitRef } })
check('A deal can start from an imported unit', deal.statusCode === 200 && deal.json().row.inventory_ref === unitRef)

console.log(`\nInventory import: ${passed} passed`)
await app.close()
process.exit(0)
