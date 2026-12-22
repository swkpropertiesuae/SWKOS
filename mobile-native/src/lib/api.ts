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

const REQUEST_TIMEOUT_MS = 14_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  parentSignal?: AbortSignal,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  if (parentSignal?.aborted) throw makeAbortError();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onParentAbort = () => controller.abort();
  parentSignal?.addEventListener('abort', onParentAbort);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (parentSignal?.aborted || timedOut) throw makeAbortError();
    throw err;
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
    const isTimeout = isAbortError(err);
    return {
      ok: false,
      url: target,
      latencyMs,
      detail: isTimeout ? 'Timed out reaching server' : 'Host unreachable or no internet',
    };
  }
}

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
      if (init.signal?.aborted) throw makeAbortError();
      if (isAbortError(err)) sawTimeout = true;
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
    throw new ApiError(httpErrorText(res.status, data?.error), res.status);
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
  fileName?: string;
  mime: string;
  size: number;
  category?: string;
  linkEntity?: string | null;
  linkId?: number | null;
  linkLabel?: string | null;
  url: string;
}

export interface UploadAttachmentMeta {
  category?: string;
  note?: string;
  expiryDate?: string;
  targetUserId?: string;
}

/** No progress for this long = the connection is gone. Big files on a slow line may take many minutes in total. */
const UPLOAD_IDLE_MS = 90_000;

/**
 * Sends one form. Not through fetch(): Expo's fetch refuses { uri } file parts ("Unsupported FormDataPart
 * implementation"). XMLHttpRequest streams the file from the phone's storage.
 */
function sendForm(url: string, form: FormData): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let idle: ReturnType<typeof setTimeout>;
    let sent = false;
    const fail = (message: string) => {
      clearTimeout(idle);
      reject(Object.assign(new Error(message), { sent }));
    };
    const alive = () => {
      clearTimeout(idle);
      idle = setTimeout(() => {
        fail('The upload stopped. Check your internet and try again.');
        xhr.abort();
      }, UPLOAD_IDLE_MS);
    };
    xhr.open('POST', url);
    xhr.setRequestHeader('Accept', 'application/json');
    for (const [k, v] of Object.entries(nativeClientHeaders())) xhr.setRequestHeader(k, v);
    if (authToken) xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
    xhr.upload.onprogress = (e) => {
      if (e.loaded > 0) sent = true;
      alive();
    };
    xhr.onload = () => {
      clearTimeout(idle);
      resolve({ status: xhr.status, text: xhr.responseText });
    };
    xhr.onerror = () => fail('Could not upload the file. Check your internet connection.');
    alive();
    xhr.send(form);
  });
}

/** POST files (field "file") plus text fields as multipart to any `/api/...` route. */
export async function uploadForm<T>(path: string, files: PickedMobileFile[], fields: Record<string, string> = {}): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v) form.append(k, v);
  for (const f of files) {
    if (Platform.OS === 'web' && f.file) form.append('file', f.file, f.name);
    else form.append('file', { uri: f.uri, name: f.name || 'file', type: f.mimeType || 'application/octet-stream' } as unknown as Blob);
  }

  const candidates = getApiBaseUrlCandidates();
  let failure = new ApiError('Could not upload the file. Check your internet connection.', 0);
  for (let i = 0; i < candidates.length; i += 1) {
    const base = candidates[i]!;
    let res: { status: number; text: string };
    try {
      res = await sendForm(`${base}${path}`, form);
    } catch (err) {
      failure = new ApiError((err as Error).message, 0);
      // The server may already have the file: sending it to the next address could save it twice.
      if ((err as { sent?: boolean }).sent) break;
      continue;
    }
    if (res.status >= 502 && res.status <= 526 && i < candidates.length - 1) continue;
    if (base !== getActiveApiBaseUrl()) setActiveApiBaseUrl(base);
    let data = {} as T & { error?: string };
    try {
      data = JSON.parse(res.text);
    } catch {
      /* a proxy's error page */
    }
    if (res.status < 200 || res.status > 299) {
      if (res.status === 401 && authToken) onUnauthorized?.();
      throw new ApiError(httpErrorText(res.status, data?.error), res.status);
    }
    return data;
  }
  throw failure;
}

/** Upload one or more files (PDF, images, Office files, audio, video, ZIP…) to `/api/v1/attachments`. */
export async function uploadAttachments(scope: string, entityId: string, files: PickedMobileFile[], meta?: UploadAttachmentMeta): Promise<UploadedAttachment[]> {
  if (!files.length) return [];
  const data = await uploadForm<{ attachments?: UploadedAttachment[] }>('/api/v1/attachments', files, { scope, entityId, ...meta });
  return data.attachments ?? [];
}

/** Delete an attachment uploaded by the signed-in user (or Leadership/Admin). */
export async function deleteAttachment(id: string): Promise<{ ok: boolean }> {
  return api<{ ok: boolean }>(`/attachments/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Upload raw or edited videos, photos, and content files to Social Media Studio (`/api/social-media/upload`). */
export async function uploadSocialMediaFiles(files: PickedMobileFile[]): Promise<UploadedAttachment[]> {
  if (!files.length) return [];
  const data = await uploadForm<{ files?: UploadedAttachment[] }>('/api/social-media/upload', files);
  return data.files ?? [];
}

