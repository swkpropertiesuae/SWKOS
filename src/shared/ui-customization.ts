/**
 * SWK OS — Customise UI & Pin/Drag Workspace Shared Schema, Presets & RBAC Guard
 *
 * Shared cleanly between Fastify server validation and React live theme engine.
 * Security & Architecture invariants:
 *  - Every color is validated strictly against `#RRGGBB` (zero CSS injection).
 *  - Every pinned route is an internal path starting with `/` (never `//`, `/print/`, `/login`).
 *  - Visual `theme` (colors, typography, layout, highlight style) is stored separately from
 *    personal `pinning` (pins, dock position, floating pad coordinates, app order, starred apps)
 *    so pinning NEVER detaches a user from Owner's Company Default theme updates, and Owner's
 *    Company Default NEVER leaks Owner-only module keys to staff or portal accounts.
 */
import {
  RESTRICTED_HR_PII_ENTITIES,
  canAccessCrmVault,
  canAccessDocumentTemplates,
  canAccessFieldLiveMap,
  canAccessMasterLog,
  canAccessShabibsCorner,
  canAccessSwkAdminLogic,
  canPrintReceptionQr,
  canViewEmployeeRecords,
  isAllowedPathForRestrictedStaff,
  isIndependentExecutiveUser,
  isRestrictedStaffUser,
  type AccessFlags,
} from './access'

export type UiMode = 'light' | 'dark' | 'custom'
export type BgStyle = 'solid' | 'gradient' | 'mesh'
export type FontWeightPreset = '400' | '500' | '600' | '700'
export type FontStylePreset = 'normal' | 'italic'
export type LetterSpacingPreset = 'tight' | 'normal' | 'wide'
export type DensityPreset = 'compact' | 'comfortable' | 'spacious'
export type ShadowStrength = 'none' | 'soft' | 'elevated'
export type HighlightIntensity = 'off' | 'subtle' | 'vivid'
export type DockPosition = 'top' | 'bottom' | 'left' | 'right' | 'hidden'
export type CanvasPatternPreset =
  | 'none'
  | 'dots'
  | 'grid'
  | 'aurora'
  | 'mesh-gold'
  | 'linen'
  | 'waves'
  | 'blueprint'
  | 'marble'
  | 'sunset-silk'
export type CardStylePreset =
  | 'classic'
  | 'glass'
  | 'bordered'
  | 'elevated'
  | 'minimal'
  | 'gold-trim'
  | 'emerald-accent'
  | 'neo-brutal'
  | 'soft-tint'
  | 'obsidian-edge'

export const CANVAS_PATTERNS: ReadonlyArray<{ id: CanvasPatternPreset; label: string }> = [
  { id: 'none', label: 'Clean' },
  { id: 'dots', label: 'Micro Dots' },
  { id: 'grid', label: 'Swiss Grid' },
  { id: 'aurora', label: 'Emerald Aurora' },
  { id: 'mesh-gold', label: 'Champagne Mesh' },
  { id: 'linen', label: 'Warm Linen' },
  { id: 'waves', label: 'Contour Waves' },
  { id: 'blueprint', label: 'Architectural' },
  { id: 'marble', label: 'Alabaster Veins' },
  { id: 'sunset-silk', label: 'Dubai Dusk' },
]

export const CARD_STYLES: ReadonlyArray<{ id: CardStylePreset; label: string }> = [
  { id: 'classic', label: 'Sovereign Classic' },
  { id: 'glass', label: 'Frosted Glass' },
  { id: 'bordered', label: 'Crisp Border' },
  { id: 'elevated', label: 'Soft Elevated' },
  { id: 'minimal', label: 'Minimal Flat' },
  { id: 'gold-trim', label: 'Gold Top Trim' },
  { id: 'emerald-accent', label: 'Emerald Accent' },
  { id: 'neo-brutal', label: 'Executive Bold' },
  { id: 'soft-tint', label: 'Alabaster Tint' },
  { id: 'obsidian-edge', label: 'Deep Edge' },
]

export interface UiColorConfig {
  background: string
  backgroundAlt: string
  bgStyle: BgStyle
  cardBg: string
  glossCardBg: string
  headerBg: string
  sidebarBg: string
  textPrimary: string
  textBody: string
  textMuted: string
  buttonBg: string
  buttonText: string
  borderColor: string
  accentColor: string
  highlightColor: string
  highlightBg: string
}

export interface UiTypographyConfig {
  bodyFont: string
  headingFont: string
  monoFont: string
  fontSizePx: number
  headingScale: number
  fontWeight: FontWeightPreset
  fontStyle: FontStylePreset
  letterSpacing: LetterSpacingPreset
  uppercaseHeadings: boolean
}

export interface UiLayoutConfig {
  density: DensityPreset
  cardRadiusPx: number
  shadowStrength: ShadowStrength
  showWatermark: boolean
  ambientMotion?: boolean
  canvasPattern?: CanvasPatternPreset
  cardStyle?: CardStylePreset
}

export interface UiHighlightConfig {
  enabled: boolean
  intensity: HighlightIntensity
  buttonShimmer: boolean
  focusRingGlow: boolean
}

export interface UiPinnedItem {
  id: string
  label: string
  to: string
  icon?: string
  highlighted?: boolean
  accentColor?: string
}

export interface UiFloatingPadConfig {
  enabled: boolean
  collapsed: boolean
  xPct: number
  yPct: number
}

export interface UiPinningPrefs {
  dockPosition: DockPosition
  pinnedItems: UiPinnedItem[]
  appOrder: string[]
  highlightedAppKeys: string[]
  hiddenNav?: string[]
  floatingPad: UiFloatingPadConfig
}

export interface UiThemeConfig {
  presetId: string
  mode: UiMode
  colors: UiColorConfig
  typography: UiTypographyConfig
  layout: UiLayoutConfig
  highlight: UiHighlightConfig
}

export interface UiCustomization extends UiThemeConfig {
  version: 1
  pinning: UiPinningPrefs
}

