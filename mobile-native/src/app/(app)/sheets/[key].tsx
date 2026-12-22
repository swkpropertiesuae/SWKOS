import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { SheetTable, type SheetColumn } from '@/components/sheet-table';
import { PersonChips } from '@/components/person-chips';
import { Button, Card, Chip, DateField, EmptyState, ErrorBanner, Row, Skeleton, Txt } from '@/components/ui';
import { parseDate } from '@/lib/dates';
import { downloadAndShare } from '@/lib/files';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface Sheet {
  label: string;
  about: string;
  columns: SheetColumn[];
  rows: Record<string, unknown>[];
  totals: Record<string, number>;
  people: { id: number; name: string }[];
  count: number;
  page: number;
  pages: number;
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
const back = (days: number) => new Date(Date.parse(`${today()}T00:00:00Z`) - days * 86400_000).toISOString().slice(0, 10);
const RANGES = {
  Today: () => [today(), today()],
  '7 days': () => [back(6), today()],
  'This month': () => [`${today().slice(0, 7)}-01`, new Date(Date.UTC(Number(today().slice(0, 4)), Number(today().slice(5, 7)), 0)).toISOString().slice(0, 10)],
  Dates: null,
};
type RangeKey = keyof typeof RANGES;

/** One kind of entry in rows and columns, for a period and (for managers) a person, with an Excel file to share. */
export default function SheetScreen() {
  const t = useTheme();
  const { key } = useLocalSearchParams<{ key: string }>();
  const [range, setRange] = useState<RangeKey>('This month');
  const [[from, to], setDates] = useState(RANGES['This month']());
  const [user, setUser] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [sharing, setSharing] = useState(false);
  const ok = parseDate(from) === from && parseDate(to) === to && from <= to;
  const query = `from=${from}&to=${to}${user ? `&user=${user}` : ''}`;
  const { data, error, reload } = useApi<Sheet>(ok ? `/sheets/${key}?${query}&page=${page}` : null);
  const people = useApi<Sheet>(`/sheets/${key}?from=2000-01-01&to=2000-01-01`).data?.people ?? [];

  const share = async () => {
    setSharing(true);
    try {
      await downloadAndShare(`/sheets/${key}?${query}&format=xlsx`, `${key}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (e) {
      Alert.alert('Could not make the Excel file', (e as Error).message);
    } finally {
      setSharing(false);
    }
  };
  const change = (fn: () => void) => {
    fn();
    setPage(1);
  };

  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: 60, gap: space.md }}>
      <Stack.Screen options={{ title: data?.label ?? '' }} />
      <Row style={{ gap: 6, flexWrap: 'wrap' }}>
        {(Object.keys(RANGES) as RangeKey[]).map((r) => (
          <Chip
            key={r}
            label={r}
            selected={range === r}
            onPress={() =>
              change(() => {
                setRange(r);
                const d = RANGES[r]?.();
                if (d) setDates(d);
              })
            }
          />
        ))}
      </Row>
      {range === 'Dates' ? (
        <Row style={{ gap: space.md }}>
          <View style={{ flex: 1 }}>
            <DateField label="From" value={from} onChange={(v) => change(() => setDates([v, to]))} />
          </View>
          <View style={{ flex: 1 }}>
            <DateField label="To" value={to} onChange={(v) => change(() => setDates([from, v]))} error={ok ? undefined : 'Check the dates'} />
          </View>
        </Row>
      ) : null}
      <PersonChips people={people} value={user} all="Everyone" onChange={(id) => change(() => setUser(id))} />
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {!data && !error && ok ? <Skeleton height={300} /> : null}
      {data ? (
        <>
          <Row style={{ justifyContent: 'space-between', gap: space.md }}>
            <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
              {data.about}. {data.count} {data.count === 1 ? 'row' : 'rows'}.
            </Txt>
            <Button small kind="secondary" icon="download" title="Excel" loading={sharing} onPress={share} />
          </Row>
          {data.rows.length ? (
            <Card padded={false}>
              <SheetTable columns={data.columns} rows={data.rows} totals={data.totals} />
            </Card>
          ) : (
            <EmptyState icon="doc" title="Nothing entered in these dates" body="Choose a longer period." />
          )}
          <Pager page={data.page} pages={data.pages} go={setPage} />
        </>
      ) : null}
    </KeyboardScroll>
  );
}

function Pager({ page, pages, go }: { page: number; pages: number; go: (p: number) => void }) {
  if (pages < 2) return null;
  return (
    <Row style={{ gap: space.md, justifyContent: 'center' }}>
      <Button small kind="secondary" title="Previous" disabled={page <= 1} onPress={() => go(page - 1)} />
      <Txt tone="muted">
        {page} of {pages}
      </Txt>
      <Button small kind="secondary" title="Next" disabled={page >= pages} onPress={() => go(page + 1)} />
    </Row>
  );
}
