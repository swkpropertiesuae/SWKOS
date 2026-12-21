import { useEffect } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Txt } from '@/components/ui';
import { Brand, radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface UpdateStatus {
  latestBuild: number | null;
  myBuild: number | null;
  needsUpdate?: boolean;
  updateRequired?: boolean;
  forceUpdate?: boolean;
  releaseNotes?: string | null;
  downloadUrl: string | null;
  releasePageUrl: string;
}

/** Ask again at most once an hour while the app stays open; the banner stays until the new build is installed. */
const ALERT_EVERY_MS = 60 * 60 * 1000;
let lastAlertAt = 0;

/**
 * Home-screen update notice for SWK OS Mobile: when a newer build is published, pops an hourly alert
 * and keeps a high-contrast banner on Home directing straight to SWK OS (/get-app, zero GitHub links).
 */
export function AppUpdateBanner() {
  const { data } = useApi<UpdateStatus>('/mobile/update-status', { pollMs: 10 * 60_000 });
  const needsUpdate = Boolean(data?.needsUpdate || data?.updateRequired);
  const url = data?.downloadUrl || data?.releasePageUrl || null;

  useEffect(() => {
    if (!needsUpdate || !data?.latestBuild || !url) return;
    if (Date.now() - lastAlertAt < ALERT_EVERY_MS) return;
    lastAlertAt = Date.now();
    Alert.alert(
      data.forceUpdate ? 'SWK OS Update Required' : 'SWK OS App Update Available',
      `Build ${data.latestBuild} of the SWK OS app is available${data.myBuild ? ` (you have build ${data.myBuild})` : ''}.${data.releaseNotes ? `\n\n${data.releaseNotes}` : ' Install it to stay in sync with the office.'}`,
      [
        ...(data.forceUpdate ? [] : [{ text: 'Later', style: 'cancel' as const }]),
        { text: 'Update now', onPress: () => void Linking.openURL(url) },
      ],
    );
  }, [data, needsUpdate, url]);

  if (!needsUpdate || !url || !data?.latestBuild) return null;
  return (
    <Pressable
      onPress={() => void Linking.openURL(url)}
      accessibilityRole="button"
      accessibilityLabel={`Update SWK OS app to build ${data.latestBuild}`}
      style={({ pressed }) => [styles.banner, pressed && { opacity: 0.9 }]}>
      <View style={styles.iconWrap}>
        <Icon name="warning" size={18} color={Brand.navy} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt variant="label" style={{ color: Brand.goldGleam, letterSpacing: 1 }}>
          {data.forceUpdate ? 'REQUIRED UPDATE' : 'UPDATE AVAILABLE'} · BUILD {data.latestBuild}
        </Txt>
        <Txt variant="bodyStrong" style={{ color: '#ffffff' }} numberOfLines={2}>
          Install SWK OS build {data.latestBuild}
        </Txt>
        <Txt variant="caption" style={{ color: '#d7e7f5' }} numberOfLines={2}>
          {data.myBuild ? `Running build ${data.myBuild}. Tap to download the latest SWK OS release.` : 'Tap to download the latest SWK OS release.'}
        </Txt>
      </View>
      <View style={styles.ctaPill}>
        <Txt variant="caption" style={{ color: Brand.navy, fontWeight: '800' }}>
          Update
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: Brand.teal,
    borderColor: Brand.gold,
    borderWidth: 1.5,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    marginBottom: space.lg,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Brand.goldGleam,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaPill: {
    backgroundColor: Brand.goldGleam,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
});
