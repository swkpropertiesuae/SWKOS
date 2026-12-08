import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from './api';
import { CALL_ANSWER, CALL_CATEGORY, CALL_DECLINE, CHAT_CATEGORY, CHAT_READ, CHAT_REPLY } from './chat-notify';
import type { NotificationItem } from './types';

export type NativeChannelId =
  | 'urgent-alerts'
  | 'approvals'
  | 'case-handoffs'
  | 'messages'
  | 'chat'
  | 'calls'
  | 'attendance';

export const NOTIFICATION_CHANNELS: readonly {
  id: NativeChannelId;
  name: string;
  description: string;
  importance: AndroidImportance;
  lightColor: string;
  vibrationPattern: number[];
}[] = [
  {
    id: 'urgent-alerts',
    name: 'Urgent Alerts & Field SOS',
    description: 'Emergency SOS, critical task escalations, and Owner notices',
    importance: AndroidImportance.MAX,
    lightColor: '#E11D48',
    vibrationPattern: [0, 220, 120, 220],
  },
  {
    id: 'approvals',
    name: 'Executive Decisions & Approvals',
    description: 'Withdrawal releases, expense approvals, leave requests, and payouts',
    importance: AndroidImportance.HIGH,
    lightColor: '#D97706',
    vibrationPattern: [0, 180, 100, 180],
  },
  {
    id: 'case-handoffs',
    name: 'Deals, Viewings & Pipeline',
    description: 'Deal stage handoffs, property viewings, Form F, DLD transfers & closings',
    importance: AndroidImportance.HIGH,
    lightColor: '#144272',
    vibrationPattern: [0, 160],
  },
  {
    id: 'messages',
    name: 'SWK Inside Chat',
    description: 'Direct messages and team channel mentions',
    importance: AndroidImportance.DEFAULT,
    lightColor: '#144272',
    vibrationPattern: [0, 120],
  },
  {
    // Android channel importance is fixed once created, so heads-up chat needs its own channel.
    id: 'chat',
    name: 'Messages',
    description: 'Inside chat messages, shown as heads-up banners with Reply',
    importance: AndroidImportance.HIGH,
    lightColor: '#144272',
    vibrationPattern: [0, 140, 80, 140],
  },
  {
    id: 'calls',
    name: 'Calls',
    description: 'Incoming SWK voice and video calls',
    importance: AndroidImportance.MAX,
    lightColor: '#059669',
    vibrationPattern: [0, 800, 600, 800, 600, 800],
  },
  {
    id: 'attendance',
    name: 'Office Check-In & Daily Close',
    description: 'SWK_Properties Wi-Fi geofence arrivals and EOD report reminders',
    importance: AndroidImportance.HIGH,
    lightColor: '#061428',
    vibrationPattern: [0, 140],
  },
];

let registeredExpoToken: string | null = null;
const seenNotificationIds = new Set<string>();
let initialSyncDone = false;

/** Maps SWK web OS hrefs (/decisions, /pipeline, /chat, /e/tasks, etc.) to native Expo Router paths. */
export function mapWebHrefToNativeRoute(
  href: string | undefined | null,
  opts?: { isOwner?: boolean },
): string {
  const clean = String(href || '').trim();
  if (!clean) return '/notifications';
  if (clean.startsWith('/approvals') || clean.startsWith('/os/approvals') || clean.startsWith('/decisions') || clean.startsWith('/expenses')) {
    return opts?.isOwner === false ? '/notifications' : '/approvals';
  }
  if (clean.startsWith('/check-in') || clean.startsWith('/os/qr-scanner') || clean.startsWith('/reception-qr')) return '/check-in';
  if (clean.startsWith('/day-close')) return '/day-close';
  if (clean.startsWith('/os/inside') || clean.startsWith('/inbox') || clean.startsWith('/chat')) return '/inbox';
  if (clean.startsWith('/os/coordinator') || clean.startsWith('/os/pipeline') || clean.startsWith('/pipeline') || clean.startsWith('/e/jobs') || clean.startsWith('/e/leads')) return '/pipeline';
  if (clean.startsWith('/os/digital-cards') || clean.startsWith('/digital-card')) return '/digital-card';
  if (clean.startsWith('/os/calculator') || clean.startsWith('/calculator')) return '/calculator';
  if (clean.startsWith('/os/tasks') || clean.startsWith('/tasks') || clean.startsWith('/e/tasks')) {
    return opts?.isOwner ? '/all-tasks' : '/tasks';
  }
  if (clean.startsWith('/field-duty') || clean.startsWith('/field-gps')) return '/field-duty';
  if (clean.startsWith('/my-warnings') || clean.startsWith('/warnings')) return '/office/warnings';
  if (clean.startsWith('/commissions')) return '/office/commissions';
  if (clean.startsWith('/case/') || clean.startsWith('/thread/') || clean.startsWith('/call/') || clean.startsWith('/office/')) return clean;
  return '/notifications';
}

