/**
 * Official SWK Properties Corporate Brand Identity System (Synced 1:1 with swkpropertiesuae.com).
 * Unified across Web OS (Header, Footer, Login, Splash), PDF/DOCX/PPTX/Print Letterheads,
 * Darkened Transparent Favicons, PWA Icons, and Mobile Apps:
 *  - Deep Midnight Navy:      #071726  (Primary Ink / Wordmark / Structural Contours / App Icon Tile)
 *  - Architectural Cerulean:  #134A6E  (PROPERTIES Wordmark / Primary Corporate Accent)
 *  - Coastal Sky Blue:        #2B85BE  (Sweeping Ribbon Highlight)
 *  - Architectural Silver:    #5A6B7C  (Divider / Tower Crown / Double Arch)
 *  - Pure White:              #FFFFFF  (Dark-Surface Wordmark & Reversed Contours)
 */
export const BRAND_VERSION = 'swk-brand-v13'

const v = (path: string) => `${path}?v=${BRAND_VERSION}`

export const BRAND = {
  // Exact official website horizontal lockups (tagline-free bold SWK + subtle-bold PROPERTIES)
  logoLight: v('/brand/swk-logo-horizontal-light.webp'),
  logoDark: v('/brand/swk-logo-horizontal-dark.webp'),
  logoNavLight: v('/brand/swk-logo-horizontal-light.webp'),
  logoNavDark: v('/brand/swk-logo-horizontal-dark.webp'),
  logoLightSvg: v('/brand/web/swk-logo-desktop-light.svg'),
  logoDarkSvg: v('/brand/web/swk-logo-desktop-dark.svg'),
  // Exact official website standalone Emirates Towers + S icons
  icon: v('/brand/swk-icon-light.webp'),
  iconDark: v('/brand/swk-icon-dark.webp'),
  iconSvg: v('/brand/web/swk-icon-light.svg'),
  iconDarkSvg: v('/brand/web/swk-icon-dark.svg'),
  iconSquare: v('/brand/swk-icon-square-1080.png'),
  iconHd: v('/brand/web/swk-icon.png'),
  iconDarkHd: v('/brand/web/swk-icon-dark.png'),
  // 3D Architectural Liquid-Glass & Metallic Midnight Navy app icon built from the exact official website emblem
  appIcon: v('/brand/swk-app-icon-rounded.png'),
  appIconSvg: v('/brand/master/swk-app-icon-3d-rounded.svg'),
  icon3d: v('/brand/swk-app-icon-rounded.png'),
  // Dedicated 3D Liquid-Glass & Brushed Gold/Emerald companion app icon for Standalone SWK Inside
  insideIcon: v('/brand/apps/inside-icon-rounded.png'),
  insideIcon512: v('/brand/apps/inside-icon-512.png'),
  insideIconSvg: v('/brand/apps/inside-icon.svg'),
  monoNavy: v('/brand/mono/swk-icon-mono-navy.svg'),
  monoWhite: v('/brand/mono/swk-icon-mono-white.svg'),
  logoWhite: v('/brand/swk-logo-white.png'),
  stackedLight: v('/brand/web/swk-logo-desktop-light.svg'),
  stackedDark: v('/brand/web/swk-logo-desktop-dark.svg'),
  // High-resolution 300+ DPI print/PDF/DOCX letterhead logo & subtle centered emblem watermark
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
