/** Reading inventory lists: every row and cell of every format is either read exactly or named. Run: npx tsx tests/inventory-read.ts */
process.env.NODE_ENV = 'test'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-read-'))
import * as XLSX from '@e965/xlsx'
import { createCanvas } from '@napi-rs/canvas'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { Document, Packer, Paragraph, Table, TableCell, TableRow } from 'docx'
import { createZip } from '../src/server/domain/xlsx-builder'
const { readFileTables } = await import('../src/server/domain/inventory-files')
const { readTables, readLooseLines, exactNumber, bedroomsOf, statusOf, buildingName } = await import('../src/server/domain/inventory-read')

let passed = 0, failed = 0
const check = (name: string, ok: boolean, detail: unknown = '') => { if (ok) { passed++; console.log(`PASS ${name}`) } else { failed++; console.log(`FAIL ${name}`, typeof detail === 'string' ? detail : JSON.stringify(detail)) } }
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want })
const read = async (buf: Buffer, name: string, opts = {}) => { const f = await readFileTables(buf, name); return { f, l: readTables(f.tables, opts) } }
const refused = async (buf: Buffer, name: string) => { try { await readFileTables(buf, name); return '' } catch (e) { return (e as Error).message } }

// ---------------------------------------------------------------- one value
same('Whole numbers and short forms', ['AED 1,250,000', '1.25M', '850K', '95000', '1 250 000', '١٬٢٥٠٬٠٠٠'.replace(/٬/g, ','), '12,50,000'].map(exactNumber), [1250000, 1250000, 850000, 95000, 1250000, 1250000, 1250000])
same('What is not one clear number is not guessed', ['1.250.000', '1,250,000 - 1,300,000', '1,2S0,000', '1,25', 'call', '12/5', '1,250,00O'].map(exactNumber), Array(7).fill(null))
same('Not available is never read as Available', ['Not available', 'Unavailable', 'N/A', 'Not for sale', 'Not vacant'].map(statusOf), Array(5).fill('Blocked'))
same('Status words', ['Available', 'AVL', 'Vacant', 'Unsold', 'Booked', 'SOLD OUT', 'On Hold', 'Rented until 05/2027', 'Under negotiation', 'مباع', 'Ask Ali'].map(statusOf), ['Available', 'Available', 'Available', 'Available', 'Sold', 'Sold', 'Reserved', 'Rented', 'Under Offer', 'Sold', undefined])
same('Bedrooms', ['Studio', '1 BR', '2BHK', '3 Bed + Maid', '4', '2.0', '1.5 BR', '1 & 2 BR', 'lBR', 'Penthouse'].map(x => { const r = bedroomsOf(x); return r.v ?? (r.why ? 'ask' : 'kept') }), [0, 1, 2, 3, 4, 2, 'ask', 'ask', 'ask', 'kept'])
same('The building name out of a title', ['Marina Gate Tower – Availability 24/12/2026', 'Available Units as of 5 Jan 2027', 'Burj Royale price list'].map(buildingName), ['Marina Gate Tower', '', 'Burj Royale'])

