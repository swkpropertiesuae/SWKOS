import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Card, Empty, ErrorNote, Header, HeaderButton, Loading, Pill, Screen, SectionTitle, Segmented, Sheet, Stat, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { aed, clock, dateTime } from '@/lib/format';
import { useLive } from '@/lib/live';
import { statusTone } from '@/lib/status';
import { font, radius, space, useTheme } from '@/lib/theme';
import type { DeskEntry, DeskToday } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type View_ = 'today' | 'board' | 'team';
const KIND_ICON: Record<DeskEntry['kind'], IconName> = { deal: 'pipeline', inventory: 'building', viewing: 'calendar', noc: 'doc', contact: 'personAdd' };
const KIND_LABEL: Record<DeskEntry['kind'], string> = { deal: 'Deal', inventory: 'Listing', viewing: 'Viewing', noc: 'NOC', contact: 'Contact' };

function EntryRow({ e }: { e: DeskEntry }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => router.push(`/desk/${e.id}`)}
      style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.lg, backgroundColor: pressed ? t.surfaceAlt : t.surface, borderRadius: radius.md })}
    >
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={KIND_ICON[e.kind]} size={20} color={t.brand} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 15, color: t.text }}>
          {e.title}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: font.regular, fontSize: 13, color: t.textMuted }}>
          {[KIND_LABEL[e.kind], e.scheduled_at ? clock(e.scheduled_at) : '', e.price_aed ? aed(e.price_aed) : '', e.agent_name].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Pill label={e.status} tone={statusTone(e.status, t)} />
    </Pressable>
  );
}

export default function Desk() {
  const t = useTheme();
  const { boot } = useAuth();
  const [view, setView] = useState<View_>('today');
  const [add, setAdd] = useState(false);
  const today = useApi<DeskToday>('/api/sales-desk/today', { pollMs: 60_000 });
  useLive((e) => {
    if (e.event === 'inside' && e.data?.type === 'sales_desk') void today.reload();
  });
  const d = today.data;
  const supervisor = Boolean(d?.supervisor ?? boot?.permissions.sales_desk_supervisor);

  return (
    <Screen>
      <Header title="Sales Desk" subtitle={d ? `Today · ${d.day}` : 'Your day in one place'} right={<HeaderButton icon="plus" label="Add" onPress={() => setAdd(true)} />} />
      <View style={{ padding: space.lg }}>
        <Segmented<View_>
          value={view}
          onChange={setView}
          options={[
            { value: 'today', label: 'Today' },
            { value: 'board', label: 'Deal board' },
            ...(supervisor ? [{ value: 'team' as const, label: 'Team' }] : []),
          ]}
        />
      </View>
      {today.loading ? (
        <Loading />
      ) : today.error && !d ? (
        <ErrorNote text={today.error} onRetry={() => void today.reload()} />
      ) : !d ? null : (
        <ScrollView refreshControl={<RefreshControl refreshing={today.refreshing} onRefresh={today.refresh} />} contentContainerStyle={{ paddingBottom: 48 }}>
          {view === 'today' ? (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingHorizontal: space.lg }}>
                <Stat label="Open deals" value={d.open_deals} />
                <Stat label="Pipeline" value={aed(d.pipeline_value_aed)} tone={t.success} />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingHorizontal: space.lg, marginTop: space.md }}>
                <Stat label="Viewings today" value={d.counts.viewing} />
                <Stat label="New contacts" value={d.counts.contact} />
                <Stat label="NOCs" value={d.counts.noc} />
              </View>
              <SectionTitle>Viewings today</SectionTitle>
              <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
                {d.viewings_today.length ? d.viewings_today.map((e) => <EntryRow key={e.id} e={e} />) : <Txt variant="muted">No viewings booked for today.</Txt>}
              </View>
              <SectionTitle>Follow-ups due</SectionTitle>
              <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
                {d.due.length ? d.due.map((e) => <EntryRow key={e.id} e={e} />) : <Txt variant="muted">Nothing due. Well done.</Txt>}
              </View>
              <SectionTitle>Added today</SectionTitle>
              <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
                {d.today_items.length ? (
                  d.today_items.map((e) => <EntryRow key={e.id} e={e} />)
                ) : (
                  <Empty icon="desk" title="Nothing logged yet today" body="Tap + to add a deal, listing, viewing, NOC or new contact." />
                )}
              </View>
            </>
          ) : view === 'board' ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}>
              {d.board.map((col) => (
                <View key={col.code} style={{ width: 260, gap: space.sm }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm }}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: col.color }} />
                    <Txt variant="label" style={{ flex: 1 }}>
                      {col.step}. {col.label}
                    </Txt>
                    <Txt variant="small">{col.deals.length}</Txt>
                  </View>
                  {col.deals.length ? (
                    col.deals.map((e) => (
                      <Card key={e.id} onPress={() => router.push(`/desk/${e.id}`)} style={{ gap: 4 }}>
                        <Txt variant="label" numberOfLines={2}>
                          {e.title}
                        </Txt>
                        <Txt variant="small">{[e.contact_name, e.price_aed ? aed(e.price_aed) : ''].filter(Boolean).join(' · ') || e.purpose}</Txt>
                        {supervisor ? <Txt variant="small">{e.agent_name}</Txt> : null}
                        {e.next_step_at ? <Txt variant="small" color={t.warning}>Next: {dateTime(e.next_step_at)}</Txt> : null}
                      </Card>
                    ))
                  ) : (
                    <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: t.border, borderRadius: radius.md, padding: space.lg }}>
                      <Txt variant="small">No deals here</Txt>
                    </View>
                  )}
                </View>
              ))}
            </ScrollView>
          ) : (
            <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
              {d.by_agent.length ? (
                d.by_agent.map((a) => (
                  <Card key={a.user_id} style={{ gap: 6 }}>
                    <Txt variant="label">{a.agent_name}</Txt>
                    <Txt variant="small">
                      Today: {a.deal} deals · {a.inventory} listings · {a.viewing} viewings · {a.noc} NOCs · {a.contact} contacts
                    </Txt>
                  </Card>
                ))
              ) : (
                <Empty icon="team" title="No activity yet today" />
              )}
            </View>
          )}
        </ScrollView>
      )}
      <Sheet visible={add} onClose={() => setAdd(false)} title="Add to your day">
        {(Object.keys(KIND_LABEL) as DeskEntry['kind'][]).map((k) => (
          <Pressable
            key={k}
            onPress={() => {
              setAdd(false);
              router.push({ pathname: '/desk/[id]', params: { id: 'new', kind: k } });
            }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, borderRadius: radius.md, backgroundColor: pressed ? t.surfaceAlt : t.surface })}
          >
            <Icon name={KIND_ICON[k]} size={22} color={t.brand} />
            <Txt variant="label">{k === 'inventory' ? 'Inventory listing' : k === 'contact' ? 'New contact' : k === 'noc' ? 'NOC applied' : KIND_LABEL[k]}</Txt>
          </Pressable>
        ))}
      </Sheet>
    </Screen>
  );
}
