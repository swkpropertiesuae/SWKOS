import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { ddmmyyyy } from '@/lib/dates';
import { api, getAuthToken, httpErrorText, nativeClientHeaders } from './api';
import { COMPANY, getActiveApiBaseUrl, isTrustedApiBaseUrl, normalizeApiBaseUrl } from './config';

/** Sends a file of any size in pieces, so a big Excel file never has to fit in memory or in one request. */
export async function uploadInParts(path: string, file: { uri: string; file?: Blob }, chunk: number, onProgress: (share: number) => void) {
  const handle = Platform.OS === 'web' ? null : new File(file.uri).open();
  try {
    const size = handle ? (handle.size ?? 0) : file.file!.size;
    if (!size) throw new Error('This file is empty.');
    for (let at = 0, tries = 0; at < size; ) {
      if (handle) handle.offset = at;
      const body = handle ? handle.readBytes(chunk) : file.file!.slice(at, at + chunk);
      try {
        const res = await fetch(`${getActiveApiBaseUrl()}/api/v1${path}?at=${at}`, {
          method: 'PUT',
          headers: { ...nativeClientHeaders(), Authorization: `Bearer ${getAuthToken()}`, 'Content-Type': 'application/octet-stream' },
          body: body as BodyInit,
        });
        const data = (await res.json().catch(() => ({}))) as { size?: number; error?: string };
        if (!res.ok || !data.size) throw Object.assign(new Error(httpErrorText(res.status, data.error)), { refused: res.status >= 400 && res.status < 500 && res.status !== 429 });
        at = data.size;
        tries = 0;
        onProgress(at / size);
      } catch (e) {
        if ((e as { refused?: boolean }).refused || ++tries > 5) throw e;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** tries));
      }
    }
  } finally {
    handle?.close();
  }
}

