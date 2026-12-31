import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, Share, View } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import type { IconName } from '@/components/icon';
import { Badge, Button, Card, Chip, EmptyState, ErrorBanner, Field, IconBubble, KpiTile, SectionHeader, Segmented, Skeleton, Txt, type Tone } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { clientSignOff } from '@/lib/config';
import { BUSINESS_LINES, type BusinessLine } from '@/lib/shared/business-lines';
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
  lost_deals: number;
  commission_expected_aed: number;
  commission_received_aed: number;
  open_permits: number;
}
interface InventoryRow {
  ref: string;
  source: 'Sales Desk' | 'SWK OS';
  id: number;
  line: BusinessLine;
  title: string;
  community: string;
  project: string;
  unit_ref: string;
  property_type: string;
  bedrooms: string;
  size_sqft: number | null;
  price_aed: number | null;
  status: string;
  agent_name: string;
  /** the off-plan project or unit behind this row */
  share?: { entity: 'properties' | 'units'; id: number };
}

export const KIND_ICON: Record<DeskKind, IconName> = { deal: 'pipeline', inventory: 'home', viewing: 'clock', noc: 'doc', contact: 'personAdd' };
export const KIND_LABEL: Record<DeskKind, string> = { deal: 'Deal', inventory: 'Listing', viewing: 'Viewing', noc: 'NOC / permit', contact: 'New contact' };
const aed = (n: number | null | undefined) => (n ? `AED ${Math.round(n).toLocaleString('en-AE')}` : '');
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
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

function InventoryCard({ r }: { r: InventoryRow }) {
  const { user } = useAuth();
  const t = useTheme();
  const place = [r.project, r.community, r.unit_ref].filter(Boolean).join(' · ');
  const spec = [r.bedrooms ? (/^\d+$/.test(r.bedrooms) ? `${r.bedrooms} BR` : r.bedrooms) : '', r.property_type, r.size_sqft ? `${Math.round(r.size_sqft)} sq ft` : '', aed(r.price_aed) + (r.price_aed && r.line === 'Leasing' ? '/yr' : '')].filter(Boolean).join(' · ');
  const startDeal = () =>
    router.push({
      pathname: '/desk/[id]',
      params: { id: 'new', kind: 'deal', purpose: r.line, inventory_ref: r.ref, project: r.project, community: r.community, unit_ref: r.unit_ref, property_type: r.property_type, bedrooms: r.bedrooms, price_aed: r.price_aed ? String(r.price_aed) : '' },
    });
  const promote = async () => {
    let message = [r.title, place, spec, clientSignOff(user?.name)].filter(Boolean).join('\n');
    try {
      // an off-plan project goes out with its full message and its page on projects.swk.properties
      const full = r.share ? (await api<{ message: string | null }>(`/api/share-message?entity=${r.share.entity}&ids=${r.share.id}`)).message : null;
      if (full) message = r.source === 'Sales Desk' ? [r.title, spec, '', full].join('\n') : full;
      await Share.share({ message });
    } catch (e) {
      Alert.alert('Could not prepare the message', (e as Error).message);
    }
  };
  return (
    <Card onPress={r.source === 'Sales Desk' ? () => router.push({ pathname: '/desk/[id]', params: { id: String(r.id) } }) : undefined} style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <IconBubble name={r.source === 'SWK OS' ? 'building' : 'home'} color={t.primary} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {r.title}
          </Txt>
          <Txt variant="caption" tone="muted" numberOfLines={1}>
            {place || r.source}
          </Txt>
        </View>
        <Badge label={r.line} tone="info" />
      </View>
      {spec ? (
        <Txt variant="caption" numberOfLines={1}>
          {spec}
        </Txt>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button small icon="pipeline" title="Start deal" onPress={startDeal} />
        </View>
        <View style={{ flex: 1 }}>
          <Button small kind="secondary" icon="send" title="Promote" onPress={() => void promote()} />
        </View>
      </View>
    </Card>
  );
}

/** Staff outside the desk see only the NOCs and permits handed to them. */
function HandedToMe() {
  const t = useTheme();
  const list = useApi<{ rows: DeskEntry[] }>('/api/sales-desk/entries', { pollMs: 60_000 });
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: 80 }} refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />}>
      <Stack.Screen options={{ title: 'Handed to you' }} />
      <Txt tone="muted">NOCs and permits a colleague asked you to apply for. Update the status as it moves.</Txt>
      {list.error && !list.data ? <ErrorBanner message={list.error.message} onRetry={list.reload} /> : null}
      {!list.data ? <Skeleton height={160} /> : list.data.rows.length ? list.data.rows.map((e) => <EntryRow key={e.id} e={e} showAgent />) : <EmptyState icon="doc" title="Nothing handed to you" />}
    </KeyboardScroll>
  );
}

