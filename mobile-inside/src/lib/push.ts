import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { SwkLive } from '../../modules/swk-live';
import { api, clientHeaders, getAuthToken } from './api';
import { getApiBaseUrlCandidates } from './config';
import { secure } from './secure';

/** Older builds stored an Expo push token here; kept only so sign-out can remove it from the server. */
const K_EXPO_PUSH = 'swk.inside.pushToken';
const K_FCM = 'swk.inside.fcmToken';

/**
 * Notification channels (Android). The native module creates them with the right sounds: messages, a ringing
 * full-screen channel for calls, leads & alerts, missed calls. IDs match what SWK OS sends in pushes.
 */
export function ensureChannels() {
  if (Platform.OS === 'android') SwkLive.ensureChannels();
}

async function notificationsAllowed(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/**
 * Turns on instant delivery for this phone:
 *  1. asks for notification permission (once),
 *  2. registers the phone's Firebase push token with SWK OS when the build includes Firebase (backup path),
 *  3. starts the always-on connection, which shows messages and rings for calls even when the app is closed.
 * Returns false when notifications are blocked.
 */
export async function registerForPush(userId: number): Promise<boolean> {
  if (Platform.OS === 'web' || !Device.isDevice) return false;
  ensureChannels();
  const allowed = await notificationsAllowed().catch(() => false);
  let pushToken: string | null = null;
  try {
    // Throws when the app was built without google-services.json: the live connection then carries everything.
    const dev = await Notifications.getDevicePushTokenAsync();
    if (dev.type === 'android' && typeof dev.data === 'string' && dev.data) {
      await api('/api/push/subscribe', { body: { channel: 'fcm', token: dev.data } });
      await secure.set(K_FCM, dev.data).catch(() => {});
      pushToken = dev.data;
    }
  } catch {
    /* no Firebase in this build */
  }
  startBackgroundConnection(userId, pushToken);
  return allowed;
}

/** Starts (or refreshes) the native always-on connection with the current session. */
export function startBackgroundConnection(userId: number, pushToken?: string | null) {
  const token = getAuthToken();
  if (!token || !SwkLive.available) return;
  SwkLive.start({ baseUrls: getApiBaseUrlCandidates(), token, userId, headers: clientHeaders(), pushToken: pushToken ?? null });
}

/**
 * Stops this phone receiving the signed-out user's messages and calls.
 * Must run while the session is still valid, i.e. before /logout.
 */
export async function unregisterPush(): Promise<void> {
  if (Platform.OS === 'web') return;
  SwkLive.stop();
  try {
    const fcm = await secure.get(K_FCM).catch(() => null);
    if (fcm) {
      await api('/api/push/unsubscribe', { method: 'DELETE', body: { token: fcm } }).catch(() => {});
      await secure.del(K_FCM);
    }
    const expo = await secure.get(K_EXPO_PUSH).catch(() => null);
    if (expo) {
      await api('/api/v1/notifications/device-token', { method: 'DELETE', body: { token: expo } }).catch(() => {});
      await secure.del(K_EXPO_PUSH);
    }
  } catch {
    /* best effort: signing out must never get stuck on this */
  }
}

export async function setBadge(n: number) {
  if (Platform.OS === 'web') return;
  await Notifications.setBadgeCountAsync(Math.max(0, n)).catch(() => {});
}

/** What the "Instant alerts" card shows, in plain words. */
export interface DeliveryHealth {
  notifications: boolean;
  background: boolean;
  fullScreenCalls: boolean;
  liveRunning: boolean;
}

export async function deliveryHealth(): Promise<DeliveryHealth> {
  const perm = Platform.OS === 'web' ? { granted: false } : await Notifications.getPermissionsAsync().catch(() => ({ granted: false }));
  return {
    notifications: perm.granted,
    background: SwkLive.batteryUnrestricted(),
    fullScreenCalls: SwkLive.canUseFullScreen(),
    liveRunning: SwkLive.isRunning(),
  };
}
