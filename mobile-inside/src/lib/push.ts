import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

import { api } from './api';
import { secure } from './secure';

const K_PUSH = 'swk.inside.pushToken';

/** Android channels the SWK server targets (`channel` in dispatchPushToUser). */
async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('swk_messages', {
    name: 'Messages',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 180, 120, 180],
    lightColor: '#2c74b3',
  });
  await Notifications.setNotificationChannelAsync('swk_calls', { name: 'Calls', importance: AndroidImportance.MAX });
  await Notifications.setNotificationChannelAsync('swk_ops_alerts', { name: 'Leads & alerts', importance: AndroidImportance.HIGH });
}

/** Ask once, then register this device's Expo push token with SWK OS so messages and lead alerts arrive when the app is closed. */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    await ensureChannels();
    const current = await Notifications.getPermissionsAsync();
    let granted = current.granted;
    if (!granted && current.canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return;
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    await api('/api/v1/notifications/device-token', { body: { token, platform: `inside-${Platform.OS}` } });
    await secure.set(K_PUSH, token).catch(() => {});
  } catch {
    /* push is optional: the live stream still delivers while the app is open */
  }
}

/**
 * Stops this device receiving the signed-out user's pushes (chat messages, lead alerts).
 * Must run while the session is still valid, i.e. before /logout.
 */
export async function unregisterPush(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const token = await secure.get(K_PUSH).catch(() => null);
    if (!token) return;
    await api('/api/v1/notifications/device-token', { method: 'DELETE', body: { token } });
    await secure.del(K_PUSH);
  } catch {
    /* best effort: signing out must never get stuck on this */
  }
}

export async function setBadge(n: number) {
  if (Platform.OS === 'web') return;
  await Notifications.setBadgeCountAsync(Math.max(0, n)).catch(() => {});
}
