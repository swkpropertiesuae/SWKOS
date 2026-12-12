import Constants from 'expo-constants';
import { Platform } from 'react-native';

import {
  getActiveApiBaseUrl,
  getApiBaseUrlCandidates,
  isTrustedApiBaseUrl,
  normalizeApiBaseUrl,
  setActiveApiBaseUrl,
} from './config';
import { secure } from './secure';

const K_API_BASE_URL = 'swk.apiBaseUrl';

/** The build this install runs (Android versionCode / iOS build number). The server compares it with the latest release. */
export function getAppBuildNumber(): number | null {
  const cfg = Constants.expoConfig;
  const raw = Platform.OS === 'ios' ? cfg?.ios?.buildNumber : cfg?.android?.versionCode;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Headers every request to the SWK server carries: native client, app build and version. */
export function nativeClientHeaders(): Record<string, string> {
  const build = getAppBuildNumber();
  return {
    'X-SWK-Client': 'native',
    ...(build ? { 'X-SWK-Build': String(build), 'X-SWK-App-Build': String(build) } : {}),
    'X-SWK-App-Version': String(Constants.expoConfig?.version ?? ''),
    'X-SWK-App-Platform': Platform.OS === 'ios' ? 'ios' : 'android',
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

export function setAuthToken(token: string | null) {
  authToken = token;
}

export const getAuthToken = () => authToken;

export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export async function hydratePreferredServerUrl(): Promise<string> {
  try {
    const saved = await secure.get(K_API_BASE_URL);
    const clean = normalizeApiBaseUrl(saved);
    if (clean && isTrustedApiBaseUrl(clean)) return setActiveApiBaseUrl(clean);
    if (saved) await secure.del(K_API_BASE_URL); // drop a stale or untrusted saved server
  } catch {
    /* ignore storage errors */
  }
  return getActiveApiBaseUrl();
}

export async function setPreferredServerUrl(rawUrl: string): Promise<string> {
  const clean = normalizeApiBaseUrl(rawUrl);
  if (!clean) {
    throw new ApiError('Enter a valid https:// server address.', 400);
  }
  if (!isTrustedApiBaseUrl(clean)) {
    throw new ApiError('This server is not an approved SWK server.', 403);
  }
  setActiveApiBaseUrl(clean);
  await secure.set(K_API_BASE_URL, clean).catch(() => {});
  return clean;
}

const REQUEST_TIMEOUT_MS = 14_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  parentSignal?: AbortSignal,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  parentSignal?.addEventListener('abort', onParentAbort);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

export async function pingServerUrl(rawUrl?: string): Promise<{ ok: boolean; url: string; latencyMs: number; detail: string }> {
  const parsed = normalizeApiBaseUrl(rawUrl);
  const target = parsed && isTrustedApiBaseUrl(parsed) ? parsed : getActiveApiBaseUrl();
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(
      `${target}/api/v1/auth/me`,
      {
        method: 'GET',
        headers: { Accept: 'application/json', ...nativeClientHeaders() },
      },
      undefined,
      8000,
    );
    const latencyMs = Date.now() - started;
    if (res.ok || res.status === 401) {
      return { ok: true, url: target, latencyMs, detail: `Connected (${latencyMs}ms)` };
    }
    return { ok: false, url: target, latencyMs, detail: `Server returned HTTP ${res.status}` };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const isTimeout = (err as Error)?.name === 'AbortError';
    return {
      ok: false,
      url: target,
      latencyMs,
      detail: isTimeout ? 'Timed out reaching server' : 'Host unreachable or no internet',
    };
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const candidates = getApiBaseUrlCandidates();
  const reqInit: RequestInit = {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      Accept: 'application/json',
      ...nativeClientHeaders(),
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  };

  let res: Response | null = null;
  let sawTimeout = false;

  for (let i = 0; i < candidates.length; i += 1) {
    const base = candidates[i]!;
    try {
      const attempt = await fetchWithTimeout(
        // Full '/api/...' paths reach shared SWK OS routes (Sales Desk, Academy); short paths go to the mobile v1 API.
        `${base}${path.startsWith('/api/') ? path : `/api/v1${path}`}`,
        reqInit,
        init.signal,
        i === 0 ? REQUEST_TIMEOUT_MS : 10_000,
      );
      // Any HTTP response means the host resolved and answered (even 401/400/422).
      // Only fail over on network/DNS errors or edge gateway 52x/502/503/504 errors.
      if (attempt.status >= 502 && attempt.status <= 526 && i < candidates.length - 1) {
        continue;
      }
      res = attempt;
      if (base !== getActiveApiBaseUrl()) {
        setActiveApiBaseUrl(base);
      }
      break;
    } catch (err) {
      if (init.signal?.aborted) throw err;
      if ((err as Error)?.name === 'AbortError') sawTimeout = true;
      // Try next failover origin
    }
  }

  if (!res) {
    const hostLabel = getActiveApiBaseUrl().replace(/^https?:\/\//, '');
    if (sawTimeout) {
      throw new ApiError(`Request timed out reaching ${hostLabel}. Check your connection and try again.`, 0);
    }
    throw new ApiError(`No connection to ${hostLabel}. Check your internet and try again.`, 0);
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 401 && authToken) onUnauthorized?.();
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data;
}

export interface PickedMobileFile {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
  /** Web File object returned by expo-document-picker on web builds. */
  file?: File;
}

export interface UploadedAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  url: string;
}

/**
 * Upload one or more files of any safe format (PDF, images, Office docs, audio, video, ZIP, etc.)
 * to `/api/v1/attachments` using the authenticated Bearer session.
 */
export async function uploadAttachments(
  scope: string,
  entityId: string,
  files: PickedMobileFile[],
): Promise<UploadedAttachment[]> {
  if (!files.length) return [];
  const form = new FormData();
  form.append('scope', scope);
  form.append('entityId', entityId);
  for (const f of files) {
    if (Platform.OS === 'web' && f.file) {
      form.append('file', f.file, f.name);
    } else {
      form.append('file', {
        uri: f.uri,
        name: f.name || 'attachment',
        type: f.mimeType || 'application/octet-stream',
      } as unknown as Blob);
    }
  }

  const candidates = getApiBaseUrlCandidates();
  let res: Response | null = null;
  for (let i = 0; i < candidates.length; i += 1) {
    const base = candidates[i]!;
    try {
      const attempt = await fetchWithTimeout(
        `${base}/api/v1/attachments`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'X-SWK-Client': 'native',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: form,
        },
        undefined,
        30_000,
      );
      if (attempt.status >= 502 && attempt.status <= 526 && i < candidates.length - 1) {
        continue;
      }
      res = attempt;
      if (base !== getActiveApiBaseUrl()) setActiveApiBaseUrl(base);
      break;
    } catch {
      /* try next candidate */
    }
  }

  if (!res) {
    throw new ApiError('Could not upload files. Check your internet connection.', 0);
  }

  const data = (await res.json().catch(() => ({}))) as { attachments?: UploadedAttachment[]; error?: string };
  if (!res.ok) {
    if (res.status === 401 && authToken) onUnauthorized?.();
    throw new ApiError(data?.error || `Upload failed (${res.status})`, res.status);
  }
  return data.attachments ?? [];
}
