import { useState } from 'react';
import { Alert, Pressable, StyleSheet } from 'react-native';

import { Button, Card, Chip, Field, Row, success, tap, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { ACTIVITY_TYPES } from '@/lib/segments';
import { radius, space, useTheme } from '@/lib/theme';
import type { DailyActivityItem } from '@/lib/types';

type Target = 'work' | 'plan';
const COUNTERS = ['Call', 'WhatsApp', 'Follow-up', 'Viewing', 'Meeting', 'Listing', 'Offer', 'Deal'];

/** Tap to count: no typing. Each tap is saved at once. */
export function QuickCounts({ target, items, onSaved }: { target: Target; items: DailyActivityItem[]; onSaved: () => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const add = async (category: string, delta: number) => {
    setBusy(true);
    try {
      await api('/daily-work/quick', { body: { target, category, delta } });
      await Promise.resolve(onSaved());
    } catch (err) {
      warn();
      Alert.alert('Could not save', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Txt variant="bodyStrong">{target === 'work' ? 'Count today’s work' : 'Set tomorrow’s targets'}</Txt>
      {COUNTERS.map((c) => {
        const n = items.find((i) => i.id === `q-${c}`)?.qty ?? 0;
        return (
          <Row key={c} style={{ alignItems: 'center', gap: 6, marginTop: space.sm }}>
            <Txt variant="field" style={{ flex: 1 }} numberOfLines={1}>
              {c}
            </Txt>
            <Txt variant="numeral" style={{ minWidth: 38, textAlign: 'right', fontSize: 20, color: n ? t.text : t.textFaint }}>
              {n}
            </Txt>
            {[-1, 1, 5, 10].map((d) => (
              <Pressable
                key={d}
                disabled={busy || (d < 0 && !n)}
                accessibilityRole="button"
                accessibilityLabel={d < 0 ? `One less ${c}` : `Add ${d} ${c}`}
                onPress={() => {
                  tap();
                  void add(c, d);
                }}
                style={({ pressed }) => [st.step, { borderColor: t.border, backgroundColor: t.surfaceAlt, opacity: pressed || (d < 0 && !n) ? 0.45 : 1 }]}>
                <Txt variant="caption" style={{ fontWeight: '700' }}>
                  {d < 0 ? '−1' : `+${d}`}
                </Txt>
              </Pressable>
            ))}
          </Row>
        );
      })}
    </Card>
  );
}

/** Many clients in one go: one per line; the server reads the name, phone and result. */
export function QuickLines({ target, onSaved }: { target: Target; onSaved: () => void }) {
  const [category, setCategory] = useState<string>('Call');
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api('/daily-work/lines', { body: { target, category, text } });
      success();
      setText('');
      onSaved();
    } catch (err) {
      warn();
      Alert.alert('Could not save', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card>
      <Txt variant="bodyStrong">Add clients, one per line</Txt>
      <Row style={{ flexWrap: 'wrap', gap: 6, marginTop: space.sm, marginBottom: space.md }}>
        {ACTIVITY_TYPES.map((c) => (
          <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </Row>
      <Field
        label="Name, phone, what happened"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={12000}
        placeholder={'Ahmed 050 123 4567 interested, 2BR JVC\nSara 055 765 4321 no answer'}
      />
      <Button title={target === 'work' ? 'Add to today' : 'Add to tomorrow'} icon="plus" loading={saving} disabled={text.trim().length < 2} style={{ marginTop: space.md }} onPress={() => void save()} />
    </Card>
  );
}

const st = StyleSheet.create({
  step: { width: 42, height: 40, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
