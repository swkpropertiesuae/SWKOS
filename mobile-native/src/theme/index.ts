import { useMemo } from 'react';

import { DEFAULT_OWNER_UI_CONFIG, useOwnerConfig } from '@/lib/owner-config';

// Official SWK Properties Corporate Logo Palette — Midnight Navy, Institutional Sapphire & Glacial Chrome.
export const Brand = {
  navy: '#061428',
  navySurface: '#0A192F',
  teal: '#144272',
  emerald: '#1B5288',
  emeraldBright: '#2A6DB0',
  emeraldDeep: '#0B2A4D',
  mint: '#9EC5E6',
  gold: '#5E9ED2',
  goldGleam: '#B8D8F4',
  goldDeep: '#0B2A4D',
  alabaster: '#EEF2F7',
  mistStart: '#DDEAF7',
  mistMid: '#EDF4FB',
  mistEnd: '#F7FAFD',
  cardBorder: '#DCE5F0',
};

function isDarkHex(hex: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.45;
}

// High-contrast SWK Frosted Siren light corporate surfaces,
// preserving vivid semantic Green (Ongoing/Approved), Red (Lost/Alert/SOS), and Amber (Follow-Up).
const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#EEF2F7',
  surface: '#FFFFFF',
  surfaceAlt: '#E7EEF7',
  border: '#D8E3F0',
  text: '#061428',
  textMuted: '#475B75',
  textFaint: '#647994',
  primary: '#061428',
  primaryText: '#FFFFFF',
  brand: Brand.teal,
  accent: '#184B7E',
  gold: Brand.gold,
  success: '#059669',
  warning: '#B45309',
  danger: '#B91C1C',
  alertAccent: '#E11D48',
  alertBg: '#FFF1F2',
  alertBorder: '#FDA4AF',
  info: '#1B5288',
  hero: '#061428',
  heroText: '#FFFFFF',
  heroMuted: '#B8D8F4',
  cardRadius: 22,
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#040E1E',
  surface: '#0A1B33',
  surfaceAlt: '#112744',
  border: '#254266',
  text: '#F8FAFC',
  textMuted: '#A8BFD8',
  textFaint: '#7892B0',
  primary: '#5E9ED2',
  primaryText: '#040E1E',
  brand: '#5E9ED2',
  accent: Brand.goldGleam,
  gold: Brand.goldGleam,
  success: '#34D399',
  warning: '#FBBF24',
  danger: '#F87171',
  alertAccent: '#F43F5E',
  alertBg: '#2B0B17',
  alertBorder: '#BE123C',
  info: '#9EC5E6',
  hero: '#0B2242',
  heroText: '#FFFFFF',
  heroMuted: '#B8D8F4',
  cardRadius: 22,
};

export type Theme = typeof light;

/**
 * SWK OS Mobile always uses the locked SWK Frosted Sapphire light corporate look,
 * dynamically synchronized with the Owner's published company-wide colors and corner radius
 * from `/api/v1/office/ui-config`.
 */
export function useTheme(): Theme {
  const scheme = 'light' as Theme['scheme'];
  const { config } = useOwnerConfig();

  return useMemo(() => {
    const base = scheme === 'dark' ? dark : light;
    const ownerHero =
      config.heroBgColor && config.heroBgColor !== DEFAULT_OWNER_UI_CONFIG.heroBgColor && isDarkHex(config.heroBgColor);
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
export const radius = { sm: 8, md: 12, lg: 22, xl: 26, pill: 999 } as const;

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
