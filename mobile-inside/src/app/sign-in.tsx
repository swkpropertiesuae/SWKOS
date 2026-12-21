import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Field, Pill, Txt } from '@/components/ui';
import { errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { getActiveApiBaseUrl } from '@/lib/config';
import { Brand, space, useTheme } from '@/lib/theme';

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
      if (/two-step verification|authenticator/i.test(msg)) {
        setNeedsCode(true);
        setErr(msg);
        return;
      }
      setErr(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <LinearGradient
        colors={['#DCEAF8', '#EDF4FB', '#EEF2F7']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0.7 }}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, padding: space.xl, paddingTop: insets.top + 32, gap: space.lg }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ alignItems: 'center', gap: 10 }}>
            <View
              style={{
                width: 104,
                height: 104,
                borderRadius: 30,
                backgroundColor: Brand.midnight,
                borderWidth: 2,
                borderColor: Brand.gold,
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                shadowColor: Brand.midnight,
                shadowOpacity: 0.16,
                shadowRadius: 18,
                shadowOffset: { width: 0, height: 8 },
                elevation: 6,
              }}
            >
              <Image source={require('@/../assets/splash-icon.png')} style={{ width: 88, height: 88 }} accessibilityIgnoresInvertColors />
            </View>
            <Pill label="ORN 51517 · SWK Inside" tone={t.brand} />
            <Txt variant="title">SWK Inside</Txt>
            <Txt style={{ textAlign: 'center', color: t.textMuted }}>
              Team chat, WhatsApp, LiveKit &amp; Cloud PBX calls, Leads, and Sales Desk — live with SWK OS.
            </Txt>
          </View>

          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 28,
              borderWidth: 1,
              borderColor: '#DCE5F0',
              padding: space.xl,
              gap: space.lg,
              shadowColor: Brand.midnight,
              shadowOpacity: 0.07,
              shadowRadius: 20,
              shadowOffset: { width: 0, height: 8 },
              elevation: 4,
            }}
          >
            <Field
              label="Work email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              placeholder="name@swk.properties"
              textContentType="username"
            />
            <Field
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              textContentType="password"
              onSubmitEditing={submit}
            />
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
            <Button
              label="Sign in to SWK Inside"
              loading={busy}
              disabled={!email || !password || (needsCode && code.replace(/\s/g, '').length < 6)}
              onPress={submit}
              style={{ borderRadius: 18 }}
            />
            <Txt variant="small" style={{ textAlign: 'center' }}>
              Use the same corporate email and password as SWK OS.
            </Txt>
          </View>

          <Pressable
            accessibilityRole="link"
            hitSlop={12}
            onPress={() => void Linking.openURL(`${getActiveApiBaseUrl()}/privacy`).catch(() => {})}
            style={{ alignSelf: 'center', paddingVertical: space.sm, marginBottom: insets.bottom }}
          >
            <Txt variant="small" color={t.textMuted} style={{ textDecorationLine: 'underline' }}>
              Privacy policy · SWK Properties L.L.C.
            </Txt>
          </Pressable>
        </ScrollView>
      </LinearGradient>
    </KeyboardAvoidingView>
  );
}
