/**
 * DLD transactions import.
 *
 * Reads the transaction and rent (Ejari) files that the Dubai Land Department publishes as open data
 * (dubailand.gov.ae → Open Data, and the Dubai Pulse "dld_transactions-open" / "dld_rent_contracts-open" datasets),
 * as CSV or Excel. Column names differ between those downloads (e.g. "Transaction Number" vs "transaction_id" vs the
 * raw field names the DLD page exports, such as TRANSACTION_NUMBER, AREA_EN and TRANS_VALUE), so columns are matched by alias, and the user can point any required column at the
 * right header when the file uses a name we do not know. Nothing is invented: rows that cannot be read are rejected
 * with the reason, and a transaction already in the OS (same DLD number) is skipped, so re-importing a file is safe.
 */
import readXlsxFile from 'read-excel-file/node'
import { getDef, audit, createRecord } from '../engine'
import { q, tx } from '../db'
import { HttpError, nowIso, toCents } from '../util'
import type { Ctx } from '../engine'
import { UAE_COMMUNITIES } from '../../shared/uae-catalog/communities'

/** DLD only registers Dubai transactions, so only Dubai areas are candidates. */
const DUBAI_AREAS = UAE_COMMUNITIES.filter(c => c.emirate === 'Dubai')

export const SQM_TO_SQFT = 10.7639

/** Canonical fields and the column names DLD and Dubai Pulse use for them (compared case- and punctuation-insensitively). */
export const DLD_COLUMNS = {
  ref: ['Transaction Number', 'transaction_id', 'Transaction ID', 'trans_id', 'Ejari Contract Number', 'contract_id', 'Contract Number', 'ejari_contract_number'],
  date: ['Transaction Date', 'instance_date', 'Date', 'Registration Date', 'contract_reg_date', 'reg_date'],
  group: ['Transaction Type', 'trans_group_en', 'trans_group', 'Transaction Group', 'GROUP_EN'],
  procedure: ['Transaction sub type', 'Transaction Sub Type', 'procedure_name_en', 'Procedure', 'Procedure Name', 'PROCEDURE_EN'],
  reg_type: ['Registration type', 'reg_type_en', 'Registration', 'is_offplan_en', 'Is Offplan'],
  freehold: ['Is Free Hold?', 'Is Free Hold', 'is_free_hold_en', 'Freehold'],
  usage: ['Usage', 'property_usage_en', 'Property Usage', 'USAGE_EN'],
  area: ['Area', 'area_name_en', 'Area Name', 'Community', 'AREA_EN'],
  property_type: ['Property Type', 'property_type_en', 'ejari_property_type_en', 'PROP_TYPE_EN'],
  property_sub_type: ['Property Sub Type', 'property_sub_type_en', 'ejari_property_sub_type_en', 'PROP_SB_TYPE_EN'],
  amount: ['Amount', 'actual_worth', 'Transaction Value', 'Value', 'Contract Amount', 'contract_amount', 'Price', 'TRANS_VALUE'],
  annual_rent: ['Annual Amount', 'annual_amount', 'rent_value', 'Annual Rent'],
  size_sqm: ['Transaction Size (sq.m)', 'procedure_area', 'Property Size (sq.m)', 'actual_area', 'Size (sq.m)', 'Area (sq.m)'],
  size_sqft: ['Size (sq.ft)', 'Size (sqft)', 'area_sqft', 'Area (sq.ft)'],
  rooms: ['Room(s)', 'rooms_en', 'Rooms', 'Number of Rooms', 'Bedrooms'],
  parking: ['Parking', 'has_parking'],
  metro: ['Nearest Metro', 'nearest_metro_en'],
  mall: ['Nearest Mall', 'nearest_mall_en'],
  landmark: ['Nearest Landmark', 'nearest_landmark_en'],
  master_project: ['Master Project', 'master_project_en'],
  project: ['Project', 'project_name_en', 'Project Name', 'PROJECT_EN'],
  building: ['Building', 'building_name_en', 'Building Name'],
  start_date: ['Start Date', 'contract_start_date'],
  end_date: ['End Date', 'contract_end_date'],
} as const

