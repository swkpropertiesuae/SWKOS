import * as Notifications from 'expo-notifications';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, RefreshControl, View } from 'react-native';

import type { IconName } from '@/components/icon';
import { Button, Card, Chip, EmptyState, ErrorBanner, IconBubble, Row, success, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import {
  registerDeviceForPushNotifications,
  sendInstantTestNotification,
} from '@/lib/notifications-engine';
import { space, useTheme, type Theme } from '@/lib/theme';
import { openAlert } from '@/lib/os-nav';
import type { NotificationItem } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type FilterTab = 'all' | 'unread' | 'urgent';

const isUrgent = (n: NotificationItem) => n.severity === 'critical' || n.severity === 'warning';

function alertLook(n: NotificationItem, t: Theme): { icon: IconName; color: string } {
  if (n.severity === 'info') return { icon: 'bell', color: t.primary };
  return { icon: 'warning', color: n.severity === 'critical' ? t.danger : t.warning };
}

export default function NotificationsScreen() {
  const t = useTheme();
  const { user } = useAuth();
  const { data, error, refreshing, refresh, reload, mutate } = useApi<{ notifications: NotificationItem[] }>('/notifications');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [pushGranted, setPushGranted] = useState<boolean | null>(null);
  const [testBusy, setTestBusy] = useState(false);

  useEffect(() => {
    void registerDeviceForPushNotifications().then((res) => setPushGranted(res.granted));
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
    openAlert(n.href, !!user?.isOwner);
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
          <Card style={{ gap: space.sm }}>
            <Row>
              <IconBubble name={pushGranted === false ? 'bellOff' : 'bell'} color={pushGranted === false ? t.warning : t.primary} size={42} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{pushGranted === false ? 'Alerts are off on this phone' : pushGranted ? 'Alerts are on' : 'Checking this phone'}</Txt>
                <Txt variant="caption" tone="muted">
                  {pushGranted === false ? 'Turn on notifications for SWK OS in the phone settings, so you hear new enquiries and calls.' : 'New enquiries, approvals, tasks and calls arrive with sound.'}
                </Txt>
              </View>
            </Row>
            <Row style={{ flexWrap: 'wrap' }}>
              <Button small kind="secondary" title={testBusy ? 'Sending' : 'Send a test'} onPress={() => void triggerTestPush()} />
              {unreadCount > 0 ? <Button small kind="secondary" title="Mark all as read" onPress={() => void markAllRead()} /> : null}
            </Row>
          </Card>

          <Row style={{ gap: 6, flexWrap: 'wrap' }}>
            <Chip label="All" count={items.length} selected={filter === 'all'} onPress={() => setFilter('all')} />
            <Chip label="New" count={unreadCount} selected={filter === 'unread'} onPress={() => setFilter('unread')} />
            <Chip label="Important" count={urgentCount} selected={filter === 'urgent'} onPress={() => setFilter('urgent')} />
          </Row>

          {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="bell" title="Nothing new" /> : undefined}
      renderItem={({ item: n }) => {
        const look = alertLook(n, t);
        return (
          <Card onPress={() => void markOneRead(n)}>
            <Row style={{ alignItems: 'flex-start' }}>
              <IconBubble name={look.icon} color={look.color} size={40} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Row style={{ alignItems: 'flex-start' }}>
                  <Txt variant={n.is_read ? 'field' : 'bodyStrong'} style={{ flex: 1 }}>
                    {n.title}
                  </Txt>
                  {n.is_read ? null : <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: look.color }} />}
                </Row>
                {n.body ? <Txt variant="caption">{n.body}</Txt> : null}
                <Txt variant="caption" tone="muted">
                  {timeAgo(n.created_at)}
                </Txt>
              </View>
            </Row>
          </Card>
        );
      }}
    />
  );
}
