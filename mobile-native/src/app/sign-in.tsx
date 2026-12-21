import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { SirenActionCapsule } from '@/components/siren-ui';
import { Button, Row, success, Txt, warn } from '@/components/ui';
import { pingServerUrl, setPreferredServerUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  COMPANY,
  getActiveApiBaseUrl,
  LIVE_API_BASE_URL,
  VERCEL_API_URL,
  subscribeApiBaseUrl,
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

  // Server endpoint switcher (defaults to os.swk.properties; automatic failover to os.swkpropertiesuae.com)
  const [serverUrl, setServerUrl] = useState(() => getActiveApiBaseUrl());
  const [showServerPanel, setShowServerPanel] = useState(false);
  const [customServerInput, setCustomServerInput] = useState(() => getActiveApiBaseUrl());
  const [pingStatus, setPingStatus] = useState<{ ok: boolean; detail: string } | null>(null);
  const [pingBusy, setPingBusy] = useState(false);

  useEffect(() => {
    return subscribeApiBaseUrl((next) => {
      setServerUrl(next);
      setCustomServerInput(next);
    });
  }, []);

  const applyServer = async (target: string) => {
    setPingBusy(true);
    setPingStatus(null);
    setError(null);
    try {
      const clean = await setPreferredServerUrl(target);
      setServerUrl(clean);
      setCustomServerInput(clean);
      const res = await pingServerUrl(clean);
      setPingStatus({ ok: res.ok, detail: res.detail });
      if (res.ok) success();
      else warn();
    } catch (err) {
      setPingStatus({ ok: false, detail: (err as Error).message });
      warn();
    } finally {
      setPingBusy(false);
    }
  };

  // Seat request handoff to SWK Properties executive management
  const [reqName, setReqName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqRole, setReqRole] = useState('Property Advisor');

  // Keep the auth card in view above the keyboard while typing.
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const cardY = useRef(0);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const revealCard = () => {
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, cardY.current - space.lg), animated: true }), 250);
  };

  const submit = async () => {
    if (!email.trim() || !password) {
      setError('Enter your work email and password.');
      warn();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password, remember);
      success();
    } catch (err) {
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
    const url = `mailto:shabib@swk.properties,haseeb@swk.properties?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    void Linking.openURL(url).catch(() => {});
    success();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          keyboardDismissMode="interactive"
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + 20, paddingBottom: insets.bottom + space.xl },
          ]}
          keyboardShouldPersistTaps="handled">
          {/* Frosted Sapphire-Mist Top Banner */}
          <LinearGradient
            colors={isDark ? ['#0F2744', '#0A1C34', '#061428'] : [Brand.mistStart, Brand.mistMid, Brand.mistEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[
              styles.heroBanner,
              { borderColor: isDark ? '#1E3A5F' : '#FFFFFF' },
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
                    backgroundColor: isDark ? '#122947' : '#FFFFFF',
                    borderColor: isDark ? '#24456E' : '#D4E4F4',
                  },
                ]}>
                <View style={[styles.liveDot, { backgroundColor: Brand.teal }]} />
                <Text style={[styles.livePillText, { color: isDark ? '#F1F5F9' : Brand.navy }]}>ORN 51517</Text>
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
                { backgroundColor: isDark ? '#0D1E35' : '#ECF2F8' },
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
                      backgroundColor: isDark ? '#0E213A' : '#F4F8FC',
                      borderColor: isDark ? '#1E3A5F' : '#DCE6F2',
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
                      backgroundColor: isDark ? '#0E213A' : '#F4F8FC',
                      borderColor: isDark ? '#1E3A5F' : '#DCE6F2',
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

                <Button
                  title="Explore Demo Workspace"
                  icon="globe"
                  kind="secondary"
                  onPress={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await signIn('demo@swkpropertiesuae.com', 'Demo@SWK2026', false);
                      success();
                    } catch (err) {
                      setError((err as Error).message);
                      warn();
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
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
                      backgroundColor: isDark ? '#0E213A' : '#F4F8FC',
                      borderColor: isDark ? '#1E3A5F' : '#DCE6F2',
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
                      backgroundColor: isDark ? '#0E213A' : '#F4F8FC',
                      borderColor: isDark ? '#1E3A5F' : '#DCE6F2',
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
                            backgroundColor: active ? Brand.teal : isDark ? '#10233D' : '#EEF4FA',
                            borderColor: active ? Brand.teal : isDark ? '#1E3A5F' : '#D5E2F0',
                          },
                        ]}>
                        <Text
                          style={{
                            fontFamily: fontFor(600),
                            fontSize: 12,
                            color: active ? '#FFFFFF' : isDark ? '#CBD5E1' : '#334155',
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

          <View style={{ marginTop: space.lg, alignItems: 'center' }}>
            <Pressable
              onPress={() => setShowServerPanel((v) => !v)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                maxWidth: '100%',
                gap: 6,
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: radius.pill,
                backgroundColor: t.surface,
                borderWidth: 1,
                borderColor: t.border,
              }}>
              <View style={[styles.liveDot, { backgroundColor: pingStatus && !pingStatus.ok ? t.danger : t.success }]} />
              <Text numberOfLines={1} style={{ fontSize: 11, fontFamily: fontFor(600), color: t.textMuted, flexShrink: 1 }}>
                Server: {serverUrl.replace(/^https?:\/\//, '')} · {showServerPanel ? 'Hide' : 'Switch'}
              </Text>
            </Pressable>

            {showServerPanel ? (
              <View
                style={{
                  width: '100%',
                  marginTop: space.sm,
                  padding: space.md,
                  borderRadius: 20,
                  backgroundColor: t.surface,
                  borderWidth: 1,
                  borderColor: t.border,
                  gap: space.sm,
                }}>
                <Txt variant="label" tone="muted">
                  SWK OS Server Endpoint
                </Txt>
                <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                  {[
                    { label: 'os.swk.properties (Default)', url: LIVE_API_BASE_URL },
                    { label: 'os.swkpropertiesuae.com', url: VERCEL_API_URL },
                  ].map((opt) => {
                    const active = serverUrl === opt.url;
                    return (
                      <Pressable
                        key={opt.url}
                        onPress={() => void applyServer(opt.url)}
                        style={[
                          styles.rolePill,
                          {
                            backgroundColor: active ? t.primary : t.surfaceAlt,
                            borderColor: active ? t.primary : t.border,
                          },
                        ]}>
                        <Text style={{ fontSize: 11, fontFamily: fontFor(600), color: active ? t.primaryText : t.textMuted }}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Row>
                <View
                  style={[
                    styles.inputWrap,
                    { height: 42, backgroundColor: t.surfaceAlt, borderColor: t.border },
                  ]}>
                  <Icon name="globe" size={15} color={t.textFaint} />
                  <TextInput
                    style={[styles.input, { fontSize: 13, color: t.text }]}
                    placeholder="https://os.swk.properties"
                    placeholderTextColor={t.textFaint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    value={customServerInput}
                    onChangeText={setCustomServerInput}
                  />
                </View>
                <Button
                  title={pingBusy ? 'Checking server…' : 'Save & Test Connection'}
                  icon="check"
                  kind="secondary"
                  loading={pingBusy}
                  onPress={() => void applyServer(customServerInput)}
                />
                {pingStatus ? (
                  <Txt variant="caption" style={{ color: pingStatus.ok ? t.success : t.danger, textAlign: 'center' }}>
                    {pingStatus.detail}
                  </Txt>
                ) : null}
              </View>
            ) : null}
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
            onPress={() => void Linking.openURL(`${serverUrl.replace(/\/$/, '')}/privacy`).catch(() => {})}>
            <Txt variant="caption" tone="muted" style={{ textDecorationLine: 'underline' }}>
              Privacy policy
            </Txt>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: space.xl },
  heroBanner: {
    borderRadius: 26,
    borderWidth: 1.5,
    padding: 18,
    shadowColor: '#144272',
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
    shadowColor: '#061428',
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
    shadowColor: '#144272',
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
