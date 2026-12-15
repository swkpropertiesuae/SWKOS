import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Avatar, Badge, Divider, Empty, ErrorNote, Header, HeaderButton, ListRow, Loading, Screen, SearchBar, Segmented, tap } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { timeShort } from '@/lib/format';
import { useLive, useLiveConnected } from '@/lib/live';
import { space, useTheme } from '@/lib/theme';
import type { ChatThread, WaThread } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Tab = 'team' | 'whatsapp';

function preview(m: ChatThread['last'], myId?: number): string {
  if (!m) return 'No messages yet';
  const who = m.user_id === myId ? 'You: ' : '';
  if (m.kind === 'deleted') return `${who}This message was deleted`;
  if (m.file) {
    if (m.kind === 'image' || m.file.mime?.startsWith('image/')) return `${who}📷 ${m.body || m.file.name || 'Photo'}`;
    if (m.kind === 'video' || m.file.mime?.startsWith('video/')) return `${who}🎬 ${m.body || m.file.name || 'Video'}`;
    if (m.kind === 'voice' || m.file.mime?.startsWith('audio/')) return `${who}🎤 Voice message`;
    return `${who}📄 ${m.file.name}`;
  }
  if (m.kind === 'location') return `${who}📍 Location`;
  if (m.kind === 'voice') return `${who}🎤 Voice message`;
  return `${who}${m.body}`;
}

export default function Chats() {
  const t = useTheme();
  const { boot } = useAuth();
  const live = useLiveConnected();
  const [tab, setTab] = useState<Tab>('team');
  const [q, setQ] = useState('');
  const threads = useApi<ChatThread[]>('/api/chat/threads', { pollMs: live ? 0 : 15_000 });
  const wa = useApi<{ configured: boolean; threads: WaThread[] }>(tab === 'whatsapp' ? '/api/inside/whatsapp/threads' : null, { pollMs: live ? 60_000 : 20_000 });

  useLive((e) => {
    if (e.event === 'chat') void threads.reload();
    if (e.event === 'notify' && /whatsapp|wa|vault/i.test(`${e.data?.title ?? ''} ${e.data?.link ?? ''}`)) void wa.reload();
  });

  const teamRows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (threads.data ?? []).filter((r) => !r.archived && (!s || r.title.toLowerCase().includes(s)));
  }, [threads.data, q]);
  const waRows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (wa.data?.threads ?? []).filter((r) => !s || `${r.name} ${r.last}`.toLowerCase().includes(s));
  }, [wa.data, q]);

  return (
    <Screen>
      <Header
        title="Chats"
        subtitle={live ? 'Live' : 'Connecting…'}
        right={<HeaderButton icon="plus" label="New chat" onPress={() => router.push('/new-chat')} />}
      />
      <View style={{ padding: space.lg, gap: space.md, backgroundColor: t.bg }}>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'team', label: 'Team', count: boot?.counts.chat_unread },
            { value: 'whatsapp', label: 'WhatsApp' },
          ]}
        />
        <SearchBar value={q} onChangeText={setQ} placeholder={tab === 'team' ? 'Search chats' : 'Search WhatsApp'} />
      </View>

      {tab === 'team' ? (
        threads.loading ? (
          <Loading />
        ) : threads.error && !threads.data ? (
          <ErrorNote text={threads.error} onRetry={() => void threads.reload()} />
        ) : (
          <FlatList
            data={teamRows}
            keyExtractor={(r) => String(r.id)}
            ItemSeparatorComponent={() => <Divider />}
            refreshControl={<RefreshControl refreshing={threads.refreshing} onRefresh={threads.refresh} />}
            ListEmptyComponent={<Empty icon="inbox" title="No chats yet" body="Start a conversation with anyone at SWK." />}
            renderItem={({ item }) => (
              <ListRow
                title={item.title}
                subtitle={preview(item.last, boot?.user.id)}
                meta={item.last ? timeShort(item.last.created_at) : ''}
                bold={item.unread > 0}
                left={<Avatar name={item.title} online={item.peer?.online} tone={item.kind === 'group' ? t.accent : undefined} />}
                right={
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    {item.muted ? <Icon name="bellOff" size={14} color={t.textFaint} /> : null}
                    {item.pinned ? <Icon name="pin" size={14} color={t.textFaint} /> : null}
                    <Badge count={item.unread} tone={item.muted ? t.textFaint : undefined} />
                  </View>
                }
                onPress={() => router.push(`/chat/${item.id}`)}
              />
            )}
          />
        )
      ) : wa.loading ? (
        <Loading />
      ) : wa.error && !wa.data ? (
        <ErrorNote text={wa.error} onRetry={() => void wa.reload()} />
      ) : (
        <FlatList
          data={waRows}
          keyExtractor={(r) => r.wa_id}
          ItemSeparatorComponent={() => <Divider />}
          refreshControl={<RefreshControl refreshing={wa.refreshing} onRefresh={wa.refresh} />}
          ListHeaderComponent={
            wa.data && !wa.data.configured ? (
              <ErrorNote text="WhatsApp Business is not connected yet. Ask the Admin to connect it in SWK OS → Integrations." />
            ) : undefined
          }
          ListEmptyComponent={
            <Empty
              icon="chat"
              title="No WhatsApp conversations"
              body={boot?.permissions.can_whatsapp_all ? 'Client messages to the SWK WhatsApp number appear here.' : 'Conversations with the leads assigned to you appear here.'}
            />
          }
          renderItem={({ item }) => (
            <ListRow
              title={item.name}
              subtitle={`${item.direction === 'out' ? 'You: ' : ''}${item.last}`}
              meta={timeShort(item.at)}
              bold={item.direction === 'in'}
              left={<Avatar name={item.name} tone={t.whatsapp} />}
              right={item.is_vault_masked ? <Icon name="shield" size={14} color={t.textFaint} /> : null}
              onPress={() => router.push({ pathname: '/wa/[waId]', params: { waId: item.wa_id, name: item.name } })}
            />
          )}
        />
      )}
      {tab === 'team' ? (
        <Pressable
          accessibilityLabel="New chat"
          onPress={() => {
            tap();
            router.push('/new-chat');
          }}
          style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: 24, width: 60, height: 60, borderRadius: 20, backgroundColor: t.brand, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } })}
        >
          <Icon name="note" size={24} color={t.onBrand} />
        </Pressable>
      ) : null}
    </Screen>
  );
}
