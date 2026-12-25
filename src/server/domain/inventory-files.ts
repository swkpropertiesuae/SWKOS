/**
 * An inventory list in any format into tables with exact places ("Sheet Tower A, row 12, cell F12", "page 2, line 7"):
 *  - Excel in every version, OpenDocument, Numbers, CSV: cell by cell, all sheets, merged and hidden cells included.
 *  - PDF: words by their place on the page, so columns stay columns. Pages without text are read as pictures.
 *  - Photos and scans: read twice with different settings; what differs is given to the person, not guessed.
 *  - Word and PowerPoint: their tables. Text and messages: line by line.
 */
import path from 'node:path'
import { bad, HttpError } from '../util'
import { ocrWords, openPdf, pdfPagePng, type Box } from '../ocr'
import { readZipEntries } from './bayut-sync'
import { isHeader, isUnitHeader, plain, type Cell, type Line, type Table } from './inventory-read'

export interface FileRead {
  tables: Table[]
  /** Text outside tables: lines that may still name units. */
  lines: Line[]
  how: 'table' | 'text' | 'scan'
  notes: string[]
  /** Parts of the file that could not be opened at all (a page, a sheet). */
  lost: { at: string; why: string }[]
  /** Pictures inside an office file. */
  pictures: { name: string; buf: Buffer }[]
}
const MAX_LINES = 20_000
const MAX_PDF_PAGES = 150
/** shortcut: 30 scanned pages in one file (about 20 seconds each), raise it when the server has more processors */
const MAX_SCAN_PAGES = 30
export const INVENTORY_ACCEPT = '.xlsx,.xls,.xlsm,.xlsb,.ods,.numbers,.csv,.tsv,.txt,.pdf,.docx,.pptx,.jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff,.gif'

const cap = (n: number) => { if (n > MAX_LINES) throw bad(`This file has more than ${MAX_LINES.toLocaleString('en-US')} rows. Split it by project or building.`) }

export async function readFileTables(buf: Buffer, name: string): Promise<FileRead> {
  const ext = path.extname(name).toLowerCase()
  const out: FileRead = { tables: [], lines: [], how: 'table', notes: [], lost: [], pictures: [] }
  if (!buf.length) throw bad(`${name} is empty`)
  const head = buf.subarray(0, 16)
  const isPdf = buf.subarray(0, 1024).includes('%PDF-'), isZip = head.readUInt16BE(0) === 0x504b
  if (/ftyp(heic|heix|hevc|mif1|msf1|heim)/.test(head.toString('latin1')) || ['.heic', '.heif'].includes(ext)) throw bad(`${name} is an iPhone HEIC photo, which cannot be read here. Send a screenshot of it, or set the iPhone to Settings > Camera > Formats > Most Compatible.`)
  try {
    if (isPdf) await readPdf(buf, name, out)
    else if (head.readUInt32BE(0) === 0x89504e47 || head.readUInt16BE(0) === 0xffd8 || ['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff', '.gif'].includes(ext)) { out.how = 'scan'; out.tables.push(await scanPicture(buf)) }
    else if (ext === '.docx' && isZip) await readWord(buf, name, out)
    else if (ext === '.pptx' && isZip) readSlides(buf, out)
    else if (['.csv', '.tsv'].includes(ext)) readDelimited(textOf(buf), name, out)
    else if (['.txt', '.text', '.md'].includes(ext)) readText(textOf(buf), name, out)
    else if (['.xls', '.xlsx', '.xlsm', '.xlsb', '.xltx', '.ods', '.numbers', '.et'].includes(ext)) await readWorkbook(buf, name, out)
    else if (['.doc', '.ppt', '.rtf', '.pages', '.key'].includes(ext)) throw bad(`${name}: this format cannot be read. Save it as PDF, ${ext === '.ppt' || ext === '.key' ? 'PowerPoint (.pptx)' : 'Word (.docx)'} or Excel and upload it again.`)
    else if (['.zip', '.rar', '.7z'].includes(ext)) throw bad(`${name}: open the packed file first and upload the lists inside it.`)
    else throw bad(`${name}: this format cannot be read. Use Excel, CSV, PDF, Word, PowerPoint, a photo or a screenshot.`)
  } catch (e) {
    if (e instanceof HttpError) throw e
    const m = String((e as Error)?.message ?? e)
    if (/password|encrypt/i.test(m) || (e as Error)?.name === 'PasswordException') throw bad(`${name} is locked with a password. Ask for the list without a password.`)
    throw bad(`${name} could not be opened (${m.slice(0, 120)}). The file may be damaged: ask for it again, or send a PDF or a photo of it.`)
  }
  cap(out.lines.length + out.tables.reduce((n, t) => n + t.lines.length, 0))
  return out
}

// ------------------------------------------------------------------ Excel and the like
const colName = (c: number): string => (c >= 26 ? colName(Math.floor(c / 26) - 1) : '') + String.fromCharCode(65 + (c % 26))
const unzip = (buf: Buffer) => { try { return readZipEntries(buf) } catch { throw new Error('its contents are broken') } }
const picturesIn = (entries: Map<string, Buffer>) => [...entries].filter(([n, b]) => /\/media\/[^/]+\.(png|jpe?g|webp|bmp|gif)$/i.test(n) && b.length > 15_000).map(([n, b]) => ({ name: path.basename(n), buf: b }))

