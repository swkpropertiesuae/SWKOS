import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, View } from 'react-native';

import { Button, Card, Chips, Field, Header, Loading } from '@/components/ui';
import { api, apiDelete, apiPatch, apiPost, errorText } from '@/lib/api';
import { telHref } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import type { DeskEntry, DeskMeta } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Form = Record<string, string>;
const TEXT_KEYS = ['title', 'purpose', 'stage', 'status', 'contact_name', 'contact_phone', 'contact_email', 'community', 'project', 'unit_ref', 'property_type', 'bedrooms', 'developer', 'noc_type', 'noc_ref', 'context', 'outcome', 'next_step'] as const;

/** "2026-12-12 14:30" (Dubai) <-> ISO */
function toLocal(iso: string | null): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  return new Date(t + 4 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
}
function fromLocal(s: string): string | null | undefined {
  const v = s.trim();
  if (!v) return null;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return undefined;
  const d = new Date(`${m[1]}T${m[2]!.padStart(2, '0')}:${m[3]}:00+04:00`);
  // "2026-02-30 25:00" matches the pattern but is not a real time: treat it as a typo, do not crash.
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export default function DeskEntryScreen() {
  const t = useTheme();
  const { id, kind: kindParam } = useLocalSearchParams<{ id: string; kind?: DeskEntry['kind'] }>();
  const isNew = id === 'new';
  const meta = useApi<DeskMeta>('/api/sales-desk/meta');
  const [entry, setEntry] = useState<DeskEntry | null>(null);
  const [f, setF] = useState<Form>({});
  const [busy, setBusy] = useState(false);
  const kind = (entry?.kind ?? kindParam ?? 'deal') as DeskEntry['kind'];
  const def = meta.data?.kinds.find((k) => k.kind === kind);

  useEffect(() => {
    if (isNew) return;
    api<{ row: DeskEntry }>(`/api/sales-desk/entries/${id}`)
      .then(({ row }) => {
        setEntry(row);
        const next: Form = {};
        for (const k of TEXT_KEYS) next[k] = String(row[k] ?? '');
        next.size_sqft = row.size_sqft ? String(row.size_sqft) : '';
        next.price_aed = row.price_aed ? String(row.price_aed) : '';
        next.scheduled_at = toLocal(row.scheduled_at);
        next.next_step_at = toLocal(row.next_step_at);
        setF(next);
      })
      .catch((e) => Alert.alert('Could not open', errorText(e)));
  }, [id, isNew]);

  if (meta.loading || (!isNew && !entry)) return <Loading />;
  const set = (k: string) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const val = (k: string) => f[k] ?? '';

  const save = async () => {
    const body: Record<string, unknown> = {};
    for (const k of TEXT_KEYS) if (f[k] !== undefined) body[k] = f[k];
    for (const k of ['size_sqft', 'price_aed'] as const) {
      if (f[k] === undefined) continue;
      const n = Number(String(f[k]).replace(/[, ]/g, ''));
      body[k] = f[k] ? (Number.isFinite(n) ? n : NaN) : null;
      if (Number.isNaN(body[k])) return Alert.alert('Check the number', `${k === 'price_aed' ? 'Price' : 'Size'} must be a number.`);
    }
    for (const k of ['scheduled_at', 'next_step_at'] as const) {
      if (f[k] === undefined) continue;
      const iso = fromLocal(f[k]);
      if (iso === undefined) return Alert.alert('Check the date', 'Use the format 2026-12-31 14:30 (Dubai time).');
      body[k] = iso;
    }
    if (body.status === '') delete body.status;
    if (body.stage === '' && kind === 'deal') delete body.stage;
    setBusy(true);
    try {
      if (isNew) await apiPost('/api/sales-desk/entries', { kind, ...body });
      else await apiPatch(`/api/sales-desk/entries/${id}`, body);
      router.back();
    } catch (e) {
      Alert.alert('Not saved', errorText(e));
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
            await apiDelete(`/api/sales-desk/entries/${id}`);
            router.back();
          } catch (e) {
            Alert.alert('Could not delete', errorText(e));
          }
        },
      },
    ]);

  const m = meta.data!;
  const place = (
    <>
      <Field label="Community" value={val('community')} onChangeText={set('community')} placeholder="Dubai Marina" />
      <Field label="Project / building" value={val('project')} onChangeText={set('project')} />
      <Field label="Unit" value={val('unit_ref')} onChangeText={set('unit_ref')} placeholder="1204" />
    </>
  );
  const contact = (
    <>
      <Field label="Client name" value={val('contact_name')} onChangeText={set('contact_name')} />
      <Field label="Phone" value={val('contact_phone')} onChangeText={set('contact_phone')} keyboardType="phone-pad" />
      {kind === 'contact' ? <Field label="Email" value={val('contact_email')} onChangeText={set('contact_email')} keyboardType="email-address" autoCapitalize="none" /> : null}
    </>
  );
  const phoneHref = telHref(val('contact_phone'));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title={isNew ? `New ${def?.label.toLowerCase() ?? 'entry'}` : entry!.title} subtitle={def?.hint} onBack={() => router.back()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}>
        <Card style={{ gap: space.lg }}>
          {kind !== 'contact' ? <Field label="Title (optional)" value={val('title')} onChangeText={set('title')} placeholder="We fill it in for you if empty" /> : null}
          {def ? <Chips label="Status" options={def.statuses} value={val('status') || (isNew ? def.defaultStatus : '')} onChange={set('status')} /> : null}
          {kind === 'deal' ? (
            <Chips
              label="Pipeline stage"
              options={m.stages.map((s) => `${s.step}. ${s.label}`)}
              value={(() => {
                const st = m.stages.find((s) => s.code === (val('stage') || '03_lead'));
                return st ? `${st.step}. ${st.label}` : '';
              })()}
              onChange={(v) => set('stage')(m.stages.find((s) => `${s.step}. ${s.label}` === v)?.code ?? '')}
            />
          ) : null}
          {kind !== 'noc' ? <Chips label="Purpose" options={m.purposes} value={val('purpose')} onChange={set('purpose')} /> : null}
        </Card>

        <Card style={{ gap: space.lg }}>
          {kind === 'contact' || kind === 'deal' || kind === 'viewing' ? contact : null}
          {kind !== 'contact' ? place : <Field label="Area of interest" value={val('community')} onChangeText={set('community')} />}
          {kind === 'inventory' || kind === 'deal' ? (
            <>
              <Chips label="Property type" options={m.property_types} value={val('property_type')} onChange={set('property_type')} />
              <Field label="Bedrooms" value={val('bedrooms')} onChangeText={set('bedrooms')} placeholder="Studio, 1, 2…" />
              <Field label="Size (sq ft)" value={val('size_sqft')} onChangeText={set('size_sqft')} keyboardType="numeric" />
              <Field label="Price (AED)" value={val('price_aed')} onChangeText={set('price_aed')} keyboardType="numeric" />
              <Field label="Developer" value={val('developer')} onChangeText={set('developer')} />
            </>
          ) : null}
          {kind === 'noc' ? (
            <>
              <Chips label="NOC type" options={m.noc_types} value={val('noc_type')} onChange={set('noc_type')} />
              <Field label="Reference number" value={val('noc_ref')} onChangeText={set('noc_ref')} />
              <Field label="Developer" value={val('developer')} onChangeText={set('developer')} />
            </>
          ) : null}
          {kind === 'viewing' || kind === 'noc' ? <Field label={kind === 'viewing' ? 'Viewing date & time (Dubai)' : 'Applied on (Dubai)'} value={val('scheduled_at')} onChangeText={set('scheduled_at')} placeholder="2026-12-31 14:30" /> : null}
        </Card>

        <Card style={{ gap: space.lg }}>
          <Field label="Context" value={val('context')} onChangeText={set('context')} multiline placeholder="What does the client need? Anything to remember?" style={{ minHeight: 88, textAlignVertical: 'top' }} />
          {kind === 'viewing' || kind === 'deal' || kind === 'noc' ? <Field label="Outcome / feedback" value={val('outcome')} onChangeText={set('outcome')} multiline style={{ minHeight: 64, textAlignVertical: 'top' }} /> : null}
          <Field label="Next step" value={val('next_step')} onChangeText={set('next_step')} placeholder="Send offer, book second viewing…" />
          <Field label="Next step on (Dubai)" value={val('next_step_at')} onChangeText={set('next_step_at')} placeholder="2026-12-31 11:00" />
        </Card>

        <Button label={isNew ? 'Save' : 'Save changes'} icon="check" loading={busy} onPress={() => void save()} />
        {phoneHref && !isNew ? <Button label="Call client" icon="call" tone="success" onPress={() => void Linking.openURL(phoneHref)} /> : null}
        {!isNew ? <Button label="Delete" tone="secondary" onPress={remove} /> : null}
      </ScrollView>
    </View>
  );
}
