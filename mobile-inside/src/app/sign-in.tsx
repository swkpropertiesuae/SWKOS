import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Field, Txt } from '@/components/ui';
import { errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space, useTheme } from '@/lib/theme';

export default function SignIn() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await signIn(email, password);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.header }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.xl, paddingTop: insets.top + 64, gap: space.xl }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: space.lg }}>
          <Image source={require('@/../assets/splash-icon.png')} style={{ width: 112, height: 112 }} accessibilityIgnoresInvertColors />
          <Txt variant="title" color={t.onHeader}>
            SWK Inside
          </Txt>
          <Txt style={{ textAlign: 'center', color: t.onHeaderMuted }}>Team chat, WhatsApp, calls and your leads, live with SWK OS.</Txt>
        </View>
        <View style={{ backgroundColor: t.bg, borderRadius: 24, padding: space.xl, gap: space.lg }}>
          <Field label="Work email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="name@swk.properties" textContentType="username" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" textContentType="password" onSubmitEditing={submit} />
          {err ? <Txt color={t.danger}>{err}</Txt> : null}
          <Button label="Sign in" loading={busy} disabled={!email || !password} onPress={submit} />
          <Txt variant="small" style={{ textAlign: 'center' }}>
            Use the same email and password as SWK OS.
          </Txt>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
