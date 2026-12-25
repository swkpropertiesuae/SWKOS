import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardFrame } from '@/components/keyboard-scroll';
import { Badge, Button, Card, Chip, EmptyState, ErrorBanner, Field, Row, Skeleton, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { showDates } from '@/lib/dates';
import { openOsPage } from '@/lib/os-nav';
import { beds, priceOf, type Stock, type StockUnit } from '@/lib/shared/inventory';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const facts = (u: StockUnit) => [beds(u.bedrooms) || u.unit_type, u.area_sqft ? `${Number(u.area_sqft).toLocaleString('en-US')} sq ft` : '', u.floor_no !== null && u.floor_no !== undefined ? `Floor ${u.floor_no}` : '', u.view ? `${u.view} view` : ''].filter(Boolean).join(' · ');

function UnitCard({ u, open, canEdit, onPress }: { u: StockUnit; open: boolean; canEdit: boolean; onPress: () => void }) {
  const more: [string, string][] = [
    ['Service charge', u.service_charge_annual ? `AED ${u.service_charge_annual.toLocaleString('en-US')} a year` : ''],
    ['Furnishing', u.furnishing ?? ''],
    ['Parking', u.parking ?? ''],
    ...Object.entries(u.details),
    ...Object.entries(u.contacts ?? {}),
  ];
  return (
    <Card onPress={onPress} style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
        <Txt variant="h2" style={{ flex: 1 }}>{u.project}</Txt>
        <Badge label={u.status} tone={u.status === 'Available' ? 'success' : 'warning'} />
      </Row>
      <Txt>{`Unit ${u.unit_no} · ${u.offered === 'Rent' ? 'For rent' : 'For sale'}`}</Txt>
      <Txt variant="h2">{priceOf(u)}</Txt>
      <Txt tone="muted">{facts(u) || 'No size on the list'}</Txt>
      {u.permits.length || u.adverts.length ? (
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          {u.permits.length ? <Badge label="Permit" tone="success" /> : null}
          {u.adverts.map((a, i) => <Badge key={i} label={a.portal} />)}
        </Row>
      ) : null}
      {u.source ? <Txt variant="caption" tone="muted">{`${u.source}, ${showDates(u.list_date ?? '')}`}</Txt> : null}
      {open ? (
        <View style={{ gap: 6, paddingTop: space.sm }}>
          {more.filter((m) => m[1]).map(([k, v]) => <Txt key={k}>{`${k}: ${v}`}</Txt>)}
          {u.permits.length ? u.permits.map((p) => <Txt key={p.id}>{`Trakheesi permit ${p.permit_no}${p.expiry_date ? `, valid until ${showDates(p.expiry_date)}` : ''}`}</Txt>) : <Txt tone="muted">No Trakheesi permit yet. Do not advertise this unit before it has one.</Txt>}
          {canEdit && !u.permits.length ? <Button small kind="secondary" icon="plus" title="Add its permit" onPress={() => void openOsPage(`/permits?new=${u.id}`)} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

/** Units SWK can offer now, from the newest lists of developers and management. */
export default function AvailableInventory() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { q: first } = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState(first ?? '');
  const [q, setQ] = useState(first ?? '');
  const [offered, setOffered] = useState('');
  const [rooms, setRooms] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const query = new URLSearchParams({ q, offered, beds: rooms }).toString();
  const { data, error, loading, refresh, refreshing, reload } = useApi<Stock>(`/api/available-inventory?${query}`);
  const [more, setMore] = useState<{ query: string; units: StockUnit[] }>({ query: '', units: [] });
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 400);
    return () => clearTimeout(timer);
  }, [text]);
  const units = [...(data?.units ?? []), ...(more.query === query ? more.units : [])].filter((u, i, all) => all.findIndex((x) => x.id === u.id) === i);
  const loadMore = async () => {
    if (adding || !data || units.length >= data.total) return;
    setAdding(true);
    try {
      const next = await api<Stock>(`/api/available-inventory?${query}&offset=${units.length}`);
      setMore((m) => ({ query, units: [...(m.query === query ? m.units : []), ...next.units] }));
    } catch {
      /* the button stays, so it can be pressed again */
    } finally {
      setAdding(false);
    }
  };
  return (
    <KeyboardFrame style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={units}
        keyExtractor={(u) => String(u.id)}
        keyboardShouldPersistTaps="handled"
        refreshing={refreshing}
        onRefresh={refresh}
        contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: Math.max(60, insets.bottom + 40) }}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
            {data?.can_edit ? <Button icon="paperclip" title={data.waiting ? `Inventory lists (${data.waiting} to check)` : 'Add inventory list'} onPress={() => router.push('/inventory-lists' as never)} /> : null}
            <Field label="Building, unit, area or developer" value={text} onChangeText={setText} placeholder="e.g. Creek Edge 1502" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.sm }} style={{ marginHorizontal: -space.xl, paddingHorizontal: space.xl }}>
              {['Sale', 'Rent'].map((o) => <Chip key={o} label={`For ${o.toLowerCase()}`} selected={offered === o} onPress={() => setOffered(offered === o ? '' : o)} />)}
              {[['0', 'Studio'], ['1', '1 bed'], ['2', '2 bed'], ['3', '3 bed'], ['4', '4 or more']].map(([k, l]) => <Chip key={k} label={l!} selected={rooms === k} onPress={() => setRooms(rooms === k ? '' : k!)} />)}
            </ScrollView>
            {data ? <Txt tone="muted">{`${data.total.toLocaleString('en-US')} unit${data.total === 1 ? '' : 's'}`}</Txt> : null}
          </View>
        }
        ListEmptyComponent={loading && !data ? <Skeleton height={120} /> : data ? <EmptyState icon="building" title="No units found" body={q || offered || rooms ? 'Change the search or the filters.' : 'Units appear here when the Owner, Admin or Manager adds an inventory list.'} /> : undefined}
        renderItem={({ item: u }) => <UnitCard u={u} open={open === u.id} canEdit={!!data?.can_edit} onPress={() => setOpen(open === u.id ? null : u.id)} />}
        ListFooterComponent={data && units.length && units.length < data.total ? <Button kind="secondary" title="Show more" loading={adding} onPress={() => void loadMore()} /> : undefined}
      />
    </KeyboardFrame>
  );
}
