import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Card, ErrorBanner, ListRow, SectionHeader, Skeleton } from '@/components/ui';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

/** One sheet per kind of entry. */
export default function SheetsScreen() {
  const t = useTheme();
  const { data, error, reload } = useApi<{ sheets: { key: string; group: string; label: string; about: string }[] }>('/sheets');
  const groups = [...new Set(data?.sheets.map((s) => s.group))];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: 60, gap: space.md }}>
      {error && !data ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {!data && !error ? <Skeleton height={320} /> : null}
      {groups.map((g) => (
        <View key={g}>
          <SectionHeader title={g} />
          <Card padded={false}>
            {data!.sheets.filter((s) => s.group === g).map((s) => (
              <ListRow key={s.key} chevron title={s.label} subtitle={s.about} onPress={() => router.push(`/sheets/${s.key}` as never)} />
            ))}
          </Card>
        </View>
      ))}
    </ScrollView>
  );
}
