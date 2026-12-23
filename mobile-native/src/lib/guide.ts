import { useSyncExternalStore } from 'react';

/** Button guide: while it is on, a tap on a button opens its explanation instead of using it. */
export interface GuideAsk {
  label: string;
  /** OS page this button opens, when it opens one. */
  to?: string;
  kind?: 'button' | 'tab' | 'field';
  use: () => void;
}
let state: { on: boolean; ask: GuideAsk | null } = { on: false, ask: null };
const listeners = new Set<() => void>();
const set = (next: typeof state) => {
  state = next;
  listeners.forEach((l) => l());
};

export const setGuide = (on: boolean) => set({ on, ask: null });
export const closeAsk = () => set({ ...state, ask: null });
/** Runs the action, or explains it when the guide is on. */
export function use(label: string, action: () => void, more: Pick<GuideAsk, 'to' | 'kind'> = {}): void {
  if (state.on && !state.ask) set({ on: true, ask: { label, use: action, ...more } });
  else action();
}
export const useGuide = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
