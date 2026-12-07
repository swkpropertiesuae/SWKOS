import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Button, Card, EmptyState, ErrorBanner, IconBubble, Row, success, Txt } from '@/components/ui';
import { api } from '@/lib/api';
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
  const { data, error, refreshing, refresh, reload } = useApi<{ notifications: NotificationItem[] }>('/notifications');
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

  const markAllRead = async () => {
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
                  5 channels active: Urgent Reverts, Approvals, Case Handoffs, Chat &amp; Attendance.
                </Txt>
              </View>
            </Row>
            <Row style={{ gap: space.sm, marginTop: space.md }}>
              <Button
                small
                kind="gold"
                title={testBusy ? 'Sending…' : 'Send Test Alert'}
                icon="bell"
                onPress={() => void triggerTestPush()}
                style={{ flex: 1 }}
              />
              {unreadCount > 0 ? (
                <Button
                  small
                  kind="secondary"
                  title={`Mark All Read (${unreadCount})`}
                  color="#fff"
                  onPress={() => void markAllRead()}
                  style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderColor: 'transparent' }}
                />
              ) : null}
            </Row>
          </Card>

          {/* Filter Pills */}
          <Row style={{ gap: 8 }}>
            {(
              [
                ['all', `All (${items.length})`],
                ['unread', `Unread (${unreadCount})`],
                ['urgent', 'Urgent & Reverts'],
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
                      backgroundColor: active ? t.primary : t.surfaceAlt,
                      borderColor: active ? t.primary : t.surfaceAlt,
                    },
                  ]}>
                  <Text style={{ fontSize: 14, fontFamily: fontFor(600), color: active ? t.primaryText : t.text }}>{label}</Text>
                </Pressable>
              );
            })}
          </Row>

          {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="bell" title="You're all caught up" /> : undefined}
      renderItem={({ item: n }) => {
        const c = n.severity === 'critical' ? t.danger : n.severity === 'warning' ? t.warning : t.primary;
        return (
          <Pressable
            onPress={() => {
              const target = mapWebHrefToNativeRoute(n.href);
              if (target !== '/notifications') router.push(target as never);
            }}>
            <Card style={!n.is_read ? { borderColor: c, borderWidth: 1.5 } : undefined}>
              <Row style={{ alignItems: 'flex-start' }}>
                <IconBubble name={n.severity === 'info' ? 'bell' : 'warning'} color={c} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <Txt variant="bodyStrong" style={{ flex: 1 }}>
                      {n.title}
                    </Txt>
                    {!n.is_read ? <View style={[styles.unreadDot, { backgroundColor: c }]} /> : null}
                  </Row>
                  <Txt variant="caption" tone="muted">
                    {n.body}
                  </Txt>
                  <Row style={{ justifyContent: 'space-between', marginTop: 2 }}>
                    <Txt variant="caption" tone="faint">
                      {timeAgo(n.created_at)}
                    </Txt>
                    <Txt variant="caption" style={{ color: t.primary, fontWeight: '600' }}>
                      Tap to open →
                    </Txt>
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
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginLeft: 8,
  },
});
