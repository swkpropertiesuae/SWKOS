import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatFileView } from '@/components/chat-file';
import { Icon } from '@/components/icon';
import { Avatar, HeaderButton, Loading, tap, Txt } from '@/components/ui';
import { SwkLive } from '../../../../modules/swk-live';
import { api, apiPost, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { startTeamCall } from '@/lib/calls/actions';
import { clock, dateTime } from '@/lib/format';
import { useLive } from '@/lib/live';
import { Brand, font, radius, space, useTheme } from '@/lib/theme';
import type { ChatMessage } from '@/lib/types';

interface ThreadInfo {
  id: number;
  kind: 'dm' | 'group';
  title: string | null;
  members: { id: number; name: string; online: boolean; last_seen: string | null }[];
  announce: boolean;
}

function dayBucket(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toDateString();
}

function formatDayPill(iso?: string): string {
  if (!iso) return 'Today';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Today';
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Ticks({ status, color }: { status: ChatMessage['status']; color: string }) {
  if (!status) return null;
  return <Icon name={status === 'sent' ? 'check' : 'doneAll'} size={14} color={status === 'read' ? '#8CC9F2' : color} />;
}

export default function ChatThreadScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tid = Number(id);
  const { boot, refreshBoot } = useAuth();
  const me = boot?.user.id;
  const [info, setInfo] = useState<ThreadInfo | null>(null);
  const [msgs, setMsgs] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [menuMsg, setMenuMsg] = useState<ChatMessage | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ messages: ChatMessage[] }>(`/api/chat/threads/${tid}/messages`);
      setMsgs(r.messages);
      void apiPost(`/api/chat/threads/${tid}/read`).then(() => refreshBoot().catch(() => {}));
    } catch (e) {
      Alert.alert('Could not load messages', errorText(e));
    }
  }, [tid, refreshBoot]);

  useEffect(() => {
    Promise.resolve().then(load);
    api<ThreadInfo>(`/api/chat/threads/${tid}`).then(setInfo).catch(() => {});
    void apiPost('/api/chat/active-thread', { thread_id: tid }).catch(() => {});
    SwkLive.setActiveThread(tid);
    return () => {
      SwkLive.setActiveThread(null);
      void apiPost('/api/chat/active-thread', { thread_id: null }).catch(() => {});
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, [tid, load]);

  useLive((e) => {
    if (e.event !== 'chat' || Number(e.data?.thread_id) !== tid) return;
    if (e.data.type === 'message' && e.data.message) {
      const m = e.data.message as ChatMessage;
      setMsgs((prev) =>
        prev ? (prev.some((x) => x.id === m.id) ? prev.map((x) => (x.id === m.id ? m : x)) : [...prev, m]) : [m],
      );
      if (m.user_id !== me) void apiPost(`/api/chat/threads/${tid}/read`).catch(() => {});
      setTyping(null);
    } else if (e.data.type === 'typing' && e.data.user_id !== me) {
      setTyping(`${e.data.name} is ${e.data.recording ? 'recording' : 'typing'}…`);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(null), 4000);
    } else {
      void load();
    }
  });

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    tap();
    try {
      await apiPost(`/api/chat/threads/${tid}/messages`, { body, ...(replyTo ? { reply_to_id: replyTo.id } : {}) });
      setText('');
      setReplyTo(null);
      await load();
    } catch (e) {
      Alert.alert('Not sent', errorText(e));
    } finally {
      setSending(false);
    }
  };

  const onType = (v: string) => {
    setText(v);
    if (Date.now() - lastTyping.current > 3000 && v) {
      lastTyping.current = Date.now();
      void apiPost(`/api/chat/threads/${tid}/typing`, {}).catch(() => {});
    }
  };

  const deleteMessage = async (m: ChatMessage) => {
    setMenuMsg(null);
    try {
      await api(`/api/chat/messages/${m.id}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      Alert.alert('Could not delete', errorText(e));
    }
  };

  const peer = info?.kind === 'dm' ? info.members.find((m) => m.id !== me) : null;
  const subtitle =
    typing ??
    (peer
      ? peer.online
        ? 'online'
        : peer.last_seen
          ? `last seen ${dateTime(peer.last_seen)}`
          : 'SWK team'
      : info
        ? `${info.members.length} members`
        : '');
  const title = info?.kind === 'group' ? info.title || 'Group' : peer?.name || 'Chat';

  const data = useMemo(() => {
    const raw = [...(msgs ?? [])].reverse();
    const s = searchQuery.trim().toLowerCase();
    if (!s) return raw;
    return raw.filter((m) => `${m.body ?? ''} ${m.name ?? ''}`.toLowerCase().includes(s));
  }, [msgs, searchQuery]);

  return (
    <View style={{ flex: 1, backgroundColor: t.chatBg }}>
      {/* Polished Frosted Siren Chat Header */}
      <View
        style={{
          backgroundColor: t.header,
          paddingTop: insets.top + space.sm,
          paddingBottom: space.sm,
          paddingHorizontal: 14,
          borderBottomWidth: 1,
          borderBottomColor: '#DBE9F1',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={10}
            onPress={() => {
              tap();
              router.back();
            }}
            style={styles.backCircle}
          >
            <Icon name="back" size={20} color={Brand.midnight} />
          </Pressable>

          <Pressable
            onPress={() => {
              tap();
              setInfoOpen(true);
            }}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 }}
          >
            <Avatar
              name={title}
              size={38}
              online={peer?.online}
              tone={info?.kind === 'group' ? Brand.midnight : Brand.emerald}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 16, color: Brand.midnight }}>
                {title}
              </Text>
              {subtitle ? (
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: font.medium,
                    fontSize: 12,
                    color: typing ? Brand.emerald : t.textMuted,
                  }}
                >
                  {subtitle}
                </Text>
              ) : null}
            </View>
          </Pressable>

          <View style={{ flexDirection: 'row', gap: 6 }}>
            <HeaderButton
              icon="search"
              label="Search messages"
              onPress={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) setSearchQuery('');
              }}
            />
            {info ? (
              <>
                <HeaderButton
                  icon="call"
                  label={`Voice call ${title}`}
                  onPress={() => void startTeamCall({ threadId: tid }, false)}
                />
                <HeaderButton
                  icon="video"
                  label={`Video call ${title}`}
                  onPress={() => void startTeamCall({ threadId: tid }, true)}
                />
              </>
            ) : null}
          </View>
        </View>

        {searchOpen ? (
          <View style={styles.searchStrip}>
            <Icon name="search" size={16} color="#697A86" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search messages in this thread…"
              placeholderTextColor="#98A9B4"
              autoFocus
              style={styles.searchStripInput}
            />
            {searchQuery ? (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                <Icon name="close" size={16} color="#697A86" />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {msgs === null ? (
          <Loading />
        ) : (
          <FlatList
            inverted
            data={data}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={{ padding: space.md, gap: 6 }}
            renderItem={({ item: m, index }) => {
              const older = data[index + 1];
              const showDateDivider = !older || dayBucket(older.created_at) !== dayBucket(m.created_at);

              const datePill = showDateDivider ? (
                <View style={styles.dayPillWrap}>
                  <View style={styles.dayPill}>
                    <Text style={styles.dayPillText}>{formatDayPill(m.created_at)}</Text>
                  </View>
                </View>
              ) : null;

              if (m.kind === 'system') {
                return (
                  <View>
                    {datePill}
                    <View
                      style={{
                        alignSelf: 'center',
                        backgroundColor: t.surface,
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: radius.pill,
                        marginVertical: 6,
                      }}
                    >
                      <Txt variant="small">{m.body}</Txt>
                    </View>
                  </View>
                );
              }
              const mine = m.user_id === me;
              const showName = !mine && info?.kind === 'group' && older?.user_id !== m.user_id;
              return (
                <View>
                  {datePill}
                  <Pressable
                    onLongPress={() => {
                      tap();
                      setMenuMsg(m);
                    }}
                    style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%' }}
                  >
                    <View
                      style={{
                        backgroundColor: mine ? t.bubbleOut : t.bubbleIn,
                        borderRadius: 18,
                        borderBottomRightRadius: mine ? 6 : 18,
                        borderBottomLeftRadius: mine ? 18 : 6,
                        paddingHorizontal: 14,
                        paddingVertical: 9,
                        shadowColor: Brand.midnight,
                        shadowOpacity: 0.04,
                        shadowRadius: 6,
                        shadowOffset: { width: 0, height: 2 },
                        elevation: 1,
                      }}
                    >
                      {showName ? (
                        <Text style={{ fontFamily: font.bold, fontSize: 13, color: Brand.emerald, marginBottom: 2 }}>
                          {m.name}
                        </Text>
                      ) : null}
                      {m.reply ? (
                        <View
                          style={{
                            borderLeftWidth: 3,
                            borderLeftColor: mine ? '#BFE4F9' : Brand.emerald,
                            paddingLeft: 8,
                            marginBottom: 6,
                            opacity: 0.88,
                          }}
                        >
                          <Text style={{ fontFamily: font.bold, fontSize: 12, color: mine ? '#CFE7F6' : Brand.emerald }}>
                            {m.reply.name}
                          </Text>
                          <Text
                            numberOfLines={2}
                            style={{ fontFamily: font.regular, fontSize: 13, color: mine ? '#E6F2FA' : t.textMuted }}
                          >
                            {m.reply.body}
                          </Text>
                        </View>
                      ) : null}
                      {m.kind === 'deleted' ? (
                        <Text
                          style={{
                            fontFamily: font.regular,
                            fontSize: 16,
                            lineHeight: 22,
                            color: mine ? t.bubbleOutText : t.bubbleInText,
                            fontStyle: 'italic',
                          }}
                        >
                          This message was deleted
                        </Text>
                      ) : m.kind === 'location' ? (
                        (() => {
                          let loc: { lat?: number; lng?: number; label?: string } | null = null;
                          try {
                            loc = JSON.parse(m.body);
                          } catch {
                            loc = null;
                          }
                          const hasCoords = loc && typeof loc.lat === 'number' && typeof loc.lng === 'number';
                          return (
                            <Pressable
                              onPress={() => {
                                if (hasCoords) {
                                  void Linking.openURL(
                                    `https://www.google.com/maps?q=${encodeURIComponent(`${loc!.lat},${loc!.lng}`)}`,
                                  ).catch(() => {});
                                }
                              }}
                              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}
                            >
                              <Icon name="pin" size={18} color={mine ? '#8CC9F2' : Brand.emerald} />
                              <View style={{ flexShrink: 1 }}>
                                <Text
                                  style={{
                                    fontFamily: font.bold,
                                    fontSize: 14,
                                    color: mine ? t.bubbleOutText : t.bubbleInText,
                                  }}
                                >
                                  {loc?.label || 'Shared location'}
                                </Text>
                                {hasCoords ? (
                                  <Text
                                    style={{
                                      fontFamily: font.regular,
                                      fontSize: 12,
                                      color: mine ? '#CFE7F6' : t.textMuted,
                                    }}
                                  >
                                    Tap to open in Maps ({loc!.lat!.toFixed(4)}, {loc!.lng!.toFixed(4)})
                                  </Text>
                                ) : null}
                              </View>
                            </Pressable>
                          );
                        })()
                      ) : (
                        <>
                          {(() => {
                            const sharedFiles = m.files?.length ? m.files : m.file ? [m.file] : [];
                            const trimmed = (m.body || '').trim();
                            const isDuplicateName =
                              sharedFiles.length > 0 && trimmed === sharedFiles.map((f) => f.name).join(', ');
                            return (
                              <>
                                {sharedFiles.map((sf, fi) => (
                                  <ChatFileView
                                    key={`${m.id}-${fi}-${sf.url}`}
                                    file={sf}
                                    msgKind={m.kind}
                                    mine={mine}
                                    fg={mine ? t.bubbleOutText : t.bubbleInText}
                                    muted={mine ? '#CFE7F6' : t.textMuted}
                                  />
                                ))}
                                {trimmed && !isDuplicateName ? (
                                  <Text
                                    style={{
                                      fontFamily: font.regular,
                                      fontSize: 16,
                                      lineHeight: 22,
                                      color: mine ? t.bubbleOutText : t.bubbleInText,
                                    }}
                                  >
                                    {m.body}
                                  </Text>
                                ) : null}
                              </>
                            );
                          })()}
                        </>
                      )}
                      <View style={{ flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: 4, marginTop: 2 }}>
                        {m.edited ? <Text style={{ fontSize: 11, color: mine ? '#CFE7F6' : t.textFaint }}>edited</Text> : null}
                        <Text style={{ fontFamily: font.medium, fontSize: 11, color: mine ? '#CFE7F6' : t.textFaint }}>
                          {clock(m.created_at)}
                        </Text>
                        {mine ? <Ticks status={m.status} color="#CFE7F6" /> : null}
                      </View>
                    </View>
                    {m.reactions.length ? (
                      <View
                        style={{
                          flexDirection: 'row',
                          gap: 4,
                          marginTop: -6,
                          alignSelf: mine ? 'flex-end' : 'flex-start',
                          paddingHorizontal: 8,
                        }}
                      >
                        {m.reactions.map((r) => (
                          <Text
                            key={r.emoji}
                            style={{
                              backgroundColor: t.surface,
                              borderRadius: 10,
                              paddingHorizontal: 6,
                              overflow: 'hidden',
                              fontSize: 13,
                            }}
                          >
                            {r.emoji} {r.count > 1 ? r.count : ''}
                          </Text>
                        ))}
                      </View>
                    ) : null}
                  </Pressable>
                </View>
              );
            }}
          />
        )}

        {replyTo ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: t.surface,
              paddingHorizontal: space.lg,
              paddingVertical: space.sm,
              gap: space.sm,
              borderTopWidth: 1,
              borderTopColor: '#DBE9F1',
            }}
          >
            <View style={{ flex: 1, borderLeftWidth: 3, borderLeftColor: Brand.emerald, paddingLeft: 8 }}>
              <Txt variant="small" color={Brand.emerald}>
                Replying to {replyTo.name}
              </Txt>
              <Txt numberOfLines={1} variant="muted">
                {replyTo.body}
              </Txt>
            </View>
            <Pressable accessibilityLabel="Cancel reply" onPress={() => setReplyTo(null)} hitSlop={10}>
              <Icon name="close" size={18} color={t.textMuted} />
            </Pressable>
          </View>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: space.sm,
            paddingHorizontal: space.md,
            paddingTop: space.sm,
            paddingBottom: Math.max(insets.bottom, space.sm),
            backgroundColor: t.chatBg,
          }}
        >
          <TextInput
            value={text}
            onChangeText={onType}
            placeholder={info?.announce ? 'Only admins can send messages' : 'Message'}
            placeholderTextColor={t.textFaint}
            multiline
            style={{
              flex: 1,
              maxHeight: 140,
              minHeight: 48,
              backgroundColor: t.surface,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: '#DBE9F1',
              paddingHorizontal: 18,
              paddingTop: 13,
              paddingBottom: 13,
              fontFamily: font.regular,
              fontSize: 16,
              color: t.text,
            }}
          />
          <Pressable
            accessibilityLabel="Send"
            disabled={!text.trim() || sending}
            onPress={() => void send()}
            style={({ pressed }) => ({
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: Brand.emerald,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: !text.trim() ? 0.5 : pressed ? 0.8 : 1,
            })}
          >
            <Icon name="send" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* Long-press Message Action Modal */}
      <Modal visible={Boolean(menuMsg)} transparent animationType="fade" onRequestClose={() => setMenuMsg(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setMenuMsg(null)}>
          <Pressable onPress={() => {}} style={styles.actionModal}>
            <Txt variant="heading" style={{ marginBottom: 4 }}>
              Message Actions
            </Txt>
            <Pressable
              onPress={() => {
                if (menuMsg) setReplyTo(menuMsg);
                setMenuMsg(null);
              }}
              style={styles.actionRow}
            >
              <Icon name="reply" size={18} color={Brand.emerald} />
              <Text style={styles.actionRowText}>Reply</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                if (menuMsg?.body) await Clipboard.setStringAsync(menuMsg.body);
                setMenuMsg(null);
              }}
              style={styles.actionRow}
            >
              <Icon name="copy" size={18} color={Brand.midnight} />
              <Text style={styles.actionRowText}>Copy text</Text>
            </Pressable>
            {menuMsg && menuMsg.user_id === me ? (
              <Pressable
                onPress={() => {
                  const target = menuMsg;
                  setMenuMsg(null);
                  Alert.alert('Delete message?', 'This message will be deleted for everyone.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => void deleteMessage(target) },
                  ]);
                }}
                style={styles.actionRow}
              >
                <Icon name="trash" size={18} color={t.danger} />
                <Text style={[styles.actionRowText, { color: t.danger }]}>Delete for everyone</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Thread Info Modal */}
      <Modal visible={infoOpen} transparent animationType="slide" onRequestClose={() => setInfoOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setInfoOpen(false)}>
          <Pressable onPress={() => {}} style={[styles.infoSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Txt variant="heading">{title}</Txt>
              <Pressable onPress={() => setInfoOpen(false)} hitSlop={10}>
                <Icon name="close" size={20} color="#697A86" />
              </Pressable>
            </View>
            <Txt variant="caption" style={{ marginBottom: 8 }}>
              PARTICIPANTS ({info?.members.length ?? 0})
            </Txt>
            <ScrollView style={{ maxHeight: 300 }}>
              {(info?.members ?? []).map((m) => (
                <View key={m.id} style={styles.memberRow}>
                  <Avatar name={m.name} size={38} online={m.online} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: font.bold, fontSize: 15, color: Brand.midnight }}>{m.name}</Text>
                    <Text style={{ fontFamily: font.regular, fontSize: 12, color: '#697A86' }}>
                      {m.online ? 'Online' : m.last_seen ? `Last seen ${dateTime(m.last_seen)}` : 'SWK Properties'}
                    </Text>
                  </View>
                </View>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  backCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EEF5F9',
    borderWidth: 1,
    borderColor: '#DBE9F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchStrip: {
    marginTop: 8,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#F4F9FC',
    borderWidth: 1,
    borderColor: '#DBE9F1',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchStripInput: {
    flex: 1,
    fontFamily: font.regular,
    fontSize: 14,
    color: Brand.midnight,
  },
  dayPillWrap: {
    alignItems: 'center',
    marginVertical: 10,
  },
  dayPill: {
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#DBE9F1',
  },
  dayPillText: {
    fontFamily: font.semibold,
    fontSize: 11.5,
    color: '#596E7C',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 37, 53, 0.46)',
    justifyContent: 'flex-end',
  },
  actionModal: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 20,
    gap: 6,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: 14,
  },
  actionRowText: {
    fontFamily: font.semibold,
    fontSize: 15.5,
    color: Brand.midnight,
  },
  infoSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
});
