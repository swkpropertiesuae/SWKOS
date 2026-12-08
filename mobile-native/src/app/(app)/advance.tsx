import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, EmptyState, ErrorBanner, Field, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { nextStageOf, stageOf } from '@/lib/stages';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import type { MortgageCase } from '@/lib/types';

export default function Advance() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload, mutate } = useApi<{ cases: MortgageCase[] }>('/pipeline/cases');
  const c = data?.cases.find((x) => x.id === id);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  if (!c) {
    if (error && !data) {
      return (
        <View style={{ flex: 1, backgroundColor: t.bg, padding: space.xl }}>
          <ErrorBanner message={error.message} onRetry={reload} />
        </View>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: space.xl }}>
        <EmptyState icon="pipeline" title={data ? 'Deal not found' : 'Loading deal…'} />
      </View>
    );
  }
  const next = nextStageOf(c.stage_code);
  if (!next) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: space.xl }}>
        <EmptyState icon="checkCircle" title="Already at final stage" />
      </View>
    );
  }

  const submit = async () => {
    if (!note.trim()) {
      warn();
      return Alert.alert('Evidence needed', 'Describe what was completed so the team and owners can trust the stage move.');
    }
    setBusy(true);
    try {
      const res = await api<{ mortgageCase: MortgageCase }>(`/pipeline/cases/${c.id}/advance`, { body: { nextStage: next.code, evidenceNote: note.trim() } });
      mutate((prev) => prev && { ...prev, cases: prev.cases.map((x) => (x.id === c.id ? { ...x, ...res.mortgageCase } : x)) });
      success();
      router.back();
    } catch (err) {
      warn();
      Alert.alert('Could not move stage', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, paddingTop: space.xxl, paddingBottom: Math.max(space.xxl, insets.bottom + space.xl), gap: space.lg }}
        keyboardShouldPersistTaps="handled">
        <View>
          <Txt variant="label" tone="faint">
            {c.borrower_name}
          </Txt>
          <Txt variant="title">
            {stageOf(c.stage_code).shortLabel} → {next.label}
          </Txt>
        </View>
        <Card>
          <Txt variant="label" tone="faint">
            Exit evidence for this stage
          </Txt>
          <Txt style={{ marginTop: 4 }}>{stageOf(c.stage_code).requiredEvidence}</Txt>
        </Card>
        <Field label="What was done" value={note} onChangeText={setNote} multiline placeholder="e.g. Form F signed and 10% deposit cheque received, DLD transfer scheduled" maxLength={2000} autoFocus />
        <Button title={`Confirm move to ${next.shortLabel}`} loading={busy} onPress={submit} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
