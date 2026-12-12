import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { getActiveApiBaseUrl, getApiBaseUrlCandidates, setActiveApiBaseUrl } from './config';

/** Headers every SWK Inside request carries. `native` + Bearer is the CSRF-safe mobile session. */
export function clientHeaders(): Record<string, string> {
  const cfg = Constants.expoConfig;
  const build = Platform.OS === 'ios' ? cfg?.ios?.buildNumber : cfg?.android?.versionCode;
  return {
    'X-SWK-Client': 'native',
    'X-SWK-App': 'inside',
    'X-SWK-App-Version': String(cfg?.version ?? ''),
    ...(build ? { 'X-SWK-App-Build': String(build) } : {}),
    'X-SWK-App-Platform': Platform.OS,
  };
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;
let onMustChangePassword: (() => void) | null = null;

export const setAuthToken = (t: string | null) => {
  authToken = t;
};
export const getAuthToken = () => authToken;
export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};
export const setMustChangePasswordHandler = (fn: (() => void) | null) => {
  onMustChangePassword = fn;
};

const TIMEOUT_MS = 15_000;

async function fetchWithTimeout(url: string, init: RequestInit, signal?: AbortSignal, ms = TIMEOUT_MS) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Calls the SWK OS server. `path` is the full API path (e.g. `/api/inside/bootstrap`).
 * Fails over to the backup SWK domain on network errors and 502–526 gateway errors only.
 */
export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const candidates = getApiBaseUrlCandidates();
  const reqInit: RequestInit = {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      Accept: 'application/json',
      ...clientHeaders(),
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  };
  let res: Response | null = null;
  let timedOut = false;
  for (let i = 0; i < candidates.length; i += 1) {
    const base = candidates[i]!;
    try {
      const attempt = await fetchWithTimeout(`${base}${path}`, reqInit, init.signal, i === 0 ? TIMEOUT_MS : 10_000);
      if (attempt.status >= 502 && attempt.status <= 526 && i < candidates.length - 1) continue;
      res = attempt;
      if (base !== getActiveApiBaseUrl()) setActiveApiBaseUrl(base);
      break;
    } catch (err) {
      if (init.signal?.aborted) throw err;
      if ((err as Error)?.name === 'AbortError') timedOut = true;
    }
  }
  if (!res) {
    throw new ApiError(timedOut ? 'The server is taking too long. Check your connection and try again.' : 'No connection. Check your internet and try again.', 0);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const msg = data?.error || `Request failed (${res.status})`;
    if (res.status === 401 && authToken) onUnauthorized?.();
    if (res.status === 403 && /temporary password/i.test(msg)) onMustChangePassword?.();
    throw new ApiError(msg, res.status);
  }
  return data;
}

export const apiGet = <T>(path: string, signal?: AbortSignal) => api<T>(path, { signal });
export const apiPost = <T>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });
export const apiPatch = <T>(path: string, body: unknown = {}) => api<T>(path, { method: 'PATCH', body });
export const apiDelete = <T>(path: string) => api<T>(path, { method: 'DELETE' });

/** Friendly message for any thrown error. */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