function safeDownloadName(raw: string): string {
  const base = String(raw || '').split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[\x00-\x1f\x7f:*?"<>|]/g, '_').replace(/^\.+/, '').trim();
  return (cleaned || 'SWK-document').slice(0, 120);
}

/** Download an authenticated /api/v1 file (PDF, images, Office, Excel) and open/share it safely. */
export async function downloadAndShare(path: string, filename: string, mimeType: string) {
  const safeName = safeDownloadName(filename);
  const token = getAuthToken();
  const baseUrl = getActiveApiBaseUrl().replace(/\/+$/, '');
  const isAbs = /^https?:\/\//i.test(path);
  const fullUrl = isAbs
    ? path
    : path.startsWith('/api/')
      ? `${baseUrl}${path}`
      : `${baseUrl}/api/v1${path.startsWith('/') ? '' : '/'}${path}`;
  if (isAbs && !isTrustedApiBaseUrl(normalizeApiBaseUrl(fullUrl))) {
    throw new Error('Blocked download from an untrusted host.');
  }
  const headers: Record<string, string> = {
    'X-SWK-Client': 'native',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  if (Platform.OS === 'web') {
    const res = await fetch(fullUrl, { headers });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `Could not open file (HTTP ${res.status})`);
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = safeName;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
    return;
  }

  const dir = new Directory(Paths.cache, 'downloads');
  if (!dir.exists) dir.create();
  const target = new File(dir, safeName);
  if (target.exists) target.delete();

  const file = await File.downloadFileAsync(fullUrl, target, { headers });
  if (!file.exists || file.size === 0) {
    throw new Error('Downloaded file was empty or unavailable.');
  }
  // Guard against sharing an API JSON error body (e.g. 401/403/404) as a corrupt document
  if (file.size < 2048 && !/json/i.test(mimeType)) {
    try {
      const text = await file.text();
      if (text.trim().startsWith('{') && /"error"\s*:/.test(text)) {
        const parsed = JSON.parse(text) as { error?: string };
        file.delete();
        throw new Error(parsed.error || 'Not authorized to open this document.');
      }
    } catch (e) {
      if (e instanceof Error && !/JSON/i.test(e.message)) throw e;
    }
  }
  await Sharing.shareAsync(file.uri, { mimeType: mimeType || 'application/octet-stream', dialogTitle: safeName });
}

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

interface Letterhead {
  company: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  web: string;
  licence: string;
}

// Official SWK Properties L.L.C letterhead defaults; the Owner's saved company letterhead wins.
const DEFAULT_LETTERHEAD: Letterhead = {
  company: COMPANY.legalName,
  tagline: 'Real Estate Brokerage · Dubai, United Arab Emirates',
  address: COMPANY.address,
  phone: COMPANY.phone,
  email: COMPANY.email,
  web: 'www.swkpropertiesuae.com',
  licence: COMPANY.licence,
};

async function companyLetterhead(): Promise<Letterhead> {
  try {
    const d = await api<{ letterhead?: Partial<Letterhead> }>('/office/letterhead');
    const saved = Object.fromEntries(Object.entries(d.letterhead ?? {}).filter(([, v]) => v));
    return { ...DEFAULT_LETTERHEAD, ...saved };
  } catch {
    return DEFAULT_LETTERHEAD;
  }
}

/** Wraps body HTML in the official SWK Properties corporate letterhead and shares it as a PDF. */
export async function shareLetterheadPdf(title: string, bodyHtml: string, opts: { rtl?: boolean; extraCss?: string } = {}) {
  const lh = await companyLetterhead();
  const baseUrl = getActiveApiBaseUrl();
  const contact = [lh.phone && `Tel ${lh.phone}`, lh.email, lh.web].filter(Boolean).join(' · ');
  const date = ddmmyyyy(new Date());
  const html = `<html><head><meta charset="utf-8"/><style>
    @page{size:A4;margin:16mm 16mm 18mm}
    body{font-family:-apple-system,Roboto,'Noto Naskh Arabic',sans-serif;color:#122535;margin:0;${opts.rtl ? 'direction:rtl;' : ''}}
    .wm{position:fixed;top:50%;left:50%;width:340px;height:425px;margin:-212px 0 0 -170px;opacity:.92;object-fit:contain}
    .head{display:flex;justify-content:space-between;align-items:center;gap:16px}
    .head img{height:54px;width:auto;object-fit:contain}
    .co{text-align:right;font-size:9pt;line-height:1.5;color:#4B5B65}
    .co b{color:#071726;font-size:10.5pt}
    .g{height:3px;background:#071726;margin-top:12px}.y{height:1px;background:#2B83BE;margin-top:2px}
    h1{font-size:18pt;margin:22px 0 2px;color:#071726} .meta{color:#576A77;font-size:9.5pt;margin-bottom:18px}
    p{white-space:pre-wrap;line-height:1.65;font-size:11.5pt;margin:0}
    .foot{margin-top:36px;border-top:1px solid #1C86BF;padding-top:8px;font-size:8.5pt;color:#576A77;line-height:1.5}
    ${opts.extraCss ?? ''}
  </style></head><body>
  <img class="wm" src="${baseUrl}/brand/letterhead/watermark.png?v=swk-brand-v10"/>
  <div class="head"><img src="${baseUrl}/brand/letterhead/logo-cropped.png?v=swk-brand-v10" alt="${esc(lh.company)}"/>
    <div class="co"><b>${esc(lh.company)}</b><br/>${esc(lh.tagline)}<br/>${esc(lh.address)}${contact ? `<br/>${esc(contact)}` : ''}${lh.licence ? `<br/>${esc(lh.licence)}` : ''}</div></div>
  <div class="g"></div><div class="y"></div>
  <h1>${esc(title)}</h1><div class="meta">Date: ${esc(date)}</div>
  ${bodyHtml}
  <div class="foot">${esc(lh.company)} · ${esc(lh.address)}${lh.web ? ` · ${esc(lh.web)}` : ''}<br/>Confidential. Prepared for the named recipient only.</div>
  </body></html>`;
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title });
}

/** Corporate A4 PDF from plain text (letters, translations). */
export async function shareTextAsPdf(title: string, body: string, rtl = false) {
  await shareLetterheadPdf(title, `<p>${esc(body)}</p>`, { rtl });
}

/** Multi-page camera scan → one PDF (each image is a full page). */
export async function sharePhotosAsPdf(title: string, base64Jpegs: string[]) {
  const pages = base64Jpegs
    .map((b) => `<div style="page-break-after:always;text-align:center"><img src="data:image/jpeg;base64,${b}" style="max-width:100%;max-height:100vh"/></div>`)
    .join('');
  const { uri } = await Print.printToFileAsync({ html: `<html><body style="margin:0">${pages}</body></html>` });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title });
}
