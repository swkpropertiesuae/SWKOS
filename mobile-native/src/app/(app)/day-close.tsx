import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Field, Row, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { space, useTheme } from '@/lib/theme';

export default function DayClose() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [calls, setCalls] = useState('');
  const [enquiries, setEnquiries] = useState('');
  const [progressed, setProgressed] = useState('');
  const [summary, setSummary] = useState('');
  const [plan, setPlan] = useState('');
  const [busy, setBusy] = useState<'save' | 'out' | null>(null);

  const submit = async (checkout: boolean) => {
    if (!summary.trim()) {
      warn();
      return Alert.alert('Add a summary', 'A short note on what moved today is required.');
    }
    setBusy(checkout ? 'out' : 'save');
    try {
      await api('/attendance/checkin', {
        body: {
          action: 'daily_close',
          callsMade: Number(calls) || 0,
          enquiriesLogged: Number(enquiries) || 0,
          casesProgressed: Number(progressed) || 0,
          summaryToday: summary.trim(),
          planTomorrow: plan.trim(),
        },
      });
      if (checkout) {
        const res = await api<{ dubaiTimeStr?: string }>('/attendance/checkin', { body: { action: 'checkout' } });
        success();
        Alert.alert('Checked out', res?.dubaiTimeStr ? `You checked out at ${res.dubaiTimeStr}. See you tomorrow.` : 'You are checked out for today.');
      } else {
        success();
        Alert.alert('Daily close saved', 'You are still checked in. Use "Submit & check out" when you leave.');
      }
      router.back();
    } catch (err) {
      warn();
      Alert.alert('Could not submit', (err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const n = (v: string, set: (s: string) => void, label: string) => (
    <View style={{ flex: 1 }}>
      <Field label={label} value={v} onChangeText={(s) => set(s.replace(/\D/g, ''))} keyboardType="number-pad" />
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, paddingTop: space.xxl, paddingBottom: Math.max(space.xxl, insets.bottom + space.xl), gap: space.lg }}
        keyboardShouldPersistTaps="handled">
        <View>
          <Txt variant="title">Daily close</Txt>
          <Txt tone="muted">Owners see this on their Command screen.</Txt>
        </View>
        <Row style={{ gap: space.sm, alignItems: 'flex-end' }}>
          {n(calls, setCalls, 'Calls')}
          {n(enquiries, setEnquiries, 'Enquiries')}
          {n(progressed, setProgressed, 'Moved')}
        </Row>
        <Field label="What moved today" value={summary} onChangeText={setSummary} multiline maxLength={2000} />
        <Field label="Plan for tomorrow" value={plan} onChangeText={setPlan} multiline maxLength={2000} />
        <Button title="Submit & check out" icon="logout" loading={busy === 'out'} disabled={!!busy} onPress={() => submit(true)} />
        <Button title="Submit only" kind="secondary" loading={busy === 'save'} disabled={!!busy} onPress={() => submit(false)} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
