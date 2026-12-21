import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, TextInput, View } from 'react-native';

import { FollowUpCard } from '@/components/follow-up-card';
import { Chip, EmptyState, ErrorBanner, Row, Segmented, Skeleton, Txt } from '@/components/ui';
import { isSupervisor, useAuth } from '@/lib/auth';
import { radius, space, useTheme } from '@/lib/theme';
import type { FollowUpBucket, FollowUpsResponse } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const BUCKETS: { key: FollowUpBucket; label: string }[] = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'dueToday', label: 'Today' },
  { key: 'later', label: 'Later' },
  { key: 'noDate', label: 'No date' },
];

/** Follow-ups — open enquiries by next follow-up date, Mine / Team (Betterway Follow-ups screen). */
export default function FollowUpsScreen() {
  const t = useTheme();
  const { user } = useAuth();
  const [scope, setScope] = useState<'mine' | 'team'>('mine');
  const [bucket, setBucket] = useState<FollowUpBucket>('overdue');
  const [query, setQuery] = useState('');
  const { data, error, loading, refreshing, refresh, reload } = useApi<FollowUpsResponse>(
    `/follow-ups${scope === 'team' ? '?scope=team' : ''}`,
  );

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const digits = needle.replace(/\D/g, '');
    return (data?.items ?? []).filter(
      (i) =>
        i.bucket === bucket &&
        (!needle ||
          `${i.name} ${i.ref} ${i.area} ${i.source}`.toLowerCase().includes(needle) ||
          (digits.length >= 3 && i.phone.replace(/\D/g, '').includes(digits))),
    );
  }, [bucket, data?.items, query]);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <Txt variant="caption" tone="muted">
        {scope === 'team' ? 'All open enquiries' : 'Your open enquiries'}, by next follow-up date
      </Txt>
      {data?.canSeeTeam || isSupervisor(user) ? (
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'mine', label: 'Mine' },
            { value: 'team', label: 'Team' },
          ]}
        />
      ) : null}
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search name, reference, phone…"
        placeholderTextColor={t.textFaint}
        accessibilityLabel="Search follow-ups"
        style={[st.search, { borderColor: t.border, color: t.text, backgroundColor: t.surface }]}
      />
      <Row style={{ gap: 6, flexWrap: 'wrap' }}>
        {BUCKETS.map((b) => (
          <Chip key={b.key} label={b.label} count={data?.counts[b.key]} selected={bucket === b.key} onPress={() => setBucket(b.key)} />
        ))}
      </Row>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.md }}
      data={loading && !data ? [] : items}
      keyExtractor={(i) => i.id}
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}
      ListEmptyComponent={
        loading && !data ? (
          <Skeleton height={140} />
        ) : (
          <EmptyState
            icon="checkCircle"
            title="Nothing here"
            body={bucket === 'overdue' && !query ? 'No overdue follow-ups.' : undefined}
          />
        )
      }
      renderItem={({ item }) => <FollowUpCard item={item} team={scope === 'team'} onSaved={reload} />}
    />
  );
}

const st = StyleSheet.create({
  search: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
});
