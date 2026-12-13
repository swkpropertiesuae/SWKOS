/**
 * SWK Inside palette: a bright, corporate light theme (white headers, SWK navy text and sapphire accents) that matches
 * the SWK OS app on every phone. Outgoing bubbles use the brand sapphire; incoming use white.
 */
const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#f3f6fa',
  surface: '#ffffff',
  surfaceAlt: '#eef3f9',
  border: '#dbe4ef',
  text: '#0a192f',
  textMuted: '#4d6280',
  textFaint: '#7d90aa',
  brand: '#144272',
  brandSoft: '#e3edf8',
  onBrand: '#ffffff',
  accent: '#2c74b3',
  header: '#ffffff',
  onHeader: '#0a192f',
  onHeaderMuted: '#4d6280',
  headerButton: '#eef3f9',
  headerButtonPressed: '#dbe4ef',
  bubbleOut: '#144272',
  bubbleOutText: '#ffffff',
  bubbleIn: '#ffffff',
  bubbleInText: '#0a192f',
  chatBg: '#e9eff6',
  success: '#0f9d6b',
  warning: '#c77700',
  danger: '#d92d3a',
  whatsapp: '#1f9d55',
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#06101f',
  surface: '#0d1c33',
  surfaceAlt: '#132842',
  border: '#1f3a5c',
  text: '#f2f6fb',
  textMuted: '#a5bbd6',
  textFaint: '#7189a8',
  brand: '#5e9ed2',
  brandSoft: '#132f50',
  onBrand: '#06101f',
  accent: '#8fc1ec',
  header: '#0a192f',
  onHeader: '#ffffff',
  onHeaderMuted: '#9fb9d6',
  headerButton: 'rgba(255,255,255,0.08)',
  headerButtonPressed: 'rgba(255,255,255,0.18)',
  bubbleOut: '#1d5a96',
  bubbleOutText: '#ffffff',
  bubbleIn: '#132842',
  bubbleInText: '#f2f6fb',
  chatBg: '#081527',
  success: '#34d399',
  warning: '#fbbf24',
  danger: '#f87171',
  whatsapp: '#34c76f',
};

export type Theme = typeof light;

/** Dark palette kept for a possible future switch; the app ships in the light theme on every phone. */
export const darkTheme = dark;

export function useTheme(): Theme {
  return light;
}

/** Generous spacing scale: the app should feel calm, never crowded. */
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
