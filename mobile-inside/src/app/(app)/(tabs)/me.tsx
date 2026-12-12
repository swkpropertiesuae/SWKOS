import { router } from 'expo-router';
import { Alert, Linking, ScrollView, Switch, View } from 'react-native';

import { Avatar, Card, Header, ListRow, Pill, Screen, SectionTitle, Txt } from '@/components/ui';
import { Icon } from '@/components/icon';
import { getActiveApiBaseUrl } from '@/lib/config';
import { useAuth } from '@/lib/auth';
import { useLiveConnected } from '@/lib/live';
import { space, useTheme } from '@/lib/theme';

export default function Me() {
  const t = useTheme();
  const { boot, signOut, biometricLabel, biometricEnabled, setBiometricEnabled } = useAuth();
  const live = useLiveConnected();
  if (!boot) return null;
  const { user, line } = boot;

  return (
    <Screen>
      <Header title="Me" />
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <View style={{ alignItems: 'center', padding: space.xl, gap: space.sm }}>
          <Avatar name={user.name} size={84} />
          <Txt variant="title">{user.name}</Txt>
          <Txt variant="muted">{user.role}</Txt>
        </View>

        <SectionTitle>My line</SectionTitle>
        <Card style={{ marginHorizontal: space.lg, gap: space.md }}>
          <Row label="Live connection" ok={live} text={live ? 'Connected to SWK OS' : 'Reconnecting…'} />
          <Row label="Cloud PBX" ok={line.pbx_configured && Boolean(line.extension)} text={line.extension ? `Extension ${line.extension.number}` : line.pbx_configured ? 'No extension yet' : 'Not connected'} />
          <Row label="WhatsApp" ok={line.whatsapp_configured} text={line.whatsapp_configured ? 'Connected' : 'Not connected'} />
          <Row label="SMS" ok={line.sms_enabled} text={line.sms_enabled ? 'Available' : 'Not available'} />
        </Card>

        <SectionTitle>Learn</SectionTitle>
        <Card style={{ marginHorizontal: space.lg, padding: 0, overflow: 'hidden' }}>
          <ListRow title="SWK Real Estate Academy" subtitle="Courses, scripts, compliance and the encyclopedia" left={<Icon name="book" size={24} color={t.brand} />} onPress={() => router.push('/academy')} />
        </Card>

        <SectionTitle>Security</SectionTitle>
        <Card style={{ marginHorizontal: space.lg, gap: space.md }}>
          {biometricLabel ? (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Txt variant="label">Lock with {biometricLabel}</Txt>
                <Txt variant="small">Ask for {biometricLabel} when the app opens</Txt>
              </View>
              <Switch value={biometricEnabled} onValueChange={(v) => void setBiometricEnabled(v)} />
            </View>
          ) : (
            <Txt variant="muted">Set up Face ID or fingerprint on this phone to lock SWK Inside.</Txt>
          )}
        </Card>

        <SectionTitle>Account</SectionTitle>
        <Card style={{ marginHorizontal: space.lg, padding: 0, overflow: 'hidden' }}>
          <ListRow title="Open SWK OS" subtitle="CRM, Vault and everything else" left={<Icon name="globe" size={22} color={t.accent} />} onPress={() => void Linking.openURL(getActiveApiBaseUrl())} />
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
      </ScrollView>
    </Screen>
  );
}

function Row({ label, ok, text }: { label: string; ok: boolean; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Txt variant="label" style={{ flex: 1 }}>
        {label}
      </Txt>
      <Pill label={text} tone={ok ? t.success : t.textMuted} />
    </View>
  );
}
