import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { SirenActionCapsule, SirenDetailHeader, SirenFilterPills } from '@/components/siren-ui';
import { Card, EmptyState, ErrorBanner, Field, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { nextStageOf, STAGES, stageOf } from '@/lib/stages';
import { Brand, space, useTheme } from '@/lib/theme';
import type { MortgageCase } from '@/lib/types';
import { useApi } from '@/lib/use-api';

export default function Advance() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload, mutate } = useApi<{ cases: MortgageCase[] }>('/pipeline/cases');
  const c = data?.cases.find((x) => x.id === id);
  const [selectedStage, setSelectedStage] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  if (!c) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <SirenDetailHeader title="Advance Stage" verified={false} />
        <View style={{ flex: 1, padding: space.xl, justifyContent: 'center' }}>
          {error && !data ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
          <EmptyState icon="pipeline" title={data ? 'Deal not found' : 'Loading deal…'} />
        </View>
      </View>
    );
  }

  const currentStage = stageOf(c.stage_code);
  const defaultNext = nextStageOf(c.stage_code);
  const targetCode = selectedStage ?? defaultNext?.code ?? currentStage.code;
  const targetStage = stageOf(targetCode);

  if (!defaultNext && !selectedStage) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <SirenDetailHeader title={c.case_code} verified />
        <View style={{ flex: 1, justifyContent: 'center', padding: space.xl }}>
          <EmptyState icon="checkCircle" title="Already at final stage" />
        </View>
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
      const res = await api<{ mortgageCase: MortgageCase }>(`/pipeline/cases/${c.id}/advance`, {
        body: { nextStage: targetStage.code, evidenceNote: note.trim() },
      });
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
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SirenDetailHeader title={c.case_code} verified />
      <KeyboardScroll
        style={{ flex: 1, backgroundColor: t.bg }}
        contentContainerStyle={{
          padding: space.xl,
          paddingBottom: Math.max(space.xxl, insets.bottom + space.xl),
          gap: space.lg,
        }}
        keyboardShouldPersistTaps="handled">
        <View>
          <Txt variant="label" style={{ color: Brand.teal }}>
            {c.borrower_name}
          </Txt>
          <Txt variant="title" style={{ marginTop: 2 }}>
            {currentStage.shortLabel} → {targetStage.label}
          </Txt>
        </View>

        <SirenFilterPills
          items={STAGES.filter((s) => s.code !== c.stage_code).map((s) => ({
            key: s.code,
            label: `${String(s.order).padStart(2, '0')} ${s.shortLabel}`,
          }))}
          selectedKey={targetStage.code}
          onSelect={(k) => setSelectedStage(k)}
        />

        <Card>
          <Txt variant="label" tone="faint">
            Exit evidence for {currentStage.shortLabel}
          </Txt>
          <Txt style={{ marginTop: 4 }}>{currentStage.requiredEvidence}</Txt>
        </Card>

        <Field
          label="What was done"
          value={note}
          onChangeText={setNote}
          multiline
          placeholder="e.g. Form F signed and 10% deposit cheque received, DLD transfer scheduled"
          maxLength={2000}
          autoFocus
        />

        <SirenActionCapsule
          label={`Confirm move to ${targetStage.shortLabel}`}
          icon="arrow"
          loading={busy}
          onPress={() => void submit()}
        />
      </KeyboardScroll>
    </View>
  );
}
