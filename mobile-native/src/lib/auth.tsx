import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { api, ApiError, hydratePreferredServerUrl, setAuthToken, setUnauthorizedHandler } from './api';
import { signInDevice } from './device';
import { secure } from './secure';
import { clearSavedNocs } from './noc-store';
import { clearApiCache } from './use-api';
import type { Capabilities, SessionUser } from './types';

const K_TOKEN = 'swk.token';
const K_USER = 'swk.user';
const K_CREDS = 'swk.creds'; // biometric-gated email+password, opt-in
const LOCK_AFTER_MS = 5 * 60 * 1000;
const K_CREDS_FLAG = 'swk.creds.flag'; // non-biometric marker so boot can check without a prompt

/** The server's answer when the password is right and only the authenticator code is missing or wrong. */
export const needsTwoStep = (err: unknown) => err instanceof Error && /two-step verification|authenticator/i.test(err.message);

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  user: SessionUser | null;
  capabilities: Capabilities | null;
  locked: boolean;
  biometricLabel: string | null; // "Face ID" / "Fingerprint" when available
  biometricEnabled: boolean;
  signIn: (email: string, password: string, rememberBiometric: boolean, totp?: string) => Promise<void>;
  signInWithBiometrics: (totp?: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  unlock: () => Promise<void>;
  setBiometricEnabled: (on: boolean, password?: string) => Promise<void>;
  confirmWithBiometrics: (reason: string) => Promise<boolean>;
  changePassword: (current: string, next: string) => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

async function biometricLabel(): Promise<string | null> {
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
  const [user, setUser] = useState<SessionUser | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [locked, setLocked] = useState(false);
  const [bioLabel, setBioLabel] = useState<string | null>(null);
  const [bioEnabled, setBioEnabled] = useState(false);
  const backgroundedAt = useRef<number | null>(null);

  const clearSession = useCallback(async () => {
    setAuthToken(null);
    clearApiCache();
    clearSavedNocs();
    await secure.del(K_TOKEN);
    await secure.del(K_USER);
    setUser(null);
    setCapabilities(null);
    setLocked(false);
    setStatus('signedOut');
  }, []);

  const loginRequest = useCallback(async (email: string, password: string, totp?: string) => {
    const code = totp?.replace(/\s/g, '');
    const res = await api<{ user: SessionUser; token?: string }>('/auth/login', { body: { email, password, ...(code ? { totp: code } : {}), ...(await signInDevice()) } });
    if (!res.token) throw new ApiError('Server does not support the mobile app yet. Update SWK OS.', 500);
    setAuthToken(res.token);
    await secure.set(K_TOKEN, res.token);
    const me = await api<{ user: SessionUser; capabilities: Capabilities }>('/auth/me');
    await secure.set(K_USER, JSON.stringify(me.user));
    setUser(me.user);
    setCapabilities(me.capabilities);
    setLocked(false);
    setStatus('signedIn');
  }, []);

  const signInWithBiometrics = useCallback(async (totp?: string) => {
    try {
      const raw = await secure.get(K_CREDS, true); // OS shows Face ID / fingerprint prompt
      if (!raw) return false;
      const { email, password } = JSON.parse(raw) as { email: string; password: string };
      await loginRequest(email, password, totp);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && !needsTwoStep(err)) {
        // Password changed on the web OS: forget the stale stored credentials.
        await secure.del(K_CREDS);
        await secure.del(K_CREDS_FLAG);
        setBioEnabled(false);
        throw new ApiError('Your password changed. Sign in again to re-enable quick sign-in.', 401);
      }
      if (err instanceof ApiError) throw err;
      return false; // user cancelled the biometric prompt
    }
  }, [loginRequest]);

  // Boot: restore session, fall back to biometric re-login when the 24h token expired.
  useEffect(() => {
    setUnauthorizedHandler(() => void clearSession());
    (async () => {
      await hydratePreferredServerUrl();
      const label = await biometricLabel();
      setBioLabel(label);
      const hasCreds = label ? (await secure.get(K_CREDS_FLAG)) === '1' : false;
      setBioEnabled(hasCreds);

      const token = await secure.get(K_TOKEN).catch(() => null);
      const cachedUser = await secure.get(K_USER).catch(() => null);
      if (token) {
        setAuthToken(token);
        try {
          const me = await api<{ authenticated: boolean; user: SessionUser | null; capabilities: Capabilities | null }>('/auth/me');
          if (me.authenticated && me.user) {
            setUser(me.user);
            setCapabilities(me.capabilities);
            if (hasCreds) setLocked(true);
            setStatus('signedIn');
            return;
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 0 && cachedUser) {
            // Offline: open with the cached profile; screens show cached data and retry.
            setUser(JSON.parse(cachedUser) as SessionUser);
            if (hasCreds) setLocked(true);
            setStatus('signedIn');
            return;
          }
        }
        setAuthToken(null);
        await secure.del(K_TOKEN);
      }
      if (hasCreds) {
        try {
          if (await signInWithBiometrics()) return;
        } catch {
          /* fall through to sign-in screen */
        }
      }
      setStatus('signedOut');
    })();
    return () => setUnauthorizedHandler(null);
  }, [clearSession, signInWithBiometrics]);

  // Re-lock after 5 minutes in the background when biometrics are on.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') backgroundedAt.current = Date.now();
      if (next === 'active' && backgroundedAt.current && bioEnabled && status === 'signedIn') {
        if (Date.now() - backgroundedAt.current > LOCK_AFTER_MS) setLocked(true);
        backgroundedAt.current = null;
      }
    });
    return () => sub.remove();
  }, [bioEnabled, status]);

  const confirmWithBiometrics = useCallback(
    async (reason: string) => {
      if (!bioLabel) return true; // no biometrics on device: the in-app confirm dialog is the gate
      const res = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Cancel' });
      return res.success;
    },
    [bioLabel],
  );

  const setBiometricEnabled = useCallback(
    async (on: boolean, password?: string) => {
      if (!on) {
        await secure.del(K_CREDS);
        await secure.del(K_CREDS_FLAG);
        setBioEnabled(false);
        return;
      }
      if (!user || !password) throw new Error('Password required');
      try {
        await api('/auth/login', { body: { email: user.email, password, ...(await signInDevice()) } }); // verify before storing
      } catch (err) {
        if (!needsTwoStep(err)) throw err; // the server asks for the code only after the password is right
      }
      await secure.set(K_CREDS, JSON.stringify({ email: user.email, password }), true);
      await secure.set(K_CREDS_FLAG, '1');
      setBioEnabled(true);
    },
    [user],
  );

  const changePassword = useCallback(
    async (current: string, next: string) => {
      const res = await api<{ ok: boolean; user: SessionUser; capabilities?: Capabilities }>('/auth/change-password', {
        body: { current, next },
      });
      if (res.user) {
        await secure.set(K_USER, JSON.stringify(res.user));
        setUser(res.user);
      }
      if (res.capabilities) {
        setCapabilities(res.capabilities);
      }
      if (bioEnabled && res.user?.email) {
        try {
          await secure.set(K_CREDS, JSON.stringify({ email: res.user.email.trim().toLowerCase(), password: next }), true);
        } catch {
          /* user declined biometric re-save; password change itself succeeded */
        }
      }
    },
    [bioEnabled],
  );

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      capabilities,
      locked,
      biometricLabel: bioLabel,
      biometricEnabled: bioEnabled,
      signIn: async (email, password, rememberBiometric, totp) => {
        await loginRequest(email.trim().toLowerCase(), password, totp);
        if (rememberBiometric && bioLabel) {
          try {
            await secure.set(K_CREDS, JSON.stringify({ email: email.trim().toLowerCase(), password }), true);
            await secure.set(K_CREDS_FLAG, '1');
            setBioEnabled(true);
          } catch {
            /* user declined the biometric prompt; plain sign-in still succeeded */
          }
        }
      },
      signInWithBiometrics,
      signOut: async () => {
        await api('/auth/logout', { body: {} }).catch(() => {});
        await clearSession();
      },
      unlock: async () => {
        const res = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock SWK OS' });
        if (res.success) setLocked(false);
      },
      setBiometricEnabled,
      confirmWithBiometrics,
      changePassword,
    }),
    [status, user, capabilities, locked, bioLabel, bioEnabled, loginRequest, signInWithBiometrics, clearSession, setBiometricEnabled, confirmWithBiometrics, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

const SUPERVISOR_ROLES = new Set(['OWNER', 'TEAM_MANAGER', 'OPERATIONS_MANAGER', 'HR_MANAGER', 'OFFICE_ADMIN', 'SALES_MANAGER']);
export const isSupervisor = (u: SessionUser | null) => !!u && SUPERVISOR_ROLES.has(u.role);
