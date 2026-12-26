import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Button, Card, Chip, Field, Row, success, Txt, warn } from '@/components/ui';
import { api, uploadForm, type PickedMobileFile } from '@/lib/api';
import { shareTextAsPdf } from '@/lib/files';
import { space, useTheme } from '@/lib/theme';

// Target languages the SWK OS translator server supports (word-studio glossary + Dubai workforce languages).
const LANGS = [
  ['en', 'English'],
  ['ar', 'Arabic'],
  ['hi', 'Hindi'],
  ['ur', 'Urdu'],
  ['ru', 'Russian'],
  ['zh', 'Chinese'],
  ['fr', 'French'],
  ['tl', 'Tagalog'],
  ['ml', 'Malayalam'],
] as const;

const RTL = new Set(['ar', 'ur', 'fa']);

interface TranslateResponse {
  translated_text?: string;
  rtl?: boolean;
}

export default function Translator() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [lang, setLang] = useState<string>('ar');
  const [text, setText] = useState('');
  const [out, setOut] = useState('');
  const [outRtl, setOutRtl] = useState(false);
  // One of: 'text' | 'file' | 'voice' | null — only one job runs at a time.
  const [busy, setBusy] = useState<null | 'text' | 'file' | 'voice'>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);

  useEffect(() => {
    void (async () => {
      try {
        await AudioModule.requestRecordingPermissionsAsync();
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      } catch {
        /* the mic is only needed if the agent uses voice input */
      }
    })();
  }, []);

  const showResult = (translated: string, rtl: boolean) => {
    setOut(translated);
    setOutRtl(rtl);
    success();
  };

  const fail = (title: string, e: unknown) => {
    warn();
    Alert.alert(title, (e as Error).message);
  };

  // Shared translate call: real UAE glossary-locked translation on the SWK OS server.
  const translateText = async (sourceText: string) => {
    const body = { text: sourceText, source_lang: 'auto', target_lang: lang, tone: 'legal_rera', glossary_lock: true, confidential: false };
    const r = await api<TranslateResponse>('/api/utilities/translate', { body });
    showResult((r.translated_text ?? '').trim(), r.rtl ?? RTL.has(lang));
  };

  const runText = async () => {
    if (!text.trim() || busy) return;
    setBusy('text');
    try {
      await translateText(text.trim());
    } catch (e) {
      fail('Translation failed', e);
    } finally {
      setBusy(null);
    }
  };

  const runFile = async () => {
    if (busy) return;
    let picked: DocumentPicker.DocumentPickerResult;
    try {
      picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
    } catch (e) {
      fail('Could not open the file', e);
      return;
    }
    if (picked.canceled || !picked.assets?.length) return;
    const a = picked.assets[0]!;
    const file: PickedMobileFile = { uri: a.uri, name: a.name || 'document', mimeType: a.mimeType, size: a.size, file: a.file };
    setBusy('file');
    try {
      const r = await uploadForm<TranslateResponse>('/api/utilities/translate-document', [file], {
        target_lang: lang,
        source_lang: 'auto',
        tone: 'legal_rera',
        glossary_lock: 'true',
        output_format: 'json',
      });
      setText('');
      showResult((r.translated_text ?? '').trim(), r.rtl ?? RTL.has(lang));
    } catch (e) {
      fail('Could not translate that file', e);
    } finally {
      setBusy(null);
    }
  };

  const toggleVoice = async () => {
    if (busy && busy !== 'voice') return;
    // Stop + transcribe + translate.
    if (recorderState.isRecording) {
      setBusy('voice');
      try {
        await recorder.stop();
        const uri = recorder.uri;
        if (!uri) throw new Error('No recording was captured. Try again.');
        const r = await uploadForm<{ text?: string }>('/api/utilities/transcribe', [
          { uri, name: 'voice.m4a', mimeType: 'audio/m4a' },
        ]);
        const transcript = (r.text ?? '').trim();
        if (!transcript) throw new Error('Nothing was heard in the recording. Speak clearly and try again.');
        setText(transcript);
        await translateText(transcript);
      } catch (e) {
        fail('Voice translation failed', e);
      } finally {
        setBusy(null);
      }
      return;
    }
    // Start recording.
    try {
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) {
      fail('Could not start recording', e);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: Math.max(60, insets.bottom + 40) }}>
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          {LANGS.map(([code, label]) => (
            <Chip key={code} label={label} selected={lang === code} onPress={() => setLang(code)} />
          ))}
        </Row>

        <Field
          label="Text"
          value={text}
          onChangeText={setText}
          multiline
          maxLength={20000}
          placeholder="Type, speak, or attach a file. e.g. Title deed transfer is scheduled at DLD Trustee Office. Down payment and NOC are confirmed."
        />

        <Button title="Translate" icon="globe" loading={busy === 'text'} disabled={!text.trim() || !!busy} onPress={() => void runText()} />

        <Row style={{ gap: space.sm }}>
          <Button
            small
            kind="secondary"
            style={{ flex: 1 }}
            icon={recorderState.isRecording ? 'micOff' : 'mic'}
            title={recorderState.isRecording ? 'Stop & translate' : 'Speak'}
            loading={busy === 'voice'}
            disabled={!!busy && busy !== 'voice'}
            onPress={() => void toggleVoice()}
          />
          <Button
            small
            kind="secondary"
            style={{ flex: 1 }}
            icon="paperclip"
            title="Attach file"
            loading={busy === 'file'}
            disabled={!!busy}
            onPress={() => void runFile()}
          />
        </Row>

        {recorderState.isRecording ? (
          <Row style={{ gap: space.sm, alignItems: 'center' }}>
            <ActivityIndicator color={t.danger} />
            <Txt variant="caption" tone="muted">Recording… tap “Stop &amp; translate” when done.</Txt>
          </Row>
        ) : null}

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

        <Row style={{ gap: 8, alignItems: 'flex-start' }}>
          <Icon name="doc" size={16} color={t.textMuted} />
          <Txt variant="caption" tone="faint" style={{ flex: 1 }}>
            Translates text, voice notes and files (PDF, Word, images, CSV). Locks key UAE property &amp; brokerage terms
            (Title Deed, Form F, Down Payment, Valuation, DLD Transfer, NOC) to SWK Properties&apos; approved translations.
          </Txt>
        </Row>
      </KeyboardScroll>
    </View>
  );
}
