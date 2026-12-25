import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { AppState, Platform } from 'react-native';

import { api } from './api';
import { CHANNELS, dmChannel } from './channels';
import { CALL_ANSWER, CALL_CATEGORY, CALL_DECLINE, CHAT_CATEGORY, CHAT_READ, CHAT_REPLY, isActiveThread } from './chat-notify';
import type { ChannelSummary, NotificationItem } from './types';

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
    name: 'Urgent alerts and SOS',
    description: 'Emergency SOS, critical task escalations, and Owner notices',
    importance: AndroidImportance.MAX,
    lightColor: '#E11D48',
    vibrationPattern: [0, 220, 120, 220],
  },
  {
    id: 'approvals',
    name: 'Approvals',
    description: 'Withdrawal releases, expense approvals, leave requests, and payouts',
    importance: AndroidImportance.HIGH,
    lightColor: '#D97706',
    vibrationPattern: [0, 180, 100, 180],
  },
  {
    id: 'case-handoffs',
    name: 'Enquiries, viewings and deals',
    description: 'Deal stage handoffs, property viewings, Form F, DLD transfers & closings',
    importance: AndroidImportance.HIGH,
    lightColor: '#2F5F8F',
    vibrationPattern: [0, 160],
  },
  {
    id: 'messages',
    name: 'SWK Inside Chat',
    description: 'Direct messages and team channel mentions',
    importance: AndroidImportance.DEFAULT,
    lightColor: '#2F5F8F',
    vibrationPattern: [0, 120],
  },
  {
    // Android channel importance is fixed once created, so heads-up chat needs its own channel.
    id: 'chat',
    name: 'Messages',
    description: 'SWK Inside chat messages, shown as heads-up banners with Reply',
    importance: AndroidImportance.HIGH,
    lightColor: '#2F5F8F',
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
    description: 'Al Saqr HQ Office Wi-Fi arrivals and EOD report reminders',
    importance: AndroidImportance.HIGH,
    lightColor: '#122535',
    vibrationPattern: [0, 140],
  },
];

let registeredExpoToken: string | null = null;
const seenNotificationIds = new Set<string>();
const seenChatMessageByChannel = new Map<string, string>();
let initialSyncDone = false;

/** Maps SWK web OS hrefs (/decisions, /pipeline, /chat, /e/tasks, etc.) to native Expo Router paths. */
const alertListeners = new Set<(n: NotificationItem) => void>();
/** Runs for every new alert while the app is open; the centre pop-up listens. */
export function onNewAlert(l: (n: NotificationItem) => void): () => void {
  alertListeners.add(l);
  return () => {
    alertListeners.delete(l);
  };
}

export function mapWebHrefToNativeRoute(
  href: string | undefined | null,
  opts?: { isOwner?: boolean; currentUserId?: string },
): string {
  const clean = String(href || '').trim();
  if (!clean) return '/notifications';
  if (clean.startsWith('/expenses-claims')) return '/expenses';
  if (clean.startsWith('/my-calls')) return '/my-calls';
  const enquiry = /^\/enquiries\?(?:.*&)?id=(\d+)/.exec(clean)?.[1];
  if (enquiry) return `/enquiry/${enquiry}`;
  if (clean.startsWith('/enquiries')) return '/pipeline';
  const person = /^\/my-team\?(?:.*&)?person=(\d+)/.exec(clean)?.[1];
  if (person) return `/team-person/${person}`;
  if (clean.startsWith('/my-team')) return clean.includes('tab=reports') ? '/my-team?tab=reports' : '/my-team';
  if (clean.startsWith('/approvals') || clean.startsWith('/os/approvals') || clean.startsWith('/decisions') || clean.startsWith('/expenses')) {
    return opts?.isOwner === false ? '/notifications' : '/approvals';
  }
  if (clean.startsWith('/check-ins')) return '/notifications'; // for reviewers: an OS page, opened by openAlert
  if (clean.startsWith('/check-in') || clean.startsWith('/os/qr-scanner') || clean.startsWith('/reception-qr')) return '/check-in';
  if (clean.startsWith('/day-close') || clean.startsWith('/daily-report') || clean.startsWith('/e/daily_reports')) return '/daily-report';
  if (clean.startsWith('/social-media')) return '/social-media';
  if (clean.startsWith('/os/inside') || clean.startsWith('/inbox') || clean.startsWith('/chat')) {
    const queryIdx = clean.indexOf('?');
    if (queryIdx >= 0) {
      const params = new URLSearchParams(clean.slice(queryIdx + 1));
      const tab = params.get('tab');
      if (tab) return `/thread/${encodeURIComponent(tab)}`;
      const dm = params.get('dm');
      if (dm && opts?.currentUserId && dm !== opts.currentUserId) {
        return `/thread/${encodeURIComponent(dmChannel(opts.currentUserId, dm))}`;
      }
    }
    return '/inbox';
  }
  if (clean.startsWith('/os/coordinator') || clean.startsWith('/os/pipeline') || clean.startsWith('/pipeline') || clean.startsWith('/e/jobs') || clean.startsWith('/e/leads')) return '/pipeline';
  if (clean.startsWith('/os/digital-cards') || clean.startsWith('/digital-card') || clean.startsWith('/brand-kit')) return '/digital-card';
  if (clean.startsWith('/os/calculator') || clean.startsWith('/calculator')) return '/calculator';
  if (clean.startsWith('/os/tasks') || clean.startsWith('/tasks') || clean.startsWith('/e/tasks')) {
    return opts?.isOwner ? '/all-tasks' : '/tasks';
  }
  const noc = /^\/nocs\?(?:.*&)?id=(\d+)/.exec(clean)?.[1];
  if (noc) return `/noc/${noc}`;
  if (clean.startsWith('/nocs')) return '/nocs';
  if (clean.startsWith('/permits')) return clean;
  if (clean.startsWith('/available-inventory')) return '/available-inventory';
  if (clean.startsWith('/inventory-lists')) return '/inventory-lists';
  if (clean.startsWith('/field-duty') || clean.startsWith('/field-gps')) return '/field-duty';
  if (clean.startsWith('/my-warnings') || clean.startsWith('/warnings')) return '/office/warnings';
  if (clean.startsWith('/commissions')) return '/office/commissions';
  if (clean.startsWith('/case/')) return '/sales-desk';
  if (clean.startsWith('/thread/') || clean.startsWith('/call/') || clean.startsWith('/office/')) return clean;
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
        buttonTitle: 'Open Office Check-In',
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
  seenNotificationIds.clear();
  seenChatMessageByChannel.clear();
  initialSyncDone = false;
  if (Platform.OS !== 'web') {
    await Notifications.setBadgeCountAsync(0).catch(() => {});
  }
  if (!registeredExpoToken) return;
  const tok = registeredExpoToken;
  registeredExpoToken = null;
  await api('/notifications/device-token', {
    method: 'DELETE',
    body: { token: tok },
  }).catch(() => {});
}

