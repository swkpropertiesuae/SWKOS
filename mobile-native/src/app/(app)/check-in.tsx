import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import {
  SirenAttributeStrip,
  SirenDetailHeader,
  SirenFilterPills,
} from '@/components/siren-ui';
import { Badge, Button, Card, Row, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useOfficeDistance } from '@/lib/geofence';
import { Brand, radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

type Mode = 'wifi_checkin' | 'scan_reception' | 'my_badge';

type PunchResult =
  | { kind: 'idle' }
  | { kind: 'busy'; label: string }
  | { kind: 'done'; time: string; late: number }
  | { kind: 'error'; message: string };

const DEFAULT_OFFICE_WIFI_SSID = 'XAVIER BUSINESS';

export default function CheckIn() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<Mode>('wifi_checkin');
  const [status, setStatus] = useState<PunchResult>({ kind: 'idle' });
  const scanLock = useRef(false);
  const office = useOfficeDistance();

  const {
    data: badgeData,
    loading: badgeInitialLoading,
    refreshing: badgeRefreshing,
    error: badgeApiErr,
    reload: loadBadge,
  } = useApi<{ staffBadgeQrDataUrl?: string; badgeCode?: string }>('/attendance/qr-terminal');
  const badgeLoading = badgeInitialLoading || (badgeRefreshing && !badgeData?.staffBadgeQrDataUrl);
  const badgeQr = badgeData?.staffBadgeQrDataUrl ?? null;
  const badgeCode = badgeData?.badgeCode ?? '';
  const badgeError =
    badgeApiErr?.message ??
    (!badgeLoading && !badgeQr ? 'Signed QR badge unavailable. Tap retry.' : null);

  const readOptionalCoords = async (): Promise<{ latitude?: number; longitude?: number }> => {
    if (office.coords) {
      return { latitude: office.coords.latitude, longitude: office.coords.longitude };
    }
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.granted) {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      }
    } catch {
      /* optional when verified on locked SWK office Wi-Fi */
    }
    return {};
  };

  const ssidLabel = office.branch?.wifi_ssid || office.data?.officeWifiSsid || DEFAULT_OFFICE_WIFI_SSID;
  const lanLabel = office.data?.officeLanCidr || 'Office Wi-Fi LAN';
  const events = office.data?.events ?? [];
  const checkedOutToday = Boolean(events.some((e) => e.event_kind === 'CHECK_OUT'));

  const resetStatus = () => {
    scanLock.current = false;
    setStatus({ kind: 'idle' });
    office.refreshNetwork();
  };

  const onWifiCheckIn = async () => {
    if (scanLock.current) return;
    scanLock.current = true;
    setStatus({ kind: 'busy', label: `Verifying ${ssidLabel} Wi-Fi & Signing You In…` });
    const coords = await readOptionalCoords();
    try {
      const res = await api<{ dubaiTimeStr?: string; lateMinutes?: number }>('/attendance/checkin', {
        body: {
          action: 'wifi_checkin',
          wifiSsid: ssidLabel,
          localIp: office.localIp ?? undefined,
          ...coords,
        },
      });
      success();
      office.refreshNetwork();
      setStatus({ kind: 'done', time: res.dubaiTimeStr ?? 'Now GST', late: res.lateMinutes ?? 0 });
    } catch (err) {
      warn();
      scanLock.current = false;
      setStatus({ kind: 'error', message: (err as Error).message });
    }
  };

  const onScan = async (qrToken: string) => {
    if (scanLock.current) return;
    scanLock.current = true;
    setStatus({ kind: 'busy', label: 'Verifying Al Saqr Reception QR…' });
    const coords = await readOptionalCoords();
    try {
      const res = await api<{ dubaiTimeStr?: string; lateMinutes?: number }>('/attendance/checkin', {
        body: {
          qrToken,
          wifiSsid: ssidLabel,
          localIp: office.localIp ?? undefined,
          ...coords,
        },
      });
      success();
      office.refreshNetwork();
      setStatus({ kind: 'done', time: res.dubaiTimeStr ?? 'Now GST', late: res.lateMinutes ?? 0 });
    } catch (err) {
      warn();
      scanLock.current = false;
      setStatus({ kind: 'error', message: (err as Error).message });
    }
  };

  // Once connected to locked Office Wi-Fi, NEVER shut off the camera due to indoor GPS meter drift.
  const canOpenCamera =
    mode === 'scan_reception' &&
    Boolean(permission?.granted) &&
    status.kind === 'idle' &&
    (office.wifiVerified || !(office.branch?.geofence_lock_enabled && office.inside === false));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SirenDetailHeader
        title="Attendance & Check-In"
        verified={office.checkedInToday}
        rightIcon="note"
        rightAccessibilityLabel="Open Daily Activity Report"
        onPressRight={() => router.push('/daily-report')}
      />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, space.xl) + 32,
          gap: space.md,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <SirenFilterPills
          items={[
            { key: 'wifi_checkin', label: 'Office Wi-Fi' },
            { key: 'scan_reception', label: 'Scan Reception QR' },
            { key: 'my_badge', label: 'My QR Badge' },
          ]}
          selectedKey={mode}
          onSelect={(k) => {
            scanLock.current = false;
            if (status.kind === 'error' || status.kind === 'done') setStatus({ kind: 'idle' });
            setMode(k as Mode);
          }}
          contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: 4 }}
        />

        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          {/* Live Duty Status Strip */}
          <SirenAttributeStrip
            items={[
              {
                icon: office.checkedInToday ? 'checkCircle' : 'clock',
                iconColor: office.checkedInToday ? '#059669' : Brand.gold,
                value: checkedOutToday
                  ? 'Checked Out'
                  : office.checkedInToday
                    ? 'On Duty'
                    : 'Not Signed In',
                label: 'Today Status',
              },
              {
                icon: 'bolt',
                iconColor: office.wifiVerified ? Brand.teal : '#697A86',
                value: office.wifiVerified ? 'Verified' : office.onWifi ? 'Other Wi-Fi' : 'Mobile Data',
                label: ssidLabel,
              },
              {
                icon: 'pin',
                iconColor: office.inside ? '#059669' : Brand.gold,
                value: office.distance !== null ? `${office.distance}m` : 'Ready',
                label: 'Al Saqr HQ',
              },
            ]}
          />

          {/* SWK Office Wi-Fi & Duty Schedule Banner */}
          <Card>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Txt variant="label" style={{ color: dark ? Brand.goldGleam : Brand.teal }}>
                  SWK DUTY SCHEDULE · 10:00 AM GST (+5M GRACE)
                </Txt>
                <Txt variant="bodyStrong" style={{ marginTop: 2 }}>
                  Office Wi-Fi: {ssidLabel} · {lanLabel}
                </Txt>
                <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                  Al Saqr Business Tower, 25th Floor, Sheikh Zayed Road, Dubai
                </Txt>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refresh Wi-Fi and GPS status"
                onPress={office.refreshNetwork}
                style={[
                  styles.refreshCircle,
                  { backgroundColor: dark ? '#123247' : '#E3F1FA' },
                ]}>
                <Icon name="bolt" size={16} color={dark ? Brand.goldGleam : Brand.teal} />
              </Pressable>
            </Row>
          </Card>

          {/* Status Feedback Panel */}
          {status.kind === 'busy' ? (
            <Card>
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color={Brand.teal} />
                <Txt variant="bodyStrong" style={{ textAlign: 'center' }}>
                  {status.label}
                </Txt>
              </View>
            </Card>
          ) : status.kind === 'done' ? (
            <Card>
              <View style={styles.centerBox}>
                <View style={styles.okBubble}>
                  <Icon name="checkCircle" size={38} color="#FFFFFF" />
                </View>
                <Txt variant="h2" style={{ textAlign: 'center' }}>
                  Checked in · {status.time}
                </Txt>
                <Txt variant="caption" tone="muted" style={{ textAlign: 'center' }}>
                  {status.late > 0
                    ? `${status.late} min after 10:00 AM + 5m grace.`
                    : 'On time within SWK Properties Dubai schedule. Have a great day!'}
                </Txt>
                <Row style={{ gap: space.sm, alignSelf: 'stretch', marginTop: 6 }}>
                  <Button title="Done" style={{ flex: 1 }} onPress={() => router.back()} />
                  <Button title="Daily Report" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/daily-report')} />
                </Row>
              </View>
            </Card>
          ) : status.kind === 'error' ? (
            <Card>
              <View style={styles.centerBox}>
                <Icon name="warning" size={38} color="#B92B27" />
                <Txt variant="bodyStrong" style={{ textAlign: 'center', color: '#B92B27' }}>
                  {status.message}
                </Txt>
                <Button title="Try Again" onPress={resetStatus} style={{ alignSelf: 'stretch' }} />
              </View>
            </Card>
          ) : mode === 'wifi_checkin' ? (
            <Card>
              <View style={{ gap: space.md }}>
                <Row style={{ alignItems: 'center', gap: space.md }}>
                  <View
                    style={[
                      styles.modeIconWrap,
                      {
                        backgroundColor: office.wifiVerified
                          ? Brand.teal
                          : dark
                            ? '#1A3446'
                            : '#FEF3C7',
                      },
                    ]}>
                    <Icon
                      name={office.wifiVerified ? 'checkCircle' : 'bolt'}
                      size={26}
                      color={office.wifiVerified ? '#FFFFFF' : '#B45309'}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">
                      {office.wifiVerified
                        ? office.checkedInToday
                          ? `Already Checked In · ${ssidLabel}`
                          : `Connected to ${ssidLabel}`
                        : office.checkingWifi
                          ? `Checking ${ssidLabel} Wi-Fi…`
                          : `Join "${ssidLabel}" Wi-Fi`}
                    </Txt>
                    <Txt variant="caption" tone="muted">
                      {office.wifiVerified
                        ? office.localIp
                          ? `Office LAN ${office.localIp} verified (indoor GPS drift bypassed)`
                          : 'Office Wi-Fi verified — instant 1-tap attendance unlocked'
                        : office.onWifi
                          ? `On Wi-Fi (${office.localIp || 'detecting IP…'}) · Switch to ${ssidLabel}`
                          : `Connect to "${ssidLabel}" at Al Saqr Business Tower 25th Floor`}
                    </Txt>
                  </View>
                </Row>

                {office.wifiVerified ? (
                  <Button
                    title={office.checkedInToday ? 'Log Office Re-Entry Now' : 'Check In via Office Wi-Fi'}
                    icon="checkCircle"
                    onPress={() => void onWifiCheckIn()}
                  />
                ) : (
                  <Button
                    title="I Connected to Office Wi-Fi — Refresh"
                    icon="bolt"
                    onPress={office.refreshNetwork}
                  />
                )}

                <Row style={{ gap: space.sm }}>
                  <Button
                    title="Scan Reception QR"
                    kind="secondary"
                    style={{ flex: 1 }}
                    onPress={() => setMode('scan_reception')}
                  />
                  <Button
                    title="Daily Report"
                    kind="secondary"
                    style={{ flex: 1 }}
                    onPress={() => router.push('/daily-report')}
                  />
                </Row>
              </View>
            </Card>
          ) : mode === 'scan_reception' ? (
            <Card>
              {!permission ? (
                <View style={styles.centerBox}>
                  <ActivityIndicator color={Brand.teal} />
                  <Txt variant="caption" tone="muted">
                    Checking camera permission…
                  </Txt>
                </View>
              ) : !permission.granted ? (
                <View style={styles.centerBox}>
                  <Icon name="qr" size={38} color={Brand.teal} />
                  <Txt variant="h2" style={{ textAlign: 'center' }}>
                    Allow Camera for Reception QR
                  </Txt>
                  <Txt variant="caption" tone="muted" style={{ textAlign: 'center' }}>
                    Scan the live Reception Kiosk screen or printed Fixed Wall QR at Al Saqr 25th Floor.
                  </Txt>
                  <Button title="Grant Camera Access" onPress={requestPermission} style={{ alignSelf: 'stretch' }} />
                </View>
              ) : (
                <View style={styles.centerBox}>
                  <Txt variant="label" style={{ color: dark ? Brand.goldGleam : Brand.teal }}>
                    LIVE RECEPTION QR SCANNER
                  </Txt>
                  {/* Bounded camera container prevents Android SurfaceView z-order bleed/flicker */}
                  <View style={styles.cameraViewport}>
                    {canOpenCamera ? (
                      <CameraView
                        style={StyleSheet.absoluteFill}
                        facing="back"
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onBarcodeScanned={({ data }) => {
                          if (data) void onScan(data);
                        }}
                      />
                    ) : null}
                    <View pointerEvents="none" style={styles.reticle} />
                  </View>
                  <Txt variant="caption" tone="muted" style={{ textAlign: 'center' }}>
                    Point at the Al Saqr Reception screen or printed Fixed Wall QR while on {ssidLabel}.
                  </Txt>
                </View>
              )}
            </Card>
          ) : (
            <Card>
              <View style={styles.centerBox}>
                <Txt variant="label" style={{ color: dark ? Brand.goldGleam : Brand.teal }}>
                  SIGNED STAFF ATTENDANCE BADGE
                </Txt>
                <Txt variant="h2" style={{ textAlign: 'center' }}>
                  {user?.name || 'SWK Staff'}
                </Txt>
                <Txt variant="caption" tone="muted">
                  {user?.empCode || 'SWK'} · {user?.designation || 'Property Advisory'}
                </Txt>

                <View style={styles.qrFrame}>
                  {badgeLoading ? (
                    <View style={styles.qrPlaceholder}>
                      <ActivityIndicator size="large" color={Brand.teal} />
                      <Txt variant="caption" tone="muted">
                        Generating signed QR…
                      </Txt>
                    </View>
                  ) : badgeQr ? (
                    <Image source={{ uri: badgeQr }} style={{ width: 210, height: 210 }} contentFit="contain" />
                  ) : (
                    <View style={styles.qrPlaceholder}>
                      <Icon name="warning" size={28} color="#B45309" />
                      <Txt variant="caption" tone="muted" style={{ textAlign: 'center' }}>
                        {badgeError || 'Badge unavailable'}
                      </Txt>
                    </View>
                  )}
                </View>

                {badgeCode ? (
                  <Txt variant="caption" tone="faint" numberOfLines={1}>
                    {badgeCode.slice(0, 34)}…
                  </Txt>
                ) : null}

                <Txt variant="caption" tone="muted" style={{ textAlign: 'center' }}>
                  Present this signed QR to the Al Saqr Tower Reception Kiosk camera or USB scanner.
                </Txt>
                <Button title="Refresh Signed Badge" kind="secondary" small onPress={loadBadge} />
              </View>
            </Card>
          )}

          {/* Today's Punches Timeline */}
          {events.length > 0 ? (
            <Card>
              <View style={{ gap: 10 }}>
                <Txt variant="label" tone="muted">
                  TODAY&apos;S ATTENDANCE LOG
                </Txt>
                {events.map((ev, idx) => (
                  <Row
                    key={`${ev.event_kind}-${ev.created_at}-${idx}`}
                    style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <Row style={{ alignItems: 'center', gap: 8 }}>
                      <Icon
                        name={ev.event_kind === 'CHECK_OUT' ? 'logout' : 'checkCircle'}
                        size={16}
                        color={ev.event_kind === 'CHECK_OUT' ? Brand.gold : Brand.teal}
                      />
                      <View>
                        <Txt variant="bodyStrong">
                          {ev.event_kind === 'CHECK_OUT' ? 'Check-Out' : 'Check-In'} · {ev.dubai_time_str}
                        </Txt>
                        <Txt variant="caption" tone="muted">
                          Al Saqr Tower HQ
                        </Txt>
                      </View>
                    </Row>
                    <Badge
                      label={ev.event_kind === 'CHECK_OUT' ? 'Completed' : 'Logged'}
                      tone="success"
                    />
                  </Row>
                ))}
              </View>
            </Card>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  refreshCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBox: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  okBubble: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Brand.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraViewport: {
    width: 264,
    height: 264,
    borderRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: '#122535',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticle: {
    width: 204,
    height: 204,
    borderRadius: 20,
    borderWidth: 2.5,
    borderColor: Brand.gold,
  },
  qrFrame: {
    padding: 16,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBE9F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrPlaceholder: {
    width: 210,
    height: 210,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
