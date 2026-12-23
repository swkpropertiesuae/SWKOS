import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { SirenActivityCard, SirenBentoPair, SirenFilterPills, SirenSectionHeader, SirenTopBar } from '@/components/siren-ui';
import { Card, Empty, ErrorNote, Loading, Screen, Sheet, Stat, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { aed, clock, dateTime } from '@/lib/format';
import { useLive, useLiveConnected } from '@/lib/live';
import { statusTone } from '@/lib/status';
import { Brand, space, useTheme } from '@/lib/theme';
import type { DeskEntry, DeskToday } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type DeskTab = 'today' | 'board' | 'team';
const KIND_ICON: Record<DeskEntry['kind'], IconName> = {
  deal: 'pipeline',
  inventory: 'building',
  viewing: 'calendar',
  noc: 'doc',
  contact: 'personAdd',
};
const KIND_LABEL: Record<DeskEntry['kind'], string> = {
  deal: 'Deal',
  inventory: 'Inventory Listing',
  viewing: 'Viewing',
  noc: 'NOC Applied',
  contact: 'New Contact',
};

export default function Desk() {
  const t = useTheme();
  const { boot } = useAuth();
  const live = useLiveConnected();
  const [view, setView] = useState<DeskTab>('today');
  const [add, setAdd] = useState(false);
  const today = useApi<DeskToday>('/api/sales-desk/today', { pollMs: 60_000 });
  useLive((e) => {
    if (e.event === 'inside' && e.data?.type === 'sales_desk') void today.reload();
  });

  const d = today.data;
  const supervisor = Boolean(d?.supervisor ?? boot?.permissions.sales_desk_supervisor);

  const renderEntryCard = (e: DeskEntry) => (
    <SirenActivityCard
      key={e.id}
      icon={KIND_ICON[e.kind] ?? 'desk'}
      tone={Brand.emerald}
      orgTitle={KIND_LABEL[e.kind] ?? e.kind}
      verifiedText={e.agent_name || 'SWK Sales Desk'}
      metaRight={e.scheduled_at ? clock(e.scheduled_at) : undefined}
      badgeIcon="flag"
      badgeTone={statusTone(e.status, t)}
      headline={e.title}
      subtitle={
        [e.contact_name, e.price_aed ? aed(e.price_aed) : '', e.purpose].filter(Boolean).join(' · ') ||
        'Tap to view and update milestone'
      }
      pills={[
        e.status,
        ...(e.price_aed ? [aed(e.price_aed)] : []),
        ...(e.purpose ? [e.purpose] : [KIND_LABEL[e.kind]]),
      ]}
      onPress={() => router.push(`/desk/${e.id}`)}
    />
  );

  return (
    <Screen>
      <SirenTopBar
        avatarName={boot?.user.name || 'SWK'}
        avatarTone={Brand.midnight}
        online={live}
        onPressAvatar={() => router.navigate('/me')}
        eyebrow="Sales Desk ▾"
        statusText={d ? `Dubai · ${d.day}` : 'Deals, Viewings, Listings & NOCs'}
        statusIcon="desk"
        statusOnline={live}
        rightIcon="plus"
        rightLabel="Add entry"
        onPressRight={() => setAdd(true)}
      />

      <View style={{ paddingBottom: space.sm }}>
        <SirenFilterPills<DeskTab>
          value={view}
          onChange={setView}
          options={[
            { value: 'today', label: 'Today', count: d?.today_items.length || undefined, icon: 'clock' },
            { value: 'board', label: 'Deal Board', count: d?.open_deals || undefined, icon: 'pipeline' },
            ...(supervisor ? [{ value: 'team' as const, label: 'Team Desk', icon: 'team' as const }] : []),
          ]}
        />
      </View>

      {today.loading ? (
        <Loading />
      ) : today.error && !d ? (
        <ErrorNote text={today.error} onRetry={() => void today.reload()} />
      ) : !d ? null : (
        <ScrollView
          refreshControl={<RefreshControl refreshing={today.refreshing} onRefresh={today.refresh} tintColor={t.brand} />}
          contentContainerStyle={{ paddingBottom: 112 }}
        >
          {view === 'today' ? (
            <>
              <View style={{ paddingHorizontal: 18, paddingTop: 6, gap: 12 }}>
                <SirenBentoPair
                  items={[
                    {
                      icon: 'pipeline',
                      tone: Brand.emerald,
                      label: 'Open Deals',
                      value: String(d.open_deals),
                      subvalue: `${d.counts.viewing} viewings today`,
                    },
                    {
                      icon: 'money',
                      tone: Brand.gold,
                      label: 'Pipeline Value',
                      value: aed(d.pipeline_value_aed),
                      subvalue: 'Active Dubai book',
                    },
                  ]}
                />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  <Stat label="Viewings" value={d.counts.viewing} />
                  <Stat label="Contacts" value={d.counts.contact} />
                  <Stat label="NOCs" value={d.counts.noc} />
                </View>
              </View>

              <SirenSectionHeader title="Viewings Today" actionLabel="Add + »" onPressAction={() => setAdd(true)} />
              <View style={{ paddingHorizontal: 18, gap: 12 }}>
                {d.viewings_today.length ? (
                  d.viewings_today.map(renderEntryCard)
                ) : (
                  <Card style={{ borderRadius: 20 }}>
                    <Txt variant="muted">No viewings booked for today.</Txt>
                  </Card>
                )}
              </View>

              <SirenSectionHeader title="Follow-ups Due" />
              <View style={{ paddingHorizontal: 18, gap: 12 }}>
                {d.due.length ? (
                  d.due.map(renderEntryCard)
                ) : (
                  <Card style={{ borderRadius: 20 }}>
                    <Txt variant="muted">Nothing due right now. Well done.</Txt>
                  </Card>
                )}
              </View>

              <SirenSectionHeader title="Added Today" actionLabel="Add + »" onPressAction={() => setAdd(true)} />
              <View style={{ paddingHorizontal: 18, gap: 12 }}>
                {d.today_items.length ? (
                  d.today_items.map(renderEntryCard)
                ) : (
                  <Empty
                    icon="desk"
                    title="Nothing logged yet today"
                    body="Tap + to add a deal, inventory listing, viewing, NOC or new contact."
                  />
                )}
              </View>
            </>
          ) : view === 'board' ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 8, gap: 14 }}
            >
              {d.board.map((col) => (
                <View key={col.code} style={{ width: 272, gap: 10 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.sm,
                      backgroundColor: '#FFFFFF',
                      borderRadius: 18,
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderWidth: 1,
                      borderColor: '#DBE9F1',
                    }}
                  >
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: col.color }} />
                    <Txt variant="label" style={{ flex: 1 }}>
                      {col.step}. {col.label}
                    </Txt>
                    <Txt variant="small">{col.deals.length}</Txt>
                  </View>
                  {col.deals.length ? (
                    col.deals.map((e) => (
                      <Card key={e.id} onPress={() => router.push(`/desk/${e.id}`)} style={{ gap: 6, borderRadius: 22 }}>
                        <Txt variant="label" numberOfLines={2}>
                          {e.title}
                        </Txt>
                        <Txt variant="small">
                          {[e.contact_name, e.price_aed ? aed(e.price_aed) : ''].filter(Boolean).join(' · ') || e.purpose}
                        </Txt>
                        {supervisor && e.agent_name ? <Txt variant="small">{e.agent_name}</Txt> : null}
                        {e.next_step_at ? (
                          <Txt variant="small" color={t.warning}>
                            Next: {dateTime(e.next_step_at)}
                          </Txt>
                        ) : null}
                      </Card>
                    ))
                  ) : (
                    <View
                      style={{
                        borderWidth: 1,
                        borderStyle: 'dashed',
                        borderColor: t.border,
                        borderRadius: 20,
                        padding: space.lg,
                        backgroundColor: 'rgba(255,255,255,0.45)',
                      }}
                    >
                      <Txt variant="small">No deals in this stage</Txt>
                    </View>
                  )}
                </View>
              ))}
            </ScrollView>
          ) : (
            <View style={{ paddingHorizontal: 18, paddingTop: 8, gap: 12 }}>
              {d.by_agent.length ? (
                d.by_agent.map((a) => (
                  <Card key={a.user_id} style={{ gap: 6, borderRadius: 22 }}>
                    <Txt variant="label">{a.agent_name}</Txt>
                    <Txt variant="small">
                      Today: {a.deal} deals · {a.inventory} listings · {a.viewing} viewings · {a.noc} NOCs · {a.contact} contacts
                    </Txt>
                  </Card>
                ))
              ) : (
                <Empty icon="team" title="No team activity yet today" />
              )}
            </View>
          )}
        </ScrollView>
      )}

      <Sheet visible={add} onClose={() => setAdd(false)} title="Add to Sales Desk">
        {(Object.keys(KIND_LABEL) as DeskEntry['kind'][]).map((k) => (
          <Pressable
            key={k}
            onPress={() => {
              setAdd(false);
              router.push({ pathname: '/desk/[id]', params: { id: 'new', kind: k } });
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.lg,
              padding: space.lg,
              borderRadius: 20,
              backgroundColor: pressed ? t.surfaceAlt : t.surface,
              borderWidth: 1,
              borderColor: '#DBE9F1',
            })}
          >
            <Icon name={KIND_ICON[k]} size={22} color={t.brand} />
            <Txt variant="label">{KIND_LABEL[k]}</Txt>
          </Pressable>
        ))}
      </Sheet>
    </Screen>
  );
}
