import { useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Field, Txt } from '@/components/ui';
import { errorText } from '@/lib/api';
import { getActiveApiBaseUrl } from '@/lib/config';
import { useAuth } from '@/lib/auth';
import { space, useTheme } from '@/lib/theme';

export default function SignIn() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Shown once the server says this account has two-step verification turned on.
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await signIn(email, password, needsCode ? code : undefined);
    } catch (e) {
      const msg = errorText(e);
      // The server asks for the code only after the password is right; a wrong code comes back as its own error.
      if (/two-step verification/i.test(msg)) {
        setNeedsCode(true);
        return;
      }
      setErr(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.xl, paddingTop: insets.top + 64, gap: space.xl }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: space.lg }}>
          <Image source={require('@/../assets/splash-icon.png')} style={{ width: 112, height: 112 }} accessibilityIgnoresInvertColors />
          <Txt variant="title">
            SWK Inside
          </Txt>
          <Txt style={{ textAlign: 'center', color: t.textMuted }}>Team chat, WhatsApp, calls and your leads, live with SWK OS.</Txt>
        </View>
        <View style={{ backgroundColor: t.surface, borderRadius: 24, borderWidth: 1, borderColor: t.border, padding: space.xl, gap: space.lg }}>
          <Field label="Work email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="name@swk.properties" textContentType="username" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" textContentType="password" onSubmitEditing={submit} />
          {needsCode ? (
            <Field
              label="6-digit code from your authenticator app"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={7}
              onSubmitEditing={submit}
            />
          ) : null}
          {err ? <Txt color={t.danger}>{err}</Txt> : null}
          <Button label="Sign in" loading={busy} disabled={!email || !password || (needsCode && code.replace(/\s/g, '').length < 6)} onPress={submit} />
          <Txt variant="small" style={{ textAlign: 'center' }}>
            Use the same email and password as SWK OS.
          </Txt>
        </View>
        <Pressable
          accessibilityRole="link"
          hitSlop={12}
          onPress={() => void Linking.openURL(`${getActiveApiBaseUrl()}/privacy`).catch(() => {})}
          style={{ alignSelf: 'center', paddingVertical: space.sm, marginBottom: insets.bottom }}>
          <Txt variant="small" color={t.textMuted} style={{ textDecorationLine: 'underline' }}>
            Privacy policy
          </Txt>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
