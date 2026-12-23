// The bank statement reader against different bank layouts. Every statement is made here, so each answer is known to the fils.
import assert from 'node:assert/strict'
import { PDFDocument, StandardFonts } from 'pdf-lib'

process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-statement-secret-0123456789'

interface T { date: string; text: string; debit: number; credit: number; balance: number }
const START = 12_000.5
function sample(from = 4, months = 6): T[] {
  let bal = START
  const out: T[] = []
  for (let m = from; m < from + months; m++) {
    for (const [d, text, debit, credit] of [[2, 'SALARY ACME TRADING WPS', 0, 21_500.25], [5, 'PERSONAL LOAN EMI', 3_200, 0], [11, 'POS CARREFOUR 4412 DUBAI', 388.4 + m, 0], [16, 'TRANSFER FROM OWN ACCOUNT', 0, 1_000], [22, 'RENT PAYMENT', 7_000, 0], [27, 'ATM WITHDRAWAL MARINA', 1_500, 0]] as const) {
      bal = Math.round((bal + credit - debit) * 100) / 100
      out.push({ date: `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, text, debit, credit, balance: bal })
    }
  }
  return out
}
const n = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const parts = (d: string) => [d.slice(8), d.slice(5, 7), d.slice(0, 4)] as const
const dmy = (d: string) => parts(d).join('/')
const mdy = (d: string) => { const [a, b, y] = parts(d); return `${b}/${a}/${y}` }
const dMon = (d: string) => { const [a, b, y] = parts(d); return `${a} ${M[+b - 1]} ${y}` }
const dMonYy = (d: string) => { const [a, b, y] = parts(d); return `${a}-${M[+b - 1]}-${y.slice(2)}` }
const arabic = (s: string) => s.replace(/\d/g, d => String.fromCharCode(0x660 + +d)).replace(/,/g, '٬').replace(/\./g, '٫')
const csv = (rows: (string | number)[][]) => Buffer.from(rows.map(r => r.map(c => (/[",]/.test(String(c)) ? `"${c}"` : c)).join(',')).join('\n'))
/** Prints rows as a PDF table; the amounts are aligned to the right, as banks do. */
async function pdf(rows: string[][], xs: number[], right: number[]) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < rows.length; i += 30) {
    const page = doc.addPage([595, 842])
    rows.slice(i, i + 30).forEach((r, k) => r.forEach((t, c) => t && page.drawText(t, { x: right.includes(c) ? xs[c]! - font.widthOfTextAtSize(t, 9) : xs[c]!, y: 790 - k * 22, size: 9, font })))
  }
  return Buffer.from(await doc.save())
}

async function main() {
  const { readStatement } = await import('../src/server/domain/statement-read')
  const now = new Date('2026-10-20T08:00:00Z'), t = sample()
  const month = (key: string) => t.filter(x => x.date.startsWith(key))
  const check = async (label: string, buf: Buffer, name: string, mime = '', opt: { proven?: boolean } = {}) => {
    const r = await readStatement(buf, name, mime, now)
    assert.equal(r.lines, t.length, `${label}: lines`)
    assert.deepEqual(r.months.map(m => m.credits), Array(6).fill(21_500.25), `${label}: money in, without own transfers`)
    assert.deepEqual(r.months.map(m => m.minBalance), ['04', '05', '06', '07', '08', '09'].map(m => month(`2026-${m}`).at(-1)!.balance), `${label}: balance at month end`)
    assert.equal(r.salary?.average, 21_500, label)
    assert.equal(r.checks.find(c => c.key === 'adds_up')!.ok, opt.proven ?? true, `${label}: ${r.checks[0]!.detail}`)
    return r
  }

  // spreadsheets
  const r = await check('csv', csv([['Date', 'Description', 'Debit', 'Credit', 'Balance'], ['', 'Opening Balance', '', '', START], ...t.map(x => [dmy(x.date), x.text, x.debit || '', x.credit || '', x.balance])]), 'a.csv')
  assert.deepEqual(r.period, { from: '2026-04-01', to: '2026-09-30' })
  assert.match(r.checks.find(c => c.key === 'regular')!.detail, /personal loan emi 3,200/)
  assert.equal(r.checks.find(c => c.key === 'recent')!.ok, true)
  await check('newest first, credit column first', csv([['Txn date', 'Value date', 'Details', 'Credit', 'Debit', 'Balance'], ...[...t].reverse().map(x => [dMon(x.date), dMon(x.date), x.text, x.credit ? n(x.credit) : '', x.debit ? n(x.debit) : '', n(x.balance)])]), 'b.csv')
  await check('month first', csv([['Date', 'Description', 'Withdrawals', 'Deposits', 'Balance'], ...t.map(x => [mdy(x.date), x.text, x.debit || '', x.credit || '', x.balance])]), 'c.csv')
  // no balance column: the headings decide, and nothing can be proven
  const flat = await readStatement(csv([['Date', 'Description', 'Debit', 'Credit'], ...t.map(x => [dmy(x.date), x.text, x.debit || '', x.credit || ''])]), 'd.csv', '', now)
  assert.deepEqual(flat.months.map(m => m.credits), Array(6).fill(21_500.25))
  assert.equal(flat.months[0]!.minBalance, null)
  assert.equal(flat.checks[0]!.ok, false)

  // PDFs
  const head = ['Date', 'Description', 'Debit', 'Credit', 'Balance']
  await check('pdf with columns', await pdf([['', 'Statement period 01/04/2026 to 30/09/2026'], head, ...t.map(x => [dMonYy(x.date), x.text, x.debit ? n(x.debit) : '', x.credit ? n(x.credit) : '', n(x.balance)])], [40, 110, 380, 460, 550], [2, 3, 4]), 'e.pdf', 'application/pdf')
  await check('one amount column with CR and DR', await pdf([['Date', 'Particulars', 'Amount', 'Balance'], ...t.map(x => [dmy(x.date), x.text, `${n(x.debit || x.credit)} ${x.credit ? 'CR' : 'DR'}`, `${n(x.balance)} CR`])], [40, 110, 430, 550], [2, 3]), 'f.pdf', 'application/pdf')

  // plain text, as a photo is read: no columns, a description over two lines, Arabic digits
  await check('text', Buffer.from([`Opening balance ${n(START)}`, ...t.flatMap(x => [`${dmy(x.date)} ${x.text} ${n(x.debit || x.credit)} ${n(x.balance)}`, 'Ref note of the bank'])].join('\n')), 'g.txt', 'text/plain')
  await check('Arabic digits', Buffer.from([`الرصيد الافتتاحي ${arabic(n(START))}`, ...t.map(x => `${arabic(dmy(x.date))} ${x.text} ${arabic(n(x.debit || x.credit))} ${arabic(n(x.balance))}`)].join('\n')), 'h.txt', 'text/plain')

  // a misread figure is reported, not hidden
  const wrong = await readStatement(Buffer.from([`Opening balance ${n(START)}`, ...t.map((x, i) => `${dmy(x.date)} ${x.text} ${n((x.debit || x.credit) + (i === 4 ? 70 : 0))} ${n(x.balance)}`)].join('\n')), 'i.txt', 'text/plain', now)
  assert.match(wrong.checks[0]!.detail, /^1 of 36 lines/)
  // returned cheque, overdraft, one payer who is not an employer
  const risk = await readStatement(csv([['Date', 'Description', 'Debit', 'Credit', 'Balance'], ['01/09/2026', 'Opening balance', '', '', '500.00'], ['03/09/2026', 'CHQ 000123 RETURNED UNPAID', '2,000.00', '', '-1,500.00'], ['09/09/2026', 'NOOR CONSULTING FZE', '', '9,000.00', '7,500.00']]), 'j.csv', '', now)
  assert.equal(risk.returnedCheques, 1)
  assert.deepEqual(risk.checks.filter(c => !c.ok).map(c => c.key), ['returned', 'balance', 'payer', 'recent'])

  await assert.rejects(readStatement(Buffer.from('hello there\nno money here'), 'k.txt', 'text/plain', now), /No transactions/)
  console.log('statement-read: 8 layouts and 3 cases, all checks passed')
}
main().then(() => process.exit(0), e => { console.error(e); process.exit(1) })