async function readWorkbook(buf: Buffer, name: string, out: FileRead) {
  if (buf.readUInt16BE(0) === 0x504b) out.pictures = picturesIn(unzip(buf)) // also refuses a zip that unpacks to an absurd size
  const X = await import('@e965/xlsx')
  const wb = X.read(buf, { type: 'buffer', cellNF: true, cellStyles: true, raw: true })
  const many = wb.SheetNames.length > 1
  wb.SheetNames.forEach((sheet, si) => {
    const ws = wb.Sheets[sheet]!
    const hidden = Number(wb.Workbook?.Sheets?.[si]?.Hidden ?? 0) > 0
    const rows = new Map<number, Cell[]>()
    let lastCol = 0
    for (const ref of Object.keys(ws)) {
      if (ref[0] === '!') continue
      const at = X.utils.decode_cell(ref), c = ws[ref] as import('@e965/xlsx').CellObject
      let t = String(c.w ?? c.v ?? '')
      const cell: Cell = { t, ref }
      if (c.t === 'n' && typeof c.v === 'number') {
        const z = String(c.z ?? '')
        if (X.SSF.is_date(z)) {
          const d = X.SSF.parse_date_code(c.v)
          if (d?.y > 1900) t = `${String(d.d).padStart(2, '0')}/${String(d.m).padStart(2, '0')}/${d.y}`
        } else if (!/%/.test(z)) cell.n = Math.round(c.v * 1e6) / 1e6
      } else if (c.v === undefined && c.f) t = '#FORMULA'
      cell.t = plain(t.replace(/\s*[\r\n]+\s*/g, ' '))
      if (!cell.t) continue
      const row = rows.get(at.r) ?? rows.set(at.r, []).get(at.r)!
      row[at.c] = cell
      lastCol = Math.max(lastCol, at.c)
    }
    cap(rows.size)
    // A merged cell counts for every cell it covers.
    for (const m of ws['!merges'] ?? []) {
      const src = rows.get(m.s.r)?.[m.s.c]
      if (src) for (const [r, row] of rows) if (r >= m.s.r && r <= m.e.r) for (let c = m.s.c; c <= Math.min(m.e.c, lastCol); c++) if (r !== m.s.r || c !== m.s.c) row[c] ??= { ...src, fill: true }
    }
    if (!rows.size) return
    const label = many ? `Sheet "${sheet}", row` : 'Row'
    out.tables.push({ name: plain(sheet), lines: [...rows.keys()].sort((a, b) => a - b).map(r => ({ at: `${label} ${r + 1}`, cells: Array.from(rows.get(r)!, c => c ?? { t: '' }) })) })
    const hiddenRows = [...rows.keys()].filter(r => ws['!rows']?.[r]?.hidden).length
    if (hidden) out.notes.push(`${name}: the sheet "${sheet}" is hidden in the file. It was read too.`)
    if (hiddenRows) out.notes.push(`${name}${many ? `, sheet "${sheet}"` : ''}: ${hiddenRows} rows are hidden in the file (often by a filter). They were read too.`)
    const hiddenCols = (ws['!cols'] ?? []).flatMap((c, i) => (c?.hidden && i <= lastCol ? [colName(i)] : []))
    if (hiddenCols.length) out.notes.push(`${name}${many ? `, sheet "${sheet}"` : ''}: hidden columns were read too (${hiddenCols.slice(0, 10).join(', ')}).`)
  })
}

// ------------------------------------------------------------------ text
function textOf(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf)
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { return new TextDecoder('windows-1256').decode(buf) } // Arabic Excel on Windows
}
/** CSV with ; , tab or | between the cells. A row with more cells than the header is reported: its cells may have moved. */
function readDelimited(text: string, name: string, out: FileRead) {
  const sample = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 10).join('\n')
  const delim = [';', '\t', '|', ','].sort((a, b) => sample.split(b).length - sample.split(a).length)[0]!
  const lines: Line[] = []
  let cells: Cell[] = [], cur = '', quoted = false, no = 1, start = 1
  const endCell = () => { cells.push({ t: plain(cur) }); cur = '' }
  const endRow = () => { endCell(); if (cells.some(c => c.t)) lines.push({ at: `Row ${start}`, cells }); cells = []; start = no }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '"' && (quoted || !cur.trim())) { if (quoted && text[i + 1] === '"') { cur += '"'; i++ } else quoted = !quoted }
    else if (ch === delim && !quoted) endCell()
    else if (ch === '\n') { no++; if (quoted) cur += ' '; else endRow() }
    else if (ch !== '\r') cur += ch
  }
  endRow()
  if (quoted) out.lost.push({ at: `${name}, row ${start}`, why: 'A quotation mark is not closed, so the rows after it cannot be told apart' })
  let width = 0
  for (const l of lines) {
    if (isHeader(l.cells.map(c => c.t))) width = l.cells.length
    else if (width && l.cells.slice(width).some(c => c.t)) l.bad = `This row has ${l.cells.length} cells but the header has ${width}: a comma inside a number or text may have moved the cells`
  }
  out.tables.push({ name: '', lines })
}
function readText(text: string, name: string, out: FileRead) {
  out.how = 'text'
  const raw = text.split(/\r?\n/)
  const cut = (l: string) => l.split(/\t|\s*\|\s*|;| {3,}/).map(c => ({ t: plain(c) }))
  if (raw.some(l => isHeader(cut(l).map(c => c.t)))) out.tables.push({ name: '', lines: raw.map((l, i) => ({ at: `Line ${i + 1}`, cells: cut(l) })).filter(l => l.cells.some(c => c.t)) })
  else if (raw.some(l => isHeader(l.split(',').map(plain)))) readDelimited(text, name, out)
  else out.lines.push(...raw.map((l, i) => ({ at: `Line ${i + 1}`, cells: [{ t: plain(l) }] })))
}

