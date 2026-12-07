/**
 * Official SWK Properties Corporate Brand Identity System (Master Cubic-Bezier Vectors + 3D App Icons).
 * Unified across Web OS (Header, Footer, Login, Splash), PDF/DOCX/Print Letterheads,
 * Transparent Dark-Bold Favicons, and Studio 3D Sculpted iOS/Android/PWA App Icons:
 *  - Deep Midnight Navy:      #0B2545  (Primary Ink / Wordmark / Structural Contours)
 *  - Royal Cobalt Blue:       #1074CA  (PROPERTIES Wordmark / Primary Corporate Accent)
 *  - Electric Coastal Sky:    #5AC3FD  (Sweeping Ribbon Highlight)
 *  - Architectural Platinum:  #8896A3  (Divider / Tower Crown / Double Arch)
 *  - Pure White:              #FFFFFF  (Dark-Surface Wordmark & Reversed Contours)
 */
export const BRAND_VERSION = 'swk-brand-v8'

const v = (path: string) => `${path}?v=${BRAND_VERSION}`

export const BRAND = {
  // True cubic-Bezier vector SVGs — infinite 8K+ clarity, zero blur at any size
  logoLight: v('/brand/master/swk-logo-light.svg'),
  logoDark: v('/brand/master/swk-logo-dark.svg'),
  logoNavLight: v('/brand/master/swk-logo-light.svg'),
  logoNavDark: v('/brand/master/swk-logo-dark.svg'),
  icon: v('/brand/web/swk-icon-light.svg'),
  iconDark: v('/brand/web/swk-icon-dark.svg'),
  iconHd: v('/brand/web/swk-icon.png'),
  iconDarkHd: v('/brand/web/swk-icon-dark.png'),
  // Studio 3D sculpted app icons (squircle & floating transparent 3D emblem)
  appIcon: v('/brand/swk-app-icon-rounded.png'),
  icon3d: v('/brand/swk-3d-emblem.png'),
  monoNavy: v('/brand/mono/swk-icon-mono-navy.svg'),
  monoWhite: v('/brand/mono/swk-icon-mono-white.svg'),
  logoWhite: v('/brand/swk-logo-white.png'),
  stackedLight: v('/brand/master/swk-logo-stacked-light.svg'),
  stackedDark: v('/brand/master/swk-logo-stacked-dark.svg'),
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