function channelDisplayTitle(channel: string, senderName: string): string {
  if (channel.startsWith('dm:')) return senderName;
  const found = CHANNELS.find((c) => c.id === channel.toLowerCase());
  return found ? found.label : channel;
}

/**
 * Syncs unread notifications & live SWK Inside chat summaries, updates the native app icon badge count,
 * and fires an immediate native heads-up banner (with sound + inline Reply on chat messages)
 * whenever a brand-new message or alert arrives.
 */
export async function syncLiveNotificationsAndBadge(currentUserId?: string): Promise<number> {
  try {
    const [res, chat] = await Promise.all([
      api<{ notifications: NotificationItem[] }>('/notifications'),
      api<{ totalUnread?: number; channels?: Record<string, ChannelSummary> }>('/chat?summary=1').catch(() => ({
        totalUnread: 0,
        channels: {} as Record<string, ChannelSummary>,
      })),
    ]);
    const items = res.notifications ?? [];
    const unread = items.filter((n) => !n.is_read);
    const chatChannels = chat.channels ?? {};
    const totalBadge = unread.length + (chat.totalUnread ?? 0);
    // App icon badge = unread alerts + unread chat messages (muted chats excluded server-side).
    if (Platform.OS !== 'web') await Notifications.setBadgeCountAsync(totalBadge).catch(() => {});

    if (!initialSyncDone) {
      for (const n of items) seenNotificationIds.add(n.id);
      for (const [ch, info] of Object.entries(chatChannels)) {
        if (info?.id) seenChatMessageByChannel.set(ch, info.id);
      }
      initialSyncDone = true;
      return unread.length;
    }

    // 1. Instant native heads-up chat push banners for every brand-new unmuted Inside message
    for (const [ch, info] of Object.entries(chatChannels)) {
      if (!info?.id) continue;
      const prevId = seenChatMessageByChannel.get(ch);
      if (prevId === info.id) continue;
      seenChatMessageByChannel.set(ch, info.id);

      if (info.muted) continue;
      if (currentUserId && info.sender_id === currentUserId) continue;
      if (isActiveThread(ch) || Platform.OS === 'web') continue;

      const isDm = ch.startsWith('dm:');
      const title = channelDisplayTitle(ch, info.sender_name);
      const preview = info.body || '📎 Attachment';
      const body = isDm ? preview : `${info.sender_name.split(' ')[0]}: ${preview}`;
      const urgent = info.message_kind === 'ALERT' || info.message_kind === 'SOS';
      const channelId: NativeChannelId = urgent ? 'urgent-alerts' : 'chat';

      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: 'default',
          badge: totalBadge,
          categoryIdentifier: CHAT_CATEGORY,
          data: {
            url: `/thread/${encodeURIComponent(ch)}`,
            channel: ch,
            messageId: info.id,
          },
        },
        trigger: Platform.OS === 'android' ? { channelId } : null,
      }).catch(() => {});
    }

    // 2. Instant native banners for newly created OS alerts
    for (const n of unread) {
      if (seenNotificationIds.has(n.id)) continue;
      seenNotificationIds.add(n.id);
      if (AppState.currentState === 'active') alertListeners.forEach((l) => l(n));
      if (Platform.OS === 'web') continue;
      const channelId: NativeChannelId =
        n.severity === 'critical' || n.severity === 'warning' ? 'urgent-alerts' : 'case-handoffs';
      await Notifications.scheduleNotificationAsync({
        content: {
          title: n.title,
          body: n.body || 'Tap to view inside SWK OS',
          sound: 'default',
          badge: totalBadge,
          categoryIdentifier: 'swk_deal_action',
          data: {
            url: mapWebHrefToNativeRoute(n.href, { currentUserId }),
            notificationId: n.id,
          },
        },
        trigger: Platform.OS === 'android' ? { channelId } : null,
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
    trigger: Platform.OS === 'android' ? { channelId: 'urgent-alerts' } : null,
  });
  await api('/notifications/device-token', { body: { action: 'send_test' } }).catch(() => {});
}
