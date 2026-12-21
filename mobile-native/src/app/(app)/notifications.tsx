import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Button, Card, EmptyState, ErrorBanner, Row, success, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import {
  mapWebHrefToNativeRoute,
  registerDeviceForPushNotifications,
  sendInstantTestNotification,
} from '@/lib/notifications-engine';
import { Brand, fontFor, radius, space, useTheme } from '@/lib/theme';
import type { NotificationItem } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type FilterTab = 'all' | 'unread' | 'urgent';

const isUrgent = (n: NotificationItem) => n.severity === 'critical' || n.severity === 'warning';

function alertLook(n: NotificationItem, dark: boolean): { label: string; icon: IconName; accent: string; pill: string } {
  if (n.severity === 'critical') return { label: 'URGENT', icon: 'warning', accent: dark ? '#f87171' : '#dc2626', pill: '#dc2626' };
  if (n.severity === 'warning') return { label: 'ACTION', icon: 'warning', accent: dark ? '#fbbf24' : '#b45309', pill: '#b45309' };
  return { label: 'UPDATE', icon: 'bell', accent: dark ? '#5E9ED2' : Brand.teal, pill: Brand.teal };
}

export default function NotificationsScreen() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const { user } = useAuth();
  const { data, error, refreshing, refresh, reload, mutate } = useApi<{ notifications: NotificationItem[] }>('/notifications');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [pushStatus, setPushStatus] = useState('Checking push permissions…');
  const [pushGranted, setPushGranted] = useState<boolean | null>(null);
  const [testBusy, setTestBusy] = useState(false);

  useEffect(() => {
    void registerDeviceForPushNotifications().then((res) => {
      setPushStatus(res.statusLabel);
      setPushGranted(res.granted);
    });
  }, []);

  const items = useMemo(() => data?.notifications ?? [], [data?.notifications]);
  const unreadCount = useMemo(() => items.filter((n) => !n.is_read).length, [items]);
  const urgentCount = useMemo(() => items.filter(isUrgent).length, [items]);

  const filtered = useMemo(() => {
    if (filter === 'unread') return items.filter((n) => !n.is_read);
    if (filter === 'urgent') return items.filter(isUrgent);
    return items;
  }, [filter, items]);

  const markOneRead = async (n: NotificationItem) => {
    if (!n.is_read) {
      mutate((prev) => prev && { notifications: prev.notifications.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)) });
      await api('/notifications', { body: { id: n.id } }).catch(() => {});
      if (Platform.OS !== 'web') {
        await Notifications.setBadgeCountAsync(Math.max(0, unreadCount - 1)).catch(() => {});
      }
    }
    const target = mapWebHrefToNativeRoute(n.href, { isOwner: !!user?.isOwner });
    if (target !== '/notifications') router.push(target as never);
  };

  const markAllRead = async () => {
    mutate((prev) => prev && { notifications: prev.notifications.map((x) => ({ ...x, is_read: true })) });
    await api('/notifications', { body: {} }).catch(() => {});
    if (Platform.OS !== 'web') {
      await Notifications.setBadgeCountAsync(0).catch(() => {});
    }
    success();
    refresh();
  };

  const triggerTestPush = async () => {
    setTestBusy(true);
    try {
      await sendInstantTestNotification();
      success();
    } finally {
      setTestBusy(false);
    }
  };

  const statusHeadline =
    pushGranted === false
      ? 'PUSH PERMISSION REQUIRED · ENABLE IN SETTINGS'
      : pushGranted === true
        ? 'NATIVE PUSH ENGINE · SOUND & BADGES ACTIVE'
        : 'NATIVE PUSH ENGINE · CHECKING DEVICE';

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      data={filtered}
      keyExtractor={(n) => n.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}
      contentContainerStyle={{ padding: space.xl, gap: space.sm, paddingBottom: 80 }}
      ListHeaderComponent={
        <View style={{ gap: space.md, marginBottom: space.sm }}>
          {/* Native Push & Sound Status Banner */}
          <Card style={{ backgroundColor: t.hero, borderColor: pushGranted === false ? '#f59e0b' : Brand.gold, borderWidth: 1.5 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Txt variant="label" style={{ color: pushGranted === false ? '#fbbf24' : Brand.goldGleam }}>
                  {statusHeadline}
                </Txt>
                <Txt variant="bodyStrong" tone="heroText">
                  {pushStatus}
                </Txt>
                <Txt variant="caption" tone="heroMuted">
                  {pushGranted === false
                    ? 'Allow notifications in phone Settings to receive urgent deals, approvals & calls with sound.'
                    : '5 channels active: Urgent Alerts & SOS, Approvals, Deals & Viewings, Chat & Attendance.'}
                </Txt>
              </View>
            </Row>
            <Row style={{ gap: space.sm, marginTop: space.md, flexWrap: 'wrap' }}>
              <Button
                small
                kind="gold"
                title={testBusy ? 'Sending…' : 'Send Test Alert'}
                icon="bell"
                onPress={() => void triggerTestPush()}
                style={{ flexGrow: 1, minWidth: 136 }}
              />
              {unreadCount > 0 ? (
                <Button
                  small
                  kind="secondary"
                  title={`Mark All Read (${unreadCount})`}
                  color="#fff"
                  onPress={() => void markAllRead()}
                  style={{ flexGrow: 1, minWidth: 136, backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.28)' }}
                />
              ) : null}
            </Row>
          </Card>

          {/* Horizontal Scrollable Filter Pills — never overflows narrow 360px screens */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
            {(
              [
                ['all', `All (${items.length})`],
                ['unread', `Unread (${unreadCount})`],
                ['urgent', `Urgent (${urgentCount})`],
              ] as const
            ).map(([id, label]) => {
              const active = filter === id;
              return (
                <Pressable
                  key={id}
                  onPress={() => setFilter(id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  hitSlop={4}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? Brand.teal : t.surfaceAlt,
                      borderColor: active ? Brand.teal : t.border,
                    },
                  ]}>
                  <Text style={{ fontSize: 13.5, fontFamily: fontFor(700), color: active ? '#ffffff' : t.text }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="bell" title="You're all caught up" /> : undefined}
      renderItem={({ item: n }) => {
        const isCritical = n.severity === 'critical';
        const isWarning = n.severity === 'warning';
        const look = alertLook(n, dark);
        const accent = look.accent;
        const pillBg = look.pill;
        const unreadBg = isCritical
          ? dark
            ? '#2a1215'
            : '#fef2f2'
          : isWarning
            ? dark
              ? '#291e0b'
              : '#fffbeb'
            : dark
              ? '#0e2440'
              : '#edf5fc';
        const unreadBorder = isCritical
          ? dark
            ? '#991b1b'
            : '#f87171'
          : isWarning
            ? dark
              ? '#b45309'
              : '#f59e0b'
            : dark
              ? '#2A6DB0'
              : Brand.teal;

        return (
          <Pressable accessibilityRole="button" onPress={() => void markOneRead(n)}>
            <View
              style={[
                styles.notifCard,
                {
                  backgroundColor: !n.is_read ? unreadBg : t.surface,
                  borderColor: !n.is_read ? unreadBorder : t.border,
                  borderLeftColor: accent,
                  borderRadius: t.cardRadius,
                },
              ]}>
              <Row style={{ alignItems: 'flex-start', gap: space.md }}>
                <View style={[styles.iconCircle, { backgroundColor: !n.is_read ? pillBg : `${accent}22` }]}>
                  <Icon name={look.icon} size={17} color={!n.is_read ? '#ffffff' : accent} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <View style={[styles.severityPill, { backgroundColor: pillBg }]}>
                      <Text style={{ color: '#ffffff', fontSize: 10, fontFamily: fontFor(800), letterSpacing: 0.6 }}>
                        {look.label}
                      </Text>
                    </View>
                    <Row style={{ gap: 6, alignItems: 'center' }}>
                      <Txt variant="caption" style={{ color: !n.is_read ? accent : t.textFaint, fontWeight: '600' }}>
                        {timeAgo(n.created_at)}
                      </Txt>
                      {!n.is_read ? <View style={[styles.unreadDot, { backgroundColor: accent }]} /> : null}
                    </Row>
                  </Row>
                  <Txt variant="bodyStrong" style={{ color: t.text }}>
                    {n.title}
                  </Txt>
                  {n.body ? (
                    <Txt variant="caption" style={{ color: !n.is_read ? t.text : t.textMuted }}>
                      {n.body}
                    </Txt>
                  ) : null}
                  <Row style={{ justifyContent: 'flex-end', marginTop: 2 }}>
                    <Txt variant="caption" style={{ color: accent, fontWeight: '700' }}>
                      Tap to open →
                    </Txt>
                  </Row>
                </View>
              </Row>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  notifCard: {
    borderWidth: 1,
    borderLeftWidth: 4,
    padding: space.md,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  severityPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
});
