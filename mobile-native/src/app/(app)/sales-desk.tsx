import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import type { IconName } from '@/components/icon';
import { Badge, Button, Card, EmptyState, ErrorBanner, IconBubble, KpiTile, SectionHeader, Segmented, Skeleton, Txt, type Tone } from '@/components/ui';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

export type DeskKind = 'deal' | 'inventory' | 'viewing' | 'noc' | 'contact';
export interface DeskEntry {
  id: number;
  kind: DeskKind;
  agent_name: string;
  title: string;
  purpose: string;
  stage: string;
  status: string;
  contact_name: string;
  contact_phone: string;
  community: string;
  project: string;
  unit_ref: string;
  price_aed: number | null;
  scheduled_at: string | null;
  next_step_at: string | null;
}
interface Today {
  day: string;
  supervisor: boolean;
  counts: Record<DeskKind, number>;
  viewings_today: DeskEntry[];
  due: DeskEntry[];
  today_items: DeskEntry[];
  board: { code: string; label: string; step: number; color: string; deals: DeskEntry[] }[];
  open_deals: number;
  pipeline_value_aed: number;
}

export const KIND_ICON: Record<DeskKind, IconName> = { deal: 'pipeline', inventory: 'home', viewing: 'clock', noc: 'doc', contact: 'personAdd' };
export const KIND_LABEL: Record<DeskKind, string> = { deal: 'Deal', inventory: 'Listing', viewing: 'Viewing', noc: 'NOC applied', contact: 'New contact' };
const aed = (n: number | null | undefined) => (n ? `AED ${Math.round(n).toLocaleString('en-AE')}` : '');
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const tone = (s: string): Tone => (/won|sold|rented|approved|done|qualified/i.test(s) ? 'success' : /lost|rejected|cancel|no-show|not interested/i.test(s) ? 'danger' : /hold|review|scheduled|reserved|applied|contacted/i.test(s) ? 'warning' : 'info');

function EntryRow({ e, showAgent }: { e: DeskEntry; showAgent: boolean }) {
  const t = useTheme();
  const sub = [KIND_LABEL[e.kind], e.contact_name, e.scheduled_at ? when(e.scheduled_at) : '', aed(e.price_aed), showAgent ? e.agent_name : ''].filter(Boolean).join(' · ');
  return (
    <Card onPress={() => router.push({ pathname: '/desk/[id]', params: { id: String(e.id) } })} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <IconBubble name={KIND_ICON[e.kind]} color={t.primary} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {e.title}
        </Txt>
        <Txt variant="caption" tone="muted" numberOfLines={1}>
          {sub}
        </Txt>
      </View>
      <Badge label={e.status} tone={tone(e.status)} />
    </Card>
  );
}

export default function SalesDesk() {
  const t = useTheme();
  const [view, setView] = useState<'today' | 'board'>('today');
  const today = useApi<Today>('/api/sales-desk/today', { pollMs: 60_000 });
  const d = today.data;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} refreshControl={<RefreshControl refreshing={today.refreshing} onRefresh={today.refresh} />}>
      <Stack.Screen options={{ title: 'Sales Desk' }} />
      <Txt tone="muted">{d ? `Your day · ${d.day}` : 'Deals, inventory, viewings, NOCs and new contacts.'}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {(Object.keys(KIND_LABEL) as DeskKind[]).map((k) => (
          <Button key={k} small kind="secondary" icon="plus" title={KIND_LABEL[k]} onPress={() => router.push({ pathname: '/desk/[id]', params: { id: 'new', kind: k } })} />
        ))}
      </View>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'board', label: 'Deal board' },
        ]}
      />
      {today.error && !d ? <ErrorBanner message={today.error.message} onRetry={today.reload} /> : null}
      {!d ? (
        <Skeleton height={220} />
      ) : view === 'today' ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            <KpiTile label="Open deals" value={String(d.open_deals)} icon="pipeline" onPress={() => setView('board')} />
            <KpiTile label="Pipeline" value={aed(d.pipeline_value_aed) || 'AED 0'} icon="money" tone={t.success} />
            <KpiTile label="Viewings today" value={String(d.viewings_today.length)} icon="clock" />
            <KpiTile label="New contacts" value={String(d.counts.contact)} icon="personAdd" />
          </View>
          <SectionHeader title="Viewings today" />
          {d.viewings_today.length ? d.viewings_today.map((e) => <EntryRow key={e.id} e={e} showAgent={d.supervisor} />) : <Txt tone="muted">No viewings booked for today.</Txt>}
          <SectionHeader title="Follow-ups due" />
          {d.due.length ? d.due.map((e) => <EntryRow key={e.id} e={e} showAgent={d.supervisor} />) : <Txt tone="muted">Nothing due. Well done.</Txt>}
          <SectionHeader title="Added today" />
          {d.today_items.length ? d.today_items.map((e) => <EntryRow key={e.id} e={e} showAgent={d.supervisor} />) : <EmptyState icon="note" title="Nothing logged yet today" body="Use the buttons above to add your day." />}
        </>
      ) : (
        d.board.map((col) => (
          <View key={col.code} style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: col.color }} />
              <Txt variant="bodyStrong" style={{ flex: 1 }}>
                {col.step}. {col.label}
              </Txt>
              <Txt variant="caption" tone="muted">
                {col.deals.length}
              </Txt>
            </View>
            {col.deals.map((e) => (
              <EntryRow key={e.id} e={e} showAgent={d.supervisor} />
            ))}
          </View>
        ))
      )}
    </ScrollView>
  );
}
