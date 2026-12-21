import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Card, Chip, ErrorBanner, Row, Segmented, Skeleton, Txt } from '@/components/ui';
import { SEGMENTS } from '@/lib/segments';
import { fontFor, radius, space, useTheme } from '@/lib/theme';
import type { DailySheetResponse } from '@/lib/types';
import { useApi } from '@/lib/use-api';

export type Col<R> = { title: string; width: number; get: (r: R) => string };

type ActRow = DailySheetResponse['activities'][number];
type LeadRow = DailySheetResponse['leads'][number];

const ACT_COLS: Col<ActRow>[] = [
  { title: 'Date', width: 92, get: (r) => r.date },
  { title: 'Time', width: 56, get: (r) => r.time },
  { title: 'Type', width: 104, get: (r) => r.category },
  { title: 'Source', width: 96, get: (r) => r.source ?? '' },
  { title: 'Wants', width: 96, get: (r) => r.interest ?? '' },
  { title: 'Line', width: 86, get: (r) => r.segment },
  { title: 'Client', width: 140, get: (r) => r.clientOrProject },
  { title: 'Phone', width: 124, get: (r) => r.phone },
  { title: 'Email', width: 160, get: (r) => r.email },
  { title: 'Area / project', width: 140, get: (r) => r.area },
  { title: 'Requirement', width: 200, get: (r) => r.requirement },
  { title: 'Stage', width: 150, get: (r) => r.stage },
  { title: 'Outcome', width: 110, get: (r) => r.outcome },
  { title: 'Notes', width: 220, get: (r) => r.details },
  { title: 'Next follow-up', width: 110, get: (r) => r.nextFollowUp },
  { title: 'Next action', width: 180, get: (r) => r.nextAction },
];

const LEAD_COLS: Col<LeadRow>[] = [
  { title: 'Ref', width: 120, get: (r) => r.ref },
  { title: 'Received', width: 92, get: (r) => r.createdAt },
  { title: 'Client', width: 140, get: (r) => r.name },
  { title: 'Phone', width: 124, get: (r) => r.phone },
  { title: 'Email', width: 160, get: (r) => r.email },
  { title: 'Line', width: 96, get: (r) => r.segment },
  { title: 'Source', width: 110, get: (r) => r.source },
  { title: 'Area', width: 130, get: (r) => r.area },
  { title: 'Profile & requirement', width: 260, get: (r) => r.requirement ?? '' },
  { title: 'Follow-up 1', width: 170, get: (r) => r.followUps?.[0] ?? '' },
  { title: 'Follow-up 2', width: 170, get: (r) => r.followUps?.[1] ?? '' },
  { title: 'Follow-up 3', width: 170, get: (r) => r.followUps?.[2] ?? '' },
  { title: 'Final status', width: 100, get: (r) => r.status },
  { title: 'Next follow-up', width: 110, get: (r) => r.nextFollowUp },
  { title: 'Lost reason', width: 190, get: (r) => (r.lostReason.startsWith('None') ? '' : r.lostReason) },
];

const MAX_ROWS = 300;

