import { useState } from 'react';
import { Alert, View } from 'react-native';

import { Button, Card, Divider, Field, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { showDates } from '@/lib/dates';
import type { AttendanceToday } from '@/lib/geofence';
import { space } from '@/lib/theme';

const metres = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

/** Owner and Admin: use the Wi-Fi this phone is on as the check-in point, or accept one that staff tried. */
export function OfficeWifiCard({ data, onWifi, onChanged }: { data: AttendanceToday; onWifi: boolean; onChanged: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const some = data.networks.length > 0;

  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api('/attendance/office-wifi', { body });
      success();
      setName('');
      onChanged();
    } catch (e) {
      warn();
      Alert.alert('Office Wi-Fi', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  /** One question for both ways: replace the old Wi-Fi, or keep it next to the new one. */
  const choose = (title: string, message: string, body: Record<string, unknown>) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      ...(some ? [{ text: 'Add as a second one', onPress: () => void save({ ...body, name, keep: true }) }] : []),
      { text: some ? 'Replace the old one' : 'Use it', onPress: () => void save({ ...body, name, keep: false }) },
    ]);

  const useThis = () => {
    if (!onWifi) return Alert.alert('Connect to the office Wi-Fi first', 'This phone is not on Wi-Fi. Mobile data must not become the check-in point.');
    choose('Make this Wi-Fi the check-in point?', `Everyone on this connection (${data.myIp}) can check in at the office. Do this only in the office.`, { lock_current_ip: true });
  };

  return (
    <Card>
      <View style={{ gap: space.md }}>
        <Txt variant="h2">Office Wi-Fi</Txt>
        {some ? null : <Txt variant="body">None yet: nobody can check in at the office.</Txt>}
        {data.networks.map((n) => (
          <View key={n.network} style={{ gap: 6 }}>
            <Txt variant="bodyStrong">{n.name}</Txt>
            <Txt variant="caption" tone="muted">{n.network}{n.by ? `, chosen by ${n.by} on ${showDates(n.at)}` : ''}</Txt>
            <Button
              title="Remove"
              kind="secondary"
              small
              disabled={busy}
              style={{ alignSelf: 'flex-start' }}
              onPress={() =>
                Alert.alert(`Remove ${n.name}?`, data.networks.length === 1 ? 'It is the only one: nobody can check in at the office until you choose another.' : 'Nobody can check in on it any more.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => void save({ remove_network: n.network }) },
                ])
              }
            />
          </View>
        ))}
        <Divider />
        <Field label="Name of the Wi-Fi, as the staff see it" value={name} onChangeText={setName} placeholder={data.officeWifiSsid} maxLength={60} />
        <Button title={data.onOfficeWifiIp ? 'Use only this Wi-Fi' : 'Use the Wi-Fi this phone is on'} loading={busy} onPress={useThis} />
        <Divider />
        <Txt variant="bodyStrong">Suggested: Wi-Fi that staff tried</Txt>
        {data.suggestions.length ? null : <Txt variant="caption" tone="muted">Nothing now. When the office Wi-Fi changes, the first refused check-ins show up here.</Txt>}
        {data.suggestions.map((s) => (
          <View key={s.network} style={{ gap: 6 }}>
            <Txt variant="body">
              {s.network}: {s.staff.join(', ')}, first at {showDates(s.first_at)}. {s.distance_m === null ? 'No phone shared its place.' : `${metres(s.distance_m)} from the office.`}
            </Txt>
            <Button
              title="Accept this Wi-Fi"
              small
              disabled={busy}
              style={{ alignSelf: 'flex-start' }}
              onPress={() =>
                choose('Accept this Wi-Fi?', s.distance_m === null ? 'No phone shared its place, so ask the staff first.' : s.distance_m > 1000 ? `The nearest phone was ${metres(s.distance_m)} from the office: this looks like a home or a cafe.` : `The nearest phone was ${metres(s.distance_m)} from the office.`, { accept_network: s.network })
              }
            />
          </View>
        ))}
      </View>
    </Card>
  );
}
