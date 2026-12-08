import { useSyncExternalStore } from 'react'
import { deriveDeviceIdFromJwk, getDevicePublicKeyJwk, sha256Hex, signProof, type EcP256Jwk } from './deviceKey'

export const LOCK_BACKGROUND_MS = 45_000
export const LOCK_IDLE_MS = 10 * 60 * 1000

const SESSION_KEY = 'swk.mobile.session'
const DEVICE_ID_KEY = 'swk.mobile.device_id'
const API_BASE_KEY = 'swk.api_base'
const LOCK_PIN_KEY = 'swk.lock.pin_hash'
const LOCK_FLAG_KEY = 'swk.lock.locked'
const PIN_FAIL_KEY = 'swk.lock.pin_fails'
const MAX_PIN_ATTEMPTS = 5
const DEFAULT_NATIVE_API_BASE = 'https://os.swk.properties'
const BUILD_TIME_API_BASE = String((import.meta as any)?.env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '')

// Module-private session & PIN state (NEVER exposed on window globals)
let mobileSessionToken: string | null = null
let mobileDeviceId: string | null = null
let cachedNativePinHash: string | null = null
let pinFailCount = 0

function isAllowedSwkHost(hostname: string): boolean {
  const h = hostname.toLowerCase()
  return (
    h === 'os.swk.properties' ||
    h === 'swk.properties' ||
    h.endsWith('.swk.properties') ||
    h === 'swkpropertiesuae.com' ||
    h.endsWith('.swkpropertiesuae.com')
  )
}

function validateApiBase(raw: string): string {
  const s = raw.trim().replace(/\/+$/, '')
  if (!s) return ''
  try {
    const u = new URL(s)
    if (u.username || u.password) return ''
    const host = u.hostname.toLowerCase()
    const normalized = `${u.origin}${u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, '')}`
    if (u.protocol === 'https:' && isAllowedSwkHost(host)) {
      return normalized
    }
    if (BUILD_TIME_API_BASE && u.protocol === 'https:' && normalized === BUILD_TIME_API_BASE) {
      return normalized
    }
    if (import.meta.env.DEV && (u.protocol === 'http:' || u.protocol === 'https:') && (host === 'localhost' || host === '127.0.0.1')) {
      return normalized
    }
  } catch {
    /* reject invalid URL */
  }
  return ''
}

function constantTimeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function randomSaltHex(bytes = 16): string {
  const arr = new Uint8Array(bytes)
  crypto.getRandomValues(arr)
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

function bytesToHex(buf: ArrayBuffer | Uint8Array): string {
  const arr = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('')
}

function readPinFailCount(): number {
  try {
    const n = Number(sessionStorage.getItem(PIN_FAIL_KEY) || '0')
    return Number.isFinite(n) && n >= 0 ? Math.max(pinFailCount, n) : pinFailCount
  } catch {
    return pinFailCount
  }
}

function writePinFailCount(n: number) {
  pinFailCount = n
  try {
    if (n <= 0) sessionStorage.removeItem(PIN_FAIL_KEY)
    else sessionStorage.setItem(PIN_FAIL_KEY, String(n))
  } catch {
    /* ignore */
  }
}

export type NativePlatform = 'android' | 'ios' | 'web'

export interface MobileLockSnapshot {
  locked: boolean
  reason: 'background' | 'idle' | 'manual' | null
  lockedAt: number | null
  armed: boolean
  biometricReady: boolean
  hasPin: boolean
  lastError: string | null
}

function cap(): any {
  return typeof window !== 'undefined' ? (window as any).Capacitor : undefined
}

function plugin(name: string): any {
  const c = cap()
  return c?.Plugins?.[name]
}

export function isNativeMobile(): boolean {
  try {
    return Boolean(cap()?.isNativePlatform?.())
  } catch {
    return false
  }
}

export function getNativePlatform(): NativePlatform {
  try {
    const p = String(cap()?.getPlatform?.() || '').toLowerCase()
    if (p === 'android' || p === 'ios') return p
  } catch {
    /* ignore */
  }
  return 'web'
}

export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return ''
  const injected = validateApiBase(String((window as any).__SWK_CONFIG__?.API_BASE || ''))
  if (injected) return injected
  try {
    const stored = validateApiBase(String(localStorage.getItem(API_BASE_KEY) || ''))
    if (stored) return stored
  } catch {
    /* ignore */
  }
  const envBase = validateApiBase(BUILD_TIME_API_BASE)
  if (envBase) return envBase
  if (isNativeMobile()) return DEFAULT_NATIVE_API_BASE
  return ''
}

