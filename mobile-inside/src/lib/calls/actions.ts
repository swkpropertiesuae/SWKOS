import { router } from 'expo-router';
import { Alert, Platform } from 'react-native';

import { api, errorText } from '../api';
import { primeApiCache } from '../use-api';
import type { CallRecord, LiveKitJoin } from './types';

/** Calls one colleague, a chat (1:1 or group) or a hand-picked group over the internet (free, inside SWK). */
export async function startTeamCall(target: { threadId?: number; calleeId?: number; userIds?: number[] }, video: boolean) {
  if (Platform.OS === 'web') {
    Alert.alert('Use the phone app', 'Team voice and video calls work in the SWK Inside app on Android.');
    return;
  }
  try {
    // Check first, so nobody's phone rings for a call that cannot connect.
    const status = await api<{ configured: boolean }>('/api/v1/calls/status').catch(() => ({ configured: true }));
    if (!status.configured) {
      Alert.alert('Calling is not set up yet', 'Ask an Owner, Manager or Office Admin to connect LiveKit in SWK OS → Integrations → LiveKit.');
      return;
    }
    const body: Record<string, unknown> = { action: 'start', video };
    if (target.threadId) body.threadId = target.threadId;
    else if (target.calleeId) body.calleeId = String(target.calleeId);
    else if (target.userIds?.length) body.userIds = target.userIds.map(String);
    const res = await api<{ call: CallRecord; livekit?: LiveKitJoin | null }>('/api/v1/calls', { body });
    if (res.call?.id) {
      primeApiCache(`/api/v1/calls?id=${encodeURIComponent(res.call.id)}`, {
        call: res.call,
        livekit: res.livekit ?? null,
      });
    }
    router.push({ pathname: '/call/[id]', params: { id: res.call.id } });
  } catch (e) {
    Alert.alert('Could not call', errorText(e));
  }
}
