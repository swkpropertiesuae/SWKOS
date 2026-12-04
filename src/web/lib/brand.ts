/**
 * Official SWK Properties brand artwork, Al Saqr HQ photography & corporate letterhead assets.
 * Unified across github.com/swkpropertiesuae (SWKOS + swkpropertiesuae.com):
 *  - Executive Charcoal Navy: #111824  (primary ink, authoritative corporate CTAs)
 *  - Restrained Brand Navy:   #1E3A5F  (disciplined brand accent & active links)
 *  - Brushed Bronze Accent:   #9A7B4F  (Al Saqr travertine & executive architectural highlight)
 *  - Warm Limestone Canvas:   #F5F4F0  (corporate neutral workspace ground)
 *  - Pure White:              #FFFFFF  (crisp elevated surfaces)
 *
 * Horizontal lockups (logoLight, logoDark, logoWhite) pair the official 3D ribbon SWK emblem
 * with the SWK PROPERTIES corporate wordmark. Pure vector mono SVGs (monoNavy, monoWhite)
 * power subtle corporate watermarks and emblems.
 */
export const BRAND_VERSION = 'swk-brand-v6'

const v = (path: string) => `${path}?v=${BRAND_VERSION}`

export const BRAND = {
  icon: v('/brand/web/swk-icon-compact-light.webp'),
  iconDark: v('/brand/web/swk-icon-compact-dark.webp'),
  iconHd: v('/brand/web/swk-icon.png'),
  iconDarkHd: v('/brand/web/swk-icon-dark.png'),
  monoNavy: v('/brand/mono/swk-icon-mono-navy.svg'),
  monoWhite: v('/brand/mono/swk-icon-mono-white.svg'),
  appIcon: v('/brand/swk-app-icon-rounded.png'),
  logoLight: v('/brand/web/swk-logo-compact-light.webp'),
  logoDark: v('/brand/web/swk-logo-compact-dark.webp'),
  logoWhite: v('/brand/web/swk-logo-white.webp'),
  stackedLight: v('/brand/web/swk-logo-stacked-light.webp'),
  stackedDark: v('/brand/web/swk-logo-stacked-dark.webp'),
  watermark: v('/brand/letterhead/watermark.png'),
  letterheadLogo: v('/brand/letterhead/logo-cropped.png'),
  letterheadTopBar: v('/brand/letterhead/top-bar.png'),
  letterheadBottomBar: v('/brand/letterhead/bottom-bar.png'),
  letterheadHeaderDivider: v('/brand/letterhead/header-divider.png'),
  letterheadFooterDivider: v('/brand/letterhead/footer-divider.png'),
  // Official SWK Properties Al Saqr HQ & Dubai architectural photography (from swkpropertiesuae.com)
  hqBoardroom: v('/brand/hq/al-saqr-boardroom.webp'),
  hqSuite: v('/brand/hq/al-saqr-suite.webp'),
  hqReception: v('/brand/hq/contact-reception.webp'),
  hqAtrium: v('/brand/hq/architectural-atrium.webp'),
  hqLobby: v('/brand/hq/management-lobby.webp'),
  hqPavilion: v('/brand/hq/legal-pavilion.webp'),
  dubaiSkyline: v('/brand/hq/dubai-skyline-twilight.webp'),
} as const