export type DldField = keyof typeof DLD_COLUMNS
export type DldMapping = Partial<Record<DldField, number>>
/** Without these a row cannot be stored. A ref is required so a re-import never duplicates a transaction. */
export const DLD_REQUIRED: DldField[] = ['ref', 'date', 'area', 'amount']
export const DLD_FIELD_LABELS: Record<DldField, string> = {
  ref: 'DLD transaction / contract number', date: 'Date', group: 'Transaction type', procedure: 'Procedure (sub type)',
  reg_type: 'Off-plan or ready', freehold: 'Freehold', usage: 'Usage', area: 'Area', property_type: 'Property type',
  property_sub_type: 'Property sub type', amount: 'Amount (AED)', annual_rent: 'Annual rent (AED)', size_sqm: 'Size (sq m)',
  size_sqft: 'Size (sq ft)', rooms: 'Rooms', parking: 'Parking', metro: 'Nearest metro', mall: 'Nearest mall',
  landmark: 'Nearest landmark', master_project: 'Master project', project: 'Project', building: 'Building',
  start_date: 'Lease start', end_date: 'Lease end',
}

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** Match header cells to canonical fields. An explicit user mapping (header index per field) wins. */
export function detectColumns(headers: string[], override: DldMapping = {}): DldMapping {
  const keys = headers.map(norm)
  const map: DldMapping = {}
  for (const field of Object.keys(DLD_COLUMNS) as DldField[]) {
    for (const alias of DLD_COLUMNS[field]) {
      const i = keys.indexOf(norm(alias))
      if (i >= 0 && !Object.values(map).includes(i)) { map[field] = i; break }
    }
  }
  for (const [field, idx] of Object.entries(override)) {
    if (idx === undefined || idx === null || Number(idx) < 0) delete map[field as DldField]
    else if (Number(idx) < headers.length) map[field as DldField] = Number(idx)
  }
  return map
}

/** RFC 4180 CSV: quoted fields, doubled quotes, commas/newlines inside quotes, BOM, CRLF, and ; or tab delimiters. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const firstLine = src.slice(0, src.search(/\r?\n/) >>> 0 || src.length)
  const delim = [',', ';', '\t'].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ',')
  const rows: string[][] = []
  let row: string[] = [], cell = '', inQ = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQ) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++ } else inQ = false }
      else cell += ch
    } else if (ch === '"' && cell === '') inQ = true
    else if (ch === delim) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some(c => c.trim() !== '')) rows.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some(c => c.trim() !== '')) rows.push(row)
  return rows
}

/** Read a CSV or Excel upload into rows of cells (first row = headers). */
export async function readDldFile(buf: Buffer, fileName: string): Promise<string[][]> {
  const isXlsx = buf.subarray(0, 2).toString('latin1') === 'PK' || /\.xlsx$/i.test(fileName)
  if (isXlsx) {
    const sheets: any = await readXlsxFile(buf)
    const rows: any[][] = Array.isArray(sheets?.[0]?.data) ? sheets[0].data : (Array.isArray(sheets) ? sheets : [])
    return rows.map(r => r.map(c => (c instanceof Date ? c.toISOString().slice(0, 10) : c === null || c === undefined ? '' : String(c))))
  }
  if (/\.xls$/i.test(fileName)) throw new HttpError(400, 'Old Excel (.xls) files are not supported. Save the file as .xlsx or CSV and upload it again.')
  return parseCsv(buf.toString('utf8'))
}

/** Registration dates cannot lie ahead; the end of a lease or permit can (`future`).
 * Dates as DLD writes them: 2025-01-15, 2025-01-15 10:22:01, 15-01-2025, 15/01/2025, 01/15/2025 (when the day is > 12), or an Excel serial. */
