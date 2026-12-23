import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Animated3dAppIcon } from '@/components/animated-3d-icon';
import { Icon } from '@/components/icon';
import { Button, success, warn } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { Brand, radius, space } from '@/lib/theme';

/**
 * Full-screen mandatory temporary password reset screen for mobile staff.
 * Shown immediately after signing in with a temporary password
 * until the staff member saves their own strong personal password.
 */
export function ForcePasswordResetScreen() {
  const { user, changePassword, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCur, setShowCur] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasLen = nextPw.length >= 10;
  const hasUpper = /[A-Z]/.test(nextPw);
  const hasLower = /[a-z]/.test(nextPw);
  const hasNumOrSym = /\d|[^a-zA-Z0-9]/.test(nextPw);
  const matches = nextPw.length > 0 && nextPw === confirmPw;
  const strong = hasLen && hasUpper && hasLower && hasNumOrSym;

  const submit = async () => {
    if (!current) {
      setError('Enter your current temporary password.');
      warn();
      return;
    }
    if (!strong) {
      setError('Use at least 10 characters with uppercase, lowercase, and a number or symbol.');
      warn();
      return;
    }
    if (nextPw !== confirmPw) {
      setError('The new passwords do not match.');
      warn();
      return;
    }
    if (nextPw === current) {
      setError('Choose a personal password different from your temporary password.');
      warn();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, nextPw);
      success();
    } catch (err) {
      setError((err as Error).message || 'Could not update password');
      warn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <LinearGradient colors={['#050E1B', '#0A1E34', '#1C86BF']} style={StyleSheet.absoluteFill}>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>
        <KeyboardScroll
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 32 },
          ]}
          accessibilityViewIsModal
          importantForAccessibility="yes">
          <View style={styles.header}>
            <Animated3dAppIcon size={84} />
            <Text style={styles.eyebrow}>SECURITY · FIRST-TIME PASSWORD RESET</Text>
            <Text style={styles.title}>Choose Your Own Password</Text>
            <Text style={styles.subtitle}>
              Welcome{user?.name ? `, ${user.name.split(' ')[0]}` : ''}. Your account ({user?.email}) has a temporary password. Set your own below to unlock SWK OS.
            </Text>
          </View>

          <View style={styles.card}>
            {error ? (
              <View style={styles.errBox}>
                <Text style={styles.errText}>{error}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>CURRENT TEMPORARY PASSWORD</Text>
            <View style={styles.inputRow}>
              <TextInput
                value={current}
                onChangeText={setCurrent}
                placeholder="Temporary password"
                placeholderTextColor="#819AAB"
                secureTextEntry={!showCur}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
              <Pressable onPress={() => setShowCur((v) => !v)} hitSlop={10} style={styles.eyeBtn}>
                <Icon name={showCur ? 'eyeOff' : 'eye'} size={18} color="#BFE4F9" />
              </Pressable>
            </View>

            <Text style={[styles.label, { marginTop: space.md }]}>NEW PERSONAL PASSWORD</Text>
            <View style={styles.inputRow}>
              <TextInput
                value={nextPw}
                onChangeText={setNextPw}
                placeholder="Min 10 chars, upper, lower & number/symbol"
                placeholderTextColor="#819AAB"
                secureTextEntry={!showNext}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
              <Pressable onPress={() => setShowNext((v) => !v)} hitSlop={10} style={styles.eyeBtn}>
                <Icon name={showNext ? 'eyeOff' : 'eye'} size={18} color="#BFE4F9" />
              </Pressable>
            </View>

            <Text style={[styles.label, { marginTop: space.md }]}>CONFIRM NEW PASSWORD</Text>
            <View style={styles.inputRow}>
              <TextInput
                value={confirmPw}
                onChangeText={setConfirmPw}
                placeholder="Re-enter your new personal password"
                placeholderTextColor="#819AAB"
                secureTextEntry={!showNext}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
            </View>

            <View style={styles.checks}>
              {[
                { ok: hasLen, label: '10+ characters' },
                { ok: hasUpper && hasLower, label: 'Upper & lower case' },
                { ok: hasNumOrSym, label: 'Number or symbol' },
                { ok: matches, label: 'Passwords match' },
              ].map((c) => (
                <View key={c.label} style={[styles.chip, c.ok ? styles.chipOk : null]}>
                  <Text style={[styles.chipText, c.ok ? styles.chipTextOk : null]}>
                    {c.ok ? '✓ ' : '· '}
                    {c.label}
                  </Text>
                </View>
              ))}
            </View>

            <Button
              title={busy ? 'Saving password…' : 'Save Personal Password & Unlock'}
              kind="gold"
              loading={busy}
              onPress={() => void submit()}
              style={{ marginTop: space.lg }}
            />

            <Button
              title="Sign out"
              kind="ghost"
              color="#BFE4F9"
              onPress={() => void signOut()}
              style={{ marginTop: space.xs }}
            />
          </View>
        </KeyboardScroll>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.xl,
  },
  header: {
    alignItems: 'center',
    marginBottom: space.xl,
  },
  eyebrow: {
    marginTop: space.lg,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.6,
    color: '#7EB6DC',
    textAlign: 'center',
  },
  title: {
    marginTop: 6,
    fontSize: 25,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#C7E5F7',
    textAlign: 'center',
    maxWidth: 340,
  },
  card: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(152, 199, 230, 0.24)',
    backgroundColor: 'rgba(7, 22, 40, 0.88)',
    padding: space.xl,
  },
  errBox: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.4)',
    backgroundColor: 'rgba(185, 28, 28, 0.24)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: space.md,
  },
  errText: {
    color: '#FECACA',
    fontSize: 12.5,
    fontWeight: '600',
  },
  label: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: '#BFE4F9',
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(152, 199, 230, 0.25)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 12,
    height: 46,
  },
  input: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '600',
  },
  eyeBtn: {
    paddingLeft: 8,
  },
  checks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: space.md,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(191, 228, 249, 0.22)',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipOk: {
    borderColor: 'rgba(52, 211, 153, 0.5)',
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#9AB6C8',
  },
  chipTextOk: {
    color: '#6EE7B7',
  },
});

void Brand;
