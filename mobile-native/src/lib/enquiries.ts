import { timeAgo } from './format.ts';

export interface Enquiry {
  id: number;
  ref: string;
  source: string;
  name: string;
  phone: string;
  email: string;
  page: string;
  leadId: number | null;
  leadNo: string;
  status: string;
  waitingSince: string | null;
  assignedTo: number | null;
  assignee: string;
  lastMessage: string;
  createdAt: string;
  updatedAt: string;
}
export type EnquiryView = 'waiting' | 'open' | 'closed' | 'all';
export interface EnquiryList {
  canAssign: boolean;
  people: { id: number; name: string }[];
  answeredBy: string[];
  counts: Record<EnquiryView, number>;
  page: number;
  pages: number;
  rows: Enquiry[];
}
export interface EnquiryDetail extends Enquiry {
  live: boolean;
  canEmail: boolean;
  canAssign: boolean;
  messages: { id: number; from: 'visitor' | 'staff' | 'system'; by: string; body: string; at: string }[];
}

/** "Waiting 25 min": red after one hour, because every enquiry must be answered within the hour. */
export function waitLabel(e: Pick<Enquiry, 'waitingSince' | 'status'>, now = Date.now()): { text: string; tone: 'danger' | 'info' | 'success' | 'neutral' } {
  if (!e.waitingSince) return { text: e.status, tone: e.status === 'Closed' ? 'neutral' : 'success' };
  const min = Math.max(0, Math.floor((now - new Date(e.waitingSince).getTime()) / 60_000));
  const text = min < 60 ? `${min} min` : min < 2880 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} days`;
  return { text: `Waiting ${text}`, tone: min >= 60 ? 'danger' : 'info' };
}
export const enquiryLine = (e: Enquiry) => [e.source, timeAgo(e.updatedAt), e.assignee ? `With ${e.assignee}` : 'Not given to anyone'].join(' · ');
