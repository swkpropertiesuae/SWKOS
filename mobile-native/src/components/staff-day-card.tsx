import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Card, KpiTile, Row, Txt } from '@/components/ui';
import { space, useTheme } from '@/lib/theme';
import type { TeamDay, TeamDayRow } from '@/lib/types';

/** Day tiles shared by Team day and My team: checked in, work logged, plan done, plan open. */
export function DayTiles({ s, isToday }: { s: TeamDay['summary']; isToday: boolean }) {
  const t = useTheme();
  const working = s.staff - s.off;
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.md }}>
      <KpiTile icon="clock" label="Checked in" value={`${s.checkedIn}/${working}`} hint={[s.late && `${s.late} late`, s.off && `${s.off} day off`].filter(Boolean).join(' · ') || undefined} />
      <KpiTile icon="note" label="Work logged" value={`${s.workLogged}/${working}`} />
      <KpiTile icon="checkCircle" label="Plan done" value={String(s.planDone)} tone={t.success} />
      <KpiTile icon="warning" label={isToday ? 'Plan still open' : 'Plan not done'} value={String(s.planOpen)} tone={s.planOpen ? t.warning : undefined} />
    </Row>
  );
}

/** One staff member's day. Tapping opens their Daily work unless `canOpen` is false. */
export function StaffDayCard({
  row: r,
  date,
  isToday,
  canOpen = true,
  tags,
}: {
  row: TeamDayRow;
  date: string;
  isToday: boolean;
  canOpen?: boolean;
  tags?: { label: string; tone: 'gold' | 'info' }[];
}) {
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
      accessibilityLabel={canOpen ? `${r.name}, open daily work` : r.name}
      accessibilityState={{ disabled: !canOpen }}
      disabled={!canOpen}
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
          {tags?.map((g) => <Badge key={g.label} label={g.label} tone={g.tone} />)}
          <Badge label={attendance.label} tone={attendance.tone} />
          {canOpen ? <Icon name="chevron" size={16} color={t.textFaint} /> : null}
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
