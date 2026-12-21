import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { SirenActivityCard, SirenFilterPills, SirenTopBar } from '@/components/siren-ui';
import { Empty, ErrorNote, Loading, Screen, SearchBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { timeShort } from '@/lib/format';
import { useLive, useLiveConnected } from '@/lib/live';
import { statusTone } from '@/lib/status';
import { Brand, space, useTheme } from '@/lib/theme';
import type { AssignLead, Lead } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Tab = 'mine' | 'assign';

export default function Leads() {
  const t = useTheme();
  const { boot } = useAuth();
  const live = useLiveConnected();
  const canAssign = Boolean(boot?.permissions.can_assign_leads);
  const canCreate = Boolean(canAssign && boot?.permissions.can_create_leads);
  const [tab, setTab] = useState<Tab>('mine');
  const [q, setQ] = useState('');
  const mine = useApi<{ rows: Lead[] }>('/api/inside/leads', { pollMs: 60_000 });
  const pool = useApi<{
    rows: AssignLead[];
    sees_contacts: boolean;
    summary?: { total: number; shared: number; unassigned: number };
  }>(canAssign && tab === 'assign' ? '/api/inside/assign/leads' : null);

  useLive((e) => {
    if (e.event === 'inside' || (e.event === 'notify' && /lead/i.test(String(e.data?.title ?? '')))) {
      void mine.reload();
      if (tab === 'assign') void pool.reload();
    }
  });

  const s = q.trim().toLowerCase();
  const myRows = useMemo(
    () =>
      (mine.data?.rows ?? []).filter(
        (r) => !s || `${r.vault_ref} ${r.client_name} ${r.community_area} ${r.property_interest} ${r.status}`.toLowerCase().includes(s),
      ),
    [mine.data, s],
  );
  const poolRows = useMemo(
    () =>
      (pool.data?.rows ?? []).filter(
        (r) => !s || `${r.vault_ref} ${r.client_name ?? ''} ${r.community_area} ${r.assigned_user_name ?? ''}`.toLowerCase().includes(s),
      ),
    [pool.data, s],
  );

  const active = tab === 'mine' ? mine : pool;

  return (
    <Screen>
      <SirenTopBar
        avatarName={boot?.user.name || 'SWK'}
        avatarTone={Brand.midnight}
        online={live}
        onPressAvatar={() => router.navigate('/me')}
        eyebrow="SWK Client Vault ▾"
        statusText={
          tab === 'mine'
            ? `${mine.data?.rows.length ?? 0} Assigned Leads`
            : pool.data?.summary
              ? `${pool.data.summary.unassigned} Waiting to Assign`
              : 'Assign to Your Team'
        }
        statusIcon="shield"
        statusOnline
        rightIcon={canCreate ? 'plus' : undefined}
        rightLabel="New lead"
        onPressRight={canCreate ? () => router.push('/assign/new') : undefined}
      />

      <View style={{ paddingBottom: space.md, gap: 10 }}>
        {canAssign ? (
          <SirenFilterPills<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'mine', label: 'My Leads', count: boot?.counts.follow_ups_due || mine.data?.rows.length || undefined, icon: 'shield' },
              { value: 'assign', label: 'Assign Pool', count: pool.data?.summary?.unassigned || undefined, icon: 'personAdd' },
            ]}
          />
        ) : null}
        <View style={{ paddingHorizontal: 18 }}>
          <SearchBar value={q} onChangeText={setQ} placeholder="Search by ref, area, property or status…" />
        </View>
      </View>

      {active.loading ? (
        <Loading />
      ) : active.error && !active.data ? (
        <ErrorNote text={active.error} onRetry={() => void active.reload()} />
      ) : tab === 'mine' ? (
        <FlatList
          data={myRows}
          keyExtractor={(r) => String(r.id)}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          refreshControl={<RefreshControl refreshing={mine.refreshing} onRefresh={mine.refresh} tintColor={t.brand} />}
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 112 }}
          ListEmptyComponent={
            <Empty
              icon="leads"
              title="No leads yet"
              body="When your manager assigns you a lead it appears here, ready to call."
            />
          }
          renderItem={({ item }) => {
            const masked = item.share_mode !== 'unmasked';
            const headline = masked
              ? `${item.vault_ref} · ${item.community_area || item.lead_category}`
              : item.client_name || item.vault_ref;
            return (
              <SirenActivityCard
                icon={masked ? 'shield' : 'leads'}
                tone={masked ? Brand.midnight : Brand.emerald}
                orgTitle={item.vault_ref}
                verifiedText={masked ? 'SWK Vault · Masked number' : 'SWK Vault · Unmasked profile'}
                metaRight={item.last_contacted_at ? timeShort(item.last_contacted_at) : 'New'}
                badgeIcon="shield"
                badgeTone={statusTone(item.status, t)}
                headline={headline}
                subtitle={
                  [item.property_interest, item.budget_band].filter(Boolean).join(' · ') ||
                  item.agent_brief ||
                  'Tap to call and add structured remarks'
                }
                pills={[
                  item.status,
                  item.lead_category || 'Property',
                  item.budget_band || (masked ? 'Masked Vault' : 'Full Access'),
                ]}
                unread={!item.last_contacted_at}
                onPress={() => router.push(`/lead/${item.id}`)}
              />
            );
          }}
        />
      ) : (
        <FlatList
          data={poolRows}
          keyExtractor={(r) => String(r.id)}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          refreshControl={<RefreshControl refreshing={pool.refreshing} onRefresh={pool.refresh} tintColor={t.brand} />}
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 112 }}
          ListEmptyComponent={
            <Empty
              icon="leads"
              title="No leads in the vault"
              body="Leads added by the Owner or Admin appear here for assignment."
            />
          }
          renderItem={({ item }) => (
            <SirenActivityCard
              icon={item.assigned_user_id ? 'leads' : 'personAdd'}
              tone={item.assigned_user_id ? Brand.emerald : t.warning}
              orgTitle={item.vault_ref}
              verifiedText={
                item.assigned_user_name
                  ? `Assigned · ${item.assigned_user_name}`
                  : 'Unassigned · Ready to route'
              }
              metaRight={item.status}
              badgeIcon="shield"
              badgeTone={item.assigned_user_id ? Brand.emerald : Brand.gold}
              headline={`${item.vault_ref} · ${item.community_area || item.lead_category}`}
              subtitle={
                item.assigned_user_name
                  ? `Assigned to ${item.assigned_user_name} · ${item.share_mode}`
                  : 'Not assigned yet · Tap to assign to an agent'
              }
              pills={[
                item.status,
                item.assigned_user_name || 'Unassigned',
                item.share_mode === 'unmasked' ? 'Unmasked' : 'Masked',
              ]}
              unread={!item.assigned_user_id}
              onPress={() => router.push(`/assign/${item.id}`)}
            />
          )}
        />
      )}
    </Screen>
  );
}
