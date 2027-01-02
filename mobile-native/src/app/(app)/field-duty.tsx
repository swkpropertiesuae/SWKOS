import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardFrame } from '@/components/keyboard-scroll';
import { LiveTileMap, type MobileMapPin } from '@/components/live-tile-map';
import { SiteNocs } from '@/components/noc-parts';
import { Badge, Button, Card, Chip, EmptyState, ErrorBanner, Field, Row, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { sharedVisitId, startFieldTracking, stopFieldTracking } from '@/lib/field-tracking';
import { distanceMeters } from '@/lib/geofence';
import { timeAgo } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

// Dubai real estate field duty purposes (mirrors SWK OS Field GPS).
const PURPOSES = ['Property Viewing', 'DLD Trustee Transfer', 'Developer NOC / Handover', 'Property Snagging & Valuation', 'VIP Client / Landlord Visit'];

interface Visit {
  id: string;
  user_id: string;
  user_name: string;
  purpose: string;
  destination_label: string;
  status: 'ACTIVE' | 'SOS' | 'COMPLETED' | string;
  start_lat: number;
  start_lng: number;
  last_lat: number;
  last_lng: number;
  outcome_notes: string;
  started_at: string;
  ended_at: string | null;
}

async function here() {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) throw new Error('Location permission is needed for field duty.');
  const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: Math.round(p.coords.accuracy ?? 15) };
}

