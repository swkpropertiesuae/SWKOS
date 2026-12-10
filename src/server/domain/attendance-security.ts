import crypto from 'node:crypto'
import { q } from '../db'
import { HttpError,nowIso } from '../util'
import { getSetting,setSettings } from '../settings'
import { verifyPassword } from '../auth'
import { hardcodedAccountFor } from '../../shared/swk-staff-access'

// ---------------------------------------------------------------- encrypted, short-TTL rotating reception QR payload
const DEFAULT_STEP_S = 20 // rotates every 20 seconds by default
const VALID_STEPS = 2 // current 20s window + 1 previous grace window (~40s max TTL) so shared screenshots expire immediately

function stepSeconds(): number {
  const n = Number(getSetting('qr_step_seconds') ?? DEFAULT_STEP_S)
  if (!Number.isFinite(n)) return DEFAULT_STEP_S
  return Math.max(15, Math.min(30, Math.round(n)))
}
const stepMs = () => stepSeconds() * 1000

function secret(): string {
  let s = String(getSetting('qr_token_secret') || '')
  if (!s) { s = crypto.randomBytes(32).toString('hex'); setSettings({ qr_token_secret: s }) }
  return s
}
const key = () => crypto.createHash('sha256').update('swk-qr-v1:' + secret()).digest()
const b64u = (b: Buffer) => b.toString('base64url')
/** Rotating mode (default): short-TTL AES-256-GCM encrypted code that rotates every 20s. Fixed mode: only when explicitly enabled by Owner/Manager. */
export const qrMode = (): 'rotating' | 'fixed' => (String(getSetting('qr_mode') || 'rotating') === 'fixed' ? 'fixed' : 'rotating')
const fixedToken = () => 'SWK2.' + crypto.createHmac('sha256', key()).update('fixed:' + (Number(getSetting('qr_fixed_version')) || 1)).digest('base64url')
/** Makes every printed fixed code useless and returns the new one (use it if a photo of the code leaks). */
export function regenerateFixedQr() { setSettings({ qr_fixed_version: (Number(getSetting('qr_fixed_version')) || 1) + 1 }); return fixedToken() }
export function setQrMode(mode: string) { setSettings({ qr_mode: mode === 'fixed' ? 'fixed' : 'rotating' }) }
/** The rotating code is AES-256-GCM encrypted, so it looks like random text and cannot be read, edited or made up. */
export function currentQrToken(now = Date.now()) {
  const officeName = String(getSetting('office_gps_name') || 'SWK Properties HQ')
  const radiusM = Number(getSetting('office_gps_radius_m') ?? 200) || 200
  const requireLiveCamera = Boolean(getSetting('qr_require_live_camera') ?? true)
  const enforceGps = Boolean(getSetting('office_gps_enforce') ?? false)
  if (qrMode() === 'fixed') {
    return {
      token: fixedToken(),
      expires_in: 600,
      step_s: 600,
      max_ttl_s: 600,
      mode: 'fixed' as const,
      office_name: officeName,
      office_gps_radius_m: radiusM,
      enforce_gps: enforceGps,
      require_live_camera: false,
    }
  }
  const sMs = stepMs()
  const sSec = Math.round(sMs / 1000)
  const w = Math.floor(now / sMs), iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv)
  const enc = Buffer.concat([c.update(JSON.stringify({ w, n: crypto.randomBytes(8).toString('hex') })), c.final()])
  return {
    token: 'SWK1.' + b64u(Buffer.concat([iv, c.getAuthTag(), enc])),
    expires_in: Math.max(1, Math.ceil(((w + 1) * sMs - now) / 1000)),
    step_s: sSec,
    max_ttl_s: sSec * VALID_STEPS,
    mode: 'rotating' as const,
    office_name: officeName,
    office_gps_radius_m: radiusM,
    enforce_gps: enforceGps,
    require_live_camera: requireLiveCamera,
  }
}

