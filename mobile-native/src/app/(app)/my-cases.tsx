import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, TextInput, View } from 'react-native';

import { FollowUpCard } from '@/components/follow-up-card';
import { Badge, Button, Card, EmptyState, ErrorBanner, Row, Segmented, Skeleton, Txt } from '@/components/ui';
import { aed } from '@/lib/format';
import { radius, space, useTheme } from '@/lib/theme';
import type { MyCaseFile, MyCases } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Tab = 'cases' | 'enquiries';
const STATE_TONE = { open: 'info', closed: 'success', lost: 'danger' } as const;

/** My cases (Betterway): your case files (deals) and enquiries in one place, with search. */
export default function MyCasesScreen() {
  const t = useTheme();
  const [tab, setTab] = useState<Tab>('cases');
  const [query, setQuery] = useState('');
  const { data, error, loading, refreshing, refresh, reload } = useApi<MyCases>('/my-cases', { pollMs: 90_000 });

  const needle = query.trim().toLowerCase();
  const digits = needle.replace(/\D/g, '');
  const hit = (text: string, phone: string) => !needle || text.toLowerCase().includes(needle) || (digits.length >= 3 && phone.replace(/\D/g, '').includes(digits));
  const cases = useMemo(
    () => (data?.cases ?? []).filter((c) => hit(`${c.client} ${c.ref} ${c.community} ${c.stage} ${c.dealType}`, c.phone)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data?.cases, needle],
  );
  const enquiries = useMemo(
    () => (data?.enquiries ?? []).filter((e) => hit(`${e.name} ${e.ref} ${e.source} ${e.area} ${e.status}`, e.phone)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data?.enquiries, needle],
  );

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <Txt variant="caption" tone="muted">
        {data?.scope === 'all' ? 'Case files and enquiries you oversee' : 'Only your own clients’ case files and enquiries'}
      </Txt>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'cases', label: `Case files${data ? ` · ${data.cases.length}` : ''}` },
          { value: 'enquiries', label: `Enquiries${data ? ` · ${data.enquiries.length}` : ''}` },
        ]}
      />
      <Row style={{ gap: space.sm }}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={tab === 'cases' ? 'Search client, reference, community…' : 'Search name, reference, source…'}
          placeholderTextColor={t.textFaint}
          autoCorrect={false}
          accessibilityLabel="Search my cases"
          style={{ flex: 1, borderWidth: 1, borderColor: t.border, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: t.text, backgroundColor: t.surface }}
        />
        <Button title="Enquiry" icon="plus" small onPress={() => router.push('/new-lead')} />
      </Row>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
    </View>
  );

  const common = {
    style: { flex: 1, backgroundColor: t.bg },
    contentContainerStyle: { padding: space.xl, paddingBottom: 60, gap: space.md },
    keyboardShouldPersistTaps: 'handled' as const,
    ListHeaderComponent: header,
    refreshControl: <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />,
  };
  const loadingView = loading && !data ? <Skeleton height={120} /> : undefined;

  return tab === 'cases' ? (
    <FlatList
      {...common}
      data={cases}
      keyExtractor={(c) => c.id}
      ListEmptyComponent={loadingView ?? <EmptyState icon="pipeline" title={needle ? 'No matches' : 'No case files'} body={needle ? undefined : 'Deals opened for your clients appear here.'} />}
      renderItem={({ item }) => <CaseCard c={item} showOwner={data?.scope === 'all'} />}
    />
  ) : (
    <FlatList
      {...common}
      data={enquiries}
      keyExtractor={(e) => e.id}
      ListEmptyComponent={loadingView ?? <EmptyState icon="personAdd" title={needle ? 'No matches' : 'No enquiries'} body={needle ? undefined : 'Enquiries you file appear here.'} />}
      renderItem={({ item }) => <FollowUpCard item={item} team={data?.scope === 'all'} onSaved={reload} />}
    />
  );
}

function CaseCard({ c, showOwner }: { c: MyCaseFile; showOwner: boolean }) {
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', gap: space.sm, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {c.client}
          </Txt>
          <Txt variant="caption" tone="faint" numberOfLines={1}>
            {[c.ref, c.openedAt && `opened ${c.openedAt}`, showOwner && c.ownerName].filter(Boolean).join(' · ')}
          </Txt>
        </View>
        <Badge label={c.stage || 'Open'} tone={STATE_TONE[c.state]} />
      </Row>
      <Txt variant="caption" tone="muted" style={{ marginTop: 6 }} numberOfLines={1}>
        {[c.valueAed ? aed(c.valueAed) : 'Value to be confirmed', c.dealType, c.community].filter(Boolean).join(' · ')}
      </Txt>
    </Card>
  );
}
