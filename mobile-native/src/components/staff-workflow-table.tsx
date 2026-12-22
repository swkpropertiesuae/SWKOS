import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Card, Chip, Row, SectionHeader, Skeleton, tap, Txt } from '@/components/ui';
import { radius, space, useTheme } from '@/lib/theme';
import type { StaffWorkflowReport, StaffWorkflowRow } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Range = StaffWorkflowReport['range'];
type Totals = StaffWorkflowReport['totals'];
type Col = {
  key: string;
  label: string;
  width: number;
  /** Cell text for a staff row, and for the total row. */
  row: (r: StaffWorkflowRow) => string;
  total: (x: Totals) => string;
  /** Number that sets the colour: 0 is faint. */
  n: (r: StaffWorkflowRow) => number;
  good?: boolean;
  bad?: boolean;
};

const RANGES: { key: Range; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: '7 days' },
  { key: 'month', label: 'This month' },
];

const num = (k: Exclude<keyof Totals, 'conversionPct' | 'checkedIn'>, label: string, width: number, extra: Partial<Col> = {}): Col => ({
  key: k,
  label,
  width,
  row: (r) => String(r[k] ?? 0),
  total: (x) => String(x[k] ?? 0),
  n: (r) => Number(r[k] ?? 0),
  ...extra,
});

/** Always today: attendance, work logged, today's plan, tomorrow's plan, follow-ups due. */
const TODAY: Col[] = [
  { key: 'checkIn', label: 'In at', width: 80, row: (r) => r.checkIn ?? '—', total: (x) => `${x.checkedIn} in`, n: (r) => (r.checkIn ? 1 : 0) },
  num('logged', 'Logged', 62),
  {
    key: 'plan',
    label: 'Plan',
    width: 56,
    row: (r) => (r.planTotal ? `${r.planDone}/${r.planTotal}` : '—'),
    total: (x) => (x.planTotal ? `${x.planDone}/${x.planTotal}` : '—'),
    n: (r) => r.planTotal,
  },
  num('tomorrowPlanned', 'Tomorrow', 76),
  num('dueToday', 'Due', 50),
];

/** For the chosen range, in funnel order: first touch, enquiry, work, viewing, offer, closing. */
const FUNNEL: Col[] = [
  num('calls', 'Calls', 56),
  num('connected', 'Answered', 80),
  num('enquiries', 'Enquiries', 80),
  num('worked', 'Worked', 66),
  num('followUpsDone', 'Followed', 78),
  num('meetings', 'Meetings', 78),
  num('viewings', 'Viewings', 76),
  num('offers', 'Offers', 62),
  num('closed', 'Closed', 62, { good: true }),
  num('lost', 'Lost', 52, { bad: true }),
  {
    key: 'conv',
    label: 'Conv.',
    width: 58,
    row: (r) => (r.conversionPct === null ? '—' : `${r.conversionPct}%`),
    total: (x) => (x.conversionPct === null ? '—' : `${x.conversionPct}%`),
    n: (r) => r.conversionPct ?? 0,
  },
  num('overdueFollowUps', 'Overdue', 72, { bad: true }),
  {
    key: 'commission',
    label: 'Comm. AED',
    width: 96,
    row: (r) => (r.commission === null ? '—' : Math.round(r.commission).toLocaleString('en-US')),
    total: (x) => Math.round(x.commission ?? 0).toLocaleString('en-US'),
    n: (r) => r.commission ?? 0,
    good: true,
  },
];
const COLUMNS = [...TODAY, ...FUNNEL];
const todayW = TODAY.reduce((a, c) => a + c.width, 0);
const funnelW = FUNNEL.reduce((a, c) => a + c.width, 0);

const NAME_W = 132;