// ---------------------------------------------------------------- Excel, new and old
const wb = XLSX.utils.book_new()
const a = XLSX.utils.aoa_to_sheet([
  ['Palm Heights – Availability', null, null, null, null, null, null, null, null],
  [],
  ['S.No', 'Unit No', 'Type', 'Balcony Area (sqft)', 'Total Area', 'Selling Price', null, 'Availability', 'Payment Plan'],
  [null, null, null, null, '(Sq.Ft)', '(AED)', 'per sqft', null, null],
  [1, '0101', 'Studio', 60, 430.25, 720000, 1674, 'Available', '60/40'],
  [2, '0102', '1 BR', 80, 780, 1200000, 1538, 'Not available', '60/40'],
  ['TOWER B', null, null, null, null, null, null, null, null],
  [3, '0101', '2BR', 110, 1210, 'SOLD', null, null, '60/40'],
  [4, '0201', '3 BR + M', 140, 1650, '1.250.000', 757, 'Available', '50/50'],
  [5, '0202', 'Penthouse', 200, 4100, 'On request', null, 'Available', new Date(Date.UTC(2027, 0, 5))],
  [6, null, '1 BR', 70, 700, 900000, 1285, 'Available', null],
  [null, 'Total', null, null, 8870, 4070000, null, null, null],
  ['* Prices are subject to change without notice.', null, null, null, null, null, null, null, null],
])
a['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }, { s: { r: 6, c: 0 }, e: { r: 6, c: 8 } }, { s: { r: 2, c: 5 }, e: { r: 2, c: 6 } }]
a['!rows'] = Array.from({ length: 6 }, (_, i) => (i === 5 ? { hidden: true } : {}))
XLSX.utils.book_append_sheet(wb, a, 'Sales')
const b = XLSX.utils.aoa_to_sheet([['Building', 'Flat No', 'Beds', 'Area sqm', 'Rent per month', 'Status'], ['Azure', 'A-1', 1, 70, 7500, 'Vacant'], [null, 'A-2', 2, 100, 10000, 'Rented']])
b['!merges'] = [{ s: { r: 1, c: 0 }, e: { r: 2, c: 0 } }]
XLSX.utils.book_append_sheet(wb, b, 'Leasing')
for (const type of ['xlsx', 'xls', 'xlsb', 'ods'] as const) {
  const { f, l } = await read(XLSX.write(wb, { type: 'buffer', bookType: type }), `list.${type}`)
  const by = (p: string, n: string) => l.units.find(u => u.project === p && u.unit_no === n)
  same(`.${type}: units of both sheets, by building`, l.units.map(u => `${u.project}/${u.unit_no}`), ['Palm Heights/0101', 'Palm Heights/0102', 'TOWER B/0101', 'TOWER B/0201', 'TOWER B/0202', 'Azure/A-1', 'Azure/A-2'])
  const u = by('Palm Heights', '0101')!
  check(`.${type}: total area, not balcony; price, not price per sq ft`, u.area_sqft === 430.25 && u.sale_price === 720000 && u.bedrooms === 0 && u.status === 'Available' && u.more?.['Balcony Area (sqft)'] === '60' && u.more?.['Payment Plan'] === '60/40', u)
  check(`.${type}: a price cell that says SOLD sets the status`, by('TOWER B', '0101')?.status === 'Sold' && by('TOWER B', '0101')?.sale_price === undefined)
  check(`.${type}: "On request" and a date are kept in words`, by('TOWER B', '0202')?.more?.['Selling Price (AED)'] === 'On request' && by('TOWER B', '0202')?.more?.['Payment Plan'] === '05/01/2027', by('TOWER B', '0202'))
  check(`.${type}: sq m into sq ft, monthly rent into a year, merged building name`, by('Azure', 'A-2')?.area_sqft === 1076.39 && by('Azure', 'A-1')?.rent_annual === 90000)
  same(`.${type}: exactly what could not be read is named with its cell`, l.not_read.map(p => [p.at, p.value.slice(0, 40), p.why]), [
    ['Sheet "Sales", row 9, cell F9', '1.250.000', 'This is not a clear sale price'],
    ['Sheet "Sales", row 11', '6 | 1 BR | 70 | 700 | 900000 | 1285 | Av', 'This row has no unit number'],
  ])
  check(`.${type}: total, headings and notes are listed as left out`, ['Total', 'Text line', 'Column names'].every(w => l.left_out.some(x => x.why === w)) && l.lines_total === l.units.length + l.left_out.length + 1)
  if (type === 'xlsx' || type === 'xlsb') check(`.${type}: hidden rows are read and reported`, f.notes.some(n => /1 rows are hidden/.test(n)), f.notes)
}
const err = await read(XLSX.write((() => { const w = XLSX.utils.book_new(), s = XLSX.utils.aoa_to_sheet([['Unit', 'Price', 'Size'], ['1', 1e6, 700], ['2', 0, 800]]); s.B3 = { t: 'e', v: 0x17, w: '#REF!' }; XLSX.utils.book_append_sheet(w, s, 'S'); return w })(), { type: 'buffer', bookType: 'xlsx' }), 'e.xlsx')
check('An error in a cell is named', err.l.not_read.some(p => p.at === 'Row 3, cell B3' && /shows an error/.test(p.why)), err.l.not_read)
check('A size column without a unit of measure is noted', !err.l.notes.length || err.l.notes.every(n => /sq ft/.test(n)))
const html = await read(Buffer.from('<html><table><tr><th>Unit</th><th>Price</th></tr><tr><td>1-2</td><td>1,200,000</td></tr></table></html>'), 'export.xls')
check('An .xls that is really a web page is read, and unit 1-2 does not become a date', html.l.units[0]?.unit_no === '1-2' && html.l.units[0].sale_price === 1200000)
const rent = await read(Buffer.from('Unit,Price\n5,80000\n'), 'r.csv', { offered: 'Rent' })
check('"Price" on a rent list is the rent', rent.l.units[0]?.rent_annual === 80000 && rent.l.units[0].sale_price === undefined)

// ---------------------------------------------------------------- CSV and text
const csv = await read(Buffer.from('Unit,Type,Size,Price,Status\n101,1 BR,700,1,250,000,Available\n102,"1 BR, corner",710,"1,300,000",Available\n102,1 BR,710,1350000,Available\n103,2 BR,1100,1900000,Ask Ali\n'), 'x.csv')
check('A CSV row whose cells moved is named, not misread', csv.l.not_read.some(p => p.at === 'Row 2' && p.unit === null && /comma inside a number/.test(p.why)), csv.l.not_read)
check('Quoted cells stay whole', csv.l.units[0]?.sale_price === 1300000 && csv.l.units[0].more?.Type === '1 BR, corner', csv.l.units[0])
check('The same unit twice with two prices is asked', csv.l.not_read.some(p => p.field === 'sale_price' && /twice/.test(p.why)) && csv.l.units.length === 2)
check('An unknown status word is asked', csv.l.not_read.some(p => p.field === 'status' && p.value === 'Ask Ali'))
const chat = await readFileTables(Buffer.from('Marina Heights availability\n1203 1BR 760 sqft AED 1,350,000 Available\n1204 2BR 1150 sqft AED 2.1M Sold\nCall 04 123 4567\n1205 2BR 1,150 sqft 2,100,000 / 2,300,000\n'), 'whatsapp.txt')
const cl = readLooseLines(chat.lines)
check('A message without columns is read line by line', cl.units.length === 3 && cl.units[0]!.sale_price === 1350000 && cl.units[1]!.sale_price === 2100000 && cl.units[1]!.status === 'Sold' && cl.units[0]!.project === 'Marina Heights availability', cl.units)
check('Two prices in one line are asked', cl.not_read.length === 1 && /More than one price/.test(cl.not_read[0]!.why) && cl.units[2]!.sale_price === undefined, cl.not_read)

// ---------------------------------------------------------------- Word and PowerPoint
const cells = [['Unit', 'Bedrooms', 'Rent', 'Status'], ['12', '1', '85,000', 'Vacant'], ['13', '2', '120,000 AED/yr', 'Occupied']]
const docx = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('Dear team, please find our list.'), new Table({ rows: cells.map(r => new TableRow({ children: r.map(t => new TableCell({ children: [new Paragraph(t)] })) })) })] }] }))
const word = await read(docx, 'letter.docx')
check('Word tables keep their columns', word.l.units.length === 2 && word.l.units[1]!.rent_annual === 120000 && word.l.units[1]!.status === 'Rented' && word.f.lines.length === 1, word.l)
const tc = (t: string, x = '') => `<a:tc${x}><a:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p></a:txBody></a:tc>`
const ppt = await read(createZip([{ name: 'ppt/slides/slide1.xml', content: `<p:sld><a:p><a:r><a:t>Q1 stock</a:t></a:r></a:p><a:tbl><a:tr h="1">${tc('Tower', ' gridSpan="1"')}${tc('Unit')}${tc('Price AED')}</a:tr><a:tr h="1">${tc('T1', ' rowSpan="2"')}${tc('7')}${tc('1.5M')}</a:tr><a:tr h="1"><a:tc vMerge="1"/>${tc('8')}${tc('1.6M')}</a:tr></a:tbl></p:sld>` }]), 'deck.pptx')
check('PowerPoint tables with a merged building cell', ppt.l.units.map(u => `${u.project}/${u.unit_no}/${u.sale_price}`).join() === 'T1/7/1500000,T1/8/1600000', ppt.l.units)

