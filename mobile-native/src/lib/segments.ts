import type { DailyActivityItem, DailyReportMetrics } from './types';

import { BUSINESS_LINES, LINE_STAGES, type BusinessLine } from './shared/business-lines.ts';

/** The four SWK business lines. Every enquiry, activity and pipeline stage belongs to one. */
export const SEGMENTS = BUSINESS_LINES;
export type Segment = BusinessLine;

export const SEGMENT_COLOR: Record<Segment, string> = {
  Leasing: '#0f766e',
  'Off-Plan': '#7c3aed',
  Secondary: '#1D8DD8',
  Commercial: '#b45309',
};

export type ReqField = { key: string; label: string; options?: string[]; placeholder?: string; numeric?: boolean };

const RESI_TYPES = ['Apartment', 'Villa', 'Townhouse', 'Penthouse'];
const BEDS = ['Studio', '1', '2', '3', '4', '5+'];

/** What a broker must capture for each business line. No salary, no income, no free-text price. */
export const REQUIREMENT_FIELDS: Record<Segment, ReqField[]> = {
  Leasing: [
    { key: 'unitType', label: 'Unit type', options: RESI_TYPES },
    { key: 'beds', label: 'Bedrooms', options: BEDS },
    { key: 'rentBudget', label: 'Annual rent budget', options: ['< 60K', '60–100K', '100–150K', '150–250K', '250K+'] },
    { key: 'cheques', label: 'Cheques', options: ['1', '2', '4', '6', '12'] },
    { key: 'furnishing', label: 'Furnishing', options: ['Furnished', 'Unfurnished', 'Either'] },
    { key: 'moveIn', label: 'Move-in', options: ['Immediate', 'Within 30 days', '1–3 months', 'Flexible'] },
  ],
  'Off-Plan': [
    { key: 'unitType', label: 'Unit type', options: RESI_TYPES },
    { key: 'beds', label: 'Bedrooms', options: BEDS },
    { key: 'budget', label: 'Budget', options: ['< 1M', '1–2M', '2–3M', '3–5M', '5M+'] },
    { key: 'project', label: 'Developer / project', placeholder: 'e.g. Emaar – The Valley' },
    { key: 'handover', label: 'Handover', options: ['2026', '2027', '2028', '2029+', 'Any'] },
    { key: 'paymentPlan', label: 'Payment plan', options: ['Post-handover', '60/40', '70/30', '80/20', 'Any'] },
    { key: 'purpose', label: 'Purpose', options: ['Investment', 'End use'] },
  ],
  Secondary: [
    { key: 'unitType', label: 'Unit type', options: RESI_TYPES },
    { key: 'beds', label: 'Bedrooms', options: BEDS },
    { key: 'budget', label: 'Budget', options: ['< 1M', '1–2M', '2–3M', '3–5M', '5M+'] },
    { key: 'finance', label: 'Buying with', options: ['Cash', 'Mortgage pre-approved', 'Mortgage needed'] },
    { key: 'status', label: 'Unit status', options: ['Vacant on transfer', 'Tenanted OK'] },
    { key: 'purpose', label: 'Purpose', options: ['Investment', 'End use'] },
  ],
  Commercial: [
    { key: 'dealType', label: 'Deal', options: ['Lease', 'Buy'] },
    { key: 'unitType', label: 'Space', options: ['Office', 'Retail / Shop', 'Warehouse', 'Showroom', 'Land / Plot', 'Full building'] },
    { key: 'size', label: 'Size (sq ft)', options: ['< 1,000', '1–3K', '3–10K', '10K+'] },
    { key: 'fitOut', label: 'Fit-out', options: ['Shell & core', 'Fitted', 'Furnished'] },
    { key: 'activity', label: 'Business activity / licence', placeholder: 'e.g. Trading, F&B, clinic' },
  ],
};

/** Client profile asked on every enquiry (SWK Followups sheet). Saved with the requirement. */
export const CLIENT_FIELDS: ReqField[] = [
  { key: 'nationality', label: 'Nationality', placeholder: 'e.g. Indian, British, Emirati' },
  { key: 'visaStatus', label: 'Visa status', options: ['UAE resident', 'Golden visa', 'Visit visa', 'Overseas'] },
  { key: 'purpose', label: 'Interested for', options: ['End use', 'Investment'] },
  { key: 'finance', label: 'Cash / mortgage', options: ['Cash', 'Mortgage', 'Not decided'] },
];

/** Per-line client journey (same words as the deal pipeline), used as the stage on every activity. Last entry is the drop-out. */
export const STAGES_BY_SEGMENT: Record<Segment, string[]> = Object.fromEntries(
  SEGMENTS.map((s) => [s, ['New enquiry', ...LINE_STAGES[s].slice(2).map((st) => st.label), 'Not interested']]),
) as Record<Segment, string[]>;

