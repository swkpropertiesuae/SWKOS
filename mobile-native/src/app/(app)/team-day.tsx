import { useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';

import { DayTiles, StaffDayCard } from '@/components/staff-day-card';
import { Chip, EmptyState, ErrorBanner, Row, Skeleton, Txt } from '@/components/ui';
import { isoDay } from '@/lib/segments';
import { space, useTheme } from '@/lib/theme';
import type { TeamDay } from '@/lib/types';
import { useApi } from '@/lib/use-api';

/** Team day (Betterway): attendance, daily work and plan against work done, one card per staff member. */
export default function TeamDayScreen() {
  const t = useTheme();
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const [onlyGaps, setOnlyGaps] = useState(false);
  const { data, error, loading, refreshing, refresh, reload } = useApi<TeamDay>(`/team-day${day === 'yesterday' ? `?date=${isoDay(-1)}` : ''}`, { pollMs: 60_000 });
  const rows = (data?.rows ?? []).filter((r) => !onlyGaps || r.gap);
  const s = data?.summary;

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

      {s && data ? <DayTiles s={s} isToday={data.date === data.today} /> : null}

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