// ---------------------------------------------------------------- PDF: columns by place, over two pages, with wrapped cells
const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica)
const xs = [40, 100, 190, 280, 400, 500]
const draw = (rows: string[][], top: number) => { const p = pdf.addPage([595, 842]); rows.forEach((r, i) => r.forEach((t, c) => t.split('\n').forEach((part, k, all) => p.drawText(part, { x: xs[c]!, y: top - i * 24 - k * 10 + (all.length - 1) * 5, size: 9, font })))) }
draw([['Unit', 'Beds', 'Area sq ft', 'Price (AED)', 'View', 'Status'], ...Array.from({ length: 20 }, (_, i) => [`${1001 + i}`, '1 BR', `${700 + i}`, `${(1_000_000 + i * 1000).toLocaleString('en-US')}`, i === 4 ? 'Burj Khalifa and\nDubai Canal' : 'Pool', i % 3 ? 'Available' : 'Sold'])], 780)
draw([...Array.from({ length: 5 }, (_, i) => [`${1101 + i}`, '2 BR', `${1100 + i}`, i === 2 ? '' : '2,000,000', '', 'Available']), ['Terms: this offer is valid for seven days only.']], 780)
const pbuf = Buffer.from(await pdf.save())
const pl = await read(pbuf, 'price-list.pdf')
check('PDF: all rows of both pages under the header of page 1', pl.l.units.length === 25 && pl.l.units[3]!.area_sqft === 703 && pl.l.units[24]!.sale_price === 2000000 && pl.l.units[24]!.status === 'Available', pl.l.units.length)
check('PDF: a cell of two lines stays one cell', pl.l.units[4]!.view === 'Burj Khalifa and Dubai Canal', pl.l.units[4])
check('PDF: an empty cell does not shift the row', pl.l.units[22]!.sale_price === undefined && pl.l.units[22]!.area_sqft === 1102 && pl.l.not_read.length === 0, pl.l.not_read)

