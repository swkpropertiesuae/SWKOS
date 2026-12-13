import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Animated3dAppIcon } from '@/components/animated-3d-icon';
import { Icon } from '@/components/icon';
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
import { Brand, radius, space, useTheme } from '@/lib/theme';

type AuthMode = 'signin' | 'request';

export default function SignIn() {
  const t = useTheme();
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
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + space.xl }]}
          keyboardShouldPersistTaps="handled">
          {/* Corporate Midnight Navy Architectural Hero Strip */}
          <View style={[styles.heroBand, { paddingTop: insets.top + 20, backgroundColor: Brand.navy }]}>
            <View style={styles.heroAccentLine} />
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Image
                source={require('@/../assets/brand/logo-on-dark.png')}
                style={styles.logo}
                contentFit="contain"
                accessibilityLabel="SWK Properties"
              />
              <View style={styles.ornPill}>
                <View style={styles.liveDot} />
                <Text style={styles.ornPillText}>ORN 51517</Text>
              </View>
            </Row>

            <Row style={{ marginTop: space.lg, alignItems: 'center', gap: space.md }}>
              <Animated3dAppIcon size={64} />
              <View style={{ flex: 1 }}>
                <Text style={styles.heroEyebrow}>SWK PROPERTIES INSTITUTIONAL OS</Text>
                <Text style={styles.heroHeadline}>Dubai Real Estate,{'\n'}engineered for command.</Text>
              </View>
            </Row>
            <Text style={styles.heroSub}>
              Al Saqr Business Tower · 12-stage brokerage board, team chat, native calls &amp; executive approvals.
            </Text>
          </View>

          <View style={{ paddingHorizontal: space.xl, marginTop: -22 }}>
            {/* Precision Executive Access Vault Card */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: t.surface,
                  borderColor: t.border,
                },
              ]}>
              {/* Pill Mode Switcher */}
              <View
                style={[
                  styles.switcher,
                  {
                    backgroundColor: t.surfaceAlt,
                    borderColor: t.border,
                  },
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
                      style={[
                        styles.switchBtn,
                        active && { backgroundColor: t.primary },
                      ]}>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.switchText,
                          { color: active ? t.primaryText : t.textMuted },
                        ]}>
                        {tab.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {mode === 'signin' ? (
                <View style={{ gap: space.md, marginTop: space.lg }}>
                  <View>
                    <Txt variant="title">Sign in to SWK OS</Txt>
                    <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                      Use your corporate SWK Properties work credentials.
                    </Txt>
                  </View>

                  <View style={[styles.inputWrap, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                    <Icon name="mail" size={17} color={t.brand} />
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
                      returnKeyType="next"
                    />
                  </View>

                  <View style={[styles.inputWrap, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                    <Icon name="lock" size={17} color={t.brand} />
                    <TextInput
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
                      <Switch value={remember} onValueChange={setRemember} trackColor={{ true: t.primary }} />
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

                  <Button title="Open SWK OS" icon="arrow" kind="primary" loading={busy} onPress={submit} />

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
                    <Txt variant="title">Request a staff seat</Txt>
                    <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                      Seats are provisioned directly by SWK Properties Executive Management.
                    </Txt>
                  </View>

                  <View style={[styles.inputWrap, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                    <Icon name="me" size={17} color={t.brand} />
                    <TextInput
                      style={[styles.input, { color: t.text }]}
                      placeholder="Full Name *"
                      placeholderTextColor={t.textFaint}
                      value={reqName}
                      onChangeText={setReqName}
                    />
                  </View>

                  <View style={[styles.inputWrap, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                    <Icon name="mail" size={17} color={t.brand} />
                    <TextInput
                      style={[styles.input, { color: t.text }]}
                      placeholder="Work Email (@swk.properties) *"
                      placeholderTextColor={t.textFaint}
                      autoCapitalize="none"
                      keyboardType="email-address"
                      value={reqEmail}
                      onChangeText={setReqEmail}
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
                              backgroundColor: active ? t.primary : t.surfaceAlt,
                              borderColor: active ? t.primary : t.border,
                            },
                          ]}>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: active ? t.primaryText : t.textMuted }}>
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

                  <Button title="Email Seat Request to Management" icon="mail" kind="primary" onPress={openSeatRequest} />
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
                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '600', color: t.textMuted, flexShrink: 1 }}>
                  Server: {serverUrl.replace(/^https?:\/\//, '')} · {showServerPanel ? 'Hide' : 'Switch'}
                </Text>
              </Pressable>

              {showServerPanel ? (
                <View
                  style={{
                    width: '100%',
                    marginTop: space.sm,
                    padding: space.md,
                    borderRadius: radius.lg,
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
                          <Text style={{ fontSize: 11, fontWeight: '600', color: active ? t.primaryText : t.textMuted }}>
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </Row>
                  <View style={[styles.inputWrap, { height: 42, backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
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
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  heroBand: {
    paddingHorizontal: space.xl,
    paddingBottom: 44,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
  },
  heroAccentLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: Brand.gold,
  },
  logo: { width: 184, maxWidth: '58%', height: 88 },
  ornPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(20, 66, 114, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(158, 197, 230, 0.35)',
  },
  ornPillText: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.7, color: '#dcebfb' },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    color: '#9ec5e6',
  },
  heroHeadline: {
    marginTop: 6,
    fontSize: 27,
    lineHeight: 33,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: '#ffffff',
  },
  heroSub: {
    marginTop: 6,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#b8d8f4',
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#10b981' },
  card: {
    borderRadius: 22,
    padding: space.xl,
    borderWidth: 1,
    shadowColor: '#061428',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 6,
  },
  switcher: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 4,
    borderWidth: 1,
  },
  switchBtn: {
    flex: 1,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchText: { fontSize: 13, fontWeight: '700' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 15, height: '100%' },
  rememberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2 },
  error: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  rolePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
