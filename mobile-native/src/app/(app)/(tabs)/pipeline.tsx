import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SirenActivityCard } from '@/components/siren-ui';
import { Button, EmptyState, ErrorBanner, Row, ScreenHeader, Skeleton } from '@/components/ui';
import { aed, humanize, timeAgo } from '@/lib/format';
import { Brand, fontFor, space, useTheme } from '@/lib/theme';
import type { Lead } from '@/lib/types';
import { useApi } from '@/lib/use-api';

export default function Pipeline() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const [q, setQ] = useState('');
  // Mortgage cases are gone from the app: line deals live in Sales Desk, this tab is enquiries only.
  const leads = useApi<{ leads: Lead[]; todayCount?: number }>('/crm/leads', { pollMs: 90_000 });
  const active = leads;

  const needle = q.trim().toLowerCase();
  const leadList = useMemo(
    () =>
      (leads.data?.leads ?? []).filter(
        (l) => !needle || `${l.contact_name} ${l.reference_code} ${l.source_channel}`.toLowerCase().includes(needle),
      ),
    [leads.data, needle],
  );

  const header = (
    <View>
      <ScreenHeader
        subtitle={`${leads.data?.todayCount ?? 0} new enquiries today`}
        title="Enquiries"
        right={
          <Row style={{ gap: space.sm }}>
            <Button small kind="secondary" title="Sales Desk" icon="pipeline" onPress={() => router.push('/sales-desk')} />
            <Button small title="Enquiry" icon="plus" onPress={() => router.push('/new-lead')} />
          </Row>
        }
      />
      <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
        <View
          style={[
            styles.frostedSearch,
            {
              backgroundColor: dark ? '#102B3D' : '#FFFFFF',
              borderColor: dark ? '#2A4354' : '#DBE9F1',
            },
          ]}>
          <Icon name="search" size={18} color={t.textMuted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search name, reference, source…"
            placeholderTextColor={t.textFaint}
            accessibilityLabel="Search pipeline"
            style={[styles.searchInput, { color: t.text }]}
            clearButtonMode="while-editing"
            autoCorrect={false}
          />
          {q ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={8}
              onPress={() => setQ('')}
              style={[styles.clearBtn, { backgroundColor: dark ? '#1A3F57' : '#EDF4F9' }]}>
              <Icon name="close" size={14} color={t.textMuted} />
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quick quote calculator"
              hitSlop={8}
              onPress={() => router.push('/calculator')}
              style={[styles.calcBtn, { backgroundColor: dark ? '#1A3F57' : '#E3F1FA' }]}>
              <Icon name="calculator" size={16} color={dark ? Brand.goldGleam : Brand.teal} />
            </Pressable>
          )}
        </View>

        {active.error ? <ErrorBanner message={active.error.message} onRetry={active.reload} /> : null}
      </View>

      <View style={{ height: space.md }} />

      {active.loading && !active.data ? (
        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={116} />
          ))}
        </View>
      ) : null}
    </View>
  );

  const refresh = <RefreshControl refreshing={active.refreshing} onRefresh={active.refresh} tintColor={t.brand} />;
  const empty = active.loading ? undefined : active.error?.status === 403 ? (
    <EmptyState icon="lock" title="Pipeline not in your role" body="Ask an owner if you need access." />
  ) : (
    <EmptyState
      icon="pipeline"
      title={needle ? 'No matches' : 'Nothing here yet'}
      body={needle ? 'Try clearing your filter or search query.' : undefined}
    />
  );

  return (
      <FlatList
        style={{ flex: 1, backgroundColor: t.bg }}
        keyboardShouldPersistTaps="handled"
        data={leadList}
        keyExtractor={(l) => l.id}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        refreshControl={refresh}
        contentContainerStyle={{ paddingBottom: 130 }}
        ItemSeparatorComponent={ListGap}
        renderItem={({ item: l }) => (
          <View style={{ paddingHorizontal: space.xl }}>
            <SirenActivityCard
              icon="personAdd"
              accentColor={/won|converted/i.test(l.status) ? '#059669' : /lost|junk/i.test(l.status) ? '#B92B27' : Brand.teal}
              eyebrow={`${l.reference_code} · Client Enquiry`}
              rightLabel={timeAgo(l.created_at)}
              headline={l.contact_name}
              subtitle={`${l.contact_phone_masked}${l.property_price_aed ? ` · Property ${aed(l.property_price_aed)}` : ''}`}
              tags={[humanize(l.status), l.source_channel, l.received_date_dubai || 'Dubai']}
              bookmarked={/won|converted|qualified/i.test(l.status)}
              onPress={() => {
                const canCall = Boolean(l.contact_phone && !/[•*]/.test(l.contact_phone));
                Alert.alert(
                  `${l.reference_code} · ${l.contact_name}`,
                  `Status: ${humanize(l.status)}\nSource: ${l.source_channel}`,
                  [
                    ...(canCall
                      ? [{ text: 'Call Lead', onPress: () => void Linking.openURL(`tel:${l.contact_phone}`) }]
                      : []),
                    { text: 'Close', style: 'cancel' as const },
                  ],
                );
              }}
            />
          </View>
        )}
      />
  );
}

function ListGap() {
  return <View style={{ height: 12 }} />;
}

const styles = StyleSheet.create({
  frostedSearch: {
    height: 52,
    borderRadius: 18,
    borderWidth: 1,
    paddingLeft: 14,
    paddingRight: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#122535',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontSize: 15,
    fontFamily: fontFor(500),
  },
  clearBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calcBtn: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
