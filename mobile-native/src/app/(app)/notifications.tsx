import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Badge, Button, Card, EmptyState, ErrorBanner, IconBubble, Row, success, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import {
  mapWebHrefToNativeRoute,
  registerDeviceForPushNotifications,
  sendInstantTestNotification,
} from '@/lib/notifications-engine';
import { Brand, fontFor, radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import type { NotificationItem } from '@/lib/types';

type FilterTab = 'all' | 'unread' | 'urgent';

export default function NotificationsScreen() {
  const t = useTheme();
  const { user } = useAuth();
  const { data, error, refreshing, refresh, reload, mutate } = useApi<{ notifications: NotificationItem[] }>('/notifications');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [pushStatus, setPushStatus] = useState('Checking push permissions…');
  const [testBusy, setTestBusy] = useState(false);

  useEffect(() => {
    void registerDeviceForPushNotifications().then((res) => setPushStatus(res.statusLabel));
  }, []);

  const items = useMemo(() => data?.notifications ?? [], [data?.notifications]);
  const unreadCount = useMemo(() => items.filter((n) => !n.is_read).length, [items]);

  const filtered = useMemo(() => {
    if (filter === 'unread') return items.filter((n) => !n.is_read);
    if (filter === 'urgent') return items.filter((n) => n.severity === 'critical' || n.severity === 'warning');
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
          <Card style={{ backgroundColor: t.hero, borderColor: t.hero }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="label" style={{ color: Brand.goldGleam }}>
                  NATIVE PUSH ENGINE · SOUND &amp; BADGES ON
                </Txt>
                <Txt variant="bodyStrong" tone="heroText">
                  {pushStatus}
                </Txt>
                <Txt variant="caption" tone="heroMuted">
                  5 channels active: Urgent Alerts &amp; SOS, Approvals, Deals &amp; Viewings, Chat &amp; Attendance.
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
                style={{ flexGrow: 1, minWidth: 132 }}
              />
              {unreadCount > 0 ? (
                <Button
                  small
                  kind="secondary"
                  title={`Mark All Read (${unreadCount})`}
                  color="#fff"
                  onPress={() => void markAllRead()}
                  style={{ flexGrow: 1, minWidth: 148, backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.28)' }}
                />
              ) : null}
            </Row>
          </Card>

          {/* Wrapping Filter Pills — never overflow off screen on narrow phones */}
          <Row style={{ gap: 8, flexWrap: 'wrap' }}>
            {(
              [
                ['all', `All (${items.length})`],
                ['unread', `Unread (${unreadCount})`],
                ['urgent', 'Urgent & Alerts'],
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
                      backgroundColor: active ? t.primary : t.surface,
                      borderColor: active ? t.primary : t.border,
                    },
                  ]}>
                  <Text style={{ fontSize: 13.5, fontFamily: fontFor(600), color: active ? t.primaryText : t.text }}>{label}</Text>
                </Pressable>
              );
            })}
          </Row>

          {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="bell" title="You're all caught up" /> : undefined}
      renderItem={({ item: n }) => {
        const c = n.severity === 'critical' ? t.alertAccent : n.severity === 'warning' ? t.warning : t.info;
        const target = mapWebHrefToNativeRoute(n.href, { isOwner: !!user?.isOwner });
        const canOpen = target !== '/notifications';
        const unreadBg = !n.is_read
          ? n.severity === 'critical'
            ? t.alertBg
            : t.scheme === 'dark'
              ? '#0e2440'
              : '#f0f7ff'
          : undefined;
        return (
          <Pressable onPress={() => void markOneRead(n)}>
            <Card style={!n.is_read ? { borderColor: c, borderWidth: 1.5, backgroundColor: unreadBg } : undefined}>
              <Row style={{ alignItems: 'flex-start' }}>
                <IconBubble name={n.severity === 'info' ? 'bell' : 'warning'} color={c} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                    <Txt variant="bodyStrong" style={{ flex: 1 }}>
                      {n.title}
                    </Txt>
                    {!n.is_read ? <Badge label="NEW" tone={n.severity === 'critical' ? 'danger' : n.severity === 'warning' ? 'warning' : 'info'} /> : null}
                  </Row>
                  {n.body ? (
                    <Txt variant="caption" tone={!n.is_read ? 'text' : 'muted'}>
                      {n.body}
                    </Txt>
                  ) : null}
                  <Row style={{ justifyContent: 'space-between', marginTop: 2, flexWrap: 'wrap', gap: 6 }}>
                    <Txt variant="caption" tone="faint">
                      {timeAgo(n.created_at)}
                    </Txt>
                    {canOpen ? (
                      <Txt variant="caption" style={{ color: t.primary, fontWeight: '700' }}>
                        Tap to open →
                      </Txt>
                    ) : !n.is_read ? (
                      <Txt variant="caption" style={{ color: c, fontWeight: '700' }}>
                        Tap to mark read
                      </Txt>
                    ) : null}
                  </Row>
                </View>
              </Row>
            </Card>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
