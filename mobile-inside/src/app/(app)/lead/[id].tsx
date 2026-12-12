import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, View } from 'react-native';

import { ActionCircle, Button, Card, Chips, Empty, Field, Header, Loading, Pill, SectionTitle, Sheet, Txt } from '@/components/ui';
import { apiPost, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, dubaiDate, dubaiIso, telHref } from '@/lib/format';
import { useLive } from '@/lib/live';
import { statusTone } from '@/lib/status';
import { space, useTheme } from '@/lib/theme';
import type { Lead, LeadActivity, LeadRemark } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const FOLLOW_UPS = [
  { label: 'None', days: -1 },
  { label: 'Today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
] as const;

export default function LeadDetail() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { boot, refreshBoot } = useAuth();
  const list = useApi<{ rows: Lead[] }>('/api/inside/leads');
  const tl = useApi<{ vault_ref: string; remarks: LeadRemark[]; activity: LeadActivity[] }>(`/api/inside/leads/${id}/timeline`);
  const lead = list.data?.rows.find((r) => String(r.id) === String(id));
  const [sheet, setSheet] = useState<null | 'remark' | 'sms' | 'whatsapp'>(null);
  const [outcome, setOutcome] = useState('Note');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState('');
  const [follow, setFollow] = useState<(typeof FOLLOW_UPS)[number]['label']>('None');
  const [followTime, setFollowTime] = useState('11:00');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useLive((e) => {
    if (e.event === 'inside' && String(e.data?.lead_id ?? '') === String(id)) {
      void tl.reload();
      void list.reload();
    }
  });

  if (list.loading && !lead) return <Loading />;
  if (!lead) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Header title="Lead" onBack={() => router.back()} />
        <Empty icon="leads" title="Lead not available" body="It may have been recalled or reassigned." />
      </View>
    );
  }

  const open = lead.share_mode === 'unmasked' && !lead.is_hardcoded_masked;
  const title = open ? lead.client_name || lead.vault_ref : `${lead.vault_ref}`;

  const call = async (secondary = false) => {
    if (open) {
      const href = telHref(secondary ? lead.secondary_phone_display : lead.phone_display);
      // Unmasked leads still go through the Cloud PBX so the call is logged; the phone dialer is the fallback.
      try {
        const r = await apiPost<{ message?: string }>(`/api/inside/vault/my/${lead.id}/call`, { use_secondary: secondary });
        Alert.alert('Calling', r.message || 'Answer your phone to connect.');
      } catch (e) {
        if (href) void Linking.openURL(href);
        else Alert.alert('Could not call', errorText(e));
      }
    } else {
      try {
        const r = await apiPost<{ message?: string }>(`/api/inside/vault/my/${lead.id}/call`, { use_secondary: secondary });
        Alert.alert('Calling', r.message || 'SWK Cloud PBX is ringing your phone. Answer to connect to the client.');
      } catch (e) {
        Alert.alert('Could not call', errorText(e));
        return;
      }
    }
    setOutcome('Called');
    setTimeout(() => setSheet('remark'), 600);
    void tl.reload();
  };

  const sendMsg = async () => {
    if (!msg.trim()) return;
    setBusy(true);
    try {
      await apiPost(`/api/inside/vault/my/${lead.id}/${sheet === 'sms' ? 'sms' : 'whatsapp'}`, { message: msg.trim() });
      setMsg('');
      setSheet(null);
      void tl.reload();
      void list.reload();
    } catch (e) {
      Alert.alert('Not sent', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const saveRemark = async () => {
    const f = FOLLOW_UPS.find((x) => x.label === follow)!;
    const next = f.days >= 0 ? dubaiIso(dubaiDate(f.days), followTime) : null;
    if (f.days >= 0 && !next) {
      Alert.alert('Check the time', 'Use 24-hour time, for example 14:30.');
      return;
    }
    setBusy(true);
    try {
      await apiPost(`/api/inside/leads/${lead.id}/remarks`, { outcome, body: body.trim(), next_follow_up_at: next, ...(status ? { status } : {}) });
      setBody('');
      setStatus('');
      setFollow('None');
      setOutcome('Note');
      setSheet(null);
      void tl.reload();
      void list.reload();
      void refreshBoot().catch(() => {});
    } catch (e) {
      Alert.alert('Not saved', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const items = [
    ...(tl.data?.remarks ?? []).map((r) => ({ key: `r${r.id}`, at: r.created_at, who: r.user_name, head: r.outcome, text: r.body, extra: r.next_follow_up_at ? `Follow up ${dateTime(r.next_follow_up_at)}` : '' })),
    ...(tl.data?.activity ?? []).map((a) => ({ key: `a${a.id}`, at: a.created_at, who: a.user_name, head: `${a.channel} · ${a.status}`, text: a.summary, extra: '' })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title={title} subtitle={open ? lead.vault_ref : 'Protected lead · number hidden'} onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 48 }}
        refreshControl={<RefreshControl refreshing={tl.refreshing} onRefresh={() => { void tl.refresh(); void list.reload(); }} />}
      >
        <View style={{ padding: space.xl, gap: space.lg }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Pill label={lead.status} tone={statusTone(lead.status, t)} />
            <Pill label={lead.lead_category} />
            <Pill label={open ? 'Full details' : 'Masked'} tone={open ? t.success : t.textMuted} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
            <ActionCircle icon="call" label="Call" tone={t.success} onPress={() => void call(false)} disabled={!lead.has_phone} />
            {lead.has_secondary_phone ? <ActionCircle icon="call" label="Alt. no." tone={t.success} onPress={() => void call(true)} /> : null}
            <ActionCircle icon="chat" label="WhatsApp" tone={t.whatsapp} onPress={() => setSheet('whatsapp')} disabled={!lead.has_phone || !boot?.line.whatsapp_configured} />
            <ActionCircle icon="sms" label="SMS" tone={t.accent} onPress={() => setSheet('sms')} disabled={!lead.has_phone || !boot?.line.sms_enabled} />
            <ActionCircle icon="note" label="Remark" onPress={() => setSheet('remark')} />
          </View>
        </View>

        <SectionTitle>Details</SectionTitle>
        <Card style={{ marginHorizontal: space.lg, gap: space.md }}>
          {[
            ['Client', open ? lead.client_name : 'Hidden by SWK Vault'],
            ['Phone', open ? lead.phone_display : lead.phone_display || 'Hidden'],
            ...(open && lead.email_display ? [['Email', lead.email_display]] : []),
            ['Area', lead.community_area],
            ['Looking for', lead.property_interest],
            ['Budget', lead.budget_band],
            ...(open && lead.exact_unit_display ? [['Unit', lead.exact_unit_display]] : []),
            ['Source', lead.source],
            ['Assigned by', lead.shared_by_name],
          ]
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', gap: space.md }}>
                <Txt variant="muted" style={{ width: 104 }}>
                  {k}
                </Txt>
                <Txt style={{ flex: 1 }} selectable>
                  {v}
                </Txt>
              </View>
            ))}
          {lead.agent_brief ? (
            <View style={{ gap: 4, marginTop: space.sm }}>
              <Txt variant="label">Brief from your manager</Txt>
              <Txt>{lead.agent_brief}</Txt>
            </View>
          ) : null}
        </Card>

        <SectionTitle>Remarks & history</SectionTitle>
        {tl.loading ? (
          <Loading />
        ) : items.length === 0 ? (
          <Empty icon="note" title="No remarks yet" body="After each call, add what the client said and when to follow up." />
        ) : (
          <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
            {items.map((it) => (
              <Card key={it.key} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                  <Txt variant="label" style={{ flex: 1 }}>
                    {it.head}
                  </Txt>
                  <Txt variant="small">{dateTime(it.at)}</Txt>
                </View>
                {it.text ? <Txt>{it.text}</Txt> : null}
                <Txt variant="small">
                  {it.who}
                  {it.extra ? ` · ${it.extra}` : ''}
                </Txt>
              </Card>
            ))}
          </View>
        )}
      </ScrollView>

      <Sheet visible={sheet === 'remark'} onClose={() => setSheet(null)} title="Add remark">
        <Chips label="What happened?" options={boot?.remark_outcomes ?? ['Called', 'Connected', 'No answer', 'Note']} value={outcome} onChange={setOutcome} />
        <Field label="Remark" placeholder="What did the client say?" value={body} onChangeText={setBody} multiline style={{ minHeight: 96, textAlignVertical: 'top' }} />
        <Chips label="Update status (optional)" options={boot?.lead_statuses ?? []} value={status} onChange={(v) => setStatus(v === status ? '' : v)} />
        <Chips label="Follow up" options={FOLLOW_UPS.map((f) => f.label)} value={follow} onChange={setFollow} />
        {follow !== 'None' ? <Field label="Time (Dubai, 24h)" value={followTime} onChangeText={setFollowTime} placeholder="11:00" keyboardType="numbers-and-punctuation" /> : null}
        <Button label="Save remark" icon="check" loading={busy} onPress={() => void saveRemark()} />
      </Sheet>

      <Sheet visible={sheet === 'sms' || sheet === 'whatsapp'} onClose={() => setSheet(null)} title={sheet === 'sms' ? 'Send SMS' : 'Send WhatsApp'}>
        {!open ? <Txt variant="muted">The number stays hidden. SWK sends the message for you and logs it on this lead.</Txt> : null}
        <Field label="Message" value={msg} onChangeText={setMsg} multiline placeholder="Hello, this is from SWK Properties…" style={{ minHeight: 120, textAlignVertical: 'top' }} />
        <Button label="Send" icon="send" tone={sheet === 'sms' ? 'primary' : 'whatsapp'} loading={busy} disabled={!msg.trim()} onPress={() => void sendMsg()} />
      </Sheet>
    </View>
  );
}