export interface StoredUserUiPrefs {
  version: 1
  theme: UiThemeConfig | null
  pinning: UiPinningPrefs
}

export interface UiFontOption {
  key: string
  label: string
  category: 'sans' | 'display' | 'serif' | 'mono'
  stack: string
  sample: string
}

export const UI_FONT_CATALOG: readonly UiFontOption[] = [
  {
    key: 'geist',
    label: 'Geist (Default)',
    category: 'sans',
    stack: "'Geist Variable', 'Geist', 'IBM Plex Sans Arabic', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
    sample: 'Clean iOS-grade Corporate Sans',
  },
  {
    key: 'plus-jakarta',
    label: 'Plus Jakarta Sans',
    category: 'sans',
    stack: "'Plus Jakarta Sans', 'Switzer', 'IBM Plex Sans Arabic', system-ui, -apple-system, 'Segoe UI', sans-serif",
    sample: 'Modern Architectural Sans',
  },
  {
    key: 'switzer',
    label: 'Switzer (SWK Corporate)',
    category: 'sans',
    stack: "'Switzer', 'Plus Jakarta Sans', 'IBM Plex Sans Arabic', system-ui, -apple-system, 'Segoe UI', sans-serif",
    sample: 'Institutional Corporate Sans',
  },
  {
    key: 'ibm-plex-sans',
    label: 'IBM Plex Sans',
    category: 'sans',
    stack: "'IBM Plex Sans', 'IBM Plex Sans Arabic', system-ui, -apple-system, sans-serif",
    sample: 'Swiss Precision Enterprise',
  },
  {
    key: 'ibm-plex-arabic',
    label: 'IBM Plex Sans Arabic (Bilingual)',
    category: 'sans',
    stack: "'IBM Plex Sans Arabic', 'Plus Jakarta Sans', 'Noto Sans Arabic', system-ui, sans-serif",
    sample: 'Arabic & English Bilingual',
  },
  {
    key: 'bricolage',
    label: 'Plus Jakarta Display',
    category: 'display',
    stack: "'Plus Jakarta Sans', 'Switzer', 'IBM Plex Sans Arabic', system-ui, sans-serif",
    sample: 'Structured Executive Display',
  },
  {
    key: 'manrope',
    label: 'IBM Plex Compact',
    category: 'sans',
    stack: "'IBM Plex Sans', 'Plus Jakarta Sans', system-ui, sans-serif",
    sample: 'High-Density ERP UI',
  },
  {
    key: 'switzer-crisp',
    label: 'Switzer Crisp',
    category: 'sans',
    stack: "'Switzer', 'IBM Plex Sans', system-ui, sans-serif",
    sample: 'Precision Data Interface',
  },
  {
    key: 'instrument-sans',
    label: 'Instrument Architectural',
    category: 'display',
    stack: "'Plus Jakarta Sans', 'Switzer', system-ui, sans-serif",
    sample: 'Editorial Corporate Sans',
  },
  {
    key: 'instrument-serif',
    label: 'Corporate Serif (Georgia)',
    category: 'serif',
    stack: "'Instrument Serif', Georgia, 'Times New Roman', 'IBM Plex Sans Arabic', serif",
    sample: 'Classic Boardroom Serif',
  },
  {
    key: 'ibm-plex-mono',
    label: 'IBM Plex Mono',
    category: 'mono',
    stack: "'IBM Plex Mono', 'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, monospace",
    sample: 'AED 4,850,000.00',
  },
  {
    key: 'geist-mono',
    label: 'JetBrains Mono (Compact)',
    category: 'mono',
    stack: "'JetBrains Mono Variable', 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    sample: 'AED 4,850,000.00',
  },
  {
    key: 'jetbrains-mono',
    label: 'JetBrains Mono',
    category: 'mono',
    stack: "'JetBrains Mono Variable', 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    sample: 'ORN 51517 · 8.4% ROI',
  },
  {
    key: 'system',
    label: 'System Native (SF / Segoe)',
    category: 'sans',
    stack: "system-ui, -apple-system, 'Segoe UI', Roboto, 'IBM Plex Sans Arabic', sans-serif",
    sample: 'Native OS Platform Font',
  },
] as const

export const UI_FONT_KEY_SET = new Set<string>(UI_FONT_CATALOG.map(f => f.key))

export function fontStackFor(key: string, fallbackKey = 'geist'): string {
  return (
    UI_FONT_CATALOG.find(f => f.key === key)?.stack ??
    UI_FONT_CATALOG.find(f => f.key === fallbackKey)?.stack ??
    UI_FONT_CATALOG[0]!.stack
  )
}

export const DEFAULT_UI_THEME: UiThemeConfig = {
  presetId: 'swk-signature',
  mode: 'light',
  colors: {
    background: '#eef3f7',
    backgroundAlt: '#e1eef6',
    bgStyle: 'solid',
    cardBg: '#ffffff',
    glossCardBg: '#2f5f8f',
    headerBg: '#ffffff',
    sidebarBg: '#f7fafc',
    textPrimary: '#122535',
    textBody: '#1f2d38',
    textMuted: '#445461',
    buttonBg: '#2f5f8f',
    buttonText: '#ffffff',
    borderColor: '#d4e4ee',
    accentColor: '#35658f',
    highlightColor: '#35aded',
    highlightBg: '#edf7fd',
  },
  typography: {
    bodyFont: 'switzer',
    headingFont: 'switzer',
    monoFont: 'ibm-plex-mono',
    fontSizePx: 14,
    headingScale: 1.0,
    fontWeight: '400',
    fontStyle: 'normal',
    letterSpacing: 'normal',
    uppercaseHeadings: false,
  },
  layout: {
    density: 'comfortable',
    cardRadiusPx: 18,
    shadowStrength: 'soft',
    showWatermark: false,
    ambientMotion: true,
    canvasPattern: 'none',
    cardStyle: 'classic',
  },
  highlight: {
    enabled: true,
    intensity: 'subtle',
    buttonShimmer: false,
    focusRingGlow: false,
  },
}

