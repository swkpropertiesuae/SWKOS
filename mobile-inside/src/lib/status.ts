import type { Theme } from './theme';

/** Colour for a lead or desk status: green for won, red for lost, amber for follow-ups, blue otherwise. */
export function statusTone(status: string, t: Theme): string {
  if (/won|closed|deal|approved|issued|done|completed/i.test(status)) return t.success;
  if (/lost|dead|invalid|not interested|rejected|cancel/i.test(status)) return t.danger;
  if (/follow|callback|viewing|negotiat|pending|applied|scheduled/i.test(status)) return t.warning;
  return t.accent;
}