// ------------------------------------------------------------------ Word and PowerPoint
const untag = (s: string) => plain(s.replace(/<br\s*\/?>|<\/(p|li|h\d|div)>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[e.toLowerCase()] ?? String.fromCodePoint(e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))))

interface Span { t: string; across: number; down: number }
/** Table rows with cells that span columns or rows, laid out on a grid. */
function gridOf(rows: Span[][]): Cell[][] {
  const grid: Cell[][] = rows.map(() => [])
  rows.forEach((row, r) => {
    let c = 0
    for (const cell of row) {
      while (grid[r]![c]) c++
      for (let dr = 0; dr < cell.down && r + dr < rows.length; dr++) for (let dc = 0; dc < cell.across; dc++) grid[r + dr]![c + dc] = dr || dc ? { t: cell.t, fill: true } : { t: cell.t }
      c += cell.across
    }
  })
  return grid.map(g => Array.from(g, c => c ?? { t: '' }))
}
const span = (s: string | undefined) => Math.min(200, Math.max(1, Number(s) || 1))

async function readWord(buf: Buffer, name: string, out: FileRead) {
  out.pictures = picturesIn(unzip(buf))
  const mammoth: any = await import('mammoth')
  const html = String((await mammoth.convertToHtml({ buffer: buf }, { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) })).value ?? '')
  let n = 0, line = 0
  // Tables inside a table cell are taken out first, innermost first, so none is lost.
  let rest = html
  const found: { no: number; html: string }[] = []
  for (let m; (m = /<table[^>]*>(?:(?!<table)[\s\S])*?<\/table>/i.exec(rest));) { found.push({ no: ++n, html: m[0] }); rest = rest.slice(0, m.index) + `<p>\u0001</p>` + rest.slice(m.index + m[0].length) }
  for (const t of found) {
    const rows = [...t.html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(r => [...r[1]!.matchAll(/<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/gi)].map(c => ({ t: untag(c[2]!).replace(/\u0001/g, ''), across: span(/colspan="(\d+)"/i.exec(c[1]!)?.[1]), down: span(/rowspan="(\d+)"/i.exec(c[1]!)?.[1]) })))
    out.tables.push({ name: '', lines: gridOf(rows).map((cells, i) => ({ at: `${found.length > 1 ? `Table ${t.no}, row` : 'Table row'} ${i + 1}`, cells })) })
  }
  for (const p of rest.split(/<\/(?:p|li|h\d)>|<br\s*\/?>/i)) { const t = untag(p).replace(/\u0001/g, '').trim(); if (t) out.lines.push({ at: `Text line ${++line}`, cells: [{ t }] }) }
}

function readSlides(buf: Buffer, out: FileRead) {
  const entries = unzip(buf)
  out.pictures = picturesIn(entries)
  const slides = [...entries.keys()].map(k => /^ppt\/slides\/slide(\d+)\.xml$/.exec(k)).filter(m => m !== null).sort((a, b) => Number(a[1]) - Number(b[1]))
  const paras = (xml: string) => [...xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)].map(p => untag([...p[1]!.matchAll(/<a:t>([\s\S]*?)<\/a:t>|(<a:br\b)/g)].map(t => t[1] ?? ' ').join('')))
  slides.forEach(([file, no]) => {
    let xml = entries.get(file!)!.toString('utf8')
    for (const t of xml.match(/<a:tbl>[\s\S]*?<\/a:tbl>/g) ?? []) {
      const rows = [...t.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g)].map(r => [...r[1]!.matchAll(/<a:tc\b([^>]*?)(?:\/>|>([\s\S]*?)<\/a:tc>)/g)].filter(c => !/[hv]Merge="(1|true)"/.test(c[1]!)).map(c => ({ t: plain(paras(c[2] ?? '').join(' ')), across: span(/gridSpan="(\d+)"/.exec(c[1]!)?.[1]), down: span(/rowSpan="(\d+)"/.exec(c[1]!)?.[1]) })))
      out.tables.push({ name: `slide ${no}`, lines: gridOf(rows).map((cells, i) => ({ at: `Slide ${no}, table row ${i + 1}`, cells })) })
      xml = xml.replace(t, '')
    }
    paras(xml).filter(Boolean).forEach((t, i) => out.lines.push({ at: `Slide ${no}, text line ${i + 1}`, cells: [{ t }] }))
  })
}

