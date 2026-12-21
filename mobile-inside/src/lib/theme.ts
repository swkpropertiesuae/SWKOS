/**
 * SWK Institutional Palette for SWK Inside:
 * Bright frosted corporate light theme matching SWK OS (#EEF2F7 cool alabaster canvas,
 * #FFFFFF crisp cards, #061428 Midnight Navy ink, #144272 Institutional Sapphire brand,
 * #5E9ED2 Glacial Chrome accents).
 */
export const Brand = {
  alabaster: '#EEF2F7',
  white: '#FFFFFF',
  midnight: '#061428',
  emerald: '#144272',
  emeraldDeep: '#0B2A4D',
  emeraldBright: '#2A6DB0',
  gold: '#5E9ED2',
  goldSoft: '#EEF5FC',
} as const;

const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#EEF2F7',
  surface: '#FFFFFF',
  surfaceAlt: '#E6EDF6',
  border: '#DCE5F0',
  text: '#061428',
  textMuted: '#475C78',
  textFaint: '#7689A3',
  brand: '#144272',
  brandSoft: '#E3EFFA',
  onBrand: '#FFFFFF',
  accent: '#5E9ED2',
  accentInk: '#184B7E',
  panel: '#061428',
  header: '#FFFFFF',
  onHeader: '#061428',
  onHeaderMuted: '#475C78',
  headerButton: '#EEF3F9',
  headerButtonPressed: '#DCE5F0',
  bubbleOut: '#144272',
  bubbleOutText: '#FFFFFF',
  bubbleIn: '#FFFFFF',
  bubbleInText: '#061428',
  chatBg: '#E7EEF7',
  success: '#059669',
  warning: '#B45309',
  danger: '#DC2626',
  whatsapp: '#15803D',
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#06101F',
  surface: '#0D1C33',
  surfaceAlt: '#132842',
  border: '#1F3A5C',
  text: '#F2F6FB',
  textMuted: '#A5BBD6',
  textFaint: '#7189A8',
  brand: '#5E9ED2',
  brandSoft: '#132F50',
  onBrand: '#06101F',
  accent: '#8FC1EC',
  accentInk: '#B8D8F4',
  panel: '#040B16',
  header: '#0A192F',
  onHeader: '#FFFFFF',
  onHeaderMuted: '#9FB9D6',
  headerButton: 'rgba(255,255,255,0.08)',
  headerButtonPressed: 'rgba(255,255,255,0.18)',
  bubbleOut: '#1D5A96',
  bubbleOutText: '#FFFFFF',
  bubbleIn: '#132842',
  bubbleInText: '#F2F6FB',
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
