import crypto from 'node:crypto'
import { config } from '../config'
import { currentDb, inDemo, q } from '../db'
import { type SessionUser } from '../engine'
import { logIntegration } from '../integrations/log'
import { assertSafeExternalUrl, isBlockedHostname, isPrivateIp, readBoundedText } from '../lib/net-guard'
import { notifyLeadership } from '../notify'
import { decryptSecret, getSetting } from '../settings'
import { HttpError, nowIso, safeJson, todayStr } from '../util'
import { canAccessCrmVault } from '../staff-access'
import { getOmniPreset, normalizeLane, OMNI_PRESETS, type OmniLane, type OmniTier } from './omni-catalog'
import { findPendingPlaceholderStart, restoreScrubbedPii, restoreValueWithPii, scrubMessages } from './pii-shield'
import { buildRbacSystemGuard, isToolAllowedForUser, RBAC_GUARD_MARKER, rbacPromptFingerprint } from './policy'

const NATIVE_FETCH = globalThis.fetch
const MAX_AI_RESPONSE_BYTES = 4 * 1024 * 1024
const CONTENT_EXCLUDED_RESTORE_TAGS = new Set(['SECRET'])
const TOOL_EXCLUDED_RESTORE_TAGS = new Set(['SECRET', 'VAULT_REF'])
const EXTERNAL_TOOL_NAMES = new Set(['send_email', 'send_whatsapp'])

function sanitizeCloudflareAccountId(raw: unknown): string {
  const s = String(raw ?? '').trim()
  return /^[a-z0-9_-]{3,64}$/i.test(s) ? s : 'ACCOUNT_ID'
}

function scrubErrorDetail(raw: string): string {
  return String(raw || '')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/\benc:v1:[A-Za-z0-9+/=]{12,}/g, '[REDACTED]')
    .replace(/\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|re_[A-Za-z0-9_]{16,}|AIza[0-9A-Za-z_-]{20,})\b/g, '[REDACTED]')
    .slice(0, 200)
}

async function validateAiEndpointUrl(endpointUrl: string, providerKey: string): Promise<URL> {
  let parsed: URL
  try {
    parsed = new URL(endpointUrl)
  } catch {
    throw attachHttpStatus(new Error('AI provider base URL is invalid'), 400)
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw attachHttpStatus(new Error('AI provider base URL must use HTTPS'), 400)
  }
  if (parsed.username || parsed.password) {
    throw attachHttpStatus(new Error('AI provider base URL must not contain embedded credentials'), 400)
  }

  const host = parsed.hostname.toLowerCase()
  const isOllamaLocal =
    providerKey === 'ollama' &&
    (host === '127.0.0.1' || host === 'localhost') &&
    parsed.port === '11434' &&
    (!config.isProd || process.env.ALLOW_LOCAL_OLLAMA === 'true')
  if (isOllamaLocal) return parsed

  if (config.isProd) {
    try {
      const { url } = await assertSafeExternalUrl(endpointUrl, { label: 'AI provider URL' })
      return url
    } catch (e: any) {
      throw attachHttpStatus(new Error(String(e?.message ?? 'Blocked AI provider URL')), 400)
    }
  }

  // Non-production: allow local loopback mock servers on 127.0.0.1 and mocked fetch unit tests,
  // while still blocking cloud metadata, RFC1918 private LANs, and embedded credentials.
  if (host === '127.0.0.1') return parsed
  if (globalThis.fetch !== NATIVE_FETCH) {
    if (isBlockedHostname(host)) {
      throw attachHttpStatus(new Error('AI provider URL: private or local host is not allowed'), 400)
    }
    const literalHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host
    if (/^[\d.]+$/.test(literalHost) || literalHost.includes(':')) {
      if (isPrivateIp(literalHost)) {
        throw attachHttpStatus(new Error('AI provider URL: private or reserved IP address is not allowed'), 400)
      }
    }
    return parsed
  }

  try {
    const { url } = await assertSafeExternalUrl(endpointUrl, { allowHttpInDev: true, label: 'AI provider URL' })
    return url
  } catch (e: any) {
    throw attachHttpStatus(new Error(String(e?.message ?? 'Blocked AI provider URL')), 400)
  }
}

export interface ToolDef {
  name: string
  description: string
  parameters: any
}

export interface OmniMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null | any[]
  tool_calls?: any[]
  tool_call_id?: string
  name?: string
}

export interface OmniRequest {
  messages: OmniMessage[]
  lane?: OmniLane | 'auto'
  tools?: ToolDef[]
  modelOverride?: string
  maxTokens?: number
  temperature?: number
  confidential?: boolean
  zeroRetentionOnly?: boolean
  preferTier?: OmniTier
  user?: SessionUser | null
  bypassQuota?: boolean
  includeLegacyFallback?: boolean
  routeIdOverride?: number
  isAdminHealthProbe?: boolean
  hasVisionContent?: boolean
  isVaultContext?: boolean
  timeoutMs?: number
  signal?: AbortSignal
}

export interface OmniFailoverHop {
  attempt: number
  routeId: number | null
  routeLabel: string
  provider: string
  model: string
  zeroRetention: boolean
  status: 'ok' | 'failed'
  httpStatus: number | null
  reason: string | null
  elapsedMs: number
}

export interface OmniResult {
  content: string
  tool_calls: { id: string; name: string; args: any }[]
  tokens: number
  model: string
  provider: string
  routeId: number | null
  routeLabel: string
  zeroRetention: boolean
  piiRedacted: number
  attempts: number
  lane: OmniLane
  failoverTrace: OmniFailoverHop[]
  rbacGuardDigest?: string
}

export interface OmniRouteRow {
  id: number
  label: string
  provider_key: string
  base_url: string
  api_key_enc: string
  model_id: string
  lanes_json: string
  tier: string
  priority: number
  zero_retention: number
  rpm_limit: number
  rpd_limit: number
  enabled: number
  cooldown_until: string | null
  last_error: string | null
  last_ok_at: string | null
  req_today: number
  tokens_today: number
  stats_date: string | null
  created_at: string
  updated_at: string
}

export interface ResolvedRoute {
  id: number
  isLegacy: boolean
  stateKey: string
  label: string
  provider_key: string
  base_url: string
  api_key: string
  has_key: boolean
  model_id: string
  lanes: OmniLane[]
  tier: OmniTier
  priority: number
  zero_retention: boolean
  rpm_limit: number
  rpd_limit: number
  enabled: boolean
  cooldown_until: string | null
  last_error: string | null
  last_ok_at: string | null
  req_today: number
  tokens_today: number
  stats_date: string | null
}

const MAX_FAILOVER_HOPS = 6

// ---------------------------------------------------------------------------
// Per-database in-memory sliding-window health & quota tracker
// ---------------------------------------------------------------------------
interface RouteRuntimeState {
  rpmTimestamps: number[]
  ewmaLatencyMs: number | null
  cooldownUntilMs: number
  consecutiveCooldowns: number
  lastError: string | null
  lastOkAt: string | null
}

interface HealthStore {
  routes: Map<string, RouteRuntimeState>
  userRpm: Map<number, number[]>
}

const stores = new WeakMap<object, HealthStore>()

function getStore(): HealthStore {
  const key = currentDb()
  let s = stores.get(key)
  if (!s) {
    s = { routes: new Map(), userRpm: new Map() }
    stores.set(key, s)
  }
  return s
}

function getRouteRuntime(stateKey: string): RouteRuntimeState {
  const store = getStore()
  let rt = store.routes.get(stateKey)
  if (!rt) {
    rt = { rpmTimestamps: [], ewmaLatencyMs: null, cooldownUntilMs: 0, consecutiveCooldowns: 0, lastError: null, lastOkAt: null }
    store.routes.set(stateKey, rt)
  }
  return rt
}

function recentRpmCount(rt: RouteRuntimeState, now = Date.now()): number {
  const cutoff = now - 60_000
  while (rt.rpmTimestamps.length && rt.rpmTimestamps[0]! < cutoff) rt.rpmTimestamps.shift()
  return rt.rpmTimestamps.length
}

function recordRpmHit(stateKey: string, now = Date.now()): void {
  const rt = getRouteRuntime(stateKey)
  recentRpmCount(rt, now)
  rt.rpmTimestamps.push(now)
}

function recordLatency(stateKey: string, elapsedMs: number): void {
  const rt = getRouteRuntime(stateKey)
  rt.ewmaLatencyMs = rt.ewmaLatencyMs === null ? elapsedMs : Math.round(0.7 * rt.ewmaLatencyMs + 0.3 * elapsedMs)
}

