/**
 * SWK brand artwork, synced from the company website (swkpropertiesuae.com) by `npm run brand:sync`.
 * Use these constants instead of hard-coding /brand/web/... paths, so a re-sync only needs BRAND_VERSION bumped.
 *
 * - logoLight: gold "SWK" with dark ink "PROPERTIES": for white / light surfaces.
 * - logoDark:  gold "SWK" with light gold "PROPERTIES": for petrol / dark surfaces.
 * - icon:      the SWK crest (transparent), small sizes. iconHd: the 1024px crest.
 */
export const BRAND_VERSION = 'swk-site-v3'

const v = (path: string) => `${path}?v=${BRAND_VERSION}`

export const BRAND = {
  icon: v('/brand/web/swk-icon-192.webp'),
  iconHd: v('/brand/web/swk-icon.png'),
  logoLight: v('/brand/web/swk-logo-light.webp'),
  logoDark: v('/brand/web/swk-logo-dark.webp'),
} as const
