export interface TeamPerson {
  id: number;
  name: string;
  designation: string;
  leaderId: number | null;
  leaderName: string;
  fixed: boolean;
  canLead: boolean;
  checkIn: string | null;
  checkOut: string | null;
  attendance: string;
  calls: number;
  work: number;
  followUpsDue: number;
  leads: number;
  numbersLeft: number;
  lastSeen: string | null;
}
export interface TeamPeople {
  today: string;
  me: number;
  canBuild: boolean;
  decides: boolean;
  categories: string[];
  levels: string[];
  people: TeamPerson[];
}
export interface TeamEvent {
  id: string;
  day: string;
  time: string;
  kind: string;
  title: string;
  detail: string;
}
export interface TeamActivity {
  userId: number;
  name: string;
  from: string;
  to: string;
  clientsHidden: boolean;
  canReport: boolean;
  kinds: { key: string; label: string; count: number }[];
  total: number;
  events: TeamEvent[];
}
export interface TeamReport {
  id: number;
  staff: string;
  by: string;
  category: string;
  status: string;
  createdAt: string;
  details: string;
  events: TeamEvent[];
  ownerNote: string;
  reply: string;
  canReply: boolean;
}

/** Everyone under their leader; people without a leader in the list come last. */
export function teamGroups(people: TeamPerson[]): { id: number; title: string; leader?: TeamPerson; members: TeamPerson[] }[] {
  const leaders = [...new Set(people.map((p) => p.leaderId).filter((id): id is number => !!id))];
  return [
    ...leaders.map((id) => {
      const leader = people.find((p) => p.id === id);
      return { id, leader, title: `${leader?.name ?? people.find((p) => p.leaderId === id)!.leaderName}’s team`, members: people.filter((p) => p.leaderId === id) };
    }),
    { id: 0, title: 'Not in a team', members: people.filter((p) => !p.leaderId && !leaders.includes(p.id)) },
  ].filter((g) => g.members.length);
}

export type Period = 'today' | 'yesterday' | 'week' | 'month';
export const PERIODS: { value: Period; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'week', label: '7 days' },
  { value: 'month', label: 'Month' },
];
/** First and last day of a period, counted from the server's Dubai date. */
export function periodRange(p: Period, today: string): [string, string] {
  const back = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  return p === 'today' ? [today, today] : p === 'yesterday' ? [back(1), back(1)] : p === 'week' ? [back(6), today] : [`${today.slice(0, 8)}01`, today];
}
