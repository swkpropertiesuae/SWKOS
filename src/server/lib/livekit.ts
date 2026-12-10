import crypto from 'node:crypto'
import { getSetting, setSettings } from '../settings'
import { readBoundedText, safeFetch } from './net-guard'

export interface LiveKitConfig {
  wsUrl: string
  httpUrl: string
  apiKey: string
  apiSecret: string
  source: 'env' | 'settings'
}

export interface LiveKitJoin {
  url: string
  token: string
  room: string
}

export interface LiveKitVideoGrants {
  roomCreate?: boolean
  roomList?: boolean
  roomRecord?: boolean
  roomAdmin?: boolean
  roomJoin?: boolean
  room?: string
  canPublish?: boolean
  canSubscribe?: boolean
  canPublishData?: boolean
  canUpdateOwnMetadata?: boolean
  hidden?: boolean
  recorder?: boolean
}

function b64url(input: Buffer | string): string {
  return (Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8')).toString('base64url')
}

export function normalizeLiveKitUrls(raw: string): { wsUrl: string; httpUrl: string } | null {
  let s = String(raw || '').trim().replace(/\/+$/, '')
  if (!s) return null
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) {
    const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(s)
    s = `${isLocal ? 'ws' : 'wss'}://${s}`
  }
  let parsed: URL
  try {
    parsed = new URL(s)
  } catch {
    return null
  }
  if (!['ws:', 'wss:', 'http:', 'https:'].includes(parsed.protocol)) return null
  const isSecure = parsed.protocol === 'wss:' || parsed.protocol === 'https:'
  const basePath = parsed.pathname.replace(/\/+$/, '')
  const hostPort = parsed.host
  return {
    wsUrl: `${isSecure ? 'wss' : 'ws'}://${hostPort}${basePath}`,
    httpUrl: `${isSecure ? 'https' : 'http'}://${hostPort}${basePath}`,
  }
}

/**
 * Resolves LiveKit credentials from environment variables first (recommended for AWS Secrets Manager /
 * production deployments), falling back to encrypted DB settings managed under Admin -> Integrations -> LiveKit.
 */
export function getLiveKitConfig(): LiveKitConfig | null {
  const envUrl = String(process.env.LIVEKIT_URL || '').trim()
  const envKey = String(process.env.LIVEKIT_API_KEY || '').trim()
  const envSecret = String(process.env.LIVEKIT_API_SECRET || '').trim()

  if (envUrl && envKey && envSecret) {
    const urls = normalizeLiveKitUrls(envUrl)
    if (!urls) return null
    return {
      wsUrl: urls.wsUrl,
      httpUrl: urls.httpUrl,
      apiKey: envKey,
      apiSecret: envSecret,
      source: 'env',
    }
  }

  let dbUrl = ''
  let dbKey = ''
  let dbSecret = ''
  try {
    dbUrl = String(getSetting('livekit_url') || '').trim()
    dbKey = String(getSetting('livekit_api_key') || '').trim()
    dbSecret = String(getSetting('livekit_api_secret') || '').trim()
  } catch {
    /* DB not initialized yet */
  }

  const rawUrl = dbUrl || envUrl
  const apiKey = dbKey || envKey
  const apiSecret = dbSecret || envSecret

  if (!rawUrl || !apiKey || !apiSecret) return null
  const urls = normalizeLiveKitUrls(rawUrl)
  if (!urls) return null

  return {
    wsUrl: urls.wsUrl,
    httpUrl: urls.httpUrl,
    apiKey,
    apiSecret,
    source: 'settings',
  }
}

export function livekitConfigured(): boolean {
  return getLiveKitConfig() !== null
}

/**
 * Mints a standard LiveKit AccessToken (HS256 JWT) compatible with both LiveKit Cloud and self-hosted LiveKit Server.
 */
