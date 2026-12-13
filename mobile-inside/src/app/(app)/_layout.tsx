import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Platform, View } from 'react-native';

import { SwkLive } from '../../../modules/swk-live';
import { Button, Sheet, Txt } from '@/components/ui';
import { UpdatePrompt } from '@/components/update-notice';
import { useAuth } from '@/lib/auth';
import { useIncomingCalls } from '@/lib/incoming-calls';
import { useLive } from '@/lib/live';
import { registerForPush, setBadge } from '@/lib/push';
import { secure } from '@/lib/secure';
import { space, useTheme } from '@/lib/theme';

const K_ASKED = 'swk.inside.instantAlertsAsked';

/**
 * Asks once, in plain words, for the two phone settings that make calls ring and messages arrive instantly when the
 * app is closed: no battery limits, and full-screen calls on the lock screen. Both can be changed later under You.
 */
function InstantAlertsSheet() {
  const t = useTheme();
  const [show, setShow] = useState(false);
  const [battery, setBattery] = useState(true);
  const [fullScreen, setFullScreen] = useState(true);

  useEffect(() => {
    if (Platform.OS !== 'android' || !SwkLive.available) return;
    const check = () => {
      setBattery(SwkLive.batteryUnrestricted());
      setFullScreen(SwkLive.canUseFullScreen());
    };
    check();
    void secure.get(K_ASKED).then((asked) => {
      if (!asked && (!SwkLive.batteryUnrestricted() || !SwkLive.canUseFullScreen())) setShow(true);
    });
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);

  const close = () => {
    setShow(false);
    void secure.set(K_ASKED, '1').catch(() => {});
  };

  // Closes by itself once both settings are on.
  return (
    <Sheet visible={show && (!battery || !fullScreen)} onClose={close} title="Get every call and message instantly">
      <View style={{ gap: space.md }}>
        <Txt variant="muted">SWK Inside stays connected, so your phone rings for team calls and shows new messages even when the app is closed.</Txt>
        {!battery ? (
          <View style={{ gap: space.sm }}>
            <Txt variant="label">1. Let SWK Inside run in the background</Txt>
            <Txt variant="small">Tap below, then choose “Allow” (on some phones: SWK Inside → Unrestricted). It keeps one light connection open.</Txt>
            <Button label="Allow background" icon="bolt" onPress={() => SwkLive.openBatterySettings()} />
          </View>
        ) : null}
        {!fullScreen ? (
          <View style={{ gap: space.sm }}>
            <Txt variant="label">{battery ? '1.' : '2.'} Show calls on the lock screen</Txt>
            <Txt variant="small">Tap below and switch on SWK Inside, so incoming calls fill the screen like a normal phone call.</Txt>
            <Button label="Allow full-screen calls" icon="call" onPress={() => SwkLive.openFullScreenSettings()} />
          </View>
        ) : null}
        <Button label="Not now" tone="secondary" onPress={close} />
        <Txt variant="small" style={{ textAlign: 'center', color: t.textFaint }}>
          You can change this any time under You → Instant alerts.
        </Txt>
      </View>
    </Sheet>
  );
}

export default function AppLayout() {
  const t = useTheme();
  const { boot, refreshBoot } = useAuth();
  const userId = boot?.user.id;

  // Notifications, the phone's push token and the always-on connection, once per signed-in user.
  useEffect(() => {
    if (userId) void registerForPush(userId);
  }, [userId]);

  useIncomingCalls(Boolean(userId));

  useEffect(() => {
    void setBadge((boot?.counts.chat_unread ?? 0) + (boot?.counts.follow_ups_due ?? 0));
  }, [boot?.counts.chat_unread, boot?.counts.follow_ups_due]);

  // Counts on the tab bar follow every live event (debounced through refreshBoot's own request).
  useLive((e) => {
    if (e.event === 'chat' && (e.data?.type === 'message' || e.data?.type === 'receipt' || e.data?.type === 'thread')) void refreshBoot().catch(() => {});
    if (e.event === 'inside' || e.event === 'pbx') void refreshBoot().catch(() => {});
  });

  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
        <Stack.Screen name="call/[id]" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack>
      <InstantAlertsSheet />
      <UpdatePrompt />
    </>
  );
}
