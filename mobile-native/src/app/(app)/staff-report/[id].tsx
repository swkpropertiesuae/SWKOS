import { Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { Badge, Card, Divider, ErrorBanner, Row, SectionHeader, Segmented, Skeleton, Txt } from '@/components/ui';
import { aed } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import type { DailyActivityItem, StaffWorkflowReport } from '@/lib/types';
import { useApi } from '@/lib/use-api';

interface PersonReport {
  name: string;
  planNote: string;
  work: { date: string; closed: boolean; entries: DailyActivityItem[] }[];
  planToday: (DailyActivityItem & { status: string; reason: string })[];
  planTomorrow: DailyActivityItem[];
  followUps: { id: number; client: string; phone: string; status: string; date: string }[];
  closed: { id: number; ref: string; name: string; status: string; date: string }[];
  commissions: { id: number; date: string; gross: number; share: number; status: string }[];
}

/** Everything one person entered: work, plans, follow-ups, closings and commission. */
export default function StaffReportPerson() {
  const t = useTheme();
  const p = useLocalSearchParams<{ id: string; range?: StaffWorkflowReport['range'] }>();
  const [range, setRange] = useState<StaffWorkflowReport['range']>(p.range ?? 'today');
  const { data, error, refreshing, refresh, reload } = useApi<PersonReport>(`/team/workflow/${p.id}?range=${range}`);
  const work = (data?.work ?? []).filter((w) => w.entries.length);
  return (
    <>
      <Stack.Screen options={{ title: data?.name ?? '' }} />
      <ScrollView
        style={{ flex: 1, backgroundColor: t.bg }}
        contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.lg }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
        <Segmented
          value={range}
          onChange={setRange}
          options={[
            { value: 'today', label: 'Today' },
            { value: 'week', label: '7 days' },
            { value: 'month', label: 'This month' },
          ]}
        />
        {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
        {!data && !error ? <Skeleton height={260} /> : null}
        {data ? (
          <>
            <Block title="Plan for today" empty="No plan was made for today.">
              {data.planToday.map((i) => (
                <Entry key={i.id} i={i} right={<Badge label={i.status === 'done' ? 'Done' : 'Open'} tone={i.status === 'done' ? 'success' : 'warning'} />} />
              ))}
            </Block>
            <Block title="Next-day plan" empty={data.planNote || 'Tomorrow is not planned yet.'}>
              {data.planTomorrow.map((i) => (
                <Entry key={i.id} i={i} />
              ))}
            </Block>
            {work.length ? (
              work.map((w) => (
                <Block key={w.date} title={`Daily work · ${w.date}`} empty="">
                  {w.entries.map((i) => (
                    <Entry key={i.id} i={i} />
                  ))}
                </Block>
              ))
            ) : (
              <Block title="Daily work" empty="Nothing logged.">
                {[]}
              </Block>
            )}
            <Block title={`Follow-ups · ${data.followUps.length}`} empty="No open follow-ups.">
              {data.followUps.map((f) => (
                <Line key={f.id} a={f.client} b={[f.phone, f.status].filter(Boolean).join(' · ')} c={f.date} />
              ))}
            </Block>
            <Block title={`Closed · ${data.closed.length}`} empty="Nothing closed in this period.">
              {data.closed.map((c) => (
                <Line key={c.id} a={c.name || c.ref} b={c.status} c={c.date} />
              ))}
            </Block>
            <Block title={`Commission · ${aed(data.commissions.reduce((s, c) => s + c.share, 0))}`} empty="No commission in this period.">
              {data.commissions.map((c) => (
                <Line key={c.id} a={aed(c.share)} b={`${c.status} · deal commission ${aed(c.gross)}`} c={c.date} />
              ))}
            </Block>
          </>
        ) : null}
      </ScrollView>
    </>
  );
}

function Block({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <View>
      <SectionHeader title={title} />
      <Card>
        {children.length ? (
          children.map((c, i) => (
            <View key={i}>
              {i ? <Divider /> : null}
              {c}
            </View>
          ))
        ) : (
          <Txt tone="muted">{empty}</Txt>
        )}
      </Card>
    </View>
  );
}
function Entry({ i, right }: { i: DailyActivityItem & { reason?: string }; right?: ReactNode }) {
  return (
    <Row style={{ gap: space.sm, paddingVertical: 8, alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <Txt variant="field">{`${(i.qty ?? 1) > 1 ? `${i.qty} × ` : ''}${i.category}${i.clientOrProject ? ` · ${i.clientOrProject}` : ''}`}</Txt>
        <Txt variant="caption" tone="muted">
          {[i.time, i.phone, i.outcome !== 'Completed' && i.outcome, i.details !== 'Quick count' && i.details, i.reason && `Not done: ${i.reason}`].filter(Boolean).join(' · ')}
        </Txt>
      </View>
      {right}
    </Row>
  );
}
function Line({ a, b, c }: { a: string; b: string; c: string }) {
  return (
    <Row style={{ gap: space.sm, paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <Txt variant="field" numberOfLines={1}>
          {a}
        </Txt>
        <Txt variant="caption" tone="muted">
          {b}
        </Txt>
      </View>
      <Txt variant="caption" tone="muted">
        {c}
      </Txt>
    </Row>
  );
}