// ------------------------------------------------------------------ words on a page into rows and columns
interface PageLine { at: string; y: number; h: number; items: Box[]; /** What a second look read on this line. */ other?: Box[]; pic?: Clean }
const mid = (b: Box) => (b.y0 + b.y1) / 2
const median = (a: number[]) => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1]! : 0

/** Words of one page into lines. A page photographed at a small angle is straightened first. */
function linesOf(items: Box[], label: string): PageLine[] {
  const h = median(items.map(b => b.y1 - b.y0)) || 10
  const out: PageLine[] = []
  for (const b of [...items].sort((a, c) => mid(a) - mid(c))) {
    const l = out.at(-1)
    if (l && mid(b) - l.y < Math.max(h, 1) * 0.55) { l.items.push(b); l.y += (mid(b) - l.y) / l.items.length } else out.push({ at: '', y: mid(b), h, items: [b] })
  }
  out.forEach((l, i) => {
    l.at = `${label}line ${i + 1}`
    l.h = Math.min(h * 3, Math.max(h * 0.8, median(l.items.map(b => b.y1 - b.y0))))
    l.items.sort((a, c) => a.x0 - c.x0)
  })
  return out
}
/** Neighbouring words with a normal space between them belong together. */
function segments(l: PageLine): Box[] {
  const out: Box[] = []
  for (const b of l.items) {
    const p = out.at(-1), gap = p ? b.x0 - p.x1 : 0
    if (p && gap < l.h * 0.75) { p.t += (gap > l.h * 0.12 ? ' ' : '') + b.t; p.x1 = Math.max(p.x1, b.x1); p.y0 = Math.min(p.y0, b.y0); p.y1 = Math.max(p.y1, b.y1); p.sure = Math.min(p.sure ?? 100, b.sure ?? 100) } else out.push({ ...b })
  }
  return out
}
const overlap = (a: { x0: number; x1: number }, b: { x0: number; x1: number }) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)

/** The header of a list: one line, or up to three lines whose words stand above each other. */
function headerAt(lines: PageLine[], i: number): { cols: Box[]; rows: number } | null {
  let best: { cols: Box[]; rows: number } | null = null
  let cols: Box[] = []
  for (let k = 0; k < 3 && i + k < lines.length; k++) {
    const l = lines[i + k]!
    if (k && (l.y - lines[i + k - 1]!.y > l.h * 2.6 || l.items.filter(b => /\d{3}/.test(b.t)).length)) break
    const next = cols.map(c => ({ ...c }))
    for (const s of segments(l)) {
      const hits = next.filter(c => overlap(c, s) > 0)
      if (!hits.length) next.push({ ...s })
      else if (hits.length === 1) { const c = hits[0]!; c.t += ' ' + s.t; c.x0 = Math.min(c.x0, s.x0); c.x1 = Math.max(c.x1, s.x1); c.y1 = s.y1 } else for (const c of hits) c.t = `${s.t} ${c.t}`
    }
    cols = next.sort((a, b) => a.x0 - b.x0)
    if (isHeader(cols.map(c => c.t)) && cols.length >= (best?.cols.length ?? 0)) best = { cols: cols.map(c => ({ ...c })), rows: k + 1 }
  }
  return best
}

