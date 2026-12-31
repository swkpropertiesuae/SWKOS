import { normalizeShowcaseSlug } from '../../../shared/offplan-showcase'
import { KYOMI_BY_ANAX_PROFILE, type FlagshipShowcaseProfile } from './kyomi-by-anax'
import { ARTS_DISTRICT_PROFILE } from './the-arts-district-by-binghatti'
import { PARTNER_LAUNCH_PROFILES } from './partner-launches'
import { LAUNCH_PAGES, launchUrl } from '../../../shared/uae-catalog/launch-pages'

export type { FlagshipShowcaseProfile } from './kyomi-by-anax'
export { KYOMI_BY_ANAX_PROFILE } from './kyomi-by-anax'
export {
  ARTS_DISTRICT_PROFILE,
  ARTS_DISTRICT_TYPOLOGIES,
  ARTS_DISTRICT_DRIVE_TIMES,
  ARTS_DISTRICT_DLD_PROOF,
} from './the-arts-district-by-binghatti'
export { PARTNER_LAUNCH_PROFILES } from './partner-launches'

export const ALL_SHOWCASE_PROFILES: readonly FlagshipShowcaseProfile[] = [
  ARTS_DISTRICT_PROFILE,
  withPage(KYOMI_BY_ANAX_PROFILE),
  ...PARTNER_LAUNCH_PROFILES.map(withPage),
]

/** A project with a page on projects.swk.properties has the pictures, film, papers, map position and handover of that page everywhere. */
function withPage(p: FlagshipShowcaseProfile): FlagshipShowcaseProfile {
  const page = LAUNCH_PAGES.find(l => l.slug === p.slug)
  if (!page) return p
  const file = (name: string) => launchUrl(p.slug, name)
  const hand = page.facts.hand ?? page.due ?? page.handover?.slice(0, 4) ?? p.handover
  // the old date stands in the texts and payment steps too
  const own = JSON.parse(JSON.stringify(p).replaceAll(p.handover, hand)) as FlagshipShowcaseProfile
  const photos = Array.from({ length: page.pics }, (_, i) => ({ url: file(`p${String(i + 1).padStart(2, '0')}.jpg`), title: `${p.shortName}, picture ${i + 1}`, category: i ? '3D Render' : 'Exterior' }))
  const sheets = page.homes.map(([k, name]) => ({ url: file(`home-${k}.webp`), title: `${name}, plan and 3D view (typical layout)`, category: 'Floor Plan', k }))
  const sheetOf = (category: string) => sheets.filter(s => s.k === category).map(s => ({ url: s.url, label: s.title }))
  return {
    ...own, handover: hand, handoverDate: page.handover ?? (page.due ? `${page.due.slice(-4)}-12-31` : own.handoverDate), photos,
    floorPlans: own.floorPlans.length ? own.floorPlans : sheets.map(({ k: _, ...s }) => s),
    units: own.units.map(u => ({ ...u, floorPlans: u.floorPlans.length ? u.floorPlans : sheetOf(u.category) })),
    amenityGroups: own.amenityGroups.map((g, i) => ({ ...g, image: photos[Math.min(i + 1, photos.length - 1)]?.url ?? null })),
    ogImage: file('og.jpg'), videoUrl: file('film.mp4'), reelUrl: page.reel ? file('reel.mp4') : null, brochureUrl: file('brochure.pdf'), pptUrl: file('presentation.pptx'),
    paymentPlanPdfUrl: page.plan.length ? file('payment-plan.pdf') : own.paymentPlanPdfUrl, mapCoords: page.geo ?? own.mapCoords,
  }
}

export const SHOWCASE_PROFILES_BY_SLUG = new Map<string, FlagshipShowcaseProfile>()
export const SHOWCASE_PROFILES_BY_TITLE = new Map<string, FlagshipShowcaseProfile>()

for (const profile of ALL_SHOWCASE_PROFILES) {
  SHOWCASE_PROFILES_BY_SLUG.set(profile.slug, profile)
  SHOWCASE_PROFILES_BY_TITLE.set(profile.title.toLowerCase(), profile)
  SHOWCASE_PROFILES_BY_TITLE.set(normalizeShowcaseSlug(profile.title), profile)
  if (profile.aliases) {
    for (const alias of profile.aliases) {
      SHOWCASE_PROFILES_BY_SLUG.set(normalizeShowcaseSlug(alias), profile)
    }
  }
}

export function findShowcaseProfile(rawSlugOrTitle: string): FlagshipShowcaseProfile | null {
  const norm = normalizeShowcaseSlug(rawSlugOrTitle)
  if (!norm) return null
  return SHOWCASE_PROFILES_BY_SLUG.get(norm) || SHOWCASE_PROFILES_BY_TITLE.get(norm) || null
}
