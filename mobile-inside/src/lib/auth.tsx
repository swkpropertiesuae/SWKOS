import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { api, ApiError, setAuthToken, setMustChangePasswordHandler, setUnauthorizedHandler } from './api';
import { signInDevice } from './device';
import { startLive, stopLive } from './live';
import { unregisterPush } from './push';
import { SwkLive } from '../../modules/swk-live';
import { secure } from './secure';
import { clearApiCache } from './use-api';
import type { Bootstrap } from './types';

const K_TOKEN = 'swk.inside.token';
const K_BIO = 'swk.inside.biometric';
const LOCK_AFTER_MS = 5 * 60 * 1000;

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  boot: Bootstrap | null;
  locked: boolean;
  mustChangePassword: boolean;
  biometricLabel: string | null;
  biometricEnabled: boolean;
  signIn: (email: string, password: string, totp?: string) => Promise<void>;
  signOut: () => Promise<void>;
  unlock: () => Promise<void>;
  refreshBoot: () => Promise<void>;
  setBiometricEnabled: (on: boolean) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

async function detectBiometric(): Promise<string | null> {
  try {
    if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return null;
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) return 'Face ID';
    if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) return 'Fingerprint';
    return 'Biometrics';
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [locked, setLocked] = useState(false);
  const [mustChangePassword, setMustChange] = useState(false);
  const [bioLabel, setBioLabel] = useState<string | null>(null);
  const [bioEnabled, setBioEnabled] = useState(false);
  const backgroundedAt = useRef<number | null>(null);

  const clear = useCallback(async () => {
    stopLive();
    SwkLive.stop(); // session over: the background connection and its notifications stop too
    setAuthToken(null);
    clearApiCache();
    await secure.del(K_TOKEN);
    setBoot(null);
    setLocked(false);
    setMustChange(false);
    setStatus('signedOut');
  }, []);

  const loadBoot = useCallback(async () => {
    try {
      const b = await api<Bootstrap>('/api/inside/bootstrap');
      setBoot(b);
      setMustChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && /temporary password/i.test(e.message)) {
        setMustChange(true);
        return;
      }
      throw e;
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void clear());
    setMustChangePasswordHandler(() => setMustChange(true));
    (async () => {
      setBioLabel(await detectBiometric());
      setBioEnabled((await secure.get(K_BIO)) === '1');
      const token = await secure.get(K_TOKEN).catch(() => null);
      if (!token) {
        setStatus('signedOut');
        return;
      }
      setAuthToken(token);
      try {
        await loadBoot();
        setStatus('signedIn');
        if ((await secure.get(K_BIO)) === '1') setLocked(true);
        startLive();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await clear();
        else setStatus('signedIn'); // offline: keep the session, screens show their own errors
      }
    })();
    return () => {
      setUnauthorizedHandler(null);
      setMustChangePasswordHandler(null);
    };
  }, [clear, loadBoot]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') backgroundedAt.current = Date.now();
      if (s === 'active' && backgroundedAt.current && bioEnabled && status === 'signedIn') {
        if (Date.now() - backgroundedAt.current > LOCK_AFTER_MS) setLocked(true);
        backgroundedAt.current = null;
      }
    });
    return () => sub.remove();
  }, [bioEnabled, status]);

  const signIn = useCallback(
    async (email: string, password: string, totp?: string) => {
      const code = totp?.replace(/\s/g, '');
      const res = await api<{ token?: string }>('/api/v1/auth/login', { body: { email: email.trim(), password, ...(code ? { totp: code } : {}), ...(await signInDevice()) } });
      if (!res.token) throw new ApiError('This server does not support SWK Inside yet.', 500);
      setAuthToken(res.token);
      await secure.set(K_TOKEN, res.token);
      await loadBoot();
      setStatus('signedIn');
      startLive();
    },
    [loadBoot],
  );

  const signOut = useCallback(async () => {
    await unregisterPush();
    try {
      await api('/api/v1/auth/logout', { method: 'POST', body: {} });
    } catch {
      /* best effort */
    }
    await clear();
  }, [clear]);

  const unlock = useCallback(async () => {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock SWK Inside', fallbackLabel: 'Use passcode' });
    if (r.success) setLocked(false);
  }, []);

  const setBiometricEnabled = useCallback(async (on: boolean) => {
    if (on) {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Turn on app lock' });
      if (!r.success) return;
      await secure.set(K_BIO, '1');
    } else {
      await secure.del(K_BIO);
    }
    setBioEnabled(on);
  }, []);

  const changePassword = useCallback(
    async (current: string, next: string) => {
      await api('/api/v1/auth/change-password', { body: { current, next } });
      await loadBoot();
    },
    [loadBoot],
  );

  const value = useMemo<AuthState>(
    () => ({
      status,
      boot,
      locked,
      mustChangePassword,
      biometricLabel: bioLabel,
      biometricEnabled: bioEnabled,
      signIn,
      signOut,
      unlock,
      refreshBoot: loadBoot,
      setBiometricEnabled,
      changePassword,
    }),
    [status, boot, locked, mustChangePassword, bioLabel, bioEnabled, signIn, signOut, unlock, loadBoot, setBiometricEnabled, changePassword],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