export function clearRouteHealthState(routeId: number): void {
  const store = getStore()
  store.routes.delete(`db:${routeId}`)
}

export function resetRouteCooldown(routeId: number): boolean {
  const existing = q.get<{ id: number }>(`SELECT id FROM ai_provider_routes WHERE id = ?`, routeId)
  if (!existing) return false
  q.run(`UPDATE ai_provider_routes SET cooldown_until = NULL, last_error = NULL, updated_at = ? WHERE id = ?`, nowIso(), routeId)
  const rt = getRouteRuntime(`db:${routeId}`)
  rt.cooldownUntilMs = 0
  rt.consecutiveCooldowns = 0
  rt.lastError = null
  return true
}

const utcToday = () => new Date().toISOString().slice(0, 10)

// ---------------------------------------------------------------------------
// Pool Loader (DB routes + implicit legacy primary/fallback settings)
// ---------------------------------------------------------------------------
const LEGACY_BASE_BY_KEY: Record<string, { base: string; model: string }> = {
  ...Object.fromEntries(OMNI_PRESETS.map(p => [p.key, { base: p.baseUrl, model: p.defaultModel }])),
  opencode: { base: 'https://opencode.ai/zen/v1', model: '' },
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash' },
}

export function loadLegacyEndpoints(modelOverride?: string): { base: string; key: string; model: string; label: string; provider: string }[] {
  const out: { base: string; key: string; model: string; label: string; provider: string }[] = []
  const cfAccount = sanitizeCloudflareAccountId(getSetting('ai_cloudflare_account_id'))
  const mk = (pre: string, label: string) => {
    const provider = String(getSetting(pre + 'provider') || '').trim()
    if (!provider) return
    const p = LEGACY_BASE_BY_KEY[provider]
    const base = String(getSetting(pre + 'base_url') || p?.base || '')
      .trim()
      .replace(/\/+$/, '')
      .replace(/\{?ACCOUNT_ID\}?/g, cfAccount)
    const model = String((pre === 'ai_' && modelOverride) || getSetting(pre + 'model') || p?.model || '').trim()
    const key = String(getSetting(pre + 'api_key') || '').trim()
    if (base && model) out.push({ base, key, model, label, provider })
  }
  mk('ai_', 'primary')
  mk('ai_fallback_', 'fallback')
  mk('ai_fallback2_', 'second fallback')
  return out
}

/** Providers that keep request data whatever a route says (data used for training or stored abroad without safeguards). */
const NEVER_ZERO_RETENTION = new Set(['deepseek'])
const isDeepseekUrl = (u: string) => /(^|\.|\/\/)deepseek\.com(\/|:|$)/i.test(u)

/** Providers the Owner has blocked (default: DeepSeek). A route counts as DeepSeek if its provider or its address is DeepSeek's. */
export function blockedAiProviders(): Set<string> {
  const raw = getSetting('ai_blocked_providers')
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []
  return new Set(list.map(x => String(x).trim().toLowerCase()).filter(Boolean))
}
export function isRouteBlocked(r: { provider_key: string; base_url: string }, blocked = blockedAiProviders()): boolean {
  const key = String(r.provider_key || '').toLowerCase()
  if (blocked.has(key)) return true
  return blocked.has('deepseek') && isDeepseekUrl(String(r.base_url || ''))
}
const keepsData = (provider: string, baseUrl: string) => NEVER_ZERO_RETENTION.has(String(provider).toLowerCase()) || isDeepseekUrl(baseUrl)

function mapDbRowToResolved(r: OmniRouteRow): ResolvedRoute {
  const preset = getOmniPreset(r.provider_key)
  const lanesRaw = safeJson<string[]>(r.lanes_json, ['general'])
  const lanes = (Array.isArray(lanesRaw) && lanesRaw.length ? lanesRaw : ['general']).map(normalizeLane)
  const tier: OmniTier = r.tier === 'tier1' || r.tier === 'local' ? r.tier : 'free'
  const today = utcToday()
  const isSameDay = r.stats_date === today
  const decrypted = r.api_key_enc ? decryptSecret(r.api_key_enc).trim() : ''
  const rt = getRouteRuntime(`db:${r.id}`)
  const dbCooldownMs = r.cooldown_until ? Date.parse(r.cooldown_until) : 0
  const effCooldownMs = Math.max(Number.isFinite(dbCooldownMs) ? dbCooldownMs : 0, rt.cooldownUntilMs)

  return {
    id: r.id,
    isLegacy: false,
    stateKey: `db:${r.id}`,
    label: r.label,
    provider_key: r.provider_key,
    base_url: String(r.base_url || preset?.baseUrl || '')
      .trim()
      .replace(/\/+$/, '')
      .replace(/\{?ACCOUNT_ID\}?/g, sanitizeCloudflareAccountId(getSetting('ai_cloudflare_account_id'))),
    api_key: decrypted,
    has_key: Boolean(r.api_key_enc),
    model_id: String(r.model_id || preset?.defaultModel || '').trim(),
    lanes: [...new Set(lanes)],
    tier,
    priority: Number.isFinite(Number(r.priority)) ? Number(r.priority) : 100,
    zero_retention: Boolean(r.zero_retention) && !keepsData(r.provider_key, String(r.base_url || preset?.baseUrl || '')),
    rpm_limit: Number(r.rpm_limit) || 30,
    rpd_limit: Number(r.rpd_limit) || 1000,
    enabled: Boolean(r.enabled),
    cooldown_until: effCooldownMs > Date.now() ? new Date(effCooldownMs).toISOString() : null,
    last_error: r.last_error ?? rt.lastError,
    last_ok_at: r.last_ok_at ?? rt.lastOkAt,
    req_today: isSameDay ? Number(r.req_today) || 0 : 0,
    tokens_today: isSameDay ? Number(r.tokens_today) || 0 : 0,
    stats_date: isSameDay ? r.stats_date : today,
  }
}

export function loadPoolRoutes(opts: { includeDisabled?: boolean; includeLegacy?: boolean; modelOverride?: string } = {}): ResolvedRoute[] {
  const sql = opts.includeDisabled
    ? `SELECT * FROM ai_provider_routes ORDER BY priority ASC, id ASC`
    : `SELECT * FROM ai_provider_routes WHERE enabled = 1 ORDER BY priority ASC, id ASC`
  const dbRoutes = q.all<OmniRouteRow>(sql).map(mapDbRowToResolved)

  const aiEnabled = Boolean(getSetting('ai_enabled'))
  const totalDbRoutes = q.val<number>(`SELECT COUNT(*) FROM ai_provider_routes`) ?? 0
  const wantLegacy = opts.includeLegacy !== false && (aiEnabled || totalDbRoutes === 0)
  if (!wantLegacy) return dbRoutes

  const legacyEps = loadLegacyEndpoints(opts.modelOverride).filter(e => {
    if (aiEnabled) return true
    return Boolean(e.key)
  })
  const legacyRoutes: ResolvedRoute[] = legacyEps.map((e, idx) => {
    const preset = getOmniPreset(e.provider)
    const id = -(idx + 1)
    const stateKey = `legacy:${id}:${e.base}:${e.model}`
    const rt = getRouteRuntime(stateKey)
    const lanes: OmniLane[] = preset?.lanes ? [...preset.lanes] : ['general', 'reasoning', 'fast', 'translate']
    return {
      id,
      isLegacy: true,
      stateKey,
      label: e.label,
      provider_key: e.provider,
      base_url: e.base,
      api_key: e.key,
      has_key: Boolean(e.key),
      model_id: e.model,
      lanes,
      tier: preset?.tier ?? 'tier1',
      priority: 1000 + idx,
      zero_retention: !keepsData(e.provider, e.base) && (preset ? preset.zeroRetentionDefault : (e.provider === 'custom' || e.provider === 'ollama')),
      rpm_limit: preset?.rpmLimitDefault ?? 60,
      rpd_limit: preset?.rpdLimitDefault ?? 5000,
      enabled: true,
      cooldown_until: rt.cooldownUntilMs > Date.now() ? new Date(rt.cooldownUntilMs).toISOString() : null,
      last_error: rt.lastError,
      last_ok_at: rt.lastOkAt,
      req_today: 0,
      tokens_today: 0,
      stats_date: utcToday(),
    }
  })

  return [...dbRoutes, ...legacyRoutes]
}

