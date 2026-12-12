import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Header, Loading, tap } from '@/components/ui';
import { apiPost, errorText } from '@/lib/api';
import { clock } from '@/lib/format';
import { useLive } from '@/lib/live';
import { font, space, useTheme } from '@/lib/theme';
import type { WaMessage } from '@/lib/types';
import { useApi } from '@/lib/use-api';

export default function WhatsAppThread() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { waId, name } = useLocalSearchParams<{ waId: string; name?: string }>();
  const thread = useApi<{ messages: WaMessage[] }>(`/api/inside/whatsapp/thread/${encodeURIComponent(waId)}`, { pollMs: 10_000 });
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  useLive((e) => {
    if (e.event === 'notify' || e.event === 'inside') void thread.reload();
  });

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    tap();
    try {
      await apiPost('/api/inside/whatsapp/send', { to: waId, text: body });
      setText('');
      await thread.reload();
    } catch (e) {
      Alert.alert('Not sent', errorText(e));
    } finally {
      setSending(false);
    }
  };

  const data = [...(thread.data?.messages ?? [])].reverse();
  return (
    <View style={{ flex: 1, backgroundColor: t.chatBg }}>
      <Header title={name || 'WhatsApp'} subtitle={waId.startsWith('vault:') ? 'Protected lead · number hidden' : 'WhatsApp Business'} onBack={() => router.back()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {thread.loading ? (
          <Loading />
        ) : (
          <FlatList
            inverted
            data={data}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={{ padding: space.md, gap: 6 }}
            renderItem={({ item: m }) => {
              const mine = m.direction === 'out';
              return (
                <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', backgroundColor: mine ? t.whatsapp : t.bubbleIn, borderRadius: 18, borderBottomRightRadius: mine ? 6 : 18, borderBottomLeftRadius: mine ? 18 : 6, paddingHorizontal: 14, paddingVertical: 9 }}>
                  <Text style={{ fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: mine ? '#fff' : t.bubbleInText }}>{m.body}</Text>
                  <Text style={{ alignSelf: 'flex-end', fontFamily: font.medium, fontSize: 11, marginTop: 2, color: mine ? '#e3f7ea' : t.textFaint }}>
                    {clock(m.at)}
                    {mine ? ` · ${m.error ? 'failed' : m.status || 'sent'}` : ''}
                  </Text>
                </View>
              );
            }}
          />
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, padding: space.sm, paddingBottom: Math.max(insets.bottom, space.sm) }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Message"
            placeholderTextColor={t.textFaint}
            multiline
            style={{ flex: 1, maxHeight: 140, minHeight: 48, backgroundColor: t.surface, borderRadius: 24, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 13, fontFamily: font.regular, fontSize: 16, color: t.text }}
          />
          <Pressable
            accessibilityLabel="Send"
            disabled={!text.trim() || sending}
            onPress={send}
            style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, backgroundColor: t.whatsapp, alignItems: 'center', justifyContent: 'center', opacity: !text.trim() ? 0.5 : pressed ? 0.8 : 1 })}
          >
            <Icon name="send" size={22} color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