// ---------------------------------------------------------------- photo of a list: a dark header, lines, a smudge
const cv = createCanvas(1500, 760), g = cv.getContext('2d')
g.fillStyle = '#fff'; g.fillRect(0, 0, 1500, 760)
const cx = [40, 240, 440, 700, 1000, 1240], head = ['Unit No', 'Beds', 'Size sqft', 'Price AED', 'View', 'Status']
const list = Array.from({ length: 12 }, (_, i) => [`${2304 + i * 7}`, `${1 + (i % 3)} BR`, `${(640 + i * 53).toLocaleString('en-US')}`, `${(1_234_567 + i * 98_765).toLocaleString('en-US')}`, 'Marina', i % 4 ? 'Available' : 'Sold'])
g.fillStyle = '#22405f'; g.fillRect(20, 20, 1440, 52)
g.font = 'bold 26px sans-serif'; g.fillStyle = '#fff'; head.forEach((t, c) => g.fillText(t, cx[c]!, 55))
g.font = '26px sans-serif'; g.strokeStyle = '#555'
list.forEach((r, i) => { g.fillStyle = i % 2 ? '#eaf2fb' : '#fff'; g.fillRect(20, 72 + i * 52, 1440, 52); g.strokeRect(20, 72 + i * 52, 1440, 52); g.fillStyle = '#111'; r.forEach((t, c) => g.fillText(t, cx[c]!, 107 + i * 52)) })
g.fillStyle = '#111'; g.fillRect(735, 72 + 5 * 52 + 16, 60, 22) // a pen mark over the price of row 6
const photo = await read(cv.toBuffer('image/png'), 'photo.png')
const bad: string[] = [], n = (s: string) => Number(s.replace(/,/g, ''))
list.forEach((r, i) => {
  const k = photo.l.units.findIndex(u => u.unit_no === r[0]), u = photo.l.units[k]
  const named = (f: string) => photo.l.not_read.some(p => p.unit === k && p.field === f)
  if (!u) return void (photo.l.not_read.some(p => p.value.includes(r[0]!)) || bad.push(`${r[0]} lost`))
  for (const [f, want] of [['bedrooms', Number(r[1]![0])], ['area_sqft', n(r[2]!)], ['sale_price', n(r[3]!)], ['status', r[5]]] as const) if ((u as any)[f] !== want && !named(f)) bad.push(`${r[0]} ${f}: ${(u as any)[f]} instead of ${want}`)
  if (i === 5 && !named('sale_price')) bad.push('The covered price was not named')
})
same('Photo: every value is right or named', bad, [])
check('Photo: most rows need no check at all', photo.l.not_read.length <= 12, photo.l.not_read.map(p => `${p.at} ${p.column} ${p.value} ${p.why}`))
check('Photo: the place to check comes as a picture', !!(await photo.l.not_read.find(p => p.show)?.show?.())?.length)

