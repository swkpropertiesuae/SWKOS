import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Icon } from '@/components/icon';
import { Button, Chip, Row, Segmented, success, Txt, warn } from '@/components/ui';
import { needsTwoStep, useAuth } from '@/lib/auth';
import {
  COMPANY,
  getActiveApiBaseUrl,
} from '@/lib/config';
import { Brand, fontFor, space, useTheme } from '@/lib/theme';

type AuthMode = 'signin' | 'request';

export default function SignIn() {
  const t = useTheme();
  const isDark = t.scheme === 'dark';
  const { signIn, signInWithBiometrics, biometricLabel, biometricEnabled } = useAuth();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shown once the server says this account has two-step verification turned on.
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [demo, setDemo] = useState<{ email: string; password: string } | null>(null);

  // The demo workspace is offered only while the server has it switched on.
  useEffect(() => {
    fetch(`${getActiveApiBaseUrl()}/api/demo/status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.enabled && setDemo({ email: d.email, password: d.password }))
      .catch(() => {});
  }, []);

  // Seat request handoff to SWK Properties executive management
  const [reqName, setReqName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqRole, setReqRole] = useState('Property Advisor');

  // Keep the auth card in view above the keyboard while typing.
  const scrollRef = useRef<ComponentRef<typeof KeyboardScroll>>(null);
  const cardY = useRef(0);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const revealCard = () => {
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, cardY.current - space.lg), animated: true }), 250);
  };

  const submit = async () => {
    const quick = needsCode && !password && biometricEnabled; // the code finishes a fingerprint or face sign-in
    if (!quick && (!email.trim() || !password)) {
      setError('Enter your work email and password.');
      warn();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (quick) await signInWithBiometrics(code);
      else await signIn(email, password, remember, needsCode ? code : undefined);
      success();
    } catch (err) {
      if (needsTwoStep(err)) setNeedsCode(true);
      setError((err as Error).message);
      warn();
    } finally {
      setBusy(false);
    }
  };

  const bio = async () => {
    setError(null);
    try {
      await signInWithBiometrics();
    } catch (err) {
      if (needsTwoStep(err)) setNeedsCode(true);
      setError((err as Error).message);
    }
  };

  const openSeatRequest = () => {
    if (!reqName.trim() || !reqEmail.trim()) {
      setError('Enter your full name and work email to ask for an account.');
      warn();
      return;
    }
    setError(null);
    const subject = `SWK OS account for ${reqName.trim()} (${reqRole})`;
    const body = [
      'Dear SWK Properties Management,',
      '',
      'Please open an SWK OS account for me:',
      `Full Name: ${reqName.trim()}`,
      `Work Email: ${reqEmail.trim()}`,
      `Job: ${reqRole}`,
    ].join('\n');
    const url = `mailto:${COMPANY.supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    void Linking.openURL(url).catch(() => {});
    success();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flex: 1 }}>
        <KeyboardScroll
          ref={scrollRef}
          keyboardDismissMode="interactive"
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + 20, paddingBottom: insets.bottom + space.xl },
          ]}>
          <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
            <Image
              source={isDark ? require('@/../assets/brand/logo-on-dark.png') : require('@/../assets/brand/logo-on-light.png')}
              style={styles.logo}
              contentFit="contain"
              accessibilityLabel="SWK Properties"
            />
            <Txt variant="title">Welcome</Txt>
            <Txt tone="muted">Sign in to start your day.</Txt>
          </View>

          <View
            onLayout={(e) => {
              cardY.current = e.nativeEvent.layout.y;
            }}
            style={[
              styles.card,
              {
                backgroundColor: t.surface,
                borderColor: t.border,
              },
            ]}>
            <Segmented
              value={mode}
              onChange={(m) => {
                setMode(m);
                setError(null);
              }}
              options={[
                { value: 'signin', label: 'Sign in' },
                { value: 'request', label: 'Ask for an account' },
              ]}
            />

            {mode === 'signin' ? (
              <View style={{ gap: space.md, marginTop: space.lg }}>
                <View
                  style={[
                    styles.inputWrap,
                    {
                      backgroundColor: isDark ? '#0E283A' : '#F4F9FC',
                      borderColor: isDark ? '#2A4354' : '#DCEAF2',
                    },
                  ]}>
                  <Icon name="mail" size={17} color={t.textMuted} />
                  <TextInput
                    style={[styles.input, { color: t.text }]}
                    placeholder="name@swk.properties"
                    placeholderTextColor={t.textFaint}
                    autoCapitalize="none"
                    autoComplete="email"
                    keyboardType="email-address"
                    textContentType="username"
                    value={email}
                    onChangeText={setEmail}
                    onFocus={revealCard}
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                  />
                </View>

                <View
                  style={[
                    styles.inputWrap,
                    {
                      backgroundColor: isDark ? '#0E283A' : '#F4F9FC',
                      borderColor: isDark ? '#2A4354' : '#DCEAF2',
                    },
                  ]}>
                  <Icon name="lock" size={17} color={t.textMuted} />
                  <TextInput
                    ref={passwordRef}
                    onFocus={revealCard}
                    style={[styles.input, { color: t.text }]}
                    placeholder="Password"
                    placeholderTextColor={t.textFaint}
                    secureTextEntry={!showPw}
                    autoComplete="password"
                    textContentType="password"
                    value={password}
                    onChangeText={setPassword}
                    returnKeyType="go"
                    onSubmitEditing={submit}
                  />
                  <Pressable
                    onPress={() => setShowPw((v) => !v)}
                    hitSlop={10}
                    accessibilityLabel={showPw ? 'Hide password' : 'Show password'}>
                    <Icon name={showPw ? 'eyeOff' : 'eye'} size={18} color={t.textMuted} />
                  </Pressable>
                </View>

                {needsCode ? (
                  <View
                    style={[
                      styles.inputWrap,
                      {
                        backgroundColor: isDark ? '#0E283A' : '#F4F9FC',
                        borderColor: isDark ? '#2A4354' : '#DCEAF2',
                      },
                    ]}>
                    <Icon name="lock" size={17} color={t.textMuted} />
                    <TextInput
                      autoFocus
                      onFocus={revealCard}
                      style={[styles.input, { color: t.text }]}
                      placeholder="6-digit code from your authenticator app"
                      placeholderTextColor={t.textFaint}
                      accessibilityLabel="Two-step verification code"
                      keyboardType="number-pad"
                      autoComplete="one-time-code"
                      textContentType="oneTimeCode"
                      maxLength={7}
                      value={code}
                      onChangeText={setCode}
                      returnKeyType="go"
                      onSubmitEditing={submit}
                    />
                  </View>
                ) : null}

                {biometricLabel ? (
                  <View style={styles.rememberRow}>
                    <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
                      Quick sign-in with {biometricLabel}
                    </Txt>
                    <Switch
                      value={remember}
                      onValueChange={setRemember}
                      trackColor={{ false: t.border, true: Brand.teal }}
                      thumbColor="#ffffff"
                    />
                  </View>
                ) : null}

                {error ? (
                  <View
                    style={[styles.error, { backgroundColor: `${t.danger}16`, borderColor: `${t.danger}38` }]}
                    accessibilityLiveRegion="polite">
                    <Icon name="warning" size={15} color={t.danger} />
                    <Txt variant="caption" style={{ color: t.danger, flex: 1 }}>
                      {error}
                    </Txt>
                  </View>
                ) : null}

                <Button title="Sign in" icon="arrow" loading={busy} onPress={() => void submit()} />
                <Pressable accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'center' }} onPress={() => void Linking.openURL(`${getActiveApiBaseUrl()}/accept-invite`).catch(() => {})}>
                  <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>Forgot password?</Txt>
                </Pressable>

                {biometricEnabled && biometricLabel ? (
                  <Button
                    title={`Sign in with ${biometricLabel}`}
                    icon="faceid"
                    kind="secondary"
                    onPress={bio}
                  />
                ) : null}

                {demo ? <Button
                  title="Try the demo"
                  icon="globe"
                  kind="secondary"
                  onPress={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await signIn(demo.email, demo.password, false);
                      success();
                    } catch (err) {
                      setError((err as Error).message);
                      warn();
                    } finally {
                      setBusy(false);
                    }
                  }}
                /> : null}
              </View>
            ) : (
              <View style={{ gap: space.md, marginTop: space.lg }}>
                <View>
                  <Txt variant="title">Ask for an account</Txt>
                  <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                    The office opens your account and sends you the password.
                  </Txt>
                </View>

                <View
                  style={[
                    styles.inputWrap,
                    {
                      backgroundColor: isDark ? '#0E283A' : '#F4F9FC',
                      borderColor: isDark ? '#2A4354' : '#DCEAF2',
                    },
                  ]}>
                  <Icon name="me" size={17} color={t.textMuted} />
                  <TextInput
                    style={[styles.input, { color: t.text }]}
                    placeholder="Full name"
                    placeholderTextColor={t.textFaint}
                    value={reqName}
                    onChangeText={setReqName}
                    onFocus={revealCard}
                  />
                </View>

                <View
                  style={[
                    styles.inputWrap,
                    {
                      backgroundColor: isDark ? '#0E283A' : '#F4F9FC',
                      borderColor: isDark ? '#2A4354' : '#DCEAF2',
                    },
                  ]}>
                  <Icon name="mail" size={17} color={t.textMuted} />
                  <TextInput
                    style={[styles.input, { color: t.text }]}
                    placeholder="Work email (@swk.properties)"
                    placeholderTextColor={t.textFaint}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={reqEmail}
                    onChangeText={setReqEmail}
                    onFocus={revealCard}
                  />
                </View>

                <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                  {['Property Advisor', 'Off-Plan Specialist', 'Leasing Agent', 'Operations'].map((r) => (
                    <Chip key={r} label={r} selected={reqRole === r} onPress={() => setReqRole(r)} />
                  ))}
                </Row>

                {error ? (
                  <View
                    style={[styles.error, { backgroundColor: `${t.danger}16`, borderColor: `${t.danger}38` }]}
                    accessibilityLiveRegion="polite">
                    <Icon name="warning" size={15} color={t.danger} />
                    <Txt variant="caption" style={{ color: t.danger, flex: 1 }}>
                      {error}
                    </Txt>
                  </View>
                ) : null}

                <Button title="Send by email" icon="mail" onPress={openSeatRequest} />
              </View>
            )}
          </View>

          <View style={{ flex: 1, minHeight: 16 }} />

          <Pressable
            onPress={() =>
              void Linking.openURL(
                `https://wa.me/${COMPANY.whatsapp}?text=${encodeURIComponent('Hi, I need help signing in to the SWK OS app.')}`,
              ).catch(() => {})
            }>
            <Txt variant="caption" tone="muted" style={{ textAlign: 'center', marginTop: space.lg }}>
              Need help? WhatsApp {COMPANY.phone}
            </Txt>
          </Pressable>
          <Txt variant="caption" tone="faint" style={{ textAlign: 'center', marginTop: 4 }}>
            {COMPANY.legalName} · {COMPANY.licence}
          </Txt>
          <Pressable
            accessibilityRole="link"
            hitSlop={12}
            style={{ alignSelf: 'center', paddingVertical: space.sm }}
            onPress={() => void Linking.openURL(`${getActiveApiBaseUrl()}/privacy`).catch(() => {})}>
            <Txt variant="caption" tone="muted" style={{ textDecorationLine: 'underline' }}>
              Privacy policy
            </Txt>
          </Pressable>
        </KeyboardScroll>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: space.xl },
  logo: { width: 166, height: 48 },
  card: {
    marginTop: space.lg,
    borderRadius: 26,
    padding: space.xl,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#122535',
    shadowOpacity: 0.06,
    shadowRadius: 18,
      elevation: 4,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 54,
    borderRadius: 16,
    paddingHorizontal: space.lg,
    borderWidth: 1,
  },
  input: { flex: 1, fontFamily: fontFor(500), fontSize: 15, height: '100%' },
  rememberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2 },
  error: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    padding: space.md,
    borderRadius: 14,
    borderWidth: 1,
  },
});
