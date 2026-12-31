import { normalizeShowcaseSlug } from '../../../shared/offplan-showcase'
import { KYOMI_BY_ANAX_PROFILE, type FlagshipShowcaseProfile } from './kyomi-by-anax'
import { ARTS_DISTRICT_PROFILE } from './the-arts-district-by-binghatti'
import { PARTNER_LAUNCH_PROFILES } from './partner-launches'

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
  KYOMI_BY_ANAX_PROFILE,
  ...PARTNER_LAUNCH_PROFILES,
]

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
