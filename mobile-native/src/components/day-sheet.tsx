import { View } from 'react-native';

import { Card, Txt } from '@/components/ui';
import { DAILY_TARGETS, daySheet } from '@/lib/segments';
import { radius, space, useTheme } from '@/lib/theme';
import type { DailyActivityItem } from '@/lib/types';

function Group({ title, cells }: { title: string; cells: [string, number | string][] }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="label" tone="muted">
        {title}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {cells.map(([label, value]) => (
          <View key={label} style={{ flexGrow: 1, flexBasis: '30%', minWidth: 92, borderWidth: 1, borderColor: t.border, borderRadius: radius.md, paddingVertical: 6, paddingHorizontal: 8 }}>
            <Txt variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
              {String(value)}
            </Txt>
            <Txt variant="caption" tone="muted" numberOfLines={1}>
              {label}
            </Txt>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The day as the SWK Daily Report sheet row (or, for a plan, against the Daily Plan targets), counted from the activity log. */
export function DaySheetCard({ items, planned = false }: { items: DailyActivityItem[]; planned?: boolean }) {
  const d = daySheet(items);
  const count = (cat: string) => items.filter((a) => a.category === cat).length;
  if (planned) {
    const plannedFor: Record<string, number> = {
      'Calls on data': d.calls.Data,
      'Own calls': d.calls['Own data'],
      'Calls on leads': d.calls.Lead,
      'Client meetings': d.visits['Client meetings'],
      'Area visits': count('Area visit'),
      'Developer visits': count('Developer visit'),
      'Inventory received': d.inventory,
      Closing: d.closed,
    };
    return (
      <Card style={{ gap: space.sm }}>
        <Txt variant="bodyStrong">Daily plan vs target</Txt>
        <Group title="Planned / target" cells={DAILY_TARGETS.map((x) => [x.label, `${plannedFor[x.label] ?? 0} / ${x.target}`])} />
      </Card>
    );
  }
  return (
    <Card style={{ gap: space.md }}>
      <Txt variant="bodyStrong">Daily report sheet</Txt>
      <Group title={`Calls · ${d.totalCalls}`} cells={Object.entries(d.calls)} />
      <Group title={`Visits & meetings · ${d.totalVisits}`} cells={Object.entries(d.visits)} />
      <Group title="Overall summary" cells={[...Object.entries(d.summary).map(([k, v]) => [`Wants to ${k.toLowerCase()}`, v] as [string, number]), ['Closed', d.closed], ['Inventory received', d.inventory]]} />
      <Group title="Data received" cells={Object.entries(d.data)} />
    </Card>
  );
}
