import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { Avatar, Button, Card, Chips, Field, Header, ListRow, Loading, SearchBar, SectionTitle, Segmented, Txt } from '@/components/ui';
import { apiPost, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space, useTheme } from '@/lib/theme';
import type { AssignLead } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Mode = 'masked' | 'unmasked';
interface Staff { id: number; name: string; designation?: string }

export default function AssignLeadScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const { boot } = useAuth();
  const pool = useApi<{ rows: AssignLead[]; staff: Staff[]; sees_contacts: boolean }>('/api/inside/assign/leads');
  const lead = pool.data?.rows.find((r) => String(r.id) === String(id));
  const [userId, setUserId] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>('masked');
  const [note, setNote] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ client_name: '', phone: '', email: '', community_area: '', property_interest: '', budget_band: '', source: 'Inside app', agent_brief: '', lead_category: '' });
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const staff = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (pool.data?.staff ?? []).filter((p) => !s || `${p.name} ${p.designation ?? ''}`.toLowerCase().includes(s)).slice(0, 40);
  }, [pool.data, q]);

  if (pool.loading) return <Loading />;

  const submit = async () => {
    setBusy(true);
    try {
      if (isNew) {
        if (!form.client_name.trim() || form.phone.trim().length < 6) throw new Error('Client name and phone are required');
        await apiPost('/api/inside/assign/leads', { ...form, ...(form.lead_category ? {} : { lead_category: undefined }), assign_to: userId, share_mode: mode });
      } else {
        if (!userId) throw new Error('Choose who should work this lead');
        await apiPost(`/api/inside/assign/leads/${id}`, { user_id: userId, share_mode: mode, note: note.trim() || undefined, send_chat_dm: true });
      }
      void pool.reload();
      router.back();
    } catch (e) {
      Alert.alert('Not saved', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const recall = () =>
    Alert.alert('Take this lead back?', 'The agent will lose access straight away.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Recall',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiPost(`/api/inside/assign/leads/${id}/recall`, {});
            void pool.reload();
            router.back();
          } catch (e) {
            Alert.alert('Could not recall', errorText(e));
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title={isNew ? 'New lead' : lead ? lead.vault_ref : 'Assign lead'} subtitle={isNew ? 'Saved in the SWK Vault' : lead?.assigned_user_name ? `With ${lead.assigned_user_name}` : 'Not assigned'} onBack={() => router.back()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}>
        {isNew ? (
          <Card style={{ gap: space.lg }}>
            <Field label="Client name" value={form.client_name} onChangeText={set('client_name')} />
            <Field label="Phone" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="+971 5x xxx xxxx" />
            <Field label="Email (optional)" value={form.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" />
            {boot?.lead_categories?.length ? <Chips label="Category" options={boot.lead_categories} value={form.lead_category} onChange={set('lead_category')} /> : null}
            <Field label="Area / community" value={form.community_area} onChangeText={set('community_area')} />
            <Field label="Looking for" value={form.property_interest} onChangeText={set('property_interest')} placeholder="2BR apartment to buy" />
            <Field label="Budget" value={form.budget_band} onChangeText={set('budget_band')} placeholder="AED 1.5M – 2M" />
            <Field label="Brief for the agent" value={form.agent_brief} onChangeText={set('agent_brief')} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} />
          </Card>
        ) : lead ? (
          <Card style={{ gap: 6 }}>
            <Txt variant="label">{[lead.community_area, lead.lead_category].filter(Boolean).join(' · ')}</Txt>
            <Txt variant="muted">{[lead.property_interest, lead.budget_band].filter(Boolean).join(' · ') || 'No preferences recorded'}</Txt>
            <Txt variant="small">Status: {lead.status}</Txt>
            {pool.data?.sees_contacts ? <Txt variant="small">Client: {lead.client_name} · {lead.phone}</Txt> : <Txt variant="small">Contact details stay hidden from you and the agent unless shared unmasked.</Txt>}
          </Card>
        ) : null}

        <SectionTitle>How should the agent see it?</SectionTitle>
        <Segmented<Mode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'masked', label: 'Masked' },
            { value: 'unmasked', label: 'Unmasked' },
          ]}
        />
        <Txt variant="muted">
          {mode === 'masked'
            ? 'The agent calls and messages through SWK Cloud PBX. The number is never shown.'
            : 'The agent sees the client name, number and email for this lead.'}
        </Txt>

        <SectionTitle>{isNew ? 'Assign to (optional)' : 'Assign to'}</SectionTitle>
        <SearchBar value={q} onChangeText={setQ} placeholder="Search team" />
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {staff.map((p) => (
            <ListRow
              key={p.id}
              title={p.name}
              subtitle={p.designation || 'SWK team'}
              bold={userId === p.id}
              left={<Avatar name={p.name} size={40} tone={userId === p.id ? t.success : undefined} />}
              right={userId === p.id ? <Txt color={t.success}>Selected</Txt> : null}
              onPress={() => setUserId(userId === p.id ? null : p.id)}
            />
          ))}
        </Card>
        {!isNew ? <Field label="Note for the agent (optional)" value={note} onChangeText={setNote} multiline style={{ minHeight: 72, textAlignVertical: 'top' }} /> : null}
        <Button label={isNew ? 'Save lead' : 'Assign lead'} icon="check" loading={busy} onPress={() => void submit()} />
        {!isNew && lead?.assigned_user_id ? <Button label="Recall from agent" tone="secondary" onPress={recall} /> : null}
      </ScrollView>
    </View>
  );
}
