import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Icon } from '@/components/icon';
import { SirenActionCapsule } from '@/components/siren-ui';
import { Button, Row, success, Txt, warn } from '@/components/ui';
import { needsTwoStep, useAuth } from '@/lib/auth';
import {
  COMPANY,
  getActiveApiBaseUrl,
} from '@/lib/config';
import { Brand, fontFor, radius, space, useTheme } from '@/lib/theme';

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
      setError('Enter your full name and work email to request a seat.');
      warn();
      return;
    }
    setError(null);
    const subject = `SWK OS Seat Request — ${reqName.trim()} (${reqRole})`;
    const body = [
      'Dear SWK Properties Management,',
      '',
      'Please provision an SWK Properties OS staff seat with the details below:',
      `Full Name: ${reqName.trim()}`,
      `Work Email: ${reqEmail.trim()}`,
      `Requested Role: ${reqRole}`,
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
          {/* Frosted Sapphire-Mist Top Banner */}
          <LinearGradient
            colors={isDark ? ['#0F2F44', '#0A1C34', '#122535'] : [Brand.mistStart, Brand.mistMid, Brand.mistEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[
              styles.heroBanner,
              { borderColor: isDark ? '#2A4354' : '#FFFFFF' },
            ]}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Image
                source={
                  isDark
                    ? require('@/../assets/brand/logo-on-dark.png')
                    : require('@/../assets/brand/logo-on-light.png')
                }
                style={styles.logo}
                contentFit="contain"
                accessibilityLabel="SWK Properties"
              />
              <View
                style={[
                  styles.livePill,
                  {
                    backgroundColor: isDark ? '#123247' : '#FFFFFF',
                    borderColor: isDark ? '#24506E' : '#D4E8F4',
                  },
                ]}>
                <View style={[styles.liveDot, { backgroundColor: Brand.teal }]} />
                <Text style={[styles.livePillText, { color: isDark ? '#F0F6F9' : Brand.navy }]}>ORN 51517</Text>
              </View>
            </Row>

            <View style={{ marginTop: space.md }}>
              <Txt variant="label" style={{ color: isDark ? Brand.goldGleam : Brand.teal }}>
                SWK Properties Institutional OS
              </Txt>
              <Txt variant="display" style={{ marginTop: 4, color: t.text, fontSize: 30, lineHeight: 36 }}>
                Dubai real estate,{'\n'}engineered for command.
              </Txt>
              <Txt variant="caption" tone="muted" style={{ marginTop: 6 }}>
                Al Saqr Business Tower · 12-stage brokerage pipeline, document studio &amp; executive governance.
              </Txt>
            </View>
          </LinearGradient>

          {/* Elevated Tactile Auth Card */}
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
            {/* Frosted Pill Mode Switcher */}
            <View
              style={[
                styles.switcher,
                { backgroundColor: isDark ? '#0D1E35' : '#ECF3F8' },
              ]}>
              {(
                [
                  { id: 'signin', label: 'Staff Sign In' },
                  { id: 'request', label: 'Register / Seat' },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => {
                      setMode(tab.id);
                      setError(null);
                    }}
                    style={{ flex: 1 }}>
                    {active ? (
                      <LinearGradient
                        colors={[Brand.emeraldBright, Brand.teal]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.switchBtnActive}>
                        <Text style={[styles.switchText, { color: '#FFFFFF' }]}>{tab.label}</Text>
                      </LinearGradient>
                    ) : (
                      <View style={styles.switchBtn}>
                        <Text style={[styles.switchText, { color: t.textMuted }]}>{tab.label}</Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>

            {mode === 'signin' ? (
              <View style={{ gap: space.md, marginTop: space.lg }}>
                <View>
                  <Txt variant="title">Welcome back</Txt>
                  <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                    Sign in with your `@swk.properties` work account.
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

                <SirenActionCapsule label="Open SWK OS" icon="arrow" loading={busy} onPress={submit} />

                {biometricEnabled && biometricLabel ? (
                  <Button
                    title={`Sign in with ${biometricLabel}`}
                    icon="faceid"
                    kind="secondary"
                    onPress={bio}
                  />
                ) : null}

                {demo ? <Button
                  title="Explore Demo Workspace"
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
                  <Txt variant="title">Register for a staff seat</Txt>
                  <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                    Seats are provisioned directly by SWK Properties Executive Management.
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
                    placeholder="Full Name *"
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
                    placeholder="Work Email (@swk.properties) *"
                    placeholderTextColor={t.textFaint}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={reqEmail}
                    onChangeText={setReqEmail}
                    onFocus={revealCard}
                  />
                </View>

                <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                  {['Property Advisor', 'Off-Plan Specialist', 'Leasing Agent', 'Operations'].map((r) => {
                    const active = reqRole === r;
                    return (
                      <Pressable
                        key={r}
                        onPress={() => setReqRole(r)}
                        style={[
                          styles.rolePill,
                          {
                            backgroundColor: active ? Brand.teal : isDark ? '#102B3D' : '#EEF5FA',
                            borderColor: active ? Brand.teal : isDark ? '#2A4354' : '#D5E6F0',
                          },
                        ]}>
                        <Text
                          style={{
                            fontFamily: fontFor(600),
                            fontSize: 12,
                            color: active ? '#FFFFFF' : isDark ? '#C4DAE8' : '#374751',
                          }}>
                          {r}
                        </Text>
                      </Pressable>
                    );
                  })}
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

                <SirenActionCapsule label="Email Seat Request" icon="mail" onPress={openSeatRequest} />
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
              Trouble signing in? WhatsApp Dubai HQ · {COMPANY.phone}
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
  heroBanner: {
    borderRadius: 26,
    borderWidth: 1.5,
    padding: 18,
    shadowColor: '#2F5F8F',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  logo: { width: 166, height: 48 },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  livePillText: { fontFamily: fontFor(700), fontSize: 11, letterSpacing: 0.3 },
  card: {
    marginTop: space.lg,
    borderRadius: 26,
    padding: space.xl,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#122535',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  switcher: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
  },
  switchBtn: {
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchBtnActive: {
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2F5F8F',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  switchText: { fontFamily: fontFor(700), fontSize: 13 },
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
  rolePill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