export function Table<R>({ cols, rows, rowKey }: { cols: Col<R>[]; rows: R[]; rowKey: (r: R, i: number) => string }) {
  const t = useTheme();
  const width = cols.reduce((s, c) => s + c.width, 0);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator bounces={false} style={[st.tableWrap, { borderColor: t.border }]}>
      <View style={{ width }}>
        <View style={[st.tr, { backgroundColor: t.surfaceAlt, borderBottomColor: t.border }]}>
          {cols.map((c) => (
            <Txt key={c.title} variant="label" tone="muted" numberOfLines={1} style={[st.td, { width: c.width, borderRightColor: t.border }]}>
              {c.title}
            </Txt>
          ))}
        </View>
        {rows.slice(0, MAX_ROWS).map((r, i) => (
          <View key={rowKey(r, i)} style={[st.tr, { borderBottomColor: t.border, backgroundColor: i % 2 ? t.surfaceAlt : t.surface }]}>
            {cols.map((c) => (
              <Txt key={c.title} variant="caption" numberOfLines={2} style={[st.td, { width: c.width, borderRightColor: t.border }]}>
                {c.get(r) || '—'}
              </Txt>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function Kpi({ label, value }: { label: string; value: number }) {
  const t = useTheme();
  return (
    <View style={[st.kpi, { backgroundColor: t.surfaceAlt }]}>
      <Txt variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </Txt>
      <Txt variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </Txt>
    </View>
  );
}

/** "My work sheet": the staff member's full history of logged activities and leads, in a spreadsheet layout. */
export function WorkSheet({ refreshKey }: { refreshKey?: string }) {
  const t = useTheme();
  const { data, error, loading, reload } = useApi<DailySheetResponse>(`/daily-report/sheet?days=180${refreshKey ? `&k=${encodeURIComponent(refreshKey)}` : ''}`);
  const [tab, setTab] = useState<'activities' | 'leads'>('activities');
  const [segment, setSegment] = useState('');
  const [query, setQuery] = useState('');

  const needle = query.trim().toLowerCase();
  const acts = useMemo(
    () =>
      (data?.activities ?? []).filter(
        (r) =>
          (!segment || r.segment === segment) &&
          (!needle || [r.clientOrProject, r.phone, r.email, r.area, r.requirement, r.details].some((v) => v.toLowerCase().includes(needle))),
      ),
    [data, segment, needle],
  );
  const leads = useMemo(
    () =>
      (data?.leads ?? []).filter(
        (r) =>
          (!segment || r.segment === segment) &&
          (!needle || [r.name, r.phone, r.email, r.area, r.ref].some((v) => v.toLowerCase().includes(needle))),
      ),
    [data, segment, needle],
  );
  const s = data?.summary;
  const shown = tab === 'activities' ? acts.length : leads.length;

  return (
    <Card>
      <Txt variant="bodyStrong">My work sheet</Txt>
      <Txt variant="caption" tone="muted" style={{ marginBottom: space.sm }}>
        Every call, visit, lead and closing since {data?.since ?? '…'} · swipe the table sideways
      </Txt>

      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {loading && !data ? <Skeleton height={160} /> : null}

      {s ? (
        <Row style={{ gap: space.xs, flexWrap: 'wrap', marginBottom: space.sm }}>
          <Kpi label="Activities" value={s.activities} />
          <Kpi label="Calls" value={s.calls} />
          <Kpi label="Viewings" value={s.viewings} />
          <Kpi label="Leads" value={s.leads} />
          <Kpi label="Converted" value={s.converted} />
          <Kpi label="Lost" value={s.lost} />
        </Row>
      ) : null}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'activities', label: `Activities (${data?.activities.length ?? 0})` },
          { value: 'leads', label: `Leads (${data?.leads.length ?? 0})` },
        ]}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs, paddingVertical: space.sm }}>
        <Chip label="All lines" selected={!segment} onPress={() => setSegment('')} />
        {SEGMENTS.map((sg) => (
          <Chip key={sg} label={sg} selected={segment === sg} onPress={() => setSegment(segment === sg ? '' : sg)} />
        ))}
      </ScrollView>

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search name, phone, email, area…"
        placeholderTextColor={t.textFaint}
        style={[st.search, { borderColor: t.border, backgroundColor: t.surfaceAlt, color: t.text }]}
      />

      {data ? (
        tab === 'activities' ? (
          <Table cols={ACT_COLS} rows={acts} rowKey={(r, i) => `${r.date}-${r.id}-${i}`} />
        ) : (
          <Table cols={LEAD_COLS} rows={leads} rowKey={(r) => r.id} />
        )
      ) : null}
      {data && shown > MAX_ROWS ? (
        <Txt variant="caption" tone="faint" style={{ marginTop: space.xs }}>
          Showing latest {MAX_ROWS} of {shown}. Narrow with search or the line filter.
        </Txt>
      ) : null}
    </Card>
  );
}

const st = StyleSheet.create({
  tableWrap: { borderWidth: 1, borderRadius: radius.sm, marginTop: space.sm },
  tr: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  td: { paddingHorizontal: 8, paddingVertical: 7, borderRightWidth: StyleSheet.hairlineWidth },
  kpi: { flexGrow: 1, flexBasis: '30%', minWidth: 90, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8 },
  search: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, fontFamily: fontFor(400) },
});