export default function SalesDesk() {
  const meta = useApi<{ handler_only?: boolean }>('/api/sales-desk/meta');
  if (!meta.data) return <Skeleton height={220} style={{ margin: space.xl }} />;
  return meta.data.handler_only ? <HandedToMe /> : <Desk />;
}

function Desk() {
  const t = useTheme();
  const [view, setView] = useState<'today' | 'board' | 'inventory'>('today');
  const [line, setLine] = useState<BusinessLine | ''>('');
  const [needle, setNeedle] = useState('');
  const qs = line ? `?line=${encodeURIComponent(line)}` : '';
  const today = useApi<Today>(`/api/sales-desk/today${qs}`, { pollMs: 60_000 });
  const inventory = useApi<{ rows: InventoryRow[]; counts: Record<BusinessLine, number> }>(view === 'inventory' ? `/api/sales-desk/inventory${qs}` : null, { pollMs: 60_000 });
  const d = today.data;
  const n = needle.trim().toLowerCase();
  const invRows = (inventory.data?.rows ?? []).filter((r) => !n || `${r.title} ${r.project} ${r.community} ${r.unit_ref}`.toLowerCase().includes(n));
  const active = view === 'inventory' ? inventory : today;

  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} refreshControl={<RefreshControl refreshing={active.refreshing} onRefresh={active.refresh} />}>
      <Stack.Screen options={{ title: 'Deals' }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
        <Chip label="All lines" selected={!line} onPress={() => setLine('')} />
        {BUSINESS_LINES.map((l) => (
          <Chip key={l} label={l} selected={line === l} onPress={() => setLine(l)} count={view === 'inventory' ? inventory.data?.counts[l] : undefined} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {(Object.keys(KIND_LABEL) as DeskKind[]).map((k) => (
          <Button key={k} small kind="secondary" icon="plus" title={KIND_LABEL[k]} onPress={() => router.push({ pathname: '/desk/[id]', params: { id: 'new', kind: k, purpose: line } })} />
        ))}
      </ScrollView>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'board', label: 'Pipeline' },
          { value: 'inventory', label: 'Inventory' },
        ]}
      />
      {active.error && !active.data ? <ErrorBanner message={active.error.message} onRetry={active.reload} /> : null}
      {view === 'inventory' ? (
        <>
          <Field label="Search inventory" value={needle} onChangeText={setNeedle} placeholder="Project, community, unit" />
          <Button small kind="secondary" icon="building" title="All available units" onPress={() => router.push('/available-inventory' as never)} />
          {!inventory.data ? (
            <Skeleton height={220} />
          ) : invRows.length ? (
            invRows.slice(0, 200).map((r) => <InventoryCard key={r.ref} r={r} />)
          ) : (
            <EmptyState icon="home" title="No units" body="Add a listing, or upload the developer's list in SWK OS." />
          )}
        </>
      ) : !d ? (
        <Skeleton height={220} />
      ) : view === 'today' ? (
        <>
          <Txt tone="muted">{`Your day · ${d.day}`}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            <KpiTile label="Open deals" value={String(d.open_deals)} icon="pipeline" onPress={() => setView('board')} />
            <KpiTile label="Pipeline" value={aed(d.pipeline_value_aed) || 'AED 0'} icon="money" tone={t.success} />
            <KpiTile label="Commission due" value={aed(d.commission_expected_aed) || 'AED 0'} icon="money" tone={t.warning} onPress={() => router.push('/commission-statement')} />
            <KpiTile label="Commission in" value={aed(d.commission_received_aed) || 'AED 0'} icon="checkCircle" tone={t.success} onPress={() => router.push('/commission-statement')} />
            <KpiTile label="Open permits" value={String(d.open_permits)} icon="doc" />
            <KpiTile label="Viewings today" value={String(d.viewings_today.length)} icon="clock" />
            <KpiTile label="Lost" value={String(d.lost_deals)} icon="close" tone={t.danger} />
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
        <>
          {!line ? <Txt tone="muted">Pick a line above to see its own stage names.</Txt> : null}
          {d.board.map((col) => (
            <View key={col.code} style={{ gap: space.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: col.color }} />
                <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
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
          ))}
        </>
      )}
    </KeyboardScroll>
  );
}
