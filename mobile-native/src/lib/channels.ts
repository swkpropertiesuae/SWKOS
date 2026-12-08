// Mirrors SWK OS Inside channels so threads are shared cleanly between web and mobile.
export const CHANNELS = [
  { id: 'general', label: 'General desk', ownerOnly: false },
  { id: 'urgent-alerts', label: 'Urgent alerts & SOS', ownerOnly: false },
  { id: 'bank-desk', label: 'Developer & Viewing desk', ownerOnly: false },
  { id: 'pre-approvals', label: 'Offers & Booking', ownerOnly: false },
  { id: 'progression', label: 'Form F & Conveyancing', ownerOnly: false },
  { id: 'disbursals', label: 'DLD & Commissions', ownerOnly: false },
  { id: 'attendance-checkin', label: 'Attendance', ownerOnly: false },
  { id: 'owners-private', label: 'Owners private', ownerOnly: true },
] as const;

export const dmChannel = (a: string, b: string) => {
  const [first, second] = [a, b].sort();
  return `dm:${first}:${second}`;
};

export function channelTitle(channel: string, meId: string | undefined, nameOf: (id: string) => string | undefined): string {
  if (channel.startsWith('dm:')) {
    const [, x, y] = channel.split(':');
    const peer = x === meId ? y : x;
    return nameOf(peer) ?? 'Direct message';
  }
  return CHANNELS.find((c) => c.id === channel)?.label ?? channel;
}
