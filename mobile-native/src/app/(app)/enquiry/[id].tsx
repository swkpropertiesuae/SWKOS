import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Linking, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardFrame } from '@/components/keyboard-scroll';
import { PersonChips } from '@/components/person-chips';
import { Badge, Button, Card, Chip, ErrorBanner, Row, Skeleton, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { waitLabel, type EnquiryDetail, type EnquiryList } from '@/lib/enquiries';
import { timeAgo } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

/** One enquiry: what the person wrote, our answers, and what to do next. A website chat is answered here, live. */
export default function EnquiryScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: e, error, reload } = useApi<EnquiryDetail>(`/enquiries/${id}`, { pollMs: 5000 });
  const { data: list } = useApi<EnquiryList>('/enquiries?view=waiting');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState<'' | 'answered' | 'give'>('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const run = async (path: string, body: object, done?: () => void) => {
    setBusy(true);
    try {
      await api(`/enquiries/${id}/${path}`, { body });
      setMore('');
      done?.();
      await reload();
    } catch (err) {
      Alert.alert('Not saved', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const phone = e?.phone && !/[•*]/.test(e.phone) ? e.phone : '';
  const wait = e && waitLabel(e);

  return (
    <KeyboardFrame style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: e?.name ?? 'Enquiry' }} />
      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ padding: space.xl, gap: space.md }} keyboardShouldPersistTaps="handled">
        {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
        {!e && !error ? <Skeleton height={200} /> : null}
        {e && wait ? (
          <Card style={{ gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="bodyStrong" style={{ flex: 1 }}>
                {e.source}
              </Txt>
              <Badge label={wait.text} tone={wait.tone} />
            </Row>
            {[e.phone, e.email, e.page && `Page: ${e.page}`, e.assignee ? `With ${e.assignee}` : 'Not given to anyone'].filter(Boolean).map((x) => (
              <Txt key={x as string} variant="caption" tone="muted">
                {x}
              </Txt>
            ))}
            <Row style={{ flexWrap: 'wrap' }}>
              {phone ? <Button small title="Call" icon="call" onPress={() => void Linking.openURL(`tel:${phone}`)} /> : null}
              {phone ? <Button small title="WhatsApp" kind="secondary" onPress={() => void Linking.openURL(`https://wa.me/${phone.replace(/\D/g, '')}`)} /> : null}
              {e.leadId ? <Button small title="Open the lead" kind="secondary" onPress={() => router.push(`/records/leads/${e.leadId}` as never)} /> : null}
            </Row>
          </Card>
        ) : null}
        {e?.messages.map((m) =>
          m.from === 'system' ? (
            <Txt key={m.id} variant="caption" tone="muted" style={{ textAlign: 'center' }}>
              {m.body} · {timeAgo(m.at)}
            </Txt>
          ) : (
            <View key={m.id} style={{ alignSelf: m.from === 'staff' ? 'flex-end' : 'flex-start', maxWidth: '86%', borderRadius: 20, padding: 13, backgroundColor: m.from === 'staff' ? t.active : t.surface }}>
              <Txt selectable>{m.body}</Txt>
              <Txt variant="caption" tone="muted" style={{ marginTop: 3 }}>
                {[m.by, timeAgo(m.at)].filter(Boolean).join(' · ')}
              </Txt>
            </View>
          ),
        )}
      </ScrollView>
      {e && e.status !== 'Closed' ? (
        <View style={{ backgroundColor: t.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: space.lg, gap: space.md, paddingBottom: Math.max(insets.bottom, space.lg) }}>
          {more === 'answered' ? (
            <View style={{ gap: space.sm }}>
              <Txt variant="field">How did you answer?</Txt>
              <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                {(list?.answeredBy ?? ['Phone call', 'WhatsApp', 'Email', 'Met in person']).map((how) => (
                  <Chip key={how} label={how} onPress={() => void run('answered', { how, note: text.trim() }, () => setText(''))} />
                ))}
              </Row>
            </View>
          ) : null}
          {more === 'give' ? (
            <View style={{ gap: space.sm }}>
              <Txt variant="field">Give this enquiry to</Txt>
              <PersonChips people={list?.people ?? []} value={e.assignedTo} onChange={(userId) => userId && void run('assign', { userId })} />
            </View>
          ) : null}
          {e.live || e.canEmail ? (
            <Row style={{ alignItems: 'flex-end' }}>
              <TextInput
                value={text}
                onChangeText={setText}
                multiline
                maxLength={4000}
                placeholder={e.live ? 'Write to the visitor on the website' : 'Write an email answer'}
                placeholderTextColor={t.textMuted}
                accessibilityLabel="Your answer"
                style={{ flex: 1, minHeight: 48, maxHeight: 130, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 13, fontSize: 15, backgroundColor: t.surfaceAlt, color: t.text }}
              />
              <Button title="Send" loading={busy} disabled={!text.trim()} onPress={() => void run('reply', { body: text.trim() }, () => setText(''))} />
            </Row>
          ) : null}
          <Row style={{ flexWrap: 'wrap' }}>
            <Button small kind={more === 'answered' ? 'primary' : 'secondary'} title="I answered another way" onPress={() => setMore(more === 'answered' ? '' : 'answered')} />
            {e.canAssign ? <Button small kind={more === 'give' ? 'primary' : 'secondary'} title="Give to" onPress={() => setMore(more === 'give' ? '' : 'give')} /> : null}
            <Button small kind="secondary" title="Close" onPress={() => void run('close', { note: text.trim() }, () => router.back())} />
          </Row>
        </View>
      ) : null}
    </KeyboardFrame>
  );
}
