import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { SheetTable } from '@/components/sheet-table';
import { Button, Card, Chip, EmptyState, ErrorBanner, Field, ProgressBar, Row, SectionHeader, Skeleton, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { uploadInParts } from '@/lib/files';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface List {
  id: number;
  name: string;
  status: string;
  error: string;
  by: string;
  date: string;
  total: number;
  noNumber: number;
  duplicates: number;
  free: number;
  assigned: number;
  called: number;
  interested: number;
}
interface Data {
  canUpload: boolean;
  lists: List[];
  people: { id: number; name: string }[];
}
interface Detail {
  staff: { id: number; name: string; assigned: number; called: number; left: number; interested: number; followUp: number }[];
  record: { id: number; date: string; name: string; action: string; quantity: number; by: string }[];
}
const n = (v: number) => v.toLocaleString('en-US');

/** Upload a file of numbers of any size, hand the numbers to staff and see what became of them. */
export default function CallListsScreen() {
  const t = useTheme();
  const { data, error, reload } = useApi<Data>('/call-lists', { pollMs: 5_000 });
  const [share, setShare] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const upload = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    const a = res.canceled ? undefined : res.assets?.[0];
    if (!a) return;
    setShare(0);
    try {
      const { id, chunk } = await api<{ id: number; chunk: number }>('/call-lists', { body: { name: a.name.replace(/\.\w+$/, '').slice(0, 160).padEnd(2, '.'), fileName: a.name.slice(0, 200) } });
      await uploadInParts(`/call-lists/${id}/part`, { uri: a.uri, file: a.file }, chunk, setShare);
      await api(`/call-lists/${id}/read`, { body: {} });
      success();
    } catch (e) {
      warn();
      Alert.alert('Not uploaded', (e as Error).message);
    } finally {
      setShare(null);
      reload();
    }
  };

  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {!data && !error ? <Skeleton height={260} /> : null}
      {data?.canUpload ? (
        <Card style={{ gap: space.md }}>
          <Txt tone="muted">Excel or CSV, any size, any number of rows and columns. The phone column is found by itself.</Txt>
          <Button icon="doc" title={share === null ? 'Upload numbers' : `Uploading ${Math.round(share * 100)}%`} disabled={share !== null} onPress={() => void upload()} />
          {share !== null ? <ProgressBar value={share} /> : null}
        </Card>
      ) : null}
      {data && !data.lists.length ? <EmptyState icon="dialpad" title="No calling lists yet" /> : null}
      {data?.lists.map((l) => (
        <Card key={l.id} style={{ gap: space.sm }}>
          <Txt style={{ fontWeight: '700' }}>{l.name}</Txt>
          <Txt variant="caption" tone="muted">
            {l.date} · {l.by}
          </Txt>
          {l.status === 'Ready' ? (
            <Txt variant="caption">
              {n(l.total)} rows · {n(l.assigned)} assigned · {n(l.free)} not assigned · {n(l.called)} called · {n(l.interested)} interested
              {l.duplicates ? ` · ${n(l.duplicates)} repeated` : ''}
              {l.noNumber ? ` · ${n(l.noNumber)} without a number` : ''}
            </Txt>
          ) : (
            <Txt variant="caption" tone={l.status === 'Failed' ? 'danger' : 'muted'}>
              {l.status === 'Failed' ? l.error : l.status === 'Reading' ? `Reading the numbers… ${n(l.total)}` : 'Upload not finished'}
            </Txt>
          )}
          {l.status === 'Ready' ? <Button small kind={open === l.id ? 'secondary' : 'primary'} title={open === l.id ? 'Close' : 'Assign'} onPress={() => setOpen(open === l.id ? null : l.id)} /> : null}
          {open === l.id ? <Assign list={l} people={data.people} changed={reload} /> : null}
        </Card>
      ))}
    </KeyboardScroll>
  );
}

function Assign({ list, people, changed }: { list: List; people: Data['people']; changed: () => void }) {
  const { data, reload } = useApi<Detail>(`/call-lists/${list.id}`);
  const [chosen, setChosen] = useState<number[]>([]);
  const [each, setEach] = useState('');
  const [busy, setBusy] = useState(false);
  const count = Number(each) || 0;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      success();
      setChosen([]);
    } catch (e) {
      warn();
      Alert.alert('Not saved', (e as Error).message);
    } finally {
      setBusy(false);
      changed();
      reload();
    }
  };
  return (
    <View style={{ gap: space.md }}>
      <Txt variant="field">Give numbers to</Txt>
      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
        {people.map((p) => (
          <Chip key={p.id} label={p.name} selected={chosen.includes(p.id)} onPress={() => setChosen((c) => (c.includes(p.id) ? c.filter((x) => x !== p.id) : [...c, p.id]))} />
        ))}
      </Row>
      <Field label="How many numbers each" value={each} onChangeText={setEach} keyboardType="number-pad" placeholder={chosen.length ? `Up to ${n(Math.floor(list.free / chosen.length))}` : '100'} />
      <Button
        title={chosen.length && count ? `Assign ${n(chosen.length * count)} numbers` : 'Assign'}
        loading={busy}
        disabled={!chosen.length || !count || chosen.length * count > list.free}
        onPress={() => void run(() => api(`/call-lists/${list.id}/assign`, { body: { people: chosen.map((userId) => ({ userId, count })) } }))}
      />
      {data?.staff.length ? (
        <>
          <SectionHeader title="Who has numbers" />
          <SheetTable
            columns={[{ key: 'name', label: 'Staff' }, ...(['assigned', 'called', 'left', 'interested', 'followUp'] as const).map((key) => ({ key, label: { assigned: 'Given', called: 'Called', left: 'Left', interested: 'Interested', followUp: 'Follow-up' }[key], type: 'num' as const }))]}
            rows={data.staff}
          />
          {data.staff.filter((s) => s.left > 0).map((s) => (
            <Button
              key={s.id}
              small
              kind="secondary"
              disabled={busy}
              title={`Take back ${n(s.left)} from ${s.name}`}
              onPress={() =>
                Alert.alert('Take back numbers?', `${s.name} has not called ${n(s.left)} numbers. They go back to the list.`, [
                  { text: 'Keep', style: 'cancel' },
                  { text: 'Take back', onPress: () => void run(() => api(`/call-lists/${list.id}/take-back`, { body: { userId: s.id } })) },
                ])
              }
            />
          ))}
          <SectionHeader title="Record" />
          <SheetTable columns={[{ key: 'date', label: 'When' }, { key: 'name', label: 'Staff' }, { key: 'action', label: 'What' }, { key: 'quantity', label: 'Numbers', type: 'num' }, { key: 'by', label: 'By' }]} rows={data.record} />
        </>
      ) : null}
    </View>
  );
}
