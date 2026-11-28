// Amount in words for printed invoices and vouchers (US-style: "Eighty-six thousand two hundred fifty-eight").

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const SCALES = ['', ' thousand', ' million', ' billion', ' trillion']

function below1000(n: number): string {
  const parts: string[] = []
  if (n >= 100) { parts.push(`${ONES[Math.floor(n / 100)]} hundred`); n %= 100 }
  if (n >= 20) { parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '')) } else if (n > 0) parts.push(ONES[n])
  return parts.join(' ')
}

/** Whole number in lower-case words. Supports up to 999 trillion. */
export function integerInWords(n: number): string {
  if (!Number.isFinite(n)) return 'zero'
  n = Math.floor(Math.abs(n))
  if (n === 0) return 'zero'
  if (n >= 1e15) return String(n)
  const groups: string[] = []
  for (let i = 0; n > 0 && i < SCALES.length; i++, n = Math.floor(n / 1000)) {
    const g = n % 1000
    if (g) groups.unshift(below1000(g) + SCALES[i])
  }
  return groups.join(' ')
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export interface CurrencyWords { major: string; majorSingle?: string; minor: string; minorSingle?: string }
const CURRENCY_WORDS: Record<string, CurrencyWords> = {
  AED: { major: 'dirhams', majorSingle: 'dirham', minor: 'fils', minorSingle: 'fils' },
  USD: { major: 'US dollars', majorSingle: 'US dollar', minor: 'cents', minorSingle: 'cent' },
  EUR: { major: 'euros', majorSingle: 'euro', minor: 'cents', minorSingle: 'cent' },
  GBP: { major: 'pounds sterling', majorSingle: 'pound sterling', minor: 'pence', minorSingle: 'penny' },
  SAR: { major: 'riyals', majorSingle: 'riyal', minor: 'halalas', minorSingle: 'halala' },
  INR: { major: 'rupees', majorSingle: 'rupee', minor: 'paise', minorSingle: 'paisa' },
  CNY: { major: 'yuan', majorSingle: 'yuan', minor: 'fen', minorSingle: 'fen' },
  ZAR: { major: 'rand', majorSingle: 'rand', minor: 'cents', minorSingle: 'cent' },
  KES: { major: 'shillings', majorSingle: 'shilling', minor: 'cents', minorSingle: 'cent' },
  PKR: { major: 'rupees', majorSingle: 'rupee', minor: 'paisas', minorSingle: 'paisa' },
  USDT: { major: 'USDT', majorSingle: 'USDT', minor: 'cents', minorSingle: 'cent' },
}

/** "AED Six thousand eighty dirhams and twenty-five fils only." */
export function amountInWords(amount: number, currency = 'AED'): string {
  const num = Number(amount)
  const safeAmt = Number.isFinite(num) && Math.abs(num) < 1e13 ? Math.abs(num) : 0
  const value = Math.round((safeAmt + 1e-9) * 100)
  const major = Math.floor(value / 100), minor = value % 100
  const w = CURRENCY_WORDS[currency] ?? { major: currency, minor: 'cents', minorSingle: 'cent' }
  const majorWords = major === 1 ? (w.majorSingle ?? (w.major.endsWith('s') ? w.major.slice(0, -1) : w.major)) : w.major
  const minorWords = minor === 1 ? (w.minorSingle ?? w.minor) : w.minor
  let out = `${currency} ${cap(integerInWords(major))} ${majorWords}`
  if (minor) out += ` and ${integerInWords(minor)} ${minorWords}`
  return `${out} only.`.replace(/\s+/g, ' ')
}