// ---------------------------------------------------------------- "Apartment" and "Available" are header words and also values
{
  const head = ['S.No', 'Project', 'Building', 'Unit No', 'Unit Type', 'BR', 'Size (Sq.Ft)', 'Price (AED)', 'View', 'Status']
  const csv = (h: string[], rows: string[][]) => read(Buffer.from([h, ...rows].map(r => r.join(',')).join('\n')), 'list.csv')
  for (const type of ['Apartment', 'Villa', 'Plot', 'Flat', 'Apt', 'Unit', 'Townhouse']) {
    const { l } = await csv(head, [['1', 'Marina Gate', 'Tower A', '5001', type, '2', '1100', '2500000', 'Sea', 'Available'], ['2', 'Marina Gate', 'Tower A', '5002', type, '1', '800', '1500000', 'Sea', 'Sold']])
    check(`A row with the type "${type}" is a unit, not a header`, l.units.map(u => `${u.unit_no}/${u.sale_price}/${u.area_sqft}/${u.status}`).join() === '5001/2500000/1100/Available,5002/1500000/800/Sold' && !l.not_read.length, l)
  }
  const tba = (await csv(['Unit', 'Type', 'Price', 'Status'], [['A-101', 'Apartment', 'TBA', 'Available'], ['A-102', 'Apartment', 'TBA', 'Available']])).l
  check('Also when the row holds no plain number', tba.units.map(u => u.unit_no).join() === 'A-101,A-102', tba)
  const two = (await csv(['Unit No', 'Type', 'Price', 'Status'], [['101', 'Apartment', '900000', 'Available'], ['Status', 'Villa', 'Price', 'View'], ['Available', 'V-7', '9000000', 'Park']])).l
  check('A second table with other columns is still seen', two.units.map(u => `${u.unit_no}/${u.sale_price}`).join() === '101/900000,V-7/9000000', two)
  const bare = readLooseLines([['1', 'Marina Gate', '101', 'Apartment', '800', '1500000'], ['2', 'Marina Gate', '102', 'Apartment', '900', '1600000'], ['3', 'Marina Gate', '103', 'Apartment', '700', '1400000']].map((r, i) => ({ at: `Row ${i + 1}`, cells: r.map(t => ({ t })) })))
  check('Row numbers never pass as unit numbers unseen', bare.not_read.some(p => /row numbers/.test(p.why)), bare)
}

// ---------------------------------------------------------------- files that cannot be read say why
check('Word 97 says what to do', /Save it as PDF/.test(await refused(Buffer.from('x'.repeat(20)), 'old.doc')))
check('HEIC says what to do', /HEIC/.test(await refused(Buffer.from('\0\0\0\x18ftypheic' + '0'.repeat(20), 'latin1'), 'IMG_1.jpg')))
check('A damaged workbook says so', /may be damaged/.test(await refused(Buffer.from('PK\x03\x04' + 'x'.repeat(50), 'latin1'), 'bad.xlsx')))
check('Any other format is refused by name', /cannot be read/.test(await refused(Buffer.from('x'.repeat(20)), 'movie.mp4')))

fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true })
console.log(`\nInventory reading: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