export function resolveApiUrl(path: string): string {
  if (!path) return path
  if (/^https?:\/\//i.test(path)) return path
  const base = getApiBaseUrl()
  if (!base) return path
  if (path.startsWith('/')) return `${base}${path}`
  return `${base}/${path}`
}

export function getMobileSessionToken(): string | null {
  if (typeof window === 'undefined') return null
  return mobileSessionToken
}

export function getMobileDeviceId(): string | null {
  if (typeof window === 'undefined') return null
  if (mobileDeviceId) return mobileDeviceId
  try {
    const stored = localStorage.getItem(DEVICE_ID_KEY)
    return stored && stored.trim() ? stored.trim() : null
  } catch {
    return null
  }
}

const SENSITIVE_SECURE_KEYS = new Set(['session_token', 'lock_pin_hash'])

export async function secureSet(key: string, value: string): Promise<void> {
  const swk = plugin('SwkSecure')
  if (isNativeMobile() && swk && typeof swk.secureSet === 'function') {
    await swk.secureSet({ key, value })
    return
  }
  // Never downgrade sensitive credentials into plaintext localStorage on native builds or for session_token
  if (isNativeMobile() || key === 'session_token') {
    return
  }
  try {
    localStorage.setItem(`swk.secure.${key}`, value)
  } catch {
    /* ignore */
  }
}

export async function secureGet(key: string): Promise<string | null> {
  const swk = plugin('SwkSecure')
  if (isNativeMobile() && swk && typeof swk.secureGet === 'function') {
    try {
      const res = await swk.secureGet({ key })
      if (res && typeof res.value === 'string' && res.value.length > 0) return res.value
      return null
    } catch {
      if (SENSITIVE_SECURE_KEYS.has(key)) return null
    }
  }
  if (isNativeMobile() && SENSITIVE_SECURE_KEYS.has(key)) return null
  if (key === 'session_token') return null
  try {
    return localStorage.getItem(`swk.secure.${key}`)
  } catch {
    return null
  }
}

export async function secureRemove(key: string): Promise<void> {
  const swk = plugin('SwkSecure')
  if (isNativeMobile() && swk && typeof swk.secureRemove === 'function') {
    try {
      await swk.secureRemove({ key })
    } catch {
      /* ignore */
    }
  }
  try {
    localStorage.removeItem(`swk.secure.${key}`)
  } catch {
    /* ignore */
  }
}

export async function setMobileSession(token: string, deviceId?: string | null): Promise<void> {
  const clean = token.trim()
  mobileSessionToken = clean || null
  if (deviceId) mobileDeviceId = deviceId
  // Scrub any legacy global or plaintext localStorage session key
  if (typeof window !== 'undefined') {
    try {
      delete (window as any).__SWK_MOBILE_SESSION__
      delete (window as any).__SWK_MOBILE_DEVICE_ID__
      localStorage.removeItem(SESSION_KEY)
      if (deviceId) localStorage.setItem(DEVICE_ID_KEY, deviceId)
    } catch {
      /* ignore */
    }
  }
  if (isNativeMobile() && plugin('SwkSecure')?.secureSet) {
    try {
      await secureSet('session_token', clean)
      if (deviceId) await secureSet('device_id', deviceId)
    } catch {
      /* fail closed on native secure storage error — keep in-memory only */
    }
  }
}

export async function clearMobileSession(): Promise<void> {
  mobileSessionToken = null
  mobileDeviceId = null
  writePinFailCount(0)
  if (typeof window !== 'undefined') {
    delete (window as any).__SWK_MOBILE_SESSION__
    delete (window as any).__SWK_MOBILE_DEVICE_ID__
  }
  await secureRemove('session_token')
  try {
    localStorage.removeItem(SESSION_KEY)
    sessionStorage.removeItem(LOCK_FLAG_KEY)
  } catch {
    /* ignore */
  }
  setLockState({ locked: false, reason: null, lockedAt: null, lastError: null })
}

let hydratedOnce = false
export async function hydrateMobileSession(): Promise<void> {
  if (typeof window === 'undefined' || hydratedOnce) return
  hydratedOnce = true
  try {
    // Scrub any legacy plaintext session token left in localStorage from prior versions
    try { localStorage.removeItem(SESSION_KEY) } catch { /* ignore */ }
    if (isNativeMobile()) {
      const [tok, dev, pinHash] = await Promise.all([
        secureGet('session_token'),
        secureGet('device_id'),
        secureGet('lock_pin_hash'),
      ])
      if (tok) mobileSessionToken = tok
      if (dev) mobileDeviceId = dev
      if (pinHash) {
        cachedNativePinHash = pinHash
        try { localStorage.removeItem(LOCK_PIN_KEY) } catch { /* ignore */ }
      }
    }
    const bio = await biometricAvailable()
    const lockedFlag = sessionStorage.getItem(LOCK_FLAG_KEY) === '1'
    setLockState({
      biometricReady: bio,
      hasPin: hasLocalUnlockPin(),
      locked: lockedFlag && (isNativeMobile() || hasLocalUnlockPin()),
      reason: lockedFlag ? 'background' : null,
      lockedAt: lockedFlag ? Date.now() : null,
    })
  } catch {
    /* keep web defaults */
  }
}

export async function getMobileDeviceAuthPayload(): Promise<{
  device_pub?: EcP256Jwk
  device_id: string
  device_name: string
  platform: NativePlatform
  app_version: string
}> {
  const platform = getNativePlatform()
  let deviceName = typeof navigator !== 'undefined' ? navigator.platform || 'SWK Mobile' : 'SWK Mobile'
  let appVersion = '5.0.0'
  let fallbackId = ''
  const swk = plugin('SwkSecure')
  if (isNativeMobile() && swk && typeof swk.deviceInfo === 'function') {
    try {
      const info = await swk.deviceInfo()
      if (info?.device_name) deviceName = String(info.device_name)
      if (info?.app_version) appVersion = String(info.app_version)
      if (info?.device_id) fallbackId = String(info.device_id)
    } catch {
      /* ignore */
    }
  }
  try {
    const pub = await getDevicePublicKeyJwk()
    const derivedId = await deriveDeviceIdFromJwk(pub)
    return {
      device_pub: pub,
      device_id: derivedId,
      device_name: deviceName,
      platform,
      app_version: appVersion,
    }
  } catch {
    const stored = getMobileDeviceId() || fallbackId || `swk-${platform}-${Date.now().toString(36)}`
    return {
      device_id: stored,
      device_name: deviceName,
      platform,
      app_version: appVersion,
    }
  }
}

export async function signDeviceChallengeProof(message: string) {
  return signProof(message)
}

// ------------------------------------------------------------------ Local Biometric / PIN Lock (NO server logout)
let lockSnapshot: MobileLockSnapshot = {
  locked: false,
  reason: null,
  lockedAt: null,
  armed: false,
  biometricReady: false,
  hasPin: hasLocalUnlockPin(),
  lastError: null,
}

const lockListeners = new Set<() => void>()

function setLockState(patch: Partial<MobileLockSnapshot>) {
  lockSnapshot = { ...lockSnapshot, ...patch }
  for (const fn of lockListeners) {
    try {
      fn()
    } catch {
      /* ignore */
    }
  }
}

export function getMobileLockSnapshot(): MobileLockSnapshot {
  return lockSnapshot
}

export function useMobileLockState(): MobileLockSnapshot {
  return useSyncExternalStore(
    listener => {
      lockListeners.add(listener)
      return () => lockListeners.delete(listener)
    },
    () => lockSnapshot,
    () => lockSnapshot,
  )
}

export async function biometricAvailable(): Promise<boolean> {
  const swk = plugin('SwkSecure')
  if (!isNativeMobile() || !swk || typeof swk.biometricAvailable !== 'function') return false
  try {
    const res = await swk.biometricAvailable()
    return Boolean(res?.available)
  } catch {
    return false
  }
}

export function hasLocalUnlockPin(): boolean {
  if (typeof window === 'undefined') return false
  if (cachedNativePinHash) return true
  try {
    return Boolean(localStorage.getItem(LOCK_PIN_KEY))
  } catch {
    return false
  }
}

async function getStoredPinHash(): Promise<string | null> {
  if (cachedNativePinHash) return cachedNativePinHash
  if (isNativeMobile()) {
    const nativeHash = await secureGet('lock_pin_hash')
    if (nativeHash) {
      cachedNativePinHash = nativeHash
      return nativeHash
    }
  }
  try {
    return localStorage.getItem(LOCK_PIN_KEY)
  } catch {
    return null
  }
}

async function derivePbkdf2Hex(pin: string, saltHex: string, iterations = 100_000): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto?.subtle?.importKey || !crypto?.subtle?.deriveBits) return null
  try {
    const enc = new TextEncoder().encode(pin)
    const key = await crypto.subtle.importKey('raw', enc, 'PBKDF2', false, ['deriveBits'])
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(saltHex) as BufferSource, iterations },
      key,
      256,
    )
    return bytesToHex(bits)
  } catch {
    return null
  }
}

