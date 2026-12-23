import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, Card, Chip, EmptyState, ErrorBanner, Row, ScreenHeader, Segmented, Skeleton, Txt } from '@/components/ui';
import { enquiryLine, waitLabel, type Enquiry, type EnquiryList, type EnquiryView } from '@/lib/enquiries';
import { aed, humanize, timeAgo } from '@/lib/format';
import { fontFor, space, useTheme } from '@/lib/theme';
import type { Lead } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const VIEWS: [EnquiryView, string][] = [
  ['waiting', 'Waiting'],
  ['open', 'Open'],
  ['closed', 'Closed'],
  ['all', 'All'],
];

/** Messages that came in from the website, live chat, portals and partners; and next to them every lead. */
export default function Enquiries() {
  const t = useTheme();
  const [tab, setTab] = useState<'enquiries' | 'leads'>('enquiries');
  const [view, setView] = useState<EnquiryView>('open');
  const [q, setQ] = useState('');
  const text = q.trim();
  const inbox = useApi<EnquiryList>(tab === 'enquiries' ? `/enquiries?view=${view}&q=${encodeURIComponent(text)}` : null, { pollMs: 30_000 });
  const leads = useApi<{ leads: Lead[]; todayCount?: number }>(tab === 'leads' ? '/crm/leads' : null, { pollMs: 90_000 });
  const active = tab === 'enquiries' ? inbox : leads;
  const rows = useMemo<(Enquiry | Lead)[]>(() => {
    if (tab === 'enquiries') return inbox.data?.rows ?? [];
    const needle = text.toLowerCase();
    return (leads.data?.leads ?? []).filter((l) => !needle || `${l.contact_name} ${l.reference_code} ${l.source_channel}`.toLowerCase().includes(needle));
  }, [tab, inbox.data, leads.data, text]);
  const waiting = inbox.data?.counts.waiting ?? 0;

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      keyboardShouldPersistTaps="handled"
      data={rows}
      keyExtractor={(l) => String(l.id)}
      refreshControl={<RefreshControl refreshing={active.refreshing} onRefresh={active.refresh} tintColor={t.primary} />}
      contentContainerStyle={{ paddingBottom: 130 }}
      ListHeaderComponent={
        <View>
          <ScreenHeader
            title="Enquiries"
            subtitle={tab === 'enquiries' ? (waiting ? `${waiting} waiting for an answer` : 'Everyone has been answered') : `${leads.data?.todayCount ?? 0} new today`}
            right={<Button small title="New lead" icon="plus" onPress={() => router.push('/new-lead')} />}
          />
          <View style={{ paddingHorizontal: space.xl, gap: space.md, paddingBottom: space.md }}>
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: 'enquiries', label: 'New enquiries' },
                { value: 'leads', label: 'All leads' },
              ]}
            />
            <Row style={{ height: 48, borderRadius: 24, paddingHorizontal: 16, gap: 10, backgroundColor: t.surface }}>
              <Icon name="search" size={18} color={t.primary} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Name, phone or number"
                placeholderTextColor={t.textMuted}
                accessibilityLabel="Search"
                autoCorrect={false}
                style={{ flex: 1, height: 48, fontSize: 15, fontFamily: fontFor(500), color: t.text }}
              />
            </Row>
            {tab === 'enquiries' ? (
              <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                {VIEWS.map(([k, label]) => (
                  <Chip key={k} label={`${label} ${inbox.data?.counts[k] ?? ''}`.trim()} selected={view === k} onPress={() => setView(k)} />
                ))}
              </Row>
            ) : null}
            {active.error && active.error.status !== 403 ? <ErrorBanner message={active.error.message} onRetry={active.reload} /> : null}
            {active.loading && !active.data ? [0, 1, 2].map((i) => <Skeleton key={i} height={92} />) : null}
          </View>
        </View>
      }
      ListEmptyComponent={
        active.loading ? undefined : active.error?.status === 403 ? (
          <EmptyState icon="lock" title="You do not have access" body="Ask the Owner if you need this page." />
        ) : (
          <EmptyState icon="inbox" title={text ? 'Nothing found' : view === 'waiting' && tab === 'enquiries' ? 'Everyone has been answered' : 'Nothing here yet'} body={text ? undefined : 'New enquiries appear by themselves and you get a pop-up.'} />
        )
      }
      renderItem={({ item }) => (
        <View style={{ paddingHorizontal: space.xl, paddingBottom: 10 }}>{'ref' in item ? <EnquiryCard e={item} /> : <LeadCard l={item} />}</View>
      )}
    />
  );
}

function EnquiryCard({ e }: { e: Enquiry }) {
  const wait = waitLabel(e);
  return (
    <Card onPress={() => router.push(`/enquiry/${e.id}`)} style={{ gap: 5 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
          {e.name}
        </Txt>
        <Badge label={wait.text} tone={wait.tone} />
      </Row>
      <Txt numberOfLines={2}>{e.lastMessage || 'No message'}</Txt>
      <Txt variant="caption" tone="muted" numberOfLines={1}>
        {enquiryLine(e)}
      </Txt>
    </Card>
  );
}

function LeadCard({ l }: { l: Lead }) {
  return (
    <Card onPress={() => router.push(`/records/leads/${l.id}` as never)} style={{ gap: 5 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
          {l.contact_name}
        </Txt>
        <Badge label={humanize(l.status)} tone={/won|converted/i.test(l.status) ? 'success' : /lost|junk/i.test(l.status) ? 'danger' : 'info'} />
      </Row>
      <Txt numberOfLines={1}>{[l.contact_phone_masked, l.property_price_aed ? aed(l.property_price_aed) : ''].filter(Boolean).join(' · ')}</Txt>
      <Txt variant="caption" tone="muted" numberOfLines={1}>
        {[l.reference_code, l.source_channel, timeAgo(l.created_at)].filter(Boolean).join(' · ')}
      </Txt>
    </Card>
  );
}
