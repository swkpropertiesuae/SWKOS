const aedCompact = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(abs >= 1e10 ? 0 : 1)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`;
  if (abs >= 1e3) return `${Math.round(n / 1e3)}K`;
  return String(Math.round(n));
};

export const aed = (n: number | null | undefined, compact = true) =>
  `AED ${compact ? aedCompact(Number(n || 0)) : Math.round(Number(n || 0)).toLocaleString('en-US')}`;

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const dubaiDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(d);
export const todayDubai = () => dubaiDay(new Date());

/** "Today" / "Tomorrow" / "Overdue · 3 Mar" for a YYYY-MM-DD due date. */
export function dueLabel(date: string): { text: string; overdue: boolean; today: boolean } {
  const today = todayDubai();
  const tomorrow = dubaiDay(new Date(Date.now() + 86400000));
  const pretty = new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  if (date === today) return { text: 'Today', overdue: false, today: true };
  if (date === tomorrow) return { text: 'Tomorrow', overdue: false, today: false };
  if (date < today) return { text: `Overdue · ${pretty}`, overdue: true, today: false };
  return { text: pretty, overdue: false, today: false };
}

export const eventTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function greeting(): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: 'numeric', hour12: false }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export const firstName = (name: string | undefined) => (name || '').split(' ')[0];

export const humanize = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
