/**
 * Official SWK Properties Corporate Brand Kit (Emirates Towers + S Ribbon Emblem & Lockup).
 * Unified across github.com/swkpropertiesuae (SWKOS Web, PDF/DOCX, Android & iOS):
 *  - Deep Midnight Navy:      #0B1E2E  (Primary Ink / Dark Surfaces)
 *  - Architectural Cerulean:  #215879  (Secondary Accent)
 *  - Coastal Sky Blue:        #549ECB  (Highlight / Hero Accent)
 *  - Cool Platinum Silver:    #98A2AB  (Secondary Crown / Hairlines)
 *  - Pure White:              #FFFFFF  (Light Navbar / Dark-Mode Wordmark)
 *
 * Uses true outlined vector SVGs (infinite 8K+ clarity, zero blur) and full-resolution
 * lossless PNGs (2205x1176 desktop lockups, 1024x1024 icons & stacked lockups).
 */
export const BRAND_VERSION = 'swk-brand-v7'

const v = (path: string) => `${path}?v=${BRAND_VERSION}`

export const BRAND = {
  // True vector SVGs for razor-sharp infinite clarity at any DPI/8K resolution
  icon: v('/brand/web/swk-icon-light.svg'),
  iconDark: v('/brand/web/swk-icon-dark.svg'),
  iconHd: v('/brand/web/swk-icon.png'),
  iconDarkHd: v('/brand/web/swk-icon-dark.png'),
  monoNavy: v('/brand/mono/swk-icon-mono-navy.svg'),
  monoWhite: v('/brand/mono/swk-icon-mono-white.svg'),
  appIcon: v('/brand/swk-app-icon-rounded.png'),
  // Full desktop lockups (2205x1176 lossless RGBA PNG — crisp solid divider + tagline)
  logoLight: v('/brand/web/swk-logo-desktop-light.png'),
  logoDark: v('/brand/web/swk-logo-desktop-dark.png'),
  // Compact navbar lockups (true vector SVG — bold SWK PROPERTIES without tiny tagline)
  logoNavLight: v('/brand/web/swk-logo-mobile-light.svg'),
  logoNavDark: v('/brand/web/swk-logo-mobile-dark.svg'),
  logoWhite: v('/brand/swk-logo-white.png'),
  stackedLight: v('/brand/web/swk-logo-stacked-light.png'),
  stackedDark: v('/brand/web/swk-logo-stacked-dark.png'),
  watermark: v('/brand/letterhead/watermark.png'),
  watermarkDual: v('/brand/web/swk-watermark-dual-100.png'),
  letterheadLogo: v('/brand/letterhead/logo-cropped.png'),
  letterheadTopBar: v('/brand/letterhead/top-bar.png'),
  letterheadBottomBar: v('/brand/letterhead/bottom-bar.png'),
  letterheadHeaderDivider: v('/brand/letterhead/header-divider.png'),
  letterheadFooterDivider: v('/brand/letterhead/footer-divider.png'),
  // Official SWK Properties Al Saqr HQ & Dubai architectural photography
  hqBoardroom: v('/brand/hq/al-saqr-boardroom.webp'),
  hqSuite: v('/brand/hq/al-saqr-suite.webp'),
  hqReception: v('/brand/hq/contact-reception.webp'),
  hqAtrium: v('/brand/hq/architectural-atrium.webp'),
  hqLobby: v('/brand/hq/management-lobby.webp'),
  hqPavilion: v('/brand/hq/legal-pavilion.webp'),
  dubaiSkyline: v('/brand/hq/dubai-skyline-twilight.webp'),
} as const