async function hashPin(pin: string): Promise<string> {
  const clean = pin.trim()
  const saltHex = randomSaltHex(16)
  const pbkdf = await derivePbkdf2Hex(clean, saltHex, 100_000)
  if (pbkdf) return `pbkdf2v1:${saltHex}:${pbkdf}`
  // Salted iterated SHA-256 fallback when WebCrypto subtle is unavailable
  let acc = await sha256Hex(`swk-pin-v2:${saltHex}:${clean}`)
  for (let i = 0; i < 4096; i++) acc = await sha256Hex(`${saltHex}:${acc}:${i}`)
  return `sha256iterv1:${saltHex}:${acc}`
}

async function verifyPinAgainstStored(pin: string, expected: string): Promise<boolean> {
  const clean = pin.trim()
  if (expected.startsWith('pbkdf2v1:')) {
    const [, saltHex, hashHex] = expected.split(':')
    if (!saltHex || !hashHex) return false
    const actual = await derivePbkdf2Hex(clean, saltHex, 100_000)
    return actual !== null && constantTimeEq(actual, hashHex)
  }
  if (expected.startsWith('sha256iterv1:')) {
    const [, saltHex, hashHex] = expected.split(':')
    if (!saltHex || !hashHex) return false
    let acc = await sha256Hex(`swk-pin-v2:${saltHex}:${clean}`)
    for (let i = 0; i < 4096; i++) acc = await sha256Hex(`${saltHex}:${acc}:${i}`)
    return constantTimeEq(acc, hashHex)
  }
  // Legacy unsalted v1 verification for existing devices before next PIN change
  const legacy = await sha256Hex(`swk-pin-v1:${clean}`)
  return constantTimeEq(legacy, expected)
}