/** Creates native Android channels & iOS interactive notification action buttons. */
export async function setupNativeNotificationChannelsAndCategories(): Promise<void> {
  if (Platform.OS === 'web') return;

  if (Platform.OS === 'android') {
    for (const ch of NOTIFICATION_CHANNELS) {
      await Notifications.setNotificationChannelAsync(ch.id, {
        name: ch.name,
        description: ch.description,
        importance: ch.importance,
        vibrationPattern: ch.vibrationPattern,
        lightColor: ch.lightColor,
        sound: 'default',
        enableVibrate: true,
        showBadge: true,
        lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
      }).catch(() => {});
    }
  }

  await Promise.all([
    Notifications.setNotificationCategoryAsync('swk_deal_action', [
      {
        identifier: 'OPEN_ITEM',
        buttonTitle: 'Open Deal Desk',
        options: { opensAppToForeground: true },
      },
      {
        identifier: 'MARK_READ',
        buttonTitle: 'Mark Read',
        options: { opensAppToForeground: false },
      },
    ]).catch(() => {}),
    Notifications.setNotificationCategoryAsync('swk_approval_action', [
      {
        identifier: 'OPEN_APPROVALS',
        buttonTitle: 'Review Now',
        options: { opensAppToForeground: true },
      },
    ]).catch(() => {}),
    Notifications.setNotificationCategoryAsync(CHAT_CATEGORY, [
      {
        identifier: CHAT_REPLY,
        buttonTitle: 'Reply',
        textInput: { placeholder: 'Message', submitButtonTitle: 'Send' },
        options: { opensAppToForeground: false, isAuthenticationRequired: true },
      },
      {
        identifier: CHAT_READ,
        buttonTitle: 'Mark as read',
        options: { opensAppToForeground: false },
      },
    ]).catch(() => {}),
    Notifications.setNotificationCategoryAsync(CALL_CATEGORY, [
      { identifier: CALL_DECLINE, buttonTitle: 'Decline', options: { opensAppToForeground: false, isDestructive: true } },
      { identifier: CALL_ANSWER, buttonTitle: 'Answer', options: { opensAppToForeground: true } },
    ]).catch(() => {}),
    Notifications.setNotificationCategoryAsync('swk_attendance_action', [
      {
        identifier: 'OPEN_CHECKIN',
        buttonTitle: 'Scan Office QR',
        options: { opensAppToForeground: true },
      },
    ]).catch(() => {}),
  ]);
}

