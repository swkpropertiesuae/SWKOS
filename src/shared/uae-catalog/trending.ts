/**
 * The off-plan projects people in Dubai really buy: every project with 100 or more registered off-plan sales in the
 * last 12 months that is still open on the Dubai Land Department register. Nothing here is estimated. What the
 * register does not say (starting price, payment plan, available units) is left out, and staff ask the developer for it.
 */
import { SWK_RERA_ORN } from '../corporate-footer'
import { clientContact } from '../client-contact'
import { showDates as dmy } from '../dates'
import { formatProjectTitle } from './types'
import { UAE_DEVELOPER_BY_CODE } from './developers'
import data from './trending.json'

export interface TrendingPrice { unit: string; price: number; psf: number | null; sqft: number | null; sales: number }
export interface TrendingProject {
  slug: string; name: string; dev: string | null; devName: string | null; comm: string | null; area: string
  type: string; sales: number; firstSale: string | null; homes: number | null; built: number | null; builtAsOf: string
  handover: string | null; prices: TrendingPrice[]
  /** the same project in the UAE catalogue, when it was already there */
  cat: string | null
  src: string; reg: string
}
export const TRENDING: TrendingProject[] = data.projects
export const TRENDING_TO: string = data.dataThrough

const aed = (n: number) => `AED ${n.toLocaleString('en-US')}`
const host = (url: string) => url.replace(/^https:\/\/(www\.)?/, '')

export const trendingDeveloper = (p: TrendingProject) => (p.dev && UAE_DEVELOPER_BY_CODE.get(p.dev)?.name) || p.devName || ''
export const trendingTitle = (p: TrendingProject) => { const d = p.dev && UAE_DEVELOPER_BY_CODE.get(p.dev); return d ? formatProjectTitle(p.name, d.shortName) : p.name }
/** A planned date that has already gone by says nothing about the real one. */
export const plannedHandover = (p: TrendingProject) => (p.handover && p.handover > TRENDING_TO ? p.handover : null)
export const quarterOf = (iso: string) => `Q${Math.ceil(Number(iso.slice(5, 7)) / 3)} ${iso.slice(0, 4)}`
/** An area photo only where it shows that area. A Marina or Burj Khalifa view on an inland project would mislead, even with a label. */
const AREA_PHOTO: Record<string, string> = { CREEK: 'dubai-creek-harbour', BBAY: 'business-bay', DHILLS: 'dubai-hills-estate', JVC: 'jvc' }
const PLAIN_PHOTOS = ['/media/communities/jvc.webp', '/media/illustration/management-lobby.webp', '/media/illustration/architectural-atrium.webp', '/media/illustration/legal-pavilion.webp']
export const trendingPhoto = (p: TrendingProject) =>
  p.comm && AREA_PHOTO[p.comm] ? `/media/communities/${AREA_PHOTO[p.comm]}.webp` : PLAIN_PHOTOS[TRENDING.indexOf(p) % PLAIN_PHOTOS.length]!

/** Under 10 sales one unusual home moves the figure, so those stay out of posters and messages. */
export const solidPrices = (p: TrendingProject) => p.prices.filter(x => x.sales >= 10)

export const trendingSources = (p: TrendingProject) => [
  `Sales and prices: Dubai Real Estate Data, based on Dubai Land Department open data to ${dmy(TRENDING_TO)}. ${host(p.src)}`,
  ...(p.reg === p.src ? [] : [`Register details: Dubai Wealth Index, data to ${dmy(TRENDING_TO)}. ${host(p.reg)}`]),
]

export function trendingFacts(p: TrendingProject): [string, string][] {
  const late = p.handover && !plannedHandover(p)
  return ([
    ['Developer', trendingDeveloper(p)],
    ['Location', `${p.area}, Dubai`],
    ['Type', p.type === 'Villa' ? 'Villas and townhouses' : `${p.type}s`],
    ['Off-plan sales in 12 months', p.sales.toLocaleString('en-US')],
    [p.type === 'Office' ? 'Units in the project' : 'Homes in the project', p.homes ? p.homes.toLocaleString('en-US') : ''],
    ['Built so far', p.built == null ? '' : `${Math.round(p.built)}% (${dmy(p.builtAsOf)})`],
    ['Planned handover', p.handover ? `${dmy(p.handover)}${late ? ' (date passed)' : ''}` : ''],
  ] as [string, string][]).filter(f => f[1])
}

export function trendingDescription(p: TrendingProject): string {
  const next = plannedHandover(p)
  return [
    `${trendingTitle(p)} is an off-plan project in ${p.area}, Dubai.`,
    `${p.sales.toLocaleString('en-US')} off-plan sales were registered in the 12 months to ${dmy(TRENDING_TO)}.`,
    solidPrices(p).length ? `Typical registered prices: ${solidPrices(p).map(x => `${x.unit} ${aed(x.price)}`).join(', ')}.` : '',
    next ? `Planned handover ${dmy(next)}.` : '',
    solidPrices(p).length ? 'These are past registered sales, not a price list.' : '',
  ].filter(Boolean).join(' ')
}