export async function verifyLocalUnlockPin(pin: string): Promise<boolean> {
  const clean = pin.trim()
  if (!/^\d{4,6}$/.test(clean)) return false
  const expected = await getStoredPinHash()
  if (!expected) return false
  return verifyPinAgainstStored(clean, expected)
}

/**
 * Configures or updates the local 4–6 digit device PIN.
 * Security invariant: NEVER permits setting or overwriting a PIN while the screen is locked.
 * Changing an existing PIN requires verifying the current PIN first.
 */
export async function setLocalUnlockPin(pin: string, opts?: { currentPin?: string }): Promise<void> {
  if (lockSnapshot.locked) {
    throw new Error('Unlock the screen before configuring or changing your local PIN.')
  }
  const clean = pin.trim()
  if (!/^\d{4,6}$/.test(clean)) {
    throw new Error('PIN must be 4 to 6 digits.')
  }
  if (hasLocalUnlockPin()) {
    const ok = await verifyLocalUnlockPin(opts?.currentPin || '')
    if (!ok) {
      throw new Error('Current PIN is incorrect.')
    }
  }
  const hashed = await hashPin(clean)
  if (isNativeMobile() && plugin('SwkSecure')?.secureSet) {
    await secureSet('lock_pin_hash', hashed)
    cachedNativePinHash = hashed
    try { localStorage.removeItem(LOCK_PIN_KEY) } catch { /* ignore */ }
  } else {
    try {
      localStorage.setItem(LOCK_PIN_KEY, hashed)
    } catch {
      /* ignore */
    }
  }
  writePinFailCount(0)
  setLockState({ hasPin: true, armed: isLockAutoArmed(), lastError: null })
}

export async function clearLocalUnlockPin(opts?: { forceAfterLogout?: boolean; currentPin?: string }): Promise<void> {
  if (lockSnapshot.locked && !opts?.forceAfterLogout) {
    const ok = opts?.currentPin ? await verifyLocalUnlockPin(opts.currentPin) : false
    if (!ok) {
      throw new Error('Unlock or sign out before clearing your local PIN.')
    }
  }
  cachedNativePinHash = null
  writePinFailCount(0)
  try {
    localStorage.removeItem(LOCK_PIN_KEY)
  } catch {
    /* ignore */
  }
  if (isNativeMobile()) {
    await secureRemove('lock_pin_hash')
  }
  setLockState({ hasPin: false, armed: isLockAutoArmed() })
}

export function openManageLockPin(): void {
  if (typeof window === 'undefined' || lockSnapshot.locked) return
  window.dispatchEvent(new CustomEvent('swk:manage-pin'))
}

export async function unlockWithLocalPin(pin: string): Promise<boolean> {
  const clean = pin.trim()
  if (!/^\d{4,6}$/.test(clean)) {
    setLockState({ lastError: 'Enter your 4 to 6 digit PIN.' })
    return false
  }
  const expected = await getStoredPinHash()
  if (!expected) {
    setLockState({ lastError: 'No local PIN is configured on this device.' })
    return false
  }
  if (await verifyPinAgainstStored(clean, expected)) {
    writePinFailCount(0)
    markScreenUnlocked()
    return true
  }
  const fails = readPinFailCount() + 1
  writePinFailCount(fails)
  if (fails >= MAX_PIN_ATTEMPTS) {
    setLockState({ lastError: 'Too many failed PIN attempts. Signing out for security.' })
    try {
      const base = getApiBaseUrl()
      const headers: Record<string, string> = { 'X-SWK-Client': isNativeMobile() ? 'mobile' : 'web' }
      const mobTok = getMobileSessionToken()
      if (isNativeMobile() && mobTok) headers['X-SWK-Session'] = mobTok
      await fetch(`${base}/api/auth/logout`, {
        method: 'POST',
        credentials: base ? 'omit' : 'same-origin',
        headers,
      })
    } catch { /* best-effort server session revocation */ }
    await clearMobileSession()
    await clearLocalUnlockPin({ forceAfterLogout: true })
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('swk:unauthorized'))
    }
    return false
  }
  const left = MAX_PIN_ATTEMPTS - fails
  setLockState({ lastError: `Incorrect PIN. ${left} attempt${left === 1 ? '' : 's'} remaining before sign-out.` })
  return false
}

