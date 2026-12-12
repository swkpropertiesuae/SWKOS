import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { Button, Chip, Field, Skeleton, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

import { KIND_LABEL, type DeskKind } from '../sales-desk';

interface Meta {
  kinds: { kind: DeskKind; label: string; hint: string; statuses: string[]; defaultStatus: string }[];
  stages: { code: string; label: string; step: number }[];
  purposes: string[];
  property_types: string[];
  noc_types: string[];
}
type Form = Record<string, string>;
const TEXT = ['title', 'purpose', 'stage', 'status', 'contact_name', 'contact_phone', 'contact_email', 'community', 'project', 'unit_ref', 'property_type', 'bedrooms', 'developer', 'noc_type', 'noc_ref', 'context', 'outcome', 'next_step'];
const toLocal = (iso: string | null) => {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(t) ? '' : new Date(t + 4 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
};
function fromLocal(s: string): string | null | undefined {
  const v = s.trim();
  if (!v) return null;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return undefined;
  const d = new Date(`${m[1]}T${m[2]!.padStart(2, '0')}:${m[3]}:00+04:00`);
  // "2026-02-30 25:00" matches the pattern but is not a real time: ask again instead of crashing.
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function Pick({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="field">{label}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {options.map((o) => (
          <Chip key={o} label={o} selected={value === o} onPress={() => onChange(o)} />
        ))}
      </View>
    </View>
  );
}

export default function DeskEntry() {
  const t = useTheme();
  const { id, kind: kindParam } = useLocalSearchParams<{ id: string; kind?: DeskKind }>();
  const isNew = id === 'new';
  const meta = useApi<Meta>('/api/sales-desk/meta');
  const [kind, setKind] = useState<DeskKind>(kindParam ?? 'deal');
  const [f, setF] = useState<Form>({});
  const [loaded, setLoaded] = useState(isNew);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isNew) return;
    api<{ row: Record<string, unknown> & { kind: DeskKind } }>(`/api/sales-desk/entries/${id}`)
      .then(({ row }) => {
        setKind(row.kind);
        const next: Form = {};
        for (const k of TEXT) next[k] = String(row[k] ?? '');
        next.price_aed = row.price_aed ? String(row.price_aed) : '';
        next.size_sqft = row.size_sqft ? String(row.size_sqft) : '';
        next.scheduled_at = toLocal((row.scheduled_at as string) ?? null);
        next.next_step_at = toLocal((row.next_step_at as string) ?? null);
        setF(next);
        setLoaded(true);
      })
      .catch((e) => Alert.alert('Could not open', (e as Error).message));
  }, [id, isNew]);

  const m = meta.data;
  if (!m || !loaded) return <Skeleton height={300} style={{ margin: space.xl }} />;
  const def = m.kinds.find((k) => k.kind === kind);
  const val = (k: string) => f[k] ?? '';
  const set = (k: string) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const stageLabel = (code: string) => {
    const s = m.stages.find((x) => x.code === code);
    return s ? `${s.step}. ${s.label}` : '';
  };

  const save = async () => {
    const body: Record<string, unknown> = {};
    // Send cleared fields too, so wiping a note or a next step on an existing entry is saved.
    for (const k of TEXT) if (f[k] !== undefined && (f[k] !== '' || !isNew)) body[k] = f[k];
    // An empty status or deal stage is not a valid choice: leave those unchanged.
    if (body.status === '') delete body.status;
    if (body.stage === '' && kind === 'deal') delete body.stage;
    for (const k of ['price_aed', 'size_sqft']) {
      if (f[k] === undefined) continue;
      const n = Number(String(f[k]).replace(/[, ]/g, ''));
      if (f[k] && !Number.isFinite(n)) return Alert.alert('Check the number');
      body[k] = f[k] ? n : null;
    }
    for (const k of ['scheduled_at', 'next_step_at']) {
      if (f[k] === undefined) continue;
      const iso = fromLocal(f[k]!);
      if (iso === undefined) return Alert.alert('Check the date', 'Use 2026-12-31 14:30 (Dubai time).');
      body[k] = iso;
    }
    setBusy(true);
    try {
      if (isNew) await api('/api/sales-desk/entries', { method: 'POST', body: { kind, ...body } });
      else await api(`/api/sales-desk/entries/${id}`, { method: 'PATCH', body });
      router.back();
    } catch (e) {
      Alert.alert('Not saved', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert('Delete this entry?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/api/sales-desk/entries/${id}`, { method: 'DELETE' });
            router.back();
          } catch (e) {
            Alert.alert('Could not delete', (e as Error).message);
          }
        },
      },
    ]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }}>
      <Stack.Screen options={{ title: isNew ? `New ${KIND_LABEL[kind].toLowerCase()}` : val('title') || KIND_LABEL[kind] }} />
      {def ? <Txt tone="muted">{def.hint}</Txt> : null}
      {kind !== 'contact' ? <Field label="Title (optional)" value={val('title')} onChangeText={set('title')} placeholder="Filled in for you if empty" /> : null}
      {def ? <Pick label="Status" options={def.statuses} value={val('status') || (isNew ? def.defaultStatus : '')} onChange={set('status')} /> : null}
      {kind === 'deal' ? (
        <Pick label="Pipeline stage" options={m.stages.map((s) => `${s.step}. ${s.label}`)} value={stageLabel(val('stage') || '03_lead')} onChange={(v) => set('stage')(m.stages.find((s) => `${s.step}. ${s.label}` === v)?.code ?? '')} />
      ) : null}
      {kind !== 'noc' ? <Pick label="Purpose" options={m.purposes} value={val('purpose')} onChange={set('purpose')} /> : null}
      {kind === 'contact' || kind === 'deal' || kind === 'viewing' ? (
        <>
          <Field label="Client name" value={val('contact_name')} onChangeText={set('contact_name')} />
          <Field label="Phone" value={val('contact_phone')} onChangeText={set('contact_phone')} keyboardType="phone-pad" />
        </>
      ) : null}
      <Field label="Community" value={val('community')} onChangeText={set('community')} />
      {kind !== 'contact' ? (
        <>
          <Field label="Project / building" value={val('project')} onChangeText={set('project')} />
          <Field label="Unit" value={val('unit_ref')} onChangeText={set('unit_ref')} />
        </>
      ) : null}
      {kind === 'inventory' || kind === 'deal' ? (
        <>
          <Pick label="Property type" options={m.property_types} value={val('property_type')} onChange={set('property_type')} />
          <Field label="Bedrooms" value={val('bedrooms')} onChangeText={set('bedrooms')} />
          <Field label="Size (sq ft)" value={val('size_sqft')} onChangeText={set('size_sqft')} keyboardType="numeric" />
          <Field label="Price (AED)" value={val('price_aed')} onChangeText={set('price_aed')} keyboardType="numeric" />
        </>
      ) : null}
      {kind === 'noc' ? (
        <>
          <Pick label="NOC type" options={m.noc_types} value={val('noc_type')} onChange={set('noc_type')} />
          <Field label="Reference" value={val('noc_ref')} onChangeText={set('noc_ref')} />
          <Field label="Developer" value={val('developer')} onChangeText={set('developer')} />
        </>
      ) : null}
      {kind === 'viewing' || kind === 'noc' ? <Field label={kind === 'viewing' ? 'Viewing date & time (Dubai)' : 'Applied on (Dubai)'} value={val('scheduled_at')} onChangeText={set('scheduled_at')} placeholder="2026-12-31 14:30" /> : null}
      <Field label="Context" value={val('context')} onChangeText={set('context')} multiline placeholder="What does the client need?" />
      {kind === 'viewing' || kind === 'deal' || kind === 'noc' ? <Field label="Outcome / feedback" value={val('outcome')} onChangeText={set('outcome')} multiline /> : null}
      <Field label="Next step" value={val('next_step')} onChangeText={set('next_step')} />
      <Field label="Next step on (Dubai)" value={val('next_step_at')} onChangeText={set('next_step_at')} placeholder="2026-12-31 11:00" />
      <Button title={isNew ? 'Save' : 'Save changes'} icon="check" loading={busy} onPress={() => void save()} />
      {!isNew ? <Button title="Delete" kind="danger" onPress={remove} /> : null}
    </ScrollView>
  );
}