export function parseDldDate(raw: string, future = false): string | null {
  const s = String(raw ?? '').trim()
  if (!s) return null
  let y: number, m: number, d: number
  let mt = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (mt) { y = +mt[1]; m = +mt[2]; d = +mt[3] }
  else if ((mt = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/))) {
    const a = +mt[1], b = +mt[2]; y = +mt[3]
    if (b > 12 && a <= 12) { m = a; d = b } else { d = a; m = b }
  } else if (/^\d{5}(\.\d+)?$/.test(s)) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000)
    y = dt.getUTCFullYear(); m = dt.getUTCMonth() + 1; d = dt.getUTCDate()
  } else return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  if (y < 1990 || dt.getTime() > Date.now() + (future ? 100 * 365 : 2) * 86400000) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** "1,250,000", "AED 1250000.00", "1 250 000" → 1250000. Empty / non-numeric → null. */
export function parseNumber(raw: unknown): number | null {
  const s = String(raw ?? '').replace(/aed|sq\.?\s*(ft|m)/gi, '').replace(/[\s,]/g, '').trim()
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null
  return Number(s)
}

function propertyType(type: string, sub: string, rooms: string): string {
  const t = `${sub} ${type}`.toLowerCase()
  if (/hotel\s*apart/.test(t)) return 'Hotel Apartment'
  if (/penthouse/.test(t)) return 'Penthouse'
  if (/town\s*house/.test(t)) return 'Townhouse'
  if (/villa/.test(t)) return 'Villa'
  if (/office|shop|retail|commercial|warehouse|hotel|clinic|showroom|restaurant/.test(t)) return 'Commercial / Office'
  if (/land/.test(t)) return 'Land Plot'
  if (/building/.test(t)) return 'Building'
  if (/studio/.test(`${t} ${rooms.toLowerCase()}`)) return 'Studio'
  if (/flat|unit|apartment|residential/.test(t)) return 'Apartment'
  return 'Other'
}

/** Longest Market Pulse area whose name appears in the given text. */
function areaByName(text: string): string | null {
  const t = norm(text)
  if (t.length < 3) return null
  let best: { code: string; len: number } | null = null
  for (const a of DUBAI_AREAS) {
    const names = [a.name, a.name.replace(/\s*\(.*\)\s*/g, '')]
    for (const n of names) {
      const k = norm(n)
      if (k.length >= 3 && (t === k || t.includes(k)) && (!best || k.length > best.len)) best = { code: a.code, len: k.length }
    }
  }
  return best?.code ?? null
}

/** DLD's official area names for places better known by their project name. Only names we are sure of. */
const DLD_AREA_ALIASES: Record<string, string> = {
  marsadubai: 'MARINA', burjkhalifa: 'DOWNTOWN', albarshasouthfourth: 'JVC', althanyahfifth: 'JLT',
  hadaeqsheikhmohammedbinrashid: 'DHILLS', alkhairanfirst: 'CREEK', madinatalmataar: 'DSOUTH', alhebiahfourth: 'DAMACH',
  jabalalifirst: 'FURJAN', almerkadh: 'SOBHAH', naddhessa: 'DSO', aljadaf: 'ALJADDAF', palmjumeirah: 'PALM', businessbay: 'BBAY',
}

export function marketAreaCode(area: string, masterProject: string, project: string): string | null {
  return areaByName(project) ?? areaByName(masterProject) ?? DLD_AREA_ALIASES[norm(area)] ?? areaByName(area)
}

export interface DldRow {
  dld_ref: string; txn_date: string; area_name: string; community_code: string | null
  department_division: string; procedure_type: string; dld_procedure: string; registration_type: string | null
  property_type: string; usage: string | null; is_freehold: string | null; master_project: string | null
  building_or_project: string; bedrooms: string | null; area_sqft: number; transacted_value_aed: number
  price_per_sqft_aed: number | null; annual_rent_aed: number | null; contract_start: string | null; contract_end: string | null
  buyer_finance_mode: string; nearest_metro: string | null; nearest_landmark: string | null; nearest_mall: string | null; parking: string | null
}
export interface DldIssue { row: number; reason: string }

