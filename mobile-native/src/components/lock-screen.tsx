import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { Animated3dAppIcon } from '@/components/animated-3d-icon';
import { useAuth } from '@/lib/auth';
import { space } from '@/lib/theme';
import { Button, Txt } from './ui';

export function LockScreen() {
  const { unlock, signOut, biometricLabel, user } = useAuth();

  useEffect(() => {
    void unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <LinearGradient colors={['#050E1B', '#0B1E2E', '#215879']} style={StyleSheet.absoluteFill}>
      <StatusBar style="light" />
      <View style={styles.wrap} accessibilityViewIsModal importantForAccessibility="yes">
        <Animated3dAppIcon size={108} />
        <Txt variant="title" tone="heroText" style={{ marginTop: space.xl }}>
          Welcome back{user ? `, ${user.name.split(' ')[0]}` : ''}
        </Txt>
        <Txt tone="heroMuted" style={{ marginTop: space.xs }}>
          SWK is locked to keep client data private.
        </Txt>
        <Button title={`Unlock with ${biometricLabel ?? 'passcode'}`} icon="faceid" kind="gold" onPress={() => void unlock()} style={{ marginTop: space.xxl, alignSelf: 'stretch' }} />
        <Button title="Sign out" kind="ghost" color="#9EC5E6" onPress={() => void signOut()} style={{ marginTop: space.sm }} />
      </View>
    </LinearGradient>
  );
}

/**
 * Hides client data from the OS app switcher snapshot and from shoulder-surfers while the
 * app is inactive or backgrounded.
 */
export function PrivacyCover() {
  const [hidden, setHidden] = useState(AppState.currentState !== 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => setHidden(next !== 'active'));
    return () => sub.remove();
  }, []);
  if (!hidden) return null;
  return (
    <LinearGradient colors={['#050E1B', '#0B1E2E', '#215879']} style={[StyleSheet.absoluteFill, styles.wrap]} pointerEvents="none">
      <Animated3dAppIcon size={96} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
});