export interface QrTokenInspection {
  valid: boolean
  mode: 'rotating' | 'fixed'
  windowId: number | null
  nonceHash: string | null
  reason?: string
}

export function inspectQrToken(token: unknown, now = Date.now()): QrTokenInspection {
  const t = String(token ?? '').trim()
  const mode = qrMode()
  if (mode === 'fixed') {
    const want = Buffer.from(fixedToken()), got = Buffer.from(t)
    const ok = got.length === want.length && crypto.timingSafeEqual(got, want)
    return { valid: ok, mode: 'fixed', windowId: null, nonceHash: ok ? crypto.createHash('sha256').update(t).digest('hex') : null, reason: ok ? undefined : 'Invalid or outdated fixed reception QR code.' }
  }
  const m = /^SWK1\.([A-Za-z0-9_-]{40,200})$/.exec(t)
  if (!m) return { valid: false, mode: 'rotating', windowId: null, nonceHash: null, reason: 'Invalid reception QR payload format.' }
  try {
    const raw = Buffer.from(m[1], 'base64url')
    // Reject non-canonical base64url trailing-bit encodings that would decrypt identically but yield distinct string hashes
    if (raw.length < 29 || raw.toString('base64url') !== m[1]) {
      return { valid: false, mode: 'rotating', windowId: null, nonceHash: null, reason: 'Invalid reception QR payload encoding.' }
    }
    const d = crypto.createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12)); d.setAuthTag(raw.subarray(12, 28))
    const parsed = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString())
    const w = Number(parsed.w), cur = Math.floor(now / stepMs())
    if (!Number.isInteger(w) || cur - w < 0 || cur - w >= VALID_STEPS) {
      return { valid: false, mode: 'rotating', windowId: Number.isInteger(w) ? w : null, nonceHash: null, reason: 'This rotating reception QR code has expired. Scan the live screen again.' }
    }
    const nonceHash = crypto.createHash('sha256').update(raw).digest('hex')
    return { valid: true, mode: 'rotating', windowId: w, nonceHash }
  } catch {
    return { valid: false, mode: 'rotating', windowId: null, nonceHash: null, reason: 'Could not decrypt rotating reception QR code.' }
  }
}

export function qrTokenValid(token: unknown, now = Date.now()): boolean {
  return inspectQrToken(token, now).valid
}

/**
 * Burns a rotating QR token nonce for a user so captured screenshots or replayed QR frames
 * cannot be submitted twice even within the short 20-40s TTL window.
 */
export function burnQrNonce(nonceHash: string, userId: number, windowId: number): void {
  const keyHash = crypto.createHash('sha256').update(`${nonceHash}:${userId}`).digest('hex')
  const now = nowIso()
  const expiresAt = new Date(Date.now() + stepMs() * (VALID_STEPS + 2)).toISOString()
  q.run(`DELETE FROM qr_used_nonces WHERE expires_at < ?`, now)
  const res = q.run(
    `INSERT INTO qr_used_nonces (nonce_hash, user_id, window_id, used_at, expires_at) VALUES (?,?,?,?,?) ON CONFLICT(nonce_hash) DO NOTHING`,
    keyHash,
    userId,
    windowId,
    now,
    expiresAt,
  )
  if (res.changes === 0) {
    throw new HttpError(400, 'This rotating QR code has already been used. Scan the fresh code on the reception monitor with your live camera.')
  }
}

