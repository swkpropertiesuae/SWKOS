import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  SirenActionCapsule,
  SirenActivityCard,
  SirenAttributeStrip,
  SirenBentoPair,
  SirenDetailHeader,
  SirenMedallionSheet,
} from '@/components/siren-ui';
import { ActionCircle, Button, Card, Chips, Empty, Field, Loading, Sheet, Txt } from '@/components/ui';
import { apiPost, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, dubaiDate, dubaiIso, telHref } from '@/lib/format';
import { useLive } from '@/lib/live';
import { Brand, space, useTheme } from '@/lib/theme';
import type { Lead, LeadActivity, LeadRemark } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const FOLLOW_UPS = [
  { label: 'None', days: -1 },
  { label: 'Today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
] as const;

type DetailTab = 'profile' | 'activity';

export default function LeadDetail() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { boot, refreshBoot } = useAuth();
  const list = useApi<{ rows: Lead[] }>('/api/inside/leads');
  const tl = useApi<{ vault_ref: string; remarks: LeadRemark[]; activity: LeadActivity[] }>(`/api/inside/leads/${id}/timeline`);
  const lead = list.data?.rows.find((r) => String(r.id) === String(id));
  const [detailTab, setDetailTab] = useState<DetailTab>('profile');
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
        <SirenDetailHeader title="Vault Lead" verifiedLabel="SWK VAULT" onBack={() => router.back()} />
        <Empty icon="leads" title="Lead not available" body="It may have been recalled or reassigned." />
      </View>
    );
  }

  const open = lead.share_mode === 'unmasked' && !lead.is_hardcoded_masked;
  const title = open ? lead.client_name || lead.vault_ref : lead.vault_ref;

  const call = async (secondary = false) => {
    if (open) {
      const href = telHref(secondary ? lead.secondary_phone_display : lead.phone_display);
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
      await apiPost(`/api/inside/leads/${lead.id}/remarks`, {
        outcome,
        body: body.trim(),
        next_follow_up_at: next,
        ...(status ? { status } : {}),
      });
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
    ...(tl.data?.remarks ?? []).map((r) => ({
      key: `r${r.id}`,
      at: r.created_at,
      who: r.user_name,
      head: r.outcome,
      text: r.body,
      extra: r.next_follow_up_at ? `Follow up ${dateTime(r.next_follow_up_at)}` : '',
    })),
    ...(tl.data?.activity ?? []).map((a) => ({
      key: `a${a.id}`,
      at: a.created_at,
      who: a.user_name,
      head: `${a.channel} · ${a.status}`,
      text: a.summary,
      extra: '',
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={
          <RefreshControl
            refreshing={tl.refreshing}
            tintColor={t.brand}
            onRefresh={() => {
              void tl.refresh();
              void list.reload();
            }}
          />
        }
      >
        <SirenDetailHeader
          title={lead.vault_ref}
          verifiedLabel={open ? 'Full Details · SWK Vault' : 'Protected Lead · Masked'}
          onBack={() => router.back()}
          rightIcon="note"
          rightLabel="Add remark"
          onPressRight={() => setSheet('remark')}
        />

        <SirenMedallionSheet<DetailTab>
          medallionIcon={open ? 'leads' : 'shield'}
          medallionText={open ? title : undefined}
          medallionTone={open ? Brand.emerald : Brand.midnight}
          title={title}
          subtitle={lead.budget_band || lead.property_interest || 'Protected SWK Vault File'}
          tags={[lead.status, lead.lead_category, open ? 'Full Details' : 'Masked Vault']}
          tabs={[
            { value: 'profile', label: 'Lead Profile', icon: 'shield' },
            { value: 'activity', label: 'Remarks & History', icon: 'note' },
          ]}
          activeTab={detailTab}
          onTabChange={setDetailTab}
        >
          <SirenAttributeStrip
            items={[
              { icon: 'pin', tone: Brand.emerald, value: lead.community_area || 'Dubai', label: 'Area' },
              { icon: 'money', tone: Brand.gold, value: lead.budget_band || 'Dubai Property', label: 'Budget' },
              { icon: 'shield', tone: Brand.midnight, value: lead.source || 'Vault', label: 'Source' },
            ]}
          />

          <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 4 }}>
            <ActionCircle icon="call" label="Call" tone={t.success} onPress={() => void call(false)} disabled={!lead.has_phone} />
            {lead.has_secondary_phone ? (
              <ActionCircle icon="call" label="Alt. no." tone={t.success} onPress={() => void call(true)} />
            ) : null}
            <ActionCircle
              icon="chat"
              label="WhatsApp"
              tone={t.whatsapp}
              onPress={() => setSheet('whatsapp')}
              disabled={!lead.has_phone || !boot?.line.whatsapp_configured}
            />
            <ActionCircle
              icon="sms"
              label="SMS"
              tone={t.brand}
              onPress={() => setSheet('sms')}
              disabled={!lead.has_phone || !boot?.line.sms_enabled}
            />
            <ActionCircle icon="note" label="Remark" tone={Brand.gold} onPress={() => setSheet('remark')} />
          </View>

          <SirenBentoPair
            items={[
              {
                icon: 'call',
                tone: Brand.emerald,
                label: 'Phone',
                value: lead.phone_display || 'Hidden',
                subvalue: open ? 'Direct PBX ready' : 'Masked outreach',
              },
              {
                icon: open ? 'eye' : 'lock',
                tone: open ? Brand.emerald : Brand.midnight,
                label: 'Share Mode',
                value: open ? 'Unmasked' : 'Masked',
                subvalue: lead.shared_by_name ? `By ${lead.shared_by_name}` : 'SWK Vault',
              },
            ]}
          />

          {detailTab === 'profile' ? (
            <Card style={{ backgroundColor: '#F4F9FC', borderRadius: 22, gap: space.md }}>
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
                    <Txt variant="muted" style={{ width: 108 }}>
                      {k}
                    </Txt>
                    <Txt style={{ flex: 1 }} selectable>
                      {v}
                    </Txt>
                  </View>
                ))}
              {lead.agent_brief ? (
                <View style={{ gap: 4, marginTop: space.xs }}>
                  <Txt variant="label">Brief from your manager</Txt>
                  <Txt>{lead.agent_brief}</Txt>
                </View>
              ) : null}
            </Card>
          ) : tl.loading ? (
            <Loading />
          ) : items.length === 0 ? (
            <Empty
              icon="note"
              title="No remarks yet"
              body="After each call, add what the client said and when to follow up."
            />
          ) : (
            <View style={{ gap: 12 }}>
              {items.map((it) => (
                <SirenActivityCard
                  key={it.key}
                  icon="note"
                  tone={Brand.emerald}
                  orgTitle={it.who || lead.vault_ref}
                  verifiedText={it.extra || 'Recorded in SWK Vault'}
                  metaRight={dateTime(it.at)}
                  badgeIcon="checkCircle"
                  badgeTone={Brand.emerald}
                  headline={it.head}
                  subtitle={it.text || 'Activity logged'}
                  pills={[lead.status, open ? 'Unmasked' : 'Masked']}
                />
              ))}
            </View>
          )}
        </SirenMedallionSheet>
      </ScrollView>

      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingHorizontal: 18,
          paddingTop: 10,
          paddingBottom: Math.max(insets.bottom, 14),
          backgroundColor: 'rgba(255,255,255,0.94)',
          borderTopWidth: 1,
          borderTopColor: '#DBE9F1',
        }}
      >
        <SirenActionCapsule
          label="Call Vault Client"
          icon="call"
          loading={busy}
          disabled={!lead.has_phone || busy}
          onPress={() => void call(false)}
        />
      </View>

      <Sheet visible={sheet === 'remark'} onClose={() => setSheet(null)} title="Add remark">
        <Chips
          label="What happened?"
          options={boot?.remark_outcomes ?? ['Called', 'Connected', 'No answer', 'Note']}
          value={outcome}
          onChange={setOutcome}
        />
        <Field
          label="Remark"
          placeholder="What did the client say?"
          value={body}
          onChangeText={setBody}
          multiline
          style={{ minHeight: 96, textAlignVertical: 'top' }}
        />
        <Chips
          label="Update status (optional)"
          options={boot?.lead_statuses ?? []}
          value={status}
          onChange={(v) => setStatus(v === status ? '' : v)}
        />
        <Chips label="Follow up" options={FOLLOW_UPS.map((f) => f.label)} value={follow} onChange={setFollow} />
        {follow !== 'None' ? (
          <Field
            label="Time (Dubai, 24h)"
            value={followTime}
            onChangeText={setFollowTime}
            placeholder="11:00"
            keyboardType="numbers-and-punctuation"
          />
        ) : null}
        <Button label="Save remark" icon="check" loading={busy} onPress={() => void saveRemark()} />
      </Sheet>

      <Sheet visible={sheet === 'sms' || sheet === 'whatsapp'} onClose={() => setSheet(null)} title={sheet === 'sms' ? 'Send SMS' : 'Send WhatsApp'}>
        {!open ? (
          <Txt variant="muted">The number stays hidden. SWK sends the message for you and logs it on this lead.</Txt>
        ) : null}
        <Field
          label="Message"
          value={msg}
          onChangeText={setMsg}
          multiline
          placeholder="Hello, this is from SWK Properties…"
          style={{ minHeight: 120, textAlignVertical: 'top' }}
        />
        <Button
          label="Send"
          icon="send"
          tone={sheet === 'sms' ? 'primary' : 'whatsapp'}
          loading={busy}
          disabled={!msg.trim()}
          onPress={() => void sendMsg()}
        />
      </Sheet>
    </View>
  );
}