export function mintLiveKitToken(opts: {
  apiKey?: string
  apiSecret?: string
  identity?: string
  name?: string
  metadata?: string
  room?: string
  ttlSeconds?: number
  grants?: LiveKitVideoGrants
}): string {
  const cfg = !opts.apiKey || !opts.apiSecret ? getLiveKitConfig() : null
  const apiKey = opts.apiKey ?? cfg?.apiKey ?? ''
  const apiSecret = opts.apiSecret ?? cfg?.apiSecret ?? ''
  if (!apiKey || !apiSecret) {
    throw new Error('LiveKit API key and secret are not configured')
  }

  const now = Math.floor(Date.now() / 1000)
  const ttl = Math.max(30, Math.min(opts.ttlSeconds ?? 6 * 3600, 24 * 3600))
  const identity = opts.identity ?? ''
  const video: LiveKitVideoGrants = opts.grants
    ? { ...opts.grants }
    : {
        roomJoin: true,
        roomCreate: true,
        room: opts.room,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
        canUpdateOwnMetadata: true,
      }
  if (opts.room && !video.room) video.room = opts.room

  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payloadObj: Record<string, unknown> = {
    iss: apiKey,
    nbf: now - 10,
    iat: now,
    exp: now + ttl,
    video,
  }
  if (identity) {
    payloadObj.sub = identity
    payloadObj.jti = `${identity}-${crypto.randomBytes(6).toString('hex')}`
  } else {
    payloadObj.jti = `srv-${crypto.randomBytes(8).toString('hex')}`
  }
  if (opts.name) payloadObj.name = opts.name
  if (opts.metadata) payloadObj.metadata = opts.metadata

  const payload = b64url(JSON.stringify(payloadObj))
  const signingInput = `${header}.${payload}`
  const sig = crypto.createHmac('sha256', apiSecret).update(signingInput).digest('base64url')
  return `${signingInput}.${sig}`
}

/**
 * Verifies an HS256 LiveKit JWT signature and returns the decoded payload (or null if invalid/expired).
 */
export function verifyLiveKitToken(token: string, apiSecret: string): Record<string, unknown> | null {
  const parts = String(token || '').split('.')
  if (parts.length !== 3) return null
  const [h, p, sig] = parts as [string, string, string]
  const expected = crypto.createHmac('sha256', apiSecret).update(`${h}.${p}`).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'))
    if (header?.alg !== 'HS256') return null
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as Record<string, unknown>
    const now = Math.floor(Date.now() / 1000)
    if (typeof payload.exp === 'number' && payload.exp < now) return null
    if (typeof payload.nbf === 'number' && payload.nbf > now + 30) return null
    return payload
  } catch {
    return null
  }
}

/**
 * Produces the `{ url, token, room }` bundle consumed by both mobile-native (`@livekit/react-native`)
 * and Web (`livekit-client`) clients to connect directly to the LiveKit SFU room.
 */
export function mintLiveKitJoin(opts: {
  room: string
  identity: string
  name?: string
  metadata?: string
  ttlSeconds?: number
}): LiveKitJoin | null {
  const cfg = getLiveKitConfig()
  if (!cfg) return null
  const token = mintLiveKitToken({
    apiKey: cfg.apiKey,
    apiSecret: cfg.apiSecret,
    room: opts.room,
    identity: opts.identity,
    name: opts.name,
    metadata: opts.metadata,
    ttlSeconds: opts.ttlSeconds ?? 6 * 3600,
  })
  return {
    url: cfg.wsUrl,
    token,
    room: opts.room,
  }
}

export interface LiveKitPublicStatus {
  configured: boolean
  source: 'env' | 'settings' | 'none'
  url: string
  apiKeyPreview: string
  envLocked: boolean
}

