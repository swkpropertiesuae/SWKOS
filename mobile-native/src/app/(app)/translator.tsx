import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Share } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Chip, Field, Row, success, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { shareTextAsPdf } from '@/lib/files';
import { space, useTheme } from '@/lib/theme';

// Same 8 target languages as the web OS glossary (word-studio route MORTGAGE_GLOSSARY).
const LANGS = [
  ['ar', 'Arabic'],
  ['hi', 'Hindi'],
  ['ur', 'Urdu'],
  ['ru', 'Russian'],
  ['fr', 'French'],
  ['zh', 'Chinese'],
  ['tl', 'Tagalog'],
  ['ml', 'Malayalam'],
] as const;

export default function Translator() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [lang, setLang] = useState<string>('ar');
  const [text, setText] = useState('');
  const [out, setOut] = useState('');
  const [outLang, setOutLang] = useState<string>('ar');
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!text.trim()) return;
    const target = lang;
    setBusy(true);
    try {
      const r = await api<{ translated: string }>('/utilities/word-studio', { body: { kind: 'translate', targetLang: target, text } });
      setOut(r.translated);
      setOutLang(target);
      success();
    } catch (e) {
      Alert.alert('Translation failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const outRtl = outLang === 'ar' || outLang === 'ur';

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: Math.max(60, insets.bottom + 40) }}
        keyboardShouldPersistTaps="handled">
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          {LANGS.map(([code, label]) => (
            <Chip key={code} label={label} selected={lang === code} onPress={() => setLang(code)} />
          ))}
        </Row>
        <Field label="Text" value={text} onChangeText={setText} multiline maxLength={20000} placeholder="e.g. Title deed transfer is scheduled at DLD Trustee Office. Down payment and NOC are confirmed." />
        <Button title="Translate" icon="globe" loading={busy} disabled={!text.trim()} onPress={run} />
        {out ? (
          <Card style={{ gap: space.md }}>
            <Txt selectable style={outRtl ? { writingDirection: 'rtl', textAlign: 'right' } : undefined}>
              {out}
            </Txt>
            <Row style={{ gap: space.sm }}>
              <Button small kind="secondary" title="Copy" style={{ flex: 1 }} onPress={() => void Clipboard.setStringAsync(out).then(success)} />
              <Button small kind="secondary" title="Share" style={{ flex: 1 }} onPress={() => void Share.share({ message: out })} />
              <Button small kind="secondary" title="PDF" style={{ flex: 1 }} onPress={() => void shareTextAsPdf('Translation', out, outRtl)} />
            </Row>
          </Card>
        ) : null}
        <Txt variant="caption" tone="faint">
          Locks key UAE property &amp; brokerage terms (Title Deed, Form F, Down Payment, Valuation, DLD Transfer, NOC) to SWK Properties&apos; approved translations.
        </Txt>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