// ---------------------------------------------------------------- device key: a signature proves this is the same phone, and the key cannot be copied out of it
const MAX_CHALLENGES = 5000
const challenges = new Map<string, { ip: string; exp: number }>()
export function newChallenge(ip: string) {
  const now = Date.now()
  for (const [k, v] of challenges) if (v.exp < now) challenges.delete(k)
  while (challenges.size >= MAX_CHALLENGES) {
    const oldest = challenges.keys().next().value
    if (oldest !== undefined) challenges.delete(oldest)
    else break
  }
  const c = crypto.randomBytes(24).toString('base64url')
  challenges.set(c, { ip, exp: now + 120_000 })
  return c
}
/** Consumes the challenge (single use) and returns the device id, or throws. The device id is the hash of the public key, so it cannot be typed in or copied by hand. */
export function verifyDeviceProof(p: { challenge: string; payload: string; pub: any; sig: string }, ip: string): string {
  const c = challenges.get(String(p.challenge))
  challenges.delete(String(p.challenge))
  if (!c || c.exp < Date.now() || c.ip !== ip) throw new HttpError(400, 'The check-in expired. Scan the reception code again.')
  const jwk = p.pub
  if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.x !== 'string' || typeof jwk.y !== 'string') throw new HttpError(400, 'This device cannot prove its identity. Use the SWK OS page on your own phone with a current browser.')
  let ok = false
  let spkiDer: Buffer | null = null
  try {
    const pk = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, format: 'jwk' })
    ok = crypto.verify('sha256', Buffer.from(`${p.challenge}.${p.payload}`), { key: pk, dsaEncoding: 'ieee-p1363' }, Buffer.from(String(p.sig), 'base64url'))
    if (ok) spkiDer = pk.export({ type: 'spki', format: 'der' }) as Buffer
  } catch { ok = false }
  if (!ok || !spkiDer) throw new HttpError(400, 'Device check failed. Scan the reception code again.')
  return crypto.createHash('sha256').update(spkiDer).digest('hex').slice(0, 40)
}

// ---------------------------------------------------------------- check-in sign-in that cannot lock another person out
const MAX_FAIL_ENTRIES = 5000
const fails = new Map<string, { n: number; t: number }>()
const ipFails = new Map<string, { n: number; t: number }>()
const WINDOW_MS = 15 * 60_000, MAX_PER_ACCOUNT_IP = 8, MAX_PER_IP = 40
function pruneFailMap(map: Map<string, { n: number; t: number }>, now: number) {
  if (map.size < MAX_FAIL_ENTRIES) return
  for (const [k, v] of map) if (now - v.t >= WINDOW_MS) map.delete(k)
  while (map.size >= MAX_FAIL_ENTRIES) {
    const oldest = map.keys().next().value
    if (oldest !== undefined) map.delete(oldest)
    else break
  }
}
/** Wrong passwords on this public endpoint count against the caller's IP+email (not the account's DB lockout, and never locking out colleagues on the same office Wi-Fi). */
export function checkPasswordForCheckin(email: string, password: string, ip: string) {
  const now = Date.now()
  const cleanEmail = String(email ?? '').trim().toLowerCase()
  const staffMatch = hardcodedAccountFor(cleanEmail)
  const canonicalEmail = staffMatch ? staffMatch.email.toLowerCase() : cleanEmail
  const acctKey = `${ip}:${canonicalEmail}`
  const f = fails.get(acctKey)
  if (f && now - f.t < WINDOW_MS && f.n >= MAX_PER_ACCOUNT_IP) throw new HttpError(429, 'Too many wrong attempts for this account from this connection. Try again in 15 minutes.')
  const fi = ipFails.get(ip)
  if (fi && now - fi.t < WINDOW_MS && fi.n >= MAX_PER_IP) throw new HttpError(429, 'Too many wrong attempts from this connection. Try again in 15 minutes.')
  const candidates = staffMatch ? [cleanEmail, staffMatch.email.toLowerCase(), ...staffMatch.aliases.map(a => a.toLowerCase())] : [cleanEmail]
  let row: any
  for (const cand of new Set(candidates)) {
    row = q.get(`SELECT id, password_hash, active, must_change_password, locked_until FROM users WHERE lower(email) = ? AND party_id IS NULL AND deleted_at IS NULL`, cand)
    if (row) break
  }
  const locked = Boolean(row?.locked_until && String(row.locked_until) > nowIso())
  // Constant-time scrypt verification even when the user does not exist, is inactive, or is locked
  const pwOk = verifyPassword(password, row && row.active && !locked ? row.password_hash : null)
  if (locked) {
    throw new HttpError(429, 'This account is temporarily locked due to failed login attempts. Try again later or contact an administrator.')
  }
  if (!row || !row.active || !pwOk) {
    pruneFailMap(fails, now)
    pruneFailMap(ipFails, now)
    const cur = f && now - f.t < WINDOW_MS ? f : { n: 0, t: now }
    fails.set(acctKey, { n: cur.n + 1, t: cur.t })
    const curIp = fi && now - fi.t < WINDOW_MS ? fi : { n: 0, t: now }
    ipFails.set(ip, { n: curIp.n + 1, t: curIp.t })
    throw new HttpError(401, 'Incorrect e-mail or password')
  }
  fails.delete(acctKey)
  if (row.must_change_password) throw new HttpError(403, 'Sign in to SWK OS once and choose your own password before you can check in.')
  return row.id as number
}

