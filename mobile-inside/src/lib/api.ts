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

function makeAbortError(): Error {
  const err = new Error('Request aborted');
  err.name = 'AbortError';
  return err;
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ((err as { name?: unknown }).name === 'AbortError') return true;
  const msg = String((err as { message?: unknown }).message ?? '');
  return /\b(abort(?:ed)?|request has been cancel(?:l)?ed)\b/i.test(msg);
}

const TIMEOUT_MS = 15_000;

async function fetchWithTimeout(url: string, init: RequestInit, signal?: AbortSignal, ms = TIMEOUT_MS) {
  if (signal?.aborted) throw makeAbortError();
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, ms);
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } catch (err) {
    if (signal?.aborted || timedOut) throw makeAbortError();
    throw err;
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
      if (init.signal?.aborted) throw makeAbortError();
      if (isAbortError(err)) timedOut = true;
    }
  }
  if (!res) {
    throw new ApiError(timedOut ? 'The server is taking too long. Check your connection and try again.' : 'No connection. Check your internet and try again.', 0);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const msg = httpErrorText(res.status, data?.error);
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

// Server texts that are technical placeholders rather than an explanation.
const GENERIC_SERVER_TEXT = /^(unexpected server error|internal server error|not found|bad request|bad gateway|service unavailable|gateway timeout|request failed|forbidden|unauthorized|rate limit exceeded.*)$/i;

/** The sentence to show for a failed request: the server's own when it gave one, otherwise a plain one (never "Request failed (502)"). */
export function httpErrorText(status: number, serverText?: unknown): string {
  const raw = typeof serverText === 'string' ? serverText.trim() : '';
  if (raw && !GENERIC_SERVER_TEXT.test(raw)) return raw;
  if (status === 400) return 'Some details are missing or not valid. Check and try again.';
  if (status === 401) return 'Your session has ended. Please sign in again.';
  if (status === 403) return 'You don’t have access to this. Ask your Admin if you need it.';
  if (status === 404) return 'This item no longer exists or was moved. Pull down to refresh.';
  if (status === 409) return 'This was just changed by someone else. Refresh and try again.';
  if (status === 413) return 'This file is too large. Try a smaller file.';
  if (status === 429) return 'Too many tries in a short time. Wait a minute, then try again.';
  if (status === 408 || status === 504) return 'The server took too long to answer. Please try again.';
  if (status === 502 || status === 503) return 'The server is updating or briefly unavailable. Try again in a minute.';
  if (status >= 500) return 'Something went wrong on our side. Please try again in a moment.';
  return 'Something went wrong. Please try again.';
}

/** Friendly message for any thrown error. */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