/** Same split as the SWK Daily Report / Daily Plan sheets: calls, client / agent / developer meetings, visits, inventory, closing. */
export const ACTIVITY_TYPES = ['Call', 'WhatsApp', 'Email', 'Follow-up', 'Meeting', 'Agent meeting', 'Developer visit', 'Area visit', 'Other meeting', 'Viewing', 'Listing', 'Data received', 'Offer', 'Deal'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const OUTCOMES = ['Interested', 'Call back', 'Viewing booked', 'Options sent', 'No answer', 'Not interested', 'Deal moved', 'Done'];

/** Where a call came from (Daily Report "Calls" columns). */
export const CALL_SOURCES = ['Data', 'New client', 'Follow-up', 'Lead', 'Agent', 'Own data'] as const;
/** Where received data came from (Data Received sheet). */
export const DATA_SOURCES = ['Owner / agent data', 'Campaign leads', 'Own calling / visits', 'Third party', 'Media', 'Visits'] as const;
/** What the client wants (Daily Report "Over all summary"). */
export const INTERESTS = ['Buy', 'Sell', 'Take on rent', 'Give on rent'] as const;
/** Types that carry a source chip. */
export const SOURCED_TYPES = ['Call', 'WhatsApp', 'Follow-up', 'Data received'];

/** Daily Plan targets from the SWK sheet, shown next to the plan. */
export const DAILY_TARGETS: { label: string; target: string }[] = [
  { label: 'Calls on data', target: '60' },
  { label: 'Own calls', target: '15' },
  { label: 'Calls on leads', target: 'All new' },
  { label: 'Client meetings', target: '1–2' },
  { label: 'Area visits', target: '3–5' },
  { label: 'Developer visits', target: 'As needed' },
  { label: 'Inventory received', target: '5' },
  { label: 'Closing', target: '0–1' },
];

type SheetActivity = Pick<DailyActivityItem, 'category'> & { source?: string; interest?: string; details?: string };
/** One day as a row of the SWK Daily Report sheet, counted from the logged activities. */
export function daySheet(list: SheetActivity[]) {
  const n = (pred: (a: SheetActivity) => boolean) => list.filter(pred).length;
  const isCall = (a: SheetActivity) => a.category === 'Call' || a.category === 'WhatsApp' || a.category === 'Follow-up';
  const calls = Object.fromEntries(CALL_SOURCES.map((src) => [src, n((a) => isCall(a) && (a.source || (a.category === 'Follow-up' ? 'Follow-up' : '')) === src)])) as Record<(typeof CALL_SOURCES)[number], number>;
  const visits = {
    'Client meetings': n((a) => a.category === 'Meeting' || a.category === 'Viewing'),
    'Agent meetings': n((a) => a.category === 'Agent meeting'),
    'Developer / area visits': n((a) => a.category === 'Developer visit' || a.category === 'Area visit'),
    'Other meetings': n((a) => a.category === 'Other meeting'),
  };
  const summary = Object.fromEntries(INTERESTS.map((i) => [i, n((a) => a.interest === i)])) as Record<(typeof INTERESTS)[number], number>;
  // A "Data received" entry may carry a count in its details ("25 numbers"); default 1.
  const data = Object.fromEntries(
    DATA_SOURCES.map((src) => [src, list.filter((a) => a.category === 'Data received' && a.source === src).reduce((t, a) => t + (Number(/\d+/.exec(a.details ?? '')?.[0]) || 1), 0)]),
  ) as Record<(typeof DATA_SOURCES)[number], number>;
  return {
    calls,
    totalCalls: n(isCall),
    visits,
    totalVisits: Object.values(visits).reduce((a, b) => a + b, 0),
    summary,
    closed: n((a) => a.category === 'Deal'),
    inventory: n((a) => a.category === 'Listing'),
    data,
  };
}

/** Which daily scorecard counter an activity feeds, so counts fill themselves as entries are logged. */
const METRIC_FOR: Partial<Record<string, keyof DailyReportMetrics>> = {
  Call: 'callsMade',
  WhatsApp: 'whatsappChats',
  Email: 'whatsappChats',
  Meeting: 'clientMeetings',
  'Agent meeting': 'clientMeetings',
  'Developer visit': 'clientMeetings',
  'Other meeting': 'clientMeetings',
  Viewing: 'viewingsConducted',
  'Area visit': 'clientMeetings',
  'Follow-up': 'followUpsDone',
  Listing: 'listingsAdded',
  Offer: 'offersSubmitted',
  Deal: 'dealsProgressed',
};

/** Adds (+1) or removes (-1) an activity's weight from a metrics object. */
export function applyActivity(m: DailyReportMetrics, a: Pick<DailyActivityItem, 'category' | 'stage'>, dir: 1 | -1): DailyReportMetrics {
  const next = { ...m };
  const bump = (k: keyof DailyReportMetrics) => (next[k] = Math.max(0, (next[k] || 0) + dir));
  const k = METRIC_FOR[a.category];
  if (k) bump(k);
  if (a.stage === 'New enquiry') bump('newLeadsLogged');
  return next;
}

export const isSegment = (s: string | undefined): s is Segment => !!s && (SEGMENTS as readonly string[]).includes(s);

/** Requirement map as one readable line, e.g. "Villa · 3 · 150–250K". */
export const requirementLine = (req: Record<string, string>) => Object.values(req).filter(Boolean).join(' · ');

export const isoDay = (offsetDays: number, from = new Date()) => {
  const d = new Date(from);
  d.setDate(d.getDate() + offsetDays);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(d);
};
