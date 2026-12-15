import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { clientHeaders, getAuthToken } from './api';
import { getActiveApiBaseUrl, isTrustedApiBaseUrl, normalizeApiBaseUrl } from './config';
import type { ChatFile } from './types';

export function safeFileName(raw: string): string {
  const base = String(raw || '').split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[\x00-\x1f\x7f:*?"<>|]/g, '_').replace(/^\.+/, '').trim();
  return (cleaned || 'SWK-file').slice(0, 140);
}

export function authFileHeaders(): Record<string, string> {
  const token = getAuthToken();
  return {
    ...clientHeaders(),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export function resolveInsideFileUrl(rawUrl: string): string | null {
  const u = String(rawUrl || '').trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) {
    return isTrustedApiBaseUrl(normalizeApiBaseUrl(u)) ? u : null;
  }
  const base = getActiveApiBaseUrl().replace(/\/+$/, '');
  return `${base}${u.startsWith('/') ? '' : '/'}${u}`;
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export type FileMediaKind = 'image' | 'video' | 'audio' | 'file';

export function classifyChatFile(file: Pick<ChatFile, 'name' | 'mime'>, msgKind?: string): FileMediaKind {
  const mime = String(file.mime || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  if (msgKind === 'image' || mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp|heic|heif)$/i.test(name)) return 'image';
  if (msgKind === 'video' || mime.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv|3gp)$/i.test(name)) return 'video';
  if (msgKind === 'voice' || mime.startsWith('audio/') || /\.(m4a|mp3|ogg|oga|wav|aac|opus)$/i.test(name)) return 'audio';
  return 'file';
}

/** Downloads an authenticated SWK Inside file preserving its original name/MIME and opens/shares it natively. */
export async function openOriginalChatFile(file: ChatFile): Promise<void> {
  const fullUrl = resolveInsideFileUrl(file.url);
  if (!fullUrl) throw new Error('File link is not from a trusted SWK server.');
  const name = safeFileName(file.name);
  const mimeType = file.mime || 'application/octet-stream';

  if (Platform.OS === 'web') {
    const res = await fetch(fullUrl, { headers: authFileHeaders() });
    if (!res.ok) throw new Error('Could not fetch the original file.');
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = name;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
    return;
  }

  const dir = new Directory(Paths.cache, 'inside-files');
  if (!dir.exists) dir.create();
  const target = new File(dir, name);
  if (target.exists) target.delete();

  const downloaded = await File.downloadFileAsync(fullUrl, target, {
    headers: authFileHeaders(),
  });
  await Sharing.shareAsync(downloaded.uri, {
    mimeType,
    dialogTitle: name,
  });
}