export function omniConfigured(): boolean {
  if (inDemo()) return true
  const dbCount = q.val<number>(`SELECT COUNT(*) FROM ai_provider_routes WHERE enabled = 1`) ?? 0
  if (dbCount > 0) return true
  return Boolean(getSetting('ai_enabled')) && loadLegacyEndpoints().length > 0
}

// ---------------------------------------------------------------------------
// Per-User Fair-Share Quota
// ---------------------------------------------------------------------------
export function isQuotaExempt(user: SessionUser | null | undefined): boolean {
  if (!user) return true
  if (canAccessCrmVault(user)) return true
  return inDemo() && String(user.email || '').trim().toLowerCase() === 'demo@swkpropertiesuae.com'
}

export function getUserQuotaStatus(user: SessionUser | null | undefined) {
  const dailyLimit = Math.max(0, Number(getSetting('ai_staff_daily_req_limit') ?? 150))
  const rpmLimit = Math.max(0, Number(getSetting('ai_staff_rpm_limit') ?? 10))
  const unlimited = isQuotaExempt(user)
  const day = todayStr()
  const row = user?.id
    ? q.get<{ req_count: number; token_count: number }>(`SELECT req_count, token_count FROM ai_usage_daily WHERE user_id = ? AND usage_date = ?`, user.id, day)
    : undefined
  const usedToday = Number(row?.req_count ?? 0)
  const tokensToday = Number(row?.token_count ?? 0)
  const remainingToday = unlimited || dailyLimit === 0 ? null : Math.max(0, dailyLimit - usedToday)
  return {
    unlimited,
    daily_limit: unlimited ? null : dailyLimit,
    rpm_limit: unlimited ? null : rpmLimit,
    used_today: usedToday,
    tokens_today: tokensToday,
    remaining_today: remainingToday,
  }
}

function assertUserQuota(user: SessionUser | null | undefined): void {
  if (!user || isQuotaExempt(user)) return
  const dailyLimit = Math.max(0, Number(getSetting('ai_staff_daily_req_limit') ?? 150))
  const rpmLimit = Math.max(0, Number(getSetting('ai_staff_rpm_limit') ?? 10))
  const day = todayStr()
  if (dailyLimit > 0) {
    const used = q.val<number>(`SELECT req_count FROM ai_usage_daily WHERE user_id = ? AND usage_date = ?`, user.id, day) ?? 0
    if (used >= dailyLimit) {
      throw new HttpError(429, `Daily AI request limit (${dailyLimit}) reached. Your fair-share quota resets tomorrow.`)
    }
  }
  if (rpmLimit > 0) {
    const store = getStore()
    const now = Date.now()
    const cutoff = now - 60_000
    const arr = store.userRpm.get(user.id) ?? []
    while (arr.length && arr[0]! < cutoff) arr.shift()
    if (arr.length >= rpmLimit) {
      throw new HttpError(429, `Rate limit (${rpmLimit} requests/minute) reached. Please wait a moment and try again.`)
    }
    store.userRpm.set(user.id, arr)
  }
}

interface QuotaReservation {
  userId: number
  day: string
  rpmTimestamp: number
}

function reserveUserQuota(user: SessionUser | null | undefined): QuotaReservation | null {
  if (!user?.id) return null
  const exempt = isQuotaExempt(user)
  const dailyLimit = Math.max(0, Number(getSetting('ai_staff_daily_req_limit') ?? 150))
  const rpmLimit = Math.max(0, Number(getSetting('ai_staff_rpm_limit') ?? 10))
  const day = todayStr()
  const now = Date.now()
  const store = getStore()

  if (!exempt) {
    if (dailyLimit > 0) {
      const used = q.val<number>(`SELECT req_count FROM ai_usage_daily WHERE user_id = ? AND usage_date = ?`, user.id, day) ?? 0
      if (used >= dailyLimit) {
        throw new HttpError(429, `Daily AI request limit (${dailyLimit}) reached. Your fair-share quota resets tomorrow.`)
      }
    }
    if (rpmLimit > 0) {
      const cutoff = now - 60_000
      const arr = store.userRpm.get(user.id) ?? []
      while (arr.length && arr[0]! < cutoff) arr.shift()
      if (arr.length >= rpmLimit) {
        store.userRpm.set(user.id, arr)
        throw new HttpError(429, `Rate limit (${rpmLimit} requests/minute) reached. Please wait a moment and try again.`)
      }
      store.userRpm.set(user.id, arr)
    }
  }

  // Atomically reserve RPM slot and daily request count before starting async upstream I/O
  const arr = store.userRpm.get(user.id) ?? []
  const cutoff = now - 60_000
  while (arr.length && arr[0]! < cutoff) arr.shift()
  arr.push(now)
  store.userRpm.set(user.id, arr)

  q.run(
    `INSERT INTO ai_usage_daily(user_id, usage_date, req_count, token_count, updated_at)
     VALUES (?, ?, 1, 0, ?)
     ON CONFLICT(user_id, usage_date) DO UPDATE SET
       req_count = ai_usage_daily.req_count + 1,
       updated_at = excluded.updated_at`,
    user.id,
    day,
    nowIso(),
  )
  return { userId: user.id, day, rpmTimestamp: now }
}

function releaseUserQuota(res: QuotaReservation | null): void {
  if (!res) return
  try {
    const store = getStore()
    const arr = store.userRpm.get(res.userId)
    if (arr) {
      const idx = arr.lastIndexOf(res.rpmTimestamp)
      if (idx >= 0) arr.splice(idx, 1)
    }
    q.run(
      `UPDATE ai_usage_daily SET req_count = CASE WHEN req_count > 0 THEN req_count - 1 ELSE 0 END, updated_at = ? WHERE user_id = ? AND usage_date = ?`,
      nowIso(),
      res.userId,
      res.day,
    )
  } catch { /* ignore */ }
}

export function recordUserUsage(user: SessionUser | null | undefined, tokens: number): void {
  if (!user?.id) return
  const now = Date.now()
  const store = getStore()
  const arr = store.userRpm.get(user.id) ?? []
  const cutoff = now - 60_000
  while (arr.length && arr[0]! < cutoff) arr.shift()
  arr.push(now)
  store.userRpm.set(user.id, arr)

  const day = todayStr()
  q.run(
    `INSERT INTO ai_usage_daily(user_id, usage_date, req_count, token_count, updated_at)
     VALUES (?, ?, 1, ?, ?)
     ON CONFLICT(user_id, usage_date) DO UPDATE SET
       req_count = ai_usage_daily.req_count + 1,
       token_count = ai_usage_daily.token_count + excluded.token_count,
       updated_at = excluded.updated_at`,
    user.id,
    day,
    Math.max(0, Math.round(tokens || 0)),
    nowIso(),
  )
}

/**
 * Adds tokens consumed by follow-up tool rounds of the SAME user request to the daily token quota
 * without counting an extra request (tool loops can never escape the token budget, and one question = one request).
 */
export function recordUserTokensOnly(user: SessionUser | null | undefined, tokens: number): void {
  if (!user?.id) return
  const add = Math.max(0, Math.round(tokens || 0))
  if (!add) return
  q.run(
    `INSERT INTO ai_usage_daily(user_id, usage_date, req_count, token_count, updated_at)
     VALUES (?, ?, 0, ?, ?)
     ON CONFLICT(user_id, usage_date) DO UPDATE SET
       token_count = ai_usage_daily.token_count + excluded.token_count,
       updated_at = excluded.updated_at`,
    user.id,
    todayStr(),
    add,
    nowIso(),
  )
}

export function recordAdditionalUserTokens(user: SessionUser | null | undefined, tokens: number): void {
  const clean = Math.max(0, Math.round(tokens || 0))
  if (!user?.id || !clean) return
  const day = todayStr()
  q.run(
    `INSERT INTO ai_usage_daily(user_id, usage_date, req_count, token_count, updated_at)
     VALUES (?, ?, 0, ?, ?)
     ON CONFLICT(user_id, usage_date) DO UPDATE SET
       token_count = ai_usage_daily.token_count + excluded.token_count,
       updated_at = excluded.updated_at`,
    user.id,
    day,
    clean,
    nowIso(),
  )
}

// ---------------------------------------------------------------------------
// Candidate Filtering, Sorting & Circuit Breaker Cooldowns
// ---------------------------------------------------------------------------
function hasMultimodalImage(messages: OmniMessage[]): boolean {
  for (const m of messages) {
    if (Array.isArray(m.content)) {
      for (const part of m.content) {
        if (part && typeof part === 'object' && part.type === 'image_url') return true
      }
    }
  }
  return false
}

