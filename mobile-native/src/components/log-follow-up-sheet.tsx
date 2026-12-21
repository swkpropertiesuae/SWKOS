import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Chip, Row, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { fontFor, radius, space, useTheme } from '@/lib/theme';

const HOW = ['Call', 'WhatsApp', 'Meeting', 'Viewing', 'E-mail'] as const;
/** Result = the enquiry's next status (lead) or the task's next status. */
const LEAD_RESULTS = ['Contacted', 'Qualified', 'Viewing', 'Offer', 'Converted', 'Lost'] as const;
const TASK_RESULTS = ['In Progress', 'Done'] as const;

/** Log what happened on a follow-up (Betterway "Log follow-up" form) → POST /followups/log. */
export function LogFollowUpSheet({
  visible,
  onClose,
  onSaved,
  entity,
  recordId,
  title,
  subtitle,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  entity: 'lead' | 'task';
  recordId: string;
  title: string;
  subtitle?: string;
}) {
  const t = useTheme();
  const [how, setHow] = useState<string>('Call');
  const [result, setResult] = useState('');
  const [note, setNote] = useState('');
  const [next, setNext] = useState('');
  const [saving, setSaving] = useState(false);
  const results = entity === 'task' ? TASK_RESULTS : LEAD_RESULTS;

  const save = async () => {
    if (!result) return Alert.alert('Pick the result', 'Choose what happened on this follow-up.');
    if (!note.trim()) return;
    if (next.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(next.trim())) return Alert.alert('Check the date', 'Write it as YYYY-MM-DD.');
    setSaving(true);
    try {
      await api('/followups/log', {
        body: {
          entity,
          recordId: Number(recordId),
          outcomeNote: `${how} · ${note.trim()}`,
          nextFollowUpDate: next.trim() || undefined,
          nextStatus: result,
        },
      });
      success();
      setResult('');
      setNote('');
      setNext('');
      onSaved();
      onClose();
    } catch (err) {
      warn();
      Alert.alert('Could not save', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose}>
        <Pressable style={[st.sheet, { backgroundColor: t.surface }]} onPress={() => {}}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="bodyStrong">Log follow-up</Txt>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
              <Icon name="close" size={18} color={t.textMuted} />
            </Pressable>
          </Row>
          <Txt variant="caption" tone="muted" style={{ marginBottom: space.md }}>
            {[title, subtitle].filter(Boolean).join(' · ')}
          </Txt>

          <Txt variant="field">How</Txt>
          <Row style={st.chips}>
            {HOW.map((h) => (
              <Chip key={h} label={h} selected={how === h} onPress={() => setHow(h)} />
            ))}
          </Row>
          <Txt variant="field">Result *</Txt>
          <Row style={st.chips}>
            {results.map((r) => (
              <Chip key={r} label={r} selected={result === r} onPress={() => setResult(r)} />
            ))}
          </Row>

          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="What was discussed"
            placeholderTextColor={t.textFaint}
            multiline
            style={[st.input, { borderColor: t.border, color: t.text, backgroundColor: t.surfaceAlt }]}
          />
          <TextInput
            value={next}
            onChangeText={setNext}
            placeholder="Next follow-up (YYYY-MM-DD, optional)"
            placeholderTextColor={t.textFaint}
            style={[st.input, { minHeight: 42, borderColor: t.border, color: t.text, backgroundColor: t.surfaceAlt }]}
          />
          <Button title="Save follow-up" icon="check" loading={saving} disabled={!note.trim()} onPress={() => void save()} />
          <View style={{ marginTop: space.sm }}>
            <Txt variant="caption" tone="faint">
              Saved on the enquiry’s history.
            </Txt>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(6,20,40,0.55)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, paddingBottom: 34 },
  chips: { gap: 6, flexWrap: 'wrap', marginTop: 6, marginBottom: space.md },
  input: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 74,
    fontSize: 13.5,
    fontFamily: fontFor(400),
    marginBottom: space.sm,
  },
});
