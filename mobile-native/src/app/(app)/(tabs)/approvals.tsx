import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { SirenFilterPills } from '@/components/siren-ui';
import { Badge, Card, EmptyState, ErrorBanner, IconBubble, Row, ScreenHeader, Skeleton, Txt } from '@/components/ui';
import { APPROVAL_KIND, isOpen, waitingOnCoOwner } from '@/lib/approvals';
import { useAuth } from '@/lib/auth';
import { aed, humanize, timeAgo } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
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
          <ScreenHeader subtitle={open.length ? `${open.length} waiting for you` : 'Nothing waiting for you'} title="Approvals" />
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
        const statusTag = waiting
          ? 'Waiting for the other Owner'
          : a.status === 'OWNER_1_APPROVED'
            ? 'Needs a second Owner'
            : humanize(a.status);

        return (
          <View style={{ paddingHorizontal: space.xl }}>
            <Card onPress={() => router.push({ pathname: '/approval/[id]', params: { id: a.id } })}>
              <Row style={{ alignItems: 'flex-start' }}>
                <IconBubble name={kind.icon} color={a.approval_kind === 'DELETE_PURGE' ? t.danger : t.primary} size={44} />
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <Txt variant="bodyStrong" numberOfLines={2}>
                    {a.title}
                  </Txt>
                  {a.summary ? (
                    <Txt variant="caption" tone="muted" numberOfLines={2}>
                      {a.summary}
                    </Txt>
                  ) : null}
                  <Txt variant="caption" tone="muted">
                    {kind.label} · {timeAgo(a.created_at)}
                  </Txt>
                  <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
                    <Txt variant="bodyStrong">{Number(a.amount_aed) > 0 ? aed(a.amount_aed, false) : ''}</Txt>
                    <Badge label={statusTag} tone={isOpen(a) ? 'warning' : 'neutral'} />
                  </Row>
                </View>
              </Row>
            </Card>
          </View>
        );
      }}
    />
  );
}
