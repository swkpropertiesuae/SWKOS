import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { DayTiles, StaffDayCard } from '@/components/staff-day-card';
import { Card, Chip, EmptyState, ErrorBanner, Row, SectionHeader, Skeleton, Txt } from '@/components/ui';
import { isoDay } from '@/lib/segments';
import { space, useTheme } from '@/lib/theme';
import type { MyTeam } from '@/lib/types';
import { useApi } from '@/lib/use-api';

/** My team (Betterway): my leader and teammates (from "Reports to"), their day, and what the team logged. */
export default function MyTeamScreen() {
  const t = useTheme();
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const { data, error, loading, refreshing, refresh, reload } = useApi<MyTeam>(`/my-team${day === 'yesterday' ? `?date=${isoDay(-1)}` : ''}`, { pollMs: 60_000 });
  const isToday = data ? data.date === data.today : true;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
      <Txt variant="caption" tone="muted">
        Your team’s day
      </Txt>
      {data?.team ? (
        <Txt variant="bodyStrong">
          {data.team.youLead ? 'You lead' : `Led by ${data.team.leaderName}`} · {data.team.size} people
        </Txt>
      ) : null}
      <Row style={{ gap: 6 }}>
        <Chip label="Today" selected={day === 'today'} onPress={() => setDay('today')} />
        <Chip label="Yesterday" selected={day === 'yesterday'} onPress={() => setDay('yesterday')} />
      </Row>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {loading && !data ? <Skeleton height={200} /> : null}

      {data && !data.team ? (
        <EmptyState icon="team" title="You are not in a team yet" body="Ask HR to set who you report to on your employee record." />
      ) : null}

      {data?.summary ? <DayTiles s={data.summary} isToday={isToday} /> : null}

      {data?.team
        ? data.members.map((m) => (
            <StaffDayCard
              key={m.userId}
              row={m}
              date={data.date}
              isToday={isToday}
              canOpen={m.canOpen}
              tags={[...(m.isLeader ? [{ label: 'Team leader', tone: 'gold' as const }] : []), ...(m.isYou ? [{ label: 'You', tone: 'info' as const }] : [])]}
            />
          ))
        : null}

      {data?.team ? (
        <View style={{ gap: space.sm }}>
          <SectionHeader title="Team updates" />
          {data.updates.length ? (
            <Card>
              {data.updates.map((u, i) => (
                <View key={`${u.userId}-${i}`} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: t.border }}>
                  <Txt variant="caption" tone="faint">
                    {[u.time, u.name].filter(Boolean).join(' · ')}
                  </Txt>
                  <Txt variant="body" numberOfLines={1}>
                    {u.category}
                    {u.client ? ` · ${u.client}` : ''}
                    {u.outcome ? ` — ${u.outcome}` : ''}
                  </Txt>
                  {u.details ? (
                    <Txt variant="caption" tone="muted" numberOfLines={2}>
                      {u.details}
                    </Txt>
                  ) : null}
                </View>
              ))}
            </Card>
          ) : (
            <Txt variant="caption" tone="faint">
              Nothing logged by the team for this day yet.
            </Txt>
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}
