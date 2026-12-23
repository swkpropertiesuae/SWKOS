import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { TeamDayView } from '@/components/team-day-view';
import { TeamReports } from '@/components/team-reports';
import { Avatar, Badge, Button, Card, ErrorBanner, Row, SectionHeader, Segmented, Skeleton, Txt } from '@/components/ui';
import { teamGroups, type TeamPeople, type TeamPerson } from '@/lib/team';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

type Tab = 'people' | 'day' | 'reports';

/** Teams and their day. A name opens everything that person did; the Owner, Admin and HR also set up teams here. */
export default function MyTeamScreen() {
  const t = useTheme();
  const { tab: wanted } = useLocalSearchParams<{ tab?: Tab }>();
  const { data, error, loading, refreshing, refresh, reload } = useApi<TeamPeople>('/team/people', { pollMs: 60_000 });
  const [picked, setTab] = useState<Tab | null>(wanted ?? null);
  const leads = !!data && data.people.some((p) => p.id !== data.me);
  const tab = picked ?? (data && !leads ? 'day' : 'people');
  const tabs = (
    <Segmented
      value={tab}
      onChange={setTab}
      options={[...(leads ? [{ value: 'people' as const, label: 'People' }] : []), { value: 'day', label: 'My team’s day' }, { value: 'reports', label: 'Reports' }]}
    />
  );
  if (tab === 'day') return <TeamDayView header={tabs} />;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.md }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
      {tabs}
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {tab === 'reports' ? <TeamReports /> : null}
      {tab === 'people' ? (
        <>
          {data?.canBuild ? <Button title="Create a team" icon="personAdd" onPress={() => router.push('/team-build')} /> : null}
          {loading && !data ? <Skeleton height={260} /> : null}
          {data
            ? teamGroups(data.people).map((g) => (
                <View key={g.id} style={{ gap: space.sm }}>
                  <SectionHeader title={g.title} />
                  {[...(g.leader ? [g.leader] : []), ...g.members].map((p) => (
                    <PersonCard key={p.id} p={p} leads={p.id === g.leader?.id} />
                  ))}
                </View>
              ))
            : null}
        </>
      ) : null}
    </ScrollView>
  );
}

function PersonCard({ p, leads }: { p: TeamPerson; leads: boolean }) {
  const late = p.attendance === 'Late';
  return (
    <Card onPress={() => router.push(`/team-person/${p.id}` as never)} style={{ gap: space.sm }}>
      <Row>
        <Avatar name={p.name} size={42} online={!!p.checkIn && !p.checkOut} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {p.name}
          </Txt>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
              {leads ? 'Team leader' : p.designation}
            </Txt>
            <Badge label={p.checkIn ? `${late ? 'Late' : 'In'} ${p.checkIn}` : p.attendance || 'Not checked in'} tone={p.checkIn ? (late ? 'warning' : 'success') : 'neutral'} />
          </Row>
        </View>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        {(
          [
            ['Calls', p.calls],
            ['Work', p.work],
            ['Follow-ups', p.followUpsDue],
            ['Leads', p.leads],
            ['To call', p.numbersLeft],
          ] as const
        ).map(([label, n]) => (
          <View key={label} style={{ alignItems: 'center' }}>
            <Txt variant="bodyStrong">{n}</Txt>
            <Txt variant="caption" tone="muted" style={{ fontSize: 11.5 }}>
              {label}
            </Txt>
          </View>
        ))}
      </Row>
    </Card>
  );
}