function matchesLane(route: ResolvedRoute, lane: OmniLane): boolean {
  if (lane === 'vision') return route.lanes.includes('vision')
  if (lane === 'audio') return route.lanes.includes('audio')
  if (lane === 'general') {
    return route.lanes.includes('general') || route.lanes.includes('fast') || route.lanes.includes('reasoning')
  }
  return route.lanes.includes(lane) || route.lanes.includes('general')
}

function tierRank(tier: OmniTier, preferTier: OmniTier | undefined, user: SessionUser | null | undefined): number {
  if (preferTier === 'tier1' && canAccessCrmVault(user)) {
    return tier === 'tier1' ? 0 : tier === 'local' ? 1 : 2
  }
  if (preferTier === 'local') {
    return tier === 'local' ? 0 : tier === 'free' ? 1 : 2
  }
  return tier === 'free' ? 0 : tier === 'local' ? 1 : 2
}

function selectCandidates(req: OmniRequest, lane: OmniLane): ResolvedRoute[] {
  const requireZeroRetention = Boolean(req.confidential || req.zeroRetentionOnly)
  const hasVision = Boolean(req.hasVisionContent || lane === 'vision' || hasMultimodalImage(req.messages))
  const allowNonVaultVisionFree = Boolean(getSetting('ai_allow_nonvault_vision_free'))

  if (req.routeIdOverride !== undefined) {
    const all = loadPoolRoutes({ includeDisabled: Boolean(req.isAdminHealthProbe), includeLegacy: false })
    const hit = all.find(r => r.id === req.routeIdOverride)
    if (!hit) throw new HttpError(404, 'AI route not found')
    if (isRouteBlocked(hit)) throw new HttpError(403, `${hit.label} is blocked by the Owner's AI policy (Integrations → AI). Unblock the provider to use it.`)
    if (requireZeroRetention && !hit.zero_retention) {
      throw new HttpError(403, 'Selected AI route is not zero-retention and cannot be used in Confidential Mode.')
    }
    if (hasVision) {
      if (!hit.lanes.includes('vision')) {
        throw new HttpError(400, 'Selected AI route does not support the vision lane.')
      }
      if ((req.isVaultContext || req.confidential || !allowNonVaultVisionFree) && !hit.zero_retention) {
        throw new HttpError(403, 'Vision on non-zero-retention routes is not permitted for this request.')
      }
    }
    if (!req.isAdminHealthProbe) {
      if (!hit.enabled) throw new HttpError(400, 'Selected AI route is disabled.')
      const rt = getRouteRuntime(hit.stateKey)
      const cdMs = Math.max(hit.cooldown_until ? Date.parse(hit.cooldown_until) : 0, rt.cooldownUntilMs)
      if (cdMs > Date.now()) throw new HttpError(429, 'Selected AI route is currently in cooldown.')
      if (hit.rpd_limit > 0 && hit.req_today >= hit.rpd_limit) {
        throw new HttpError(429, 'Selected AI route has reached its daily request limit.')
      }
    }
    return [hit]
  }

  const allRoutes = loadPoolRoutes({ includeDisabled: false, includeLegacy: req.includeLegacyFallback !== false, modelOverride: req.modelOverride })
  if (!allRoutes.length) {
    throw new HttpError(503, 'AI is not configured. Choose a provider under Integrations → AI.')
  }

  // Blocked providers are never used, whatever the route settings say.
  const blocked = blockedAiProviders()
  let pool = allRoutes.filter(r => Boolean(r.base_url && r.model_id) && !isRouteBlocked(r, blocked))
  if (!pool.length && allRoutes.length) throw new HttpError(503, 'All configured AI providers are blocked by the Owner\'s AI policy. Add an allowed provider under Integrations → AI.')

  if (requireZeroRetention) {
    pool = pool.filter(r => r.zero_retention)
    if (!pool.length) {
      notifyLeadership(
        'Omni-Route Zero-Retention Policy Block',
        'A Confidential Mode or executive AI call failed closed because no zero-retention route is enabled.',
        '/ai',
        'audit',
        `omni-zr-${todayStr()}`,
      )
      throw new HttpError(
        503,
        'Zero-retention policy error: Confidential Mode and executive runs require an enabled zero-retention route (Cloudflare Workers AI, Tier-1, or local Ollama).',
      )
    }
  }

  if (hasVision) {
    pool = pool.filter(r => r.lanes.includes('vision'))
    if (req.isVaultContext || req.confidential) {
      pool = pool.filter(r => r.zero_retention)
      if (!pool.length) {
        throw new HttpError(
          403,
          'Vision on non-zero-retention routes is forbidden for CRM Vault or Confidential Mode records. Use OCR extraction or a zero-retention vision route.',
        )
      }
    } else if (!allowNonVaultVisionFree) {
      pool = pool.filter(r => r.zero_retention)
      if (!pool.length) {
        throw new HttpError(
          403,
          'External non-zero-retention vision is disabled (ai_allow_nonvault_vision_free is off). Enable the toggle for non-Vault visuals, use a zero-retention vision route, or rely on OCR-first extraction.',
        )
      }
    }
  }

  pool = pool.filter(r => matchesLane(r, lane))
  if (!pool.length) {
    throw new HttpError(503, `No AI routes are configured for the "${lane}" lane.`)
  }

  const now = Date.now()
  const active = pool.filter(r => {
    const rt = getRouteRuntime(r.stateKey)
    const cdMs = Math.max(r.cooldown_until ? Date.parse(r.cooldown_until) : 0, rt.cooldownUntilMs)
    if (cdMs > now) return false
    if (r.rpd_limit > 0 && r.req_today >= r.rpd_limit) return false
    return true
  })

  if (!active.length) {
    throw new HttpError(429, 'All eligible AI routes are currently in cooldown or at daily capacity. Please retry shortly.')
  }

  active.sort((a, b) => {
    const exactA = a.lanes.includes(lane) ? 0 : 1
    const exactB = b.lanes.includes(lane) ? 0 : 1
    if (exactA !== exactB) return exactA - exactB

    if (req.modelOverride) {
      const mA = a.model_id === req.modelOverride ? 0 : 1
      const mB = b.model_id === req.modelOverride ? 0 : 1
      if (mA !== mB) return mA - mB
    }

    const tA = tierRank(a.tier, req.preferTier, req.user)
    const tB = tierRank(b.tier, req.preferTier, req.user)
    if (tA !== tB) return tA - tB

    if (a.priority !== b.priority) return a.priority - b.priority

    const rpmA = recentRpmCount(getRouteRuntime(a.stateKey), now)
    const rpmB = recentRpmCount(getRouteRuntime(b.stateKey), now)
    const satA = a.rpm_limit > 0 && rpmA >= a.rpm_limit ? 1 : 0
    const satB = b.rpm_limit > 0 && rpmB >= b.rpm_limit ? 1 : 0
    if (satA !== satB) return satA - satB
    if (rpmA !== rpmB) return rpmA - rpmB

    const latA = getRouteRuntime(a.stateKey).ewmaLatencyMs ?? Number.MAX_SAFE_INTEGER
    const latB = getRouteRuntime(b.stateKey).ewmaLatencyMs ?? Number.MAX_SAFE_INTEGER
    if (latA !== latB) return latA - latB

    if (a.isLegacy !== b.isLegacy) return a.isLegacy ? 1 : -1
    return a.id - b.id
  })

  return active.slice(0, MAX_FAILOVER_HOPS)
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null
  const s = headerVal.trim()
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    return Math.max(1000, Math.ceil(Number(s) * 1000))
  }
  const ts = Date.parse(s)
  if (Number.isFinite(ts)) {
    return Math.max(1000, ts - Date.now())
  }
  return null
}

function nextUtcMidnightResetMs(): number {
  const d = new Date()
  const target = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 5, 0, 0)
  const next = target > Date.now() ? target : target + 86_400_000
  return Math.max(60_000, next - Date.now())
}