export default function FieldDuty() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data, error, reload, refreshing, refresh } = useApi<{ visits: Visit[] }>('/field-gps', { pollMs: 30_000 });
  const visits = data?.visits ?? [];
  const mine = visits.find((v) => v.user_id === user?.id && (v.status === 'ACTIVE' || v.status === 'SOS'));
  const [purpose, setPurpose] = useState(PURPOSES[0]);
  const [destination, setDestination] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [shareProblem, setShareProblem] = useState('');
  const shared = sharedVisitId(visits, user?.id);

  // Keep live location on for the whole visit (background too, behind a foreground-service notice),
  // and turn it off once no visit is active. Wait for the first load so we don't stop a tracker the
  // check-in just started; act only on real transitions, and never stop on unmount (survives leaving).
  const trackedVisit = useRef<string | null>(null);
  useEffect(() => {
    if (!data && !error) return; // still loading: server state unknown
    if (shared === trackedVisit.current) return;
    trackedVisit.current = shared;
    if (shared) void startFieldTracking(shared).then((r) => setShareProblem(r.reason ?? ''), (e) => setShareProblem(`Live location did not start: ${(e as Error).message}`));
    else void stopFieldTracking().then(() => setShareProblem(''));
  }, [data, error, shared]);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
      success();
      reload();
    } catch (e) {
      warn();
      Alert.alert('Field duty', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const start = () =>
    run('start', async () => {
      const g = await here();
      await api('/field-gps', { body: { purpose, destinationLabel: destination.trim() || purpose, ...g } });
      setDestination('');
    });
  const pin = () => mine && run('pin', async () => api('/field-gps', { body: { action: 'waypoint', visitId: mine.id, ...(await here()), note: 'Manual check-in' } }));
  const end = () => mine && run('end', () => api('/field-gps', { body: { action: 'end', visitId: mine.id, outcomeNotes: notes.trim() || 'Visit completed' } }).then(() => setNotes('')));
  const sos = () =>
    mine &&
    Alert.alert('Send SOS?', 'Owners and admin are alerted with your live location.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send SOS', style: 'destructive', onPress: () => void run('sos', () => api('/field-gps', { body: { action: 'sos', visitId: mine.id, reason: 'Field emergency SOS from mobile app' } })) },
    ]);

  const others = visits.filter((v) => v.id !== mine?.id);
  const mapPins: MobileMapPin[] = [];
  if (mine) {
    mapPins.push({
      id: `mine-${mine.id}`,
      lat: mine.last_lat,
      lng: mine.last_lng,
      label: `${mine.destination_label || mine.purpose}`,
      badge: mine.status === 'SOS' ? 'SOS' : 'LIVE',
      color: mine.status === 'SOS' ? t.danger : t.success,
    });
  }
  for (const v of others.slice(0, 12)) {
    if (v.last_lat && v.last_lng) {
      mapPins.push({
        id: `v-${v.id}`,
        lat: v.last_lat,
        lng: v.last_lng,
        label: `${v.user_name} · ${v.destination_label || v.purpose}`,
        badge: v.status === 'SOS' ? 'SOS' : v.status === 'ACTIVE' ? 'LIVE' : 'PIN',
        color: v.status === 'SOS' ? t.danger : v.status === 'ACTIVE' ? t.success : t.primary,
      });
    }
  }
  const mapCenter = mine
    ? { lat: mine.last_lat, lng: mine.last_lng }
    : mapPins[0]
      ? { lat: mapPins[0].lat, lng: mapPins[0].lng }
      : null;

  return (
    <KeyboardFrame style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        data={others}
        keyExtractor={(v) => v.id}
        refreshing={refreshing}
        onRefresh={refresh}
        contentContainerStyle={{ padding: space.xl, gap: space.sm, paddingBottom: Math.max(60, insets.bottom + 40) }}
        ListHeaderComponent={
          <View style={{ gap: space.lg, marginBottom: space.md }}>
            {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
            {shareProblem ? <ErrorBanner message={shareProblem} /> : null}
            <SiteNocs place={mine ? mine.destination_label : destination} />
            <LiveTileMap
              center={mapCenter}
              pins={mapPins}
              initialZoom={mine ? 15 : 12}
              height={230}
              title={mine ? 'Live field visit map' : 'UAE field visit map'}
              subtitle={mine ? `${mine.destination_label} · live synced with SWK OS` : `${mapPins.length} pinned visit${mapPins.length === 1 ? '' : 's'}`}
            />
            {mine ? (
              <Card style={{ gap: space.md, borderColor: mine.status === 'SOS' ? t.danger : t.primary }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <Txt variant="h2" style={{ flex: 1 }}>
                    {mine.purpose}
                  </Txt>
                  <Badge label={mine.status === 'SOS' ? 'SOS sent' : 'On visit'} tone={mine.status === 'SOS' ? 'danger' : 'success'} />
                </Row>
                <Txt tone="muted">
                  {mine.destination_label} · started {timeAgo(mine.started_at)} ·{' '}
                  {distanceMeters({ latitude: mine.start_lat, longitude: mine.start_lng }, { latitude: mine.last_lat, longitude: mine.last_lng })} m from start
                </Txt>
                <Field label="Outcome notes" value={notes} onChangeText={setNotes} multiline maxLength={2000} placeholder="e.g. Viewing completed, Form F signed, NOC collected" />
                <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
                  <Button small kind="secondary" icon="pin" title="Pin location" style={{ flexGrow: 1, minWidth: 124 }} loading={busy === 'pin'} onPress={pin} />
                  <Button small icon="checkCircle" title="End visit" style={{ flexGrow: 1, minWidth: 124 }} loading={busy === 'end'} onPress={end} />
                </Row>
                <Button kind="danger" icon="warning" title="SOS" loading={busy === 'sos'} onPress={sos} />
              </Card>
            ) : (
              <Card style={{ gap: space.md }}>
                <Txt variant="h2">Start a field visit</Txt>
                <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
                  {PURPOSES.map((p) => (
                    <Chip key={p} label={p} selected={purpose === p} onPress={() => setPurpose(p)} />
                  ))}
                </Row>
                <Field label="Where" value={destination} onChangeText={setDestination} placeholder="e.g. Dubai Marina Gate, DLD Trustee Al Barsha" maxLength={200} />
                <Button title="Start visit (GPS pinned)" icon="pin" loading={busy === 'start'} onPress={start} />
              </Card>
            )}
            {others.length ? (
              <Txt variant="label" tone="muted">
                {user?.isOwner ? 'Team visits' : 'My recent visits'}
              </Txt>
            ) : null}
          </View>
        }
        ListEmptyComponent={data && !mine ? <EmptyState icon="pin" title="No field visits yet" /> : undefined}
        renderItem={({ item: v }) => (
          <Card onPress={() => void Linking.openURL(`https://maps.google.com/?q=${v.last_lat},${v.last_lng}`).catch(() => {})}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="bodyStrong">
                  {v.user_name} · {v.purpose}
                </Txt>
                <Txt variant="caption" tone="muted" numberOfLines={2}>
                  {v.destination_label} · {timeAgo(v.started_at)}
                  {v.outcome_notes ? ` · ${v.outcome_notes}` : ''}
                </Txt>
              </View>
              <Badge label={v.status} tone={v.status === 'SOS' ? 'danger' : v.status === 'ACTIVE' ? 'success' : 'neutral'} />
            </Row>
          </Card>
        )}
      />
    </KeyboardFrame>
  );
}