export async function unlockWithBiometric(reason = 'Unlock SWK Properties OS'): Promise<boolean> {
  const swk = plugin('SwkSecure')
  if (!isNativeMobile() || !swk || typeof swk.biometricAuth !== 'function') {
    setLockState({ lastError: 'Biometric authentication is only available inside the native mobile app.' })
    return false
  }
  try {
    const res = await swk.biometricAuth({ reason })
    if (res?.verified) {
      markScreenUnlocked()
      return true
    }
    setLockState({ lastError: 'Biometric verification was cancelled.' })
    return false
  } catch (err: any) {
    setLockState({ lastError: err?.message || 'Biometric unlock failed. Use your local PIN instead.' })
    return false
  }
}

export function isLockAutoArmed(): boolean {
  return isNativeMobile() || hasLocalUnlockPin()
}

export function lockScreenNow(reason: 'background' | 'idle' | 'manual' = 'manual'): void {
  try {
    sessionStorage.setItem(LOCK_FLAG_KEY, '1')
  } catch {
    /* ignore */
  }
  setLockState({
    locked: true,
    reason,
    lockedAt: Date.now(),
    lastError: null,
  })
}

export function markScreenUnlocked(): void {
  try {
    sessionStorage.removeItem(LOCK_FLAG_KEY)
  } catch {
    /* ignore */
  }
  setLockState({
    locked: false,
    reason: null,
    lockedAt: null,
    lastError: null,
  })
}

/**
 * Starts the 45-second background and 10-minute idle UI lock monitors.
 * CRITICAL: Locking only shows the local UI overlay and NEVER calls /api/auth/logout or clears session_token.
 */
export function startLockMonitors(enabled: boolean): () => void {
  if (typeof window === 'undefined' || !enabled) {
    setLockState({ armed: false, locked: false, reason: null, lockedAt: null })
    return () => {}
  }

  let disposed = false
  let backgroundAt: number | null = document.hidden ? Date.now() : null
  let bgTimer: number | null = null
  let idleTimer: number | null = null
  let appListenerHandle: { remove?: () => Promise<void> | void } | null = null

  const armed = isLockAutoArmed()
  setLockState({ armed, hasPin: hasLocalUnlockPin() })
  void biometricAvailable().then(ready => {
    if (!disposed) setLockState({ biometricReady: ready })
  })

  const clearBgTimer = () => {
    if (bgTimer !== null) {
      window.clearTimeout(bgTimer)
      bgTimer = null
    }
  }

  const clearIdleTimer = () => {
    if (idleTimer !== null) {
      window.clearTimeout(idleTimer)
      idleTimer = null
    }
  }

  const resetIdleTimer = () => {
    clearIdleTimer()
    if (disposed || lockSnapshot.locked || !isLockAutoArmed()) return
    idleTimer = window.setTimeout(() => {
      if (!disposed && isLockAutoArmed()) {
        lockScreenNow('idle')
      }
    }, LOCK_IDLE_MS)
  }

  const handleBackground = () => {
    if (disposed || !isLockAutoArmed()) return
    if (backgroundAt === null) backgroundAt = Date.now()
    clearBgTimer()
    bgTimer = window.setTimeout(() => {
      if (!disposed && isLockAutoArmed()) {
        lockScreenNow('background')
      }
    }, LOCK_BACKGROUND_MS)
  }

  const handleForeground = () => {
    clearBgTimer()
    if (disposed) return
    if (backgroundAt !== null && isLockAutoArmed() && Date.now() - backgroundAt >= LOCK_BACKGROUND_MS) {
      lockScreenNow('background')
    }
    backgroundAt = null
    resetIdleTimer()
  }

  const onVisibilityChange = () => {
    if (document.hidden) handleBackground()
    else handleForeground()
  }

  const onActivity = () => {
    if (!lockSnapshot.locked) resetIdleTimer()
  }

  const onManualLock = () => lockScreenNow('manual')

  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pointerdown', onActivity, { passive: true })
  window.addEventListener('keydown', onActivity, { passive: true })
  window.addEventListener('touchstart', onActivity, { passive: true })
  window.addEventListener('scroll', onActivity, { passive: true })
  window.addEventListener('swk:lock', onManualLock)

  resetIdleTimer()

  const appPlugin = plugin('App')
  if (isNativeMobile() && appPlugin && typeof appPlugin.addListener === 'function') {
    void Promise.resolve(
      appPlugin.addListener('appStateChange', (state: { isActive?: boolean }) => {
        if (disposed) return
        if (state?.isActive === false) handleBackground()
        else handleForeground()
      }),
    )
      .then(handle => {
        if (disposed) void handle?.remove?.()
        else appListenerHandle = handle
      })
      .catch(() => {})
  }

  return () => {
    disposed = true
    clearBgTimer()
    clearIdleTimer()
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pointerdown', onActivity)
    window.removeEventListener('keydown', onActivity)
    window.removeEventListener('touchstart', onActivity)
    window.removeEventListener('scroll', onActivity)
    window.removeEventListener('swk:lock', onManualLock)
    if (appListenerHandle?.remove) {
      void appListenerHandle.remove()
    }
  }
}

