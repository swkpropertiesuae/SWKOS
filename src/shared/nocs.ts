import { showDates } from './dates';

/** Building NOCs: how they are searched and how their dates are shown. The app has the same file at mobile-native/src/lib/nocs.ts. */
export interface NocFile {
  id: number;
  name: string;
  mime: string;
  /** How many page pictures the server has; 0 means only the file itself can be opened. */
  pages: number;
}

export interface Noc {
  id: number;
  name: string;
  company: string;
  buildings: string;
  areas: string;
  allowed_for: string;
  reference: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  validity: string | null;
  notes: string | null;
  contact: string | null;
  files: NocFile[];
  old_files: NocFile[];
}

export interface NocList {
  can_edit: boolean;
  nocs: Noc[];
}

export type NocState = 'expired' | 'soon' | 'valid' | 'open';

/** Counted on the phone or in the browser, so a copy saved yesterday still shows today's state. */
export function nocStatus(expiry: string | null, now = new Date()): { state: NocState; label: string } {
  if (!expiry) return { state: 'open', label: 'No end date' };
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(now);
  const days = Math.round((Date.parse(expiry) - Date.parse(today)) / 86_400_000);
  if (days < 0) return { state: 'expired', label: `Expired on ${showDates(expiry)}` };
  if (days > 30) return { state: 'valid', label: `Valid until ${showDates(expiry)}` };
  return { state: 'soon', label: days === 0 ? 'Last day today' : `Valid until ${showDates(expiry)}, ${days} ${days === 1 ? 'day' : 'days'} left` };
}

export const lines = (text: string | null) => (text ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
export const nocAreas = (n: Noc) => n.areas.split(',').map((s) => s.trim()).filter(Boolean);

const LONG_NAMES: Record<string, string> = {
  JVC: 'Jumeirah Village Circle',
  JVT: 'Jumeirah Village Triangle',
  DIP: 'Dubai Investments Park',
  'Dubai Silicon Oasis': 'DSO',
  'Al Barsha': 'Barsha',
};
const COMMON = new Set(['the', 'dubai', 'building', 'tower', 'bldg', 'city', 'jumeirah']);
const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Finds the NOCs for what a person typed.
 * NOCs with every word come first; when none has every word, the closest ones are returned with exact = false.
 */
export function findNocs(all: Noc[], text: string): { exact: boolean; nocs: Noc[] } {
  const words = plain(text).split(' ').filter(Boolean);
  if (!words.length) return { exact: true, nocs: all };
  const scored = all.map((noc) => {
    const areas = nocAreas(noc);
    const hay = ` ${plain([noc.name, noc.company, noc.buildings, noc.areas, noc.reference, ...areas.map((a) => LONG_NAMES[a])].join(' '))} `;
    const starts = words.filter((w) => hay.includes(` ${w}`));
    // Words in most names do not make a NOC a close match, and a whole word counts more than the start of one.
    const score = starts.filter((w) => w.length > 2 && !COMMON.has(w)).reduce((sum, w) => sum + (hay.includes(` ${w} `) ? 2 : 1), 0);
    return { noc, score, every: starts.length === words.length };
  });
  const exact = scored.filter((s) => s.every);
  if (exact.length) return { exact: true, nocs: exact.map((s) => s.noc) };
  return { exact: false, nocs: scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).map((s) => s.noc) };
}

/** The NOCs that fit the place of a site visit: a building named in it first, then the area. Nothing is guessed. */
export function nocsForPlace(all: Noc[], place: string): Noc[] {
  const at = ` ${plain(place)} `;
  const named = (phrase: string) => phrase.length > 2 && at.includes(` ${phrase} `);
  const building = (text: string) => {
    const full = plain(text.split(/[(,–]/)[0]);
    const short = full.replace(/\b(building|tower|bldg)\b/g, ' ').replace(/ +/g, ' ').trim();
    return short.length > 3 ? short : full;
  };
  const score = (n: Noc) => {
    if (lines(n.buildings).some((b) => named(building(b)))) return 2;
    return nocAreas(n).some((a) => a !== 'Dubai' && [a, LONG_NAMES[a] ?? a].some((x) => named(plain(x).replace(/^al /, '')))) ? 1 : 0;
  };
  const ended = (n: Noc) => Number(nocStatus(n.expiry_date).state === 'expired');
  return all.filter((n) => score(n) > 0).sort((a, b) => score(b) - score(a) || ended(a) - ended(b));
}