/** Turn one file row into a transaction, or explain why it cannot be stored. */
export function mapDldRow(cells: string[], map: DldMapping, isRentFile: boolean): DldRow | { reason: string } {
  const get = (f: DldField) => (map[f] === undefined ? '' : String(cells[map[f]!] ?? '').trim())
  const ref = get('ref')
  if (!ref) return { reason: 'No DLD transaction number' }
  const date = parseDldDate(get('date'))
  if (!date) return { reason: `Date "${get('date') || '(empty)'}" is not a valid date` }
  const area = get('area')
  if (!area) return { reason: 'No area' }
  const amount = parseNumber(get('amount'))
  if (amount === null || amount <= 0) return { reason: `Amount "${get('amount') || '(empty)'}" is not a positive number` }
  const sqft = parseNumber(get('size_sqft')) ?? ((parseNumber(get('size_sqm')) ?? 0) * SQM_TO_SQFT)
  const group = get('group').toLowerCase(), proc = get('procedure'), procL = proc.toLowerCase(), reg = get('reg_type').toLowerCase()
  const isLease = isRentFile || /lease|ejari|rent/.test(`${group} ${procL}`)
  const isMortgage = !isLease && /mortgage/.test(`${group} ${procL}`)
  const isGift = !isLease && !isMortgage && /gift|grant/.test(`${group} ${procL}`)
  const isOffPlan = /off\s*-?\s*plan|^1$|true|yes/.test(reg) || /pre\s*-?\s*reg|oqood/.test(procL)
  const isSale = !isLease && !isMortgage && !isGift && (/sale|sell|transfer/.test(`${group} ${procL}`) || !group)
  const procedure_type = isLease ? 'Ejari Lease Registration' : isMortgage ? 'Mortgage Registration' : isGift ? 'Gift / Grant'
    : isSale ? (isOffPlan ? 'Off-Plan Sale (Oqood)' : 'Secondary Ready Sale (Title Deed)') : 'Other DLD Procedure'
  const rooms = get('rooms')
  const master = get('master_project'), project = get('project') || get('building')
  const annualRent = parseNumber(get('annual_rent'))
  return {
    dld_ref: ref,
    txn_date: date,
    area_name: area,
    community_code: marketAreaCode(area, master, project),
    department_division: isLease ? 'Leasing' : isOffPlan ? 'Sales of Off-Plan Projects' : 'Secondary Projects',
    procedure_type,
    dld_procedure: proc || get('group') || (isLease ? 'Ejari registration' : ''),
    registration_type: reg ? (isOffPlan ? 'Off-Plan' : 'Ready') : null,
    property_type: propertyType(get('property_type'), get('property_sub_type'), rooms),
    usage: get('usage') || null,
    is_freehold: /^(yes|free\s*hold|true|1)$/i.test(get('freehold')) ? 'Yes' : get('freehold') ? 'No' : null,
    master_project: master || null,
    building_or_project: project || master || area,
    bedrooms: rooms || null,
    area_sqft: Math.round(sqft * 100) / 100,
    transacted_value_aed: amount,
    price_per_sqft_aed: sqft > 0 && !isLease && !isMortgage ? Math.round((amount / sqft) * 100) / 100 : null,
    annual_rent_aed: isLease ? (annualRent ?? amount) : null,
    contract_start: isLease ? parseDldDate(get('start_date'), true) : null,
    contract_end: isLease ? parseDldDate(get('end_date'), true) : null,
    buyer_finance_mode: isMortgage ? 'Mortgaged' : 'Not stated',
    nearest_metro: get('metro') || null,
    nearest_landmark: get('landmark') || null,
    nearest_mall: get('mall') || null,
    parking: get('parking') || null,
  }
}

export interface DldAnalysis {
  headers: string[]
  mapping: DldMapping
  missing: DldField[]
  format: string
  isRentFile: boolean
  rows_total: number
  valid: DldRow[]
  issues: DldIssue[]
  duplicates_in_file: number
  already_imported: number
  date_from: string | null
  date_to: string | null
}