/** All pages of a document into one table, so a list that runs over pages keeps its columns. */
function pageTable(pages: PageLine[][], name: string): Table {
  const all = pages.flat()
  const out: Line[] = []
  let i = 0
  const loose = (l: PageLine) => out.push({ at: l.at, cells: segments(l).map(s => ({ t: plain(s.t), sure: s.sure })) })
  while (i < all.length) {
    const head = headerAt(all, i)
    if (!head) { loose(all[i++]!); continue }
    // The lines this header is for: until the next header.
    const body: PageLine[] = []
    let j = i + head.rows
    while (j < all.length && !headerAt(all, j)) body.push(all[j++]!)
    const cols = columnsFor(head.cols, body)
    out.push({ at: all[i]!.at, cells: cols.map(c => ({ t: plain(c.t) })) })
    const place = (items: Box[], h: number, pic?: Clean) => {
      const cells: Cell[] = cols.map(() => ({ t: '' })), boxes: (Box | undefined)[] = []
      const segs = segments({ at: '', y: 0, h, items })
      // A sentence that runs across the columns is text, not a row.
      if (segs.length === 1 && cols.filter(c => overlap(c, segs[0]!) > 0).length > 1 && (segs[0]!.t.match(/\p{L}{2,}/gu) ?? []).length >= 4) return [{ t: plain(segs[0]!.t) }]
      for (const s of segs) {
        for (const part of cols.filter(c => overlap(c, s) > 0).length > 1 ? items.filter(b => b.x0 >= s.x0 - 0.5 && b.x1 <= s.x1 + 0.5) : [s]) {
          const c = cols.map((col, k) => ({ k, d: overlap(col, part) })).sort((a, b) => b.d - a.d)[0]!.k
          const cell = cells[c]!
          cell.t = plain(`${cell.t} ${part.t}`)
          if (part.sure !== undefined) cell.sure = Math.min(cell.sure ?? 100, part.sure)
          const b = boxes[c]
          boxes[c] = b ? { t: '', x0: Math.min(b.x0, part.x0), x1: Math.max(b.x1, part.x1), y0: Math.min(b.y0, part.y0), y1: Math.max(b.y1, part.y1) } : part
        }
      }
      if (pic) boxes.forEach((b, k) => { if (b) cells[k]!.show = () => cutOut(pic, b, Math.min(1, 44 / (b.y1 - b.y0 + 24)), 'image/webp') })
      return cells
    }
    const unitCol = Math.max(0, cols.findIndex(c => isUnitHeader(c.t)))
    const placed = body.map(l => ({ l, cells: place(l.items, l.h, l.pic), again: l.other ? place(l.other, l.h) : null, into: -1 }))
    // Text that wraps inside a cell stands closer to its own row than the rows stand to each other.
    const withUnit = placed.flatMap((p, k) => (/\d/.test(p.cells[unitCol]?.t ?? '') ? [k] : []))
    const pitch = median(withUnit.slice(1).map((k, n) => placed[k]!.l.y - placed[withUnit[n]!]!.l.y).filter(d => d > 0))
    placed.forEach((p, k) => {
      if (p.cells.length === 1 || p.cells[unitCol]!.t || p.cells.filter(c => c.t).length > cols.length / 2) return
      const near = withUnit.map(u => ({ u, d: Math.abs(placed[u]!.l.y - p.l.y) })).sort((a, b) => a.d - b.d)[0]
      if (near && pitch && near.d < pitch * 0.62 && near.d < p.l.h * 2) placed[k]!.into = near.u
    })
    placed.forEach((p, k) => {
      if (p.into >= 0) return
      const parts = placed.filter((x, n) => n === k || x.into === k)
      const join = (get: (x: typeof p) => Cell[] | null) => cols.map((_, c) => parts.map(x => get(x)?.[c]?.t).filter(Boolean).join(' '))
      const cells = p.cells.map((c, n): Cell => ({ ...c, t: join(x => x.cells)[n]!, sure: parts.reduce<number | undefined>((s, x) => (x.cells[n]!.sure === undefined ? s : Math.min(s ?? 100, x.cells[n]!.sure!)), undefined) }))
      if (p.again) {
        const again = join(x => x.again)
        // Two readings that agree count for more than one; two that differ are for the person to decide.
        cells.forEach((c, n) => { if (squeeze(c.t) !== squeeze(again[n] ?? '')) c.other = again[n] || '(nothing)'; else if ((c.sure ?? 0) >= 50) c.sure = 95 })
      }
      out.push({ at: p.l.at, cells })
    })
    i = j
  }
  return { name, lines: out }
}
const squeeze = (s: string) => plain(s).toLowerCase().replace(/[\s'‘’`"“”|_~]+/g, '')

/** Columns grow from their header to cover the cells under them, never into the next header. */
function columnsFor(head: Box[], body: PageLine[]): Box[] {
  const cols = head.map(c => ({ ...c }))
  const segs = body.map(segments)
  for (const row of segs) {
    if (row.length < Math.max(2, cols.length / 3)) continue
    for (const s of row) {
      const hits = cols.filter(c => overlap(c, s) > 0)
      if (hits.length !== 1) continue
      const c = hits[0]!, k = cols.indexOf(c)
      c.x0 = Math.max(Math.min(c.x0, s.x0), k ? cols[k - 1]!.x1 + 0.1 : -Infinity)
      c.x1 = Math.min(Math.max(c.x1, s.x1), cols[k + 1] ? cols[k + 1]!.x0 - 0.1 : Infinity)
    }
  }
  // Words under no header: a column without a name when several rows have it, otherwise part of the nearest column.
  for (const row of segs) for (const s of row) {
    if (cols.some(c => overlap(c, s) > 0)) continue
    const like = segs.filter(r => r.some(x => overlap(x, s) > 0 && !cols.some(c => overlap(c, x) > 0))).length
    const k = cols.findIndex(c => c.x0 > s.x1), at = k < 0 ? cols.length : k
    if (like >= 3) { cols.splice(at, 0, { ...s, t: '' }); continue }
    const left = cols[at - 1], right = cols[at]
    if (left && (!right || s.x0 - left.x1 <= right.x0 - s.x1)) left.x1 = s.x1; else if (right) right.x0 = s.x0
  }
  return cols
}

// ------------------------------------------------------------------ PDF
async function readPdf(buf: Buffer, name: string, out: FileRead) {
  const doc = await openPdf(buf)
  try {
    const total = Number(doc.numPages) || 0
    const pages: PageLine[][] = []
    let scans = 0
    for (let n = 1; n <= Math.min(total, MAX_PDF_PAGES); n++) {
      const page = await doc.getPage(n)
      const vt: number[] = page.getViewport({ scale: 1 }).transform
      const items: Box[] = []
      for (const it of (await page.getTextContent()).items as any[]) {
        const str = String(it.str ?? '')
        if (!str.trim()) continue
        const [a, b, , , e, f] = it.transform as number[]
        const x = vt[0]! * e! + vt[2]! * f! + vt[4]!, y = vt[1]! * e! + vt[3]! * f! + vt[5]!
        const dx = vt[0]! * a! + vt[2]! * b!, dy = vt[1]! * a! + vt[3]! * b!
        if (Math.abs(dy) > Math.abs(dx)) { out.lost.push({ at: `${name}, page ${n}`, why: `Text that stands sideways: "${str.trim().slice(0, 60)}"` }); continue }
        const w = Number(it.width) || 0, h = Number(it.height) || Math.hypot(dx, dy) || 8
        // One piece of text can hold several cells with wide gaps between them.
        for (const m of str.matchAll(/\S+(?: \S+)*/g)) items.push({ t: m[0], x0: x + (w * m.index) / str.length, x1: x + (w * (m.index + m[0].length)) / str.length, y0: y - h, y1: y })
      }
      const label = total > 1 ? `Page ${n}, ` : ''
      if (items.reduce((s, b) => s + b.t.replace(/\s/g, '').length, 0) >= 25) { pages.push(linesOf(items, label).map(l => ({ ...l, at: l.at[0]!.toUpperCase() + l.at.slice(1) }))); continue }
      if (++scans > MAX_SCAN_PAGES) { out.lost.push({ at: `${name}, page ${n}`, why: `Scanned page: only the first ${MAX_SCAN_PAGES} scanned pages of a file are read. Send the other pages as a second file.` }); continue }
      out.how = 'scan'
      pages.push(await scanLines(await pdfPagePng(doc, page, 4.2, 3600), label))
    }
    for (let n = MAX_PDF_PAGES + 1; n <= total; n++) out.lost.push({ at: `${name}, page ${n}`, why: `Only the first ${MAX_PDF_PAGES} pages of a file are read. Split the file.` })
    out.tables.push(pageTable(pages, ''))
  } finally { await doc.destroy().catch(() => {}) }
}

// ------------------------------------------------------------------ photos and scans
/** A photo made ready to read: right size, level, grey, without table lines (they are the main cause of misread digits). */
interface Clean { png: Buffer; g: Uint8Array; W: number; H: number }
export async function cleanPicture(buf: Buffer, turn = 0): Promise<Clean | null> {
  const { loadImage, createCanvas } = await import('@napi-rs/canvas')
  let img: Awaited<ReturnType<typeof loadImage>>
  try { img = await loadImage(buf) } catch { return null }
  const grey = async (scale: number, angle: number) => {
    const rad = (angle * Math.PI) / 180, w = img.width * scale, h = img.height * scale
    const cv = createCanvas(Math.max(1, Math.round(Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)))), Math.max(1, Math.round(Math.abs(h * Math.cos(rad)) + Math.abs(w * Math.sin(rad)))))
    const cx = cv.getContext('2d')
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height)
    cx.translate(cv.width / 2, cv.height / 2); cx.rotate(rad); cx.drawImage(img, -w / 2, -h / 2, w, h)
    const data = cx.getImageData(0, 0, cv.width, cv.height), g = new Uint8Array(cv.width * cv.height)
    for (let i = 0; i < g.length; i++) g[i] = (data.data[i * 4]! * 299 + data.data[i * 4 + 1]! * 587 + data.data[i * 4 + 2]! * 114) / 1000
    await flatten(g, cv.width, cv.height, Math.max(12, Math.round((50 * scale) / full)))
    return { cv, cx, data, g, W: cv.width, H: cv.height }
  }
  const full = Math.min(3, Math.max(0.3, 3000 / Math.max(img.width, img.height)))
  const { cv, cx, data, g, W, H } = await grey(full, turn + (await tiltOf(await grey(full / 4, turn))))
  const wipe = (len: number, step: number, lines: number, side: number, min: number) => {
    const found: [number, number, number][] = []
    for (let l = 0; l < lines; l++) for (let i = 0, start = -1, gap = 0; i <= len; i++) {
      if (i < len && g[l * side + i * step]! < INK) { if (start < 0) start = i; gap = 0; continue }
      if (start >= 0 && (++gap > 3 || i === len)) { if (i - gap - start >= min) found.push([l, start, i - gap]); start = -1; gap = 0 }
    }
    const was = g.slice()
    for (const [l, from, to] of found) for (let k = Math.max(0, from - 3); k <= Math.min(len - 1, to + 3); k++) {
      const at = (d: number) => (l + d >= 0 && l + d < lines ? was[(l + d) * side + k * step]! : 255)
      const paper = Math.max(at(-6), at(6))
      for (let t = -3; t <= 3; t++) { const p = (l + t) * side + k * step; if (l + t >= 0 && l + t < lines && g[p]! < paper) g[p] = paper }
    }
  }
  await breathe()
  wipe(W, 1, H, W, 150) // lines across first, so where they cross a line down the paper is already clean
  await breathe()
  wipe(H, W, W, 1, 75)
  await breathe()
  for (let i = 0; i < g.length; i++) { data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = g[i]!; data.data[i * 4 + 3] = 255 }
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.putImageData(data, 0, 0)
  return { png: cv.toBuffer('image/png'), g, W, H }
}
/** A piece of the cleaned picture, enlarged: to read again, or to show to the person. */
async function cutOut(p: Clean, b: { x0: number; x1: number; y0: number; y1: number }, scale: number, type: 'image/png' | 'image/webp' = 'image/png'): Promise<Buffer> {
  const { createCanvas } = await import('@napi-rs/canvas')
  const x = Math.max(0, Math.floor(b.x0) - 12), y = Math.max(0, Math.floor(b.y0) - 12), w = Math.max(1, Math.min(p.W, Math.ceil(b.x1) + 12) - x), h = Math.max(1, Math.min(p.H, Math.ceil(b.y1) + 12) - y)
  const small = createCanvas(w, h), sx = small.getContext('2d'), d = sx.createImageData(w, h)
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = (r * w + c) * 4, v = p.g[(y + r) * p.W + x + c]!; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255 }
  sx.putImageData(d, 0, 0)
  const out = createCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)))
  out.getContext('2d').drawImage(small, 0, 0, out.width, out.height)
  return type === 'image/webp' ? out.toBuffer('image/webp', 70) : out.toBuffer('image/png')
}
const INK = 190
/** Lets the server answer other people between two pieces of heavy work. */
const breathe = () => new Promise<void>(r => setImmediate(r))
/**
 * Every pixel against the paper colour of its own row (the most common value beside it: close by where that is plain
 * paper, further out where there is text): white text on a dark header, coloured rows, shadows and lines across the page
 * all become dark text on white.
 */