// ---------------------------------------------------------------- device binding
/** A person's own phone registers automatically on first check-in — no Owner or Manager approval required (matching Betterway OS). Only explicitly Blocked devices are refused. */
export function deviceGate(userId: number, deviceId: string, label: string, _selfApprove: boolean): 'Approved' {
  if (!deviceId) throw new HttpError(400, 'This device could not be identified. Reload the page and try again.')
  const owner = q.get(`SELECT user_id FROM staff_devices WHERE device_id = ? AND user_id <> ? LIMIT 1`, deviceId, userId)
  if (owner) throw new HttpError(403, 'This device is registered to another person. Each person must use their own phone.')
  const row = q.get(`SELECT id, status FROM staff_devices WHERE user_id = ? AND device_id = ?`, userId, deviceId)
  if (row) {
    if (row.status === 'Blocked') {
      q.run(`UPDATE staff_devices SET last_seen = ? WHERE id = ?`, nowIso(), row.id)
      throw new HttpError(403, 'This device has been blocked by the Owner or Manager.')
    }
    q.run(`UPDATE staff_devices SET status = 'Approved', last_seen = ? WHERE id = ?`, nowIso(), row.id)
    return 'Approved'
  }
  const safeLabel = String(label ?? 'Device').slice(0, 80)
  q.run(`INSERT INTO staff_devices (user_id, device_id, label, status, first_seen, last_seen) VALUES (?,?,?,?,?,?)`, userId, deviceId.slice(0, 80), safeLabel, 'Approved', nowIso(), nowIso())
  return 'Approved'
}

// ---------------------------------------------------------------- GPS sanity
function parseTimestampMs(raw: unknown): number {
  const s = String(raw ?? '').trim().replace(' ', 'T')
  if (!s) return NaN
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : `${s}Z`
  return new Date(normalized).getTime()
}

function parseStrictFiniteNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  if (typeof v === 'string') {
    const trimmed = v.trim()
    if (!trimmed) return NaN
    const n = Number(trimmed)
    return Number.isFinite(n) ? n : NaN
  }
  return NaN
}

