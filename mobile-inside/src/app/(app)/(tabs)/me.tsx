import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Linking, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SwkLive } from '../../../../modules/swk-live';
import { Icon } from '@/components/icon';
import { Avatar, Card, ListRow, Pill, Screen, SectionTitle, Txt } from '@/components/ui';
import { UpdateBanner } from '@/components/update-notice';
import { useAuth } from '@/lib/auth';
import { getActiveApiBaseUrl } from '@/lib/config';
import { useLiveConnected } from '@/lib/live';
import { deliveryHealth, registerForPush, type DeliveryHealth } from '@/lib/push';
import { Brand, space, useTheme } from '@/lib/theme';

/** "Version 1.2.1 (build 4)": lets staff and the office see at a glance which SWK Inside a phone runs. */
function appVersionText(): string {
  const cfg = Constants.expoConfig;
  const version = cfg?.version ?? '';
  const build = Platform.OS === 'ios' ? cfg?.ios?.buildNumber : cfg?.android?.versionCode;
  return `Version ${version || '–'}${build ? ` (build ${build})` : ''}`;
}

export default function Me() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { boot, signOut, biometricLabel, biometricEnabled, setBiometricEnabled } = useAuth();
  const live = useLiveConnected();
  if (!boot) return null;
  const { user, line } = boot;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: 116 }}>
        <LinearGradient
          colors={['#DCEAF8', '#EDF4FB', '#EEF2F7']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            paddingTop: insets.top + 18,
            paddingBottom: 24,
            paddingHorizontal: 18,
            alignItems: 'center',
            gap: 10,
          }}
        >
          <View
            style={{
              width: 92,
              height: 92,
              borderRadius: 46,
              borderWidth: 2.5,
              borderColor: Brand.gold,
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: Brand.midnight,
              shadowOpacity: 0.1,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 6 },
              elevation: 4,
            }}
          >
            <Avatar name={user.name} size={80} online={live} tone={Brand.midnight} />
          </View>
          <Txt variant="title" style={{ textAlign: 'center' }}>
            {user.name}
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
            <Pill label={user.role} tone={t.brand} />
            <Pill label={live ? 'Live SSE Active' : 'Reconnecting…'} tone={live ? t.success : t.warning} />
          </View>
        </LinearGradient>

        <UpdateBanner />

        <SectionTitle>My line &amp; live status</SectionTitle>
        <Card style={{ marginHorizontal: 18, borderRadius: 24, gap: space.md }}>
          <Row label="Live connection" ok={live} text={live ? 'Connected to SWK OS' : 'Reconnecting…'} />
          <Row
            label="Cloud PBX"
            ok={line.pbx_configured && Boolean(line.extension)}
            text={line.extension ? `Extension ${line.extension.number}` : line.pbx_configured ? 'No extension yet' : 'Not connected'}
          />
          <Row label="WhatsApp" ok={line.whatsapp_configured} text={line.whatsapp_configured ? 'Connected' : 'Not connected'} />
          <Row label="SMS" ok={line.sms_enabled} text={line.sms_enabled ? 'Available' : 'Not available'} />
        </Card>

        {Platform.OS === 'android' && SwkLive.available ? <InstantAlerts userId={user.id} /> : null}

        <SectionTitle>Learn &amp; Apps</SectionTitle>
        <Card style={{ marginHorizontal: 18, borderRadius: 24, padding: 0, overflow: 'hidden' }}>
          <ListRow
            title="Latest App Downloads"
            subtitle="Current latest SWK Inside & SWK OS signed APKs"
            left={<Icon name="download" size={24} color={t.brand} />}
            onPress={() => router.push('/apps')}
          />
          <ListRow
            title="SWK Real Estate Academy"
            subtitle="Courses, scripts, compliance and the Dubai property encyclopedia"
            left={<Icon name="book" size={24} color={t.brand} />}
            onPress={() => router.push('/academy')}
          />
        </Card>

        <SectionTitle>Security</SectionTitle>
        <Card style={{ marginHorizontal: 18, borderRadius: 24, gap: space.md }}>
          {biometricLabel ? (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Txt variant="label">Lock with {biometricLabel}</Txt>
                <Txt variant="small">Ask for {biometricLabel} when the app opens</Txt>
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={(v) => void setBiometricEnabled(v)}
                trackColor={{ false: t.border, true: t.brand }}
                thumbColor="#ffffff"
              />
            </View>
          ) : (
            <Txt variant="muted">Set up Face ID or fingerprint on this phone to lock SWK Inside.</Txt>
          )}
        </Card>

        <SectionTitle>Account</SectionTitle>
        <Card style={{ marginHorizontal: 18, borderRadius: 24, padding: 0, overflow: 'hidden' }}>
          <ListRow
            title="Open SWK OS"
            subtitle="CRM, Deals Board, Vault and executive suite"
            left={<Icon name="globe" size={22} color={t.brand} />}
            onPress={() => void Linking.openURL(getActiveApiBaseUrl()).catch(() => {})}
          />
          <ListRow
            title="Privacy policy"
            subtitle="SWK Properties L.L.C. (ORN 51517)"
            left={<Icon name="shield" size={22} color={Brand.gold} />}
            onPress={() => void Linking.openURL(`${getActiveApiBaseUrl()}/privacy`).catch(() => {})}
          />
          <ListRow
            title="Licence and open-source notices"
            subtitle="Opens in SWK OS; sign in there"
            left={<Icon name="shield" size={22} color={t.brand} />}
            onPress={() => void Linking.openURL(`${getActiveApiBaseUrl()}/legal`).catch(() => {})}
          />
          <ListRow
            title="Sign out"
            left={<Icon name="logout" size={22} color={t.danger} />}
            onPress={() =>
              Alert.alert('Sign out of SWK Inside?', undefined, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
              ])
            }
          />
        </Card>
        <Txt variant="small" style={{ textAlign: 'center', marginTop: space.xl }}>
          SWK Inside · {user.email}
        </Txt>
        <Txt variant="small" style={{ textAlign: 'center', marginTop: space.xs }}>
          {appVersionText()}
        </Txt>
      </ScrollView>
    </Screen>
  );
}

