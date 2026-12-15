import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, type AlertButton, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatFileView } from '@/components/chat-file';
import { Icon } from '@/components/icon';
import { Header, HeaderButton, Loading, tap, Txt } from '@/components/ui';
import { SwkLive } from '../../../../modules/swk-live';
import { startTeamCall } from '@/lib/calls/actions';
import { api, apiPost, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { clock, dateTime } from '@/lib/format';
import { useLive } from '@/lib/live';
import { font, radius, space, useTheme } from '@/lib/theme';
import type { ChatMessage } from '@/lib/types';

interface ThreadInfo {
  id: number;
  kind: 'dm' | 'group';
  title: string | null;
  members: { id: number; name: string; online: boolean; last_seen: string | null }[];
  announce: boolean;
}

function Ticks({ status, color }: { status: ChatMessage['status']; color: string }) {
  if (!status) return null;
  return <Icon name={status === 'sent' ? 'check' : 'doneAll'} size={14} color={status === 'read' ? '#7fd3ff' : color} />;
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
    SwkLive.setActiveThread(tid); // no notification for the chat you are reading; clears its old one
    return () => {
      SwkLive.setActiveThread(null);
      void apiPost('/api/chat/active-thread', { thread_id: null }).catch(() => {});
    };
  }, [tid, load]);

  useLive((e) => {
    if (e.event !== 'chat' || Number(e.data?.thread_id) !== tid) return;
    if (e.data.type === 'message' && e.data.message) {
      const m = e.data.message as ChatMessage;
      setMsgs((prev) => (prev ? (prev.some((x) => x.id === m.id) ? prev.map((x) => (x.id === m.id ? m : x)) : [...prev, m]) : [m]));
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

  const actions = (m: ChatMessage) => {
    const mine = m.user_id === me;
    const opts = ['Reply', 'Copy', ...(mine ? ['Delete'] : []), 'Cancel'];
    const run = async (label: string) => {
      if (label === 'Reply') setReplyTo(m);
      if (label === 'Copy') await Clipboard.setStringAsync(m.body || '');
      if (label === 'Delete') {
        try {
          await api(`/api/chat/messages/${m.id}`, { method: 'DELETE' });
          await load();
        } catch (e) {
          Alert.alert('Could not delete', errorText(e));
        }
      }
    };
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: opts, cancelButtonIndex: opts.length - 1, destructiveButtonIndex: mine ? 2 : undefined }, (i) => void run(opts[i]!));
    } else {
      const buttons: AlertButton[] = opts.filter((o) => o !== 'Cancel').map((o) => ({ text: o, style: o === 'Delete' ? 'destructive' : 'default', onPress: () => void run(o) }));
      Alert.alert('Message', undefined, [...buttons, { text: 'Cancel', style: 'cancel' }]);
    }
  };

  const peer = info?.kind === 'dm' ? info.members.find((m) => m.id !== me) : null;
  const subtitle = typing ?? (peer ? (peer.online ? 'online' : peer.last_seen ? `last seen ${dateTime(peer.last_seen)}` : 'SWK team') : info ? `${info.members.length} members` : '');
  const title = info?.kind === 'group' ? info.title || 'Group' : peer?.name || 'Chat';
  const data = [...(msgs ?? [])].reverse();

  return (
    <View style={{ flex: 1, backgroundColor: t.chatBg }}>
      <Header
        title={title}
        subtitle={subtitle}
        onBack={() => router.back()}
        right={
          info ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <HeaderButton icon="call" label={`Voice call ${title}`} onPress={() => void startTeamCall({ threadId: tid }, false)} />
              <HeaderButton icon="video" label={`Video call ${title}`} onPress={() => void startTeamCall({ threadId: tid }, true)} />
            </View>
          ) : null
        }
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {msgs === null ? (
          <Loading />
        ) : (
          <FlatList
            inverted
            data={data}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={{ padding: space.md, gap: 6 }}
            renderItem={({ item: m, index }) => {
              if (m.kind === 'system') {
                return (
                  <View style={{ alignSelf: 'center', backgroundColor: t.surface, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, marginVertical: 6 }}>
                    <Txt variant="small">{m.body}</Txt>
                  </View>
                );
              }
              const mine = m.user_id === me;
              const older = data[index + 1];
              const showName = !mine && info?.kind === 'group' && older?.user_id !== m.user_id;
              return (
                <Pressable onLongPress={() => actions(m)} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
                  <View style={{ backgroundColor: mine ? t.bubbleOut : t.bubbleIn, borderRadius: 18, borderBottomRightRadius: mine ? 6 : 18, borderBottomLeftRadius: mine ? 18 : 6, paddingHorizontal: 14, paddingVertical: 9 }}>
                    {showName ? <Text style={{ fontFamily: font.bold, fontSize: 13, color: t.accent, marginBottom: 2 }}>{m.name}</Text> : null}
                    {m.reply ? (
                      <View style={{ borderLeftWidth: 3, borderLeftColor: mine ? '#9ec5e6' : t.accent, paddingLeft: 8, marginBottom: 6, opacity: 0.85 }}>
                        <Text style={{ fontFamily: font.bold, fontSize: 12, color: mine ? '#cfe3f6' : t.accent }}>{m.reply.name}</Text>
                        <Text numberOfLines={2} style={{ fontFamily: font.regular, fontSize: 13, color: mine ? '#e6f0fa' : t.textMuted }}>
                          {m.reply.body}
                        </Text>
                      </View>
                    ) : null}
                    {m.kind === 'deleted' ? (
                      <Text style={{ fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: mine ? t.bubbleOutText : t.bubbleInText, fontStyle: 'italic' }}>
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
                                void Linking.openURL(`https://www.google.com/maps?q=${encodeURIComponent(`${loc!.lat},${loc!.lng}`)}`).catch(() => {});
                              }
                            }}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
                            <Icon name="pin" size={18} color={mine ? '#7fd3ff' : t.accent} />
                            <View style={{ flexShrink: 1 }}>
                              <Text style={{ fontFamily: font.bold, fontSize: 14, color: mine ? t.bubbleOutText : t.bubbleInText }}>
                                {loc?.label || 'Shared location'}
                              </Text>
                              {hasCoords ? (
                                <Text style={{ fontFamily: font.regular, fontSize: 12, color: mine ? '#cfe3f6' : t.textMuted }}>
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
                                  muted={mine ? '#cfe3f6' : t.textMuted}
                                />
                              ))}
                              {trimmed && !isDuplicateName ? (
                                <Text style={{ fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: mine ? t.bubbleOutText : t.bubbleInText }}>
                                  {m.body}
                                </Text>
                              ) : null}
                            </>
                          );
                        })()}
                      </>
                    )}
                    <View style={{ flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: 4, marginTop: 2 }}>
                      {m.edited ? <Text style={{ fontSize: 11, color: mine ? '#cfe3f6' : t.textFaint }}>edited</Text> : null}
                      <Text style={{ fontFamily: font.medium, fontSize: 11, color: mine ? '#cfe3f6' : t.textFaint }}>{clock(m.created_at)}</Text>
                      {mine ? <Ticks status={m.status} color="#cfe3f6" /> : null}
                    </View>
                  </View>
                  {m.reactions.length ? (
                    <View style={{ flexDirection: 'row', gap: 4, marginTop: -6, alignSelf: mine ? 'flex-end' : 'flex-start', paddingHorizontal: 8 }}>
                      {m.reactions.map((r) => (
                        <Text key={r.emoji} style={{ backgroundColor: t.surface, borderRadius: 10, paddingHorizontal: 6, overflow: 'hidden', fontSize: 13 }}>
                          {r.emoji} {r.count > 1 ? r.count : ''}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </Pressable>
              );
            }}
          />
        )}
        {replyTo ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm }}>
            <View style={{ flex: 1, borderLeftWidth: 3, borderLeftColor: t.accent, paddingLeft: 8 }}>
              <Txt variant="small" color={t.accent}>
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
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.sm), backgroundColor: t.chatBg }}>
          <TextInput
            value={text}
            onChangeText={onType}
            placeholder={info?.announce ? 'Only admins can send messages' : 'Message'}
            placeholderTextColor={t.textFaint}
            multiline
            style={{ flex: 1, maxHeight: 140, minHeight: 48, backgroundColor: t.surface, borderRadius: 24, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 13, fontFamily: font.regular, fontSize: 16, color: t.text }}
          />
          <Pressable
            accessibilityLabel="Send"
            disabled={!text.trim() || sending}
            onPress={send}
            style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, backgroundColor: t.brand, alignItems: 'center', justifyContent: 'center', opacity: !text.trim() ? 0.5 : pressed ? 0.8 : 1 })}
          >
            <Icon name="send" size={22} color={t.onBrand} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