function applyRouteFailure(route: ResolvedRoute, status: number | null, retryAfterHeader: string | null, errorMsg: string): void {
  const rt = getRouteRuntime(route.stateKey)
  rt.lastError = errorMsg.slice(0, 500)

  const shouldCooldown =
    status === 429 ||
    status === 402 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 408 ||
    status === null // network / timeout error

  let cooldownUntilIso: string | null = null
  if (shouldCooldown) {
    rt.consecutiveCooldowns += 1
    let cdMs = parseRetryAfterMs(retryAfterHeader)
    if (cdMs === null) {
      if ((status === 429 || status === 402) && /daily|rpd|day\s*limit|quota.*exhaust|exceeded\s+your\s+current\s+quota|insufficient_quota|neurons/i.test(errorMsg)) {
        cdMs = nextUtcMidnightResetMs()
      } else {
        cdMs = rt.consecutiveCooldowns === 1 ? 60_000 : rt.consecutiveCooldowns === 2 ? 180_000 : 600_000
      }
    }
    rt.cooldownUntilMs = Date.now() + cdMs
    cooldownUntilIso = new Date(rt.cooldownUntilMs).toISOString()
  }

  if (!route.isLegacy && route.id > 0) {
    if (cooldownUntilIso) {
      q.run(
        `UPDATE ai_provider_routes SET cooldown_until = ?, last_error = ?, updated_at = ? WHERE id = ?`,
        cooldownUntilIso,
        rt.lastError,
        nowIso(),
        route.id,
      )
    } else {
      q.run(
        `UPDATE ai_provider_routes SET last_error = ?, updated_at = ? WHERE id = ?`,
        rt.lastError,
        nowIso(),
        route.id,
      )
    }
  }
}

function markRouteSuccess(route: ResolvedRoute, tokens: number, elapsedMs: number): void {
  const rt = getRouteRuntime(route.stateKey)
  rt.cooldownUntilMs = 0
  rt.consecutiveCooldowns = 0
  rt.lastError = null
  rt.lastOkAt = nowIso()
  recordLatency(route.stateKey, elapsedMs)

  if (!route.isLegacy && route.id > 0) {
    const today = utcToday()
    const row = q.get<{ stats_date: string | null; req_today: number; tokens_today: number }>(
      `SELECT stats_date, req_today, tokens_today FROM ai_provider_routes WHERE id = ?`,
      route.id,
    )
    const sameDay = row?.stats_date === today
    const nextReq = (sameDay ? Number(row?.req_today ?? 0) : 0) + 1
    const nextTok = (sameDay ? Number(row?.tokens_today ?? 0) : 0) + Math.max(0, Math.round(tokens || 0))
    q.run(
      `UPDATE ai_provider_routes SET cooldown_until = NULL, last_error = NULL, last_ok_at = ?, req_today = ?, tokens_today = ?, stats_date = ?, updated_at = ? WHERE id = ?`,
      rt.lastOkAt,
      nextReq,
      nextTok,
      today,
      rt.lastOkAt,
      route.id,
    )
  }
}

// ---------------------------------------------------------------------------
// Upstream HTTP Calling (JSON & Streaming SSE)
// ---------------------------------------------------------------------------

/** Streaming state machine that strips `<think>...</think>` blocks before emitting tokens to clients. */
function createThinkStreamFilter(emit: (delta: string) => void): { push: (chunk: string) => void; flush: () => void } {
  const OPEN = '<think>'
  const CLOSE = '</think>'
  let inThink = false
  let buf = ''

  const partialSuffixLen = (s: string, tag: string): number => {
    const max = Math.min(s.length, tag.length - 1)
    for (let len = max; len > 0; len--) {
      if (s.endsWith(tag.slice(0, len))) return len
    }
    return 0
  }

  return {
    push(chunk: string) {
      if (!chunk) return
      buf += chunk
      while (buf.length) {
        if (!inThink) {
          const openIdx = buf.indexOf(OPEN)
          if (openIdx !== -1) {
            if (openIdx > 0) emit(buf.slice(0, openIdx))
            buf = buf.slice(openIdx + OPEN.length)
            inThink = true
            continue
          }
          const hold = partialSuffixLen(buf, OPEN)
          const readyLen = buf.length - hold
          if (readyLen > 0) {
            emit(buf.slice(0, readyLen))
            buf = buf.slice(readyLen)
          }
          break
        } else {
          const closeIdx = buf.indexOf(CLOSE)
          if (closeIdx !== -1) {
            buf = buf.slice(closeIdx + CLOSE.length)
            inThink = false
            continue
          }
          const hold = partialSuffixLen(buf, CLOSE)
          buf = hold > 0 ? buf.slice(buf.length - hold) : ''
          break
        }
      }
    },
    flush() {
      if (!inThink && buf) {
        emit(buf)
      }
      buf = ''
    },
  }
}

function formatHttpErrorHint(route: ResolvedRoute, status: number, detail: string): string {
  const hint =
    status === 404
      ? 'Check the model ID and base URL in Integrations → AI. The provider may have retired this model. For OpenRouter, use model openrouter/free and base URL https://openrouter.ai/api/v1.'
      : status === 401 || status === 403
        ? 'Check that the API key belongs to the selected provider and has permission to use this model.'
        : status === 429
          ? 'The provider has reached its usage limit. Wait for the allowance to reset or configure a separate free fallback provider.'
          : ''
  return `${route.label} model ${route.model_id}: HTTP ${status} ${scrubErrorDetail(detail)} ${hint}`.trim()
}

function combineSignals(timeoutMs: number, externalSignal?: AbortSignal): { signal: AbortSignal; didTimeout: () => boolean; cleanup: () => void } {
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctl.abort(new Error(`Request timed out after ${timeoutMs}ms`))
  }, timeoutMs)
  const onAbort = () => ctl.abort(externalSignal?.reason)
  if (externalSignal) {
    if (externalSignal.aborted) ctl.abort(externalSignal.reason)
    else externalSignal.addEventListener('abort', onAbort, { once: true })
  }
  return {
    signal: ctl.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer)
      externalSignal?.removeEventListener('abort', onAbort)
    },
  }
}

function stripRbacGuardBlock(text: string): string {
  if (!text || !text.includes(RBAC_GUARD_MARKER)) return text
  // Remove any pre-existing guard block from RBAC_GUARD_MARKER through the end of its paragraph/section
  return text
    .replace(/\n*\[SWK-IMMUTABLE-RBAC-POLICY\][\s\S]*?(?=\n\n(?!Role Tier:|Confidential|Permitted Tools:|Denied Data Scope:|Enforcement Directive:|Execution Mode:)|$)/g, '')
    .replaceAll(RBAC_GUARD_MARKER, '[REDACTED-MARKER]')
    .trim()
}

function sanitizeMessageContentForGuard(content: OmniMessage['content'], isSystem: boolean): OmniMessage['content'] {
  if (typeof content === 'string') {
    return isSystem ? stripRbacGuardBlock(content) : content.replaceAll(RBAC_GUARD_MARKER, '[REDACTED-MARKER]')
  }
  if (Array.isArray(content)) {
    return content.map(part => {
      if (part && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string') {
        return {
          ...part,
          text: isSystem ? stripRbacGuardBlock(part.text) : part.text.replaceAll(RBAC_GUARD_MARKER, '[REDACTED-MARKER]'),
        }
      }
      return part
    })
  }
  return content
}

function enforceRbacBoundary(req: OmniRequest): {
  messages: OmniMessage[]
  tools: ToolDef[] | undefined
  rbacGuardDigest?: string
} {
  if (!req.user) {
    // Still strip forged RBAC_GUARD_MARKER from non-system messages even in unattended mode
    const cleaned = req.messages.map(m => ({
      ...m,
      content: m.role === 'system' ? m.content : sanitizeMessageContentForGuard(m.content, false),
    }))
    return { messages: cleaned, tools: req.tools, rbacGuardDigest: undefined }
  }
  const confidential = Boolean(req.confidential || req.zeroRetentionOnly)
  const guard = buildRbacSystemGuard(req.user, confidential)
  const digest = rbacPromptFingerprint(guard)
  const nextTools = req.tools
    ? req.tools.filter(t => isToolAllowedForUser(req.user, t.name))
    : undefined

  // Sanitize all messages and fold any extra system messages into the single leading system prompt
  // so an attacker cannot inject a forged RBAC_GUARD_MARKER or competing system message.
  let firstSysIdx = -1
  const cloned: OmniMessage[] = []
  const extraSystemTexts: string[] = []
  for (const m of req.messages) {
    if (m.role === 'system') {
      const sanitized = sanitizeMessageContentForGuard(m.content, true)
      if (firstSysIdx === -1) {
        firstSysIdx = cloned.length
        cloned.push({ ...m, content: sanitized })
      } else if (typeof sanitized === 'string' && sanitized.trim()) {
        extraSystemTexts.push(sanitized.trim())
      }
    } else {
      cloned.push({ ...m, content: sanitizeMessageContentForGuard(m.content, false) })
    }
  }

  if (firstSysIdx >= 0) {
    const existing = cloned[firstSysIdx]!.content
    if (Array.isArray(existing)) {
      const appended = [...existing]
      if (extraSystemTexts.length) appended.push({ type: 'text', text: extraSystemTexts.join('\n\n') })
      appended.push({ type: 'text', text: guard })
      cloned[firstSysIdx] = { ...cloned[firstSysIdx]!, content: appended }
    } else {
      const cur = typeof existing === 'string' ? existing : ''
      const combined = [cur, ...extraSystemTexts, guard].filter(Boolean).join('\n\n')
      cloned[firstSysIdx] = { ...cloned[firstSysIdx]!, content: combined }
    }
  } else {
    cloned.unshift({ role: 'system', content: guard })
  }
  return { messages: cloned, tools: nextTools, rbacGuardDigest: digest }
}