async function flatten(g: Uint8Array, W: number, H: number, near: number) {
  const row = new Uint8Array(W), step = Math.max(3, near >> 2)
  const papers = new Uint8Array(Math.ceil(W / step)) // of the row above
  const win = (w: number, shift: number) => ({ w: Math.min(w, W), shift, hist: new Uint32Array(64), lo: 0, hi: 0 })
  const wins = [win(near, -(near >> 1) + step), win(near, 0), win(near, (near >> 1) - step), win(near * 16, 0)]
  const common = (v: (typeof wins)[number], x: number) => {
    const from = Math.max(0, Math.min(x + v.shift - (v.w >> 1), W - v.w)), to = from + v.w, h = v.hist
    while (v.hi < to) h[row[v.hi++]! >> 2]!++
    while (v.lo < from) h[row[v.lo++]! >> 2]!--
    let best = 0, at = 0
    for (let k = 0; k < 64; k++) { const n = h[k]! * 1.001 + (h[k - 1] ?? 0) + (h[k + 1] ?? 0); if (n > best) { best = n; at = k } }
    return { at: at * 4 + 2, share: best / v.w }
  }
  for (let y = 0; y < H; y++) {
    if (y % 80 === 79) await breathe()
    row.set(g.subarray(y * W, y * W + W))
    for (const v of wins) { v.hist.fill(0); v.lo = v.hi = 0 }
    for (let x = 0, n = 0; x < W; x += step, n++) {
      const [l, c, r, wide] = wins.map(v => common(v, x + (step >> 1))) as [{ at: number; share: number }, { at: number; share: number }, { at: number; share: number }, { at: number; share: number }]
      const close = l.share > c.share ? (l.share > r.share ? l : r) : c.share > r.share ? c : r
      const paper = close.share > 0.8 ? close.at : wide.share > 0.5 || !y ? wide.at : papers[n]!
      papers[n] = paper
      for (let k = x; k < Math.min(W, x + step); k++) g[y * W + k] = 255 - Math.min(255, Math.max(0, Math.abs(row[k]! - paper) - 14) * 1.7)
    }
  }
}
/** Degrees to turn the picture back so that its lines are level (up to 8 either way): level lines give the sharpest steps from row to row. */
async function tiltOf({ g, W, H }: { g: Uint8Array; W: number; H: number }): Promise<number> {
  const pts: [number, number][] = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x]! < INK) pts.push([x - W / 2, y])
  const score = (deg: number) => {
    const k = Math.tan((deg * Math.PI) / 180), rows = new Float64Array(H + W)
    for (const [x, y] of pts) rows[Math.round(y + k * x + W / 2)]!++
    let s = 0
    for (let i = 1; i < rows.length; i++) s += (rows[i]! - rows[i - 1]!) ** 2
    return s
  }
  let best = 0, top = score(0) * 1.02
  for (let d = -8; d <= 8; d += 0.5) { await breathe(); const s = score(d); if (s > top) { top = s; best = d } }
  for (const step of [0.25, 0.125]) for (const d of [best - step, best + step]) { const s = score(d); if (s > top) { top = s; best = d } }
  return best
}
const quality = (b: Box[]) => b.length ? b.reduce((s, x) => s + (x.sure ?? 0) * x.t.length, 0) / b.reduce((s, x) => s + x.t.length, 0) : 0

