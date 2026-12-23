import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, Card, ErrorBanner, Row, Skeleton, tap, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { closeAsk, setGuide, useGuide, type GuideAsk } from '@/lib/guide';
import { space, useTheme } from '@/lib/theme';

interface Explanation {
  title: string;
  what: string;
  steps: string[];
  scenarios: { when: string; then: string }[];
  after: string;
  who?: string;
}

/** Turns the guide on or off. Sits in every header. */
export function GuideButton({ header = false }: { header?: boolean }) {
  const t = useTheme();
  const { on } = useGuide();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel="Button guide"
      hitSlop={6}
      onPress={() => {
        tap();
        setGuide(!on);
      }}
      style={[st.round, { backgroundColor: on ? t.primary : t.surface }, header && st.header]}>
      <Icon name="help" size={21} color={on ? '#FFFFFF' : t.text} />
    </Pressable>
  );
}

/** The bar that says the guide is on, and the page that explains the button that was tapped. */
export function GuideLayer() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { on, ask } = useGuide();
  if (!on) return null;
  return (
    <>
      <View style={[st.bar, { backgroundColor: t.surface, borderColor: t.active, bottom: insets.bottom + 96 }]}>
        <Txt variant="caption" style={{ flex: 1 }}>
          Guide is on. Tap any button to read what it does.
        </Txt>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setGuide(false)}>
          <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
            Turn off
          </Txt>
        </Pressable>
      </View>
      <Modal visible={!!ask} transparent animationType="slide" onRequestClose={closeAsk}>
        <Pressable style={st.shade} onPress={closeAsk} accessibilityLabel="Close" />
        {ask ? <Explain key={ask.label} ask={ask} /> : null}
      </Modal>
    </>
  );
}

function Explain({ ask }: { ask: GuideAsk }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<Explanation | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api<Explanation>(`/guide/explain?label=${encodeURIComponent(ask.label)}&to=${encodeURIComponent(ask.to ?? '')}&kind=${ask.kind ?? 'button'}`)
      .then((r) => live && setInfo(r))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [ask]);
  return (
    <View style={[st.sheet, { backgroundColor: t.bg, paddingBottom: insets.bottom + space.lg }]}>
      <Row>
        <Txt variant="h2" style={{ flex: 1 }}>
          {info?.title ?? ask.label}
        </Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={closeAsk} style={[st.round, { backgroundColor: t.surface }]}>
          <Icon name="close" size={17} color={t.text} />
        </Pressable>
      </Row>
      <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: space.md, paddingVertical: space.md }}>
        {error ? <ErrorBanner message={error} /> : null}
        {!info && !error ? <Skeleton height={180} /> : null}
        {info ? (
          <>
            <Txt>{info.what}</Txt>
            <Card style={{ gap: space.sm }}>
              <Txt variant="bodyStrong">How to use it</Txt>
              {info.steps.map((s, i) => (
                <Row key={s} style={{ alignItems: 'flex-start', gap: space.sm }}>
                  <Txt variant="bodyStrong" tone="primary">
                    {i + 1}
                  </Txt>
                  <Txt style={{ flex: 1 }}>{s}</Txt>
                </Row>
              ))}
            </Card>
            <Card style={{ gap: space.md }}>
              <Txt variant="bodyStrong">What if</Txt>
              {info.scenarios.map((s) => (
                <View key={s.when}>
                  <Txt variant="field">{s.when}</Txt>
                  <Txt tone="muted">{s.then}</Txt>
                </View>
              ))}
            </Card>
            <View>
              <Txt variant="bodyStrong">What happens after</Txt>
              <Txt tone="muted">{info.after}</Txt>
            </View>
          </>
        ) : null}
      </ScrollView>
      <Row>
        <Button
          title="Use it now"
          style={{ flex: 1 }}
          onPress={() => {
            closeAsk();
            ask.use();
          }}
        />
        <Button title="Got it" kind="secondary" style={{ flex: 1 }} onPress={closeAsk} />
      </Row>
    </View>
  );
}

const st = StyleSheet.create({
  // the browser preview has no header padding of its own
  header: { width: 38, height: 38, marginRight: Platform.OS === 'web' ? 14 : 0 },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  bar: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1.5,
    shadowColor: '#122535',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  shade: { flex: 1, backgroundColor: 'rgba(18, 37, 53, 0.32)' },
  sheet: { borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: space.xl, paddingTop: space.xl },
});
