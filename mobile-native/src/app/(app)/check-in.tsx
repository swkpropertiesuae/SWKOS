import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, Row, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useOfficeDistance } from '@/lib/geofence';
import { Brand, radius, space } from '@/lib/theme';

// Full-screen camera surface: SWK Midnight Navy regardless of theme.
const INK = '#061428';

type State =
  | { kind: 'scan' }
  | { kind: 'busy' }
  | { kind: 'done'; time: string; late: number }
  | { kind: 'error'; message: string };

const OFFICE_WIFI_SSID = 'SWK_Properties';

export default function CheckIn() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<'scan_reception' | 'my_badge'>('scan_reception');
  const [badgeQr, setBadgeQr] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: 'scan' });
  const handled = useRef(false);
  const office = useOfficeDistance();

  useEffect(() => {
    void api<{ staffBadgeQrDataUrl?: string }>('/attendance/qr-terminal')
      .then((res) => {
        if (res.staffBadgeQrDataUrl) setBadgeQr(res.staffBadgeQrDataUrl);
      })
      .catch(() => {});
  }, []);

  const onScan = async (qrToken: string) => {
    if (handled.current) return;
    handled.current = true;
    setState({ kind: 'busy' });
    let coords: { latitude?: number; longitude?: number } = {};
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.granted) {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      }
    } catch {
      /* server decides whether GPS is mandatory (geofence lock) */
    }
    try {
      const res = await api<{ dubaiTimeStr?: string; lateMinutes?: number }>('/attendance/checkin', {
        body: { qrToken, wifiSsid: OFFICE_WIFI_SSID, ...coords },
      });
      success();
      setState({ kind: 'done', time: res.dubaiTimeStr ?? '', late: res.lateMinutes ?? 0 });
    } catch (err) {
      warn();
      setState({ kind: 'error', message: (err as Error).message });
    }
  };

  const retry = () => {
    handled.current = false;
    setState({ kind: 'scan' });
  };

  const geofenceLocked = Boolean(office.branch?.geofence_lock_enabled && office.inside === false);

  return (
    <View style={{ flex: 1, backgroundColor: INK }}>
      <StatusBar style="light" />
      {mode === 'scan_reception' && permission?.granted && state.kind === 'scan' && !geofenceLocked ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => void onScan(data)}
        />
      ) : null}

      <View style={[styles.top, { paddingTop: insets.top + space.md, gap: space.sm }]}>
        <View style={{ flex: 1 }}>
          <Txt variant="h2" tone="heroText" numberOfLines={1}>
            Office Check-In
          </Txt>
          <Txt variant="caption" style={{ color: Brand.goldGleam }} numberOfLines={1}>
            Locked Wi-Fi: {office.branch?.wifi_ssid || OFFICE_WIFI_SSID} · 10.255.254.0/24
          </Txt>
        </View>
        <Button small kind="secondary" title="Close" color="#fff" style={styles.glass} onPress={() => router.back()} />
      </View>

      {/* Mode Switch: Scan Reception QR vs Show Staff Badge to Fixed Desk Scanner */}
      <Row style={styles.modeSwitch}>
        {(
          [
            ['scan_reception', 'Scan Reception QR'],
            ['my_badge', 'Show My Staff Badge'],
          ] as const
        ).map(([id, label]) => {
          const active = mode === id;
          return (
            <Pressable
              key={id}
              onPress={() => setMode(id)}
              style={[styles.modeBtn, active && { backgroundColor: Brand.gold }]}>
              <Text style={[styles.modeBtnText, { color: active ? INK : '#E5E7EB' }]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </Row>

      <View
        style={[
          styles.fence,
          { borderColor: office.inside ? Brand.mint : office.inside === false ? '#ff8a80' : 'rgba(255,255,255,0.2)' },
        ]}>
        <Icon name="pin" size={16} color={office.inside ? Brand.mint : office.inside === false ? '#ff8a80' : '#b9e6cb'} />
        <Txt variant="caption" tone="heroText" style={{ flex: 1 }}>
          {office.denied
            ? 'Location is off. Turn it on so the Al Saqr Tower office geofence can confirm you.'
            : office.distance === null
              ? 'Locating Al Saqr HQ…'
              : office.inside
                ? `Inside Office Geofence · ${office.distance}m from ${office.branch?.name ?? 'SWK Properties HQ'}`
                : `${office.distance >= 1000 ? `${(office.distance / 1000).toFixed(1)} km` : `${office.distance} m`} from HQ · check-in opens within ${office.branch?.geofence_radius_m ?? 150}m`}
        </Txt>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.center, { paddingBottom: Math.max(space.xl, insets.bottom + space.xl) }]}
        showsVerticalScrollIndicator={false}>
        {mode === 'my_badge' ? (
          <View style={styles.panel}>
            <Txt variant="label" style={{ color: Brand.goldGleam, textAlign: 'center' }}>
              SIGNED RECEPTION ATTENDANCE BADGE
            </Txt>
            <Txt variant="h2" tone="heroText" style={{ textAlign: 'center' }}>
              {user?.name}
            </Txt>
            <Txt variant="caption" tone="heroMuted" style={{ textAlign: 'center' }}>
              {user?.empCode} · {user?.designation}
            </Txt>
            <View style={styles.qrBox}>
              {badgeQr ? (
                <Image source={{ uri: badgeQr }} style={{ width: 200, height: 200 }} contentFit="contain" />
              ) : (
                <Txt variant="caption" style={{ color: INK }}>
                  Loading signed badge…
                </Txt>
              )}
            </View>
            <Txt variant="caption" tone="heroMuted" style={{ textAlign: 'center' }}>
              Hold this badge up to the Al Saqr Tower Reception Kiosk camera or USB scanner for instant check-in.
            </Txt>
          </View>
        ) : !permission ? null : !permission.granted ? (
          <View style={styles.panel}>
            <Icon name="qr" size={40} color={Brand.gold} />
            <Txt variant="h2" tone="heroText" style={{ textAlign: 'center' }}>
              Camera access needed
            </Txt>
            <Txt tone="heroMuted" style={{ textAlign: 'center' }}>
              Scan the live 20-second QR on the Al Saqr 25th Floor reception screen to check in.
            </Txt>
            <Button title="Allow camera" kind="gold" onPress={requestPermission} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : geofenceLocked ? (
          <View style={styles.panel}>
            <Icon name="pin" size={44} color="#ff8a80" />
            <Txt variant="h2" tone="heroText" style={{ textAlign: 'center' }}>
              Outside Office Geofence
            </Txt>
            <Txt tone="heroMuted" style={{ textAlign: 'center' }}>
              Move within {office.branch?.geofence_radius_m ?? 150}m of {office.branch?.name ?? 'Al Saqr Business Tower'} to unlock the reception QR scanner.
            </Txt>
            <Button title="Show My Staff Badge" kind="gold" onPress={() => setMode('my_badge')} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : state.kind === 'scan' ? (
          <>
            <View style={styles.frame} />
            <Txt tone="heroText" style={styles.hint}>
              Point at the Al Saqr Reception QR while on {OFFICE_WIFI_SSID}.
            </Txt>
          </>
        ) : state.kind === 'busy' ? (
          <View style={styles.panel}>
            <Icon name="qr" size={42} color={Brand.gold} />
            <Txt variant="bodyStrong" tone="heroText">
              Verifying Office Wi-Fi &amp; QR…
            </Txt>
          </View>
        ) : state.kind === 'done' ? (
          <View style={styles.panel}>
            <Icon name="checkCircle" size={56} color={Brand.mint} />
            <Txt variant="title" tone="heroText">
              Checked in {state.time}
            </Txt>
            <Txt tone="heroMuted">{state.late > 0 ? `${state.late} min after shift start.` : 'On time. Have a great day.'}</Txt>
            <Button title="Done" kind="gold" onPress={() => router.back()} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : (
          <View style={styles.panel}>
            <Icon name="warning" size={44} color="#ff8a80" />
            <Txt tone="heroText" style={{ textAlign: 'center' }}>
              {state.message}
            </Txt>
            <Button title="Scan again" kind="gold" onPress={retry} style={{ alignSelf: 'stretch' }} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl },
  modeSwitch: {
    marginHorizontal: space.xl,
    marginTop: space.md,
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.1)',
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  modeBtnText: { fontSize: 12, fontWeight: '700' },
  fence: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.xl,
    marginTop: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    backgroundColor: 'rgba(7,14,26,0.78)',
  },
  glass: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'transparent' },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  frame: { width: 250, height: 250, borderRadius: radius.xl, borderWidth: 3, borderColor: Brand.gold },
  hint: {
    marginTop: space.xl,
    textAlign: 'center',
    backgroundColor: 'rgba(7,14,26,0.75)',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  panel: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: space.md,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  qrBox: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