// ------------------------------------------------------------------ Native Camera QR / Document Scan
export async function ensureNativeCameraPermission(): Promise<boolean> {
  const camera = plugin('Camera')
  if (!isNativeMobile() || !camera) return true
  try {
    if (typeof camera.checkPermissions === 'function') {
      const current = await camera.checkPermissions()
      if (current?.camera === 'granted') return true
    }
    if (typeof camera.requestPermissions === 'function') {
      const res = await camera.requestPermissions({ permissions: ['camera'] })
      if (res?.camera && res.camera !== 'granted' && res.camera !== 'limited') return false
    }
    return true
  } catch {
    return true
  }
}

export async function captureNativeCameraPhoto(): Promise<{ dataUrl: string } | null> {
  const camera = plugin('Camera')
  if (!isNativeMobile() || !camera || typeof camera.getPhoto !== 'function') return null
  const photo = await camera.getPhoto({
    quality: 90,
    allowEditing: false,
    resultType: 'dataUrl',
    source: 'CAMERA', // strictly live camera, never gallery
  })
  if (photo?.dataUrl) return { dataUrl: String(photo.dataUrl) }
  return null
}

// ------------------------------------------------------------------ Field Duty GPS & Anti-Spoof Native Bridge
export interface NativeGpsFix {
  lat: number
  lng: number
  accuracy_m: number
  speed_mps: number | null
  heading: number | null
  recorded_at: string
  is_mock: boolean
}

export async function getVerifiedDeviceFix(timeoutMs = 8000): Promise<NativeGpsFix | null> {
  const swk = plugin('SwkSecure')
  if (isNativeMobile() && swk && typeof swk.getFix === 'function') {
    try {
      const fix = await swk.getFix()
      if (fix && Number.isFinite(Number(fix.lat)) && Number.isFinite(Number(fix.lng))) {
        return {
          lat: Number(fix.lat),
          lng: Number(fix.lng),
          accuracy_m: Number.isFinite(Number(fix.accuracy)) ? Math.round(Number(fix.accuracy)) : 25,
          speed_mps: Number.isFinite(Number(fix.speed_mps)) && Number(fix.speed_mps) >= 0 ? Number(fix.speed_mps) : null,
          heading: Number.isFinite(Number(fix.heading)) && Number(fix.heading) >= 0 ? Number(fix.heading) : null,
          recorded_at: String(fix.capturedAt || new Date().toISOString()),
          is_mock: Boolean(fix.mock),
        }
      }
    } catch {
      /* fallback to browser geolocation */
    }
  }
  if (typeof navigator === 'undefined' || !navigator.geolocation) return null
  return new Promise(resolve => {
    navigator.geolocation.getCurrentPosition(
      pos => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : 25,
          speed_mps: pos.coords.speed !== null && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0 ? pos.coords.speed : null,
          heading: pos.coords.heading !== null && Number.isFinite(pos.coords.heading) && pos.coords.heading >= 0 ? pos.coords.heading : null,
          recorded_at: new Date(pos.timestamp || Date.now()).toISOString(),
          is_mock: false,
        })
      },
      () => resolve(null),
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: timeoutMs },
    )
  })
}

export async function startNativeFieldDuty(args: {
  sessionId: number
  assignedLocation: string
  deviceId?: string | null
}): Promise<boolean> {
  const swk = plugin('SwkSecure')
  const token = getMobileSessionToken()
  if (!isNativeMobile() || !swk || typeof swk.startDuty !== 'function' || !token) return false
  try {
    const res = await swk.startDuty({
      sessionId: args.sessionId,
      assignedLocation: args.assignedLocation,
      serverUrl: getApiBaseUrl() || window.location.origin,
      sessionToken: token,
      deviceId: args.deviceId || getMobileDeviceId() || '',
    })
    return Boolean(res?.started)
  } catch {
    return false
  }
}

export async function stopNativeFieldDuty(): Promise<void> {
  const swk = plugin('SwkSecure')
  if (!isNativeMobile() || !swk || typeof swk.stopDuty !== 'function') return
  try {
    await swk.stopDuty()
  } catch {
    /* ignore */
  }
}

