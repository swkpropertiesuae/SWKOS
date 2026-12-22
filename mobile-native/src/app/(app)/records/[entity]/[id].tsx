import { Stack, useLocalSearchParams } from 'expo-router';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';

import { Button, Card, ErrorBanner, Row, SectionHeader, Skeleton, Txt } from '@/components/ui';
import { openOsPage } from '@/lib/os-nav';
import { fieldText, type OsRecord, type RecordDef } from '@/lib/records';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

/** One OS record with every filled field, grouped as on the website. */
export default function RecordScreen() {
  const t = useTheme();
  const { entity, id } = useLocalSearchParams<{ entity: string; id: string }>();
  const def = useApi<RecordDef>(`/entity/${entity}`);
  const { data, error, refreshing, refresh, reload } = useApi<OsRecord>(`/api/e/${entity}/${id}`);
  const filled = data && def.data ? def.data.fields.map((f) => ({ ...f, text: fieldText(f, data) })).filter((f) => f.text) : [];
  const sections = [...new Set(filled.map((f) => f.section))];
  const phone = filled.find((f) => f.type === 'phone' && /\d{6}/.test(f.text.replace(/\D/g, '')))?.text.replace(/[^\d+]/g, '');
  const problem = def.error ?? error;

  return (
    <>
      <Stack.Screen options={{ title: def.data?.label ?? '' }} />
      <ScrollView
        style={{ flex: 1, backgroundColor: t.bg }}
        contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.lg }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
        {problem ? <ErrorBanner message={problem.message} onRetry={() => { void def.reload(); void reload(); }} /> : null}
        {!data && !problem ? <Skeleton height={260} /> : null}
        {data ? <Txt variant="title">{data._title || `#${data.id}`}</Txt> : null}
        {data ? (
          <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
            {phone ? <Button small icon="call" title="Call" onPress={() => void Linking.openURL(`tel:${phone}`)} /> : null}
            <Button small kind="secondary" icon="note" title="Edit and more" onPress={() => void openOsPage(`/e/${entity}/${id}`)} />
          </Row>
        ) : null}
        {sections.map((s) => (
          <View key={s}>
            {s ? <SectionHeader title={s} /> : null}
            <Card style={{ gap: space.md }}>
              {filled
                .filter((f) => f.section === s)
                .map((f) => (
                  <View key={f.name}>
                    <Txt variant="caption" tone="muted">
                      {f.label}
                    </Txt>
                    <Txt selectable>{f.text}</Txt>
                  </View>
                ))}
            </Card>
          </View>
        ))}
      </ScrollView>
    </>
  );
}