/** The three phone settings that make calls ring and messages arrive when the app is closed, each with one fix button. */
function InstantAlerts({ userId }: { userId: number }) {
  const [h, setH] = useState<DeliveryHealth | null>(null);
  const check = useCallback(() => {
    void deliveryHealth().then(setH);
  }, []);
  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, [check]);
  if (!h) return null;
  return (
    <>
      <SectionTitle>Instant alerts</SectionTitle>
      <Card style={{ marginHorizontal: 18, borderRadius: 24, gap: space.md }}>
        <FixRow
          label="Notifications"
          ok={h.notifications}
          okText="On"
          fixText="Turn on"
          onFix={() =>
            void registerForPush(userId).then((allowed) => {
              if (!allowed) SwkLive.openNotificationSettings();
              check();
            })
          }
        />
        <FixRow
          label="Works when app is closed"
          ok={h.background && h.liveRunning}
          okText="Yes"
          fixText="Allow"
          onFix={() => (h.liveRunning ? SwkLive.openBatterySettings() : void registerForPush(userId).then(check))}
        />
        <FixRow
          label="Full-screen calls"
          ok={h.fullScreenCalls}
          okText="On"
          fixText="Allow"
          onFix={() => SwkLive.openFullScreenSettings()}
        />
        <Txt variant="small">
          With all three on, team calls ring like a normal phone call and messages arrive instantly, even when SWK Inside is closed.
        </Txt>
      </Card>
    </>
  );
}

function FixRow({ label, ok, okText, fixText, onFix }: { label: string; ok: boolean; okText: string; fixText: string; onFix: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Txt variant="label" style={{ flex: 1 }}>
        {label}
      </Txt>
      {ok ? (
        <Pill label={okText} tone={t.success} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${fixText}: ${label}`}
          onPress={onFix}
          hitSlop={8}
          style={({ pressed }) => ({
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 999,
            backgroundColor: pressed ? Brand.emeraldDeep : t.brand,
          })}
        >
          <Txt variant="label" color={t.onBrand}>
            {fixText}
          </Txt>
        </Pressable>
      )}
    </View>
  );
}

function Row({ label, ok, text }: { label: string; ok: boolean; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Txt variant="label" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
        {label}
      </Txt>
      <Pill label={text} tone={ok ? t.success : t.textMuted} />
    </View>
  );
}
