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
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const diff = (Date.now() - dt.getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}d ago`;
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const dubaiDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(d);
export const todayDubai = () => dubaiDay(new Date());

/** "Today" / "Tomorrow" / "Overdue · 3 Mar" for a YYYY-MM-DD (or ISO) due date. */
export function dueLabel(date: string | null | undefined): { text: string; overdue: boolean; today: boolean } {
  const day = String(date || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { text: 'No due date', overdue: false, today: false };
  const parsed = new Date(`${day}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return { text: 'No due date', overdue: false, today: false };
  const today = todayDubai();
  const tomorrow = dubaiDay(new Date(Date.now() + 86400000));
  const pretty = parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  if (day === today) return { text: 'Today', overdue: false, today: true };
  if (day === tomorrow) return { text: 'Tomorrow', overdue: false, today: false };
  if (day < today) return { text: `Overdue · ${pretty}`, overdue: true, today: false };
  return { text: pretty, overdue: false, today: false };
}

export const eventTime = (iso: string) => {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export function greeting(): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: 'numeric', hour12: false }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export const firstName = (name: string | undefined) => (name || '').split(' ')[0];

export const humanize = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
