import { useMemo } from 'react';

import { DEFAULT_OWNER_UI_CONFIG, useOwnerConfig } from '@/lib/owner-config';

// Sky blue SWK palette. The logo and printed papers keep their own navy; the app does not use navy as a surface.
export const Brand = {
  navy: '#122535',
  navySurface: '#17303F',
  teal: '#2F5F8F',
  emerald: '#35658F',
  emeraldBright: '#3F70A0',
  emeraldDeep: '#096CA3',
  mint: '#BFE4F9',
  gold: '#35ADED',
  goldGleam: '#C9E9FB',
  goldDeep: '#096CA3',
  alabaster: '#F0F7FC',
  mistStart: '#BFE4F9',
  mistMid: '#D9F0FD',
  mistEnd: '#F0F7FC',
  cardBorder: '#DDEBF5',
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

// Light sky page, white cards. Green, amber and red keep their meaning (done, follow up, problem).
const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#F0F7FC',
  surface: '#FFFFFF',
  surfaceAlt: '#E8F4FB',
  border: '#DDEBF5',
  text: '#122535',
  textMuted: '#4E6577',
  textFaint: '#647B8D',
  primary: '#35658F',
  primaryText: '#FFFFFF',
  /** Selected chips, tabs and the active bottom tab: light sky with dark text. */
  active: '#C9E9FB',
  brand: Brand.teal,
  accent: '#096CA3',
  gold: Brand.gold,
  success: '#047857',
  warning: '#B45309',
  danger: '#B91C1C',
  alertAccent: '#E11D48',
  alertBg: '#FFF1F2',
  alertBorder: '#FDA4AF',
  info: '#2F5F8F',
  hero: '#BFE4F9',
  heroText: '#122535',
  heroMuted: '#35505F',
  cardRadius: 24,
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#040E1E',
  surface: '#0A1B33',
  surfaceAlt: '#113044',
  border: '#254C66',
  text: '#F8FBFC',
  textMuted: '#ADC4D3',
  textFaint: '#7E98AA',
  primary: '#35ADED',
  primaryText: '#040E1E',
  active: '#1F4A66',
  brand: '#35ADED',
  accent: Brand.goldGleam,
  gold: Brand.goldGleam,
  success: '#34D399',
  warning: '#FBBF24',
  danger: '#F87171',
  alertAccent: '#F43F5E',
  alertBg: '#2B0B17',
  alertBorder: '#BE123C',
  info: '#BFE4F9',
  hero: '#0B2C42',
  heroText: '#FFFFFF',
  heroMuted: '#C9E9FB',
  cardRadius: 22,
};

export type Theme = typeof light;

/**
 * The app always uses the light sky look, with the company colours and corner radius the Owner
 * publishes from `/api/v1/office/ui-config`.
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
export const radius = { sm: 10, md: 16, lg: 24, xl: 28, pill: 999 } as const;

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
