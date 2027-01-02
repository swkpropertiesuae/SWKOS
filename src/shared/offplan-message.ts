/**
 * The message that goes with every off-plan link, in the layout the Owner gave on 31/12/2026.
 * SWK OS and projects.swk.properties both use this file (tools/launch-pages/site/prepare.py copies it), so it imports nothing.
 */
export interface OffPlanFacts {
  title: string
  /** "Dubai South, Dubai" */
  place: string
  kind: string
  /** the line under the title, when the project has its own */
  line?: string
  homes: string[]
  /** advertised price for each kind of home */
  from?: [string, number][]
  /** one home for resale: start is its asking price */
  resale?: boolean
  /** one advertised starting price */
  start?: number | null
  /** middle of the registered sales, never shown as an offer */
  recent?: [string, number][]
  /** [percent, book | mid | hand | after] */
  plan: [number, string][]
  hand?: string
  eoi?: string
  high?: string[]
  more?: boolean
  /** the amenities belong to the whole community */
  shared?: boolean
  /** what the page has */
  see?: string
  end?: string
}
export interface MessageContact { name: string; phone: string; email: string }

/** A short price only when nothing is lost: "AED 1.65M" and "AED 525K", but "AED 1,234,567". */
const money = (n: number) => (n % (n >= 1e6 ? 1e4 : 1e3) ? `AED ${Math.round(n).toLocaleString('en-US')}` : short(n))
const short = (n: number) => (n >= 1e6 ? `AED ${Number((n / 1e6).toFixed(2))}M` : `AED ${Math.round(n / 1e3)}K`)
const home = (s: string) => s.replace(/^(\d+)[ -]?(?:bed(?:room)?s?|BR|BHK)\b.*$/i, '$1 BHK').replace(/^Villa or townhouse$/i, 'Villas & townhouses').replace(/^Office$/i, 'Offices').trim()
const THINGS: Record<string, string> = { Office: 'offices', Villa: 'villas and townhouses' }
const icon = (f: OffPlanFacts) =>
  f.kind === 'Office' ? '🏢' : /\b(islands?|marina|maritime|creek|palm|lagoons?|waterfront|mina|beach|canal|harbour|jaddaf|riverside)\b/i.test(f.place) ? '🌊' : f.kind === 'Villa' ? '🏡' : '🏙️'

const priceLine = (f: OffPlanFacts) =>
  f.resale ? (f.start ? money(f.start) : 'Ask us for the price')
    : f.from?.length ? f.from.map(([n, p]) => `${home(n)} from ${money(p)}`).join(' | ')
    : f.start ? `From ${money(f.start)}`
      : f.recent?.length ? `Recent registered sales: ${f.recent.map(([n, p]) => `${home(n)} about ${short(p)}`).join(' | ')} (a guide, not an offer)`
        : 'Ask us for today’s price list'

const planLine = (f: OffPlanFacts) => {
  const sum = (...k: string[]) => f.plan.filter(s => k.includes(s[1])).reduce((n, s) => n + s[0], 0)
  const before = sum('book', 'mid'), hand = sum('hand'), after = sum('after')
  const plan = !f.plan.length ? '' : hand || after ? `${[before, hand, ...(after ? [after] : [])].join('/')} Payment Plan` : `${before}% before handover`
  return [plan, f.hand ? `Handover ${f.hand}` : ''].filter(Boolean).join(' | ')
}

const facts = (f: OffPlanFacts) => {
  const homes = [...new Set(f.homes.map(home))], when = planLine(f)
  return [homes.length ? `🏢 ${homes.join(' | ')}` : '', `💰 ${priceLine(f)}`, when ? `📆 ${when}` : '', f.eoi ? `🎯 EOI: ${f.eoi}` : '']
}
const line = (f: OffPlanFacts) => f.line || `New off-plan ${THINGS[f.kind] ?? 'apartments'} in ${f.place}`
const signOff = (c: MessageContact) => ['📲 For inquiries, contact:', `${c.name}, ${c.phone}`, 'SWK PROPERTIES, RERA ORN 51517', `✉️ ${c.email}`]
const join = (rows: string[]) => rows.join('\n').replace(/\n{3,}/g, '\n\n').trim()

/** extra: a line about one unit or one price, under the facts. */
export function offPlanMessage(f: OffPlanFacts, url: string, contact: MessageContact, extra: string[] = []): string {
  const i = icon(f), book = f.plan.filter(s => s[1] === 'book').reduce((n, s) => n + s[0], 0)
  return join([
    `${i} ${f.title.toUpperCase()} ${i}`, line(f), '',
    ...facts(f).filter(Boolean), ...extra, '',
    ...(f.high?.length ? [f.resale ? '✨ This home' : f.shared ? '✨ In the community' : '✨ Project Highlights', f.high.join(' • ') + (f.more ? ' & more' : ''), ''] : []),
    `👉 Explore ${f.see || `the full listing, floor plans, photos${f.plan.length ? ', film & payment plan' : ' & film'}`} here:`, `🔗 ${url}`, '',
    ...signOff(contact), '',
    f.end || (book && book <= 30 ? `Booking starts with ${book}%. Ask us today for the available units!` : 'Ask us today for the price list and the available units!'),
  ])
}

/** Several projects in one message: the facts and the link of each, the contact once. */
export function offPlanMessages(list: { facts: OffPlanFacts; url: string; extra?: string[] }[], contact: MessageContact): string {
  if (list.length === 1) return offPlanMessage(list[0]!.facts, list[0]!.url, contact, list[0]!.extra)
  const homes = list.every(x => x.facts.resale)
  return join([
    `🏙️ ${list.length} ${homes ? 'HOMES' : 'NEW PROJECTS'} FOR YOU 🏙️`, '',
    ...list.flatMap(({ facts: f, url, extra = [] }) => [`${icon(f)} ${f.title.toUpperCase()}`, line(f), ...facts(f).filter(Boolean), ...extra, `🔗 ${url}`, '']),
    ...signOff(contact), '', homes ? 'Ask us today to book a viewing!' : 'Ask us today for the price list and the available units!',
  ])
}
