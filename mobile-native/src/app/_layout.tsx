import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { ForcePasswordResetScreen } from '@/components/force-password-reset';
import { GuideLayer } from '@/components/guide-sheet';
import { LivePopup } from '@/components/live-popup';
import { LockScreen, PrivacyCover } from '@/components/lock-screen';
import { api } from '@/lib/api';
import { AuthProvider, useAuth } from '@/lib/auth';
import { CALL_ANSWER, CALL_DECLINE, CHAT_READ, CHAT_REPLY, isActiveThread } from '@/lib/chat-notify'; // also registers the chat reply task
import '@/lib/geofence'; // registers the background geofence task before the OS can fire it
import { resumeFieldTracking, stopFieldTracking } from '@/lib/field-tracking'; // also registers the background field-duty location task before the OS can fire it
import '@/lib/calls/globals'; // LiveKit WebRTC globals + system call UI listeners, before anything rings
import { takePendingAnswer, unregisterVoipToken, useVoipTokenSync } from '@/lib/calls/native-ring';
import { openIncomingCall, useIncomingCalls } from '@/lib/incoming-calls';
import { onChange, startChanges, startLive, stopChanges, stopLive, useLive } from '@/lib/live';
import {
  mapWebHrefToNativeRoute,
  registerDeviceForPushNotifications,
  syncLiveNotificationsAndBadge,
  unregisterDevicePushToken,
} from '@/lib/notifications-engine';
import { OwnerConfigProvider } from '@/lib/owner-config';
import { FONT_FILES, useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Notifications are native-only; the web build is a UI preview.
const useLastNotificationResponse = Platform.OS === 'web' ? () => null : Notifications.useLastNotificationResponse;
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      // No banner or sound for messages in the chat already on screen, or for a call (the call screen rings).
      const inOpenChat = isActiveThread(n.request.content.data?.channel) || n.request.content.data?.type === 'call';
      // An alert opens as a pop-up in the middle of the screen (LivePopup), so it needs no second banner.
      const alert = !inOpenChat && !n.request.content.data?.channel;
      if (alert) void syncLiveNotificationsAndBadge();
      return {
        shouldShowBanner: !inOpenChat && !alert,
        shouldShowList: !inOpenChat,
        shouldPlaySound: !inOpenChat,
        shouldSetBadge: true,
      };
    },
  });
}

function Gate() {
  const { status, locked, user } = useAuth();
  const t = useTheme();
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  const fontsReady = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    if (status !== 'loading' && fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [status, fontsReady]);

  // Register Expo Push token, native channels & interactive categories on sign-in, and keep badge + instant local push live
  useEffect(() => {
    if (status === 'loading') return;
    if (status !== 'signedIn') {
      void unregisterDevicePushToken();
      void unregisterVoipToken();
      void stopFieldTracking();
      stopLive();
      stopChanges();
      return;
    }
    void registerDeviceForPushNotifications();
    void startLive();
    startChanges();
    void syncLiveNotificationsAndBadge(user?.id);
    void resumeFieldTracking(user?.id);

    // Battery saver: poll badge/notifications every 60s ONLY while foregrounded; push handles background wakeups.
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void syncLiveNotificationsAndBadge(user?.id);
      }
    }, 60_000);

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void startLive();
        startChanges();
        void syncLiveNotificationsAndBadge(user?.id);
        void resumeFieldTracking(user?.id);
      } else if (nextState === 'background') {
        stopLive();
        stopChanges();
      }
    });

    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [status, user?.id]);

  // Anything saved anywhere may have raised an alert for this person.
  useEffect(() => (status === 'signedIn' ? onChange(() => void syncLiveNotificationsAndBadge(user?.id)) : undefined), [status, user?.id]);

  // Instant heads-up native push banner whenever live events deliver a new Inside chat message.
  useLive((e) => {
    if (status === 'signedIn' && e.event === 'chat') {
      void syncLiveNotificationsAndBadge(user?.id);
    }
  });

  // Handle taps & interactive notification action buttons (Open Case Desk, Review Approval, Scan QR, Mark Read)
  useIncomingCalls(status === 'signedIn' && !locked, user?.id);
  useVoipTokenSync(status === 'signedIn');
  useEffect(() => {
    if (status !== 'signedIn' || locked) return;
    const answered = takePendingAnswer();
    if (answered) openIncomingCall(answered, true);
  }, [status, locked]);
  const lastResponse = useLastNotificationResponse();
  const handledResponse = useRef<string | null>(null);
  useEffect(() => {
    if (!lastResponse || status !== 'signedIn' || locked) return;
    const actionId = lastResponse.actionIdentifier;
    const responseKey = `${lastResponse.notification.request.identifier}:${actionId}`;
    if (handledResponse.current === responseKey) return; // unlocking re-runs this effect
    handledResponse.current = responseKey;
    if (actionId === CHAT_REPLY || actionId === CHAT_READ || actionId === CALL_DECLINE) return; // handled in chat-notify without opening the app
    const callId = lastResponse.notification.request.content.data?.callId;
    if (lastResponse.notification.request.content.data?.type === 'call' && typeof callId === 'string') {
      openIncomingCall(callId, actionId === CALL_ANSWER);
      return;
    }
    if (actionId === 'MARK_READ') {
      void api('/notifications', { body: {} }).catch(() => {});
      if (Platform.OS !== 'web') void Notifications.setBadgeCountAsync(0).catch(() => {});
      return;
    }
    if (actionId === 'OPEN_CHECKIN') {
      router.push('/check-in' as never);
      return;
    }
    if (actionId === 'OPEN_APPROVALS') {
      router.push((user?.isOwner ? '/approvals' : '/notifications') as never);
      return;
    }
    const rawUrl = lastResponse.notification.request.content.data?.url;
    if (typeof rawUrl === 'string') {
      const target = mapWebHrefToNativeRoute(rawUrl, { isOwner: !!user?.isOwner });
      router.push(target as never);
    }
  }, [lastResponse, status, locked, user?.isOwner]);

  if (status === 'loading' || !fontsReady) return null;

  const base = t.scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, background: t.bg, card: t.surface, text: t.text, border: t.border, primary: t.primary },
  };

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={status === 'signedIn'}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={status !== 'signedIn'}>
          <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
      {status === 'signedIn' && !locked && user?.mustChangePassword ? <ForcePasswordResetScreen /> : null}
      {status === 'signedIn' && !locked ? <LivePopup isOwner={!!user?.isOwner} /> : null}
      {status === 'signedIn' && !locked ? <GuideLayer /> : null}
      {status === 'signedIn' && locked ? <LockScreen /> : null}
      {status === 'signedIn' && Platform.OS !== 'web' ? <PrivacyCover /> : null}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <KeyboardProvider>
      <AuthProvider>
        <OwnerConfigProvider>
          <Gate />
        </OwnerConfigProvider>
      </AuthProvider>
    </KeyboardProvider>
  );
}