async function scanLines(buf: Buffer, label: string): Promise<PageLine[]> {
  let pic = await cleanPicture(buf)
  // TIFF and BMP cannot be cleaned here: they are read as they are.
  let first = await ocrWords(pic?.png ?? buf, {}, !!pic)
  if (pic && (quality(first) < 60 || !hasHeader(first))) {
    // Perhaps the photo lies on its side.
    for (const turn of [90, 270, 180]) {
      const p = (await cleanPicture(buf, turn))!, w = await ocrWords(p.png, {}, true)
      if (quality(w) > quality(first) + 8) { first = w; pic = p }
      if (quality(first) > 75 && hasHeader(first)) break
    }
  }
  let second = await ocrWords(pic?.png ?? buf, { tessedit_pageseg_mode: '11', thresholding_method: '2' })
  const arabic = second.filter(w => /[\u0600-\u06ff]/.test(w.t) && (w.sure ?? 0) > 60).length
  if (pic && arabic > Math.max(2, second.length * 0.02)) first = await ocrWords(pic.png)
  first = first.filter(noise); second = second.filter(noise)
  // A number that is much wider or narrower than its digits has lost or gained one.
  const wide = (b: Box) => (b.x1 - b.x0) / [...b.t].reduce((n, c) => n + (/[.,']/.test(c) ? 0.5 : 1), 0) / (b.y1 - b.y0)
  const usual = median(first.filter(b => /^\d[\d,.]{2,}$/.test(b.t)).map(wide))
  if (usual) for (const b of first) if (/^\d[\d,.]*$/.test(b.t) && (Math.log(wide(b) / usual) > (b.t.length > 2 ? 0.2 : 0.45) || Math.log(wide(b) / usual) < -0.55)) b.sure = 10
  if (pic) {
    // Ink that no word covers: read it on its own, and name it when it still cannot be read.
    const h = median(first.map(b => b.y1 - b.y0)) || 30
    for (const b of leftInk(pic, first, h).slice(0, 150)) {
      const one = await ocrWords(await cutOut(pic, b, 1.5), { tessedit_pageseg_mode: '7' }, !arabic)
      const t = one.filter(noise).map(w => w.t).join(' '), twin = second.filter(w => overlap(w, b) > 0 && Math.abs(mid(w) - mid(b)) < h / 2).map(w => w.t).join(' ')
      if (t || twin) first.push({ ...b, t: t || twin, sure: t && squeeze(t) === squeeze(twin) ? 85 : 10 })
      else if (b.x1 - b.x0 > h * 0.6) first.push({ ...b, t: UNREADABLE, sure: 0 })
    }
  }
  const lines = linesOf(first, label)
  for (const l of lines) l.other = []
  for (const w of second) {
    const l = lines.reduce<PageLine | null>((p, c) => (!p || Math.abs(c.y - mid(w)) < Math.abs(p.y - mid(w)) ? c : p), null)
    if (l && Math.abs(l.y - mid(w)) < l.h * 0.7) l.other!.push(w)
  }
  for (const l of lines) { l.other!.sort((x, y) => x.x0 - y.x0); l.at = l.at[0]!.toUpperCase() + l.at.slice(1); l.pic = pic ?? undefined }
  return lines
}
const UNREADABLE = '[?]'
const hasHeader = (w: Box[]) => linesOf(w.filter(noise), '').some((_, i, a) => headerAt(a, i))
/** Groups of dark pixels outside every word, about as high as text. */
function leftInk(p: Clean, words: Box[], h: number): Box[] {
  const T = 4, w = Math.ceil(p.W / T), rows = Math.ceil(p.H / T), ink = new Uint16Array(w * rows)
  const covered = new Uint8Array(w * rows)
  for (const b of words) for (let y = Math.max(0, Math.floor((b.y0 - 3) / T)); y <= Math.min(rows - 1, (b.y1 + 3) / T); y++) for (let x = Math.max(0, Math.floor((b.x0 - 1) / T)); x <= Math.min(w - 1, (b.x1 + 1) / T); x++) covered[y * w + x] = 1
  for (let y = 0; y < p.H; y++) for (let x = 0; x < p.W; x++) if (p.g[y * p.W + x]! < 140) ink[((y / T) | 0) * w + ((x / T) | 0)]!++
  const seen = new Uint8Array(w * rows), out: Box[] = []
  for (let i = 0; i < ink.length; i++) {
    if (seen[i] || covered[i] || ink[i]! < 3) continue
    const stack = [i], box = { t: '', x0: 1e9, x1: 0, y0: 1e9, y1: 0 }
    let n = 0
    seen[i] = 1
    while (stack.length) {
      const k = stack.pop()!, x = k % w, y = (k / w) | 0
      n += ink[k]!
      box.x0 = Math.min(box.x0, x * T); box.x1 = Math.max(box.x1, x * T + T); box.y0 = Math.min(box.y0, y * T); box.y1 = Math.max(box.y1, y * T + T)
      const reach = Math.max(1, Math.round((h * 0.5) / T)) // letters of one word belong together
      for (let dy = -1; dy <= 1; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const q = (y + dy) * w + x + dx
        if (y + dy >= 0 && y + dy < rows && x + dx >= 0 && x + dx < w && !seen[q] && !covered[q] && ink[q]! >= 3) { seen[q] = 1; stack.push(q) }
      }
    }
    const bh = box.y1 - box.y0
    if (bh > h * 0.55 && bh < h * 2.2 && n > h * 2) out.push(box)
  }
  return out
}
/** Specks and leftovers of table lines are not words. */
const noise = (b: Box) => /[\p{L}\p{N}]/u.test(b.t)

async function scanPicture(buf: Buffer): Promise<Table> {
  return pageTable([await scanLines(buf, '')], '')
}
export const readPicture = scanPicture
