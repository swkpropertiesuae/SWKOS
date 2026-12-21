import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Card, Chip, EmptyState, ErrorBanner, KpiTile, Row, Skeleton, Txt } from '@/components/ui';
import { isoDay } from '@/lib/segments';
import { space, useTheme } from '@/lib/theme';
import type { TeamDay, TeamDayRow } from '@/lib/types';
import { useApi } from '@/lib/use-api';

/** Team day (Betterway): attendance, daily work and plan against work done, one card per staff member. */
export default function TeamDayScreen() {
  const t = useTheme();
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const [onlyGaps, setOnlyGaps] = useState(false);
  const { data, error, loading, refreshing, refresh, reload } = useApi<TeamDay>(`/team-day${day === 'yesterday' ? `?date=${isoDay(-1)}` : ''}`, { pollMs: 60_000 });
  const rows = (data?.rows ?? []).filter((r) => !onlyGaps || r.gap);
  const s = data?.summary;
  const working = s ? s.staff - s.off : 0;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
      <Txt variant="caption" tone="muted">
        Attendance, daily work and plan against work done
      </Txt>
      <Row style={{ gap: 6 }}>
        <Chip label="Today" selected={day === 'today'} onPress={() => setDay('today')} />
        <Chip label="Yesterday" selected={day === 'yesterday'} onPress={() => setDay('yesterday')} />
      </Row>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {loading && !data ? <Skeleton height={200} /> : null}

      {s ? (
        <Row style={{ flexWrap: 'wrap', gap: space.md }}>
          <KpiTile icon="clock" label="Checked in" value={`${s.checkedIn}/${working}`} hint={[s.late && `${s.late} late`, s.off && `${s.off} day off`].filter(Boolean).join(' · ') || undefined} />
          <KpiTile icon="note" label="Work logged" value={`${s.workLogged}/${working}`} />
          <KpiTile icon="checkCircle" label="Plan done" value={String(s.planDone)} tone={t.success} />
          <KpiTile icon="warning" label={day === 'today' ? 'Plan still open' : 'Plan not done'} value={String(s.planOpen)} tone={s.planOpen ? t.warning : undefined} />
        </Row>
      ) : null}

      {data ? (
        <Row style={{ gap: 6 }}>
          <Chip label="Everyone" count={data.rows.length} selected={!onlyGaps} onPress={() => setOnlyGaps(false)} />
          <Chip label="Only gaps" count={data.rows.filter((r) => r.gap).length} selected={onlyGaps} onPress={() => setOnlyGaps(true)} />
        </Row>
      ) : null}

      {data && !rows.length ? (
        onlyGaps ? (
          <EmptyState icon="checkCircle" title="No gaps" body="Everyone checked in, logged work and finished their plan." />
        ) : (
          <EmptyState icon="team" title="No staff" />
        )
      ) : null}

      {data ? rows.map((r) => <StaffDayCard key={r.userId} row={r} date={data.date} isToday={data.date === data.today} />) : null}
    </ScrollView>
  );
}

function StaffDayCard({ row: r, date, isToday }: { row: TeamDayRow; date: string; isToday: boolean }) {
  const t = useTheme();
  const attendance = r.off
    ? { label: 'Day off', tone: 'info' as const }
    : !r.checkedIn
      ? { label: 'Not checked in', tone: 'danger' as const }
      : r.late
        ? { label: r.lateMinutes ? `Late ${r.lateMinutes} min` : 'Late', tone: 'warning' as const }
        : { label: 'On time', tone: 'success' as const };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${r.name}, open daily work`}
      onPress={() => router.push({ pathname: '/day-log', params: { userId: r.userId, date } })}>
      <Card>
        <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <Txt variant="bodyStrong" numberOfLines={1}>
              {r.name}
            </Txt>
            <Txt variant="caption" tone="faint" numberOfLines={1}>
              {[r.designation, r.checkIn && `In ${r.checkIn}`, r.checkOut && `Out ${r.checkOut}`].filter(Boolean).join(' · ')}
            </Txt>
          </View>
          <Badge label={attendance.label} tone={attendance.tone} />
          <Icon name="chevron" size={16} color={t.textFaint} />
        </Row>
        <Row style={{ gap: 6, marginTop: space.sm, flexWrap: 'wrap' }}>
          <Badge label={r.entries ? `${r.entries} work logged` : 'No work logged'} tone={r.entries ? 'neutral' : 'danger'} />
          <Badge label={r.dayClosed ? 'Day closed' : 'No daily close'} tone={r.dayClosed ? 'success' : 'neutral'} />
          <Badge
            label={r.plan.total ? `Plan: ${r.plan.done} of ${r.plan.total} done` : 'No plan made for this day'}
            tone={!r.plan.total ? 'neutral' : r.plan.open.length ? (isToday ? 'warning' : 'danger') : 'success'}
          />
        </Row>
        {r.plan.open.length ? (
          <View style={{ marginTop: space.sm, gap: 6 }}>
            {r.plan.open.map((i) => (
              <View key={i.id} style={{ borderLeftWidth: 2, borderColor: isToday ? t.warning : t.danger, paddingLeft: 8 }}>
                <Txt variant="caption" numberOfLines={1}>
                  {i.category}
                  {i.clientOrProject ? ` · ${i.clientOrProject}` : ''} — {isToday ? 'open' : 'not done'}
                </Txt>
                {!isToday ? (
                  <Txt variant="caption" tone={i.reason ? 'muted' : 'faint'}>
                    {i.reason ? `Reason given: ${i.reason}` : 'No reason given yet'}
                  </Txt>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
      </Card>
    </Pressable>
  );
}
