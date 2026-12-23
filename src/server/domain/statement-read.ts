/**
 * Reads a client's bank statement (PDF, scan, photo, Excel, CSV or Word) into monthly figures for the mortgage desk.
 * It does not depend on the bank's layout: the running balance says which amount moved and in which direction, and the
 * column headings are only used where the balance cannot tell. Nothing is kept: the file is read and forgotten.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { extractText } from '../ocr'
import { bad } from '../util'
import { readBulkRows } from './bulk-rows'

const require = createRequire(import.meta.url)
const MAX_PAGES = 200, MAX_LINES = 50_000, DAY = 86_400_000

/** A piece of text and where it stands on the line (page points, or the column number of a sheet). x is NaN in plain text. */
interface Cell { text: string; x: number; num?: number }
type Line = Cell[]
interface Amount { value: number; x: number; mark: 'cr' | 'dr' | null }
interface Entry { date: string; text: string; amounts: Amount[] }
interface Move { date: string; text: string; credit: number; debit: number; balance: number | null; proven: boolean }

// ── words and numbers ────────────────────────────────────────────────────────
const latin = (s: string) => s.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0)).replace(/٫/g, '.').replace(/٬/g, ',').replace(/\u00a0/g, ' ')
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const two = (n: number) => String(n).padStart(2, '0')
const r2 = (n: number) => Math.round(n * 100) / 100
const iso = (y: number, m: number, d: number) => {
  const year = y < 100 ? 2000 + y : y
  return m >= 1 && m <= 12 && d >= 1 && d <= new Date(year, m, 0).getDate() && year > 1999 && year < 2100 ? `${year}-${two(m)}-${two(d)}` : ''
}
const DATE = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b|\b(\d{1,2})[-/. ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/., ]*(\d{4}|\d{2})\b|\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/gi
function datesIn(s: string, monthFirst: boolean): { iso: string; at: number; raw: string }[] {
  const out: { iso: string; at: number; raw: string }[] = []
  for (const m of s.matchAll(DATE)) {
    const day = m[1] ? iso(+m[1], +m[2]!, +m[3]!) : m[5] ? iso(+m[6]!, MONTHS.indexOf(m[5].toLowerCase()) + 1, +m[4]!) : monthFirst ? iso(+m[9]!, +m[7]!, +m[8]!) : iso(+m[9]!, +m[8]!, +m[7]!)
    if (day) out.push({ iso: day, at: m.index, raw: m[0] })
  }
  return out
}
const AMOUNT = /(\()?([-+])?\s?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{2})(?!\d)(\))?(-)?\s?(cr|dr)?\b/gi
function amountsIn(line: Line): Amount[] {
  const out: Amount[] = []
  for (const c of line) {
    if (c.num !== undefined) { out.push({ value: c.num, x: c.x, mark: null }); continue }
    const text = c.text.replace(DATE, m => ' '.repeat(m.length))
    for (const m of text.matchAll(AMOUNT)) {
      const mark = m[6]?.toLowerCase() as 'cr' | 'dr' | undefined
      const minus = m[1] || m[2] === '-' || m[5]
      out.push({ value: (minus ? -1 : 1) * Number(m[3]!.replace(/,/g, '')), x: c.x, mark: mark ?? null })
    }
    if (/^\s*(cr|dr)\.?\s*$/i.test(text) && out.length) out[out.length - 1]!.mark = text.trim().slice(0, 2).toLowerCase() as 'cr' | 'dr'
  }
  return out
}

