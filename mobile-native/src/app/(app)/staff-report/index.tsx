import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { StaffWorkflowTable } from '@/components/staff-workflow-table';
import { Card, Chip, ErrorBanner, Row, Segmented, Skeleton, tap, Txt } from '@/components/ui';
import { aed } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import type { StaffWorkflowReport, StaffWorkflowRow } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const MEASURES = [
  { key: 'calls', label: 'Calls' },
  { key: 'viewings', label: 'Viewings' },
  { key: 'followUpsDone', label: 'Follow-ups' },
  { key: 'closed', label: 'Closed' },
  { key: 'commission', label: 'Commission' },
] as const;

/** Chart, then the full sheet. A bar or a row opens everything that person entered. */
export default function StaffReportScreen() {
  const t = useTheme();
  const [range, setRange] = useState<StaffWorkflowReport['range']>('today');
  const [measure, setMeasure] = useState<(typeof MEASURES)[number]['key']>('calls');
  const { data, error, reload } = useApi<StaffWorkflowReport>(`/team/workflow?range=${range}`);
  const value = (r: StaffWorkflowRow) => Number(r[measure] ?? 0);
  const rows = [...(data?.rows ?? [])].sort((a, b) => value(b) - value(a));
  const max = Math.max(1, ...rows.map(value));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.lg }}>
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
      <Card style={{ gap: space.sm }}>
        <Row style={{ gap: 6, flexWrap: 'wrap', marginBottom: space.xs }}>
          {MEASURES.map((m) => (
            <Chip key={m.key} label={m.label} selected={measure === m.key} onPress={() => setMeasure(m.key)} />
          ))}
        </Row>
        {!data && !error ? <Skeleton height={180} /> : null}
        {rows.map((r) => (
          <Pressable
            key={r.userId}
            accessibilityRole="button"
            onPress={() => {
              tap();
              router.push(`/staff-report/${r.userId}?range=${range}` as never);
            }}
            style={{ paddingVertical: 4 }}>
            <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
              <Txt variant="field" numberOfLines={1} style={{ flex: 1 }}>
                {r.name}
              </Txt>
              <Txt variant="bodyStrong">{measure === 'commission' ? aed(value(r)) : value(r)}</Txt>
            </Row>
            <View style={{ height: 10, marginTop: 4 }}>
              <View style={{ height: 10, width: `${(value(r) / max) * 100}%`, backgroundColor: t.primary, borderTopRightRadius: 4, borderBottomRightRadius: 4 }} />
            </View>
          </Pressable>
        ))}
      </Card>
      <StaffWorkflowTable />
    </ScrollView>
  );
}
