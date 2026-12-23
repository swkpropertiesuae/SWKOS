/**
 * SWK Institutional Palette for SWK Inside:
 * Bright frosted corporate light theme matching SWK OS (#F0F7FC cool alabaster canvas,
 * #FFFFFF crisp cards, #122535 Midnight Navy ink, #2F5F8F Institutional Sapphire brand,
 * #35ADED Glacial Chrome accents).
 */
export const Brand = {
  alabaster: '#F0F7FC',
  white: '#FFFFFF',
  midnight: '#122535',
  emerald: '#2F5F8F',
  emeraldDeep: '#096CA3',
  emeraldBright: '#35658F',
  gold: '#35ADED',
  goldSoft: '#EEF7FC',
} as const;

const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#F0F7FC',
  surface: '#FFFFFF',
  surfaceAlt: '#E6F0F6',
  border: '#DBE9F1',
  text: '#122535',
  textMuted: '#4D6372',
  textFaint: '#7B909E',
  brand: '#2F5F8F',
  brandSoft: '#E3F1FA',
  onBrand: '#FFFFFF',
  accent: '#35ADED',
  accentInk: '#096CA3',
  panel: '#122535',
  header: '#FFFFFF',
  onHeader: '#122535',
  onHeaderMuted: '#4D6372',
  headerButton: '#EEF5F9',
  headerButtonPressed: '#DBE9F1',
  bubbleOut: '#2F5F8F',
  bubbleOutText: '#FFFFFF',
  bubbleIn: '#FFFFFF',
  bubbleInText: '#122535',
  chatBg: '#E6F3FB',
  success: '#059669',
  warning: '#B45309',
  danger: '#DC2626',
  whatsapp: '#15803D',
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#06101F',
  surface: '#0D1C33',
  surfaceAlt: '#132F42',
  border: '#1F445C',
  text: '#F2F8FB',
  textMuted: '#AAC1D1',
  textFaint: '#7691A3',
  brand: '#35ADED',
  brandSoft: '#133850',
  onBrand: '#06101F',
  accent: '#98C5E3',
  accentInk: '#C9E9FB',
  panel: '#040B16',
  header: '#17303F',
  onHeader: '#FFFFFF',
  onHeaderMuted: '#A5BFD0',
  headerButton: 'rgba(255,255,255,0.08)',
  headerButtonPressed: 'rgba(255,255,255,0.18)',
  bubbleOut: '#1D6696',
  bubbleOutText: '#FFFFFF',
  bubbleIn: '#132F42',
  bubbleInText: '#F2F8FB',
  chatBg: '#081527',
  success: '#34D399',
  warning: '#FBBF24',
  danger: '#F87171',
  whatsapp: '#22C55E',
};

export type Theme = typeof light;

/** Dark palette retained for future parity; SWK Inside ships in bright frosted light mode. */
export const darkTheme = dark;

export function useTheme(): Theme {
  return light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, pill: 999 } as const;

export const FONT_FILES = {
  PlusJakartaSans_400Regular: require('@/../assets/fonts/PlusJakartaSans_400Regular.ttf'),
  PlusJakartaSans_500Medium: require('@/../assets/fonts/PlusJakartaSans_500Medium.ttf'),
  PlusJakartaSans_600SemiBold: require('@/../assets/fonts/PlusJakartaSans_600SemiBold.ttf'),
  PlusJakartaSans_700Bold: require('@/../assets/fonts/PlusJakartaSans_700Bold.ttf'),
  PlusJakartaSans_800ExtraBold: require('@/../assets/fonts/PlusJakartaSans_800ExtraBold.ttf'),
};

export const font = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  heavy: 'PlusJakartaSans_800ExtraBold',
} as const;
