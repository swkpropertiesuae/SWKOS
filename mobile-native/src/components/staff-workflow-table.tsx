import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Card, Chip, Row, SectionHeader, Skeleton, tap, Txt } from '@/components/ui';
import { radius, space, useTheme } from '@/lib/theme';
import type { StaffWorkflowReport, StaffWorkflowRow } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Range = StaffWorkflowReport['range'];
type Metric = keyof Omit<StaffWorkflowRow, 'userId' | 'name' | 'designation' | 'initials'>;

const RANGES: { key: Range; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: '7 days' },
  { key: 'month', label: 'This month' },
];

/** Columns in funnel order: first touch → enquiry → work → viewing → offer → closing. */
const COLUMNS: { key: Metric; label: string; width: number }[] = [
  { key: 'calls', label: 'Calls', width: 56 },
  { key: 'connected', label: 'Answered', width: 80 },
  { key: 'enquiries', label: 'Enquiries', width: 80 },
  { key: 'worked', label: 'Worked', width: 66 },
  { key: 'viewings', label: 'Viewings', width: 76 },
  { key: 'offers', label: 'Offers', width: 62 },
  { key: 'closed', label: 'Closed', width: 62 },
  { key: 'lost', label: 'Lost', width: 52 },
  { key: 'conversionPct', label: 'Conv.', width: 58 },
  { key: 'overdueFollowUps', label: 'Overdue', width: 72 },
];

const NAME_W = 132;

/** Staff workflow on calls, conversion and closing — a table with one row per staff member. */
export function StaffWorkflowTable() {
  const t = useTheme();
  const [range, setRange] = useState<Range>('today');
  const { data, loading, error } = useApi<StaffWorkflowReport>(`/team/workflow?range=${range}`, { pollMs: 60_000 });

  const cell = (key: Metric, value: number | null) => {
    if (key === 'conversionPct') return value === null ? '—' : `${value}%`;
    return String(value ?? 0);
  };
  const tone = (key: Metric, value: number | null) => {
    if (!value) return t.textFaint;
    if (key === 'closed') return t.success;
    if (key === 'lost' || key === 'overdueFollowUps') return t.danger;
    return t.text;
  };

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
                      router.push(`/staff/${r.userId}`);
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
                      <Txt
                        key={c.key}
                        variant="bodyStrong"
                        style={[st.num, { width: c.width, color: tone(c.key, r[c.key]) }]}>
                        {cell(c.key, r[c.key])}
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
                    <Txt key={c.key} variant="bodyStrong" style={[st.num, { width: c.width }]}>
                      {cell(c.key, data.totals[c.key])}
                    </Txt>
                  ))}
                </View>
              ) : null}
            </View>
          </ScrollView>
        )}

        <Txt variant="caption" tone="faint" style={{ padding: space.md, paddingTop: space.sm, fontSize: 11 }}>
          Calls = phone line, logged and cold calls. Closed = converted enquiries and signed deals. Conv. = closed ÷ enquiries.
          Overdue = open enquiries past their follow-up date.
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
});
