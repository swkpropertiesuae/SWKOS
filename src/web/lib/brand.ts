/**
 * Official SWK Properties brand artwork & corporate letterhead assets.
 * Brand palette (SWK_Properties_Complete_Brand_Kit):
 *  - Deep Abyssal Midnight:  #071324  (app icon / splash background)
 *  - Deep Navy Ink:          #0A192F  (primary ink, buttons)
 *  - Royal Sapphire:         #144272  (brand accent, links)
 *  - Architectural Cerulean: #2C74B3  (letterhead bars, highlights)
 *  - Frosted Glacier Sky:    #72BFE8  (accent on dark surfaces)
 *  - Pure White:             #FFFFFF
 *
 * Horizontal lockups (logoLight, logoDark, logoWhite) include the 3D ribbon SWK emblem + "SWK | PROPERTIES".
 * Standalone icons (icon, iconDark, iconHd) are used in compact slots (mobile navbar, badges, app tiles).
 */
export const BRAND_VERSION = 'swk-brand-v5'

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
