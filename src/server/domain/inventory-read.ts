/**
 * Rows of an inventory list into units. Nothing is dropped in silence: every line of the file ends up as a unit, as a
 * line that is named as not read, or as a line that is named as "not a unit" (heading, total, note). A cell that is not
 * exactly one clear value is named with its place, its text and the reason; it is never guessed.
 */

export const UNIT_STATUSES = ['Available', 'Reserved', 'Under Offer', 'Sold', 'Rented', 'Under Maintenance', 'Blocked'] as const
const UNIT_TYPES = ['Residential', 'Commercial', 'Retail', 'Office', 'Industrial', 'Warehouse', 'Showroom', 'Land', 'Parking', 'Storage']

export interface ImportUnit {
  unit_no: string
  project?: string
  bedrooms?: number | null
  unit_type?: string
  area_sqft?: number | null
  sale_price?: number | null
  rent_annual?: number | null
  service_charge_annual?: number | null
  status?: string
  floor_no?: number | null
  view?: string
}
/** `at` is the place in the file; `more` holds every other column of the row, word for word. */
export interface ReadUnit extends ImportUnit { at: string; more?: Record<string, string> }
/** `unit` is the index in the unit list, or null when the whole line could not be read. */
export interface NotRead { at: string; unit: number | null; unit_no?: string; field?: Field; column: string; value: string; why: string; /** The place in the photo, as a small picture. */ pic?: string; show?: Cell['show'] }
export interface LeftOut { at: string; text: string; why: string }
export interface ReadList {
  units: ReadUnit[]
  not_read: NotRead[]
  left_out: LeftOut[]
  columns: { name: string; as: string }[]
  notes: string[]
  lines_total: number
}

/** One cell: its text, the exact number when the file stores one, and how sure a scan is of it (0 to 100). */
export interface Cell { t: string; n?: number; sure?: number; /** What a second look at the scan read, when it differs. */ other?: string; /** Repeated from a merged cell. */ fill?: boolean; /** Spreadsheet address, as F12. */ ref?: string; /** Cuts this cell out of the photo. */ show?: () => Promise<Buffer> }
export interface Line { at: string; cells: Cell[]; /** Why the cells of this line cannot be trusted. */ bad?: string }
export interface Table { name: string; lines: Line[] }

export type Field = Exclude<keyof ImportUnit, 'project'> | 'project' | 'building'
type Kind = Field | 'area_sqm' | 'rent_month'