export const MAX_DLD_ROWS = 200_000

/** Read and check a file without saving anything (used for the preview and again for the import). */
export function analyseDld(rows: string[][], override: DldMapping = {}): DldAnalysis {
  if (rows.length < 2) throw new HttpError(400, 'The file has no data rows. Download the transactions from the DLD open-data page and upload that file.')
  const headers = rows[0]!.map(h => String(h ?? '').trim())
  const body = rows.slice(1)
  if (body.length > MAX_DLD_ROWS) throw new HttpError(400, `The file has ${body.length.toLocaleString('en-US')} rows. Import at most ${MAX_DLD_ROWS.toLocaleString('en-US')} at a time (choose a shorter date range on the DLD page).`)
  const mapping = detectColumns(headers, override)
  const missing = DLD_REQUIRED.filter(f => mapping[f] === undefined)
  const keys = headers.map(norm)
  const isRentFile = keys.some(k => k.includes('ejari') || k === 'annualamount' || k === 'contractamount') && mapping.group === undefined
  const format = keys.includes('transactionid') || keys.includes('instancedate') ? 'Dubai Pulse open data'
    : keys.includes('transactionnumber') ? 'DLD website (transactions)'
    : isRentFile ? 'DLD rents (Ejari)' : 'Other / custom columns'
  const valid: DldRow[] = [], issues: DldIssue[] = []
  let duplicates_in_file = 0
  if (!missing.length) {
    const seen = new Set<string>()
    body.forEach((cells, i) => {
      const r = mapDldRow(cells, mapping, isRentFile)
      if ('reason' in r) { issues.push({ row: i + 2, reason: r.reason }); return }
      if (seen.has(r.dld_ref)) { duplicates_in_file++; return }
      seen.add(r.dld_ref)
      valid.push(r)
    })
  }
  const existing = existingRefs(valid.map(v => v.dld_ref))
  const dates = valid.map(v => v.txn_date).sort()
  return {
    headers, mapping, missing, format, isRentFile, rows_total: body.length, valid, issues, duplicates_in_file,
    already_imported: existing.size, date_from: dates[0] ?? null, date_to: dates[dates.length - 1] ?? null,
  }
}

function existingRefs(refs: string[]): Set<string> {
  const found = new Set<string>()
  for (let i = 0; i < refs.length; i += 500) {
    const chunk = refs.slice(i, i + 500)
    if (!chunk.length) continue
    for (const r of q.all<{ dld_ref: string }>(`SELECT dld_ref FROM dld_market_transactions WHERE deleted_at IS NULL AND dld_ref IN (${chunk.map(() => '?').join(',')})`, ...chunk)) found.add(r.dld_ref)
  }
  return found
}

const INSERT_COLS = ['dld_txn_no', 'dld_ref', 'txn_date', 'area_name', 'community_code', 'department_division', 'procedure_type', 'dld_procedure',
  'registration_type', 'property_type', 'usage', 'is_freehold', 'master_project', 'building_or_project', 'bedrooms', 'area_sqft',
  'transacted_value_aed', 'price_per_sqft_aed', 'annual_rent_aed', 'contract_start', 'contract_end', 'buyer_finance_mode',
  'nearest_metro', 'nearest_landmark', 'nearest_mall', 'parking', 'source_repo', 'import_batch_no', 'version', 'created_at', 'updated_at', 'created_by', 'updated_by']

