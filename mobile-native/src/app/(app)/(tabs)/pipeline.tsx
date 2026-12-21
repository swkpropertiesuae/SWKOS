import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SirenActivityCard, SirenFilterPills } from '@/components/siren-ui';
import { Button, EmptyState, ErrorBanner, Row, ScreenHeader, Segmented, Skeleton } from '@/components/ui';
import { aed, humanize, timeAgo } from '@/lib/format';
import { STAGES, stageOf } from '@/lib/stages';
import { Brand, fontFor, space, useTheme } from '@/lib/theme';
import type { Lead, MortgageCase } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type View_ = 'cases' | 'leads';

export default function Pipeline() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const params = useLocalSearchParams<{ stage?: string; view?: string }>();
  const [view, setView] = useState<View_>(params.view === 'leads' ? 'leads' : 'cases');
  const [stage, setStage] = useState<string | null>(params.stage ?? null);
  const [q, setQ] = useState('');

  // Deep links from the Command screen (funnel rows, KPI tiles) re-target this tab (adjust-state-on-prop-change).
  const linkKey = `${params.stage ?? ''}|${params.view ?? ''}`;
  const [seenLink, setSeenLink] = useState(linkKey);
  if (linkKey !== seenLink) {
    setSeenLink(linkKey);
    if (params.stage) {
      setView('cases');
      setStage(params.stage);
    } else if (params.view === 'leads') setView('leads');
  }

  const cases = useApi<{ cases: MortgageCase[] }>(view === 'cases' ? '/pipeline/cases' : null, { pollMs: 90_000 });
  const leads = useApi<{ leads: Lead[]; todayCount?: number }>(view === 'leads' ? '/crm/leads' : null, { pollMs: 90_000 });
  const active = view === 'cases' ? cases : leads;

  const needle = q.trim().toLowerCase();
  const caseList = useMemo(
    () =>
      (cases.data?.cases ?? []).filter(
        (c) =>
          (!stage || c.stage_code === stage) &&
          (!needle || `${c.borrower_name} ${c.case_code} ${c.community} ${c.developer}`.toLowerCase().includes(needle)),
      ),
    [cases.data, stage, needle],
  );
  const leadList = useMemo(
    () =>
      (leads.data?.leads ?? []).filter(
        (l) => !needle || `${l.contact_name} ${l.reference_code} ${l.source_channel}`.toLowerCase().includes(needle),
      ),
    [leads.data, needle],
  );

  const stagePills = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of cases.data?.cases ?? []) counts[c.stage_code] = (counts[c.stage_code] ?? 0) + 1;
    return [
      { key: '__all__', label: 'All Stages', count: cases.data?.cases.length },
      ...STAGES.map((s) => ({
        key: s.code,
        label: s.shortLabel,
        count: counts[s.code] ?? 0,
      })),
    ];
  }, [cases.data]);

  const header = (
    <View>
      <ScreenHeader
        subtitle={
          view === 'cases'
            ? `${cases.data?.cases.length ?? '–'} live property deals`
            : `${leads.data?.todayCount ?? 0} new enquiries today`
        }
        title="Deals Board"
        right={
          <Row style={{ gap: space.sm }}>
            <Button small title="Enquiry" icon="plus" onPress={() => router.push('/new-lead')} />
          </Row>
        }
      />
      <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
        <Segmented<View_>
          value={view}
          onChange={setView}
          options={[
            { value: 'cases', label: 'Property deals' },
            { value: 'leads', label: 'Leads (Ref #)' },
          ]}
        />

        <View
          style={[
            styles.frostedSearch,
            {
              backgroundColor: dark ? '#10233D' : '#FFFFFF',
              borderColor: dark ? '#1E3A5F' : '#DCE5F0',
            },
          ]}>
          <Icon name="search" size={18} color={t.textMuted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={view === 'cases' ? 'Search client, deal ref, community…' : 'Search name, reference, source…'}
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
              style={[styles.clearBtn, { backgroundColor: dark ? '#1A3457' : '#EDF3F9' }]}>
              <Icon name="close" size={14} color={t.textMuted} />
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quick quote calculator"
              hitSlop={8}
              onPress={() => router.push('/calculator')}
              style={[styles.calcBtn, { backgroundColor: dark ? '#1A3457' : '#E3EFFA' }]}>
              <Icon name="calculator" size={16} color={dark ? Brand.goldGleam : Brand.teal} />
            </Pressable>
          )}
        </View>

        {active.error ? <ErrorBanner message={active.error.message} onRetry={active.reload} /> : null}
      </View>

      {view === 'cases' ? (
        <SirenFilterPills
          items={stagePills}
          selectedKey={stage ?? '__all__'}
          onSelect={(key) => setStage(key === '__all__' || key === stage ? null : key)}
          contentContainerStyle={{ paddingHorizontal: space.xl, paddingVertical: space.md }}
        />
      ) : (
        <View style={{ height: space.md }} />
      )}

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
      title={needle || stage ? 'No matches' : 'Nothing here yet'}
      body={needle || stage ? 'Try clearing your filter or search query.' : undefined}
    />
  );

  if (view === 'leads') {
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

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      keyboardShouldPersistTaps="handled"
      data={caseList}
      keyExtractor={(c) => c.id}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      refreshControl={refresh}
      contentContainerStyle={{ paddingBottom: 130 }}
      ItemSeparatorComponent={ListGap}
      renderItem={({ item: c }) => {
        const st = stageOf(c.stage_code);
        const location = [c.community, c.emirate].filter(Boolean).join(', ') || 'Dubai';
        return (
          <View style={{ paddingHorizontal: space.xl }}>
            <SirenActivityCard
              icon="building"
              accentColor={st.accentHex || Brand.teal}
              eyebrow={`${c.case_code} · ${st.ownerDesk}`}
              rightLabel={timeAgo(c.updated_at)}
              headline={c.borrower_name}
              subtitle={`${aed(c.requested_loan_aed)}${c.property_price_aed ? ` · Property ${aed(c.property_price_aed)}` : ''}`}
              tags={[`${String(st.order).padStart(2, '0')} ${st.shortLabel}`, c.mortgage_type, location]}
              bookmarked={st.order >= 6}
              onPress={() => router.push({ pathname: '/case/[id]', params: { id: c.id } })}
            />
          </View>
        );
      }}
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
    shadowColor: '#061428',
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