/** Staff workflow on calls, conversion and closing — a table with one row per staff member. */
export function StaffWorkflowTable() {
  const t = useTheme();
  const [range, setRange] = useState<Range>('today');
  const { data, loading, error } = useApi<StaffWorkflowReport>(`/team/workflow?range=${range}`, { pollMs: 60_000 });

  const color = (c: Col, r: StaffWorkflowRow) => {
    if (c.key === 'plan' && r.planTotal) return r.planDone === r.planTotal ? t.success : t.warning;
    if (!c.n(r)) return t.textFaint;
    return c.good ? t.success : c.bad ? t.danger : t.text;
  };
  const rangeLabel = RANGES.find((r) => r.key === range)?.label ?? 'Today';

  return (
    <View>
      <SectionHeader title="Staff workflow" action={data?.scope === 'team' ? 'Team' : undefined} onAction={() => router.navigate('/team')} />
      <Card padded={false}>
        <View style={{ padding: space.md, paddingBottom: space.sm }}>
          <Txt variant="caption" tone="muted">
            Calls, conversion and closing{data?.scope === 'self' ? ' · your own work' : ', by staff'}
            {data ? ` · ${data.from === data.to ? data.to : `${data.from} → ${data.to}`}` : ''}
          </Txt>
          <Row style={{ gap: 6, marginTop: space.sm }}>
            {RANGES.map((r) => (
              <Chip key={r.key} label={r.label} selected={range === r.key} onPress={() => setRange(r.key)} />
            ))}
          </Row>
        </View>

        {loading && !data ? (
          <View style={{ padding: space.md }}>
            <Skeleton height={120} />
          </View>
        ) : error && !data ? (
          <Txt variant="caption" tone="danger" style={{ padding: space.md }}>
            {error.message}
          </Txt>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View>
              <View style={[st.row, st.group, { borderColor: t.border }]}>
                <View style={{ width: NAME_W }} />
                <Txt variant="caption" style={[st.groupText, { width: todayW, color: t.primary }]}>
                  Today
                </Txt>
                <Txt variant="caption" style={[st.groupText, { width: funnelW, color: t.textMuted, borderLeftColor: t.border }, st.groupSplit]}>
                  {rangeLabel}
                </Txt>
              </View>
              <View style={[st.row, st.head, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                <Txt variant="caption" tone="muted" style={[st.name, st.headText, { width: NAME_W }]}>
                  Staff
                </Txt>
                {COLUMNS.map((c) => (
                  <Txt key={c.key} variant="caption" tone="muted" style={[st.num, st.headText, { width: c.width }]} numberOfLines={1}>
                    {c.label}
                  </Txt>
                ))}
              </View>

              {(data?.rows ?? []).length === 0 ? (
                <Txt variant="caption" tone="faint" style={{ padding: space.md }}>
                  No staff to show.
                </Txt>
              ) : (
                data!.rows.map((r) => (
                  <Pressable
                    key={r.userId}
                    onPress={() => {
                      tap();
                      router.push(`/staff-report/${r.userId}?range=${range}` as never);
                    }}
                    style={({ pressed }) => [st.row, { borderColor: t.border, opacity: pressed ? 0.7 : 1 }]}>
                    <View style={[st.name, { width: NAME_W }]}>
                      <Txt variant="field" numberOfLines={1} style={{ fontSize: 12.5 }}>
                        {r.name}
                      </Txt>
                      {r.designation ? (
                        <Txt variant="caption" tone="faint" numberOfLines={1} style={{ fontSize: 10.5 }}>
                          {r.designation}
                        </Txt>
                      ) : null}
                    </View>
                    {COLUMNS.map((c) => (
                      <Txt key={c.key} variant="bodyStrong" style={[st.num, { width: c.width, color: color(c, r) }]} numberOfLines={1}>
                        {c.row(r)}
                      </Txt>
                    ))}
                  </Pressable>
                ))
              )}

              {data && data.rows.length > 1 ? (
                <View style={[st.row, { borderColor: t.border, backgroundColor: t.surfaceAlt }]}>
                  <Txt variant="label" style={[st.name, { width: NAME_W }]}>
                    Total
                  </Txt>
                  {COLUMNS.map((c) => (
                    <Txt key={c.key} variant="bodyStrong" style={[st.num, { width: c.width }]} numberOfLines={1}>
                      {c.total(data.totals)}
                    </Txt>
                  ))}
                </View>
              ) : null}
            </View>
          </ScrollView>
        )}

        <Txt variant="caption" tone="faint" style={{ padding: space.md, paddingTop: space.sm, fontSize: 11 }}>
          Today: In at = check-in time · Logged = work entries · Plan = today’s plan done · Tomorrow = items planned · Due = follow-ups due today.
          {'\n'}
          Other columns follow the chip above. Calls = phone line, logged and cold calls · Closed = converted enquiries and signed deals · Conv. = closed ÷ enquiries ·
          Overdue = open enquiries past their follow-up date · Comm. = agent share. Tap a row for everything the person entered.
        </Txt>
      </Card>
    </View>
  );
}

const st = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
    paddingHorizontal: space.sm,
  },
  head: { minHeight: 34, borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm },
  name: { paddingRight: space.sm, paddingVertical: 6 },
  num: { textAlign: 'center', fontSize: 13 },
  headText: { fontSize: 11.5, fontWeight: '700' },
  group: { minHeight: 26, borderTopWidth: 0 },
  groupText: { textAlign: 'center', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  groupSplit: { borderLeftWidth: StyleSheet.hairlineWidth },
});
