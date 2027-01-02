import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckInPhoto, type Shot } from '@/components/check-in-photo';
import { Icon } from '@/components/icon';
import { KeyboardScroll } from '@/components/keyboard-scroll';
import { OfficeWifiCard } from '@/components/office-wifi-card';
import { SirenAttributeStrip, SirenDetailHeader, SirenFilterPills } from '@/components/siren-ui';
import { Badge, Button, Card, Chip, ErrorBanner, Field, Row, success, Txt, warn } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { startFieldTracking } from '@/lib/field-tracking';
import { placeNow, useOfficeDistance } from '@/lib/geofence';
import { openOsPage } from '@/lib/os-nav';
import { Brand, radius, space, useTheme } from '@/lib/theme';

type Where = 'office' | 'qr' | 'field';
type Status = { kind: 'idle' } | { kind: 'busy'; label: string } | { kind: 'done'; waiting: boolean; time: string; late: number } | { kind: 'error'; message: string };

export default function CheckIn() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [where, setWhere] = useState<Where>('office');
  const [shot, setShot] = useState<Shot | null>(null);
  const [reason, setReason] = useState('');
  const [place, setPlace] = useState('');
  const [told, setTold] = useState('');
  const [again, setAgain] = useState(false); // checked in already: the camera stays off until the person wants to check in once more
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const lock = useRef(false);
  const [camera, askCamera] = useCameraPermissions();
  const office = useOfficeDistance();
  const d = office.data;
  const mine = d?.checkIn;
  const wifi = d?.officeWifiSsid || 'the office Wi-Fi';
  const needsPhoto = where === 'field' || d?.officePhoto !== false;
  const open = !!d && (!mine || mine.state === 'refused' || again);
  const out = d?.events?.some((e) => e.event_kind === 'CHECK_OUT');
  /** The server refuses mobile data: only a phone that is on Wi-Fi can suggest a new office network. */
  const connection = office.onWifi ? undefined : 'cellular';

  const send = async (path: string, extra: Record<string, unknown>) => {
    if (lock.current || (needsPhoto && !shot)) return;
    lock.current = true;
    setStatus({ kind: 'busy', label: 'Reading your place and checking you in…' });
    try {
      const at = await placeNow();
      const r = await api<{ waiting?: boolean; dubaiTimeStr?: string; time?: string; lateMinutes?: number; late_minutes?: number }>(path, { body: { ...(needsPhoto ? shot : null), ...at, connection, device_name: Device.modelName ?? undefined, ...extra } });
      success();
      setShot(null);
      setStatus({ kind: 'done', waiting: !!r.waiting, time: r.dubaiTimeStr ?? r.time ?? '', late: r.lateMinutes ?? r.late_minutes ?? 0 });
      office.refreshNetwork();
      // A field sign-in means the agent is working outside the office: turn live location on for the day.
      if (path === '/attendance/field-checkin') void beginFieldLiveLocation(at, place.trim() || reason);
    } catch (e) {
      warn();
      if (e instanceof ApiError && e.reason === 'photo') setShot(null);
      setStatus({ kind: 'error', message: (e as Error).message });
    } finally {
      lock.current = false;
    }
  };

  const reportWifi = async () => {
    setStatus({ kind: 'busy', label: 'Telling the Owner and the Admin…' });
    try {
      const r = await api<{ accepted: boolean }>('/attendance/report-wifi', { body: { ...(await placeNow()), connection } });
      setTold(r.accepted ? 'This Wi-Fi is accepted. Check in now.' : 'The Owner and the Admin have been told. You get a message when they accept it. The time of this try counts, so you are not late because of the Wi-Fi.');
      setStatus({ kind: 'idle' });
      office.refreshNetwork();
    } catch (e) {
      warn();
      setStatus({ kind: 'error', message: (e as Error).message });
    }
  };

  /** After a field sign-in, open a live GPS visit and turn on background location sharing for the day. */
  const beginFieldLiveLocation = async (at: Record<string, number | boolean>, label: string) => {
    const lat = typeof at.gps_lat === 'number' ? at.gps_lat : undefined;
    const lng = typeof at.gps_lng === 'number' ? at.gps_lng : undefined;
    if (lat === undefined || lng === undefined) return;
    try {
      const r = await api<{ id?: string; visit?: { id?: string } }>('/field-gps', {
        body: { action: 'start', purpose: 'Field sign-in', destinationLabel: label, lat, lng, accuracyM: typeof at.gps_accuracy_m === 'number' ? at.gps_accuracy_m : undefined },
      });
      const visitId = r.id ?? r.visit?.id;
      const started = visitId ? await startFieldTracking(visitId) : null;
      if (started?.reason) Alert.alert('Live location', started.reason);
    } catch {
      // The agent is still checked in, and the app tries again each time it is opened.
      Alert.alert('Live location did not start', 'Close SWK OS and open it again. You are checked in.');
    }
  };

  const retry = () => {
    setStatus({ kind: 'idle' });
    office.refreshNetwork();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SirenDetailHeader title="Check in" verified={mine?.state === 'done'} rightIcon="note" rightAccessibilityLabel="Open the daily report" onPressRight={() => router.push('/daily-report')} />
      <KeyboardScroll contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, space.xl) + 32, gap: space.md }} showsVerticalScrollIndicator={false}>
        {open ? <SirenFilterPills
          items={[
            { key: 'office', label: 'At the office' },
            { key: 'qr', label: 'Scan the code' },
            { key: 'field', label: 'Outside' },
          ]}
          selectedKey={where}
          onSelect={(k) => {
            if (status.kind === 'error' || status.kind === 'done') setStatus({ kind: 'idle' });
            setWhere(k as Where);
          }}
          contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: 4 }}
        /> : null}
        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          {office.error && !d ? <ErrorBanner message={office.error.message} onRetry={office.refreshNetwork} /> : null}
          <SirenAttributeStrip
            items={[
              { icon: mine?.state === 'done' ? 'checkCircle' : 'clock', iconColor: mine?.state === 'done' ? '#059669' : Brand.gold, value: out ? 'Checked out' : mine?.state === 'done' ? `In ${mine.time}` : mine?.state === 'waiting' ? 'Waiting' : mine?.state === 'refused' ? 'Not accepted' : 'Not yet', label: 'Today' },
              { icon: 'bolt', iconColor: office.wifiVerified ? Brand.teal : '#697A86', value: office.wifiVerified ? 'Office Wi-Fi' : office.onWifi ? 'Other Wi-Fi' : 'Mobile data', label: 'Connection' },
              { icon: 'pin', iconColor: office.inside ? '#059669' : Brand.gold, value: office.distance === null ? (office.denied ? 'Off' : '…') : office.distance < 1000 ? `${office.distance} m` : `${(office.distance / 1000).toFixed(1)} km`, label: 'To the office' },
            ]}
          />

          {mine?.state === 'waiting' && status.kind !== 'done' ? <Txt variant="body">Your {mine.field ? 'field sign-in' : 'check-in'} of {mine.time} waits for approval.</Txt> : null}
          {mine?.state === 'refused' && status.kind !== 'done' ? <Txt variant="body" style={{ color: t.danger }}>Your check-in of {mine.time} was not accepted. {mine.answer} Check in again.</Txt> : null}

          {status.kind === 'busy' ? (
            <Card>
              <View style={styles.center}>
                <ActivityIndicator size="large" color={t.primary} />
                <Txt variant="bodyStrong" style={{ textAlign: 'center' }}>{status.label}</Txt>
              </View>
            </Card>
          ) : status.kind === 'done' ? (
            <Card>
              <View style={styles.center}>
                <Icon name={status.waiting ? 'clock' : 'checkCircle'} size={44} color={status.waiting ? '#B45309' : '#059669'} />
                <Txt variant="h2" style={{ textAlign: 'center' }}>{status.waiting ? 'Waiting for approval' : `Checked in at ${status.time}`}</Txt>
                <Txt variant="body" style={{ textAlign: 'center' }}>
                  {status.waiting ? 'It counts when the Manager, Admin or Owner approves it. You get a message.' : status.late > 0 ? `${status.late} min late.` : 'On time.'}
                </Txt>
                <Button title="Done" style={{ alignSelf: 'stretch' }} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
              </View>
            </Card>
          ) : status.kind === 'error' ? (
            <Card>
              <View style={styles.center}>
                <Icon name="warning" size={38} color={t.danger} />
                <Txt variant="bodyStrong" style={{ textAlign: 'center', color: t.danger }}>{status.message}</Txt>
                <Button title="Try again" onPress={retry} style={{ alignSelf: 'stretch' }} />
              </View>
            </Card>
          ) : !open ? (
            d ? <Button title="I am at the office now: check in there" kind="secondary" onPress={() => { setWhere('office'); setAgain(true); }} /> : <ActivityIndicator color={t.primary} />
          ) : (
            <>
              {needsPhoto ? <CheckInPhoto shot={shot} onShot={setShot} /> : null}

              {where === 'office' ? (
                <Card>
                  <View style={{ gap: space.md }}>
                    <Txt variant="bodyStrong">{office.wifiVerified ? `Connected to ${wifi}` : `Connect to ${wifi}`}</Txt>
                    <Txt variant="caption" tone="muted">{office.wifiVerified ? 'Allow the location too. Without it, the Manager must approve your check-in.' : 'Mobile data does not count.'}</Txt>
                    <Button title="Check in at the office" icon="checkCircle" disabled={(needsPhoto && !shot) || !office.wifiVerified} onPress={() => void send('/attendance/checkin', { action: 'wifi_checkin' })} />
                    {office.wifiVerified ? null : told ? <Txt variant="body">{told}</Txt> : <Button title="I am in the office, the Wi-Fi changed" kind="secondary" onPress={() => void reportWifi()} />}
                  </View>
                </Card>
              ) : where === 'qr' ? (
                <Card>
                  <View style={styles.center}>
                    <Txt variant="body" style={{ textAlign: 'center' }}>{shot || !needsPhoto ? `Point the camera at the reception code, on ${wifi}.` : 'Take the photo first. The camera for the reception code opens after it.'}</Txt>
                    {needsPhoto && !shot ? null : camera && !camera.granted ? (
                      <Button title={camera.canAskAgain ? 'Allow the camera' : 'Open the phone settings'} onPress={() => void (camera.canAskAgain ? askCamera() : Linking.openSettings())} />
                    ) : (
                      <View style={styles.viewport}>
                        <CameraView
                          style={StyleSheet.absoluteFill}
                          facing="back"
                          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                          onBarcodeScanned={({ data }) => {
                            if (data) void send('/attendance/checkin', { qrToken: data });
                          }}
                        />
                        <View pointerEvents="none" style={styles.reticle} />
                      </View>
                    )}
                  </View>
                </Card>
              ) : (
                <Card>
                  <View style={{ gap: space.md }}>
                    <Txt variant="bodyStrong">Why do you start outside?</Txt>
                    <Row style={{ flexWrap: 'wrap', gap: 8 }}>
                      {(d?.fieldReasons ?? []).map((r) => <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(r)} />)}
                    </Row>
                    <Field label="Building and area" value={place} onChangeText={setPlace} placeholder="Marina Gate 1, Dubai Marina" maxLength={160} />
                    <Button title="Send my field sign-in" icon="pin" disabled={!shot || !reason || place.trim().length < 5} onPress={() => void send('/attendance/field-checkin', { reason, place: place.trim() })} />
                    <Txt variant="caption" tone="muted">The app sends your photo, the time and your live GPS place, and keeps your live location on for field duty. It counts when the Manager, Admin or Owner approves it.</Txt>
                  </View>
                </Card>
              )}
            </>
          )}

          {d?.events?.length ? (
            <Card>
              <View style={{ gap: 10 }}>
                <Txt variant="bodyStrong">Today</Txt>
                {d.events.map((ev, i) => (
                  <Row key={`${ev.event_kind}-${i}`} style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <Txt variant="body">{ev.event_kind === 'CHECK_OUT' ? 'Checked out' : 'Checked in'} at {ev.dubai_time_str}</Txt>
                    <Badge label={ev.event_kind === 'CHECK_IN' && mine?.field ? 'Field' : 'Office'} tone="success" />
                  </Row>
                ))}
              </View>
            </Card>
          ) : null}

          {d?.canReview ? <Button title="Check-ins today: approve" kind="secondary" icon="approvals" onPress={() => void openOsPage('/check-ins')} /> : null}
          {d?.canSetWifi ? <OfficeWifiCard data={d} onWifi={office.onWifi} onChanged={office.refreshNetwork} /> : null}
        </View>
      </KeyboardScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  viewport: { width: 264, height: 264, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#D3E4F0', alignItems: 'center', justifyContent: 'center' },
  reticle: { width: 204, height: 204, borderRadius: 20, borderWidth: 2.5, borderColor: Brand.gold },
});
