import { Stack } from 'expo-router';
import { useEffect } from 'react';

import { useAuth } from '@/lib/auth';
import { useLive } from '@/lib/live';
import { registerForPush, setBadge } from '@/lib/push';
import { useTheme } from '@/lib/theme';

export default function AppLayout() {
  const t = useTheme();
  const { boot, refreshBoot } = useAuth();

  useEffect(() => {
    void registerForPush();
  }, []);

  useEffect(() => {
    void setBadge((boot?.counts.chat_unread ?? 0) + (boot?.counts.follow_ups_due ?? 0));
  }, [boot?.counts.chat_unread, boot?.counts.follow_ups_due]);

  // Counts on the tab bar follow every live event (debounced through refreshBoot's own request).
  useLive((e) => {
    if (e.event === 'chat' && (e.data?.type === 'message' || e.data?.type === 'receipt' || e.data?.type === 'thread')) void refreshBoot().catch(() => {});
    if (e.event === 'inside' || e.event === 'pbx') void refreshBoot().catch(() => {});
  });

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }} />;
}
