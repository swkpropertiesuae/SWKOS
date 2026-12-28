/** One date style for the whole system: DD/MM/YYYY. The app has the same file at mobile-native/src/lib/dates.ts. */
const ISO = /(?<![\w/.-])(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?:T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?(?![\w-]|\.\w|\/\w)/g;

/** Rewrites every ISO date (2026-12-31) or timestamp inside a text as 31/12/2026 or 31/12/2026 14:05. UTC stamps show Dubai time. */
export function showDates(text: string): string {
  if (text.length < 10 || !/\d-\d/.test(text)) return text;
  return text.replace(ISO, (all, y, m, d, hh, mm, zone) => {
    if (!hh) return `${d}/${m}/${y}`;
    if (!zone) return `${d}/${m}/${y} ${hh}:${mm}`;
    const at = Date.parse(all);
    return Number.isNaN(at) ? all : showDates(new Date(at + 4 * 3600_000).toISOString().slice(0, 16));
  });
}

/** The moment a stored time means. Times with a zone (…Z) are exact; a time without one is Dubai clock time. */
export const momentOf = (v: string): Date => {
  const s = v.trim().replace(' ', 'T');
  return new Date(/T.*(Z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : `${s.length === 10 ? `${s}T00:00` : s}+04:00`);
};

/** Dubai clock time as 2026-12-31T14:05, whatever the clock of the device or server says. */
export const dubaiTime = (at: Date | string = new Date()): string => {
  const ms = (typeof at === 'string' ? momentOf(at) : at).getTime();
  return Number.isNaN(ms) ? String(at) : new Date(ms + 4 * 3600_000).toISOString().slice(0, 16);
};

/** Today in Dubai, or the day `days` later (earlier when negative), as 2026-12-31. */
export const dubaiDay = (days = 0): string => dubaiTime(new Date(Date.now() + days * 86_400_000)).slice(0, 10);

/** What a person typed (31/12/2026, 31-12-26, 31122026 or 2026-12-31) as an ISO date, or '' when it is not a real date. */
export function parseDate(text: string): string {
  const s = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const dmy = iso ? null : (/^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s));
  const parts = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3], dmy[2], dmy[1]] : null;
  if (!parts) return '';
  const out = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
  const at = new Date(`${out}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === out ? out : '';
}

/** A Date as DD/MM/YYYY in Dubai. */
export const ddmmyyyy = (d: Date) => showDates(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(d));

/** 2026-12 as "December 2026", for month headings. */
export const monthName = (month: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