export function onNativeDutyEnded(cb: (data?: any) => void): () => void {
  const swk = plugin('SwkSecure')
  if (!isNativeMobile() || !swk || typeof swk.addListener !== 'function') return () => {}
  let disposed = false
  let handle: { remove?: () => Promise<void> | void } | null = null
  void Promise.resolve(
    swk.addListener('swkDutyEnded', (data: any) => {
      if (!disposed) cb(data)
    }),
  )
    .then(h => {
      if (disposed) void h?.remove?.()
      else handle = h
    })
    .catch(() => {})
  return () => {
    disposed = true
    if (handle?.remove) void handle.remove()
  }
}

// ------------------------------------------------------------------ Native FCM / APNs & Incoming Call Wake Bridge
function dispatchSafeNavigate(rawUrl: unknown) {
  if (typeof window === 'undefined' || typeof rawUrl !== 'string') return
  const candidate = rawUrl.trim()
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\') || /[\u0000-\u001f\u007f]/.test(candidate)) return
  window.dispatchEvent(new CustomEvent('swk:navigate', { detail: { url: candidate } }))
}

let pushInitialized = false
const registeredNativeTokens = new Set<string>()
let pushListeners: Array<{ remove?: () => Promise<void> | void }> = []

function mobileFetchHeaders(): Record<string, string> {
  const tok = getMobileSessionToken()
  return {
    'content-type': 'application/json',
    'x-swk-client': isNativeMobile() || tok ? 'mobile' : 'web',
    ...(tok ? { 'x-swk-session': tok } : {}),
  }
}

async function subscribeNativePushToken(channel: 'fcm' | 'apns' | 'apns_voip', rawToken: unknown): Promise<void> {
  const value = String(rawToken || '').trim()
  if (!value) return
  registeredNativeTokens.add(value)
  try {
    await fetch(resolveApiUrl('/api/push/subscribe'), {
      method: 'POST',
      credentials: getApiBaseUrl() ? 'omit' : 'same-origin',
      headers: mobileFetchHeaders(),
      body: JSON.stringify({
        channel,
        token: value,
        device_id: getMobileDeviceId() || undefined,
      }),
    })
  } catch {
    /* retry next mount */
  }
}

export async function registerNativePush(): Promise<() => void> {
  if (typeof window === 'undefined' || !isNativeMobile()) return () => {}
  const push = plugin('PushNotifications')
  const swk = plugin('SwkSecure')
  const callBridge = plugin('SwkCallPushBridge')
  const appPlugin = plugin('App')
  const platform = getNativePlatform()

  if (swk && typeof swk.ensureNotificationChannels === 'function') {
    void swk.ensureNotificationChannels().catch(() => {})
  }

  if (swk && typeof swk.consumeLaunchRoute === 'function') {
    void swk.consumeLaunchRoute()
      .then((res: { route?: string }) => {
        if (res?.route) dispatchSafeNavigate(res.route)
      })
      .catch(() => {})
  }

  if (!pushInitialized) {
    pushInitialized = true

    if (push && typeof push.addListener === 'function') {
      try {
        const regH = await push.addListener('registration', async (tok: { value?: string }) => {
          await subscribeNativePushToken(platform === 'ios' ? 'apns' : 'fcm', tok?.value)
        })
        const actH = await push.addListener('pushNotificationActionPerformed', (ev: any) => {
          const data = ev?.notification?.data || {}
          if (data?.url) dispatchSafeNavigate(data.url)
        })
        const recH = await push.addListener('pushNotificationReceived', (notif: any) => {
          const data = notif?.data || {}
          if (data?.channel === 'swk_calls_sos' || String(data?.url || '').startsWith('/phone')) {
            window.dispatchEvent(new CustomEvent('swk:sip-wake', { detail: data }))
          }
        })
        pushListeners.push(regH, actH, recH)
      } catch {
        /* ignore push registration failures */
      }
    }

    if (swk && typeof swk.addListener === 'function') {
      try {
        const callH = await swk.addListener('swkIncomingCall', (data: any) => {
          window.dispatchEvent(new CustomEvent('swk:sip-wake', { detail: data }))
          dispatchSafeNavigate('/phone?incoming=1')
        })
        const navH = await swk.addListener('swkNavigate', (data: any) => {
          if (data?.route) dispatchSafeNavigate(data.route)
        })
        const endH = await swk.addListener('swkCallEnded', (data: any) => {
          window.dispatchEvent(new CustomEvent('swk:sip-call-ended', { detail: data }))
        })
        pushListeners.push(callH, navH, endH)
      } catch {
        /* ignore */
      }
    }

    if (platform === 'ios' && callBridge && typeof callBridge.addListener === 'function') {
      try {
        const voipTokH = await callBridge.addListener('voipToken', async (tok: { token?: string }) => {
          await subscribeNativePushToken('apns_voip', tok?.token)
        })
        const iosCallH = await callBridge.addListener('swkIncomingCall', (data: any) => {
          window.dispatchEvent(new CustomEvent('swk:sip-wake', { detail: data }))
          dispatchSafeNavigate('/phone?incoming=1')
        })
        const iosEndH = await callBridge.addListener('swkCallEnded', (data: any) => {
          window.dispatchEvent(new CustomEvent('swk:sip-call-ended', { detail: data }))
        })
        pushListeners.push(voipTokH, iosCallH, iosEndH)
      } catch {
        /* ignore */
      }
    }

    if (appPlugin && typeof appPlugin.addListener === 'function') {
      try {
        const urlH = await appPlugin.addListener('appUrlOpen', (ev: { url?: string }) => {
          try {
            const u = new URL(String(ev?.url || ''))
            const allowedOrigin =
              u.protocol === 'swkos:' ||
              u.protocol === 'ae.swkproperties.os:' ||
              ((u.protocol === 'https:' || u.protocol === 'http:') && isAllowedSwkHost(u.hostname))
            if (!allowedOrigin) return
            const target = `${u.pathname}${u.search}`
            if (target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\')) {
              dispatchSafeNavigate(target)
            }
          } catch {
            /* ignore malformed URL */
          }
        })
        pushListeners.push(urlH)
      } catch {
        /* ignore */
      }
    }
  }

  let allowNativePushRegister = platform === 'ios'
  if (platform === 'android') {
    if (swk && typeof swk.isPushConfigured === 'function') {
      try {
        const res = await swk.isPushConfigured()
        allowNativePushRegister = Boolean(res?.configured)
      } catch {
        allowNativePushRegister = false
      }
    } else {
      allowNativePushRegister = false
    }
  }

  if (allowNativePushRegister && push && typeof push.requestPermissions === 'function') {
    try {
      const perm = await push.requestPermissions()
      if (perm?.receive === 'granted' && typeof push.register === 'function') {
        await push.register()
      }
    } catch {
      /* ignore */
    }
  }

  if (platform === 'ios' && callBridge && typeof callBridge.registerVoip === 'function') {
    try {
      const voipRes = await callBridge.registerVoip()
      if (voipRes?.token) {
        await subscribeNativePushToken('apns_voip', voipRes.token)
      }
    } catch {
      /* ignore */
    }
  }

  return () => {
    pushInitialized = false
    const handles = pushListeners
    pushListeners = []
    for (const h of handles) {
      if (h?.remove) void h.remove()
    }
  }
}

