import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { api } from './api';
import type { CallRecord } from './calls/types';
import { useLive, useLiveConnected } from './live';

const shown = new Set<string>();

/** Allows the call screen to be opened again (e.g. re-joining an active group call). */
export function clearShownCall(callId: string) {
  shown.delete(callId);
}

/** Opens the full-screen ringing view once per call (Answer from a notification opens it with `answer`). */
export function openIncomingCall(callId: string, answer = false) {
  if (shown.has(callId) && !answer) return;
  shown.add(callId);
  router.push({ pathname: '/call/[id]', params: answer ? { id: callId, answer: '1' } : { id: callId } });
}

async function checkRinging() {
  // The server only returns a call that is ringing for me (including being added to a running group call).
  const res = await api<{ call: CallRecord | null }>('/api/v1/calls').catch(() => null);
  if (res?.call) openIncomingCall(res.call.id);
}

/**
 * While the app is open, an incoming team call takes over the screen (WhatsApp-style) instead of a banner.
 * Triggers: the live stream, coming back to the app, and a poll while the live stream is down.
 * When the app is closed, the Android background connection rings full screen instead.
 */
export function useIncomingCalls(enabled: boolean) {
  const live = useLiveConnected();
  useLive((e) => {
    if (!enabled || Platform.OS === 'web') return;
    if (e.event === 'chat' && e.data?.type === 'call' && e.data?.status === 'ringing') void checkRinging();
  });
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    void checkRinging();
    const app = AppState.addEventListener('change', (s) => s === 'active' && void checkRinging());
    const poll = live ? null : setInterval(() => AppState.currentState === 'active' && void checkRinging(), 5_000);
    return () => {
      app.remove();
      if (poll) clearInterval(poll);
    };
  }, [enabled, live]);
}