function attachHttpStatus(err: Error, httpStatus: number | null): Error {
  ;(err as any).httpStatus = httpStatus
  return err
}

async function callRouteOnce(
  route: ResolvedRoute,
  messages: OmniMessage[],
  tools: ToolDef[] | undefined,
  opts: { maxTokens?: number; temperature?: number; timeoutMs?: number; signal?: AbortSignal; stream?: boolean },
  onRawDelta?: (delta: string) => void,
): Promise<{ content: string; tool_calls: { id: string; name: string; args: any }[]; tokens: number; model: string }> {
  if (inDemo()) throw new Error('External connections are disabled in the demo workspace')
  recordRpmHit(route.stateKey)
  const started = Date.now()
  const timeoutMs = opts.timeoutMs ?? 90_000
  const { signal, didTimeout, cleanup } = combineSignals(timeoutMs, opts.signal)
  let failureRecorded = false
  const recordFailureOnce = (status: number | null, retryAfter: string | null, message: string) => {
    if (failureRecorded) return
    failureRecorded = true
    applyRouteFailure(route, status, retryAfter, scrubErrorDetail(message))
  }

  try {
    const endpointUrl = `${route.base_url}/chat/completions`
    const parsedEndpoint = await validateAiEndpointUrl(endpointUrl, route.provider_key)

    // Native Ollama /api/chat path (strictly for local Ollama on port 11434 when no tools & not streaming)
    const isOllamaLocalNative =
      !opts.stream &&
      route.provider_key === 'ollama' &&
      parsedEndpoint.port === '11434' &&
      (parsedEndpoint.hostname === '127.0.0.1' || parsedEndpoint.hostname === 'localhost') &&
      !tools?.length
    if (isOllamaLocalNative) {
      const nativeBase = route.base_url.replace(/\/v1\/?$/, '').replace(/\/+$/, '')
      const nr = await fetch(`${nativeBase}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: route.model_id,
          messages: messages.map(m => ({ role: m.role, content: typeof m.content === 'string' ? m.content : '' })),
          think: false,
          stream: false,
        }),
        redirect: 'manual',
        signal,
      })
      if (nr.ok) {
        const raw = await readBoundedText(nr, MAX_AI_RESPONSE_BYTES).catch(() => '')
        const ndata: any = raw ? safeJson(raw, null) : null
        if (ndata?.message) {
          const text = String(ndata.message.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
          const tokens = Number(ndata?.eval_count ?? 0)
          markRouteSuccess(route, tokens, Date.now() - started)
          return { content: text, tool_calls: [], tokens, model: route.model_id }
        }
      }
    }

    // Workers AI (and other strict OpenAI-compatible servers) reject content: null on tool-call turns.
    const wireMessages = messages.map(m => (m.content == null ? { ...m, content: '' } : m))
    const body: any = {
      model: route.model_id,
      messages: wireMessages,
      temperature: opts.temperature ?? 0.2,
      max_tokens: opts.maxTokens ?? 1500,
    }
    if (tools?.length) {
      body.tools = tools.map(t => ({ type: 'function', function: t }))
      body.tool_choice = 'auto'
    }
    if (opts.stream) {
      body.stream = true
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (route.api_key) headers.Authorization = `Bearer ${route.api_key}`
    // Strictly send cf-aig-authorization ONLY to Cloudflare AI Gateway's exact HTTPS host.
    if (parsedEndpoint.protocol === 'https:' && parsedEndpoint.hostname === 'gateway.ai.cloudflare.com') {
      const cfGwToken = String(getSetting('ai_cloudflare_gateway_token') || '').trim()
      if (cfGwToken) headers['cf-aig-authorization'] = `Bearer ${cfGwToken}`
    }

    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'manual',
      signal,
    })

    if (res.status >= 300 && res.status < 400) {
      try { await res.body?.cancel() } catch { /* ignore */ }
      const msg = `${route.label} model ${route.model_id}: HTTP ${res.status} redirects are not permitted for AI provider requests`
      recordFailureOnce(res.status, null, msg)
      throw attachHttpStatus(new Error(msg), res.status)
    }

    if (!res.ok) {
      const text = await readBoundedText(res, 64 * 1024).catch(() => '')
      let data: any = null
      try { data = text ? JSON.parse(text) : null } catch { data = null }
      const detail = String(data?.error?.message ?? data?.message ?? text.slice(0, 160))
      const msg = formatHttpErrorHint(route, res.status, detail)
      recordFailureOnce(res.status, res.headers.get('retry-after'), msg)
      throw attachHttpStatus(new Error(msg), res.status)
    }

    const ctype = String(res.headers.get('content-type') || '').toLowerCase()
    if (opts.stream && ctype.includes('text/event-stream') && res.body) {
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      let rawContent = ''
      let totalBytes = 0
      let tokens = 0
      const toolCallsMap = new Map<number, { id: string; name: string; argsRaw: string }>()
      const retryAfter = res.headers.get('retry-after')
      const thinkFilter = onRawDelta ? createThinkStreamFilter(onRawDelta) : null

      const processSseLine = (line: string) => {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) return
        const dataStr = trimmed.slice(5).trim()
        if (!dataStr || dataStr === '[DONE]') return
        let parsed: any
        try { parsed = JSON.parse(dataStr) } catch { return }
        if (parsed?.error) {
          const errStatus = Number(parsed.error.code ?? parsed.error.status ?? 502) || 502
          const detail = String(parsed.error.message ?? JSON.stringify(parsed.error)).slice(0, 200)
          const msg = formatHttpErrorHint(route, errStatus, detail)
          recordFailureOnce(errStatus, retryAfter, msg)
          throw attachHttpStatus(new Error(msg), errStatus)
        }
        if (parsed?.usage?.total_tokens) tokens = Number(parsed.usage.total_tokens) || tokens
        const delta = parsed?.choices?.[0]?.delta
        const msgFallback = parsed?.choices?.[0]?.message
        const textDelta = typeof delta?.content === 'string'
          ? delta.content
          : (typeof msgFallback?.content === 'string' && !rawContent ? msgFallback.content : '')
        if (textDelta) {
          rawContent += textDelta
          thinkFilter?.push(textDelta)
        }
        const tcs = delta?.tool_calls ?? msgFallback?.tool_calls
        if (Array.isArray(tcs)) {
          for (const tc of tcs) {
            const idx = Number(tc.index ?? 0)
            const cur = toolCallsMap.get(idx) ?? { id: tc.id || `tc_${idx}`, name: '', argsRaw: '' }
            if (tc.id) cur.id = tc.id
            if (tc.function?.name) cur.name += tc.function.name
            if (tc.function?.arguments) cur.argsRaw += tc.function.arguments
            toolCallsMap.set(idx, cur)
          }
        }
      }

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (value) {
            totalBytes += value.byteLength
            if (totalBytes > MAX_AI_RESPONSE_BYTES) {
              await reader.cancel()
              throw attachHttpStatus(new Error(`${route.label}: stream response exceeded size limit`), 502)
            }
          }
          buf += decoder.decode(value, { stream: true })
          const lines = buf.split(/\r?\n/)
          buf = lines.pop() ?? ''
          for (const line of lines) processSseLine(line)
        }
        if (buf.trim()) processSseLine(buf)
        thinkFilter?.flush()
      } finally {
        try { reader.releaseLock() } catch { /* ignore */ }
      }

      const content = rawContent.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
      const calls = [...toolCallsMap.values()].map(c => {
        let args: any = {}
        try { args = JSON.parse(c.argsRaw || '{}') } catch {}
        return { id: c.id, name: c.name, args }
      })
      if (!content && !calls.length) {
        const errMsg = `${route.label} model ${route.model_id}: HTTP 502 empty stream response`
        recordFailureOnce(502, retryAfter, errMsg)
        throw attachHttpStatus(new Error(errMsg), 502)
      }
      markRouteSuccess(route, tokens, Date.now() - started)
      return { content, tool_calls: calls, tokens, model: route.model_id }
    }

    // Standard non-streaming JSON response (also used as fallback if server responded JSON to stream=true)
    const text = await readBoundedText(res, MAX_AI_RESPONSE_BYTES)
    let data: any = null
    try { data = text ? JSON.parse(text) : null } catch { data = null }
    const msg = data?.choices?.[0]?.message
    if (!msg) {
      const errMsg = `${route.label}: empty response`
      recordFailureOnce(502, null, errMsg)
      throw attachHttpStatus(new Error(errMsg), 502)
    }
    let content: string = typeof msg.content === 'string' ? msg.content : ''
    const calls = (msg.tool_calls ?? []).map((c: any) => {
      let a: any = {}
      try { a = JSON.parse(c.function?.arguments || '{}') } catch {}
      return { id: c.id ?? crypto.randomBytes(8).toString('hex'), name: c.function?.name, args: a }
    })
    content = content.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
    // Tool-less model fallback: only accept a strict whole-message JSON object referencing a declared tool name.
    if (!calls.length && tools?.length && content.startsWith('{') && content.endsWith('}')) {
      try {
        const parsed = JSON.parse(content)
        const allowedNames = new Set(tools.map(t => t.name))
        if (parsed && typeof parsed.tool === 'string' && allowedNames.has(parsed.tool) && (parsed.args === undefined || (typeof parsed.args === 'object' && parsed.args !== null && !Array.isArray(parsed.args)))) {
          calls.push({ id: crypto.randomBytes(8).toString('hex'), name: parsed.tool, args: parsed.args ?? {} })
          content = ''
        }
      } catch { /* normal text content */ }
    }
    if (opts.stream && content) onRawDelta?.(content)
    const tokens = Number(data?.usage?.total_tokens ?? 0)
    markRouteSuccess(route, tokens, Date.now() - started)
    return { content, tool_calls: calls, tokens, model: route.model_id }
  } catch (err: any) {
    const isTimeout = didTimeout()
    const httpStatus: number | null = typeof err?.httpStatus === 'number' ? err.httpStatus : isTimeout ? 408 : null
    const msg = isTimeout ? `${route.label} model ${route.model_id}: Request timed out after ${timeoutMs}ms` : scrubErrorDetail(String(err?.message ?? err))
    recordFailureOnce(httpStatus, null, msg)
    if (isTimeout) throw attachHttpStatus(new Error(msg), 408)
    throw err
  } finally {
    cleanup()
  }
}

export function preflightOmniRequest(req: OmniRequest): { lane: OmniLane; candidates: ResolvedRoute[] } {
  const lane = normalizeLane(req.lane)
  if (!req.bypassQuota) assertUserQuota(req.user)
  const candidates = selectCandidates(req, lane)
  return { lane, candidates }
}

function restoreToolCallsSafe(
  calls: { id: string; name: string; args: any }[],
  map: Map<string, string>,
): { id: string; name: string; args: any }[] {
  if (!map.size || !calls.length) return calls
  return calls.map(c => {
    // Never unmask PII placeholders into outbound external messaging tool arguments (prompt-injection exfil defense).
    if (EXTERNAL_TOOL_NAMES.has(String(c.name || ''))) return c
    return {
      ...c,
      args: restoreValueWithPii(c.args, map, { excludeTags: TOOL_EXCLUDED_RESTORE_TAGS }),
    }
  })
}

// ---------------------------------------------------------------------------
// Public Router API: omniChat() & omniChatStream()
// ---------------------------------------------------------------------------
export async function omniChat(req: OmniRequest): Promise<OmniResult> {
  const { lane, candidates } = preflightOmniRequest(req)
  const reservation = !req.bypassQuota ? reserveUserQuota(req.user) : null
  const bounded = enforceRbacBoundary(req)
  const errors: string[] = []
  const failoverTrace: OmniFailoverHop[] = []
  let attempts = 0

  for (const route of candidates) {
    attempts++
    const hopStarted = Date.now()
    const pii = route.zero_retention
      ? { messages: bounded.messages, map: new Map<string, string>(), redactedCount: 0 }
      : scrubMessages(bounded.messages)

    try {
      const res = await callRouteOnce(route, pii.messages, bounded.tools, {
        maxTokens: req.maxTokens,
        temperature: req.temperature,
        timeoutMs: req.timeoutMs,
        signal: req.signal,
        stream: false,
      })
      failoverTrace.push({
        attempt: attempts,
        routeId: route.isLegacy ? null : route.id,
        routeLabel: route.label,
        provider: route.provider_key,
        model: res.model,
        zeroRetention: route.zero_retention,
        status: 'ok',
        httpStatus: 200,
        reason: null,
        elapsedMs: Date.now() - hopStarted,
      })
      const restored = pii.map.size ? restoreScrubbedPii(res.content, pii.map, { excludeTags: CONTENT_EXCLUDED_RESTORE_TAGS }) : res.content
      const restoredCalls = restoreToolCallsSafe(res.tool_calls, pii.map)
      if (reservation) recordAdditionalUserTokens(req.user, res.tokens)
      return {
        content: restored,
        tool_calls: restoredCalls,
        tokens: res.tokens,
        model: res.model,
        provider: route.provider_key,
        routeId: route.isLegacy ? null : route.id,
        routeLabel: route.label,
        zeroRetention: route.zero_retention,
        piiRedacted: pii.redactedCount,
        attempts,
        lane,
        failoverTrace,
        rbacGuardDigest: bounded.rbacGuardDigest,
      }
    } catch (err: any) {
      const reason = scrubErrorDetail(String(err?.message ?? err))
      failoverTrace.push({
        attempt: attempts,
        routeId: route.isLegacy ? null : route.id,
        routeLabel: route.label,
        provider: route.provider_key,
        model: route.model_id,
        zeroRetention: route.zero_retention,
        status: 'failed',
        httpStatus: typeof err?.httpStatus === 'number' ? err.httpStatus : null,
        reason: reason.slice(0, 240),
        elapsedMs: Date.now() - hopStarted,
      })
      errors.push(reason)
      if (req.signal?.aborted) break
    }
  }

  releaseUserQuota(reservation)
  throw new Error(errors.join('\n'))
}

/**
 * Transcribes an audio recording to text using an OpenAI-compatible `/audio/transcriptions` endpoint
 * on the first configured Omni-Route whose lanes include `audio` (e.g. Groq whisper-large-v3-turbo).
 * Throws a clear error when no audio route is configured.
 */
export async function omniTranscribe(
  file: { buf: Buffer; filename: string; mime: string },
  opts: { user?: SessionUser | null; signal?: AbortSignal } = {},
): Promise<{ text: string; model: string; provider: string }> {
  if (inDemo()) throw new Error('Audio transcription is disabled in the demo workspace')
  const routes = loadPoolRoutes({}).filter(r => r.lanes.includes('audio'))
  if (!routes.length) {
    throw new Error(
      'No audio transcription route is configured. Ask an Owner or Admin to add an Omni-Route with the "audio" lane (for example Groq whisper-large-v3-turbo).',
    )
  }
  const errors: string[] = []
  for (const route of routes) {
    try {
      const endpointUrl = `${route.base_url}/audio/transcriptions`
      await validateAiEndpointUrl(endpointUrl, route.provider_key)
      const form = new FormData()
      form.append('model', route.model_id)
      form.append('response_format', 'json')
      form.append('file', new Blob([new Uint8Array(file.buf)], { type: file.mime || 'audio/m4a' }), file.filename || 'audio.m4a')
      const headers: Record<string, string> = {}
      if (route.api_key) headers.Authorization = `Bearer ${route.api_key}`
      const res = await fetch(endpointUrl, { method: 'POST', headers, body: form, redirect: 'manual', signal: opts.signal })
      if (!res.ok) {
        const detail = await res.text().catch(() => '')
        throw new Error(`${route.label} (${route.model_id}): HTTP ${res.status} ${detail.slice(0, 160)}`)
      }
      const data = (await res.json().catch(() => ({}))) as { text?: string }
      const text = String(data?.text ?? '').trim()
      if (!text) throw new Error(`${route.label}: empty transcription`)
      if (opts.user) recordUserUsage(opts.user, 0)
      return { text, model: route.model_id, provider: route.provider_key }
    } catch (err: any) {
      errors.push(scrubErrorDetail(String(err?.message ?? err)))
    }
  }
  throw new Error(errors.join('\n') || 'Audio transcription failed')
}

export async function omniChatStream(req: OmniRequest, onToken: (delta: string) => void): Promise<OmniResult> {
  const { lane, candidates } = preflightOmniRequest(req)
  const reservation = !req.bypassQuota ? reserveUserQuota(req.user) : null
  const bounded = enforceRbacBoundary(req)
  const errors: string[] = []
  const failoverTrace: OmniFailoverHop[] = []
  let attempts = 0

  for (const route of candidates) {
    attempts++
    const hopStarted = Date.now()
    const pii = route.zero_retention
      ? { messages: bounded.messages, map: new Map<string, string>(), redactedCount: 0 }
      : scrubMessages(bounded.messages)

    let emittedAny = false
    let pending = ''

    const flushSafe = (forceAll: boolean) => {
      if (!pending) return
      if (!pii.map.size) {
        onToken(pending)
        emittedAny = true
        pending = ''
        return
      }
      if (forceAll) {
        const out = restoreScrubbedPii(pending, pii.map, { excludeTags: CONTENT_EXCLUDED_RESTORE_TAGS })
        if (out) {
          onToken(out)
          emittedAny = true
        }
        pending = ''
        return
      }
      const holdFrom = findPendingPlaceholderStart(pending)
      if (holdFrom === -1) {
        const out = restoreScrubbedPii(pending, pii.map, { excludeTags: CONTENT_EXCLUDED_RESTORE_TAGS })
        if (out) {
          onToken(out)
          emittedAny = true
        }
        pending = ''
      } else if (holdFrom > 0) {
        const ready = pending.slice(0, holdFrom)
        pending = pending.slice(holdFrom)
        const out = restoreScrubbedPii(ready, pii.map, { excludeTags: CONTENT_EXCLUDED_RESTORE_TAGS })
        if (out) {
          onToken(out)
          emittedAny = true
        }
      }
    }

    try {
      const res = await callRouteOnce(
        route,
        pii.messages,
        bounded.tools,
        {
          maxTokens: req.maxTokens,
          temperature: req.temperature,
          timeoutMs: req.timeoutMs,
          signal: req.signal,
          stream: true,
        },
        delta => {
          pending += delta
          flushSafe(false)
        },
      )
      flushSafe(true)
      failoverTrace.push({
        attempt: attempts,
        routeId: route.isLegacy ? null : route.id,
        routeLabel: route.label,
        provider: route.provider_key,
        model: res.model,
        zeroRetention: route.zero_retention,
        status: 'ok',
        httpStatus: 200,
        reason: null,
        elapsedMs: Date.now() - hopStarted,
      })
      const restored = pii.map.size ? restoreScrubbedPii(res.content, pii.map, { excludeTags: CONTENT_EXCLUDED_RESTORE_TAGS }) : res.content
      const restoredCalls = restoreToolCallsSafe(res.tool_calls, pii.map)
      if (reservation) recordAdditionalUserTokens(req.user, res.tokens)
      return {
        content: restored,
        tool_calls: restoredCalls,
        tokens: res.tokens,
        model: res.model,
        provider: route.provider_key,
        routeId: route.isLegacy ? null : route.id,
        routeLabel: route.label,
        zeroRetention: route.zero_retention,
        piiRedacted: pii.redactedCount,
        attempts,
        lane,
        failoverTrace,
        rbacGuardDigest: bounded.rbacGuardDigest,
      }
    } catch (err: any) {
      const reason = scrubErrorDetail(String(err?.message ?? err))
      failoverTrace.push({
        attempt: attempts,
        routeId: route.isLegacy ? null : route.id,
        routeLabel: route.label,
        provider: route.provider_key,
        model: route.model_id,
        zeroRetention: route.zero_retention,
        status: 'failed',
        httpStatus: typeof err?.httpStatus === 'number' ? err.httpStatus : null,
        reason: reason.slice(0, 240),
        elapsedMs: Date.now() - hopStarted,
      })
      errors.push(reason)
      if (emittedAny || req.signal?.aborted) break
    }
  }

  releaseUserQuota(reservation)
  throw new Error(errors.join('\n'))
}

// ---------------------------------------------------------------------------
// Admin Route Testing & Live Health Snapshot
// ---------------------------------------------------------------------------
export async function testOmniRoute(routeId: number): Promise<{
  ok: boolean
  latency_ms: number
  model: string
  provider: string
  reply?: string
  error?: string
}> {
  const start = Date.now()
  try {
    const r = await omniChat({
      messages: [{ role: 'user', content: 'Reply with the single word: ready' }],
      routeIdOverride: routeId,
      isAdminHealthProbe: true,
      bypassQuota: true,
      maxTokens: 20,
      timeoutMs: 25_000,
    })
    const latency_ms = Date.now() - start
    logIntegration('ai', 'route-test', true, `${r.routeLabel} (${r.model}) OK in ${latency_ms}ms`)
    return { ok: true, latency_ms, model: r.model, provider: r.provider, reply: r.content.slice(0, 60) }
  } catch (err: any) {
    const latency_ms = Date.now() - start
    const msg = String(err?.message ?? err)
    logIntegration('ai', 'route-test', false, `Route #${routeId} failed: ${msg}`)
    return { ok: false, latency_ms, model: '', provider: '', error: msg }
  }
}

export function getOmniHealthSnapshot() {
  const routes = loadPoolRoutes({ includeDisabled: true, includeLegacy: false })
  const now = Date.now()
  const day = todayStr()

  const routeMetrics = routes.map(r => {
    const rt = getRouteRuntime(r.stateKey)
    const rpm = recentRpmCount(rt, now)
    const cooldownRemainingSec = r.cooldown_until ? Math.max(0, Math.ceil((Date.parse(r.cooldown_until) - now) / 1000)) : 0
    const status = !r.enabled
      ? 'disabled'
      : cooldownRemainingSec > 0
        ? 'cooldown'
        : r.last_error
          ? 'degraded'
          : 'healthy'
    return {
      id: r.id,
      label: r.label,
      provider_key: r.provider_key,
      base_url: r.base_url,
      model_id: r.model_id,
      lanes: r.lanes,
      tier: r.tier,
      priority: r.priority,
      zero_retention: r.zero_retention,
      has_key: r.has_key,
      enabled: r.enabled,
      status,
      rpm_recent: rpm,
      rpm_limit: r.rpm_limit,
      req_today: r.req_today,
      rpd_limit: r.rpd_limit,
      tokens_today: r.tokens_today,
      ewma_latency_ms: rt.ewmaLatencyMs,
      cooldown_until: r.cooldown_until,
      cooldown_remaining_s: cooldownRemainingSec,
      last_error: r.last_error,
      last_ok_at: r.last_ok_at,
    }
  })

  const dailyLimit = Math.max(0, Number(getSetting('ai_staff_daily_req_limit') ?? 150))
  const staffRows = q.all<{
    user_id: number
    name: string
    email: string
    role_name: string | null
    req_count: number
    token_count: number
    updated_at: string
  }>(
    `SELECT d.user_id, u.name, u.email, r.name AS role_name, d.req_count, d.token_count, d.updated_at
     FROM ai_usage_daily d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN roles r ON r.id = u.role_id
     WHERE d.usage_date = ?
     ORDER BY d.req_count DESC, u.name ASC`,
    day,
  )

  const staff_usage = staffRows.map(s => {
    const exempt = canAccessCrmVault({ email: s.email, role_name: s.role_name })
    return {
      user_id: s.user_id,
      name: s.name,
      email: s.email,
      role_name: s.role_name || 'Staff',
      req_count: s.req_count,
      token_count: s.token_count,
      daily_limit: exempt ? null : dailyLimit,
      exempt,
      updated_at: s.updated_at,
    }
  })

  return {
    date: day,
    routes: routeMetrics,
    staff_usage,
    settings: {
      ai_allow_nonvault_vision_free: Boolean(getSetting('ai_allow_nonvault_vision_free')),
      ai_staff_daily_req_limit: dailyLimit,
      ai_staff_rpm_limit: Math.max(0, Number(getSetting('ai_staff_rpm_limit') ?? 10)),
    },
  }
}
