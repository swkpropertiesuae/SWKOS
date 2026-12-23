import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { SirenFilterPills } from '@/components/siren-ui';
import { Avatar, Badge, Button, Card, EmptyState, ErrorBanner, ProgressBar, Row, ScreenHeader, Skeleton, Txt } from '@/components/ui';
import { fontFor, space, useTheme } from '@/lib/theme';
import type { DashboardOverview } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type TeamFilter = 'all' | 'office' | 'critical';

function TeamGap() {
  return <View style={{ height: 12 }} />;
}

export default function Team() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const [filter, setFilter] = useState<TeamFilter>('all');
  const { data, error, loading, refreshing, refresh, reload } = useApi<DashboardOverview>('/dashboard/overview', {
    pollMs: 60_000,
  });

  const sortedTeam = useMemo(
    () =>
      [...(data?.teamTaskSummary ?? [])]
        .filter((m) => !m.isIndependent)
        .sort((a, b) => Number(b.checkedInToday) - Number(a.checkedInToday) || b.criticalCount - a.criticalCount),
    [data?.teamTaskSummary],
  );

  const inOffice = sortedTeam.filter((m) => m.checkedInToday);
  const withCritical = sortedTeam.filter((m) => m.criticalCount > 0);
  const filtered = filter === 'office' ? inOffice : filter === 'critical' ? withCritical : sortedTeam;

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      data={filtered}
      keyExtractor={(m) => m.userId}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.brand} />}
      contentContainerStyle={{ paddingBottom: 130 }}
      ItemSeparatorComponent={TeamGap}
      ListEmptyComponent={
        loading ? undefined : (
          <EmptyState
            icon="team"
            title={filter === 'all' ? 'No team members yet' : 'No matching team members'}
            body={filter !== 'all' ? 'Switch back to Everyone to see everyone.' : undefined}
          />
        )
      }
      ListHeaderComponent={
        <View>
          <ScreenHeader subtitle={`${inOffice.length} of ${sortedTeam.length} in office today`} title="Team" right={<Button small title="Activity" icon="trend" onPress={() => router.push('/my-team')} />} />
          <View style={{ paddingHorizontal: space.xl, gap: space.md, marginBottom: space.md }}>
            <SirenFilterPills
              items={[
                { key: 'all', label: 'Everyone', count: sortedTeam.length },
                { key: 'office', label: 'In office', count: inOffice.length },
                { key: 'critical', label: 'Urgent tasks', count: withCritical.length },
              ]}
              selectedKey={filter}
              onSelect={(k) => setFilter(k as TeamFilter)}
            />
            {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
            {loading && !data ? [0, 1, 2, 3].map((i) => <Skeleton key={i} height={96} />) : null}
          </View>
        </View>
      }
      renderItem={({ item: m }) => {
        const total = m.openCount + m.doneCount;
        return (
          <View style={{ paddingHorizontal: space.xl }}>
            <Card
              style={{ borderRadius: 24, padding: 18 }}
              onPress={() => router.push({ pathname: '/staff/[id]', params: { id: m.userId } })}>
              <Row style={{ alignItems: 'center' }}>
                <View
                  style={[
                    styles.avatarRing,
                    {
                      borderColor: dark ? '#24506E' : '#D4E8F4',
                      backgroundColor: dark ? '#0D1E35' : '#FFFFFF',
                    },
                  ]}>
                  <Avatar name={m.name} initials={m.initials} url={m.avatarUrl} size={48} online={m.checkedInToday} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <Row style={{ justifyContent: 'space-between', gap: 8 }}>
                    <Txt variant="bodyStrong" numberOfLines={1} style={{ flex: 1, minWidth: 0, fontSize: 16 }}>
                      {m.name}
                    </Txt>
                    {m.criticalCount ? <Badge label={`${m.criticalCount} urgent`} tone="danger" /> : null}
                  </Row>
                  <Txt variant="caption" tone="muted" numberOfLines={1}>
                    {m.designation}
                  </Txt>
                  <View style={{ marginTop: 4 }}>
                    <ProgressBar value={total ? m.doneCount / total : 0} color={t.success} />
                  </View>
                </View>
              </Row>

              <View style={styles.metaRow}>
                <View
                  style={[
                    styles.metaPill,
                    {
                      backgroundColor: dark ? '#112D40' : '#EEF5FA',
                      borderColor: dark ? '#2A4354' : '#DCEAF2',
                    },
                  ]}>
                  <Txt style={[styles.metaPillText, { color: dark ? '#C4DAE8' : '#2A4354' }]}>
                    {m.checkedInToday ? 'In office' : 'Not checked in'}
                  </Txt>
                </View>
                <View
                  style={[
                    styles.metaPill,
                    {
                      backgroundColor: dark ? '#112D40' : '#EEF5FA',
                      borderColor: dark ? '#2A4354' : '#DCEAF2',
                    },
                  ]}>
                  <Txt style={[styles.metaPillText, { color: dark ? '#C4DAE8' : '#2A4354' }]}>
                    {m.openCount} open tasks
                  </Txt>
                </View>
                <View
                  style={[
                    styles.metaPill,
                    {
                      backgroundColor: dark ? '#112D40' : '#EEF5FA',
                      borderColor: dark ? '#2A4354' : '#DCEAF2',
                    },
                  ]}>
                  <Txt style={[styles.metaPillText, { color: dark ? '#C4DAE8' : '#2A4354' }]}>
                    {m.doneCount} done
                  </Txt>
                </View>
              </View>
            </Card>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  avatarRing: {
    padding: 2,
    borderRadius: 27,
    borderWidth: 1.5,
  },
  metaRow: {
    marginTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  metaPill: {
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderWidth: 1,
  },
  metaPillText: {
    fontFamily: fontFor(600),
    fontSize: 12,
  },
});