export const DEFAULT_UI_PINNING: UiPinningPrefs = {
  dockPosition: 'hidden',
  pinnedItems: [],
  appOrder: [],
  highlightedAppKeys: [],
  hiddenNav: [],
  floatingPad: {
    enabled: false,
    collapsed: false,
    xPct: 2,
    yPct: 46,
  },
}

export const DEFAULT_UI_CUSTOMIZATION: UiCustomization = {
  version: 1,
  ...DEFAULT_UI_THEME,
  pinning: DEFAULT_UI_PINNING,
}

export interface UiPresetDefinition {
  id: string
  name: string
  tagline: string
  swatches: [string, string, string, string]
  theme: UiThemeConfig
}

export const UI_PRESETS: readonly UiPresetDefinition[] = [
  {
    id: 'swk-signature',
    name: 'SWK Corporate Sapphire & Navy',
    tagline: 'Official SWK Properties logo palette — architectural slate canvas, midnight navy chrome & glacial sapphire',
    swatches: ['#eef3f7', '#2f5f8f', '#35658f', '#35aded'],
    theme: DEFAULT_UI_THEME,
  },
  {
    id: 'obsidian-night-gold',
    name: 'Obsidian Night Gold',
    tagline: 'Institutional dark graphite workspace with warm champagne-bronze focus indicators',
    swatches: ['#181e23', '#21292f', '#c8a870', '#166534'],
    theme: {
      presetId: 'obsidian-night-gold',
      mode: 'dark',
      colors: {
        background: '#181e23',
        backgroundAlt: '#21292f',
        bgStyle: 'solid',
        cardBg: '#21292f',
        glossCardBg: '#2f5f8f',
        headerBg: '#1f272d',
        sidebarBg: '#1d242a',
        textPrimary: '#f4f3ef',
        textBody: '#e7f5fe',
        textMuted: '#8a9298',
        buttonBg: '#c8a870',
        buttonText: '#1d2932',
        borderColor: '#20282e',
        accentColor: '#c8a870',
        highlightColor: '#c8a870',
        highlightBg: '#231f17',
      },
      typography: { ...DEFAULT_UI_THEME.typography },
      layout: { ...DEFAULT_UI_THEME.layout },
      highlight: { enabled: true, intensity: 'subtle', buttonShimmer: false, focusRingGlow: false },
    },
  },
  {
    id: 'dubai-royal-emerald',
    name: 'Dubai Institutional Emerald',
    tagline: 'Clean neutral canvas paired with UAE Emerald primary controls',
    swatches: ['#f4f8f6', '#2f5f8f', '#166534', '#35658f'],
    theme: {
      presetId: 'dubai-royal-emerald',
      mode: 'light',
      colors: {
        background: '#f4f8f6',
        backgroundAlt: '#ebf3ee',
        bgStyle: 'solid',
        cardBg: '#ffffff',
        glossCardBg: '#113325',
        headerBg: '#ffffff',
        sidebarBg: '#f6faf7',
        textPrimary: '#0f2a1d',
        textBody: '#2c4237',
        textMuted: '#576f63',
        buttonBg: '#166534',
        buttonText: '#ffffff',
        borderColor: '#d5e4db',
        accentColor: '#166534',
        highlightColor: '#35658f',
        highlightBg: '#f0fdf4',
      },
      typography: { ...DEFAULT_UI_THEME.typography },
      layout: { ...DEFAULT_UI_THEME.layout },
      highlight: { enabled: true, intensity: 'subtle', buttonShimmer: false, focusRingGlow: false },
    },
  },
  {
    id: 'warm-arabian-sand',
    name: 'Architectural Warm Ivory',
    tagline: 'Warm parchment canvas with charcoal ink & editorial headings',
    swatches: ['#f9f6f0', '#231f1a', '#35658f', '#9f1239'],
    theme: {
      presetId: 'warm-arabian-sand',
      mode: 'light',
      colors: {
        background: '#f9f6f0',
        backgroundAlt: '#f2ece1',
        bgStyle: 'solid',
        cardBg: '#fffdfa',
        glossCardBg: '#231f1a',
        headerBg: '#fffdfa',
        sidebarBg: '#f6f1e7',
        textPrimary: '#231f1a',
        textBody: '#433a30',
        textMuted: '#74685a',
        buttonBg: '#231f1a',
        buttonText: '#ffffff',
        borderColor: '#e4dac9',
        accentColor: '#35658f',
        highlightColor: '#35658f',
        highlightBg: '#f7efe0',
      },
      typography: { ...DEFAULT_UI_THEME.typography, headingFont: 'instrument-serif', headingScale: 1.05 },
      layout: { ...DEFAULT_UI_THEME.layout, cardRadiusPx: 10 },
      highlight: { enabled: true, intensity: 'subtle', buttonShimmer: false, focusRingGlow: false },
    },
  },
  {
    id: 'executive-sapphire',
    name: 'Executive Slate & Navy',
    tagline: 'Architectural cool slate canvas with crisp corporate navy accents',
    swatches: ['#f4f7f9', '#2f5f8f', '#35658f', '#3a4853'],
    theme: {
      presetId: 'executive-sapphire',
      mode: 'light',
      colors: {
        background: '#f4f7f9',
        backgroundAlt: '#e9f0f4',
        bgStyle: 'solid',
        cardBg: '#ffffff',
        glossCardBg: '#2f5f8f',
        headerBg: '#ffffff',
        sidebarBg: '#f8fafc',
        textPrimary: '#1b2b38',
        textBody: '#303c45',
        textMuted: '#5a7082',
        buttonBg: '#2f5f8f',
        buttonText: '#ffffff',
        borderColor: '#dbe6ee',
        accentColor: '#35658f',
        highlightColor: '#35658f',
        highlightBg: '#eff6fb',
      },
      typography: { ...DEFAULT_UI_THEME.typography },
      layout: { ...DEFAULT_UI_THEME.layout, cardRadiusPx: 8 },
      highlight: { enabled: true, intensity: 'subtle', buttonShimmer: false, focusRingGlow: false },
    },
  },
  {
    id: 'high-contrast-pro',
    name: 'High-Contrast Clarity',
    tagline: 'Large high-contrast ink, strong borders & clear focus rings',
    swatches: ['#ffffff', '#000000', '#92400e', '#111111'],
    theme: {
      presetId: 'high-contrast-pro',
      mode: 'light',
      colors: {
        background: '#ffffff',
        backgroundAlt: '#f8fafc',
        bgStyle: 'solid',
        cardBg: '#ffffff',
        glossCardBg: '#000000',
        headerBg: '#ffffff',
        sidebarBg: '#f8fafc',
        textPrimary: '#000000',
        textBody: '#111111',
        textMuted: '#303c45',
        buttonBg: '#000000',
        buttonText: '#ffffff',
        borderColor: '#111111',
        accentColor: '#92400e',
        highlightColor: '#92400e',
        highlightBg: '#fef3c7',
      },
      typography: {
        ...DEFAULT_UI_THEME.typography,
        fontSizePx: 17,
        headingScale: 1.06,
        fontWeight: '600',
      },
      layout: { density: 'spacious', cardRadiusPx: 8, shadowStrength: 'none', showWatermark: false },
      highlight: { enabled: true, intensity: 'vivid', buttonShimmer: false, focusRingGlow: true },
    },
  },
  {
    id: 'midnight-emerald',
    name: 'Midnight Emerald & Gold',
    tagline: 'Deep obsidian emerald dark theme with brushed champagne gold accents',
    swatches: ['#2f5f8f', '#2f5f8f', '#179373', '#d7b158'],
    theme: {
      presetId: 'midnight-emerald',
      mode: 'dark',
      colors: {
        background: '#2f5f8f',
        backgroundAlt: '#2f5f8f',
        bgStyle: 'mesh',
        cardBg: '#2f5f8f',
        glossCardBg: '#042c22',
        headerBg: '#2f5f8f',
        sidebarBg: '#2f5f8f',
        textPrimary: '#f1f9fe',
        textBody: '#e7f5fe',
        textMuted: '#83929f',
        buttonBg: '#179373',
        buttonText: '#ffffff',
        borderColor: '#2f5f8f',
        accentColor: '#179373',
        highlightColor: '#d7b158',
        highlightBg: '#16241f',
      },
      typography: { ...DEFAULT_UI_THEME.typography },
      layout: { ...DEFAULT_UI_THEME.layout, canvasPattern: 'aurora', cardStyle: 'glass' },
      highlight: { enabled: true, intensity: 'subtle', buttonShimmer: true, focusRingGlow: true },
    },
  },
  {
    id: 'dubai-pearl-champagne',
    name: 'Dubai Pearl & Champagne',
    tagline: 'Bright pearl ivory canvas with satin gold trim and deep emerald buttons',
    swatches: ['#fbfaf7', '#ffffff', '#d7b158', '#0a4a3e'],
    theme: {
      presetId: 'dubai-pearl-champagne',
      mode: 'light',
      colors: {
        background: '#fbfaf7',
        backgroundAlt: '#f2eee6',
        bgStyle: 'solid',
        cardBg: '#ffffff',
        glossCardBg: '#063d30',
        headerBg: '#ffffff',
        sidebarBg: '#faf8f3',
        textPrimary: '#16232d',
        textBody: '#29333c',
        textMuted: '#5a7082',
        buttonBg: '#0a4a3e',
        buttonText: '#ffffff',
        borderColor: '#e7e1d4',
        accentColor: '#d7b158',
        highlightColor: '#d7b158',
        highlightBg: '#faf5e8',
      },
      typography: { ...DEFAULT_UI_THEME.typography },
      layout: { ...DEFAULT_UI_THEME.layout, canvasPattern: 'mesh-gold', cardStyle: 'gold-trim' },
      highlight: { enabled: true, intensity: 'subtle', buttonShimmer: false, focusRingGlow: false },
    },
  },
  {
    id: 'palm-marina-glass',
    name: 'Palm & Marina Azure Glass',
    tagline: 'Coastal cool frost canvas with Arabian Gulf teal-blue highlights',
    swatches: ['#edf4f9', '#ffffff', '#35658f', '#179373'],
    theme: {
      presetId: 'palm-marina-glass',
      mode: 'light',
      colors: {
        background: '#edf4f9',
        backgroundAlt: '#dfecf4',
        bgStyle: 'gradient',
        cardBg: '#ffffff',
        glossCardBg: '#2f5f8f',
        headerBg: '#ffffff',
        sidebarBg: '#f3f8fc',
        textPrimary: '#172a3a',
        textBody: '#096ca3',
        textMuted: '#4a5c6a',
        buttonBg: '#35658f',
        buttonText: '#ffffff',
        borderColor: '#cedfeb',
        accentColor: '#35658f',
        highlightColor: '#179373',
        highlightBg: '#e8f5f2',
      },
      typography: { ...DEFAULT_UI_THEME.typography },
      layout: { ...DEFAULT_UI_THEME.layout, canvasPattern: 'waves', cardStyle: 'glass' },
      highlight: { enabled: true, intensity: 'subtle', buttonShimmer: false, focusRingGlow: false },
    },
  },
  {
    id: 'creek-botanical-sage',
    name: 'Dubai Creek Botanical Sage',
    tagline: 'Calm sage-mist surfaces paired with forest emerald and brushed brass',
    swatches: ['#eff4f1', '#ffffff', '#0e6954', '#b08935'],
    theme: {
      presetId: 'creek-botanical-sage',
      mode: 'light',
      colors: {
        background: '#eff4f1',
        backgroundAlt: '#e3ece6',
        bgStyle: 'solid',
        cardBg: '#ffffff',
        glossCardBg: '#073d30',
        headerBg: '#ffffff',
        sidebarBg: '#f4f8f5',
        textPrimary: '#0d221b',
        textBody: '#294037',
        textMuted: '#566d63',
        buttonBg: '#0e6954',
        buttonText: '#ffffff',
        borderColor: '#d2dfd7',
        accentColor: '#0e6954',
        highlightColor: '#b08935',
        highlightBg: '#eef7f3',
      },
      typography: { ...DEFAULT_UI_THEME.typography },
      layout: { ...DEFAULT_UI_THEME.layout, canvasPattern: 'dots', cardStyle: 'emerald-accent' },
      highlight: { enabled: true, intensity: 'subtle', buttonShimmer: false, focusRingGlow: false },
    },
  },
  {
    id: 'burj-onyx-brass',
    name: 'Burj Onyx & Brushed Brass',
    tagline: 'Ultra-deep obsidian cards with luminous antique gold accents for evening trading',
    swatches: ['#13181c', '#1e262c', '#d7b158', '#14b8a6'],
    theme: {
      presetId: 'burj-onyx-brass',
      mode: 'dark',
      colors: {
        background: '#13181c',
        backgroundAlt: '#2f5f8f',
        bgStyle: 'solid',
        cardBg: '#1e262c',
        glossCardBg: '#2f5f8f',
        headerBg: '#2f5f8f',
        sidebarBg: '#2f5f8f',
        textPrimary: '#f5fbfe',
        textBody: '#e7f5fe',
        textMuted: '#8c9aa6',
        buttonBg: '#d7b158',
        buttonText: '#13181c',
        borderColor: '#20282f',
        accentColor: '#d7b158',
        highlightColor: '#d7b158',
        highlightBg: '#231e14',
      },
      typography: { ...DEFAULT_UI_THEME.typography },
      layout: { ...DEFAULT_UI_THEME.layout, canvasPattern: 'grid', cardStyle: 'obsidian-edge' },
      highlight: { enabled: true, intensity: 'vivid', buttonShimmer: true, focusRingGlow: true },
    },
  },
  {
    id: 'desert-terracotta',
    name: 'Arabian Desert Linen',
    tagline: 'Warm sand & terracotta tones with refined editorial serif headlines',
    swatches: ['#f7f1e8', '#fffdf9', '#9c4a2d', '#d7b158'],
    theme: {
      presetId: 'desert-terracotta',
      mode: 'light',
      colors: {
        background: '#f7f1e8',
        backgroundAlt: '#eee4d6',
        bgStyle: 'solid',
        cardBg: '#fffdf9',
        glossCardBg: '#2b1c15',
        headerBg: '#fffdf9',
        sidebarBg: '#f5eee4',
        textPrimary: '#231812',
        textBody: '#47362c',
        textMuted: '#78665b',
        buttonBg: '#9c4a2d',
        buttonText: '#ffffff',
        borderColor: '#e4d6c4',
        accentColor: '#9c4a2d',
        highlightColor: '#d7b158',
        highlightBg: '#fbf3e4',
      },
      typography: { ...DEFAULT_UI_THEME.typography, headingFont: 'instrument-serif' },
      layout: { ...DEFAULT_UI_THEME.layout, canvasPattern: 'linen', cardStyle: 'classic' },
      highlight: { enabled: true, intensity: 'subtle', buttonShimmer: false, focusRingGlow: false },
    },
  },
] as const

