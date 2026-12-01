/**
 * Official SWK Properties brand artwork & corporate letterhead assets.
 * Brand palette:
 *  - Primary Midnight Navy:    #101823
 *  - Brand Architectural Blue: #235576
 *  - Steel Blue Accent:        #295673
 *  - Pure White:               #FFFFFF
 *
 * Horizontal lockups (logoLight, logoDark, logoWhite) include the SWK emblem + "SWK | PROPERTIES".
 * Standalone icons (icon, iconDark, iconHd) are used in compact slots (mobile navbar, badges, app tiles).
 */
export const BRAND_VERSION = 'swk-brand-v4'

const v = (path: string) => `${path}?v=${BRAND_VERSION}`

export const BRAND = {
  icon: v('/brand/web/swk-icon-192.webp'),
  iconDark: v('/brand/web/swk-icon-dark-192.webp'),
  iconHd: v('/brand/web/swk-icon.png'),
  iconDarkHd: v('/brand/web/swk-icon-dark.png'),
  appIcon: v('/brand/swk-app-icon-rounded.png'),
  logoLight: v('/brand/web/swk-logo-light.webp'),
  logoDark: v('/brand/web/swk-logo-dark.webp'),
  logoWhite: v('/brand/web/swk-logo-white.webp'),
  stackedLight: v('/brand/web/swk-logo-stacked-light.webp'),
  stackedDark: v('/brand/web/swk-logo-stacked-dark.webp'),
  watermark: v('/brand/letterhead/watermark.png'),
  letterheadLogo: v('/brand/letterhead/logo-cropped.png'),
  letterheadTopBar: v('/brand/letterhead/top-bar.png'),
  letterheadBottomBar: v('/brand/letterhead/bottom-bar.png'),
  letterheadHeaderDivider: v('/brand/letterhead/header-divider.png'),
  letterheadFooterDivider: v('/brand/letterhead/footer-divider.png'),
} as const