function maskLiveKitKey(key: string): string {
  const clean = String(key || '').trim()
  if (!clean) return ''
  if (clean.length <= 6) return '••••••'
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`
}

export function getLiveKitPublicStatus(): LiveKitPublicStatus {
  const cfg = getLiveKitConfig()
  if (!cfg) {
    return { configured: false, source: 'none', url: '', apiKeyPreview: '', envLocked: false }
  }
  return {
    configured: true,
    source: cfg.source,
    url: cfg.wsUrl,
    apiKeyPreview: maskLiveKitKey(cfg.apiKey),
    envLocked: cfg.source === 'env',
  }
}

export function saveLiveKitConfig(input: { url: string; apiKey: string; apiSecret?: string }): LiveKitPublicStatus {
  const urls = normalizeLiveKitUrls(input.url)
  if (!urls) {
    throw new Error('Enter a valid LiveKit WebSocket URL (e.g. wss://your-project.livekit.cloud).')
  }
  const apiKey = String(input.apiKey ?? '').trim()
  if (apiKey.length < 4 || apiKey.length > 256) {
    throw new Error('Enter a valid LiveKit API Key.')
  }
  const existing = getLiveKitConfig()
  const apiSecret = String(input.apiSecret ?? '').trim() || existing?.apiSecret || ''
  if (apiSecret.length < 16 || apiSecret.length > 512) {
    throw new Error('Enter a valid LiveKit API Secret (at least 16 characters).')
  }
  setSettings({
    livekit_url: urls.wsUrl,
    livekit_api_key: apiKey,
    livekit_api_secret: apiSecret,
  })
  return getLiveKitPublicStatus()
}

export function clearLiveKitConfig(): LiveKitPublicStatus {
  setSettings({ livekit_url: '', livekit_api_key: '', livekit_api_secret: '' })
  return getLiveKitPublicStatus()
}

/**
 * Deletes an ended LiveKit SFU room immediately so disconnected peers never linger in ghost rooms.
 */
export async function closeLiveKitRoom(room: string): Promise<void> {
  const cfg = getLiveKitConfig()
  if (!cfg || !room) return
  try {
    const token = mintLiveKitToken({
      apiKey: cfg.apiKey,
      apiSecret: cfg.apiSecret,
      ttlSeconds: 60,
      grants: { roomCreate: true, roomAdmin: true, room },
    })
    await safeFetch(`${cfg.httpUrl}/twirp/livekit.RoomService/DeleteRoom`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ room }),
      timeoutMs: 6_000,
      allowHttpInDev: true,
      label: 'LiveKit DeleteRoom',
    })
  } catch {
    /* ignore if room already auto-closed */
  }
}

/**
 * Tests LiveKit connectivity and credentials by calling the LiveKit Twirp RoomService/ListRooms RPC.
 * Optionally accepts draft `{ url, apiKey, apiSecret }` overrides to test before saving.
 */
export async function testLiveKitConnection(override?: {
  url?: string
  apiKey?: string
  apiSecret?: string
}): Promise<{
  ok: boolean
  url?: string
  normalizedUrl?: string
  provider?: string
  rooms?: number
  activeRoomsCount?: number
  latencyMs?: number
  source?: 'env' | 'settings'
  error?: string
}> {
  const started = Date.now()
  const existing = getLiveKitConfig()
  const hasDraft = Boolean(override?.url?.trim() || override?.apiKey?.trim() || override?.apiSecret?.trim())
  let cfg = existing
  if (hasDraft) {
    const urls = normalizeLiveKitUrls(override?.url || existing?.wsUrl || '')
    const apiKey = String(override?.apiKey ?? '').trim() || existing?.apiKey || ''
    const apiSecret = String(override?.apiSecret ?? '').trim() || existing?.apiSecret || ''
    cfg = urls && apiKey && apiSecret
      ? { wsUrl: urls.wsUrl, httpUrl: urls.httpUrl, apiKey, apiSecret, source: 'settings' }
      : null
  }
  if (!cfg) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: 'LiveKit is not configured yet. Enter your LiveKit URL (wss://…), API Key, and API Secret, or set LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET.',
    }
  }
  const token = mintLiveKitToken({
    apiKey: cfg.apiKey,
    apiSecret: cfg.apiSecret,
    ttlSeconds: 60,
    grants: { roomList: true },
  })
  const endpoint = `${cfg.httpUrl}/twirp/livekit.RoomService/ListRooms`
  try {
    const res = await safeFetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: '{}',
      timeoutMs: 8_000,
      allowHttpInDev: true,
      label: 'LiveKit Server',
    })
    const body = await readBoundedText(res, 256 * 1024)
    const latencyMs = Date.now() - started
    if (res.status === 401 || res.status === 403) {
      return { ok: false, url: cfg.wsUrl, normalizedUrl: cfg.wsUrl, latencyMs, error: 'LiveKit rejected the API Key or API Secret (HTTP 401/403). Check both values and try again.' }
    }
    if (!res.ok) {
      return { ok: false, url: cfg.wsUrl, normalizedUrl: cfg.wsUrl, latencyMs, error: `LiveKit returned HTTP ${res.status}${body ? `: ${body.slice(0, 180)}` : ''}` }
    }
    let rooms = 0
    try {
      const parsed = JSON.parse(body || '{}') as { rooms?: unknown[] }
      if (Array.isArray(parsed.rooms)) rooms = parsed.rooms.length
    } catch {
      /* ignore non-JSON body */
    }
    const provider = cfg.wsUrl.includes('.livekit.cloud') ? 'LiveKit Cloud' : 'Self-Hosted LiveKit'
    return { ok: true, url: cfg.wsUrl, normalizedUrl: cfg.wsUrl, provider, rooms, activeRoomsCount: rooms, latencyMs, source: cfg.source }
  } catch (err: any) {
    return {
      ok: false,
      url: cfg.wsUrl,
      normalizedUrl: cfg.wsUrl,
      latencyMs: Date.now() - started,
      error: String(err?.message || err || 'Could not reach LiveKit server'),
    }
  }
}
