import Constants from 'expo-constants';
import { useCallback, useEffect, useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';

import { Badge, Button, Card, ErrorBanner, Row, Txt } from '@/components/ui';
import { getAppBuildNumber } from '@/lib/api';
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

export default function LatestAppsScreen() {
  const t = useTheme();
  const [osRel, setOsRel] = useState<SwkReleaseManifest | null>(null);
  const [insideRel, setInsideRel] = useState<SwkReleaseManifest | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setErr(null);
    const base = getActiveApiBaseUrl().replace(/\/$/, '');
    try {
      const [r1, r2] = await Promise.all([
        fetch(`${base}/api/public/app/mobile-release.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
        fetch(`${base}/api/public/app/inside-release.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      ]);
      if (r1) setOsRel(r1 as SwkReleaseManifest);
      if (r2) setInsideRel(r2 as SwkReleaseManifest);
    } catch (e) {
      setErr((e as Error).message || 'Could not check latest app releases.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const base = getActiveApiBaseUrl().replace(/\/$/, '');
    void Promise.all([
      fetch(`${base}/api/public/app/mobile-release.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch(`${base}/api/public/app/inside-release.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([r1, r2]) => {
        if (!alive) return;
        if (r1) setOsRel(r1 as SwkReleaseManifest);
        if (r2) setInsideRel(r2 as SwkReleaseManifest);
      })
      .catch((e) => {
        if (alive) setErr((e as Error).message || 'Could not check latest app releases.');
      });
    return () => {
      alive = false;
    };
  }, []);

  const currentBuild = getAppBuildNumber() ?? 1;
  const currentVersion = String(Constants.expoConfig?.version ?? '1.0.0');
  const baseUrl = getActiveApiBaseUrl().replace(/\/$/, '');

  const renderAppCard = (
    title: string,
    subtitle: string,
    manifest: SwkReleaseManifest | null,
    fallbackVersion: string,
    fallbackBuild: number,
    fallbackPath: string,
    isCurrentApp: boolean,
  ) => {
    const version = manifest?.version ?? fallbackVersion;
    const build = manifest?.buildNumber ?? fallbackBuild;
    const published = manifest?.published_at ?? null;
    const relUrl = manifest?.assets?.androidApk?.url || fallbackPath;
    const apkUrl = relUrl.startsWith('http') ? relUrl : `${baseUrl}${relUrl.startsWith('/') ? '' : '/'}${relUrl}`;
    const hasUpdate = isCurrentApp && typeof build === 'number' && build > currentBuild;

    return (
      <Card style={{ gap: space.md }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt variant="h2">{title}</Txt>
            <Txt variant="caption" tone="muted">
              {subtitle}
            </Txt>
          </View>
          {isCurrentApp ? (
            <Badge label={hasUpdate ? 'Update Available' : 'Up to date ✓'} tone={hasUpdate ? 'warning' : 'success'} />
          ) : (
            <Badge label="Latest Build" tone="gold" />
          )}
        </Row>

        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Badge label={`v${version} · Build ${build}`} tone="info" />
          <Badge label={formatSize(manifest?.assets?.androidApk?.size)} tone="neutral" />
          <Badge label={formatDate(published)} tone="neutral" />
        </Row>

        <Button
          title={`Download Latest APK (v${version})`}
          icon="download"
          kind={isCurrentApp ? 'primary' : 'gold'}
          onPress={() => void Linking.openURL(apkUrl)}
        />
      </Card>
    );
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ padding: space.xl, paddingBottom: 100, gap: space.lg }}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={t.primary} />
      }>
      {err ? <ErrorBanner message={err} onRetry={() => void load(true)} /> : null}

      <Card style={{ gap: 4 }}>
        <Txt variant="label" tone="primary">
          Current Latest Deployment Only
        </Txt>
        <Txt variant="bodyStrong">
          Installed: SWK OS v{currentVersion} (build {currentBuild})
        </Txt>
        <Txt variant="caption" tone="muted">
          Only the single current latest signed production APK is published per app directly from SWK Properties OS.
        </Txt>
      </Card>

      {renderAppCard(
        'SWK OS',
        'Full Dubai Real Estate Brokerage OS, 12-Stage Deals Board, Daily Reports & Approvals',
        osRel,
        currentVersion,
        currentBuild,
        '/api/public/app/android.apk',
        true,
      )}

      {renderAppCard(
        'SWK Inside',
        'LiveKit HD Calling, Team Chat, Office PBX Desk, Lead Queue & WhatsApp Bridge',
        insideRel,
        '1.0.0',
        1,
        '/api/public/app/inside-android.apk',
        false,
      )}
    </ScrollView>
  );
}
