import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, View } from 'react-native';

import { Badge, Button, Card, Chip, Field, SectionHeader, Skeleton, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { COMMISSION_FROM, COMMISSION_STATUSES, LINE_PERMITS, LINE_STAGES, LOST_REASONS, lineOf } from '@/lib/shared/business-lines';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

import { KIND_LABEL, type DeskEntry as DeskRow, type DeskKind } from '../sales-desk';

interface Meta {
  kinds: { kind: DeskKind; label: string; hint: string; statuses: string[]; defaultStatus: string }[];
  stages: { code: string; label: string; step: number }[];
  purposes: string[];
  property_types: string[];
  noc_types: string[];
  lines: string[];
  staff: { id: number; name: string }[];
  handler_only?: boolean;
}
type Form = Record<string, string>;
/** Deal Closed / inventory sheet details (saved in `extra`). Numbers and yes/no are typed as text here and converted on save. */
const EXTRA_NUM = ['client_paid_pct', 'commission_pct', 'cashback_pct', 'advisor_pct', 'closed_amount', 'original_price'];
const EXTRA_BOOL = ['spa_signed', 'balcony'];
const toNum = (v: string | undefined) => (v ? Number(String(v).replace(/[, %]/g, '')) : NaN);
const TEXT = ['title', 'purpose', 'stage', 'status', 'contact_name', 'contact_phone', 'contact_email', 'community', 'project', 'unit_ref', 'property_type', 'bedrooms', 'developer', 'noc_type', 'noc_ref', 'context', 'outcome', 'next_step', 'inventory_ref', 'options_shown', 'lost_reason', 'commission_from', 'commission_status', 'authority', 'expires_at'];
/** Fields a colleague handling someone else's NOC may change (the server ignores the rest). */
const HANDLER_FIELDS = ['status', 'noc_ref', 'outcome', 'expires_at', 'next_step', 'next_step_at'];
/** Prefill a new entry from the screen that opened it (inventory "Start deal", "Apply for permit"). */
const PREFILL = ['purpose', 'inventory_ref', 'project', 'community', 'unit_ref', 'property_type', 'bedrooms', 'price_aed', 'noc_type', 'authority', 'title'];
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

function Pick({ label, options, value, onChange }: { label: string; options: readonly string[]; value: string; onChange: (v: string) => void }) {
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
  const params = useLocalSearchParams<Record<string, string>>();
  const { id, kind: kindParam, parent_id: parentParam } = params as { id: string; kind?: DeskKind; parent_id?: string };
  const isNew = id === 'new';
  const meta = useApi<Meta>('/api/sales-desk/meta');
  const [kind, setKind] = useState<DeskKind>(kindParam ?? 'deal');
  const [f, setF] = useState<Form>(() => (isNew ? Object.fromEntries(PREFILL.filter((k) => params[k]).map((k) => [k, String(params[k])])) : {}));
  const [x, setX] = useState<Form>({});
  const [num, setNum] = useState<{ assigned_to: number | null; parent_id: number | null }>({ assigned_to: null, parent_id: parentParam ? Number(parentParam) : null });
  const permits = useApi<{ rows: DeskRow[] }>(!isNew && kind === 'deal' ? `/api/sales-desk/entries?parent_id=${id}` : null);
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
        next.commission_aed = row.commission_aed ? String(row.commission_aed) : '';
        next.expires_at = String(row.expires_at ?? '').slice(0, 10);
        setNum({ assigned_to: (row.assigned_to as number | null) ?? null, parent_id: (row.parent_id as number | null) ?? null });
        setX(Object.fromEntries(Object.entries((row.extra as Record<string, unknown>) ?? {}).map(([k, v]) => [k, typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v == null ? '' : String(v)])));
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
  const line = lineOf(val('purpose'));
  const stages = line ? LINE_STAGES[line] : m.stages.map((s) => ({ ...s, gate: '' }));
  const stageLabel = (code: string) => {
    const s = stages.find((x) => x.code === code);
    return s ? `${s.step}. ${s.label}` : '';
  };
  const curStage = stages.find((x) => x.code === (val('stage') || '03_lead'));
  const nextStage = curStage ? stages[curStage.step] : undefined;
  const handler = !!m.handler_only;
  const phone = val('contact_phone').replace(/[^\d+]/g, '');
  const staffName = (uid: number | null) => m.staff.find((u) => u.id === uid)?.name ?? '';
  const xv = (k: string) => x[k] ?? '';
  const setx = (k: string) => (v: string) => setX((p) => ({ ...p, [k]: v }));
  // Deal Closed sheet maths: deal commission % of price, less the amount returned to the client, split advisor / SWK.
  const price = toNum(val('price_aed'));
  const gross = price * (toNum(xv('commission_pct')) || 0) / 100;
  const cashback = price * (toNum(xv('cashback_pct')) || 0) / 100;
  const netCalc = Math.max(0, Math.round(gross - cashback));
  const netNow = toNum(val('commission_aed')) || 0;
  const advisorShare = Math.round(netNow * (toNum(xv('advisor_pct')) || 0) / 100);
  const money = (n: number) => `AED ${Math.round(n).toLocaleString('en-AE')}`;

  const save = async () => {
    const body: Record<string, unknown> = {};
    // Send cleared fields too, so wiping a note or a next step on an existing entry is saved.
    for (const k of TEXT) if (f[k] !== undefined && (f[k] !== '' || !isNew)) body[k] = f[k];
    if (body.expires_at === '') body.expires_at = null;
    if (num.assigned_to !== null || !isNew) body.assigned_to = num.assigned_to;
    if (isNew && num.parent_id) body.parent_id = num.parent_id;
    // An empty status or deal stage is not a valid choice: leave those unchanged.
    if (body.status === '') delete body.status;
    if (body.stage === '' && kind === 'deal') delete body.stage;
    for (const k of ['price_aed', 'size_sqft', 'commission_aed']) {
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
    const extra: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x)) {
      if (EXTRA_BOOL.includes(k)) extra[k] = v === 'Yes';
      else if (EXTRA_NUM.includes(k)) {
        if (v && !Number.isFinite(toNum(v))) return Alert.alert('Check the number', k.replace(/_/g, ' '));
        extra[k] = v ? toNum(v) : null;
      } else extra[k] = v;
    }
    if (Object.keys(extra).length) body.extra = extra;
    if (handler) for (const k of Object.keys(body)) if (!HANDLER_FIELDS.includes(k)) delete body[k];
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

  const advance = async () => {
    if (!nextStage) return;
    setBusy(true);
    try {
      await api(`/api/sales-desk/entries/${id}`, { method: 'PATCH', body: { stage: nextStage.code } });
      setF((p) => ({ ...p, stage: nextStage.code }));
    } catch (e) {
      Alert.alert('Not moved', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const applyPermit = (type: string, authority: string) =>
    router.push({ pathname: '/desk/[id]', params: { id: 'new', kind: 'noc', parent_id: id, purpose: val('purpose'), noc_type: type, authority, project: val('project'), community: val('community'), unit_ref: val('unit_ref') } });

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

  if (handler)
    return (
      <ScrollView style={{ flex: 1, backgroundColor: t.bg }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }}>
        <Stack.Screen options={{ title: val('title') || KIND_LABEL[kind] }} />
        <Card style={{ gap: 4 }}>
          <Txt variant="bodyStrong">{val('noc_type') || val('title')}</Txt>
          <Txt variant="caption" tone="muted">
            {[val('authority'), val('project'), val('community'), val('unit_ref')].filter(Boolean).join(' · ')}
          </Txt>
          {val('context') ? <Txt variant="caption">{val('context')}</Txt> : null}
        </Card>
        {def ? <Pick label="Status" options={def.statuses} value={val('status')} onChange={set('status')} /> : null}
        <Field label="Reference / application no." value={val('noc_ref')} onChangeText={set('noc_ref')} />
        <Field label="Valid until (YYYY-MM-DD)" value={val('expires_at')} onChangeText={set('expires_at')} placeholder="2027-03-31" />
        <Field label="Outcome / remarks" value={val('outcome')} onChangeText={set('outcome')} multiline />
        <Field label="Next step" value={val('next_step')} onChangeText={set('next_step')} />
        <Button title="Save changes" icon="check" loading={busy} onPress={() => void save()} />
      </ScrollView>
    );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }}>
      <Stack.Screen options={{ title: isNew ? `New ${KIND_LABEL[kind].toLowerCase()}` : val('title') || KIND_LABEL[kind] }} />
      {def ? <Txt tone="muted">{def.hint}</Txt> : null}
      {phone ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <Button small kind="secondary" icon="call" title="Call" onPress={() => void Linking.openURL(`tel:${phone}`)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button small kind="secondary" icon="chat" title="WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/${phone.replace(/\D/g, '')}`)} />
          </View>
        </View>
      ) : null}
      {kind !== 'contact' ? <Field label="Title (optional)" value={val('title')} onChangeText={set('title')} placeholder="Filled in for you if empty" /> : null}
      {def ? <Pick label="Status" options={def.statuses} value={val('status') || (isNew ? def.defaultStatus : '')} onChange={set('status')} /> : null}
      <Pick label="Business line" options={m.lines ?? m.purposes} value={line ?? val('purpose')} onChange={set('purpose')} />
      {kind === 'deal' ? (
        <>
          <Pick label="Pipeline stage" options={stages.map((s) => `${s.step}. ${s.label}`)} value={stageLabel(val('stage') || '03_lead')} onChange={(v) => set('stage')(stages.find((s) => `${s.step}. ${s.label}` === v)?.code ?? '')} />
          {curStage?.gate ? <Txt variant="caption" tone="muted">{`To pass this stage: ${curStage.gate}`}</Txt> : null}
          {!isNew && nextStage ? <Button small kind="secondary" icon="arrow" title={`Move to ${nextStage.step}. ${nextStage.label}`} loading={busy} onPress={() => void advance()} /> : null}
          {val('status') === 'Lost' ? <Pick label="Why not interested?" options={LOST_REASONS} value={val('lost_reason')} onChange={set('lost_reason')} /> : null}
          {val('inventory_ref') ? <Badge label={`Unit from ${val('inventory_ref').startsWith('desk:') ? 'Sales Desk listing' : 'SWK OS inventory'}`} tone="info" style={{ alignSelf: 'flex-start' }} /> : null}
          <Field label="Other options shown" value={val('options_shown')} onChangeText={set('options_shown')} multiline placeholder="Units shown besides this one" />
        </>
      ) : null}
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
          <Field label={line === 'Leasing' ? 'Rent (AED / year)' : 'Price (AED)'} value={val('price_aed')} onChangeText={set('price_aed')} keyboardType="numeric" />
        </>
      ) : null}
      {kind === 'inventory' ? (
        <>
          <Pick label="Direct from" options={['Direct owner', 'Developer', 'Management', '3rd-party agent']} value={xv('source_from')} onChange={setx('source_from')} />
          {xv('source_from') === '3rd-party agent' ? <Field label="3rd-party agency / agent" value={xv('third_party_name')} onChangeText={setx('third_party_name')} /> : null}
          <Field label="Original price (AED)" value={xv('original_price')} onChangeText={setx('original_price')} keyboardType="numeric" />
          <Field label="View" value={xv('view')} onChangeText={setx('view')} placeholder="Sea, Burj, community, pool…" />
          <Pick label="Washrooms" options={['1', '2', '3', '4', '5+']} value={xv('washrooms')} onChange={setx('washrooms')} />
          <Pick label="Balcony" options={['Yes', 'No']} value={xv('balcony')} onChange={setx('balcony')} />
          <Field label="Building age" value={xv('building_age')} onChangeText={setx('building_age')} placeholder="e.g. 5 years, new" />
          {line === 'Leasing' || line === 'Commercial' ? <Pick label="Cheques" options={['1', '2', '4', '6', '12']} value={xv('cheques')} onChange={setx('cheques')} /> : null}
        </>
      ) : null}
      {kind === 'noc' ? (
        <>
          <Pick label="NOC type" options={m.noc_types} value={val('noc_type')} onChange={set('noc_type')} />
          <Field label="Reference" value={val('noc_ref')} onChangeText={set('noc_ref')} />
          <Field label="Authority" value={val('authority')} onChangeText={set('authority')} placeholder="DLD, developer, building management…" />
          <Field label="Developer" value={val('developer')} onChangeText={set('developer')} />
          <Pick label="Concerned person (applies for it)" options={m.staff.map((u) => u.name)} value={staffName(num.assigned_to)} onChange={(v) => setNum((p) => ({ ...p, assigned_to: m.staff.find((u) => u.name === v)?.id ?? null }))} />
          <Field label="Valid until (YYYY-MM-DD)" value={val('expires_at')} onChangeText={set('expires_at')} placeholder="2027-03-31" />
        </>
      ) : null}
      {kind === 'viewing' || kind === 'noc' ? <Field label={kind === 'viewing' ? 'Viewing date & time (Dubai)' : 'Applied on (Dubai)'} value={val('scheduled_at')} onChangeText={set('scheduled_at')} placeholder="2026-12-31 14:30" /> : null}
      <Field label="Context" value={val('context')} onChangeText={set('context')} multiline placeholder="What does the client need?" />
      {kind === 'viewing' || kind === 'deal' || kind === 'noc' ? <Field label="Outcome / feedback" value={val('outcome')} onChangeText={set('outcome')} multiline /> : null}
      <Field label="Next step" value={val('next_step')} onChangeText={set('next_step')} />
      <Field label="Next step on (Dubai)" value={val('next_step_at')} onChangeText={set('next_step_at')} placeholder="2026-12-31 11:00" />
      {kind === 'deal' ? (
        <>
          <SectionHeader title="Closing details" />
          <Field label="Client nationality" value={xv('client_nationality')} onChangeText={setx('client_nationality')} />
          <Pick label="Client ID" options={['Emirates ID', 'Passport']} value={xv('client_id_type')} onChange={setx('client_id_type')} />
          {xv('client_id_type') ? <Field label={`${xv('client_id_type')} number`} value={xv('client_id_no')} onChangeText={setx('client_id_no')} autoCapitalize="characters" /> : null}
          <Field label="Developer" value={val('developer')} onChangeText={set('developer')} />
          {line !== 'Leasing' ? (
            <>
              <Field label="Payment plan" value={xv('payment_plan')} onChangeText={setx('payment_plan')} placeholder="e.g. 60/40, 1% monthly" />
              <Field label="Client paid (%)" value={xv('client_paid_pct')} onChangeText={setx('client_paid_pct')} keyboardType="numeric" />
              <Pick label="SPA signed" options={['Yes', 'No']} value={xv('spa_signed')} onChange={setx('spa_signed')} />
            </>
          ) : null}
          <Field label="Closed amount (AED)" value={xv('closed_amount')} onChangeText={setx('closed_amount')} keyboardType="numeric" />
          <Field label="Closed on (YYYY-MM-DD)" value={xv('closed_at')} onChangeText={setx('closed_at')} placeholder="2026-12-31" />
          <SectionHeader title="Commission" />
          <Field label="Deal commission (% of price)" value={xv('commission_pct')} onChangeText={setx('commission_pct')} keyboardType="numeric" />
          <Field label="Return to client (% of price)" value={xv('cashback_pct')} onChangeText={setx('cashback_pct')} keyboardType="numeric" />
          {netCalc > 0 && netCalc !== netNow ? (
            <Button small kind="secondary" title={`Use ${money(netCalc)} (${money(gross)} − ${money(cashback)} returned)`} onPress={() => set('commission_aed')(String(netCalc))} />
          ) : null}
          <Field label="Commission (AED)" value={val('commission_aed')} onChangeText={set('commission_aed')} keyboardType="numeric" />
          <Field label="Advisor share (%)" value={xv('advisor_pct')} onChangeText={setx('advisor_pct')} keyboardType="numeric" />
          {netNow > 0 && xv('advisor_pct') ? <Txt variant="caption" tone="muted">{`Advisor ${money(advisorShare)} · SWK ${money(netNow - advisorShare)}`}</Txt> : null}
          <Pick label="Commission from" options={line ? COMMISSION_FROM[line] : ['Buyer', 'Seller', 'Tenant', 'Landlord', 'Developer']} value={val('commission_from')} onChange={set('commission_from')} />
          <Pick label="Commission status" options={COMMISSION_STATUSES} value={val('commission_status')} onChange={set('commission_status')} />
        </>
      ) : null}
      <Button title={isNew ? 'Save' : 'Save changes'} icon="check" loading={busy} onPress={() => void save()} />
      {kind === 'deal' && !isNew ? (
        <>
          <SectionHeader title="NOCs & permits" />
          {(permits.data?.rows ?? []).map((p) => (
            <Card key={p.id} onPress={() => router.push({ pathname: '/desk/[id]', params: { id: String(p.id) } })} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt variant="bodyStrong" numberOfLines={1}>
                  {p.title}
                </Txt>
                <Txt variant="caption" tone="muted" numberOfLines={1}>
                  {(p as DeskRow & { assigned_name?: string }).assigned_name || p.agent_name}
                </Txt>
              </View>
              <Badge label={p.status} tone={/approved/i.test(p.status) ? 'success' : /rejected|expired/i.test(p.status) ? 'danger' : 'warning'} />
            </Card>
          ))}
          {line
            ? LINE_PERMITS[line]
                .filter((lp) => !(permits.data?.rows ?? []).some((r) => r.title.includes(lp.type)))
                .map((lp) => <Button key={lp.type} small kind="secondary" icon="plus" title={`Apply: ${lp.type}`} onPress={() => applyPermit(lp.type, lp.authority)} />)
            : <Txt tone="muted">Pick the business line to see the permits it needs.</Txt>}
        </>
      ) : null}
      {!isNew ? <Button title="Delete" kind="danger" onPress={remove} /> : null}
    </ScrollView>
  );
}
