import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { Badge, Button, Card, EmptyState, ErrorBanner, Field, ListRow, Row, Skeleton, Txt } from '@/components/ui';
import { openOsPage } from '@/lib/os-nav';
import { fieldText, type OsRecord, type RecordDef } from '@/lib/records';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const PAGE = 30;

/** Any OS list on the phone: search, scroll, tap for the full record. The server limits it to what this person may see. */
export default function RecordsScreen() {
  const t = useTheme();
  const { entity } = useLocalSearchParams<{ entity: string }>();
  const [text, setText] = useState('');
  const [find, setFind] = useState('');
  const [size, setSize] = useState(PAGE);
  useEffect(() => {
    const timer = setTimeout(() => {
      setFind(text.trim());
      setSize(PAGE);
    }, 350);
    return () => clearTimeout(timer);
  }, [text]);

  const def = useApi<RecordDef>(`/entity/${entity}`);
  const list = useApi<{ rows: OsRecord[]; total: number }>(`/api/e/${entity}?pageSize=${size}&q=${encodeURIComponent(find)}`);
  // While the next page loads, keep what is on screen.
  const [shown, setShown] = useState<{ find: string; rows: OsRecord[]; total: number }>();
  if (list.data && (shown?.rows !== list.data.rows || shown.find !== find)) setShown({ find, ...list.data });
  const rows = shown?.rows ?? [];
  const d = def.data;
  const cols = (d?.fields ?? []).filter((f) => f.list && f.name !== d?.statusField);
  const error = def.error ?? list.error;

  return (
    <>
      <Stack.Screen options={{ title: d?.plural ?? '' }} />
      <FlatList
        style={{ flex: 1, backgroundColor: t.bg }}
        contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.sm }}
        keyboardShouldPersistTaps="handled"
        data={rows}
        keyExtractor={(r) => String(r.id)}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} tintColor={t.primary} />}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          // shortcut: grows one request up to the server's 200 rows; past that, search narrows the list.
          if (shown && rows.length < shown.total && size < 200 && rows.length >= size) setSize(Math.min(200, size + PAGE));
        }}
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.sm }}>
            <Field label={`Search ${d?.plural.toLowerCase() ?? ''}`} value={text} onChangeText={setText} autoCorrect={false} />
            <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
              <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
                {shown ? `${shown.total} record${shown.total === 1 ? '' : 's'}` : ' '}
              </Txt>
              {d?.canCreate ? <Button small title={`New ${d.label.toLowerCase()}`} icon="plus" onPress={() => void openOsPage(`/e/${entity}?new=1`)} /> : null}
            </Row>
            {error ? <ErrorBanner message={error.message} onRetry={() => { void def.reload(); void list.reload(); }} /> : null}
            {!shown && !error ? <Skeleton height={200} /> : null}
          </View>
        }
        ListEmptyComponent={shown && !error ? <EmptyState icon="doc" title={find ? `Nothing matches “${find}”` : 'Nothing here yet'} /> : undefined}
        ListFooterComponent={shown && size >= 200 && shown.total > rows.length ? <Txt variant="caption" tone="muted">The latest 200 are shown. Search to find older records.</Txt> : undefined}
        renderItem={({ item }) => {
          const title = item._title || `#${item.id}`;
          const status = d?.statusField ? String(item[d.statusField] ?? '') : '';
          return (
            <Card padded={false}>
              <View style={{ paddingHorizontal: space.md }}>
                <ListRow
                  title={title}
                  subtitle={cols.map((f) => fieldText(f, item)).filter((v) => v && !title.includes(v)).slice(0, 4).join(' · ')}
                  right={status ? <Badge label={status} tone="info" /> : undefined}
                  onPress={() => router.push(`/records/${entity}/${item.id}` as never)}
                />
              </View>
            </Card>
          );
        }}
      />
    </>
  );
}
