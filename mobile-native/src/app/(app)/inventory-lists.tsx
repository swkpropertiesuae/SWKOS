import * as DocumentPicker from 'expo-document-picker';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Badge, Button, Card, Chip, ErrorBanner, Field, Row, SectionHeader, Skeleton, success, Txt } from '@/components/ui';
import { uploadForm } from '@/lib/api';
import { ddmmyyyy, parseDate, showDates } from '@/lib/dates';
import { openOsPage } from '@/lib/os-nav';
import type { ListRow } from '@/lib/shared/inventory';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const TONE = { Reading: 'warning', 'To check': 'warning', 'In use': 'success', Replaced: 'neutral', Discarded: 'neutral', 'Not readable': 'danger' } as const;

/** The Owner, Admin and Manager send a developer or management list from the phone. The check of what could not be read opens as the OS page. */
export default function InventoryLists() {
  const t = useTheme();
  const { data, error, reload } = useApi<{ senders: string[]; lists: ListRow[] }>('/api/inventory-lists', { pollMs: 5000 });
  const [files, setFiles] = useState<DocumentPicker.DocumentPickerAsset[]>([]);
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState('Developer');
  const [offered, setOffered] = useState<'Sale' | 'Rent'>('Sale');
  const [date, setDate] = useState(ddmmyyyy(new Date()));
  const [full, setFull] = useState(true);
  const [busy, setBusy] = useState(false);
  const lists = useMemo(() => data?.lists ?? [], [data]);
  const senders = useMemo(() => [...new Map(lists.map((l) => [l.source_name.toLowerCase(), l])).values()].slice(0, 12), [lists]);

  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
    if (!r.canceled) setFiles(r.assets ?? []);
  };
  const send = async () => {
    const day = parseDate(date);
    if (!files.length && !message.trim()) return Alert.alert('No list yet', 'Choose the file or photos of the list, or paste the message.');
    if (name.trim().length < 2) return Alert.alert('Who sent this list?', 'Type the name of the developer or company.');
    if (!day) return Alert.alert('Check the date', 'Type the date of the list as DD/MM/YYYY.');
    setBusy(true);
    try {
      await uploadForm('/api/inventory-lists', files.map((a) => ({ uri: a.uri, name: a.name || 'list', mimeType: a.mimeType, size: a.size, file: a.file })), { source_name: name.trim(), source_kind: kind, offered, received_date: day, full_list: full ? 'yes' : 'no', message });
      success();
      setFiles([]);
      setMessage('');
      reload();
    } catch (e) {
      Alert.alert('Could not send the list', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 60 }}>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {error?.status === 403 ? null : (
        <>
          <Card style={{ gap: space.md }}>
            <Button kind="secondary" icon="paperclip" title={files.length ? files.map((f) => f.name).join(', ') : 'Choose the file or photos'} onPress={() => void pick()} />
            <Txt variant="caption" tone="muted">Excel, PDF, photo, CSV, Word or PowerPoint. Several photos of one list together are fine. Take photos straight from above, in good light.</Txt>
            <Field label="Or paste the message" value={message} onChangeText={setMessage} multiline placeholder="Unit 1502, 1 bed, 780 sq ft, AED 1,200,000, available" style={{ minHeight: 72, textAlignVertical: 'top' }} />
            <Field label="Sent by" value={name} onChangeText={setName} placeholder="Name of the developer or company" />
            {senders.length ? (
              <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
                {senders.map((s) => (
                  <Chip
                    key={s.id}
                    label={s.source_name}
                    selected={s.source_name.toLowerCase() === name.trim().toLowerCase()}
                    onPress={() => {
                      setName(s.source_name);
                      setKind(s.source_kind);
                      setOffered(s.offered);
                    }}
                  />
                ))}
              </Row>
            ) : null}
            <Txt variant="field">They are</Txt>
            <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>{(data?.senders ?? ['Developer']).map((k) => <Chip key={k} label={k} selected={kind === k} onPress={() => setKind(k)} />)}</Row>
            <Txt variant="field">Units are for</Txt>
            <Row style={{ gap: space.sm }}>{(['Sale', 'Rent'] as const).map((o) => <Chip key={o} label={o} selected={offered === o} onPress={() => setOffered(o)} />)}</Row>
            <Field label="Date of the list" value={date} onChangeText={setDate} placeholder="DD/MM/YYYY" keyboardType="numbers-and-punctuation" />
            <Txt variant="field">What does this list show?</Txt>
            <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
              <Chip label="All units open now" selected={full} onPress={() => setFull(true)} />
              <Chip label="Only some units" selected={!full} onPress={() => setFull(false)} />
            </Row>
            <Txt variant="caption" tone="muted">{full ? 'Units that are not on it any more are closed after your check.' : 'Nothing is closed.'}</Txt>
            <Button icon="send" title="Send and read" loading={busy} onPress={() => void send()} />
          </Card>
          <SectionHeader title="Lists" />
          {!data && !error ? <Skeleton height={120} /> : null}
          {data && !lists.length ? <Txt tone="muted">No list has been added yet.</Txt> : null}
          <View style={{ gap: space.md }}>
            {lists.slice(0, 50).map((l) => (
              <Card key={l.id} onPress={() => void openOsPage(`/inventory-lists/${l.id}`)} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                  <Txt variant="h2" style={{ flex: 1 }}>{l.source_name}</Txt>
                  <Badge label={l.status} tone={TONE[l.status]} />
                </Row>
                <Txt tone="muted">{`${l.offered}, list of ${showDates(l.received_date)}`}</Txt>
                {l.status === 'To check' ? <Txt variant="bodyStrong">{`${l.units_read} units read, ${l.not_read_count} to check. Tap to check and use it.`}</Txt> : null}
                {l.status === 'Not readable' ? <Txt>{l.error ?? ''}</Txt> : null}
                {l.status === 'In use' || l.status === 'Replaced' ? <Txt>{`${l.units_read} units: ${l.units_new ?? 0} new, ${l.units_changed ?? 0} changed, ${l.units_closed ?? 0} closed`}</Txt> : null}
              </Card>
            ))}
          </View>
        </>
      )}
    </KeyboardScroll>
  );
}