const OPENING = /opening balance|balance (brought|b\/?f)|brought forward|previous balance|الرصيد الافتتاحي|رصيد افتتاحي/i
const NOT_A_MOVE = /closing balance|carried forward|balance c\/?f|total (debit|credit|withdraw|deposit)|statement (period|date)|الرصيد الختامي/i
const MONEY_IN = /salary|payroll|\bwps\b|deposit|inward|\bcredit\b|transfer from|received|refund|راتب|إيداع|ايداع|حوالة واردة/i
const SALARY = /salary|payroll|\bwps\b|راتب|رواتب/i
const RETURNED = /(cheque|chq|check)\b.*(return|unpaid|bounce|dishono)|(return|unpaid|bounce|dishono)\w*.*\b(cheque|chq|check)\b|insufficient fund|شيك مرتجع/i
const OWN_MONEY = /own (account|a\/?c)|between (my |own )?accounts|self transfer/i

// ── from the file to lines ───────────────────────────────────────────────────
async function pdfLines(buf: Buffer): Promise<Line[]> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const fonts = path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts') + '/'
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, standardFontDataUrl: fonts, verbosity: 0 })
  try {
    const doc = await task.promise.catch((e: any) => {
      throw bad(e?.name === 'PasswordException' ? 'This PDF has a password. Open it, save it again without the password, then upload that copy.' : 'This PDF is damaged and cannot be opened.')
    })
    if (doc.numPages > MAX_PAGES) throw bad(`This PDF has ${doc.numPages} pages. Upload up to ${MAX_PAGES} pages at a time.`)
    const out: Line[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const words = ((await page.getTextContent()).items as any[]).filter(i => i.str?.trim()).map(i => ({ text: latin(i.str), x: i.transform[4] + i.width, left: i.transform[4], y: i.transform[5] }))
      words.sort((a, b) => b.y - a.y || a.left - b.left)
      let row: typeof words = []
      const close = () => { if (row.length) out.push(row.sort((a, b) => a.left - b.left).map(({ text, x }) => ({ text, x }))); row = [] }
      for (const w of words) { if (row.length && Math.abs(row[0]!.y - w.y) > 3) close(); row.push(w) }
      close()
      page.cleanup()
    }
    return out
  } finally {
    await task.destroy().catch(() => {})
  }
}
async function sheetLines(buf: Buffer): Promise<Line[]> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statement-'))
  try {
    const file = path.join(dir, 'statement')
    fs.writeFileSync(file, buf, { mode: 0o600 })
    const out: Line[] = []
    for await (const r of readBulkRows(file)) {
      if (out.length >= MAX_LINES) throw bad('This file has too many rows for a bank statement.')
      out.push(r.cells.flatMap((raw, i) => {
        const text = latin(String(raw ?? '')).trim()
        if (!text) return []
        const plain = text.replace(/,/g, '')
        // A long whole number is an account or reference number, not an amount.
        return [/^-?\d+(\.\d+)?$/.test(plain) && plain.length < 13 ? { text, x: i, num: Number(plain) } : { text, x: i }]
      }))
    }
    return out
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// ── from lines to movements ──────────────────────────────────────────────────
interface Columns { debit: number; credit: number; balance: number }
function columnsOf(line: Line): Columns | null {
  const at = (re: RegExp) => line.find(c => c.text.length < 40 && re.test(c.text))?.x ?? NaN
  const c = { debit: at(/debit|withdraw|paid out|money out|^dr\.?$|مدين/i), credit: at(/credit|deposit|paid in|money in|^cr\.?$|دائن/i), balance: at(/balance|الرصيد/i) }
  return Number.isNaN(c.debit) || Number.isNaN(c.credit) ? null : c
}

function readEntries(lines: Line[], monthFirst: boolean) {
  const entries: Entry[] = []
  let columns: Columns | null = null, opening: number | null = null
  for (const line of lines) {
    const text = line.map(c => c.text).join(' ')
    const head = columnsOf(line)
    if (head && !datesIn(text, monthFirst).length) { columns = head; continue }
    const amounts = amountsIn(line)
    if (OPENING.test(text) && amounts.length) { opening ??= signed(amounts[amounts.length - 1]!); continue }
    const first = datesIn(text, monthFirst)[0]
    if (first && first.at < 25 && amounts.length && !NOT_A_MOVE.test(text)) entries.push({ date: first.iso, text: describe(text), amounts })
    // A second line of the same description.
    else if (!first && !amounts.length && entries.length && /\p{L}{3}/u.test(text) && !NOT_A_MOVE.test(text)) { const e = entries[entries.length - 1]!; if (e.text.length < 160) e.text += ` ${text.trim()}` }
  }
  return { entries, columns, opening }
}
const describe = (text: string) => text.replace(DATE, ' ').replace(AMOUNT, ' ').replace(/\s+/g, ' ').trim()
/** A balance marked DR is money owed to the bank. */
const signed = (a: Amount) => (a.mark === 'dr' ? -Math.abs(a.value) : a.value)

function resolve(entries: Entry[], columns: Columns | null, opening: number | null): Move[] {
  let prev = opening
  const hasBalance = columns ? !Number.isNaN(columns.balance) : entries.filter(e => e.amounts.length > 1).length > entries.length / 2
  return entries.map(e => {
    const list = [...e.amounts]
    const balance = hasBalance && (list.length > 1 || (columns && list.length === 1 && near(list[0]!.x, columns) === 'balance')) ? signed(list.pop()!) : null
    let credit = 0, debit = 0, proven = false
    const moved = balance !== null && prev !== null ? r2(balance - prev) : null
    const hit = moved === null ? undefined : list.find(a => a.value !== 0 && Math.abs(Math.abs(a.value) - Math.abs(moved)) < 0.011)
    if (hit && moved) {
      proven = true
      if (moved > 0) credit = moved
      else debit = -moved
    } else {
      const a = list.find(v => v.value !== 0)
      if (a) {
        const side = a.mark ?? (columns && Number.isFinite(a.x) ? (near(a.x, columns) === 'credit' ? 'cr' : 'dr') : a.value < 0 ? 'dr' : moved ? (moved > 0 ? 'cr' : 'dr') : MONEY_IN.test(e.text) ? 'cr' : 'dr')
        if (side === 'cr') credit = Math.abs(a.value)
        else debit = Math.abs(a.value)
      }
    }
    prev = balance ?? (prev === null ? null : r2(prev + credit - debit))
    return { date: e.date, text: e.text, credit, debit, balance: prev, proven }
  })
}
const near = (x: number, c: Columns) => (Object.entries(c) as [keyof Columns, number][]).filter(([, at]) => !Number.isNaN(at)).sort((a, b) => Math.abs(a[1] - x) - Math.abs(b[1] - x))[0]![0]

/** Statements run oldest first or newest first: the order in which the balances add up is the right one. */
function movesOf(lines: Line[], monthFirst: boolean) {
  const { entries, columns, opening } = readEntries(lines, monthFirst)
  const score = (m: Move[]) => m.filter(x => x.proven).length
  const down = resolve(entries, columns, opening), up = resolve([...entries].reverse(), columns, opening)
  const newestFirst = score(up) > score(down) || (score(up) === score(down) && entries.length > 1 && entries[0]!.date > entries[entries.length - 1]!.date)
  const moves = newestFirst ? up : down
  // Without a printed opening balance there is nothing to prove the first line with.
  if (opening === null && moves[0]?.balance != null && moves.length > 1) moves[0].proven = true
  return { moves, proven: score(moves), opening: opening ?? (moves[0]?.balance != null ? r2(moves[0].balance - moves[0].credit + moves[0].debit) : null) }
}

// ── from movements to monthly figures ────────────────────────────────────────
const money = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const shown = (d: string) => d.split('-').reverse().join('/')
const payerOf = (t: string) => t.toLowerCase().replace(/\S*\d\S*/g, ' ').replace(/[^\p{L} ]/gu, ' ').split(/\s+/).filter(w => w.length > 2).slice(0, 3).join(' ')
const byKey = <T,>(list: T[], key: (t: T) => string) => { const m = new Map<string, T[]>(); for (const t of list) { const k = key(t); if (k) (m.get(k) ?? m.set(k, []).get(k)!).push(t) } return m }

export function monthlyFigures(moves: Move[], opening: number | null, period: { from: string; to: string }, today: string) {
  const months: { month: string; credits: number; minBalance: number | null; avgBalance: number | null; partial: boolean }[] = []
  let balance = opening, lowest: number | null = opening
  for (let key = period.from.slice(0, 7); key <= period.to.slice(0, 7); ) {
    const [y, m] = [+key.slice(0, 4), +key.slice(5, 7)], days = new Date(y, m, 0).getDate()
    const from = key === period.from.slice(0, 7) ? +period.from.slice(8) : 1, to = key === period.to.slice(0, 7) ? +period.to.slice(8) : days
    const mine = moves.filter(x => x.date.startsWith(key))
    let sum = 0, known = true
    for (let d = from; d <= to; d++) {
      for (const x of mine) if (+x.date.slice(8) === d) balance = x.balance
      if (balance === null) known = false
      else { sum += Math.round(balance * 100); lowest = lowest === null ? balance : Math.min(lowest, balance) }
    }
    months.push({ month: `${MONTHS[m - 1]![0]!.toUpperCase()}${MONTHS[m - 1]!.slice(1)} ${y}`, credits: r2(mine.filter(x => !OWN_MONEY.test(x.text)).reduce((s, x) => s + x.credit, 0)), minBalance: balance, avgBalance: known ? r2(sum / 100 / (to - from + 1)) : null, partial: to - from + 1 < days })
    key = m === 12 ? `${y + 1}-01` : `${y}-${two(m + 1)}`
  }
  const salaries = moves.filter(x => x.credit && SALARY.test(x.text)), salaryMonths = byKey(salaries, x => x.date.slice(0, 7)).size
  const returned = moves.filter(x => RETURNED.test(x.text))
  const regular = [...byKey(moves.filter(x => x.debit >= 500), x => payerOf(x.text))].flatMap(([description, list]) => {
    const amount = [...list].sort((a, b) => a.debit - b.debit)[Math.floor(list.length / 2)]!.debit
    const times = byKey(list.filter(x => Math.abs(x.debit - amount) <= amount * 0.05), x => x.date.slice(0, 7)).size
    return times >= 3 ? [{ description, amount, months: times }] : []
  }).sort((a, b) => b.amount - a.amount).slice(0, 6)
  const income = moves.filter(x => x.credit && !OWN_MONEY.test(x.text)), total = income.reduce((s, x) => s + x.credit, 0)
  const top = [...byKey(income, x => payerOf(x.text) || 'unknown')].map(([name, l]) => ({ name, share: total ? Math.round(l.reduce((s, x) => s + x.credit, 0) / total * 100) : 0, salary: l.some(x => SALARY.test(x.text)) })).sort((a, b) => b.share - a.share)[0]
  const unproven = moves.filter(x => !x.proven), full = months.filter(m => !m.partial).length
  const age = Math.round((Date.parse(today) - Date.parse(period.to)) / DAY)
  return {
    months,
    salary: salaryMonths ? { months: salaryMonths, average: Math.round(salaries.reduce((s, x) => s + x.credit, 0) / salaryMonths) } : null,
    returnedCheques: returned.length,
    checks: [
      { key: 'adds_up', label: 'Figures read correctly', ok: !unproven.length, detail: unproven.length ? `${unproven.length} of ${moves.length} lines could not be proven with the printed balance, the first on ${shown(unproven[0]!.date)}. Compare them with the paper.` : 'Every line adds up to the printed balance.' },
      { key: 'returned', label: 'Returned cheques', ok: !returned.length, detail: returned.length ? `${returned.length} found, the last on ${shown(returned[returned.length - 1]!.date)}. The bank will ask why.` : 'None found.' },
      { key: 'regular', label: 'Loans and other monthly payments', ok: true, detail: regular.length ? `Paid in 3 months or more: ${regular.map(r => `${r.description} ${money(r.amount)}`).join(', ')}. Count the loans in the client’s debts.` : 'None found.' },
      { key: 'balance', label: 'Balance', ok: lowest === null || lowest >= 0, detail: lowest === null ? 'The statement shows no balance.' : lowest < 0 ? `The account went below zero, down to ${money(lowest)}.` : `The lowest balance was ${money(lowest)}.` },
      { key: 'payer', label: 'Who pays the client', ok: !top || top.salary || top.share <= 60, detail: top ? `“${top.name}” gives ${top.share}% of the money in.` : 'No money in was found.' },
      { key: 'recent', label: 'Six full and recent months', ok: full >= 6 && age <= 45, detail: `${full} full months, up to ${shown(period.to)}.${full < 6 ? ' Ask for more months.' : ''}${age > 45 ? ' Ask for a newer statement.' : ''}` },
    ],
  }
}

export async function readStatement(buf: Buffer, name: string, mime: string, now = new Date()) {
  const ext = path.extname(name).toLowerCase(), today = now.toISOString().slice(0, 10)
  let lines: Line[] = [], scanned = false
  if (['.xlsx', '.xlsm', '.xls', '.csv', '.tsv'].includes(ext)) lines = await sheetLines(buf)
  else {
    if (ext === '.pdf' || mime === 'application/pdf') lines = await pdfLines(buf)
    if (lines.length < 5) {
      const got = await extractText(buf, name, mime)
      scanned = got.method !== 'text'
      lines = latin(got.text).split(/\r?\n/).filter(l => l.trim()).map(text => [{ text, x: NaN }])
    }
  }
  if (lines.length > MAX_LINES) throw bad('This file has too many lines for a bank statement.')
  const text = lines.map(l => l.map(c => c.text).join(' ')).join('\n')
  // 04/25/2026 can only be month first; UAE banks print the day first.
  const monthFirst = [...text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}\b/g)].reduce((n, m) => n + (+m[2]! > 12 ? 1 : 0) - (+m[1]! > 12 ? 1 : 0), 0) > 0
  const { moves, opening } = movesOf(lines, monthFirst)
  if (!moves.length) throw bad('No transactions were found. Upload the statement as the PDF or Excel file from the bank app, or a clear photo of each page.')
  const dates = moves.map(m => m.date).sort(), first = dates[0]!, last = dates[dates.length - 1]!
  if (Date.parse(last) - Date.parse(first) > 5 * 366 * DAY) throw bad('The dates in this file are more than 5 years apart, so it was not read. Upload one statement at a time.')
  // The printed period, when it holds every line; else whole months where the lines reach near the month's ends.
  const printed = text.split('\n').slice(0, 40).map(l => datesIn(l, monthFirst)).find(d => d.length === 2 && d[0]!.iso <= first && d[1]!.iso >= last)
  const monthEnd = `${last.slice(0, 7)}-${two(new Date(+last.slice(0, 4), +last.slice(5, 7), 0).getDate())}`
  const period = printed ? { from: printed[0]!.iso, to: printed[1]!.iso } : { from: +first.slice(8) <= 7 ? `${first.slice(0, 7)}-01` : first, to: +last.slice(8) >= 20 && monthEnd <= today ? monthEnd : last }
  const currency = (/\b(USD|EUR|GBP|SAR|INR)\b/.exec(text.slice(0, 3000))?.[1] && !/\bAED\b|dirham/i.test(text.slice(0, 3000)) ? /\b(USD|EUR|GBP|SAR|INR)\b/.exec(text)![1]! : 'AED')
  return {
    currency, period, lines: moves.length, scanned, ...monthlyFigures(moves, opening, period, today),
    notes: [
      ...(printed ? [] : [`The statement does not print its period, so ${shown(period.from)} to ${shown(period.to)} was used.`]),
      ...(['AED', 'USD'].includes(currency) ? [] : [`This account is in ${currency}. Change the figures to AED before you use the result.`]),
    ],
  }
}
