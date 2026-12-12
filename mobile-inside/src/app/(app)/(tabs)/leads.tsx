import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Avatar, Divider, Empty, ErrorNote, Header, HeaderButton, ListRow, Loading, Pill, Screen, SearchBar, Segmented } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { statusTone } from '@/lib/status';
import { timeShort } from '@/lib/format';
import { useLive } from '@/lib/live';
import { space, useTheme } from '@/lib/theme';
import type { AssignLead, Lead } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Tab = 'mine' | 'assign';

export default function Leads() {
  const t = useTheme();
  const { boot } = useAuth();
  const canAssign = Boolean(boot?.permissions.can_assign_leads);
  const [tab, setTab] = useState<Tab>('mine');
  const [q, setQ] = useState('');
  const mine = useApi<{ rows: Lead[] }>('/api/inside/leads', { pollMs: 60_000 });
  const pool = useApi<{ rows: AssignLead[]; sees_contacts: boolean; summary?: { total: number; shared: number; unassigned: number } }>(
    canAssign && tab === 'assign' ? '/api/inside/assign/leads' : null,
  );
  useLive((e) => {
    if (e.event === 'inside' || (e.event === 'notify' && /lead/i.test(String(e.data?.title ?? '')))) {
      void mine.reload();
      if (tab === 'assign') void pool.reload();
    }
  });

  const s = q.trim().toLowerCase();
  const myRows = useMemo(
    () => (mine.data?.rows ?? []).filter((r) => !s || `${r.vault_ref} ${r.client_name} ${r.community_area} ${r.property_interest} ${r.status}`.toLowerCase().includes(s)),
    [mine.data, s],
  );
  const poolRows = useMemo(
    () => (pool.data?.rows ?? []).filter((r) => !s || `${r.vault_ref} ${r.client_name ?? ''} ${r.community_area} ${r.assigned_user_name ?? ''}`.toLowerCase().includes(s)),
    [pool.data, s],
  );

  const active = tab === 'mine' ? mine : pool;

  return (
    <Screen>
      <Header
        title="Leads"
        subtitle={tab === 'mine' ? `${mine.data?.rows.length ?? 0} assigned to you` : pool.data?.summary ? `${pool.data.summary.unassigned} waiting to be assigned` : 'Assign to your team'}
        right={canAssign && boot?.permissions.can_create_leads ? <HeaderButton icon="plus" label="New lead" onPress={() => router.push('/assign/new')} /> : undefined}
      />
      <View style={{ padding: space.lg, gap: space.md }}>
        {canAssign ? (
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'mine', label: 'My leads', count: boot?.counts.follow_ups_due },
              { value: 'assign', label: 'Assign' },
            ]}
          />
        ) : null}
        <SearchBar value={q} onChangeText={setQ} placeholder="Search by ref, area or status" />
      </View>
      {active.loading ? (
        <Loading />
      ) : active.error && !active.data ? (
        <ErrorNote text={active.error} onRetry={() => void active.reload()} />
      ) : tab === 'mine' ? (
        <FlatList
          data={myRows}
          keyExtractor={(r) => String(r.id)}
          ItemSeparatorComponent={() => <Divider />}
          refreshControl={<RefreshControl refreshing={mine.refreshing} onRefresh={mine.refresh} />}
          ListEmptyComponent={<Empty icon="leads" title="No leads yet" body="When your manager assigns you a lead it appears here, ready to call." />}
          renderItem={({ item }) => {
            const masked = item.share_mode !== 'unmasked';
            const title = masked ? `${item.vault_ref} · ${item.community_area || item.lead_category}` : item.client_name || item.vault_ref;
            return (
              <ListRow
                title={title}
                subtitle={[item.property_interest, item.budget_band].filter(Boolean).join(' · ') || item.agent_brief || 'Tap to call and add remarks'}
                meta={item.last_contacted_at ? timeShort(item.last_contacted_at) : 'New'}
                bold={!item.last_contacted_at}
                left={<Avatar name={masked ? item.vault_ref.replace(/\W/g, '') : title} tone={masked ? t.textMuted : t.accent} />}
                right={
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {masked ? <Icon name="shield" size={14} color={t.textFaint} /> : null}
                    <Pill label={item.status} tone={statusTone(item.status, t)} />
                  </View>
                }
                onPress={() => router.push(`/lead/${item.id}`)}
              />
            );
          }}
        />
      ) : (
        <FlatList
          data={poolRows}
          keyExtractor={(r) => String(r.id)}
          ItemSeparatorComponent={() => <Divider />}
          refreshControl={<RefreshControl refreshing={pool.refreshing} onRefresh={pool.refresh} />}
          ListEmptyComponent={<Empty icon="leads" title="No leads in the vault" body="Leads added by the Owner or Admin appear here for assignment." />}
          renderItem={({ item }) => (
            <ListRow
              title={`${item.vault_ref} · ${item.community_area || item.lead_category}`}
              subtitle={item.assigned_user_name ? `Assigned to ${item.assigned_user_name} · ${item.share_mode}` : 'Not assigned yet'}
              meta={item.status}
              bold={!item.assigned_user_id}
              left={<Avatar name={item.assigned_user_name || '?'} tone={item.assigned_user_id ? t.accent : t.warning} />}
              onPress={() => router.push(`/assign/${item.id}`)}
            />
          )}
        />
      )}
    </Screen>
  );
}
