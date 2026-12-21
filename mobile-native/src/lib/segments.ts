import type { DailyActivityItem, DailyReportMetrics } from './types';

/** The four SWK business lines. Every enquiry, activity and pipeline stage belongs to one. */
export const SEGMENTS = ['Leasing', 'Off-Plan', 'Secondary', 'Commercial'] as const;
export type Segment = (typeof SEGMENTS)[number];

export const SEGMENT_COLOR: Record<Segment, string> = {
  Leasing: '#0f766e',
  'Off-Plan': '#7c3aed',
  Secondary: '#1d4ed8',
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

/** Per-line client journey, used as the stage on every activity and lead. Last entry is always the drop-out. */
export const STAGES_BY_SEGMENT: Record<Segment, string[]> = {
  Leasing: [
    'New enquiry', 'Requirement taken', 'Options shared', 'Viewing booked', 'Viewing done', 'Offer to landlord',
    'Token / cheques received', 'Tenancy contract signed', 'Ejari registered', 'Keys handed over', 'Commission collected', 'Not interested',
  ],
  'Off-Plan': [
    'New enquiry', 'Requirement taken', 'Brochure & payment plan sent', 'Sales gallery / site visit', 'Unit blocked (EOI)',
    'Booking paid', 'SPA signed', 'Oqood registered', 'Commission claimed', 'Commission received', 'Not interested',
  ],
  Secondary: [
    'New enquiry', 'Requirement taken', 'Options shared', 'Viewing done', 'Offer made', 'Negotiation', 'Form F (MOU) signed',
    'Mortgage / cash proof', 'Developer NOC', 'DLD transfer', 'Commission collected', 'Not interested',
  ],
  Commercial: [
    'New enquiry', 'Requirement taken', 'Options shared', 'Viewing done', 'Offer / LOI', 'Negotiation', 'Licence & approvals',
    'Contract signed', 'Ejari / DLD registered', 'Handover & fit-out', 'Commission collected', 'Not interested',
  ],
};

export const ACTIVITY_TYPES = ['Call', 'WhatsApp', 'Email', 'Meeting', 'Viewing', 'Area visit', 'Follow-up', 'Listing', 'Offer', 'Deal'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const OUTCOMES = ['Interested', 'Call back', 'Viewing booked', 'Options sent', 'No answer', 'Not interested', 'Deal moved', 'Done'];

/** Which daily scorecard counter an activity feeds, so counts fill themselves as entries are logged. */
const METRIC_FOR: Partial<Record<string, keyof DailyReportMetrics>> = {
  Call: 'callsMade',
  WhatsApp: 'whatsappChats',
  Email: 'whatsappChats',
  Meeting: 'clientMeetings',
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
