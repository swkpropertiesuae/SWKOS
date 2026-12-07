import { RealtimeClient, type RealtimeChannel } from '@supabase/realtime-js';
import { useEffect, useRef, useSyncExternalStore } from 'react';

import { api } from './api';

/** A "something changed" ping from the server. It never carries message text; screens refetch. */
export interface LiveEvent {
  event: 'chat' | 'typing' | 'receipt' | 'call';
  channel?: string;
  callId?: string;
  status?: string;
}

const listeners = new Set<(e: LiveEvent) => void>();
const connListeners = new Set<() => void>();
let connected = false;
let client: RealtimeClient | null = null;
let channel: RealtimeChannel | null = null;

const setConnected = (v: boolean) => {
  if (connected === v) return;
  connected = v;
  connListeners.forEach((l) => l());
};

/** Opens this user's private live topic. Without Realtime configured on the server, polling carries on alone. */
export async function startLive(): Promise<void> {
  if (client) return;
  const cfg = await api<{ enabled: boolean; url?: string; anonKey?: string; topic?: string }>('/live').catch(() => null);
  if (!cfg?.enabled || !cfg.url || !cfg.anonKey || !cfg.topic || client) return;
  client = new RealtimeClient(`${cfg.url}/realtime/v1`, { params: { apikey: cfg.anonKey } });
  channel = client
    .channel(cfg.topic)
    .on('broadcast', { event: '*' }, (msg) => {
      const e = { ...(msg.payload as Record<string, string>), event: msg.event } as LiveEvent;
      listeners.forEach((l) => l(e));
    })
    .subscribe((status) => setConnected(status === 'SUBSCRIBED'));
}

export function stopLive(): void {
  if (channel) void client?.removeChannel(channel);
  client?.disconnect();
  client = null;
  channel = null;
  setConnected(false);
}

/** Calls `handler` for every live ping while the component is mounted. */
export function useLive(handler: (e: LiveEvent) => void): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const l = (e: LiveEvent) => ref.current(e);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}

/** True while the live connection is up; screens poll slower then. */
export function useLiveConnected(): boolean {
  return useSyncExternalStore(
    (cb) => {
      connListeners.add(cb);
      return () => connListeners.delete(cb);
    },
    () => connected,
    () => false,
  );
}

/** Lets non-React code (notification handlers) listen too. */
export function onLive(handler: (e: LiveEvent) => void): () => void {
  listeners.add(handler);
  return () => listeners.delete(handler);
}
