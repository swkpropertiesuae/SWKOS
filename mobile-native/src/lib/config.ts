import Constants from 'expo-constants';

import { isTrustedApiOrigin, parseApiOrigin } from './server-trust';

// Production domain first; secondary SWK Properties OS domain stays as automatic failover.
export const LIVE_API_BASE_URL = 'https://os.swk.properties';
export const CUSTOM_DOMAIN_API_URL = LIVE_API_BASE_URL;
export const VERCEL_API_URL = 'https://os.swkpropertiesuae.com';
export const SECONDARY_VERCEL_API_URL = 'https://os.swkpropertiesuae.com';

const DEV = typeof __DEV__ !== 'undefined' && __DEV__;

/** `https://host` for a valid origin; plain http only for local hosts in dev builds. */
export function normalizeApiBaseUrl(raw: string | null | undefined): string | null {
  return parseApiOrigin(raw, DEV);
}

const expoExtra = Constants.expoConfig?.extra as
  | { apiBaseUrl?: string; fallbackApiBaseUrls?: string[] }
  | undefined;

// Override per build with EXPO_PUBLIC_API_URL (e.g. a staging or custom deployment).
export const API_BASE_URL: string =
  normalizeApiBaseUrl(process.env.EXPO_PUBLIC_API_URL) ||
  normalizeApiBaseUrl(expoExtra?.apiBaseUrl) ||
  LIVE_API_BASE_URL;

// Hosts baked in by whoever built the app are trusted alongside the hardcoded allowlist.
const BUILD_HOSTS: string[] = [
  process.env.EXPO_PUBLIC_API_URL,
  expoExtra?.apiBaseUrl,
  ...(Array.isArray(expoExtra?.fallbackApiBaseUrls) ? expoExtra.fallbackApiBaseUrls : []),
]
  .map((u) => normalizeApiBaseUrl(u))
  .filter((u): u is string => Boolean(u))
  .map((u) => new URL(u).host);

/** Only trusted hosts ever receive the bearer token or credentials. */
export const isTrustedApiBaseUrl = (url: string | null): boolean => isTrustedApiOrigin(url, BUILD_HOSTS, DEV);

export const API_BASE_URL_CANDIDATES: string[] = Array.from(
  new Set(
    [
      API_BASE_URL,
      ...(Array.isArray(expoExtra?.fallbackApiBaseUrls) ? expoExtra.fallbackApiBaseUrls : []),
      LIVE_API_BASE_URL,
      VERCEL_API_URL,
      SECONDARY_VERCEL_API_URL,
    ]
      .map((u) => normalizeApiBaseUrl(u))
      .filter((u): u is string => isTrustedApiBaseUrl(u)),
  ),
);

let activeApiBaseUrl: string = API_BASE_URL;
const baseUrlListeners = new Set<(url: string) => void>();

export function getActiveApiBaseUrl(): string {
  return activeApiBaseUrl;
}

export function setActiveApiBaseUrl(url: string): string {
  const clean = normalizeApiBaseUrl(url);
  if (!clean || !isTrustedApiBaseUrl(clean)) return activeApiBaseUrl;
  if (clean !== activeApiBaseUrl) {
    activeApiBaseUrl = clean;
    for (const fn of baseUrlListeners) fn(clean);
  }
  return activeApiBaseUrl;
}

export function subscribeApiBaseUrl(fn: (url: string) => void): () => void {
  baseUrlListeners.add(fn);
  return () => {
    baseUrlListeners.delete(fn);
  };
}

export function getApiBaseUrlCandidates(): string[] {
  return Array.from(new Set([activeApiBaseUrl, ...API_BASE_URL_CANDIDATES]));
}

// Official SWK Properties L.L.C details (mirrored from swkpropertiesuae.com & SWKOS corporate-footer.ts).
export const COMPANY = {
  name: 'SWK Properties',
  legalName: 'SWK Properties L.L.C',
  website: 'https://www.swkpropertiesuae.com',
  phone: '+971 56 433 0448',
  phoneHref: 'tel:+971564330448',
  whatsapp: '971564330448',
  email: 'info@swkpropertiesuae.com',
  supportEmail: 'info@swkpropertiesuae.com',
  address: '25th Floor, Al Saqr Business Tower, Sheikh Zayed Road, Dubai, UAE',
  licence: 'RERA ORN 51517 · DET Licence #1511391',
  officeWifi: 'SWK_Properties',
  hours: 'Mon–Fri 10:00–19:00 · Sat 10:00–16:00 GST',
  owners: [
    { name: 'Shabib Siraj', phone: '+971 56 433 0448', tel: 'tel:+971564330448', whatsapp: '971564330448' },
  ],
} as const;
