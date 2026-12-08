import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Field, success, Txt, warn } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { space, useTheme } from '@/lib/theme';

export default function BioSetup() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { biometricLabel, setBiometricEnabled } = useAuth();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await setBiometricEnabled(true, pw);
      success();
      router.back();
    } catch (err) {
      warn();
      setError((err as Error).message);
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
        <Txt variant="title">Enable {biometricLabel}</Txt>
        <Txt tone="muted">Confirm your password once. It is stored in the device secure enclave and only released after {biometricLabel}.</Txt>
        <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry autoFocus textContentType="password" error={error} onSubmitEditing={save} />
        <Button title="Enable" icon="faceid" loading={busy} disabled={!pw} onPress={save} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
