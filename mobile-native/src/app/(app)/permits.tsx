import { useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { Alert, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardFrame } from '@/components/keyboard-scroll';
import { Badge, Button, Card, EmptyState, ErrorBanner, Field, Row, SectionHeader, Skeleton, success, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { showDates } from '@/lib/dates';
import { openOsPage } from '@/lib/os-nav';
import type { PermitAlert, PermitRow, PermitsPage } from '@/lib/shared/inventory';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const nameOf = (p: PermitRow) => (p.unit_no ? `Unit ${p.unit_no}, ${p.project}` : p.unit_label || 'No unit chosen');

function AlertCard({ a, canEdit, onDone }: { a: PermitAlert; canEdit: boolean; onDone: () => void }) {
  const [stay, setStay] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (answer: 'removed' | 'available') => {
    setBusy(true);
    try {
      await api(`/api/permits/alerts/${a.id}`, { body: { answer, note } });
      success();
      onDone();
    } catch (e) {
      Alert.alert('Could not save', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const removed = () =>
    Alert.alert('Are all adverts for this unit taken down?', 'The OS then closes the permit and marks its adverts as removed, also on the SWK website. On Bayut, Property Finder and Dubizzle you remove them yourself.', [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Yes, they are removed', onPress: () => void save('removed') },
    ]);
  const open = a.status === 'Open';
  return (
    <Card style={{ gap: space.sm }}>
      <Txt variant="h2">{a.title}</Txt>
      <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
        <Badge label={open ? 'Not answered' : a.status} tone={open ? 'danger' : 'neutral'} />
        {a.sure ? null : <Badge label="Possible match" tone="warning" />}
      </Row>
      <Txt>{a.details}</Txt>
      <Txt variant="caption" tone="muted">{[a.manager_alerted_at ? `Manager told ${showDates(a.manager_alerted_at)}` : 'Manager is told at 07:00', a.owner_alerted_at ? `Owner told ${showDates(a.owner_alerted_at)}` : ''].filter(Boolean).join('. ')}</Txt>
      {open && canEdit ? (
        stay ? (
          <>
            <Field label="Why may the adverts stay?" value={note} onChangeText={setNote} autoFocus />
            <Row style={{ gap: space.sm }}>
              <Button small title="Save" loading={busy} disabled={note.trim().length < 3} onPress={() => void save('available')} />
              <Button small kind="secondary" title="Back" onPress={() => setStay(false)} />
            </Row>
          </>
        ) : (
          <>
            <Button icon="check" title="Adverts removed" loading={busy} onPress={removed} />
            {a.kind === 'Permit ended' ? a.permit_id ? <Button kind="secondary" title="Permit renewed" onPress={() => void openOsPage(`/permits?edit=${a.permit_id}`)} /> : null : <Button kind="secondary" title="Unit is still available" onPress={() => setStay(true)} />}
          </>
        )
      ) : null}
    </Card>
  );
}

/** Trakheesi permits with their units and adverts, and the alerts that need an answer. */
export default function Permits() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { alert, id } = useLocalSearchParams<{ alert?: string; id?: string }>();
  const { data, error, loading, refresh, refreshing, reload } = useApi<PermitsPage>('/api/permits');
  const [text, setText] = useState('');
  const alerts = (data?.alerts ?? []).filter((a) => a.status === 'Open' || a.id === Number(alert)).sort((a, b) => Number(b.id === Number(alert)) - Number(a.id === Number(alert)));
  const permits = useMemo(() => {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return (data?.permits ?? [])
      .filter((p) => (words.length || p.status === 'Active' || p.id === Number(id)) && words.every((w) => [nameOf(p), p.permit_no, p.agent_name, ...p.adverts.map((a) => a.portal)].join(' ').toLowerCase().includes(w)))
      .sort((a, b) => Number(b.id === Number(id)) - Number(a.id === Number(id)));
  }, [data, text, id]);
  return (
    <KeyboardFrame style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={permits}
        keyExtractor={(p) => String(p.id)}
        keyboardShouldPersistTaps="handled"
        refreshing={refreshing}
        onRefresh={refresh}
        contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: Math.max(60, insets.bottom + 40) }}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
            {alerts.length ? <SectionHeader title="Needs an answer" /> : null}
            {alerts.map((a) => <AlertCard key={a.id} a={a} canEdit={!!data?.can_edit} onDone={reload} />)}
            {data?.can_edit ? <Button small kind="secondary" icon="plus" title="Add a permit" onPress={() => void openOsPage('/permits?new=yes')} /> : null}
            <Field label="Permit number, unit, building or agent" value={text} onChangeText={setText} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
          </View>
        }
        ListEmptyComponent={loading && !data ? <Skeleton height={120} /> : data ? <EmptyState icon="shield" title={text ? 'No permit found' : 'No active permits'} body="The Owner, Admin or Manager adds permits." /> : undefined}
        renderItem={({ item: p }) => (
          <Card style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
              <Txt variant="h2" style={{ flex: 1 }}>{nameOf(p)}</Txt>
              <Badge label={p.status} tone={p.status === 'Active' ? 'success' : p.status === 'Expired' ? 'danger' : 'neutral'} />
            </Row>
            <Txt>{`Permit ${p.permit_no}`}</Txt>
            <Txt tone="muted">{[p.purpose, p.expiry_date ? `valid until ${showDates(p.expiry_date)}` : 'no end date entered', p.agent_name ?? ''].filter(Boolean).join(' · ')}</Txt>
            {p.adverts.map((a) => {
              const url = a.url && /^https?:\/\//i.test(a.url) ? a.url : null;
              return url ? (
                <Button key={`${a.website}${a.id}`} small kind="secondary" icon="globe" title={`${a.portal}: ${a.status}`} onPress={() => void openBrowserAsync(url)} />
              ) : (
                <Txt key={`${a.website}${a.id}`}>{`${a.portal}: ${a.status}`}</Txt>
              );
            })}
            {data?.can_edit ? <Button small kind="ghost" icon="note" title="Change or add an advert" onPress={() => void openOsPage(`/permits?id=${p.id}`)} /> : null}
          </Card>
        )}
      />
    </KeyboardFrame>
  );
}
