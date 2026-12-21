import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, RefreshControl, ScrollView, View } from 'react-native';

import { Button, Card, ErrorNote, Header, Pill, Screen, Txt } from '@/components/ui';
import { getActiveApiBaseUrl } from '@/lib/config';
import { space, useTheme } from '@/lib/theme';

interface SwkReleaseManifest {
  available?: boolean;
  tag?: string;
  title?: string;
  version?: string;
  buildNumber?: number | null;
  published_at?: string | null;
  assets?: {
    androidApk?: {
      url?: string;
      size?: number;
      name?: string;
    } | null;
  };
}

function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return 'Signed Release APK';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso?: string | null): string {
  if (!iso) return 'Current Production Build';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function currentBuildNumber(): number {
  const cfg = Constants.expoConfig;
  const raw = Platform.OS === 'ios' ? cfg?.ios?.buildNumber : cfg?.android?.versionCode;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

export default function LatestAppsScreen() {
  const t = useTheme();
  const [insideRel, setInsideRel] = useState<SwkReleaseManifest | null>(null);
  const [osRel, setOsRel] = useState<SwkReleaseManifest | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setErr(null);
    const base = getActiveApiBaseUrl().replace(/\/$/, '');
    try {
      const [r1, r2] = await Promise.all([
        fetch(`${base}/api/public/app/inside-release.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
        fetch(`${base}/api/public/app/mobile-release.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      ]);
      if (r1) setInsideRel(r1 as SwkReleaseManifest);
      if (r2) setOsRel(r2 as SwkReleaseManifest);
    } catch (e) {
      setErr((e as Error).message || 'Could not load latest releases.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const base = getActiveApiBaseUrl().replace(/\/$/, '');
    void Promise.all([
      fetch(`${base}/api/public/app/inside-release.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch(`${base}/api/public/app/mobile-release.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([r1, r2]) => {
        if (!alive) return;
        if (r1) setInsideRel(r1 as SwkReleaseManifest);
        if (r2) setOsRel(r2 as SwkReleaseManifest);
      })
      .catch((e) => {
        if (alive) setErr((e as Error).message || 'Could not load latest releases.');
      });
    return () => {
      alive = false;
    };
  }, []);

  const myBuild = currentBuildNumber();
  const myVersion = String(Constants.expoConfig?.version ?? '1.0.0');
  const baseUrl = getActiveApiBaseUrl().replace(/\/$/, '');

  const renderCard = (
    title: string,
    subtitle: string,
    manifest: SwkReleaseManifest | null,
    fallbackVersion: string,
    fallbackBuild: number,
    fallbackPath: string,
    isCurrent: boolean,
  ) => {
    const version = manifest?.version ?? fallbackVersion;
    const build = manifest?.buildNumber ?? fallbackBuild;
    const relUrl = manifest?.assets?.androidApk?.url || fallbackPath;
    const apkUrl = relUrl.startsWith('http') ? relUrl : `${baseUrl}${relUrl.startsWith('/') ? '' : '/'}${relUrl}`;
    const hasUpdate = isCurrent && typeof build === 'number' && build > myBuild;

    return (
      <Card style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt variant="heading">{title}</Txt>
            <Txt variant="small" style={{ marginTop: 2 }}>
              {subtitle}
            </Txt>
          </View>
          <Pill
            label={isCurrent ? (hasUpdate ? 'Update Available' : 'Up to date ✓') : 'Latest Build'}
            tone={isCurrent ? (hasUpdate ? t.warning : t.success) : t.brand}
          />
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Pill label={`v${version} · Build ${build}`} tone={t.brand} />
          <Pill label={formatSize(manifest?.assets?.androidApk?.size)} tone={t.textMuted} />
          <Pill label={formatDate(manifest?.published_at)} tone={t.textMuted} />
        </View>

        <Button
          label={`Download Latest APK (v${version})`}
          icon="download"
          tone={isCurrent ? 'primary' : 'secondary'}
          onPress={() => void Linking.openURL(apkUrl).catch(() => {})}
        />
      </Card>
    );
  };

  return (
    <Screen>
      <Header title="Latest App Downloads" subtitle="Current signed releases" onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={t.brand} />}
      >
        {err ? <ErrorNote text={err} onRetry={() => void load(true)} /> : null}

        <Card style={{ gap: 4 }}>
          <Txt variant="caption" color={t.brand}>
            CURRENT PRODUCTION BUILDS
          </Txt>
          <Txt variant="label">
            Installed: SWK Inside v{myVersion} (build {myBuild})
          </Txt>
          <Txt variant="small">
            Only the single current signed release APK is published per app directly from SWK Properties OS.
          </Txt>
        </Card>

        {renderCard(
          'SWK Inside',
          'Team Chat, WhatsApp, LiveKit HD Calls, Office PBX, Leads & Sales Desk',
          insideRel,
          myVersion,
          myBuild,
          '/api/public/app/inside-android.apk',
          true,
        )}

        {renderCard(
          'SWK OS',
          'Full Dubai Real Estate Brokerage OS, 12-Stage Deals Board, Daily Reports & Approvals',
          osRel,
          '4.1.0',
          1,
          '/api/public/app/android.apk',
          false,
        )}
      </ScrollView>
    </Screen>
  );
}