const HEX6_RE = /^#[0-9a-fA-F]{6}$/
const SAFE_PATH_RE = /^\/[a-zA-Z0-9/_?=&%-]{0,180}$/

export function isValidHex6(v: unknown): v is string {
  return typeof v === 'string' && HEX6_RE.test(v.trim())
}

function cleanHex(v: unknown, fallback: string): string {
  return isValidHex6(v) ? v.trim().toLowerCase() : fallback
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function isColorDark(hex: string): boolean {
  if (!isValidHex6(hex)) return false
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  // Relative perceptual luminance (YIQ)
  const yiq = (r * 299 + g * 587 + b * 114) / 1000
  return yiq < 135
}

/** Auto-adjust primary/body/muted/border/highlightBg/button text colors so contrast stays crisp against cardBg & buttonBg. */
export function autoContrastThemeColors(colors: UiColorConfig): UiColorConfig {
  const cardDark = isColorDark(colors.cardBg)
  const btnDark = isColorDark(colors.buttonBg)
  return {
    ...colors,
    textPrimary: cardDark ? '#f8fafc' : '#12171b',
    textBody: cardDark ? '#d3e1ea' : '#242d34',
    textMuted: cardDark ? '#8fa3ae' : '#5c6270',
    borderColor: cardDark ? '#262f37' : '#e5e2d9',
    buttonText: btnDark ? '#ffffff' : '#12171b',
    highlightBg: cardDark ? '#231e14' : '#fbf6ea',
  }
}

const CANVAS_PATTERN_SET = new Set<string>(CANVAS_PATTERNS.map(p => p.id))
const CARD_STYLE_SET = new Set<string>(CARD_STYLES.map(s => s.id))

export function sanitizeUiTheme(input: unknown, base: UiThemeConfig = DEFAULT_UI_THEME): UiThemeConfig {
  if (!input || typeof input !== 'object') return structuredClone(base)
  const raw = input as Record<string, any>
  const c = (raw.colors && typeof raw.colors === 'object' ? raw.colors : {}) as Record<string, any>
  const t = (raw.typography && typeof raw.typography === 'object' ? raw.typography : {}) as Record<string, any>
  const l = (raw.layout && typeof raw.layout === 'object' ? raw.layout : {}) as Record<string, any>
  const h = (raw.highlight && typeof raw.highlight === 'object' ? raw.highlight : {}) as Record<string, any>

  const mode: UiMode = raw.mode === 'dark' || raw.mode === 'custom' || raw.mode === 'light' ? raw.mode : base.mode
  const bgStyle: BgStyle = c.bgStyle === 'solid' || c.bgStyle === 'gradient' || c.bgStyle === 'mesh' ? c.bgStyle : base.colors.bgStyle
  const fontWeight: FontWeightPreset =
    t.fontWeight === '400' || t.fontWeight === '500' || t.fontWeight === '600' || t.fontWeight === '700'
      ? t.fontWeight
      : base.typography.fontWeight
  const fontStyle: FontStylePreset = t.fontStyle === 'italic' || t.fontStyle === 'normal' ? t.fontStyle : base.typography.fontStyle
  const letterSpacing: LetterSpacingPreset =
    t.letterSpacing === 'tight' || t.letterSpacing === 'wide' || t.letterSpacing === 'normal'
      ? t.letterSpacing
      : base.typography.letterSpacing
  const density: DensityPreset =
    l.density === 'compact' || l.density === 'spacious' || l.density === 'comfortable' ? l.density : base.layout.density
  const shadowStrength: ShadowStrength =
    l.shadowStrength === 'none' || l.shadowStrength === 'soft' || l.shadowStrength === 'elevated'
      ? l.shadowStrength
      : base.layout.shadowStrength
  const intensity: HighlightIntensity =
    h.intensity === 'off' || h.intensity === 'subtle' || h.intensity === 'vivid' ? h.intensity : base.highlight.intensity
  const canvasPattern =
    typeof l.canvasPattern === 'string' && CANVAS_PATTERN_SET.has(l.canvasPattern)
      ? (l.canvasPattern as CanvasPatternPreset)
      : (base.layout.canvasPattern ?? 'none')
  const cardStyle =
    typeof l.cardStyle === 'string' && CARD_STYLE_SET.has(l.cardStyle)
      ? (l.cardStyle as CardStylePreset)
      : (base.layout.cardStyle ?? 'classic')

  const presetId =
    typeof raw.presetId === 'string' && /^[a-z0-9_-]{1,40}$/i.test(raw.presetId) ? raw.presetId : base.presetId

  return {
    presetId,
    mode,
    colors: {
      background: cleanHex(c.background, base.colors.background),
      backgroundAlt: cleanHex(c.backgroundAlt, base.colors.backgroundAlt),
      bgStyle,
      cardBg: cleanHex(c.cardBg, base.colors.cardBg),
      glossCardBg: cleanHex(c.glossCardBg, base.colors.glossCardBg),
      headerBg: cleanHex(c.headerBg, base.colors.headerBg),
      sidebarBg: cleanHex(c.sidebarBg, base.colors.sidebarBg),
      textPrimary: cleanHex(c.textPrimary, base.colors.textPrimary),
      textBody: cleanHex(c.textBody, base.colors.textBody),
      textMuted: cleanHex(c.textMuted, base.colors.textMuted),
      buttonBg: cleanHex(c.buttonBg, base.colors.buttonBg),
      buttonText: cleanHex(c.buttonText, base.colors.buttonText),
      borderColor: cleanHex(c.borderColor, base.colors.borderColor),
      accentColor: cleanHex(c.accentColor, base.colors.accentColor),
      highlightColor: cleanHex(c.highlightColor, base.colors.highlightColor),
      highlightBg: cleanHex(c.highlightBg, base.colors.highlightBg),
    },
    typography: {
      bodyFont: typeof t.bodyFont === 'string' && UI_FONT_KEY_SET.has(t.bodyFont) ? t.bodyFont : base.typography.bodyFont,
      headingFont: typeof t.headingFont === 'string' && UI_FONT_KEY_SET.has(t.headingFont) ? t.headingFont : base.typography.headingFont,
      monoFont: typeof t.monoFont === 'string' && UI_FONT_KEY_SET.has(t.monoFont) ? t.monoFont : base.typography.monoFont,
      fontSizePx: Math.round(clampNum(t.fontSizePx, 12, 20, base.typography.fontSizePx)),
      headingScale: Number(clampNum(t.headingScale, 0.85, 1.3, base.typography.headingScale).toFixed(2)),
      fontWeight,
      fontStyle,
      letterSpacing,
      uppercaseHeadings: typeof t.uppercaseHeadings === 'boolean' ? t.uppercaseHeadings : base.typography.uppercaseHeadings,
    },
    layout: {
      density,
      cardRadiusPx: Math.round(clampNum(l.cardRadiusPx, 8, 32, base.layout.cardRadiusPx)),
      shadowStrength,
      showWatermark: typeof l.showWatermark === 'boolean' ? l.showWatermark : base.layout.showWatermark,
      ambientMotion: typeof l.ambientMotion === 'boolean' ? l.ambientMotion : (base.layout.ambientMotion ?? true),
      canvasPattern,
      cardStyle,
    },
    highlight: {
      enabled: typeof h.enabled === 'boolean' ? h.enabled : base.highlight.enabled,
      intensity,
      buttonShimmer: typeof h.buttonShimmer === 'boolean' ? h.buttonShimmer : base.highlight.buttonShimmer,
      focusRingGlow: typeof h.focusRingGlow === 'boolean' ? h.focusRingGlow : base.highlight.focusRingGlow,
    },
  }
}

export function sanitizeUiPinning(input: unknown, base: UiPinningPrefs = DEFAULT_UI_PINNING): UiPinningPrefs {
  if (!input || typeof input !== 'object') return structuredClone(base)
  const raw = input as Record<string, any>
  const dockPosition: DockPosition =
    raw.dockPosition === 'top' ||
    raw.dockPosition === 'bottom' ||
    raw.dockPosition === 'left' ||
    raw.dockPosition === 'right' ||
    raw.dockPosition === 'hidden'
      ? raw.dockPosition
      : base.dockPosition

  const seenIds = new Set<string>()
  const pinnedItems: UiPinnedItem[] = []
  if (Array.isArray(raw.pinnedItems)) {
    for (const item of raw.pinnedItems) {
      if (!item || typeof item !== 'object') continue
      const to = typeof item.to === 'string' ? item.to.trim() : ''
      if (
        !to ||
        !SAFE_PATH_RE.test(to) ||
        to.startsWith('//') ||
        to.startsWith('/print') ||
        to === '/login' ||
        to.startsWith('/login/') ||
        to.startsWith('/login?')
      ) {
        continue
      }
      const id = (typeof item.id === 'string' && item.id.trim() ? item.id.trim() : to).slice(0, 80)
      if (seenIds.has(id)) continue
      seenIds.add(id)
      const label = String(item.label || to).replace(/\s+/g, ' ').trim().slice(0, 48) || to
      const icon = typeof item.icon === 'string' && /^[a-zA-Z0-9_-]{1,36}$/.test(item.icon) ? item.icon : undefined
      const accentColor = isValidHex6(item.accentColor) ? item.accentColor.toLowerCase() : undefined
      pinnedItems.push({
        id,
        label,
        to,
        ...(icon ? { icon } : {}),
        highlighted: Boolean(item.highlighted),
        ...(accentColor ? { accentColor } : {}),
      })
      if (pinnedItems.length >= 24) break
    }
  } else {
    pinnedItems.push(...base.pinnedItems)
  }

  const appOrder = Array.isArray(raw.appOrder)
    ? Array.from(
        new Set(
          raw.appOrder
            .filter((k: unknown): k is string => typeof k === 'string' && /^[a-z0-9_-]{1,32}$/.test(k))
            .slice(0, 40),
        ),
      )
    : [...base.appOrder]

  const highlightedAppKeys = Array.isArray(raw.highlightedAppKeys)
    ? Array.from(
        new Set(
          raw.highlightedAppKeys
            .filter((k: unknown): k is string => typeof k === 'string' && /^[a-z0-9_-]{1,32}$/.test(k))
            .slice(0, 20),
        ),
      )
    : [...base.highlightedAppKeys]

  const hiddenNav = Array.isArray(raw.hiddenNav)
    ? Array.from(
        new Set(
          raw.hiddenNav
            .filter((k: unknown): k is string => typeof k === 'string' && /^(app:[a-z0-9_-]{1,32}|\/[a-zA-Z0-9/_?=&%-]{1,120})$/.test(k))
            .slice(0, 120),
        ),
      )
    : [...(base.hiddenNav ?? [])]

  const fp = raw.floatingPad && typeof raw.floatingPad === 'object' ? raw.floatingPad : {}
  const floatingPad: UiFloatingPadConfig = {
    enabled: typeof fp.enabled === 'boolean' ? fp.enabled : base.floatingPad.enabled,
    collapsed: typeof fp.collapsed === 'boolean' ? fp.collapsed : base.floatingPad.collapsed,
    xPct: Number(clampNum(fp.xPct, 1, 95, base.floatingPad.xPct).toFixed(1)),
    yPct: Number(clampNum(fp.yPct, 8, 90, base.floatingPad.yPct).toFixed(1)),
  }

  return { dockPosition, pinnedItems, appOrder, highlightedAppKeys, hiddenNav, floatingPad }
}

export function resolveUiCustomization(
  companyDefault: UiThemeConfig | null,
  personalTheme: UiThemeConfig | null,
  pinning: UiPinningPrefs | null,
): UiCustomization {
  const effectiveTheme = personalTheme ?? companyDefault ?? DEFAULT_UI_THEME
  return {
    version: 1,
    ...sanitizeUiTheme(effectiveTheme, DEFAULT_UI_THEME),
    pinning: sanitizeUiPinning(pinning, DEFAULT_UI_PINNING),
  }
}

export interface UiAccessUser {
  id?: number | null
  email?: string | null
  name?: string | null
  role?: string | null
  role_name?: string | null
  party_id?: number | null
  permissions?: '*' | Record<string, string[]> | null
  access?: AccessFlags | null
}

const PORTAL_PINNABLE_PREFIXES = [
  '/portal',
  '/calendar',
  '/profile',
  '/customise-ui',
  '/workspace-tools',
  '/e/leases',
  '/e/invoices',
  '/e/receipts',
  '/e/maintenance',
  '/e/quotations',
  '/e/jobs',
  '/e/tickets',
]

const MODULE_ROUTE_RULES: Array<[string, string]> = [
  ['/dubai-agency-hub', 'properties'],
  ['/listings', 'properties'],
  ['/offplan', 'properties'],
  ['/secondary', 'properties'],
  ['/smart-search', 'properties'],
  ['/pipeline', 'sales'],
  ['/agents', 'hr'],
  ['/pdc', 'leases'],
  ['/inspect', 'leases'],
  ['/rera', 'compliance'],
  ['/compliance', 'compliance'],
  ['/owners', 'finance'],
  ['/finance', 'finance'],
  ['/expenses', 'finance'],
  ['/reports', 'reports'],
  ['/documents', 'documents'],
  ['/document-tools', 'documents'],
  ['/client-vault', 'documents'],
  ['/crm', 'crm'],
  ['/cold-calling', 'crm'],
  ['/mortgage-desk', 'crm'],
  ['/whatsapp', 'crm'],
  ['/website', 'website'],
  ['/ai-training', 'ai'],
  ['/ai', 'ai'],
  ['/my-work', 'projects'],
  ['/work/', 'projects'],
  ['/hr/', 'hr'],
]

const ADMIN_ROUTE_PREFIXES = [
  '/admin',
  '/enterprise/master-os',
  '/recycle-bin',
  '/withdrawals',
  '/automations',
]

/**
 * Shared client + server RBAC check mirroring App.tsx route guards.
 * Determines whether a signed-in user is permitted to pin and open `rawPath`.
 */
export function isRoutePinnableForUser(
  rawPath: string,
  user: UiAccessUser | null | undefined,
  canModule: (module: string, action?: 'view') => boolean,
  entityModuleLookup?: (entityKey: string) => string | undefined,
): boolean {
  if (!user) return false
  const trimmed = String(rawPath || '').trim()
  if (!trimmed || !SAFE_PATH_RE.test(trimmed) || trimmed.startsWith('//')) return false
  const clean = trimmed.split('?')[0] || ''
  if (
    !clean ||
    clean === '/login' ||
    clean.startsWith('/login/') ||
    clean.startsWith('/print') ||
    clean.startsWith('/t/') ||
    clean.startsWith('/l/')
  ) {
    return false
  }

  // Customer Portal accounts: strictly scoped allowlist
  if (user.party_id) {
    return PORTAL_PINNABLE_PREFIXES.some(p => clean === p || clean.startsWith(p + '/'))
  }

  // Hardcoded elevated/special routes
  if (clean === '/shabibs-corner' || clean.startsWith('/shabibs-corner/')) return canAccessShabibsCorner(user)
  if (clean === '/master-log' || clean.startsWith('/master-log/')) return canAccessMasterLog(user)
  if (clean === '/crm-vault' || clean.startsWith('/crm-vault/')) return canAccessCrmVault(user)
  if (clean === '/field-live' || clean.startsWith('/field-live/')) return canAccessFieldLiveMap(user)
  if (clean === '/reception-display' || clean.startsWith('/reception-display/')) return canPrintReceptionQr(user)
  if (clean === '/studio' || clean.startsWith('/studio/')) return canAccessDocumentTemplates(user) && canModule('documents', 'view')
  if (clean === '/command-center' || clean.startsWith('/command-center/')) return canAccessSwkAdminLogic(user) || canPrintReceptionQr(user)
  if (clean === '/hr/wps' || clean.startsWith('/hr/wps/')) return canViewEmployeeRecords(user) && canModule('hr', 'view')

  // Independent profile excludes company operations (reception QR, field visits, warnings, withdrawals)
  if (
    isIndependentExecutiveUser(user) &&
    (clean === '/reception-qr' ||
      clean.startsWith('/reception-qr/') ||
      clean === '/field-duty' ||
      clean.startsWith('/field-duty/') ||
      clean === '/my-warnings' ||
      clean === '/withdrawals')
  ) {
    return false
  }

  // Restricted staff allowlist check
  if (isRestrictedStaffUser(user) && !isAllowedPathForRestrictedStaff(clean)) return false

  // Admin-gated prefixes
  if (ADMIN_ROUTE_PREFIXES.some(p => clean === p || clean.startsWith(p + '/'))) {
    return canAccessSwkAdminLogic(user) && canModule('admin', 'view')
  }

  // Generic entity routes /e/:entity or /e/:entity/:id (fail-closed when lookup missing or entity unknown/child)
  if (clean.startsWith('/e/')) {
    const entityKey = clean.split('/')[2] || ''
    if (!/^[a-z0-9_]+$/.test(entityKey)) return false
    if (entityKey === 'universal_approvals' && !canAccessSwkAdminLogic(user)) return false
    if (entityKey === 'doc_templates' && !canAccessDocumentTemplates(user)) return false
    if (RESTRICTED_HR_PII_ENTITIES.has(entityKey) && !canViewEmployeeRecords(user)) return false
    if (!entityModuleLookup) return false
    const mod = entityModuleLookup(entityKey)
    if (!mod) return false
    if (mod === 'admin' && !canAccessSwkAdminLogic(user)) return false
    return canModule(mod, 'view')
  }

  // Module-gated feature routes
  for (const [prefix, mod] of MODULE_ROUTE_RULES) {
    if (clean === prefix || clean.startsWith(prefix + '/')) {
      return canModule(mod, 'view')
    }
  }

  // General authenticated staff routes (/home, /dashboard, /chat, /phone, /field-duty, /customise-ui, /profile, /calendar, /market, /team, /utilities, /mobile-apps, etc.)
  return true
}

const RESTRICTED_APP_KEYS = new Set(['messages', 'phone', 'attendance', 'tools', 'market_pulse', 'general'])

const APP_KEY_REQUIRED_MODULES: Record<string, string[]> = {
  messages: [],
  phone: [],
  tools: [],
  field: [],
  team: [],
  dashboard: ['dashboard', 'reports'],
  work: ['projects', 'admin'],
  pipeline: ['sales', 'properties'],
  clients: ['crm'],
  cold_calling: ['crm'],
  mortgage_desk: ['crm'],
  sales: ['sales', 'mandates', 'transactions', 'leases', 'finance'],
  vault: ['documents'],
  finance: ['finance'],
  expenses: ['finance'],
  compliance: ['compliance'],
  website: ['website'],
  ai_lab: ['ai'],
}

export function isAppKeyAllowedForUser(
  key: string,
  user: UiAccessUser | null | undefined,
  canModule: (module: string, action?: 'view') => boolean,
): boolean {
  if (!user || user.party_id) return false
  if (isRestrictedStaffUser(user)) return RESTRICTED_APP_KEYS.has(key)
  if (isIndependentExecutiveUser(user) && (key === 'field' || key === 'command' || key === 'admin' || key === 'finance' || key === 'expenses' || key === 'website')) {
    return false
  }
  if (key === 'shabib_corner') return canAccessShabibsCorner(user)
  if (key === 'master_log') return canAccessMasterLog(user)
  if (key === 'admin') return canAccessSwkAdminLogic(user) && canModule('admin', 'view')
  if (key === 'command') return canAccessSwkAdminLogic(user) || canPrintReceptionQr(user)
  if (!(key in APP_KEY_REQUIRED_MODULES)) return false
  const mods = APP_KEY_REQUIRED_MODULES[key]!
  if (mods.length === 0) return true
  return mods.some(m => canModule(m, 'view'))
}

export function filterPinningForUser(
  pinning: UiPinningPrefs,
  user: UiAccessUser | null | undefined,
  canModule: (module: string, action?: 'view') => boolean,
  entityModuleLookup?: (entityKey: string) => string | undefined,
): { pinning: UiPinningPrefs; strippedCount: number } {
  const beforePins = pinning.pinnedItems.length
  const beforeApps = pinning.highlightedAppKeys.length + pinning.appOrder.length
  const pinnedItems = pinning.pinnedItems.filter(p => isRoutePinnableForUser(p.to, user, canModule, entityModuleLookup))
  const highlightedAppKeys = pinning.highlightedAppKeys.filter(k => isAppKeyAllowedForUser(k, user, canModule))
  const appOrder = pinning.appOrder.filter(k => isAppKeyAllowedForUser(k, user, canModule))
  const strippedCount =
    (beforePins - pinnedItems.length) + (beforeApps - highlightedAppKeys.length - appOrder.length)
  return {
    pinning: { ...pinning, pinnedItems, highlightedAppKeys, appOrder },
    strippedCount,
  }
}