/** Text to copy into WhatsApp or a post. */
export function trendingMessage(p: TrendingProject, staffName?: string | null, link?: string): string {
  const next = plannedHandover(p), prices = solidPrices(p), who = clientContact(staffName)
  return [
    trendingTitle(p),
    `Off-plan in ${p.area}, Dubai`,
    '',
    `${p.sales.toLocaleString('en-US')} off-plan sales registered in the last 12 months.`,
    ...(prices.length ? ['', 'Typical registered prices:', ...prices.map(x => `• ${x.unit}: ${aed(x.price)}`)] : []),
    ...(next ? ['', `Planned handover: ${quarterOf(next)}`] : []),
    '',
    "Message us for today's price list, payment plan and available units.",
    ...(link ? ['', `Project pack: ${link}`] : []),
    '',
    `${who.name}, ${who.phone}`,
    `SWK Properties LLC, RERA ORN ${SWK_RERA_ORN}`,
    '',
    `Prices are the middle of registered sales in the 12 months to ${dmy(TRENDING_TO)}, not an offer. Source: ${host(p.src)}`,
  ].join('\n')
}

export function trendingStillNeeded(p: TrendingProject, ownPhotos: boolean): string {
  return [
    "Ask the developer for today's starting price, payment plan and available units. The register does not have them.",
    ...(p.handover && !plannedHandover(p) ? [`Ask for the new handover date. The registered date, ${dmy(p.handover)}, has passed.`] : []),
    ...(ownPhotos ? [] : ['Add the project’s own pictures. The posters and the PDF use a Dubai photo until then. After that, press Build again.']),
    'Add the floor plans from the developer.',
    'Add the Trakheesi permit number before you advertise, where the advert needs one.',
  ].map(s => `• ${s}`).join('\n')
}

/** Six scenes that only say what the register says. */
export function trendingScript(p: TrendingProject) {
  const title = trendingTitle(p), place = `${p.area}, Dubai`, first = solidPrices(p)[0], next = plannedHandover(p)
  const scene = (t: string, caption: string, voiceover: string, visual_prompt: string) => ({ title: t, caption, voiceover, seconds: 8, visual_prompt })
  const scenes = [
    scene('The place', place, `${p.area}, Dubai.`, `Wide aerial view over ${place} at sunrise, calm slow push-in, natural light, no text.`),
    scene('The project', title, `${title}, by ${trendingDeveloper(p)}.`, 'Slow rise along a modern residential building, use the project’s own pictures as the reference, no text.'),
    scene('The demand', `${p.sales.toLocaleString('en-US')} sales in 12 months`, `Buyers registered ${p.sales.toLocaleString('en-US')} off-plan sales here in twelve months.`, `Bright street-level life in ${place}, people walking, soft daylight, no text.`),
    ...(first ? [scene('The price', `${first.unit}: ${aed(first.price)}`, `The typical registered price for ${first.unit === 'Studio' ? 'a studio' : first.unit.startsWith('Villa') ? 'a villa or townhouse' : `${first.unit.replace(/s$/, '').replace(' ', '-')} home`} is ${first.price.toLocaleString('en-US')} dirhams.`, 'Bright modern living room with a city view, slow glide, natural light, no text.')] : []),
    ...(next ? [scene('The handover', quarterOf(next), `Handover is planned for the ${['first', 'second', 'third', 'last'][Math.ceil(Number(next.slice(5, 7)) / 3) - 1]} quarter of ${next.slice(0, 4)}.`, 'Construction site in Dubai at golden hour with cranes, slow pan, no text.')] : []),
    scene('Talk to us', 'SWK Properties', "Ask SWK Properties for today's prices and payment plan.", 'Dubai skyline at dusk from the water, slow pull-back, no text.'),
  ].map((s, i) => ({ n: i + 1, ...s }))
  return {
    logline: `${p.sales.toLocaleString('en-US')} off-plan sales registered in 12 months`,
    tone: 'Clear and calm', style: 'Architectural Documentary', provider: 'swk-verified-data',
    music_direction: 'Light piano with soft strings, 80 beats per minute.',
    brochure_highlights: trendingFacts(p).map(([k, v]) => `${k}: ${v}`),
    narration: scenes.map(s => s.voiceover).join(' ... '),
    typography: { style_name: 'SWK', headline_font: 'Marcellus', body_font: 'Marcellus', treatment: 'White text on sky blue, calm fades.', animation: 'fade' },
    scenes,
  }
}
