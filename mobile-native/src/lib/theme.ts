import { useMemo } from 'react';

import { DEFAULT_OWNER_UI_CONFIG, useOwnerConfig } from './owner-config';

// Official SWK Properties Corporate Logo Palette — Midnight Navy, Institutional Sapphire & Glacial Chrome.
export const Brand = {
  navy: '#061428',
  navySurface: '#0a192f',
  teal: '#144272',
  emerald: '#1b5288',
  mint: '#9ec5e6',
  gold: '#5e9ed2',
  goldGleam: '#b8d8f4',
  goldDeep: '#0b2a4d',
};

// High-contrast architectural platinum-slate surfaces paired with SWK Midnight Navy & Institutional Sapphire,
// preserving vivid semantic Green (Ongoing/Approved), Red (Lost/Alert/SOS), and Amber (Follow-Up).
const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#eef2f7',
  surface: '#ffffff',
  surfaceAlt: '#f1f5fb',
  border: '#cbd7e6',
  text: '#061428',
  textMuted: '#475b75',
  textFaint: '#667c99',
  primary: '#061428',
  primaryText: '#ffffff',
  brand: Brand.teal,
  accent: '#144272',
  gold: Brand.gold,
  success: '#059669',
  warning: '#d97706',
  danger: '#dc2626',
  alertAccent: '#e11d48',
  alertBg: '#fff1f2',
  alertBorder: '#fda4af',
  info: '#1b5288',
  hero: '#061428',
  heroText: '#ffffff',
  heroMuted: '#b8d8f4',
  cardRadius: 16,
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#040e1e',
  surface: '#0a1b33',
  surfaceAlt: '#112744',
  border: '#254266',
  text: '#f8fafc',
  textMuted: '#a8bfd8',
  textFaint: '#7892b0',
  primary: '#5e9ed2',
  primaryText: '#040e1e',
  brand: '#5e9ed2',
  accent: Brand.goldGleam,
  gold: Brand.goldGleam,
  success: '#34d399',
  warning: '#fbbf24',
  danger: '#f87171',
  alertAccent: '#f43f5e',
  alertBg: '#2b0b17',
  alertBorder: '#be123c',
  info: '#9ec5e6',
  hero: '#0b2242',
  heroText: '#ffffff',
  heroMuted: '#b8d8f4',
  cardRadius: 16,
};

export type Theme = typeof light;

/**
 * Returns the active SWK Corporate theme dynamically synchronized with the Owner's published
 * company-wide colors and corner radius from `/api/v1/office/ui-config`.
 */
export function useTheme(): Theme {
  // SWK OS always uses its light corporate look, whatever the phone's dark-mode setting, so every screen looks the same
  // on every phone (and matches SWK Inside and the iPhone Home Screen app). The dark palette stays for reference.
  const scheme = 'light' as Theme['scheme'];
  const { config } = useOwnerConfig();

  return useMemo(() => {
    const base = scheme === 'dark' ? dark : light;
    const ownerHero = config.heroBgColor && config.heroBgColor !== DEFAULT_OWNER_UI_CONFIG.heroBgColor;
    const ownerRadius = config.cardRadiusPx && config.cardRadiusPx !== DEFAULT_OWNER_UI_CONFIG.cardRadiusPx;
    return {
      ...base,
      brand: scheme === 'dark' ? base.brand : config.highlightColor || base.brand,
      hero: scheme !== 'dark' && ownerHero ? config.heroBgColor : base.hero,
      gold: config.goldColor || base.gold,
      cardRadius: ownerRadius ? config.cardRadiusPx : base.cardRadius,
    };
  }, [scheme, config]);
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
export const radius = { sm: 8, md: 10, lg: 14, xl: 18, pill: 999 } as const;

/** Plus Jakarta Sans, the SWK OS UI font, one family per weight (React Native needs a family name per weight). */
export const FONT_FILES = {
  PlusJakartaSans_400Regular: require('@/../assets/fonts/PlusJakartaSans_400Regular.ttf'),
  PlusJakartaSans_500Medium: require('@/../assets/fonts/PlusJakartaSans_500Medium.ttf'),
  PlusJakartaSans_600SemiBold: require('@/../assets/fonts/PlusJakartaSans_600SemiBold.ttf'),
  PlusJakartaSans_700Bold: require('@/../assets/fonts/PlusJakartaSans_700Bold.ttf'),
  PlusJakartaSans_800ExtraBold: require('@/../assets/fonts/PlusJakartaSans_800ExtraBold.ttf'),
};

export function fontFor(weight: string | number | undefined): string {
  const w = Number(weight ?? 400) || 400;
  if (w >= 800) return 'PlusJakartaSans_800ExtraBold';
  if (w >= 700) return 'PlusJakartaSans_700Bold';
  if (w >= 600) return 'PlusJakartaSans_600SemiBold';
  if (w >= 500) return 'PlusJakartaSans_500Medium';
  return 'PlusJakartaSans_400Regular';
}
