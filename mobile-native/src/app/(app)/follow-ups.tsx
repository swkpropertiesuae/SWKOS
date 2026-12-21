import { useMemo, useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { LogFollowUpSheet } from '@/components/log-follow-up-sheet';
import { Badge, Card, Chip, EmptyState, ErrorBanner, Row, Segmented, Skeleton, tap, Txt } from '@/components/ui';
import { isSupervisor, useAuth } from '@/lib/auth';
import { aed } from '@/lib/format';
import { Brand, radius, space, useTheme } from '@/lib/theme';
import type { FollowUpBucket, FollowUpLead, FollowUpsResponse } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const BUCKETS: { key: FollowUpBucket; label: string }[] = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'dueToday', label: 'Today' },
  { key: 'later', label: 'Later' },
  { key: 'noDate', label: 'No date' },
];

/** Follow-ups — open enquiries by next follow-up date, Mine / Team (Betterway Follow-ups screen). */
export default function FollowUpsScreen() {
  const t = useTheme();
  const { user } = useAuth();
  const [scope, setScope] = useState<'mine' | 'team'>('mine');
  const [bucket, setBucket] = useState<FollowUpBucket>('overdue');
  const [query, setQuery] = useState('');
  const { data, error, loading, refreshing, refresh, reload } = useApi<FollowUpsResponse>(
    `/follow-ups${scope === 'team' ? '?scope=team' : ''}`,
  );

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const digits = needle.replace(/\D/g, '');
    return (data?.items ?? []).filter(
      (i) =>
        i.bucket === bucket &&
        (!needle ||
          `${i.name} ${i.ref} ${i.area} ${i.source}`.toLowerCase().includes(needle) ||
          (digits.length >= 3 && i.phone.replace(/\D/g, '').includes(digits))),
    );
  }, [bucket, data?.items, query]);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <Txt variant="caption" tone="muted">
        {scope === 'team' ? 'All open enquiries' : 'Your open enquiries'}, by next follow-up date
      </Txt>
      {data?.canSeeTeam || isSupervisor(user) ? (
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'mine', label: 'Mine' },
            { value: 'team', label: 'Team' },
          ]}
        />
      ) : null}
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search name, reference, phone…"
        placeholderTextColor={t.textFaint}
        accessibilityLabel="Search follow-ups"
        style={[st.search, { borderColor: t.border, color: t.text, backgroundColor: t.surface }]}
      />
      <Row style={{ gap: 6, flexWrap: 'wrap' }}>
        {BUCKETS.map((b) => (
          <Chip key={b.key} label={b.label} count={data?.counts[b.key]} selected={bucket === b.key} onPress={() => setBucket(b.key)} />
        ))}
      </Row>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.md }}
      data={loading && !data ? [] : items}
      keyExtractor={(i) => i.id}
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}
      ListEmptyComponent={
        loading && !data ? (
          <Skeleton height={140} />
        ) : (
          <EmptyState
            icon="checkCircle"
            title="Nothing here"
            body={bucket === 'overdue' && !query ? 'No overdue follow-ups.' : undefined}
          />
        )
      }
      renderItem={({ item }) => <FollowUpCard item={item} team={scope === 'team'} onSaved={reload} />}
    />
  );
}

function FollowUpCard({ item, team, onSaved }: { item: FollowUpLead; team: boolean; onSaved: () => void }) {
  const t = useTheme();
  const [logging, setLogging] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const phone = item.phone.replace(/[^\d+]/g, '');
  const callable = phone.replace(/\D/g, '').length >= 7; // masked numbers (••••) are not dialable
  const dueColor = item.bucket === 'overdue' ? t.danger : item.bucket === 'dueToday' ? t.warning : t.textMuted;

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', gap: space.sm, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {item.name}
          </Txt>
          <Txt variant="caption" tone="faint" numberOfLines={1}>
            {[item.ref, item.area, item.source, team ? item.ownerName : ''].filter(Boolean).join(' · ')}
          </Txt>
        </View>
        <Badge label={item.status} tone="info" />
      </Row>
      <Txt variant="caption" style={{ color: dueColor, marginTop: 6, fontWeight: '700' }}>
        {item.nextFollowUp ? `Next: ${item.nextFollowUp}` : 'No follow-up date set'}
        {item.budgetAed > 0 ? <Txt variant="caption" tone="muted">{`  ·  ${aed(item.budgetAed)}`}</Txt> : null}
      </Txt>
      {item.lastRemark ? (
        <Txt variant="caption" tone="muted" numberOfLines={2} style={{ marginTop: 4 }}>
          {item.lastRemark}
        </Txt>
      ) : null}

      <Row style={{ gap: space.xs, marginTop: space.sm, flexWrap: 'wrap' }}>
        {callable ? (
          <>
            <Action icon="call" label="Call" onPress={() => void Linking.openURL(`tel:${phone}`)} />
            <Action
              icon="chat"
              label="WhatsApp"
              onPress={() =>
                void Linking.openURL(
                  `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hello ${item.name}, following up from SWK Properties Dubai.`)}`,
                )
              }
            />
          </>
        ) : null}
        {item.canLog ? <Action icon="plus" label="Log follow-up" strong onPress={() => setLogging(true)} /> : null}
      </Row>

      {item.history.length ? (
        <View style={{ marginTop: space.sm }}>
          <Pressable onPress={() => setShowHistory((v) => !v)} hitSlop={8}>
            <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
              {showHistory ? 'Hide history' : `History (${item.history.length})`}
            </Txt>
          </Pressable>
          {showHistory
            ? item.history.map((h, i) => (
                <View key={i} style={[st.history, { borderColor: t.border }]}>
                  <Txt variant="caption" tone="faint">
                    {h.date} · {h.by}
                  </Txt>
                  <Txt variant="caption">{h.text}</Txt>
                </View>
              ))
            : null}
        </View>
      ) : null}

      <LogFollowUpSheet
        visible={logging}
        onClose={() => setLogging(false)}
        onSaved={onSaved}
        entity="lead"
        recordId={item.id}
        title={item.name}
        subtitle={item.ref}
      />
    </Card>
  );
}

function Action({ icon, label, strong, onPress }: { icon: IconName; label: string; strong?: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      style={[st.action, { borderColor: strong ? Brand.navy : t.border, backgroundColor: strong ? Brand.navy : t.surface }]}>
      <Icon name={icon} size={13} color={strong ? '#FFFFFF' : Brand.teal} />
      <Txt variant="caption" style={{ fontWeight: '700', fontSize: 11.5, color: strong ? '#FFFFFF' : t.text }}>
        {label}
      </Txt>
    </Pressable>
  );
}

const st = StyleSheet.create({
  search: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  history: { borderLeftWidth: 2, paddingLeft: 8, marginTop: 6 },
});