const ARABIC = '٠١٢٣٤٥٦٧٨٩'
/** Arabic digits to 0-9, odd spaces to normal ones. */
export const plain = (s: unknown) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[٠-٩]/g, d => String(ARABIC.indexOf(d))).replace(/[\u00a0\u2000-\u200f\u202f\ufeff]/g, ' ').replace(/[ \t]+/g, ' ').trim()
const norm = (s: string) => plain(s).toLowerCase().replace(/[_\n\r/()[\]:*]+/g, ' ').replace(/[^a-z0-9#.²%\u0600-\u06ff ]+/g, ' ').replace(/\s+/g, ' ').trim()

/** Header words developers and landlords use, with a weight: a specific name (Total Area, Asking Price) beats a general one (Area, Price). */
const HEADERS: [Kind, RegExp, number][] = [
  ['unit_no', /^((unit|apt|apartment|flat|villa|plot|office|shop|property|door|room) ?(no|nos|num|number|#|ref|id|code|name)|رقم الوحدة|رقم الشقة|الوحدة)\.?$/, 3],
  ['unit_no', /^(unit|units|apt|flat|unit no s)\.?$/, 2],
  ['unit_no', /^(apartment|villa|plot|ref(erence)?( ?no)?)\.?$/, 1],
  ['project', /^((master )?project|development|المشروع)( ?name)?$/, 2],
  ['building', /^(building|tower|bldg|build\.?|cluster|phase|block|residence|المبنى|البناية|البرج)( ?(name|no))?\.?$/, 2],
  ['bedrooms', /^((no\.? of )?(bed ?(room)?s?|br|b r|bhk)|عدد الغرف|غرف النوم|الغرف)\.?( type)?$/, 2],
  ['bedrooms', /^(unit ?type|type|config(uration)?|layout|النوع)$/, 1],
  ['area_sqm', /(sq\.? ?m\b|sqm|\bm2\b|m²|square ?met)/, 2],
  ['area_sqft', /(sq\.? ?f(ee)?t\b|sqft|sq\.f|\bft2\b|ft²|\bsf\b|square ?f)/, 2],
  ['area_sqft', /\b(bua|built ?up|saleable|sellable|suite|size|(total|gross|net|internal|unit) area)\b/, 1.5],
  ['area_sqft', /^(area|المساحة|مساحة)$/, 1],
  ['rent_month', /(month(ly)?.*(rent|lease)|(rent|lease).*month)/, 3],
  ['rent_annual', /\b(rent|rental|lease|yearly|annual)\b|ايجار|إيجار/, 2],
  ['service_charge_annual', /(service ?charges?|^s\.? ?c\.?)( annual| yearly| year| aed)?$/, 3],
  ['sale_price', /\b(asking|selling|sales?|list|current|final|net|offer(ed)?|discounted|unit) ?price/, 3],
  ['sale_price', /(\bprice|\bvalue\b|\baed\b|\bamount\b|سعر)/, 1],
  ['status', /^((unit )?(status|availability|available|state)|الحالة|حالة الوحدة)$/, 2],
  ['floor_no', /^(floor|level|flr|الطابق|الدور)( ?(no|number))?\.?$/, 2],
  ['view', /^(view|views|facing|orientation|aspect|unit view|الاطلالة|الإطلالة)$/, 2],
  ['unit_type', /^(category|usage|use|property ?type|unit ?category)$/, 2],
]
const SERIAL = /^(s\.? ?(no|n|r|l)|sr\.?( ?no)?|sl\.?( ?no)?|serial( ?no)?|no|#|م)\.?$/

interface Hit { kind: Kind; weight: number }
export function headerHit(h: string): Hit | null {
  const n = norm(h)
  if (!n || n.length > 60) return null
  const money = /\b(price|aed|rate|rent|cost|charges?|value)\b/.test(n)
  if (/\bpsf\b|\bper (sq|ft|m\b|m2|m²|met)/.test(n) || (money && /\bsq|\bm2\b|ft2|\bsf\b/.test(n))) return null // a rate, not a size or a price
  if (/\b(balcony|terrace|plot|garage|garden|common|parking|roof)\b.*\b(area|size|sq)|\b(commission|comm|closed|op|original|old|previous|dewa|chiller|deposit|down ?payment|booking|instal\w*|paid|premium|fees?|vat|discount|admin|payment|plan|end|expiry|start|date|contract)\b|%/.test(n)) return null
  if (/\b(name|location)\b/.test(n) && !/^(project|master project|building|tower|bldg|build|cluster|unit)\b/.test(n)) return null
  let best: Hit | null = null
  for (const [kind, re, w] of HEADERS) {
    if (!re.test(n)) continue
    const weight = w + ((kind === 'area_sqft' || kind === 'area_sqm') && /\b(total|saleable|sellable|gross|bua|built)\b/.test(n) ? 1 : 0)
    if (!best || weight > best.weight) best = { kind, weight }
  }
  return best
}

/** Columns of a header row, one per field: the best-weighted header wins; on a tie, the one after the unit column (the unit's own Status, not a lead's). */
function columnsOf(cells: string[]): { map: Map<number, Kind>; weight: number; twins: [string, string][] } | null {
  const hits = cells.map(headerHit)
  const unitCol = hits.reduce((b, h, i) => (h?.kind === 'unit_no' && (b < 0 || h.weight > hits[b]!.weight) ? i : b), -1)
  if (unitCol < 0) return null
  // "Apartment | Available" is also what the row of a unit says: a plain number in it (not a year) makes it a unit.
  if (hits[unitCol]!.weight < 3 && cells.some(t => { const n = exactNumber(t); return n !== null && !(n >= 1990 && n <= 2100) })) return null
  const best = new Map<Kind, number>()
  const twins: [string, string][] = []
  hits.forEach((h, c) => {
    if (!h) return
    const cur = best.get(h.kind)
    if (cur === undefined) return void best.set(h.kind, c)
    const was = hits[cur]!.weight
    const better = h.weight > was || (h.weight === was && cur < unitCol && c > unitCol)
    if (h.weight === was && cur > unitCol && norm(cells[cur]!) !== norm(cells[c]!)) twins.push([cells[cur]!, cells[c]!])
    if (better) best.set(h.kind, c)
  })
  best.set('unit_no', unitCol)
  if (best.has('area_sqft') && best.has('area_sqm')) best.delete(hits[best.get('area_sqft')!]!.weight >= 2 ? 'area_sqm' : 'area_sqft')
  if (best.has('rent_annual') && best.has('rent_month')) best.delete('rent_month')
  if (best.size < 2) return null
  return { map: new Map([...best].map(([k, c]) => [c, k])), weight: [...best.values()].reduce((s, c) => s + hits[c]!.weight, 0), twins }
}
export const isHeader = (cells: string[]) => columnsOf(cells) !== null
export const isUnitHeader = (h: string) => headerHit(h)?.kind === 'unit_no'

// ------------------------------------------------------------------ one cell into one value
interface Value { v?: number | string; /** Not a value of this kind: name it. */ why?: string; /** The cell says more than the value: keep its words too. */ rest?: boolean; status?: string; warn?: string }
const EMPTY = /^(-+|–|—|n\/?a|nil|none|\.+|_+|0|0\.00?)?$/i
const ON_REQUEST = /^(tb[acd]|poa|por|(price )?(up)?on (request|application)|ask( for price)?|call( us)?|to be (advised|announced|confirmed))\.?$/i
const FOREIGN = /\b(usd|us\$|eur|gbp|inr|sar|qar|omr|kwd|bhd|rub|cny)\b|[$€£₹]/i

/** The whole text must be one number: "1,250,000", "AED 1.25M", "850K". Anything else is null. */
export function exactNumber(raw: string): number | null {
  const s = plain(raw).toLowerCase()
  const m = /^(?:aed|dhs?\.?|د\.?إ\.?|درهم)?\s*(\d{1,3}(?:,\d{2,3})*,\d{3}|\d{1,3}(?: \d{3})+|\d+)(\.\d+)?\s*(mn|mln|million|m|k|thousand)?\.?\s*(?:aed|dhs?\.?|د\.?إ\.?|درهم)?\s*(?:\/-|only|net)?$/.exec(s)
  if (!m) return null
  const n = Number(m[1]!.replace(/[, ]/g, '') + (m[2] ?? '')) * (!m[3] ? 1 : m[3].startsWith('k') || m[3].startsWith('t') ? 1e3 : 1e6)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

function amount(c: Cell, header: string, low: number, high: number, what: string): Value {
  const raw = c.t
  if (FOREIGN.test(raw) || FOREIGN.test(header)) return { why: 'The amount is not in AED' }
  if (EMPTY.test(raw)) return {}
  if (ON_REQUEST.test(raw)) return { rest: true }
  const status = /^[a-z /-]+$/i.test(raw) ? statusOf(raw) : undefined
  if (status) return { status }
  const bare = raw.replace(/\s*(\/|per|p\.?)?\s*(yr|year|yearly|annum|annually|p\.?a\.?)\.?$/i, '')
  const month = /\s*(\/|per)?\s*(month|monthly|mth)\.?$/i
  let n = c.n ?? exactNumber(bare.replace(month, ''))
  if (n === null) return { why: mixed(raw) ?? `This is not a clear ${what}` }
  if (/\b(million|mln|mn|in m|aed m)\b/.test(norm(header)) && n < 1000) n *= 1e6
  else if (/\b(thousands?|000s?|in k)\b/.test(norm(header)) && n < 100_000) n *= 1e3
  if (month.test(raw)) n *= 12
  n = Math.round(n * 100) / 100
  return n < low || n > high ? { v: n, warn: `This is unusually ${n < low ? 'low' : 'high'} for a ${what}` } : { v: n }
}
function area(c: Cell, metres: boolean): Value {
  const raw = c.t
  if (EMPTY.test(raw) || ON_REQUEST.test(raw)) return {}
  const m = /^(.*?)\s*(sq\.? ?f(?:ee)?t\.?|sqft\.?|sf|ft2|ft²|sq\.? ?m(?:trs?|eters?|etres?)?\.?|sqm\.?|m2|m²)$/i.exec(plain(raw))
  if (m && /m/i.test(m[2]!)) metres = true
  else if (m) metres = false
  const n = c.n ?? exactNumber(m ? m[1]! : raw)
  if (n === null) return { why: mixed(raw) ?? 'This is not a clear size' }
  const v = metres ? Math.round(n * 10.7639 * 100) / 100 : n
  return v < 100 || v > 200_000 ? { v, warn: `This is unusually ${v < 100 ? 'small' : 'large'} for a size in sq ft` } : { v }
}
const mixed = (raw: string) => (/\d[A-Za-z]\d/.test(raw) ? 'A letter stands between the digits' : (raw.match(/\d[\d,.]*/g) ?? []).length > 1 ? 'More than one number in this cell' : undefined)
/** "Studio", "1 BR", "2BHK", "3 Bed + Maid", "4" into a bedroom count. A word without a count (Penthouse) is kept as it is written. */
export function bedroomsOf(raw: string): Value {
  const s = plain(raw).toLowerCase()
  if (!s || /^(-+|n\/?a)$/.test(s)) return {}
  if (/^(studio|std|st|ستوديو|استوديو)$/.test(s)) return { v: 0 }
  if (/\bstudio\b/.test(s) && !/\d/.test(s)) return { v: 0, rest: true }
  const m = /^(\d{1,2})(?:\.0)?\s*(?:-?\s*(b\/?r|bhk|beds?|bed ?rooms?|b))?\b(.*)$/.exec(s) ?? /^(\d{1,2})(b\/?r|bhk|bed)()$/.exec(s)
  if (m) {
    const rest = m[3]!.trim(), n = Number(m[1])
    if (n > 12 || /^(\.\d|(,|&|\/|-|and\b|or\b|to\b)\s*\d)/.test(rest)) return { why: n > 12 ? 'This is not a clear bedroom count' : 'More than one bedroom count in this cell' }
    return { v: n, rest: rest !== '' }
  }
  const all = [...s.matchAll(/(\d{1,2})\s*-?\s*(b\/?r|bhk|bed)/g)]
  if (all.length === 1) return { v: Number(all[0]![1]), rest: true }
  if (all.length > 1) return { why: 'More than one bedroom count in this cell' }
  if (/b\/?r\b|bhk|bed/.test(s)) return { why: 'This is not a clear bedroom count' }
  return { rest: true }
}
/** The words lists use for a unit's state. An unknown word gives nothing. */
export function statusOf(raw: unknown): (typeof UNIT_STATUSES)[number] | undefined {
  const s = plain(raw).toLowerCase()
  if (!s) return undefined
  if (/\bnot (yet )?(available|for sale|released|for rent)|un ?available|\bblock|^n\/?a$|^no$|غير متاح|not vacant/.test(s)) return 'Blocked'
  if (/not sold|un ?sold/.test(s)) return 'Available'
  if (/\bsold\b|book(ed)?\b|\bspa\b|taken|^s$|^b$|مباع|under contract|closed/.test(s)) return 'Sold'
  if (/\brented\b|\bleased\b|occupied|مؤجر/.test(s)) return 'Rented'
  if (/reserv|\bhold\b|\beoi\b|^r$|^h$|محجوز/.test(s)) return 'Reserved'
  if (/under ?offer|offer (accepted|received)|negotiat/.test(s)) return 'Under Offer'
  if (/mainten|renovat/.test(s)) return 'Under Maintenance'
  if (/^(a|av|avl|avail\.?|open|free|yes|for (sale|rent)|ready)$|\bavailable\b|\bvacant\b|متاح|شاغر/.test(s)) return 'Available'
  return undefined
}
function floorOf(raw: string): Value {
  const s = plain(raw).toLowerCase()
  if (EMPTY.test(s) && s !== '0') return {}
  if (/^(g|gf|ground( floor)?|0)$/.test(s)) return { v: 0 }
  const m = /^(?:floor|level|l|f)?\s*(-?\d{1,3})(?:st|nd|rd|th)?(?:\.0)?\s*(?:floor|level)?$/.exec(s)
  return m ? { v: Number(m[1]) } : { rest: true }
}

export const unitKey = (s: string) => plain(s).toUpperCase().replace(/[\s_]+/g, '').replace(/^(UNIT|APT|FLAT|VILLA|NO\.?)(?=.)/, '')
const LABEL: Record<Kind, string> = {
  unit_no: 'Unit', project: 'Project', building: 'Building', bedrooms: 'Bedrooms', unit_type: 'Use', area_sqft: 'Size (sq ft)', area_sqm: 'Size (sq m, turned into sq ft)',
  sale_price: 'Sale price', rent_annual: 'Rent for a year', rent_month: 'Rent for a year (monthly rent x 12)', service_charge_annual: 'Service charge', status: 'Status', floor_no: 'Floor', view: 'View',
}
/** Below this a scanned word is shown to the person before it counts. */
const SURE = 80

export interface ReadOptions { /** What a column that only says "Price" means. */ offered?: 'Sale' | 'Rent' }

export function readTables(tables: Table[], opts: ReadOptions = {}): ReadList {
  const out: ReadList = { units: [], not_read: [], left_out: [], columns: [], notes: [], lines_total: 0 }
  const seen = new Map<string, number>()
  const note = (s: string) => { if (!out.notes.includes(s)) out.notes.push(s) }

  for (const t of tables) {
    const lines = t.lines.filter(l => l.cells.some(c => c.t.trim()))
    out.lines_total += lines.length
    let cols: { map: Map<number, Kind>; names: string[]; hasStatus: boolean } | null = null
    let title = '', unitCol = -1
    const skip = (l: Line, why: string) => out.left_out.push({ at: l.at, text: textOf(l).slice(0, 300), why })

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]!, texts = l.cells.map(c => c.t)
      // ---- a header row, alone or together with the line under it ("Price" / "(AED)")
      // A number under the unit column is a unit, whatever words stand beside it ("A-101 | Apartment | TBA | Available").
      const isUnit = unitCol >= 0 && /\d/.test(plain(texts[unitCol])) && !texts.some(t => { const h = headerHit(t); return h?.kind === 'unit_no' && h.weight === 3 })
      const own = isUnit ? null : columnsOf(texts)
      const next = isUnit ? undefined : lines[i + 1]
      const under = next && !next.cells.some(c => /\d/.test(c.t.replace(/m2|ft2/gi, ''))) && !columnsOf(next.cells.map(c => c.t)) ? next : null
      const both = under ? Array.from({ length: Math.max(texts.length, under.cells.length) }, (_, c) => [texts[c], under.cells[c]?.t].filter((x, k, a) => x && a.indexOf(x) === k).join(' ')) : null
      const joined = both ? columnsOf(both) : null
      const pick = joined && (!own || joined.map.size > own.map.size || (joined.map.size === own.map.size && joined.weight > own.weight)) ? joined : own
      if (pick) {
        const names = pick === joined ? both! : texts
        dropWrongColumns(pick.map, lines.slice(i + (pick === joined ? 2 : 1)))
        if (opts.offered === 'Rent' && ![...pick.map.values()].some(k => k === 'rent_annual' || k === 'rent_month')) for (const [c, k] of pick.map) if (k === 'sale_price' && headerHit(names[c]!)!.weight < 3) pick.map.set(c, 'rent_annual')
        cols = { map: pick.map, names, hasStatus: [...pick.map.values()].includes('status') }
        unitCol = [...pick.map].find(([, k]) => k === 'unit_no')![0]
        for (const [a, b] of pick.twins) note(`Two columns say nearly the same: "${a}" and "${b}". "${[...pick.map.keys()].includes(texts.indexOf(b)) ? b : a}" is used; the other one is kept in the details of each unit.`)
        for (const [c, k] of pick.map) if (k === 'area_sqft' && headerHit(names[c]!)!.weight < 2) note(`The column "${names[c]}" does not say sq ft or sq m. It was read as sq ft.`)
        names.forEach((n, c) => { if (n.trim() && !out.columns.some(x => x.name === n.trim())) out.columns.push({ name: n.trim(), as: pick.map.has(c) ? LABEL[pick.map.get(c)!] : SERIAL.test(norm(n)) ? 'Row number' : 'Kept in the details' }) })
        skip(l, 'Column names')
        if (pick === joined) { skip(lines[i + 1]!, 'Column names'); i++ }
        continue
      }
      const filled = l.cells.map((c, k) => ({ c, k })).filter(x => x.c.t.trim())
      const own1 = filled.filter(x => !x.c.fill)
      if (!cols) {
        const words = own1.filter(x => /[a-z\u0600-\u06ff]{2}/i.test(x.c.t))
        if (words.length === own1.length && own1.length <= (own1[0]?.c.sure === undefined ? 1 : 3)) title = buildingName(own1.map(x => x.c.t).join(' ')) || title
        skip(l, `Text above the list${t.name ? ` in ${t.name}` : ''}`)
        continue
      }
      // ---- lines without a unit number
      const uc = l.cells[unitCol]
      if (l.bad) { out.not_read.push({ at: l.at, unit: null, unit_no: plain(uc?.t).slice(0, 40), column: 'Row', value: textOf(l).slice(0, 300), why: l.bad }); continue }
      const unitText = plain(uc?.t).slice(0, 60)
      const known = filled.filter(x => cols!.map.has(x.k) && x.k !== unitCol)
      if (/^(grand |sub ?)?total\b|^sum\b|^الإجمالي|^المجموع/i.test(unitText) || (!unitText && filled.some(x => /^(grand |sub ?)?total\b/i.test(plain(x.c.t))))) { skip(l, 'Total'); continue }
      if (!unitText || (own1.length === 1 && (uc!.fill || !/\d/.test(unitText)))) {
        if (own1.length === 1 && /[a-z\u0600-\u06ff]/i.test(own1[0]!.c.t)) {
          const s = plain(own1[0]!.c.t)
          if (s.length <= 80 && !/^[*•-]|[.!]$|\b(subject to|valid|price|note|terms|payment|contact)\b/i.test(s)) { title = buildingName(s) || title; skip(l, 'Heading: used as the building name of the units under it') } else skip(l, 'Text line')
        } else if (!known.length && filled.every(x => SERIAL.test(norm(cols!.names[x.k] ?? '')))) skip(l, 'Empty row')
        else out.not_read.push({ at: l.at, unit: null, column: cols.names[unitCol] || 'Unit', value: textOf(l).slice(0, 300), why: 'This row has no unit number' })
        continue
      }
      if (!/\d/.test(unitText) && !known.some(x => /\d/.test(x.c.t) && ['sale_price', 'rent_annual', 'rent_month', 'area_sqft', 'area_sqm', 'bedrooms'].includes(cols!.map.get(x.k)!) && !/\p{L}{4,}.*\p{L}{3,}/u.test(x.c.t))) { skip(l, 'Text line'); continue }
      if (uc!.fill) { // the second line of a unit whose number is one merged cell
        const u = out.units.at(-1)
        if (u && unitKey(u.unit_no) === unitKey(unitText)) { u.more = { ...u.more, [`More (${l.at})`]: textOf(l).slice(0, 500) }; skip(l, `Second line of unit ${u.unit_no}: kept in its details`); continue }
      }

      // ---- a unit
      const idx = out.units.length
      const u: ReadUnit = { unit_no: unitText.slice(0, 40), at: l.at }
      const more: Record<string, string> = {}
      const problems: NotRead[] = []
      const problem = (field: Field, column: string, value: string, why: string, c?: Cell) => problems.push({ at: c?.ref ? `${l.at}, cell ${c.ref}` : l.at, unit: idx, unit_no: u.unit_no, field, column, value, why, show: c?.show })
      const place: { project?: string; building?: string } = {}
      let priceStatus: string | undefined
      for (const { c, k } of filled) {
        const name = plain(cols.names[k]).slice(0, 80) || `Column ${k + 1}`
        const kind = cols.map.get(k)
        const raw = plain(c.t)
        if (!kind) { if (!SERIAL.test(norm(name))) more[more[name] === undefined ? name : `${name} (${k + 1})`] = raw.slice(0, 500); continue }
        const field: Field = kind === 'area_sqm' ? 'area_sqft' : kind === 'rent_month' ? 'rent_annual' : kind
        let r: Value = {}
        const broken = /^#(ref|n\/a|value|div\/0|name|null|num|spill|calc|getting_data)\b/i.test(raw) ? `The file shows an error in this cell (${raw.slice(0, 20)})` : raw === '#FORMULA' ? 'The file holds a formula here without its result' : raw.includes('\ufffd') ? 'Some letters in this cell are damaged' : ''
        if (broken) r = { why: broken }
        else switch (kind) {
          case 'unit_no':
            if (/\d\s*(,|&|\+|\band\b)\s*[a-z-]*\d/i.test(raw)) r = { warn: 'More than one unit number in this cell' }
            break
          case 'project': case 'building': if (!EMPTY.test(raw)) place[kind] = raw.slice(0, 120); break
          case 'view': if (!EMPTY.test(raw)) r = { v: raw.slice(0, 80), rest: raw.length > 80 }; break
          case 'bedrooms': {
            r = bedroomsOf(raw)
            if (r.v === undefined && !r.why) { const ty = UNIT_TYPES.find(x => norm(raw).includes(x.toLowerCase())) ?? (/\bshop\b/i.test(raw) ? 'Retail' : undefined); if (ty) u.unit_type ??= ty }
            break
          }
          case 'unit_type': { const ty = UNIT_TYPES.find(x => norm(raw).includes(x.toLowerCase())); r = ty ? { v: ty, rest: norm(raw) !== ty.toLowerCase() } : { rest: !EMPTY.test(raw) }; break }
          case 'area_sqft': case 'area_sqm': r = area(c, kind === 'area_sqm'); break
          case 'sale_price': r = amount(c, name, 50_000, 2_000_000_000, 'sale price'); break
          case 'rent_annual': r = amount(c, name, 5_000, 50_000_000, 'rent for a year'); break
          case 'rent_month': { r = amount(c, name, 500, 5_000_000, 'monthly rent'); if (typeof r.v === 'number') r = { ...r, v: Math.round(r.v * 12 * 100) / 100, rest: true }; break }
          case 'service_charge_annual': r = amount(c, name, 1, 10_000_000, 'service charge'); break
          case 'floor_no': r = floorOf(raw); break
          case 'status': {
            const s = statusOf(raw)
            r = s ? { v: s, rest: !/^[\w/ .-]{1,20}$/.test(raw) || /\d/.test(raw) } : /^(-+|–|—|\?)$/.test(raw) ? { why: 'The status is empty' } : { why: 'This status word is not known' }
          }
        }
        if (r.v !== undefined) (u as any)[field] = r.v
        if (r.status) priceStatus = r.status
        if (r.rest) more[name] = raw.slice(0, 500)
        if (r.why) problem(field, name, raw.slice(0, 200), r.why, c)
        else if (r.warn) problem(field, name, raw.slice(0, 200), r.warn, c)
        else if (c.other !== undefined || (c.sure ?? 100) < SURE) problem(field, name, raw.slice(0, 200), c.other ? `The picture is not clear here: it could also read "${c.other}"` : 'The picture is not clear here', c)
      }
      if (priceStatus && (!u.status || u.status === 'Available')) u.status = priceStatus
      if (cols.hasStatus && !u.status && !problems.some(p => p.field === 'status')) problem('status', cols.names[[...cols.map].find(([, k]) => k === 'status')![0]] || 'Status', '', 'The status is empty')
      const where = [place.project, place.building].filter((x, k, a) => x && a.indexOf(x) === k).join(' – ') || title
      if (where) u.project = where.slice(0, 160)
      if (Object.keys(more).length) u.more = more

      // ---- the same unit twice
      const key = `${norm(u.project ?? '')}|${unitKey(u.unit_no)}`
      const was = seen.get(key)
      if (was !== undefined) {
        const first = out.units[was]!
        const differ = (['bedrooms', 'area_sqft', 'sale_price', 'rent_annual', 'status', 'floor_no'] as const).filter(f => first[f] !== undefined && u[f] !== undefined && first[f] !== u[f])
        skip(l, `Unit ${u.unit_no} is already on ${first.at}`)
        for (const f of differ) out.not_read.push({ at: l.at, unit: was, unit_no: first.unit_no, field: f, column: LABEL[f], value: String(u[f]), why: `Unit ${u.unit_no} is on the list twice: ${first.at} says ${first[f]}, ${l.at} says ${u[f]}` })
        for (const [f, v] of Object.entries(u)) if ((first as any)[f] === undefined) (first as any)[f] = v
        continue
      }
      seen.set(key, idx)
      out.units.push(u)
      out.not_read.push(...problems)
    }
  }
  crossCheck(out)
  const lost = out.lines_total - out.units.length - out.left_out.length - out.not_read.filter(p => p.unit === null).length
  if (lost) throw new Error(`Inventory reader: ${lost} lines of the file are not accounted for`)
  return out
}

/** What does not fit the rest of the list is shown to the person: a lost digit stands out against the other rows. */
function crossCheck(out: ReadList) {
  const named = new Set(out.not_read.map(p => `${p.unit}|${p.field}`))
  const ask = (i: number, field: Field, value: unknown, why: string) => { const u = out.units[i]!; if (!named.has(`${i}|${field}`)) out.not_read.push({ at: u.at, unit: i, unit_no: u.unit_no, field, column: LABEL[field], value: String(value), why }) }
  const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!
  // Unit 1102 on floor 11: when that is the rule of the list, a row that breaks it is asked.
  const floors = out.units.flatMap((u, i) => { const m = /(\d+)\d{2}\D*$/.exec(u.unit_no); return m && u.floor_no !== undefined && u.floor_no !== null ? [{ i, fits: Number(m[1]) === u.floor_no, u }] : [] })
  if (floors.length >= 8 && floors.filter(f => f.fits).length >= floors.length * 0.8) for (const f of floors) if (!f.fits) ask(f.i, 'floor_no', f.u.floor_no, `Floor ${f.u.floor_no} does not fit unit ${f.u.unit_no}, while the other rows do`)
  for (const field of ['sale_price', 'rent_annual'] as const) {
    const rate = out.units.flatMap((u, i) => (u[field] && u.area_sqft ? [{ i, r: u[field]! / u.area_sqft, u }] : []))
    if (rate.length < 5) continue
    const m = middle(rate.map(x => x.r))
    for (const x of rate) if (x.r > m * 3 || x.r < m / 3) ask(x.i, field, x.u[field], `AED ${Math.round(x.r).toLocaleString('en-US')} per sq ft is far from the rest of the list (about ${Math.round(m).toLocaleString('en-US')}): check the price and the size`)
  }
}

/** "Marina Gate Tower – Availability 24/12/2026" is about Marina Gate Tower. */
export const buildingName = (s: string) => plain(s)
  .replace(/\b\d{1,2}[-/. ](\d{1,2}|[a-z]{3,9})[-/. ]\d{2,4}\b|\b\d{1,2}(st|nd|rd|th)?,? [a-z]{3,9},? \d{4}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2},? )?\d{4}\b/gi, ' ')
  .replace(/\b((current|daily|weekly|updated|latest|new|live) )?(availability|availabilities|available units|unit availability|inventory|stock|price ?list|sales? offer|units? list|rent roll)( (list|sheet|report|update))?\b|\b(as (of|on|at)|dated?|updated( on)?|project name|project|building|tower name|for sale|for rent)\b *:?/gi, ' ')
  .replace(/\s+/g, ' ').replace(/^[\s:|,–—-]+|[\s:|,–—-]+$/g, '').slice(0, 120)

const textOf = (l: Line) => l.cells.filter(c => !c.fill).map(c => plain(c.t)).filter(Boolean).join(' | ')

/** "Area" can be a place and "Value" a word: a general header counts only when its cells look like numbers. */
function dropWrongColumns(map: Map<number, Kind>, below: Line[]) {
  for (const [c, k] of [...map]) {
    if (!['area_sqft', 'area_sqm', 'sale_price', 'rent_annual', 'rent_month', 'service_charge_annual'].includes(k)) continue
    const vals = below.slice(0, 200).map(l => plain(l.cells[c]?.t)).filter(s => s && !EMPTY.test(s) && !headerHit(s))
    if (vals.length && vals.filter(s => /\d/.test(s) || statusOf(s) || ON_REQUEST.test(s)).length < vals.length / 2) map.delete(c)
  }
}

/** Lines without columns, as in a message: "A-101 1BR 765 sq ft AED 1,250,000 Available". Every number must have a meaning, or it is named. */
export function readLooseLines(lines: Line[], opts: ReadOptions = {}): ReadList {
  const out: ReadList = { units: [], not_read: [], left_out: [], columns: [], notes: [], lines_total: 0 }
  const seen = new Set<string>()
  let title = ''
  for (const l of lines) {
    const text = plain(l.cells.map(c => c.t).join(' '))
    if (!text) continue
    out.lines_total++
    const m = /^(?:[-*•]\s*)?(?:unit|apt|apartment|flat|villa|office|shop)?\s*(?:no\.?|#)?\s*:?\s*([a-z]{0,4}[-/]?\d{1,5}[a-z]?(?:-\d{1,4})?)\b(?!\s*(?:units?|%|years?|months?|minutes?|mins?|km))[\s,:|–-]*(.*)$/i.exec(text)
    let rest = m ? ` ${m[2]} ` : ''
    const take = (re: RegExp) => { const x = re.exec(rest); if (x) rest = rest.replace(x[0], ' ¦ '); return x }
    const size = take(/(\d[\d,.]*)\s*(sq\.?\s?ft|sqft|sf\b|sq\.?\s?m\b|sqm)\.?/i)
    const beds = take(/\bstudio\b|\b\d{1,2}\s*-?\s*(?:b\/?r|bhk|bed(?:room)?s?)\b(?:\s*\+\s*\w+)?/i)
    const prices = [...rest.matchAll(/(?:aed|dhs?\.?)?\s*\d[\d,]*(?:\.\d+)?\s*(?:mn|million|m|k)?\b(?:\s*(?:aed|dhs?))?/gi)].map(x => x[0].trim()).filter(x => (exactNumber(x) ?? 0) >= 5_000)
    if (!m || (!size && !beds && !prices.length)) {
      if (!out.units.length && /[a-z]/i.test(text) && text.length <= 80) title = text
      if (m && /\d{3}/.test(m[2]!)) out.not_read.push({ at: l.at, unit: null, column: 'Line', value: text.slice(0, 300), why: 'No size, bedrooms or price was found next to this number' })
      else out.left_out.push({ at: l.at, text: text.slice(0, 300), why: 'Text line' })
      continue
    }
    const unit_no = m[1]!.toUpperCase(), key = unitKey(unit_no)
    if (seen.has(key)) { out.not_read.push({ at: l.at, unit: null, column: 'Line', value: text.slice(0, 300), why: `Unit ${unit_no} is on the list twice` }); continue }
    seen.add(key)
    const idx = out.units.length
    const u: ReadUnit = { unit_no, at: l.at, more: { 'As written': text.slice(0, 500) } }
    const problem = (field: Field, column: string, value: string, why: string) => out.not_read.push({ at: l.at, unit: idx, unit_no, field, column, value, why })
    if (size) { const r = area({ t: size[0] }, false); if (r.v !== undefined) u.area_sqft = Number(r.v); if (r.why || r.warn) problem('area_sqft', 'Size', size[0], (r.why ?? r.warn)!) }
    if (beds) { const r = bedroomsOf(beds[0]); if (r.v !== undefined) u.bedrooms = Number(r.v) }
    if (prices.length === 1) {
      const n = exactNumber(prices[0]!)!, rent = opts.offered === 'Rent' || /\b(rent|yearly|\/ ?yr|per year)\b/i.test(rest)
      if (FOREIGN.test(rest)) problem(rent ? 'rent_annual' : 'sale_price', 'Price', prices[0]!, 'The amount is not in AED')
      else { u[rent ? 'rent_annual' : 'sale_price'] = n; if (!rent && n < 50_000) problem('sale_price', 'Price', prices[0]!, 'This is unusually low for a sale price') }
    } else if (prices.length > 1) problem(opts.offered === 'Rent' ? 'rent_annual' : 'sale_price', 'Price', prices.join(' / '), 'More than one price in this line')
    const s = statusOf(rest.replace(/[^a-z\u0600-\u06ff /]+/gi, ' ')); if (s) u.status = s
    const low = Math.min(...l.cells.map(c => c.sure ?? 100))
    if (low < SURE) problem('unit_no', 'Line', text.slice(0, 200), 'The picture is not clear here')
    if (title) u.project = title
    out.units.push(u)
  }
  // "1 Marina Gate 101 ...": 1, 2, 3 in order are nearly always the row numbers of a list without column names.
  if (out.units.length > 1 && out.units.every((u, i) => u.unit_no === String(i + 1))) out.not_read.unshift({ at: out.units[0]!.at, unit: null, column: 'Unit', value: `1 to ${out.units.length}`, why: 'These look like row numbers, not unit numbers. Add a first line with the column names, for example "Unit No", and upload the list again' })
  return out
}
