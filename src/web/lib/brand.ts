/**
 * SWK Properties brand artwork (2026 identity: Midnight Navy #101823, Brand Blue #235576, Steel #295673).
 * Installed from the official brand kit by tools/brand/install-brand-v2.py into public/brand/swk2/.
 * Use these constants instead of hard-coding paths, and bump BRAND_VERSION when the artwork changes.
 *
 * - logoLight: navy "SWK | PROPERTIES" with the steel-blue emblem, for white / light surfaces.
 * - logoDark:  white lockup with steel-blue accents, for navy / dark surfaces.
 * - icon / iconHd: the emblem alone (transparent), small and large.
 * - letterhead: the corporate letterhead artwork (top and bottom bands, rules, watermark).
 */
export const BRAND_VERSION = 'swk-brand-2026'

const v = (path: string) => `${path}?v=${BRAND_VERSION}`

export const BRAND = {
  icon: v('/brand/swk2/icon-light-192.webp'),
  iconHd: v('/brand/swk2/icon-light.png'),
  iconDark: v('/brand/swk2/icon-dark.png'),
  iconSvg: v('/brand/swk2/icon-light.svg'),
  logoLight: v('/brand/swk2/logo-light.webp'),
  logoDark: v('/brand/swk2/logo-dark.webp'),
  logoPrint: v('/brand/swk2/logo-light.png'),
  logoWhite: v('/brand/swk2/logo-white.png'),
  stackedLight: v('/brand/swk2/stacked-light.png'),
  stackedDark: v('/brand/swk2/stacked-dark.png'),
  letterhead: {
    topBand: v('/brand/swk2/letterhead/top-band.png'),
    bottomBand: v('/brand/swk2/letterhead/bottom-band.png'),
    headerRule: v('/brand/swk2/letterhead/header-rule.png'),
    footerRule: v('/brand/swk2/letterhead/footer-rule.png'),
    watermark: v('/brand/swk2/letterhead/watermark.png'),
  },
} as const

/** The official palette. */
export const BRAND_COLORS = { navy: '#101823', blue: '#235576', steel: '#295673', white: '#FFFFFF' } as const