export async function unregisterNativePush(): Promise<void> {
  if (!isNativeMobile() || registeredNativeTokens.size === 0) return
  const tokens = [...registeredNativeTokens]
  registeredNativeTokens.clear()
  await Promise.allSettled(
    tokens.map(tok =>
      fetch(resolveApiUrl('/api/push/unsubscribe'), {
        method: 'DELETE',
        credentials: getApiBaseUrl() ? 'omit' : 'same-origin',
        headers: mobileFetchHeaders(),
        body: JSON.stringify({ token: tok }),
      }),
    ),
  )
}

export async function triggerIncomingCallWake(args: {
  callId: string
  callerName: string
  callerId?: string
  extensionNo?: string
  isMaskedVault?: boolean
}): Promise<void> {
  const swk = plugin('SwkSecure')
  const callBridge = plugin('SwkCallPushBridge')
  if (!isNativeMobile()) return
  try {
    if (swk && typeof swk.showIncomingCall === 'function') {
      await swk.showIncomingCall(args)
    } else if (callBridge && typeof callBridge.reportIncomingCall === 'function') {
      await callBridge.reportIncomingCall(args)
    }
  } catch {
    /* ignore */
  }
}

export async function clearIncomingCallWake(callId?: string): Promise<void> {
  const swk = plugin('SwkSecure')
  const callBridge = plugin('SwkCallPushBridge')
  if (!isNativeMobile()) return
  try {
    if (swk && typeof swk.endIncomingCall === 'function') {
      await swk.endIncomingCall({ callId: callId || '' })
    } else if (callBridge && typeof callBridge.endCall === 'function') {
      await callBridge.endCall({ callId: callId || '' })
    }
  } catch {
    /* ignore */
  }
}

export async function startNativeCallAudioService(label: string): Promise<void> {
  const swk = plugin('SwkSecure')
  if (!isNativeMobile() || !swk || typeof swk.startCallAudioService !== 'function') return
  try {
    await swk.startCallAudioService({ label })
  } catch {
    /* ignore */
  }
}

export async function stopNativeCallAudioService(): Promise<void> {
  const swk = plugin('SwkSecure')
  if (!isNativeMobile() || !swk || typeof swk.stopCallAudioService !== 'function') return
  try {
    await swk.stopCallAudioService()
  } catch {
    /* ignore */
  }
}
