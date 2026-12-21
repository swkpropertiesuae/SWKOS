import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { SirenActivityCard, SirenFilterPills } from '@/components/siren-ui';
import { EmptyState, ErrorBanner, ScreenHeader, Skeleton } from '@/components/ui';
import { APPROVAL_KIND, isOpen, waitingOnCoOwner } from '@/lib/approvals';
import { useAuth } from '@/lib/auth';
import { aed, humanize, timeAgo } from '@/lib/format';
import { Brand, space, useTheme } from '@/lib/theme';
import type { Approval } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Filter = 'open' | 'done';

function ApprovalGap() {
  return <View style={{ height: 12 }} />;
}

export default function Approvals() {
  const t = useTheme();
  const { user } = useAuth();
  const [filter, setFilter] = useState<Filter>('open');
  const { data, error, loading, refreshing, refresh, reload } = useApi<{ approvals: Approval[] }>('/approvals', {
    pollMs: 30_000,
  });
  const all = data?.approvals ?? [];
  const open = all.filter(isOpen);
  const decided = all.filter((a) => !isOpen(a));
  const list = filter === 'open' ? open : decided;

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      data={loading && !data ? [] : list}
      keyExtractor={(a) => a.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.brand} />}
      ListHeaderComponent={
        <View>
          <ScreenHeader subtitle="Owner Governance" title="Approvals" />
          <View style={{ paddingHorizontal: space.xl, gap: space.md, marginBottom: space.md }}>
            {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
            <SirenFilterPills
              items={[
                { key: 'open', label: 'Waiting', count: open.length },
                { key: 'done', label: 'Decided', count: decided.length },
              ]}
              selectedKey={filter}
              onSelect={(k) => setFilter(k as Filter)}
            />
            {loading && !data ? [0, 1, 2].map((i) => <Skeleton key={i} height={116} />) : null}
          </View>
        </View>
      }
      contentContainerStyle={{ paddingBottom: 130 }}
      ItemSeparatorComponent={ApprovalGap}
      ListEmptyComponent={
        loading ? undefined : (
          <EmptyState
            icon="approvals"
            title={filter === 'open' ? 'Nothing waiting on you' : 'No decisions yet'}
            body={
              filter === 'open'
                ? 'Payouts, expenses, withdrawals, leave and deletes that need an owner appear here.'
                : undefined
            }
          />
        )
      }
      renderItem={({ item: a }) => {
        const kind = APPROVAL_KIND[a.approval_kind] ?? { label: humanize(a.approval_kind), icon: 'note' as const };
        const waiting = waitingOnCoOwner(a, user?.id);
        const accent =
          a.approval_kind === 'DELETE_PURGE' ? t.danger : a.approval_mode === '2_OF_2' ? Brand.gold : Brand.teal;
        const subtitleParts = [
          Number(a.amount_aed) > 0 ? aed(a.amount_aed, false) : null,
          a.summary || null,
        ].filter(Boolean);
        const statusTag = waiting
          ? 'Waiting Co-Owner'
          : a.status === 'OWNER_1_APPROVED'
            ? 'Needs 2nd Owner'
            : humanize(a.status);

        return (
          <View style={{ paddingHorizontal: space.xl }}>
            <SirenActivityCard
              icon={kind.icon}
              accentColor={accent}
              eyebrow={kind.label}
              rightLabel={timeAgo(a.created_at)}
              headline={a.title}
              subtitle={subtitleParts.join(' · ') || 'Owner review required'}
              tags={[
                a.approval_mode === '2_OF_2' ? '2-of-2 Dual Owner' : '1-of-2 Co-Owner',
                statusTag,
                'SWK OS',
              ]}
              bookmarked={isOpen(a)}
              onPress={() => router.push({ pathname: '/approval/[id]', params: { id: a.id } })}
            />
          </View>
        );
      }}
    />
  );
}
