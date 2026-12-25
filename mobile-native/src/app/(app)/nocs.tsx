import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardFrame } from '@/components/keyboard-scroll';
import { NocBadge, useNocs } from '@/components/noc-parts';
import { Button, Card, Chip, EmptyState, ErrorBanner, Field, Skeleton, Txt } from '@/components/ui';
import { findNocs, lines, nocAreas, nocStatus, type Noc } from '@/lib/nocs';
import { openOsPage } from '@/lib/os-nav';
import { space, useTheme } from '@/lib/theme';

/** Building NOCs: find the building, open the letter and show it at the site. */
export default function NocsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const { data, error, loading, offline, refresh, refreshing, reload } = useNocs();
  const [text, setText] = useState(q ?? '');
  const [area, setArea] = useState('');
  const all = useMemo(() => data?.nocs ?? [], [data]);
  const areas = useMemo(() => {
    const count = new Map<string, number>();
    for (const n of all) for (const a of nocAreas(n)) count.set(a, (count.get(a) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [all]);
  const found = useMemo(() => {
    const r = findNocs(area ? all.filter((n) => nocAreas(n).includes(area)) : all, text);
    const ended = (n: Noc) => Number(nocStatus(n.expiry_date).state === 'expired');
    return r.exact ? { ...r, nocs: [...r.nocs].sort((a, b) => ended(a) - ended(b)) } : r;
  }, [all, area, text]);

  return (
    <KeyboardFrame style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={found.nocs}
        keyExtractor={(n) => String(n.id)}
        keyboardShouldPersistTaps="handled"
        refreshing={refreshing}
        onRefresh={refresh}
        contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: Math.max(60, insets.bottom + 40) }}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            {offline ? <Txt tone="muted">No connection. You see the copy saved on this phone.</Txt> : error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
            <Field label="Building, area or company" value={text} onChangeText={setText} placeholder="e.g. Sandhurst, JVC, New Sinclair" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.sm }} style={{ marginHorizontal: -space.xl, paddingHorizontal: space.xl }}>
              <Chip label="All areas" count={all.length} selected={!area} onPress={() => setArea('')} />
              {areas.map(([a, n]) => (
                <Chip key={a} label={a} count={n} selected={area === a} onPress={() => setArea(a)} />
              ))}
            </ScrollView>
            {data?.can_edit ? <Button small kind="secondary" icon="plus" title="Add a NOC" onPress={() => void openOsPage('/nocs?edit=new')} /> : null}
            {!found.exact && found.nocs.length ? <Txt tone="muted">No NOC has all these words. These are the closest.</Txt> : null}
          </View>
        }
        ListEmptyComponent={
          loading && !data ? (
            <Skeleton height={120} />
          ) : data ? (
            <EmptyState icon="doc" title="No NOC found for this" body="Try the building name alone, or the area. If it is not here, SWK has no NOC for it: ask the office before you advertise or show." />
          ) : undefined
        }
        renderItem={({ item: n }) => {
          const buildings = lines(n.buildings);
          return (
            <Card onPress={() => router.push(`/noc/${n.id}` as never)} style={{ gap: 6 }}>
              <Txt variant="h2">{n.name}</Txt>
              <NocBadge noc={n} />
              <Txt variant="bodyStrong">{`${n.areas} · ${n.allowed_for}`}</Txt>
              <Txt variant="caption" tone="muted">{`${buildings.slice(0, 3).join(' · ')}${buildings.length > 3 ? ` and ${buildings.length - 3} more` : ''}`}</Txt>
            </Card>
          );
        }}
      />
    </KeyboardFrame>
  );
}
