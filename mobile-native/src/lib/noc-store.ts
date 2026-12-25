import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { api, getAuthToken, nativeClientHeaders } from './api';
import { getActiveApiBaseUrl } from './config';
import type { NocList } from './nocs';

/**
 * The building NOCs kept on the phone, so every paper opens at a building without signal (basements, new areas).
 * They are saved when the app opens and when the NOC screen opens, and deleted at sign-out. The web preview keeps nothing.
 */
const PHONE = Platform.OS !== 'web';
const folder = () => new Directory(Paths.document, 'nocs');
const pageName = (fileId: number, page: number) => `${fileId}-${page}.jpg`;

export function savedNocs(): NocList | undefined {
  if (!PHONE) return undefined;
  try {
    const f = new File(folder(), 'list.json');
    return f.exists ? (JSON.parse(f.textSync()) as NocList) : undefined;
  } catch {
    return undefined;
  }
}

/** The page on this phone, or null when it still has to come from the server. */
export function savedPage(fileId: number, page: number): string | null {
  if (!PHONE) return null;
  const f = new File(folder(), pageName(fileId, page));
  return f.exists ? f.uri : null;
}

export function clearSavedNocs() {
  if (!PHONE) return;
  try {
    if (folder().exists) folder().delete();
  } catch {
    /* nothing saved */
  }
}

let running: Promise<void> | null = null;

/** Brings the phone's copy up to date: new pages are downloaded, pages of replaced papers are deleted. Safe to call often. */
export function saveNocs(list?: NocList): Promise<void> {
  if (!PHONE || !getAuthToken()) return Promise.resolve();
  running ??= sync(list)
    .catch(() => {}) // no signal: the copy already on the phone stays
    .finally(() => {
      running = null;
    });
  return running;
}

async function sync(given?: NocList) {
  const token = getAuthToken();
  const list = given ?? (await api<NocList>('/api/nocs'));
  const dir = folder();
  dir.create({ intermediates: true, idempotent: true });
  const wanted = new Set(['list.json']);
  for (const noc of list.nocs)
    for (const f of noc.files)
      for (let page = 1; page <= f.pages; page++) {
        const name = pageName(f.id, page);
        wanted.add(name);
        if (new File(dir, name).exists) continue;
        // Signed out meanwhile: stop, so nothing is written after the copy was deleted.
        if (getAuthToken() !== token) return;
        // Saved under another name first, so a broken download is never taken for a page.
        const part = new File(dir, `${name}.part`);
        if (part.exists) part.delete();
        try {
          const got = await File.downloadFileAsync(`${getActiveApiBaseUrl()}/api/nocs/files/${f.id}/page/${page}`, part, { headers: { ...nativeClientHeaders(), Authorization: `Bearer ${token}` } });
          if (getAuthToken() !== token) return clearSavedNocs();
          await got.move(new File(dir, name));
        } catch {
          /* this page is tried again next time; the others go on */
        }
      }
  if (getAuthToken() !== token) return clearSavedNocs();
  new File(dir, 'list.json').writeSync(JSON.stringify(list));
  for (const f of dir.list()) if (f instanceof File && !wanted.has(f.name)) f.delete();
}
