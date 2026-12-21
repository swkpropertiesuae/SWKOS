import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import {
  SirenFeaturedCard,
  SirenFilterPills,
  SirenReminderHero,
  SirenSectionHeader,
  SirenTopBar,
} from '@/components/siren-ui';
import { Avatar, Empty, ErrorNote, Loading, Screen, tap } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { timeShort } from '@/lib/format';
import { useLive, useLiveConnected } from '@/lib/live';
import { Brand, font, useTheme } from '@/lib/theme';
import type { ChatThread, WaThread } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type ChatFilter = 'all' | 'unread' | 'groups' | 'whatsapp';

function preview(m: ChatThread['last'], myId?: number): string {
  if (!m) return 'Tap to start chatting';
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
  const meId = boot?.user.id;
  const live = useLiveConnected();
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [q, setQ] = useState('');

  const showDesk = Boolean(boot?.permissions.sales_desk);
  const threads = useApi<ChatThread[]>('/api/chat/threads', { pollMs: live ? 0 : 15_000 });
  const wa = useApi<{ configured: boolean; threads: WaThread[] }>(
    filter === 'whatsapp' ? '/api/inside/whatsapp/threads' : null,
    { pollMs: live ? 60_000 : 20_000 },
  );

  useLive((e) => {
    if (e.event === 'chat') void threads.reload();
    if (e.event === 'notify' && /whatsapp|wa|vault/i.test(`${e.data?.title ?? ''} ${e.data?.link ?? ''}`)) {
      void wa.reload();
    }
  });

  const allThreads = useMemo(() => (threads.data ?? []).filter((r) => !r.archived), [threads.data]);
  const totalUnread = useMemo(
    () => allThreads.reduce((sum, th) => sum + (th.muted ? 0 : Number(th.unread || 0)), 0),
    [allThreads],
  );
  const groupCount = useMemo(() => allThreads.filter((r) => r.kind === 'group').length, [allThreads]);

  const teamRows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return allThreads.filter((r) => {
      if (filter === 'unread' && Number(r.unread || 0) <= 0) return false;
      if (filter === 'groups' && r.kind !== 'group') return false;
      if (!s) return true;
      return `${r.title} ${r.last?.body ?? ''}`.toLowerCase().includes(s);
    });
  }, [allThreads, filter, q]);

  const waRows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (wa.data?.threads ?? []).filter((r) => !s || `${r.name} ${r.last}`.toLowerCase().includes(s));
  }, [wa.data, q]);

  const filterOptions = useMemo(
    () =>
      [
        { value: 'all' as const, label: 'All', count: allThreads.length || undefined },
        { value: 'unread' as const, label: 'Unread', count: totalUnread || undefined },
        { value: 'groups' as const, label: 'Groups', count: groupCount || undefined },
        { value: 'whatsapp' as const, label: 'WhatsApp' },
      ],
    [allThreads.length, totalUnread, groupCount],
  );

  const extNum = boot?.line.extension?.number;
  const heroSubtitle = extNum
    ? `Cloud PBX Ext ${extNum} · Dubai GST`
    : boot?.line.whatsapp_configured
      ? 'Team Chat & WhatsApp Live · Dubai GST'
      : 'SWK Team Messenger · Dubai GST';

  const listHeader = (
    <View style={{ paddingBottom: 8 }}>
      <SirenReminderHero
        icon="chat"
        title="Inside Messenger"
        subtitle={heroSubtitle}
        searchValue={q}
        onChangeSearch={setQ}
        searchPlaceholder={filter === 'whatsapp' ? 'Search client WhatsApp lines…' : 'Search team chats & colleagues…'}
        onPressFilter={() => router.push('/new-chat')}
        filterLabel="Start new chat"
      />

      <View style={{ marginTop: 12 }}>
        <SirenFilterPills<ChatFilter> options={filterOptions} value={filter} onChange={setFilter} />
      </View>

      {!q.trim() && filter === 'all' ? (
        <>
          <SirenSectionHeader
            title="Quick Channels"
            actionLabel={showDesk ? 'Sales Desk »' : 'New Chat »'}
            onPressAction={showDesk ? () => router.navigate('/desk') : () => router.push('/new-chat')}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 18, gap: 14, paddingBottom: 4 }}
          >
            <SirenFeaturedCard
              featured
              icon="video"
              orgTitle="SWK Team Hub"
              orgSubtitle="Chat + HD Voice/Video"
              badgeLabel="Live"
              pinIcon="flag"
              headline="Chat or Call Any Colleague"
              subtitle="1:1 DMs, deal groups, PDFs, voice notes & HD video calls"
              avatars={['Sales', 'Leasing', 'Ops']}
              extraCount={3}
              ctaLabel="New Chat ↗"
              onPress={() => router.push('/new-chat')}
            />
            <SirenFeaturedCard
              featured={false}
              icon="call"
              orgTitle="LiveKit Rooms"
              orgSubtitle="Team Calling"
              badgeLabel="HD"
              pinIcon="pin"
              headline="Start Group Voice / Video"
              subtitle="Instant encrypted team calls over Wi-Fi or mobile data"
              avatars={['Voice', 'Video']}
              ctaLabel="Call ↗"
              onPress={() => router.push({ pathname: '/call-people', params: { video: '0' } })}
            />
            <SirenFeaturedCard
              featured={false}
              icon="shield"
              orgTitle="Client WhatsApp"
              orgSubtitle="Protected Outreach"
              badgeLabel="Verified"
              pinIcon="shield"
              headline="Client WhatsApp Desk"
              subtitle="Masked client numbers & persistent WhatsApp Business threads"
              avatars={['Leads', 'WA']}
              ctaLabel="Open ↗"
              onPress={() => setFilter('whatsapp')}
            />
          </ScrollView>
        </>
      ) : null}

      <SirenSectionHeader
        title={filter === 'whatsapp' ? 'Client WhatsApp Lines' : 'Chats'}
        actionLabel="+ New Chat"
        onPressAction={() => router.push('/new-chat')}
      />
    </View>
  );

  return (
    <Screen>
      <SirenTopBar
        avatarName={boot?.user.name || 'SWK'}
        avatarTone={Brand.midnight}
        online={live}
        onPressAvatar={() => router.navigate('/me')}
        eyebrow="SWK Inside ▾"
        statusText={live ? 'Online · Instant Delivery' : 'Reconnecting…'}
        statusIcon="wifi"
        statusOnline={live}
        onPressContext={() => router.navigate('/me')}
        rightIcon="plus"
        rightLabel="New chat"
        unreadCount={totalUnread || (boot?.counts.chat_unread ?? 0)}
        onPressRight={() => router.push('/new-chat')}
      />

      {filter !== 'whatsapp' ? (
        <FlatList
          data={threads.loading && !threads.data ? [] : teamRows}
          keyExtractor={(r) => String(r.id)}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={listHeader}
          refreshControl={<RefreshControl refreshing={threads.refreshing} onRefresh={threads.refresh} tintColor={t.brand} />}
          contentContainerStyle={{ paddingBottom: 120 }}
          ListEmptyComponent={
            threads.loading ? (
              <Loading />
            ) : threads.error && !threads.data ? (
              <ErrorNote text={threads.error} onRetry={() => void threads.reload()} />
            ) : (
              <Empty
                icon="inbox"
                title="No chats yet"
                body="Tap + New Chat to message a colleague or create a property deal group."
              />
            )
          }
          renderItem={({ item }) => {
            const unread = Number(item.unread || 0);
            const isGroup = item.kind === 'group';
            const timeLabel = item.last ? timeShort(item.last.created_at) : '';
            return (
              <Pressable
                onPress={() => router.push(`/chat/${item.id}`)}
                style={({ pressed }) => [styles.waRow, pressed && { backgroundColor: '#EEF4FA' }]}
              >
                <View>
                  <Avatar
                    name={item.title}
                    size={52}
                    online={item.peer?.online}
                    tone={isGroup ? Brand.midnight : Brand.emerald}
                  />
                  {isGroup ? (
                    <View style={styles.groupBadgeDot}>
                      <Icon name="team" size={11} color="#FFFFFF" />
                    </View>
                  ) : null}
                </View>

                <View style={styles.waCenter}>
                  <View style={styles.waTopLine}>
                    <Text numberOfLines={1} style={styles.waTitle}>
                      {item.title}
                    </Text>
                    <Text
                      style={[
                        styles.waTime,
                        unread > 0 && !item.muted ? { color: Brand.emerald, fontFamily: font.bold } : null,
                      ]}
                    >
                      {timeLabel}
                    </Text>
                  </View>

                  <View style={styles.waBottomLine}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.waPreview,
                        unread > 0 ? { color: Brand.midnight, fontFamily: font.semibold } : null,
                      ]}
                    >
                      {preview(item.last, meId)}
                    </Text>

                    <View style={styles.waBadges}>
                      {item.pinned ? <Icon name="pin" size={13} color={Brand.gold} /> : null}
                      {item.muted ? <Icon name="bellOff" size={13} color="#94A3B8" /> : null}
                      {unread > 0 ? (
                        <View style={[styles.unreadPill, item.muted ? { backgroundColor: '#94A3B8' } : null]}>
                          <Text style={styles.unreadPillText}>{unread > 99 ? '99+' : unread}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      ) : (
        <FlatList
          data={wa.loading && !wa.data ? [] : waRows}
          keyExtractor={(r) => r.wa_id}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <>
              {listHeader}
              {wa.data && !wa.data.configured ? (
                <ErrorNote text="WhatsApp Business is not connected yet. Ask the Admin to connect it in SWK OS → Integrations." />
              ) : null}
            </>
          }
          refreshControl={<RefreshControl refreshing={wa.refreshing} onRefresh={wa.refresh} tintColor={t.brand} />}
          contentContainerStyle={{ paddingBottom: 120 }}
          ListEmptyComponent={
            wa.loading ? (
              <Loading />
            ) : wa.error && !wa.data ? (
              <ErrorNote text={wa.error} onRetry={() => void wa.reload()} />
            ) : (
              <Empty
                icon="chat"
                title="No WhatsApp conversations"
                body={
                  boot?.permissions.can_whatsapp_all
                    ? 'Client messages to the SWK WhatsApp number appear here.'
                    : 'Conversations with the leads assigned to you appear here.'
                }
              />
            )
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push({ pathname: '/wa/[waId]', params: { waId: item.wa_id, name: item.name } })}
              style={({ pressed }) => [styles.waRow, pressed && { backgroundColor: '#EEF4FA' }]}
            >
              <Avatar name={item.name} size={52} tone={t.whatsapp} />
              <View style={styles.waCenter}>
                <View style={styles.waTopLine}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                    <Text numberOfLines={1} style={styles.waTitle}>
                      {item.name}
                    </Text>
                    <View style={styles.waChip}>
                      <Text style={styles.waChipText}>WA</Text>
                    </View>
                  </View>
                  <Text style={styles.waTime}>{timeShort(item.at)}</Text>
                </View>
                <View style={styles.waBottomLine}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.waPreview,
                      item.direction === 'in' ? { color: Brand.midnight, fontFamily: font.semibold } : null,
                    ]}
                  >
                    {item.direction === 'out' ? 'You: ' : ''}
                    {item.last}
                  </Text>
                  {item.is_vault_masked ? <Icon name="shield" size={14} color={Brand.emerald} /> : null}
                </View>
              </View>
            </Pressable>
          )}
        />
      )}

      {/* Floating New Chat FAB cleared above SirenFloatingDock */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Start new chat"
        onPress={() => {
          tap();
          router.push('/new-chat');
        }}
        style={({ pressed }) => [styles.fab, pressed && { transform: [{ scale: 0.95 }] }]}
      >
        <Icon name="chat" size={23} color="#FFFFFF" />
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  waRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    marginHorizontal: 14,
    marginVertical: 3,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#DCE5F0',
  },
  groupBadgeDot: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Brand.emerald,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  waCenter: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  waTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  waTitle: {
    fontFamily: font.bold,
    fontSize: 16,
    color: Brand.midnight,
    flexShrink: 1,
  },
  waTime: {
    fontFamily: font.medium,
    fontSize: 12,
    color: '#64748B',
  },
  waBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  waPreview: {
    fontFamily: font.regular,
    fontSize: 14,
    color: '#4B607B',
    flex: 1,
  },
  waBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  unreadPill: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: Brand.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadPillText: {
    fontFamily: font.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  waChip: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  waChipText: {
    fontFamily: font.bold,
    fontSize: 10,
    color: '#15803D',
    letterSpacing: 0.4,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 102,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Brand.emerald,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Brand.midnight,
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
});
