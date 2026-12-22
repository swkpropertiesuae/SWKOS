/**
 * Reads a spreadsheet of any size row by row: .xlsx / .xlsm, old .xls, CSV, TSV, text, and web tables saved as .xls.
 * The file is read from disk in pieces, so its size and its number of rows and columns are not limited by memory.
 */
import fs from 'node:fs'
import { StringDecoder } from 'node:string_decoder'
import zlib from 'node:zlib'
import { bad } from '../util'

export type BulkRow = { sheet: string; cells: string[] }

const unescapeXml = (s: string) => s.includes('&')
  ? s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos|nbsp));/gi, (all, hex, dec, name) => {
      if (name) return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' } as Record<string, string>)[name.toLowerCase()]!
      const code = hex ? parseInt(hex, 16) : Number(dec)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
    })
  : s
/** Excel day number → 2026-12-31 (with the time when there is one). */
function serialDate(n: number, base1904: boolean): string {
  const at = new Date(Math.round((n + (base1904 ? 1462 : 0) - 25569) * 86400_000))
  if (Number.isNaN(at.getTime()) || n <= 0) return String(n)
  const iso = at.toISOString()
  return n < 1 ? iso.slice(11, 16) : n % 1 ? iso.slice(0, 16) : iso.slice(0, 10)
}
const isDateFormat = (id: number, code: string | undefined) =>
  (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (!!code && /[dyh]|m{1,4}[^a-z]*[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')))

// ── zip ──────────────────────────────────────────────────────────────────────
type Entry = { method: number; size: number; offset: number }
async function zipEntries(fh: fs.promises.FileHandle, size: number): Promise<Map<string, Entry>> {
  const at = async (pos: number, len: number) => { const b = Buffer.alloc(len); const { bytesRead } = await fh.read(b, 0, len, pos); return b.subarray(0, bytesRead) }
  const tail = await at(Math.max(0, size - 66_000), Math.min(size, 66_000))
  const end = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  if (end < 0) throw bad('This Excel file is damaged or not complete. Save it again in Excel and upload the new copy.')
  let count = tail.readUInt16LE(end + 10), dirSize = tail.readUInt32LE(end + 12), dirAt = tail.readUInt32LE(end + 16)
  const z64 = tail.lastIndexOf(Buffer.from('PK\x06\x07', 'latin1'))
  if (z64 >= 0 && (dirAt === 0xffffffff || count === 0xffff || dirSize === 0xffffffff)) {
    const e = await at(Number(tail.readBigUInt64LE(z64 + 8)), 56)
    count = Number(e.readBigUInt64LE(32)); dirSize = Number(e.readBigUInt64LE(40)); dirAt = Number(e.readBigUInt64LE(48))
  }
  const dir = await at(dirAt, dirSize)
  const out = new Map<string, Entry>()
  for (let p = 0, i = 0; i < count && p + 46 <= dir.length; i++) {
    const nameLen = dir.readUInt16LE(p + 28), extraLen = dir.readUInt16LE(p + 30)
    let csize = dir.readUInt32LE(p + 20), offset = dir.readUInt32LE(p + 42)
    const raw = dir.readUInt32LE(p + 24)
    for (let x = p + 46 + nameLen, stop = x + extraLen; x + 4 <= stop; x += 4 + dir.readUInt16LE(x + 2)) {
      if (dir.readUInt16LE(x) !== 1) continue
      let y = x + 4
      if (raw === 0xffffffff) y += 8
      if (csize === 0xffffffff) { csize = Number(dir.readBigUInt64LE(y)); y += 8 }
      if (offset === 0xffffffff) offset = Number(dir.readBigUInt64LE(y))
    }
    out.set(dir.toString('utf8', p + 46, p + 46 + nameLen).replace(/\\/g, '/'), { method: dir.readUInt16LE(p + 10), size: csize, offset })
    p += 46 + nameLen + extraLen + dir.readUInt16LE(p + 32)
  }
  return out
}
async function* zipText(file: string, fh: fs.promises.FileHandle, e: Entry): AsyncGenerator<string> {
  const head = Buffer.alloc(30)
  await fh.read(head, 0, 30, e.offset)
  const start = e.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28)
  if (!e.size) return
  const src = fs.createReadStream(file, { start, end: start + e.size - 1, highWaterMark: 256 * 1024 })
  const out = e.method === 0 ? src : src.pipe(zlib.createInflateRaw({ chunkSize: 256 * 1024 }))
  if (out !== src) src.on('error', err => (out as zlib.InflateRaw).destroy(err))
  const dec = new StringDecoder('utf8')
  try {
    for await (const c of out) yield dec.write(c as Buffer)
    yield dec.end()
  } finally { src.destroy(); (out as any).destroy?.() }
}
/** The complete elements of a long XML or HTML text, a batch at a time, split at one closing tag. */
async function* elements(text: AsyncIterable<string>, tag: string): AsyncGenerator<string[]> {
  const close = new RegExp(`</(?:\\w+:)?${tag}\\s*>`, 'gi')
  let rest = ''
  for await (const t of text) {
    if (!/<|>/.test(t)) { rest += t; continue }
    const parts = (rest + t).split(close)
    rest = parts.pop()!
    if (parts.length) yield parts
  }
}
const whole = async (text: AsyncIterable<string>) => { let s = ''; for await (const t of text) s += t; return s }

/** Shared texts of a workbook in compact blocks: millions of short strings as plain JS strings would fill the memory. */
class TextStore {
  private blocks: Buffer[] = []
  private open: string[] = []
  private cache = new Map<number, string[]>()
  add(s: string) { this.open.push(s); if (this.open.length === 512) this.flush() }
  flush() { if (this.open.length) { this.blocks.push(Buffer.from(JSON.stringify(this.open))); this.open = [] } }
  get(i: number): string {
    const b = Math.floor(i / 512)
    let block = this.cache.get(b)
    if (!block) {
      if (!this.blocks[b]) return ''
      block = JSON.parse(this.blocks[b]!.toString()) as string[]
      if (this.cache.size > 400) this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(b, block)
    }
    return block[i % 512] ?? ''
  }
}

const attrs = new Map<string, RegExp>()
const attr = (tag: string, name: string) => {
  let re = attrs.get(name)
  if (!re) attrs.set(name, re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`))
  const m = re.exec(tag)
  return m ? m[1] ?? m[2] : undefined
}
const richText = (xml: string) => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => unescapeXml(m[1]!)).join('')

async function* xlsxRows(file: string, size: number): AsyncGenerator<BulkRow> {
  const fh = await fs.promises.open(file, 'r')
  try {
    const zip = await zipEntries(fh, size)
    const text = (name: string) => zipText(file, fh, zip.get(name)!)
    if (!zip.has('xl/workbook.xml')) throw bad(zip.has('xl/workbook.bin') ? 'This is a binary Excel file (.xlsb). In Excel choose Save As, Excel Workbook (.xlsx), then upload it.' : 'This is not an Excel file. Use Excel (.xlsx, .xls) or CSV.')
    const wb = await whole(text('xl/workbook.xml'))
    const rels = new Map([...(zip.has('xl/_rels/workbook.xml.rels') ? await whole(text('xl/_rels/workbook.xml.rels')) : '').matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/g)].map(m => [attr(m[1]!, 'Id') ?? '', (attr(m[1]!, 'Target') ?? '').replace(/^\/?(xl\/)?/, 'xl/')]))
    const base1904 = /date1904\s*=\s*["'](1|true)/.test(wb)
    const strings = new TextStore()
    if (zip.has('xl/sharedStrings.xml')) for await (const batch of elements(text('xl/sharedStrings.xml'), 'si')) for (const si of batch) strings.add(richText(si))
    strings.flush()
    const dateStyles = new Set<number>()
    if (zip.has('xl/styles.xml')) {
      const xml = await whole(text('xl/styles.xml'))
      const codes = new Map([...xml.matchAll(/<(?:\w+:)?numFmt\b([^>]*)>/g)].map(m => [Number(attr(m[1]!, 'numFmtId')), unescapeXml(attr(m[1]!, 'formatCode') ?? '')]))
      const xfs = /<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(xml)?.[1] ?? ''
      ;[...xfs.matchAll(/<(?:\w+:)?xf\b([^>]*)>/g)].forEach((m, i) => { const id = Number(attr(m[1]!, 'numFmtId') ?? 0); if (isDateFormat(id, codes.get(id))) dateStyles.add(i) })
    }
    const cellRe = /<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g
    for (const m of wb.matchAll(/<(?:\w+:)?sheet\b([^>]*)>/g)) {
      const path = rels.get(attr(m[1]!, '(?:\\w+:)?id') ?? '') ?? ''
      const sheet = unescapeXml(attr(m[1]!, 'name') ?? 'Sheet')
      if (!zip.has(path) || !/worksheets?\//i.test(path)) continue
      for await (const batch of elements(text(path), 'row')) for (const row of batch) {
        const cells: string[] = []
        for (const c of row.slice(Math.max(0, row.search(/<(?:\w+:)?row\b/))).matchAll(cellRe)) {
          const tag = c[1] ?? '', body = c[2] ?? ''
          const ref = attr(tag, 'r') ?? ''
          let col = 0
          for (let i = 0, ch: number; (ch = ref.charCodeAt(i) - 64) >= 1 && ch <= 26; i++) col = col * 26 + ch
          col = col ? col - 1 : cells.length
          if (col > 16_383) continue
          const t = attr(tag, 't'), v = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1]
          let out = ''
          if (t === 'inlineStr') out = richText(body)
          else if (v === undefined) out = ''
          else if (t === 's') out = strings.get(Number(v))
          else if (t === 'b') out = v === '1' ? 'Yes' : 'No'
          else if (t === 'str' || t === 'd' || t === 'e') out = unescapeXml(v)
          else out = dateStyles.has(Number(attr(tag, 's') ?? -1)) ? serialDate(Number(v), base1904) : plainNumber(Number(v), v)
          while (cells.length < col) cells.push('')
          cells[col] = out.trim()
        }
        yield { sheet, cells }
      }
    }
  } finally { await fh.close() }
}
/** 9.71501234567E11 → 971501234567, and 0.1+0.2 noise cut to what Excel shows. */
const plainNumber = (n: number, raw: string) => (Number.isFinite(n) ? String(Number.isInteger(n) ? n : Number(n.toPrecision(15))) : raw)

// ── text ─────────────────────────────────────────────────────────────────────
async function* fileText(file: string, head: Buffer): AsyncGenerator<string> {
  const enc = head[0] === 0xff && head[1] === 0xfe ? 'utf-16le' : head[0] === 0xfe && head[1] === 0xff ? 'utf-16be' : null
  let name = enc ?? 'utf-8'
  if (!enc) {
    // A character may be cut at the end of the sample, so the check runs as a stream.
    try { new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true }) } catch { name = 'windows-1252' }
  }
  const dec = new TextDecoder(name)
  for await (const c of fs.createReadStream(file, { highWaterMark: 256 * 1024 })) yield dec.decode(c as Buffer, { stream: true })
  yield dec.decode()
}
async function* csvRows(text: AsyncIterable<string>): AsyncGenerator<BulkRow> {
  let sep = '', cell = '', cells: string[] = [], quoted = false, quoteSeen = false, any = false
  const row = () => { cells.push(cell.trim()); const r = cells; cells = []; cell = ''; any = false; return r }
  for await (const t of text) {
    let i = 0
    if (!sep) {
      const line = t.replace(/"[^"]*"/g, '').split(/\r?\n/).slice(0, 5).join('\n')
      const n = [',', '\t', ';', '|'].map(s => [s, line.split(s).length] as const).sort((a, b) => b[1] - a[1])
      sep = n[0]![1] > 1 ? n[0]![0] : ','
      const hint = /^\uFEFF?sep=(.)\r?\n/i.exec(t)
      if (hint) { sep = hint[1]!; i = hint[0].length }
      else if (t.charCodeAt(0) === 0xfeff) i = 1
    }
    for (; i < t.length; i++) {
      const ch = t[i]!
      if (quoted) {
        if (quoteSeen) {
          quoteSeen = false
          if (ch === '"') { cell += '"'; continue }
          quoted = false // the quote before this character closed the cell
        } else if (ch === '"') { quoteSeen = true; continue }
        else { cell += ch; continue }
      }
      if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; any = true }
      else if (ch === sep) { cells.push(cell.trim()); cell = ''; any = true }
      else if (ch === '\n') yield { sheet: '', cells: row() }
      else if (ch !== '\r') { cell += ch; any = true }
    }
  }
  if (any || cells.length) yield { sheet: '', cells: row() }
}
async function* htmlRows(text: AsyncIterable<string>): AsyncGenerator<BulkRow> {
  for await (const batch of elements(text, 'tr')) for (const tr of batch) {
    const cells = tr.slice(Math.max(0, tr.toLowerCase().lastIndexOf('<tr'))).split(/<t[dh]\b[^>]*>/i).slice(1).map(c => unescapeXml(c.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim())
    if (cells.length) yield { sheet: '', cells }
  }
}

// ── old Excel (.xls, BIFF8). It holds at most 65,536 rows a sheet, so it is read in one go. ──
function* xlsRows(b: Buffer): Generator<BulkRow> {
  const sector = 1 << b.readUInt16LE(30), at = (s: number) => (s + 1) * sector
  const fatSectors: number[] = []
  for (let i = 0; i < 109; i++) { const s = b.readInt32LE(76 + i * 4); if (s >= 0) fatSectors.push(s) }
  for (let s = b.readInt32LE(68), guard = 0; s >= 0 && guard++ < 1e5; s = b.readInt32LE(at(s) + sector - 4)) for (let i = 0; i < sector / 4 - 1; i++) { const f = b.readInt32LE(at(s) + i * 4); if (f >= 0) fatSectors.push(f) }
  const next = (s: number) => { const f = fatSectors[Math.floor(s / (sector / 4))]; return f === undefined ? -2 : b.readInt32LE(at(f) + (s % (sector / 4)) * 4) }
  const chain = (s: number) => { const out: Buffer[] = []; const seen = new Set<number>(); while (s >= 0 && !seen.has(s)) { seen.add(s); out.push(b.subarray(at(s), at(s) + sector)); s = next(s) } return Buffer.concat(out) }
  const dir = chain(b.readInt32LE(48))
  let book: Buffer | null = null, mini = Buffer.alloc(0)
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const name = dir.toString('utf16le', p, p + Math.max(0, dir.readUInt16LE(p + 64) - 2)), start = dir.readInt32LE(p + 116), size = dir.readUInt32LE(p + 120)
    if (p === 0) mini = size ? chain(start) : mini
    if (name === 'EncryptedPackage') throw bad('This Excel file has a password. Remove the password in Excel and upload it again.')
    if (/^(workbook|book)$/i.test(name)) {
      if (size >= 4096) book = chain(start).subarray(0, size)
      else {
        const miniFat = chain(b.readInt32LE(60)), parts: Buffer[] = []
        for (let s = start; s >= 0 && parts.length * 64 < size; s = miniFat.readInt32LE(s * 4)) parts.push(mini.subarray(s * 64, s * 64 + 64))
        book = Buffer.concat(parts).subarray(0, size)
      }
    }
  }
  const old = () => bad('This old Excel file cannot be read. In Excel choose Save As, Excel Workbook (.xlsx), then upload it.')
  if (!book || book.readUInt16LE(4) !== 0x0600) throw old()
  const records: { type: number; data: Buffer; pos: number }[] = []
  for (let p = 0; p + 4 <= book.length;) { const len = book.readUInt16LE(p + 2); records.push({ type: book.readUInt16LE(p), data: book.subarray(p + 4, p + 4 + len), pos: p }); p += 4 + len }
  if (records.some(r => r.type === 0x2f)) throw bad('This Excel file has a password. Remove the password in Excel and upload it again.')
  const strings: string[] = [], sheets = new Map<number, string>(), formats = new Map<number, string>(), xf: number[] = []
  let base1904 = false
  const shortText = (d: Buffer, p: number, len: number) => (d[p]! & 1 ? d.toString('utf16le', p + 1, p + 1 + len * 2) : d.toString('latin1', p + 1, p + 1 + len))
  for (let i = 0; i < records.length; i++) {
    const { type, data } = records[i]!
    if (type === 0x85) sheets.set(data.readUInt32LE(0), shortText(data, 7, data[6]!))
    else if (type === 0x22) base1904 = data.readUInt16LE(0) === 1
    else if (type === 0x41e) formats.set(data.readUInt16LE(0), shortText(data, 4, data.readUInt16LE(2)))
    else if (type === 0xe0) xf.push(data.readUInt16LE(2))
    else if (type === 0xfc) {
      // The text table runs over CONTINUE records; a text cut by a record goes on after a fresh width byte.
      const parts = [data]; while (records[i + 1]?.type === 0x3c) parts.push(records[++i]!.data)
      let part = 0, p = 8
      const fix = () => { while (part < parts.length && p >= parts[part]!.length) { p -= parts[part]!.length; part++ } return part < parts.length }
      for (let n = data.readUInt32LE(4); n > 0 && fix(); n--) {
        let left = parts[part]!.readUInt16LE(p), flags = parts[part]![p + 2]!, s = ''
        p += 3
        const runs = flags & 8 ? (p += 2, parts[part]!.readUInt16LE(p - 2)) : 0, ext = flags & 4 ? (p += 4, parts[part]!.readUInt32LE(p - 4)) : 0
        while (left > 0) {
          if (p >= parts[part]!.length) { if (++part >= parts.length) break; flags = parts[part]![0]!; p = 1 }
          const width = flags & 1 ? 2 : 1, take = Math.min(left, Math.floor((parts[part]!.length - p) / width))
          if (!take) break
          s += parts[part]!.toString(width === 2 ? 'utf16le' : 'latin1', p, p + take * width)
          p += take * width; left -= take
        }
        p += runs * 4 + ext
        strings.push(s)
      }
    }
  }
  const show = (n: number, style: number) => { const id = xf[style] ?? 0; return isDateFormat(id, formats.get(id)) ? serialDate(n, base1904) : plainNumber(n, String(n)) }
  const rk = (d: Buffer, p: number) => { const v = d.readInt32LE(p); let n: number; if (v & 2) n = v >> 2; else { const x = Buffer.alloc(8); x.writeInt32LE(v & ~3, 4); n = x.readDoubleLE(0) } return v & 1 ? n / 100 : n }
  let sheet: string | null = null, current = -1, cells: string[] = [], formula: [number, number] | null = null
  for (const { type, data, pos } of records) {
    if (type === 0x809) { sheet = sheets.get(pos) ?? null; current = -1; continue }
    if (sheet === null) continue
    if (type === 0x0a) { if (current >= 0) yield { sheet, cells }; cells = []; current = -1; continue }
    const set = (col: number, v: string) => { while (cells.length < col) cells.push(''); cells[col] = v.trim() }
    if (type === 0x207) { if (formula) set(formula[1], shortText(data, 2, data.readUInt16LE(0))); formula = null; continue }
    if (![0xfd, 0x203, 0x27e, 0xbd, 0x204, 0x06, 0x205].includes(type)) continue
    const row = data.readUInt16LE(0), col = data.readUInt16LE(2)
    if (row !== current) { if (current >= 0) yield { sheet, cells }; cells = []; current = row }
    if (type === 0xfd) set(col, strings[data.readUInt32LE(6)] ?? '')
    else if (type === 0x203) set(col, show(data.readDoubleLE(6), data.readUInt16LE(4)))
    else if (type === 0x27e) set(col, show(rk(data, 6), data.readUInt16LE(4)))
    else if (type === 0xbd) for (let c = col, p = 4; p + 6 <= data.length - 2; c++, p += 6) set(c, show(rk(data, p + 2), data.readUInt16LE(p)))
    else if (type === 0x204) set(col, shortText(data, 8, data.readUInt16LE(6)))
    else if (type === 0x205) set(col, data[7] ? '' : data[6] ? 'Yes' : 'No')
    else if (data.readUInt16LE(12) === 0xffff) formula = data[6] === 0 ? [row, col] : null
    else set(col, show(data.readDoubleLE(6), data.readUInt16LE(4)))
  }
}

export async function* readBulkRows(file: string): AsyncGenerator<BulkRow> {
  const { size } = await fs.promises.stat(file)
  if (!size) throw bad('The file is empty.')
  const fh = await fs.promises.open(file, 'r')
  const head = Buffer.alloc(Math.min(size, 64 * 1024))
  try { await fh.read(head, 0, head.length, 0) } finally { await fh.close() }
  if (head.toString('latin1', 0, 4) === 'PK\x03\x04') return yield* xlsxRows(file, size)
  if (head.length > 512 && head.readUInt32BE(0) === 0xd0cf11e0) return yield* xlsRows(await fs.promises.readFile(file))
  if (head.toString('latin1', 0, 5) === '%PDF-') throw bad('A PDF cannot be read as a sheet. Use Excel (.xlsx, .xls) or CSV.')
  const utf16 = (head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff)
  if (!utf16 && head.includes(0)) throw bad('This file type cannot be read. Use Excel (.xlsx, .xls) or CSV.')
  if (/<table|<html/i.test(head.toString('latin1', 0, 4096))) return yield* htmlRows(fileText(file, head))
  yield* csvRows(fileText(file, head))
}

// ── which column is what ─────────────────────────────────────────────────────
const PHONE_HEAD = /phone|mobile|\bmob\b|\btel|\bcell|whats\s?app|contact\s*(no|num|#)|^(contact|number|numbers|no\.? ?1)$/i
const NAME_HEAD = /name|owner|client|customer|contact\s*person/i
/** The first phone number in a cell, as +971501234567, or '' when there is none. */
export function phoneOf(cell: string): string {
  for (const part of cell.replace(/^\s*['’`]/, '').split(/[/,;|\n]|\bor\b|&/i)) {
    if (/^\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[.-]\d{1,2}[.-]\d{2,4})/.test(part)) continue
    const raw = part.replace(/^\s*[a-z :.()]*/i, m => (m.includes('(') ? '(' : '')).trim()
    if (!/^\+?[\d\s().-]+$/.test(raw)) continue
    let d = raw.replace(/\(0\)/, '').replace(/\D/g, '').replace(/^00/, '')
    if (/^0?5\d{8}$/.test(d)) d = `971${d.replace(/^0/, '')}`
    else if (/^0[2-9]\d{7}$/.test(d)) d = `971${d.slice(1)}`
    else if (/^9710\d{8,9}$/.test(d)) d = `971${d.slice(4)}`
    if (d.length >= 9 && d.length <= 15 && !d.startsWith('0')) return `+${d}`
  }
  return ''
}
export interface SheetShape { headers: string[]; first: number; phone: number[]; name: number }
/** Finds the heading row, the phone columns (best first) and the name column from the first rows of a sheet. */
export function sheetShape(rows: string[][]): SheetShape {
  const width = Math.max(1, ...rows.map(r => r.length))
  const filled = (r: string[]) => r.filter(Boolean).length
  let h = rows.slice(0, 15).findIndex(r => !r.some(c => phoneOf(c)) && r.some(c => PHONE_HEAD.test(c)))
  if (h < 0) h = rows.slice(0, 15).findIndex((r, i) => filled(r) > 1 && !r.some(c => phoneOf(c)) && !!rows[i + 1]?.some(c => phoneOf(c)))
  const head = h >= 0 ? rows[h]! : []
  const body = rows.slice(h + 1)
  const headers = Array.from({ length: width }, (_, i) => head[i] || `Column ${i + 1}`)
  const hits = headers.map((_, i) => body.filter(r => phoneOf(r[i] ?? '')).length)
  const phone = headers.map((_, i) => i).filter(i => hits[i]! > 0 && (PHONE_HEAD.test(headers[i]!) || !headers.some((x, j) => PHONE_HEAD.test(x) && hits[j]! > 0))).sort((a, b) => hits[b]! - hits[a]! || a - b)
  let name = headers.findIndex((x, i) => NAME_HEAD.test(x) && !PHONE_HEAD.test(x) && !phone.includes(i) && !/project|building|community|developer|area|company/i.test(x))
  if (name < 0 && h < 0) name = headers.findIndex((_, i) => !phone.includes(i) && body.some(r => /[a-z\u0600-\u06ff]{2}/i.test(r[i] ?? '')))
  return { headers, first: h + 1, phone, name }
}