/** Requests OS notification permissions (with sound & badge) and registers Expo Push Token with backend. */
export async function registerDeviceForPushNotifications(): Promise<{
  granted: boolean;
  expoPushToken: string | null;
  statusLabel: string;
}> {
  if (Platform.OS === 'web') {
    return { granted: false, expoPushToken: null, statusLabel: 'Web preview mode' };
  }

  await setupNativeNotificationChannelsAndCategories();

  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;
  if (finalStatus !== 'granted') {
    const req = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    finalStatus = req.status;
  }

  if (finalStatus !== 'granted') {
    return { granted: false, expoPushToken: null, statusLabel: 'Notifications disabled in OS Settings' };
  }

  let expoPushToken: string | null = null;
  if (Device.isDevice) {
    try {
      const projectId =
        (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ||
        Constants.easConfig?.projectId;
      const tokenRes = projectId
        ? await Notifications.getExpoPushTokenAsync({ projectId })
        : await Notifications.getExpoPushTokenAsync();
      expoPushToken = tokenRes.data;
    } catch {
      expoPushToken = null;
    }
  }

  if (expoPushToken) {
    registeredExpoToken = expoPushToken;
    await api('/notifications/device-token', {
      body: {
        action: 'register',
        token: expoPushToken,
        platform: Platform.OS === 'android' ? 'android' : 'ios',
        deviceName: Device.modelName || `${Platform.OS.toUpperCase()} Phone`,
      },
    }).catch(() => {});
    return { granted: true, expoPushToken, statusLabel: 'Live Push + Sound + Badges Active' };
  }

  return {
    granted: true,
    expoPushToken: null,
    statusLabel: 'Live In-App + Local Push Banners Active',
  };
}

export async function unregisterDevicePushToken(): Promise<void> {
  if (Platform.OS !== 'web') {
    await Notifications.setBadgeCountAsync(0).catch(() => {});
  }
  if (!registeredExpoToken) return;
  const tok = registeredExpoToken;
  registeredExpoToken = null;
  seenNotificationIds.clear();
  initialSyncDone = false;
  await api('/notifications/device-token', {
    method: 'DELETE',
    body: { token: tok },
  }).catch(() => {});
}

/**
 * Syncs unread notifications from SWK OS, updates the native app icon badge count,
 * and fires an immediate native banner (with sound) whenever a brand-new alert arrives!
 */
export async function syncLiveNotificationsAndBadge(): Promise<number> {
  if (Platform.OS === 'web') return 0;
  try {
    const [res, chat] = await Promise.all([
      api<{ notifications: NotificationItem[] }>('/notifications'),
      api<{ totalUnread?: number }>('/chat?summary=1').catch(() => ({ totalUnread: 0 })),
    ]);
    const items = res.notifications ?? [];
    const unread = items.filter((n) => !n.is_read);
    // App icon badge = unread alerts + unread chat messages (muted chats excluded server-side).
    await Notifications.setBadgeCountAsync(unread.length + (chat.totalUnread ?? 0)).catch(() => {});

    if (!initialSyncDone) {
      for (const n of items) seenNotificationIds.add(n.id);
      initialSyncDone = true;
      return unread.length;
    }

    for (const n of unread) {
      if (seenNotificationIds.has(n.id)) continue;
      seenNotificationIds.add(n.id);
      const channelId: NativeChannelId =
        n.severity === 'critical' || n.severity === 'warning' ? 'urgent-alerts' : 'case-handoffs';
      await Notifications.scheduleNotificationAsync({
        content: {
          title: n.title,
          body: n.body || 'Tap to view inside SWK OS',
          sound: 'default',
          badge: unread.length,
          categoryIdentifier: 'swk_deal_action',
          data: {
            url: mapWebHrefToNativeRoute(n.href),
            notificationId: n.id,
          },
        },
        trigger:
          Platform.OS === 'android'
            ? { channelId }
            : null,
      }).catch(() => {});
    }
    return unread.length;
  } catch {
    return 0;
  }
}

/** Fires an instant real native OS notification with sound & badge to verify phone delivery. */
export async function sendInstantTestNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  await setupNativeNotificationChannelsAndCategories();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'SWK Properties OS · Notifications Active',
      body: 'Real-time sound, lockscreen banners, and app badge alerts are live on your device.',
      sound: 'default',
      badge: 1,
      categoryIdentifier: 'swk_deal_action',
      data: { url: '/notifications' },
    },
    trigger:
      Platform.OS === 'android'
        ? { channelId: 'urgent-alerts' }
        : null,
  });
  await api('/notifications/device-token', { body: { action: 'send_test' } }).catch(() => {});
}