export function distanceM(a: [number, number], b: [number, number]) {
  const rad = (d: number) => d * Math.PI / 180, R = 6371000
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2
  const clamped = Math.min(1, Math.max(0, h))
  return Math.round(2 * R * Math.asin(Math.sqrt(clamped)))
}
/** Reasons a location fix looks wrong: impossible speed since the last fix, or the exact same coordinates again and again. */
export function gpsFlags(userId: number, lat: number, lng: number): string[] {
  const flags: string[] = []
  const prev = q.get(`SELECT gps_lat, gps_lng, created_at FROM attendance_events WHERE user_id = ? AND gps_lat IS NOT NULL AND gps_lat <> '' AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`, userId)
  if (prev) {
    const prevMs = parseTimestampMs(prev.created_at)
    const hours = Number.isFinite(prevMs) ? (Date.now() - prevMs) / 3_600_000 : NaN
    const km = distanceM([Number(prev.gps_lat), Number(prev.gps_lng)], [lat, lng]) / 1000
    if (Number.isFinite(hours) && Number.isFinite(km) && hours > 0 && hours < 12 && km > 5 && km / hours > 200) flags.push(`Impossible travel: ${Math.round(km)} km in ${Math.round(hours * 60)} min`)
  }
  const same = q.val<number>(`SELECT COUNT(*) FROM attendance_events WHERE user_id = ? AND gps_lat = ? AND gps_lng = ? AND deleted_at IS NULL`, userId, String(lat), String(lng)) ?? 0
  if (same >= 2) flags.push('Identical coordinates repeated (possible fake GPS)')
  return flags
}

export interface OfficeGeofenceResult {
  verified: true
  office_name: string
  office_lat: number
  office_lng: number
  lat: number
  lng: number
  accuracy_m: number
  distance_m: number
  radius_m: number
  max_accuracy_m: number
  flags: string[]
}

/**
 * Enforces a tight GPS geofence around the SWK HQ office (Al Saqr Business Tower, Sheikh Zayed Road, Dubai)
 * with accuracy ceiling and anti-spoofing velocity checks so shared screenshots cannot spoof remote check-ins.
 */
export function verifyOfficeGeofence(
  userId: number | null,
  input: { lat: unknown; lng: unknown; accuracy_m: unknown },
): OfficeGeofenceResult {
  const officeName = String(getSetting('office_gps_name') || 'Al Saqr Business Tower, Sheikh Zayed Road, Dubai').trim()
  const officeLat = Number(getSetting('office_gps_lat') ?? 25.2131)
  const officeLng = Number(getSetting('office_gps_lng') ?? 55.2768)
  const radiusM = Math.max(20, Math.min(500, Number(getSetting('office_gps_radius_m') ?? 75) || 75))
  const maxAccuracyM = Math.max(15, Math.min(250, Number(getSetting('gps_max_accuracy_m') ?? 65) || 65))

  const lat = parseStrictFiniteNumber(input.lat)
  const lng = parseStrictFiniteNumber(input.lng)
  const acc = parseStrictFiniteNumber(input.accuracy_m)

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) {
    throw new HttpError(403, `Live GPS location is required to verify you are physically inside ${officeName} (within ${radiusM}m). Enable Location Services and retry.`)
  }
  if (!Number.isFinite(acc) || acc <= 0) {
    throw new HttpError(403, 'Invalid or synthetic GPS accuracy reading detected. Disable mock location apps and retry with live GPS.')
  }
  if (acc > maxAccuracyM) {
    throw new HttpError(403, `GPS accuracy is too coarse (${Math.round(acc)}m; maximum allowed is ${maxAccuracyM}m). Step near reception or enable High Accuracy GPS and retry.`)
  }

  const distM = distanceM([officeLat, officeLng], [lat, lng])
  if (!Number.isFinite(distM) || distM > radiusM) {
    throw new HttpError(403, `Outside ${officeName} check-in perimeter (${Number.isFinite(distM) ? distM : '?'}m away; maximum allowed is ${radiusM}m). Remote screenshot check-ins are blocked.`)
  }

  const flags = userId ? gpsFlags(userId, lat, lng) : []
  if (flags.some(f => f.startsWith('Impossible travel'))) {
    throw new HttpError(403, `GPS spoof check triggered: ${flags[0]}. Contact Operations Manager to verify attendance.`)
  }

  return {
    verified: true,
    office_name: officeName,
    office_lat: officeLat,
    office_lng: officeLng,
    lat,
    lng,
    accuracy_m: Math.round(acc),
    distance_m: distM,
    radius_m: radiusM,
    max_accuracy_m: maxAccuracyM,
    flags,
  }
}