/** Save the valid, new rows of an analysed file as one import that can be undone. */
export function commitDldImport(a: DldAnalysis, fileName: string, ctx: Ctx) {
  if (a.missing.length) throw new HttpError(400, `Choose which column holds: ${a.missing.map(f => DLD_FIELD_LABELS[f]).join(', ')}.`)
  const batch = createRecord(getDef('dld_import_batches'), {
    file_name: fileName.slice(0, 200), file_format: a.format, status: 'Imported', rows_total: a.rows_total,
    rows_added: 0, rows_duplicate: 0, rows_rejected: a.issues.length, date_from: a.date_from, date_to: a.date_to,
    imported_by_name: ctx.user?.name ?? 'System', issues_json: JSON.stringify(a.issues.slice(0, 500)),
  }, { ...ctx, system: true })
  const now = nowIso()
  const source = `DLD open data · ${a.format}`
  let added = 0
  tx(() => {
    const existing = existingRefs(a.valid.map(v => v.dld_ref))
    const sql = `INSERT INTO dld_market_transactions(${INSERT_COLS.join(',')}) VALUES (${INSERT_COLS.map(() => '?').join(',')})`
    for (const r of a.valid) {
      if (existing.has(r.dld_ref)) continue
      q.run(sql, `DLD-${r.dld_ref}`.slice(0, 80), r.dld_ref, r.txn_date, r.area_name, r.community_code, r.department_division, r.procedure_type,
        r.dld_procedure, r.registration_type, r.property_type, r.usage, r.is_freehold, r.master_project, r.building_or_project, r.bedrooms,
        r.area_sqft, toCents(r.transacted_value_aed), r.price_per_sqft_aed === null ? null : toCents(r.price_per_sqft_aed),
        r.annual_rent_aed === null ? null : toCents(r.annual_rent_aed), r.contract_start, r.contract_end, r.buyer_finance_mode,
        r.nearest_metro, r.nearest_landmark, r.nearest_mall, r.parking, source, batch.batch_no, 1, now, now, ctx.user?.id ?? null, ctx.user?.id ?? null)
      added++
    }
    const dup = a.valid.length - added + a.duplicates_in_file
    q.run(`UPDATE dld_import_batches SET rows_added = ?, rows_duplicate = ?, updated_at = ? WHERE id = ?`, added, dup, now, batch.id)
    audit(ctx, getDef('dld_import_batches'), batch.id, 'import', { file: fileName, added, already_imported: dup, rejected: a.issues.length }, `${batch.batch_no} · ${fileName}`)
  })
  return { ...q.get<any>(`SELECT * FROM dld_import_batches WHERE id = ?`, batch.id), rows_added: added }
}

/** Remove the rows one import added (soft delete, so they stay recoverable in the database). */
export function undoDldImport(batchId: number, ctx: Ctx) {
  const b = q.get<any>(`SELECT * FROM dld_import_batches WHERE id = ? AND deleted_at IS NULL`, batchId)
  if (!b) throw new HttpError(404, 'Import not found')
  if (b.status === 'Undone') throw new HttpError(400, 'This import has already been undone')
  const now = nowIso()
  let removed = 0
  tx(() => {
    removed = q.run(`UPDATE dld_market_transactions SET deleted_at = ?, updated_at = ?, updated_by = ? WHERE import_batch_no = ? AND deleted_at IS NULL`, now, now, ctx.user?.id ?? null, b.batch_no).changes ?? 0
    q.run(`UPDATE dld_import_batches SET status = 'Undone', updated_at = ? WHERE id = ?`, now, batchId)
    audit(ctx, getDef('dld_import_batches'), batchId, 'undo', { removed }, `${b.batch_no} · ${b.file_name}`)
  })
  return { ok: true, removed }
}

/**
 * Before this importer existed, a daily job inserted the same six sample transactions (and a sample news item) every
 * morning, labelled as DLD open data. Those rows are not real market data: hide them (soft delete, recoverable).
 */
export function retireSampleDldRows(): number {
  const now = nowIso()
  const tx1 = q.run(`UPDATE dld_market_transactions SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL AND (dld_ref IS NULL OR dld_ref = '') AND source_repo = 'Dubai Pulse / DLD Open Data GitHub Sync' AND building_or_project IN ('Como Residences','Address Residences Opera','Park Gate Villas','Binghatti Royale','South Bay Phase 4','Address Grand Creek')`, now, now).changes ?? 0
  q.run(`UPDATE real_estate_news SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL AND source_name = 'Dubai Land Department / SWK Research Desk' AND headline LIKE 'DLD Daily Pulse (%'`, now, now)
  return tx1
}
