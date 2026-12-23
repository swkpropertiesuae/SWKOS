import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { COMPANY, getActiveApiBaseUrl } from '@/lib/config';
import { humanize } from '@/lib/format';
import { officeRemindersOn, startOfficeReminders, stopOfficeReminders, type AttendanceToday } from '@/lib/geofence';
import { openOsPage } from '@/lib/os-nav';
import { Brand, fontFor, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { Icon } from './icon';
import { Avatar, Card, Divider, IconBubble, ListRow, Row, ScreenHeader, SectionHeader, Txt } from './ui';

export function ProfileView({ showHeader }: { showHeader: boolean }) {
  const t = useTheme();
  const { user, signOut, biometricLabel, biometricEnabled, setBiometricEnabled } = useAuth();
  const [bioBusy, setBioBusy] = useState(false);
  const office = useApi<AttendanceToday>('/attendance/checkin').data?.branch;
  const [reminders, setReminders] = useState(false);
  useEffect(() => {
    void officeRemindersOn().then(setReminders);
  }, []);

  const toggleReminders = async (on: boolean) => {
    if (!on) {
      await stopOfficeReminders();
      return setReminders(false);
    }
    if (!office) return Alert.alert('Office location unavailable', 'Try again when you are online.');
    const r = await startOfficeReminders(office);
    if (!r.ok) return Alert.alert('Arrival reminders', r.reason);
    setReminders(true);
  };

  const toggleBio = (on: boolean) => {
    if (on) return router.push('/bio-setup');
    setBioBusy(true);
    void setBiometricEnabled(false).finally(() => setBioBusy(false));
  };

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'You will need your password to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: 130 }}>
      {showHeader ? <ScreenHeader subtitle="SWK Corporate Profile" title="Me" /> : null}
      <View style={{ paddingHorizontal: space.xl, paddingTop: showHeader ? 0 : space.lg }}>
        <LinearGradient
          colors={[Brand.mistStart, Brand.mistMid, '#FFFFFF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}>
          <Row style={{ alignItems: 'center' }}>
            <View style={styles.avatarRing}>
              <Avatar name={user?.name} initials={user?.initials} url={user?.avatarUrl} size={62} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Row style={{ gap: 5, alignItems: 'center' }}>
                <Txt variant="h2" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {user?.name}
                </Txt>
                <Icon name="checkCircle" size={16} color={Brand.teal} />
              </Row>
              <Txt tone="muted" numberOfLines={1}>
                {user?.designation}
              </Txt>
            </View>
          </Row>

          <View style={styles.pillRow}>
            {user?.empCode ? (
              <View style={styles.softPill}>
                <Txt style={styles.softPillText}>{user.empCode}</Txt>
              </View>
            ) : null}
            <View style={styles.softPill}>
              <Txt style={styles.softPillText}>{humanize(user?.role ?? 'Staff')}</Txt>
            </View>
            <View style={styles.softPill}>
              <Txt style={styles.softPillText}>{office?.name ?? 'Al Saqr Tower HQ'}</Txt>
            </View>
          </View>
        </LinearGradient>

        <SectionHeader title="My day" />
        <Card padded={false}>
          <ListRow
            left={<IconBubble name="doc" color={Brand.teal} />}
            title="My Documents & Uploads"
            subtitle="View OS documents assigned to you & upload files"
            onPress={() => router.push('/documents')}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="video" color="#E1306C" />}
            title="Social Media Studio"
            subtitle="Upload videos, get edited files & daily updates"
            onPress={() => router.push('/social-media')}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="download" color={t.brand} />}
            title="Latest App Downloads"
            subtitle="Current latest SWK OS & SWK Inside APKs"
            onPress={() => router.push('/apps')}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="bolt" color={t.brand} />}
            title="Utilities"
            subtitle="Calculators, scan, letters, field duty, reports"
            onPress={() => router.push('/utilities')}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="qr" color={t.brand} />}
            title="Office check-in"
            subtitle="Scan the reception QR"
            onPress={() => router.push('/check-in')}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="note" color={t.accent} />}
            title="Detailed Daily Report"
            subtitle="Required before office check-out"
            onPress={() => router.push('/daily-report')}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="calculator" color={t.info} />}
            title="Quick quote"
            subtitle="EMI, LTV, DBR & cash to close"
            onPress={() => router.push('/calculator')}
          />
          <Divider inset={64} />
          <ListRow left={<IconBubble name="bell" color={t.warning} />} title="Notifications" onPress={() => router.push('/notifications')} />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="pin" color={t.info} />}
            title="Office arrival reminders"
            subtitle={`Geofence alert when you reach or leave ${office?.name ?? 'the office'}`}
            right={
              <Switch
                value={reminders}
                onValueChange={(v) => void toggleReminders(v)}
                trackColor={{ false: t.border, true: Brand.teal }}
                thumbColor="#ffffff"
              />
            }
            chevron={false}
          />
        </Card>

        <SectionHeader title="Security" />
        <Card padded={false}>
          {biometricLabel ? (
            <ListRow
              left={<IconBubble name="faceid" color={t.success} />}
              title={`Unlock with ${biometricLabel}`}
              subtitle="Locks after 5 minutes away. Required for owner approvals."
              right={
                <Switch
                  value={biometricEnabled}
                  disabled={bioBusy}
                  onValueChange={toggleBio}
                  trackColor={{ false: t.border, true: Brand.teal }}
                  thumbColor="#ffffff"
                />
              }
              chevron={false}
            />
          ) : (
            <ListRow
              left={<IconBubble name="lock" color={t.textMuted} />}
              title="Biometrics unavailable"
              subtitle="Set up Face ID or fingerprint in device settings."
              chevron={false}
            />
          )}
        </Card>

        <SectionHeader title="SWK office" />
        <Card padded={false}>
          <ListRow
            left={<IconBubble name="call" color={t.brand} />}
            title={COMPANY.phone}
            subtitle={COMPANY.hours}
            onPress={() => void Linking.openURL(COMPANY.phoneHref).catch(() => {})}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="chat" color={t.success} />}
            title="WhatsApp office"
            onPress={() => void Linking.openURL(`https://wa.me/${COMPANY.whatsapp}`).catch(() => {})}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="mail" color={t.info} />}
            title={COMPANY.supportEmail}
            onPress={() => void Linking.openURL(`mailto:${COMPANY.supportEmail}`).catch(() => {})}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="globe" color={t.accent} />}
            title="Open full SWK OS"
            subtitle="Reports, HR, finance and studio"
            onPress={() => void Linking.openURL(`${getActiveApiBaseUrl()}/home`).catch(() => {})}
          />
          <Divider inset={64} />
          <ListRow
            left={<IconBubble name="shield" color={t.info} />}
            title="Legal"
            subtitle="Licence, privacy policy, open-source notices"
            onPress={() => void openOsPage('/legal')}
          />
        </Card>

        <Card padded={false} style={{ marginTop: space.xxl }}>
          <ListRow left={<IconBubble name="logout" color={t.danger} />} title="Sign out" onPress={confirmSignOut} chevron={false} />
        </Card>

        <Txt variant="caption" tone="faint" style={{ textAlign: 'center', marginTop: space.xl }}>
          {COMPANY.legalName} · {COMPANY.licence}
          {'\n'}
          {COMPANY.address}
          {'\n'}v{Constants.expoConfig?.version}
        </Txt>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    padding: 18,
    shadowColor: Brand.teal,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  avatarRing: {
    padding: 2,
    borderRadius: 34,
    borderWidth: 1.5,
    borderColor: Brand.emeraldBright,
    backgroundColor: '#FFFFFF',
  },
  pillRow: {
    marginTop: 14,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  softPill: {
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: Brand.cardBorder,
  },
  softPillText: {
    fontFamily: fontFor(600),
    fontSize: 12,
    color: '#0B5C8A',
  },
});
