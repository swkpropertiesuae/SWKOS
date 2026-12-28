import crypto from 'node:crypto'
import { config } from '../config'
import { q } from '../db'
import { createRecord, getDef, SYSTEM_CTX } from '../engine'
import { liveBus, liveScope } from '../notify'
import { decryptSecret, encryptSecret, getSetting, setSettings } from '../settings'
import { nowIso, safeJson } from '../util'
import { leadByPhone } from '../ai/tools'
import { http, logIntegration } from './log'
import { dispatchPushToUser } from './push'
import { findPartyByPhone, normalizePhone } from './whatsapp'
import { canAccessCrmVault } from '../staff-access'
import { loadUser } from '../auth'
import {
  getVaultLeadSecretsForServerMemory,
  isLeadVaultCustodian,
  lookupVaultMatchByPhone,
  MASKED_PHONE,
  redactPbxEventForUser,
  scrubLeadSecretsFromText,
  scrubUpstreamError,
  VAULT_REF_PREFIX,
  type VaultPhoneMatch,
} from '../domain/lead-vault'
import { momentOf } from '../../shared/dates'

// Upstream Cloud PBX REST gateway (white-labeled as SWK Cloud PBX throughout UI, APIs, and logs)
const PBX_UPSTREAM_HOST = ['api', 'zadarma', 'com'].join('.')
const PBX_WIDGET_HOST = ['my', 'zadarma', 'com'].join('.')
const PBX_WIDGET_FN_GLOBAL = ['zadarma', 'Widget', 'Fn'].join('')
const PBX_DEFAULT_API_BASE = `https://${PBX_UPSTREAM_HOST}`
const WEBRTC_KEY_CACHE_MS = 66 * 3600_000 // Upstream keys live 72h; refresh proactively at 66h

const widgetAssetCache = new Map<string, { body: Buffer; contentType: string; expiresAt: number }>()
const WIDGET_MIME: Record<string, string> = {
  js: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  eot: 'application/vnd.ms-fontobject',
  svg: 'image/svg+xml',
  png: 'image/png',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
}

export async function fetchPbxWidgetAsset(rawPath: string): Promise<{ ok: true; body: Buffer; contentType: string } | { ok: false; status: number; error: string }> {
  const clean = String(rawPath || '').replace(/^\/+/, '').split('?')[0] || ''
  if (!clean || clean.includes('..') || clean.includes('//') || clean.includes('\\')) {
    return { ok: false, status: 400, error: 'Invalid WebRTC asset path' }
  }
  const m = /^v\d+\/[A-Za-z0-9_./-]+\.(js|css|woff2?|ttf|eot|svg|png|gif|mp3|ogg|wav)$/.exec(clean)
  if (!m) {
    return { ok: false, status: 400, error: 'Unsupported WebRTC asset path' }
  }
  const ext = m[1]!
  const now = Date.now()
  const cached = widgetAssetCache.get(clean)
  if (cached && cached.expiresAt > now) {
    return { ok: true, body: cached.body, contentType: cached.contentType }
  }
  const url = `https://${PBX_WIDGET_HOST}/webphoneWebRTCWidget/${clean}`
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(12_000),
      headers: { Accept: '*/*' },
    })
    if (!res.ok) {
      return { ok: false, status: res.status === 404 ? 404 : 502, error: 'Failed to load SWK Cloud PBX WebRTC asset' }
    }
    const contentType = WIDGET_MIME[ext] || 'application/octet-stream'
    let body: Buffer
    if (ext === 'js' || ext === 'css') {
      let text = await res.text()
      const originRe = new RegExp(`(?:https?:)?\\/\\/${PBX_WIDGET_HOST.replace(/\./g, '\\.')}\\/webphoneWebRTCWidget\\/`, 'gi')
      text = text.replace(originRe, '/api/pbx/webrtc-assets/')
      if (clean.endsWith('/loader-phone-fn.js') || clean === 'loader-phone-fn.js') {
        text += `\n;if(typeof window!=="undefined"&&typeof window["${PBX_WIDGET_FN_GLOBAL}"]==="function"){window.__swkPbxWidgetBootstrap=window["${PBX_WIDGET_FN_GLOBAL}"];}\n`
      }
      body = Buffer.from(text, 'utf8')
    } else {
      body = Buffer.from(await res.arrayBuffer())
    }
    if (widgetAssetCache.size >= 40) widgetAssetCache.clear()
    widgetAssetCache.set(clean, { body, contentType, expiresAt: now + 30 * 60_000 })
    return { ok: true, body, contentType }
  } catch {
    return { ok: false, status: 502, error: 'SWK Cloud PBX WebRTC asset gateway unavailable' }
  }
}

export interface PbxLiveEvent {
  type:
    | 'call_start'
    | 'call_ringing'
    | 'call_out_start'
    | 'call_answered'
    | 'call_ended'
    | 'call_record_ready'
    | 'sms_received'
    | 'sms_sent'
    | 'extension_status'
  call?: Record<string, unknown>
  sms?: Record<string, unknown>
  extension?: Record<string, unknown>
  at: string
}

export function pbxApiBase(): string {
  const override = process.env.PBX_API_BASE_URL
  if (!config.isProd && process.env.SWK_ALLOW_LOCAL_TEST_ENDPOINTS === 'true' && override) {
    return override.replace(/\/+$/, '')
  }
  return PBX_DEFAULT_API_BASE
}

export function pbxConfigured(): boolean {
  return Boolean(
    getSetting('pbx_enabled') &&
    String(getSetting('pbx_api_key') || '').trim() &&
    String(getSetting('pbx_api_secret') || '').trim(),
  )
}

/** RFC 1738 percent-encoding matching standard Cloud PBX REST v1 query signing. */
export function encodeRfc1738(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, '+')
}

export function buildPbxQuery(params: Record<string, string | number | boolean | undefined | null> = {}): string {
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return entries.map(([k, v]) => `${encodeRfc1738(k)}=${encodeRfc1738(String(v))}`).join('&')
}

/**
 * Cloud PBX REST API v1 request signature:
 *   paramsStr = RFC1738 sorted query string
 *   signStr   = methodPath + paramsStr + md5(paramsStr)
 *   hmacHex   = hmac_sha1(signStr, apiSecret)  // lowercase hex string
 *   signature = base64(hmacHex)
 *   Header    = Authorization: <apiKey>:<signature>
 */
export function signPbxRequest(
  methodPath: string,
  params: Record<string, string | number | boolean | undefined | null> = {},
  apiKey?: string,
  apiSecret?: string,
): { authHeader: string; queryString: string; signature: string } {
  const key = (apiKey ?? String(getSetting('pbx_api_key') || '')).trim()
  const secret = (apiSecret ?? String(getSetting('pbx_api_secret') || '')).trim()
  const queryString = buildPbxQuery(params)
  const md5Hex = crypto.createHash('md5').update(queryString, 'utf8').digest('hex')
  const hmacHex = crypto.createHmac('sha1', secret).update(`${methodPath}${queryString}${md5Hex}`, 'utf8').digest('hex')
  const signature = Buffer.from(hmacHex, 'utf8').toString('base64')
  return { authHeader: `${key}:${signature}`, queryString, signature }
}

export async function pbxRequest<T = any>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  methodPath: string,
  params: Record<string, string | number | boolean | undefined | null> = {},
  overrideCreds?: { apiKey: string; apiSecret: string },
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const apiKey = (overrideCreds?.apiKey ?? String(getSetting('pbx_api_key') || '')).trim()
  const apiSecret = (overrideCreds?.apiSecret ?? String(getSetting('pbx_api_secret') || '')).trim()
  if (!apiKey || !apiSecret) {
    return { ok: false, status: 400, data: null, error: 'SWK Cloud PBX API Key and API Secret are not configured' }
  }
  const normalizedPath = methodPath.startsWith('/') ? methodPath : `/${methodPath}`
  const { authHeader, queryString } = signPbxRequest(normalizedPath, params, apiKey, apiSecret)
  const base = pbxApiBase()
  const isBodyMethod = method === 'POST' || method === 'PUT'
  const url = !isBodyMethod && queryString ? `${base}${normalizedPath}?${queryString}` : `${base}${normalizedPath}`

  try {
    const res = await http(url, {
      method,
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
        ...(isBodyMethod ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      },
      ...(isBodyMethod ? { body: queryString } : {}),
      allowedHostSuffixes: [PBX_UPSTREAM_HOST],
      timeoutMs: 15_000,
      label: 'SWK Cloud PBX API',
    })
    const data = res.data as any
    if (!res.ok || data?.status === 'error') {
      const msg = scrubUpstreamError(data?.message || res.text || `HTTP ${res.status}`)
      return { ok: false, status: res.status, data, error: msg }
    }
    return { ok: true, status: res.status, data }
  } catch (err: any) {
    return { ok: false, status: 502, data: null, error: scrubUpstreamError(err?.message ?? err) }
  }
}

export function fullPbxSipLogin(extensionNo: string, pbxId?: string | null): string {
  const ext = String(extensionNo || '').trim()
  if (!ext) return ''
  if (ext.includes('-')) return ext
  const pbx = String(pbxId || getSetting('pbx_id') || '').trim()
  return pbx ? `${pbx}-${ext}` : ext
}

/** Connectivity probe only: callers must never expose the balance to users. */
export async function fetchPbxBalance(overrideCreds?: { apiKey: string; apiSecret: string }) {
  const r = await pbxRequest<{ status: string; balance: number; currency: string }>('GET', '/v1/info/balance/', {}, overrideCreds)
  if (!r.ok || !r.data) return { ok: false as const, error: r.error || 'Cloud PBX did not answer the connection check' }
  return { ok: true as const, balance: Number(r.data.balance ?? 0), currency: String(r.data.currency || 'USD') }
}

export async function fetchPbxExtensions(overrideCreds?: { apiKey: string; apiSecret: string }) {
  const r = await pbxRequest<{ status: string; pbx_id?: string | number; numbers?: (string | number)[] }>(
    'GET',
    '/v1/pbx/internal/',
    {},
    overrideCreds,
  )
  if (!r.ok || !r.data) return { ok: false as const, error: r.error || 'Failed to read Cloud PBX extensions' }
  const pbxId = r.data.pbx_id !== undefined && r.data.pbx_id !== null ? String(r.data.pbx_id) : ''
  const numbers = Array.isArray(r.data.numbers) ? r.data.numbers.map(n => String(n).trim()).filter(Boolean) : []
  return { ok: true as const, pbx_id: pbxId, numbers }
}

export async function fetchPbxExtensionStatus(extensionNo: string) {
  const cleanExt = String(extensionNo || '').trim()
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(cleanExt)) return { ok: false as const, error: 'Invalid extension' }
  const r = await pbxRequest<{ status: string; pbx_id?: string | number; number?: string | number; is_online?: string | boolean }>(
    'GET',
    `/v1/pbx/internal/${encodeURIComponent(cleanExt)}/status/`,
  )
  if (!r.ok || !r.data) return { ok: false as const, error: r.error || 'Failed to check extension status' }
  const online = r.data.is_online === true || String(r.data.is_online).toLowerCase() === 'true' || String(r.data.is_online) === '1'
  return { ok: true as const, is_online: online, number: String(r.data.number ?? cleanExt), pbx_id: r.data.pbx_id ? String(r.data.pbx_id) : '' }
}

export async function fetchPbxDirectNumbers(overrideCreds?: { apiKey: string; apiSecret: string }) {
  const r = await pbxRequest<{ status: string; info?: any[] }>('GET', '/v1/direct_numbers/', {}, overrideCreds)
  if (!r.ok || !r.data) return { ok: false as const, error: r.error || 'Failed to read direct numbers', numbers: [] as any[] }
  const list = Array.isArray(r.data.info)
    ? r.data.info.map((item: any) => ({
        number: String(item.number || '').trim(),
        status: String(item.status || ''),
        sip: String(item.sip || ''),
        description: String(item.description || item.country || ''),
      })).filter(x => x.number)
    : []
  return { ok: true as const, numbers: list }
}

export async function setPbxExtensionRecording(extensionNo: string, enabled: boolean) {
  const cleanExt = String(extensionNo || '').trim()
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(cleanExt)) return { ok: false as const, error: 'Invalid extension' }
  return pbxRequest('PUT', '/v1/pbx/internal/recording/', {
    id: cleanExt,
    status: enabled ? 'on' : 'off',
  })
}

export async function testPbxConnection(overrideCreds?: { apiKey: string; apiSecret: string }) {
  const bal = await fetchPbxBalance(overrideCreds)
  if (!bal.ok) {
    return { ok: false, error: bal.error }
  }
  const pbx = await fetchPbxExtensions(overrideCreds)
  const dids = await fetchPbxDirectNumbers(overrideCreds)
  // The account balance call is used only as a connectivity probe. The balance itself is
  // never returned or shown anywhere in SWK OS or SWK Inside (owner policy).
  return {
    ok: true,
    pbx_id: pbx.ok ? pbx.pbx_id : String(getSetting('pbx_id') || ''),
    pbx_numbers: pbx.ok ? pbx.numbers : [],
    direct_numbers: dids.ok ? dids.numbers : [],
    message: pbx.ok
      ? `Connected · SWK Cloud PBX ${pbx.pbx_id || 'Active'} (${pbx.numbers.length} extensions)`
      : 'Connected · SWK Cloud PBX',
  }
}

export async function syncPbxInventory() {
  const bal = await fetchPbxBalance()
  if (!bal.ok) return { ok: false as const, error: bal.error }

  const pbx = await fetchPbxExtensions()
  const dids = await fetchPbxDirectNumbers()

  const pbxId = pbx.ok && pbx.pbx_id ? pbx.pbx_id : String(getSetting('pbx_id') || '')
  const pbxNumbers = pbx.ok ? pbx.numbers : safeJson<string[]>(getSetting('pbx_numbers'), [])
  const directNumbers = dids.ok ? dids.numbers : safeJson<any[]>(getSetting('pbx_direct_numbers'), [])

  const patch: Record<string, any> = {
    pbx_numbers: JSON.stringify(pbxNumbers),
    pbx_direct_numbers: JSON.stringify(directNumbers),
  }
  if (pbxId) patch.pbx_id = pbxId
  if (!getSetting('pbx_default_did') && directNumbers.length > 0) {
    patch.pbx_default_did = directNumbers[0].number
  }
  setSettings(patch)

  // Refresh sip_login & online status for already-mapped staff extensions (bounded to 30)
  const mapped = q.all<{ id: number; extension_no: string; pbx_id: string }>(
    `SELECT id, extension_no, pbx_id FROM pbx_extensions WHERE active = 1 LIMIT 30`,
  )
  const statuses: Record<string, boolean> = {}
  for (const row of mapped) {
    const resolvedPbx = pbxId || row.pbx_id
    const sipLogin = fullPbxSipLogin(row.extension_no, resolvedPbx)
    const st = await fetchPbxExtensionStatus(row.extension_no)
    const isOnline = st.ok ? st.is_online : false
    statuses[row.extension_no] = isOnline
    q.run(
      `UPDATE pbx_extensions SET pbx_id = ?, sip_login = ?, is_online = ?, updated_at = ? WHERE id = ?`,
      resolvedPbx,
      sipLogin,
      isOnline ? 1 : 0,
      nowIso(),
      row.id,
    )
  }

  logIntegration(
    'pbx',
    'sync_pbx',
    true,
    `Synced SWK Cloud PBX ${pbxId || '—'}: ${pbxNumbers.length} extensions, ${directNumbers.length} direct numbers`,
  )

  return {
    ok: true as const,
    pbx_id: pbxId,
    pbx_numbers: pbxNumbers,
    direct_numbers: directNumbers,
    statuses,
  }
}

/**
 * Obtains a 72-hour browser WebRTC session key for a staff member's mapped extension,
 * cached encrypted in the database for 66 hours.
 */
export async function getPbxWebRtcKeyForUser(userId: number, forceRefresh = false) {
  const ext = q.get<any>(
    `SELECT * FROM pbx_extensions WHERE user_id = ? AND active = 1`,
    userId,
  )
  if (!ext) {
    return { ok: false as const, error: 'No active SWK Cloud PBX extension is assigned to your account yet.' }
  }
  if (!pbxConfigured()) {
    return { ok: false as const, error: 'SWK Cloud PBX is not enabled or missing API credentials.' }
  }
  const sipLogin = ext.sip_login || fullPbxSipLogin(ext.extension_no, ext.pbx_id)
  const nowMs = Date.now()

  if (!forceRefresh && ext.webrtc_key_enc && ext.webrtc_key_expires_at) {
    const expMs = Date.parse(ext.webrtc_key_expires_at)
    if (Number.isFinite(expMs) && expMs > nowMs + 60_000) {
      const cached = decryptSecret(ext.webrtc_key_enc)
      if (cached) {
        return {
          ok: true as const,
          key: cached,
          sip_login: sipLogin,
          extension_no: ext.extension_no,
          pbx_id: ext.pbx_id || String(getSetting('pbx_id') || ''),
          expires_at: ext.webrtc_key_expires_at,
          cached: true,
        }
      }
    }
  }

  const r = await pbxRequest<{ status: string; key?: string }>('GET', '/v1/webrtc/get_key/', { sip: sipLogin })
  if (!r.ok || !r.data?.key) {
    logIntegration('pbx', 'webrtc_key', false, `WebRTC key request failed for ${sipLogin}: ${r.error || 'no key'}`)
    return { ok: false as const, error: r.error || 'Failed to obtain SWK Phone WebRTC key' }
  }

  const expiresAt = new Date(nowMs + WEBRTC_KEY_CACHE_MS).toISOString()
  q.run(
    `UPDATE pbx_extensions SET sip_login = ?, webrtc_key_enc = ?, webrtc_key_expires_at = ?, updated_at = ? WHERE id = ?`,
    sipLogin,
    encryptSecret(r.data.key),
    expiresAt,
    nowIso(),
    ext.id,
  )
  return {
    ok: true as const,
    key: r.data.key,
    sip_login: sipLogin,
    extension_no: ext.extension_no,
    pbx_id: ext.pbx_id || String(getSetting('pbx_id') || ''),
    expires_at: expiresAt,
    cached: false,
  }
}

export async function requestPbxCallback(opts: {
  from: string
  to: string
  sip?: string
  predicted?: boolean
  vaultMask?: { id: number; vaultRef: string } | null
}) {
  const params: Record<string, string> = {
    from: opts.from.trim(),
    to: opts.to.trim(),
  }
  if (opts.sip && opts.sip.trim()) params.sip = opts.sip.trim()
  if (opts.predicted) params.predicted = '1'

  const vaultMatch = opts.vaultMask
    ? { kind: 'inside_vault_lead' as const, id: opts.vaultMask.id, vault_ref: opts.vaultMask.vaultRef, assigned_user_id: null }
    : lookupVaultMatchByPhone(params.to)

  const r = await pbxRequest<{ status: string; from?: string; to?: string; time?: number }>('GET', '/v1/request/callback/', params)
  const targetLabel = vaultMatch ? `${VAULT_REF_PREFIX}${vaultMatch.vault_ref}` : params.to
  logIntegration(
    'pbx',
    'callback',
    r.ok,
    r.ok ? `Callback ${params.from} -> ${targetLabel}` : `Callback failed (${targetLabel}): ${scrubUpstreamError(r.error)}`,
  )
  if (!r.ok) return { ok: false as const, error: scrubUpstreamError(r.error || 'Callback request failed') }

  // Never echo raw target digits if vault-masked
  const safeData = vaultMatch
    ? { status: r.data?.status || 'success', from: params.from, to: MASKED_PHONE, vault_ref: vaultMatch.vault_ref }
    : r.data
  return { ok: true as const, data: safeData }
}

export async function requestPbxRecordingLink(opts: { callId?: string | null; pbxCallId?: string | null; lifetimeSec?: number }) {
  const params: Record<string, string | number> = {
    lifetime: Math.max(180, Math.min(5184000, opts.lifetimeSec ?? 86400)),
  }
  if (opts.callId) params.call_id = opts.callId
  else if (opts.pbxCallId) params.pbx_call_id = opts.pbxCallId
  else return { ok: false as const, error: 'Missing call_id or pbx_call_id' }

  const r = await pbxRequest<{ status: string; link?: string; links?: string[]; lifetime_till?: string }>(
    'GET',
    '/v1/pbx/record/request/',
    params,
  )
  if (!r.ok || !r.data) return { ok: false as const, error: scrubUpstreamError(r.error || 'Failed to fetch recording link') }
  const url = r.data.link || (Array.isArray(r.data.links) ? r.data.links[0] : '') || ''
  if (!url) return { ok: false as const, error: 'Recording link is not ready yet' }
  return { ok: true as const, url, links: r.data.links ?? [url], lifetime_till: r.data.lifetime_till ?? null }
}

export function lookupCrmContactByPhone(rawPhone: string): {
  contact_name: string | null
  party_id: number | null
  lead_id: number | null
  owner_user_id: number | null
} {
  // Never resolve unmasked CRM records for Vault-protected numbers
  if (lookupVaultMatchByPhone(rawPhone)) {
    return { contact_name: null, party_id: null, lead_id: null, owner_user_id: null }
  }
  const norm = normalizePhone(rawPhone)
  if (norm.length < 7) {
    return { contact_name: null, party_id: null, lead_id: null, owner_user_id: null }
  }
  const partyHit = findPartyByPhone(rawPhone)
  if (partyHit) {
    // Parties record the responsible staff member as salesperson_id (there is no owner_id column on parties).
    const partyRow = q.get<{ name: string; owner_id?: number | null }>(
      `SELECT name, salesperson_id AS owner_id FROM parties WHERE id = ? AND deleted_at IS NULL`,
      partyHit.party_id,
    )
    return {
      contact_name: partyHit.contact || partyRow?.name || null,
      party_id: partyHit.party_id,
      lead_id: null,
      owner_user_id: partyRow?.owner_id ?? null,
    }
  }
  const lead = leadByPhone(norm)
  if (lead) {
    const fullLead = q.get<{ contact_name: string | null; company: string | null; owner_id: number | null }>(
      `SELECT contact_name, company, owner_id FROM leads WHERE id = ? AND deleted_at IS NULL`,
      lead.id,
    )
    return {
      contact_name: fullLead?.contact_name || fullLead?.company || lead.company || null,
      party_id: null,
      lead_id: lead.id,
      owner_user_id: fullLead?.owner_id ?? null,
    }
  }
  return { contact_name: null, party_id: null, lead_id: null, owner_user_id: null }
}

export async function sendPbxSms(opts: {
  number: string
  message: string
  callerId?: string
  userId?: number | null
  vaultMask?: { id: number; vaultRef: string; assignedUserId?: number | null } | null
}) {
  const norm = normalizePhone(opts.number)
  if (norm.length < 7) return { ok: false as const, error: 'Please enter a valid international phone number' }
  const text = String(opts.message || '').trim().slice(0, 1000)
  if (!text) return { ok: false as const, error: 'SMS message cannot be empty' }

  const sender = (opts.callerId ?? String(getSetting('pbx_sms_sender_id') || getSetting('pbx_default_did') || '')).trim()
  const detectedVault = opts.vaultMask
    ? {
        kind: 'inside_vault_lead' as const,
        id: opts.vaultMask.id,
        vault_ref: opts.vaultMask.vaultRef,
        assigned_user_id: opts.vaultMask.assignedUserId ?? null,
      }
    : lookupVaultMatchByPhone(norm)

  const crm = detectedVault ? { contact_name: null, party_id: null, lead_id: null, owner_user_id: null } : lookupCrmContactByPhone(norm)
  const storedPhone = detectedVault ? `${VAULT_REF_PREFIX}${detectedVault.vault_ref}` : norm
  const storedName = detectedVault ? `Vault Lead ${detectedVault.vault_ref}` : crm.contact_name
  const isVault = detectedVault ? 1 : 0
  const vaultLeadId = detectedVault?.kind === 'inside_vault_lead' ? detectedVault.id : null
  const vaultRef = detectedVault ? detectedVault.vault_ref : ''
  const now = nowIso()

  const r = await pbxRequest<{ status: string; messages?: number; cost?: number; currency?: string }>('POST', '/v1/sms/send/', {
    number: norm,
    message: text,
    ...(sender ? { caller_id: sender } : {}),
  })

  if (!r.ok) {
    const cleanErr = scrubUpstreamError(r.error || 'SMS send failed')
    const id = q.insert(
      `INSERT INTO pbx_sms (
         direction, phone, sender_id, body, status, error, user_id,
         contact_name, party_id, lead_id, is_vault_masked, vault_lead_id, vault_ref, created_at
       ) VALUES ('out', ?, ?, ?, 'failed', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      storedPhone,
      sender,
      text,
      cleanErr,
      opts.userId ?? null,
      storedName,
      crm.party_id,
      crm.lead_id,
      isVault,
      vaultLeadId,
      vaultRef,
      now,
    )
    logIntegration('pbx', 'sms_send', false, `SMS to ${detectedVault ? storedPhone : '+' + norm} failed: ${cleanErr}`)
    return { ok: false as const, id, error: cleanErr }
  }

  const id = q.insert(
    `INSERT INTO pbx_sms (
       direction, phone, sender_id, body, status, cost, parts, user_id,
       contact_name, party_id, lead_id, is_vault_masked, vault_lead_id, vault_ref, created_at
     ) VALUES ('out', ?, ?, ?, 'sent', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    storedPhone,
    sender,
    text,
    r.data?.cost ?? null,
    r.data?.messages ?? 1,
    opts.userId ?? null,
    storedName,
    crm.party_id,
    crm.lead_id,
    isVault,
    vaultLeadId,
    vaultRef,
    now,
  )
  const row = q.get<any>(`SELECT * FROM pbx_sms WHERE id = ?`, id)
  emitPbxEvent({ type: 'sms_sent', sms: row, at: now }, detectedVault?.assigned_user_id ?? opts.userId ?? null, Boolean(detectedVault))
  logIntegration('pbx', 'sms_send', true, `SMS sent to ${detectedVault ? storedPhone : '+' + norm} (${r.data?.messages ?? 1} part)`)
  return { ok: true as const, id, sms: row }
}

export async function syncPbxStatistics(opts: { start?: string; end?: string } = {}) {
  // The phone account sends and expects times in its own time zone, so ask how far that is from UTC.
  const tz = await pbxRequest<{ unixtime: number; datetime: string }>('GET', '/v1/info/timezone/')
  const ahead = Math.round((Date.parse(`${String(tz.data?.datetime ?? '').replace(' ', 'T')}Z`) / 1000 - Number(tz.data?.unixtime)) / 900) * 900_000
  if (!tz.ok || !Number.isFinite(ahead)) return { ok: false as const, error: tz.error || 'The phone system did not tell its time zone. Try again.' }
  const accountTime = (at: Date) => new Date(at.getTime() + ahead).toISOString().slice(0, 19).replace('T', ' ')
  const start = accountTime(opts.start ? momentOf(opts.start) : new Date(Date.now() - 7 * 86400_000))
  const end = accountTime(opts.end ? momentOf(opts.end) : new Date())

  const r = await pbxRequest<{ status: string; stats?: any[] }>('GET', '/v1/statistics/pbx/', {
    start,
    end,
    version: 2,
  })
  if (!r.ok || !r.data) return { ok: false as const, error: r.error || 'Failed to sync Cloud PBX call history' }
  const stats = Array.isArray(r.data.stats) ? r.data.stats : []
  let upserted = 0
  const stamp = nowIso()

  for (const s of stats) {
    const pbxCallId = String(s.pbx_call_id || s.call_id || '').trim()
    if (!pbxCallId) continue
    const extNo = extractInternalExt(s.sip || s.internal || '')
    const mappedUserId = extNo ? findUserIdForExt(extNo) : null
    const clid = String(s.clid || s.caller_id || '').trim()
    const dest = String(s.destination || s.called_did || '').trim()
    const direction = /^\d{2,5}$/.test(clid) && !/^\d{2,5}$/.test(dest) ? 'out' : /^\d{2,5}$/.test(clid) && /^\d{2,5}$/.test(dest) ? 'internal' : 'in'
    const externalPhone = direction === 'out' ? dest : clid

    const vaultMatch = lookupVaultMatchByPhone(externalPhone)
    const crm = vaultMatch ? { contact_name: null, party_id: null, lead_id: null, owner_user_id: null } : lookupCrmContactByPhone(externalPhone)
    const duration = Number(s.seconds ?? s.billseconds ?? 0) || 0
    const disposition = String(s.disposition || '').trim()
    const isRecorded = s.is_recorded === 'true' || s.is_recorded === true || s.is_recorded === 1 || s.is_recorded === '1' ? 1 : 0
    const began = Date.parse(`${String(s.callstart ?? '').replace(' ', 'T')}Z`) - ahead
    const startedAt = Number.isNaN(began) ? stamp : new Date(began).toISOString()

    const token = vaultMatch ? `${VAULT_REF_PREFIX}${vaultMatch.vault_ref}` : ''
    const storedCaller = vaultMatch && direction === 'in' ? token : clid
    const storedDest = vaultMatch && direction === 'out' ? token : dest
    const storedName = vaultMatch ? `Vault Lead ${vaultMatch.vault_ref}` : crm.contact_name
    const storedRaw = vaultMatch ? JSON.stringify({ vault_masked: true, vault_ref: vaultMatch.vault_ref }) : JSON.stringify(s)

    q.run(
      `INSERT INTO pbx_calls (
         pbx_call_id, call_id_with_rec, direction, event_state, caller_id, called_did, destination,
         internal_ext, user_id, contact_name, party_id, lead_id,
         is_vault_masked, vault_lead_id, vault_ref,
         disposition, duration_sec, is_recorded, started_at, ended_at, raw_json, created_at, updated_at
       ) VALUES (?,?,?,'ended',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(pbx_call_id) DO UPDATE SET
         started_at = CASE WHEN pbx_calls.started_at LIKE '%Z' THEN pbx_calls.started_at ELSE excluded.started_at END,
         ended_at = CASE WHEN pbx_calls.ended_at LIKE '%Z' THEN pbx_calls.ended_at ELSE excluded.ended_at END,
         call_id_with_rec = COALESCE(excluded.call_id_with_rec, pbx_calls.call_id_with_rec),
         disposition = CASE WHEN excluded.disposition <> '' THEN excluded.disposition ELSE pbx_calls.disposition END,
         duration_sec = CASE WHEN excluded.duration_sec > 0 THEN excluded.duration_sec ELSE pbx_calls.duration_sec END,
         is_recorded = CASE WHEN excluded.is_recorded > pbx_calls.is_recorded THEN excluded.is_recorded ELSE pbx_calls.is_recorded END,
         internal_ext = CASE WHEN pbx_calls.internal_ext = '' THEN excluded.internal_ext ELSE pbx_calls.internal_ext END,
         user_id = COALESCE(pbx_calls.user_id, excluded.user_id),
         is_vault_masked = CASE WHEN excluded.is_vault_masked > pbx_calls.is_vault_masked THEN excluded.is_vault_masked ELSE pbx_calls.is_vault_masked END,
         vault_lead_id = COALESCE(pbx_calls.vault_lead_id, excluded.vault_lead_id),
         vault_ref = CASE WHEN pbx_calls.vault_ref = '' THEN excluded.vault_ref ELSE pbx_calls.vault_ref END,
         updated_at = excluded.updated_at`,
      pbxCallId,
      s.call_id_with_rec ? String(s.call_id_with_rec) : null,
      direction,
      storedCaller,
      direction === 'in' ? dest : '',
      storedDest,
      extNo,
      mappedUserId ?? vaultMatch?.assigned_user_id ?? null,
      storedName,
      crm.party_id,
      crm.lead_id,
      vaultMatch ? 1 : 0,
      vaultMatch?.kind === 'inside_vault_lead' ? vaultMatch.id : null,
      vaultMatch ? vaultMatch.vault_ref : '',
      disposition,
      duration,
      isRecorded,
      startedAt,
      new Date(Date.parse(startedAt) + duration * 1000).toISOString(),
      storedRaw,
      stamp,
      stamp,
    )
    upserted++
  }

  return { ok: true as const, count: upserted }
}

// ------------------------------------------------------------------ Webhook signature & event engine

function timingSafeStrEq(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  if (ba.length === 0 || ba.length !== bb.length) return false
  return crypto.timingSafeEqual(ba, bb)
}

export function computePbxWebhookSignature(signPayload: string, apiSecret: string): string {
  const hmacHex = crypto.createHmac('sha1', apiSecret).update(signPayload, 'utf8').digest('hex')
  return Buffer.from(hmacHex, 'utf8').toString('base64')
}

export function verifyPbxWebhookSignature(
  payload: Record<string, any>,
  signatureHeader: string | undefined,
  overrideSecret?: string,
): boolean {
  const secret = (overrideSecret ?? String(getSetting('pbx_api_secret') || '')).trim()
  const sig = String(signatureHeader || '').trim()
  if (!secret || !sig) return false

  const ev = String(payload?.event || '').trim().toUpperCase()
  const candidates: string[] = []
  switch (ev) {
    case 'NOTIFY_START':
    case 'NOTIFY_INTERNAL':
    case 'NOTIFY_END':
    case 'NOTIFY_IVR':
      candidates.push(`${payload.caller_id ?? ''}${payload.called_did ?? ''}${payload.call_start ?? ''}`)
      break
    case 'NOTIFY_OUT_START':
    case 'NOTIFY_OUT_END':
      candidates.push(`${payload.internal ?? ''}${payload.destination ?? ''}${payload.call_start ?? ''}`)
      break
    case 'NOTIFY_ANSWER':
      candidates.push(`${payload.caller_id ?? ''}${payload.destination ?? ''}${payload.call_start ?? ''}`)
      if (payload.called_did !== undefined) {
        candidates.push(`${payload.caller_id ?? ''}${payload.called_did ?? ''}${payload.call_start ?? ''}`)
      }
      if (payload.internal !== undefined) {
        candidates.push(`${payload.internal ?? ''}${payload.destination ?? ''}${payload.call_start ?? ''}`)
      }
      break
    case 'NOTIFY_RECORD':
      candidates.push(`${payload.pbx_call_id ?? ''}${payload.call_id_with_rec ?? ''}`)
      break
    case 'SMS': {
      const rawResult = typeof payload.result === 'string' ? payload.result : JSON.stringify(payload.result ?? '')
      candidates.push(rawResult)
      break
    }
    default:
      return false
  }

  return candidates.some(str => timingSafeStrEq(sig, computePbxWebhookSignature(str, secret)))
}

function extractInternalExt(raw: unknown): string {
  const s = String(raw || '').trim()
  if (!s) return ''
  // Cloud PBX sometimes sends "123456-101" or just "101"
  const m = /-(\d{2,6})$/.exec(s)
  return m ? m[1]! : s
}

function findUserIdForExt(extNo: string): number | null {
  if (!extNo) return null
  const row = q.get<{ user_id: number }>(
    `SELECT user_id FROM pbx_extensions WHERE active = 1 AND (extension_no = ? OR sip_login = ?) LIMIT 1`,
    extNo,
    extNo,
  )
  return row?.user_id ?? null
}

function findDefaultResponsibleExt(): { extension_no: string; user_id: number } | null {
  return (
    q.get<{ extension_no: string; user_id: number }>(
      `SELECT extension_no, user_id FROM pbx_extensions WHERE active = 1 AND is_default_responsible = 1 LIMIT 1`,
    ) ?? null
  )
}

function getCustodianUserIds(): number[] {
  const rows = q.all<{ id: number }>(
    `SELECT id FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL`,
  )
  const out: number[] = []
  for (const r of rows) {
    const u = loadUser(r.id)
    if (u && isLeadVaultCustodian(u)) out.push(r.id)
  }
  return out
}

function getLeadershipUserIds(): number[] {
  const rows = q.all<{ id: number }>(
    `SELECT id FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL`,
  )
  const out: number[] = []
  for (const r of rows) {
    const u = loadUser(r.id)
    if (u && canAccessCrmVault(u)) out.push(r.id)
  }
  return out
}

/**
 * Emits a live PBX event on the SSE bus with PER-RECIPIENT vault redaction.
 * For vault-masked events, ONLY Owner/Admin custodians and the explicitly assigned staff user receive it.
 */
export function emitPbxEvent(evt: PbxLiveEvent, targetUserId?: number | null, forceVaultScope = false) {
  const scope = liveScope()
  const isVault =
    forceVaultScope ||
    Boolean((evt.call as any)?.is_vault_masked) ||
    Boolean((evt.sms as any)?.is_vault_masked)

  const recipients = new Set<number>(isVault ? getCustodianUserIds() : getLeadershipUserIds())
  if (targetUserId) recipients.add(targetUserId)
  if (!isVault && !targetUserId && (evt.type === 'sms_received' || evt.type === 'call_start')) {
    for (const r of q.all<{ user_id: number }>(`SELECT user_id FROM pbx_extensions WHERE active = 1`)) {
      recipients.add(r.user_id)
    }
  }
  for (const uid of recipients) {
    const recipientUser = loadUser(uid)
    const safeEvt = redactPbxEventForUser(evt, recipientUser)
    liveBus.emit(`pbx:${scope}:${uid}`, safeEvt)
  }
}

function applyVaultCallFields(
  direction: 'in' | 'out' | 'internal',
  rawCallerId: string,
  rawDest: string,
  rawPayload: Record<string, any>,
  vaultMatch: VaultPhoneMatch | null,
) {
  if (!vaultMatch) {
    return {
      callerId: rawCallerId,
      destination: rawDest,
      isVaultMasked: 0,
      vaultLeadId: null as number | null,
      vaultRef: '',
      contactName: null as string | null,
      rawJson: JSON.stringify(rawPayload),
    }
  }
  const token = `${VAULT_REF_PREFIX}${vaultMatch.vault_ref}`
  return {
    callerId: direction === 'in' ? token : rawCallerId,
    destination: direction === 'out' ? token : rawDest,
    isVaultMasked: 1,
    vaultLeadId: vaultMatch.kind === 'inside_vault_lead' ? vaultMatch.id : null,
    vaultRef: vaultMatch.vault_ref,
    contactName: `Vault Lead ${vaultMatch.vault_ref}`,
    rawJson: JSON.stringify({ vault_masked: true, vault_ref: vaultMatch.vault_ref, event: rawPayload.event || '' }),
  }
}

export async function handlePbxWebhook(payload: Record<string, any>): Promise<Record<string, any>> {
  const ev = String(payload?.event || '').trim().toUpperCase()
  const now = nowIso()

  if (ev === 'SMS') {
    const parsed = typeof payload.result === 'string' ? safeJson<any>(payload.result, {}) : (payload.result ?? {})
    const callerId = normalizePhone(parsed.caller_id || payload.caller_id || '')
    const did = String(parsed.caller_did || payload.caller_did || '').trim()
    const text = String(parsed.text || payload.text || '').trim().slice(0, 2000)
    if (!callerId || !text) return { ok: true }

    const vaultMatch = lookupVaultMatchByPhone(callerId)
    const crm = vaultMatch ? { contact_name: null, party_id: null, lead_id: null, owner_user_id: null } : lookupCrmContactByPhone(callerId)
    const defResp = findDefaultResponsibleExt()
    const targetUserId = vaultMatch ? vaultMatch.assigned_user_id : (crm.owner_user_id ?? defResp?.user_id ?? null)

    const storedPhone = vaultMatch ? `${VAULT_REF_PREFIX}${vaultMatch.vault_ref}` : callerId
    const storedName = vaultMatch ? `Vault Lead ${vaultMatch.vault_ref}` : crm.contact_name

    const smsId = q.insert(
      `INSERT INTO pbx_sms (
         direction, phone, sender_id, body, status, user_id,
         contact_name, party_id, lead_id, is_vault_masked, vault_lead_id, vault_ref, created_at
       ) VALUES ('in', ?, ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?, ?)`,
      storedPhone,
      did,
      text,
      targetUserId,
      storedName,
      crm.party_id,
      crm.lead_id,
      vaultMatch ? 1 : 0,
      vaultMatch?.kind === 'inside_vault_lead' ? vaultMatch.id : null,
      vaultMatch ? vaultMatch.vault_ref : '',
      now,
    )
    const smsRow = q.get<any>(`SELECT * FROM pbx_sms WHERE id = ?`, smsId)
    emitPbxEvent({ type: 'sms_received', sms: smsRow, at: now }, targetUserId, Boolean(vaultMatch))

    if (targetUserId) {
      const targetUser = loadUser(targetUserId)
      const secrets = vaultMatch?.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(vaultMatch.id) : null
      const pushTitle = vaultMatch
        ? `SWK SMS · Vault Lead ${vaultMatch.vault_ref}`
        : `SWK SMS · ${crm.contact_name || '+' + callerId}`
      const pushBody = vaultMatch && !isLeadVaultCustodian(targetUser)
        ? scrubLeadSecretsFromText(text, secrets).slice(0, 220)
        : text.slice(0, 220)
      void dispatchPushToUser(targetUserId, {
        title: pushTitle,
        body: pushBody,
        url: `/inside?tab=sms&phone=${encodeURIComponent(storedPhone)}`,
        tag: `swk-pbx-sms-${storedPhone}`,
        channel: 'swk_messages',
      })
    }
    logIntegration('pbx', 'webhook_sms', true, `Inbound SMS from ${vaultMatch ? storedPhone : '+' + callerId}`)
    return { ok: true, sms_id: smsId }
  }

  const pbxCallId = String(payload.pbx_call_id || payload.call_id || `pbx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`).trim()

  if (ev === 'NOTIFY_START') {
    const callerId = String(payload.caller_id || '').trim()
    const calledDid = String(payload.called_did || '').trim()
    const callStart = now // the event comes the moment the call starts; call_start is in the time zone of the phone account
    const normCaller = normalizePhone(callerId)

    // Blacklist check
    if (normCaller) {
      const blocked = q.get<{ id: number; reason: string }>(
        `SELECT id, reason FROM pbx_blacklist WHERE phone = ? OR phone = ? LIMIT 1`,
        normCaller,
        callerId,
      )
      if (blocked) {
        const vm = lookupVaultMatchByPhone(callerId)
        const vFields = applyVaultCallFields('in', callerId, calledDid, payload, vm)
        q.run(
          `INSERT INTO pbx_calls (
             pbx_call_id, direction, event_state, caller_id, called_did, destination,
             is_vault_masked, vault_lead_id, vault_ref,
             disposition, started_at, ended_at, notes, raw_json, created_at, updated_at
           ) VALUES (?,?, 'ended', ?, ?, ?, ?, ?, ?, 'blacklisted', ?, ?, ?, ?, ?, ?)
           ON CONFLICT(pbx_call_id) DO UPDATE SET disposition = 'blacklisted', event_state = 'ended', ended_at = excluded.ended_at, updated_at = excluded.updated_at`,
          pbxCallId,
          'in',
          vFields.callerId,
          calledDid,
          calledDid,
          vFields.isVaultMasked,
          vFields.vaultLeadId,
          vFields.vaultRef,
          callStart,
          now,
          blocked.reason || 'Blocked by blacklist',
          vFields.rawJson,
          now,
          now,
        )
        logIntegration('pbx', 'notify_start', true, `Blocked blacklisted caller ${vm ? VAULT_REF_PREFIX + vm.vault_ref : callerId}`)
        return { redirect: 'blacklist' }
      }
    }

    const vaultMatch = lookupVaultMatchByPhone(callerId)
    const crm = vaultMatch ? { contact_name: null, party_id: null, lead_id: null, owner_user_id: null } : lookupCrmContactByPhone(callerId)
    const vFields = applyVaultCallFields('in', callerId, calledDid, payload, vaultMatch)

    let routeExt: string | null = null
    let routeUserId: number | null = vaultMatch ? vaultMatch.assigned_user_id : crm.owner_user_id

    if (getSetting('pbx_auto_route')) {
      if (routeUserId) {
        const ownerExt = q.get<{ extension_no: string }>(
          `SELECT extension_no FROM pbx_extensions WHERE user_id = ? AND active = 1`,
          routeUserId,
        )
        if (ownerExt) routeExt = ownerExt.extension_no
      }
      if (!routeExt && !vaultMatch) {
        const def = findDefaultResponsibleExt()
        if (def) {
          routeExt = def.extension_no
          routeUserId = routeUserId ?? def.user_id
        }
      }
    }

    q.run(
      `INSERT INTO pbx_calls (
         pbx_call_id, direction, event_state, caller_id, called_did, destination, internal_ext,
         user_id, contact_name, party_id, lead_id,
         is_vault_masked, vault_lead_id, vault_ref,
         started_at, raw_json, created_at, updated_at
       ) VALUES (?, 'in', 'ringing', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pbx_call_id) DO UPDATE SET
         caller_id = excluded.caller_id,
         called_did = excluded.called_did,
         contact_name = COALESCE(excluded.contact_name, pbx_calls.contact_name),
         party_id = COALESCE(excluded.party_id, pbx_calls.party_id),
         lead_id = COALESCE(excluded.lead_id, pbx_calls.lead_id),
         is_vault_masked = CASE WHEN excluded.is_vault_masked > pbx_calls.is_vault_masked THEN excluded.is_vault_masked ELSE pbx_calls.is_vault_masked END,
         vault_lead_id = COALESCE(pbx_calls.vault_lead_id, excluded.vault_lead_id),
         vault_ref = CASE WHEN pbx_calls.vault_ref = '' THEN excluded.vault_ref ELSE pbx_calls.vault_ref END,
         updated_at = excluded.updated_at`,
      pbxCallId,
      vFields.callerId,
      calledDid,
      calledDid,
      routeExt ?? '',
      routeUserId,
      vFields.contactName ?? crm.contact_name,
      crm.party_id,
      crm.lead_id,
      vFields.isVaultMasked,
      vFields.vaultLeadId,
      vFields.vaultRef,
      callStart,
      vFields.rawJson,
      now,
      now,
    )
    const callRow = q.get<any>(`SELECT * FROM pbx_calls WHERE pbx_call_id = ?`, pbxCallId)
    emitPbxEvent({ type: 'call_start', call: callRow, at: now }, routeUserId, Boolean(vaultMatch))

    const response: Record<string, any> = {}
    // CRITICAL: For Vault Leads, NEVER emit real client name to PBX/SIP CallerID!
    if (vaultMatch) {
      response.caller_name = `Vault Lead ${vaultMatch.vault_ref}`
    } else if (crm.contact_name) {
      response.caller_name = crm.contact_name.slice(0, 64)
    }
    if (routeExt && getSetting('pbx_auto_route')) {
      response.redirect = routeExt
      response.return_timeout = 15
    }
    return response
  }

  if (ev === 'NOTIFY_INTERNAL') {
    const callerId = String(payload.caller_id || '').trim()
    const calledDid = String(payload.called_did || '').trim()
    const internalExt = extractInternalExt(payload.internal)
    const callStart = now // the event comes the moment the call starts; call_start is in the time zone of the phone account
    const userId = findUserIdForExt(internalExt)
    const vaultMatch = lookupVaultMatchByPhone(callerId)
    const crm = vaultMatch ? { contact_name: null, party_id: null, lead_id: null, owner_user_id: null } : lookupCrmContactByPhone(callerId)
    const vFields = applyVaultCallFields('in', callerId, internalExt || calledDid, payload, vaultMatch)

    q.run(
      `INSERT INTO pbx_calls (
         pbx_call_id, direction, event_state, caller_id, called_did, destination, internal_ext,
         user_id, contact_name, party_id, lead_id,
         is_vault_masked, vault_lead_id, vault_ref,
         started_at, raw_json, created_at, updated_at
       ) VALUES (?, 'in', 'ringing', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pbx_call_id) DO UPDATE SET
         event_state = 'ringing',
         internal_ext = CASE WHEN excluded.internal_ext <> '' THEN excluded.internal_ext ELSE pbx_calls.internal_ext END,
         user_id = COALESCE(excluded.user_id, pbx_calls.user_id),
         contact_name = COALESCE(excluded.contact_name, pbx_calls.contact_name),
         party_id = COALESCE(excluded.party_id, pbx_calls.party_id),
         lead_id = COALESCE(excluded.lead_id, pbx_calls.lead_id),
         is_vault_masked = CASE WHEN excluded.is_vault_masked > pbx_calls.is_vault_masked THEN excluded.is_vault_masked ELSE pbx_calls.is_vault_masked END,
         vault_lead_id = COALESCE(pbx_calls.vault_lead_id, excluded.vault_lead_id),
         vault_ref = CASE WHEN pbx_calls.vault_ref = '' THEN excluded.vault_ref ELSE pbx_calls.vault_ref END,
         updated_at = excluded.updated_at`,
      pbxCallId,
      vFields.callerId,
      calledDid,
      internalExt || calledDid,
      internalExt,
      userId,
      vFields.contactName ?? crm.contact_name,
      crm.party_id,
      crm.lead_id,
      vFields.isVaultMasked,
      vFields.vaultLeadId,
      vFields.vaultRef,
      callStart,
      vFields.rawJson,
      now,
      now,
    )
    const callRow = q.get<any>(`SELECT * FROM pbx_calls WHERE pbx_call_id = ?`, pbxCallId)
    emitPbxEvent({ type: 'call_ringing', call: callRow, at: now }, userId, Boolean(vaultMatch))
    if (userId) {
      const pushBody = vaultMatch
        ? `Vault Lead ${vaultMatch.vault_ref} (${MASKED_PHONE})`
        : crm.contact_name
          ? `${crm.contact_name} (${callerId})`
          : `Caller ${callerId} on ${calledDid || 'SWK Line'}`
      void dispatchPushToUser(userId, {
        title: `Incoming Call · Ext ${internalExt}`,
        body: pushBody,
        url: '/inside?tab=phone',
        tag: `swk-pbx-call-${pbxCallId}`,
        channel: 'swk_messages',
      })
    }
    return { ok: true }
  }

  if (ev === 'NOTIFY_OUT_START') {
    const internalExt = extractInternalExt(payload.internal)
    const destination = String(payload.destination || '').trim()
    const callStart = now // the event comes the moment the call starts; call_start is in the time zone of the phone account
    const userId = findUserIdForExt(internalExt)
    const isInternal = /^\d{2,5}$/.test(destination)
    const vaultMatch = isInternal ? null : lookupVaultMatchByPhone(destination)
    const crm = isInternal || vaultMatch ? { contact_name: null, party_id: null, lead_id: null, owner_user_id: null } : lookupCrmContactByPhone(destination)
    const direction = isInternal ? 'internal' : 'out'
    const vFields = applyVaultCallFields(direction, internalExt, destination, payload, vaultMatch)

    q.run(
      `INSERT INTO pbx_calls (
         pbx_call_id, direction, event_state, caller_id, called_did, destination, internal_ext,
         user_id, contact_name, party_id, lead_id,
         is_vault_masked, vault_lead_id, vault_ref,
         started_at, raw_json, created_at, updated_at
       ) VALUES (?, ?, 'ringing', ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pbx_call_id) DO UPDATE SET
         internal_ext = excluded.internal_ext,
         user_id = COALESCE(excluded.user_id, pbx_calls.user_id),
         destination = excluded.destination,
         is_vault_masked = CASE WHEN excluded.is_vault_masked > pbx_calls.is_vault_masked THEN excluded.is_vault_masked ELSE pbx_calls.is_vault_masked END,
         vault_lead_id = COALESCE(pbx_calls.vault_lead_id, excluded.vault_lead_id),
         vault_ref = CASE WHEN pbx_calls.vault_ref = '' THEN excluded.vault_ref ELSE pbx_calls.vault_ref END,
         updated_at = excluded.updated_at`,
      pbxCallId,
      direction,
      internalExt,
      vFields.destination,
      internalExt,
      userId,
      vFields.contactName ?? crm.contact_name,
      crm.party_id,
      crm.lead_id,
      vFields.isVaultMasked,
      vFields.vaultLeadId,
      vFields.vaultRef,
      callStart,
      vFields.rawJson,
      now,
      now,
    )
    const callRow = q.get<any>(`SELECT * FROM pbx_calls WHERE pbx_call_id = ?`, pbxCallId)
    emitPbxEvent({ type: 'call_out_start', call: callRow, at: now }, userId, Boolean(vaultMatch))
    return { ok: true }
  }

  if (ev === 'NOTIFY_ANSWER') {
    const internalExt = extractInternalExt(payload.internal || payload.destination)
    const userId = findUserIdForExt(internalExt)
    const existing = q.get<any>(`SELECT * FROM pbx_calls WHERE pbx_call_id = ?`, pbxCallId)
    if (existing) {
      q.run(
        `UPDATE pbx_calls
         SET event_state = 'answered',
             answered_at = COALESCE(answered_at, ?),
             internal_ext = CASE WHEN ? <> '' THEN ? ELSE internal_ext END,
             user_id = COALESCE(?, user_id),
             updated_at = ?
         WHERE pbx_call_id = ?`,
        now,
        internalExt,
        internalExt,
        userId,
        now,
        pbxCallId,
      )
    } else {
      const callerId = String(payload.caller_id || '').trim()
      const dest = String(payload.destination || payload.called_did || '').trim()
      const vaultMatch = lookupVaultMatchByPhone(callerId) || lookupVaultMatchByPhone(dest)
      const crm = vaultMatch ? { contact_name: null, party_id: null, lead_id: null, owner_user_id: null } : lookupCrmContactByPhone(callerId)
      const vFields = applyVaultCallFields('in', callerId, dest, payload, vaultMatch)
      q.run(
        `INSERT INTO pbx_calls (
           pbx_call_id, direction, event_state, caller_id, destination, internal_ext,
           user_id, contact_name, party_id, lead_id,
           is_vault_masked, vault_lead_id, vault_ref,
           started_at, answered_at, raw_json, created_at, updated_at
         ) VALUES (?, 'in', 'answered', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        pbxCallId,
        vFields.callerId,
        vFields.destination,
        internalExt,
        userId,
        vFields.contactName ?? crm.contact_name,
        crm.party_id,
        crm.lead_id,
        vFields.isVaultMasked,
        vFields.vaultLeadId,
        vFields.vaultRef,
        now,
        now,
        vFields.rawJson,
        now,
        now,
      )
    }
    const callRow = q.get<any>(`SELECT * FROM pbx_calls WHERE pbx_call_id = ?`, pbxCallId)
    emitPbxEvent({ type: 'call_answered', call: callRow, at: now }, callRow?.user_id ?? userId, Boolean(callRow?.is_vault_masked))
    return { ok: true }
  }

  if (ev === 'NOTIFY_END' || ev === 'NOTIFY_OUT_END') {
    const isOut = ev === 'NOTIFY_OUT_END'
    const internalExt = extractInternalExt(payload.internal)
    const userId = findUserIdForExt(internalExt)
    const callerId = isOut ? internalExt : String(payload.caller_id || '').trim()
    const calledDid = isOut ? '' : String(payload.called_did || '').trim()
    const destination = isOut ? String(payload.destination || '').trim() : calledDid
    const duration = Number(payload.duration ?? 0) || 0
    const disposition = String(payload.disposition || '').trim()
    const isRecorded = String(payload.is_recorded) === '1' || payload.is_recorded === 1 || payload.is_recorded === true ? 1 : 0
    const callIdWithRec = payload.call_id_with_rec ? String(payload.call_id_with_rec) : null
    const externalPhone = isOut ? destination : callerId
    const direction: 'in' | 'out' | 'internal' = isOut ? (/^\d{2,5}$/.test(destination) ? 'internal' : 'out') : 'in'

    const existing = q.get<any>(`SELECT * FROM pbx_calls WHERE pbx_call_id = ?`, pbxCallId)
    const vaultMatch =
      lookupVaultMatchByPhone(externalPhone) ??
      (existing?.vault_ref ? lookupVaultMatchByPhone(`${VAULT_REF_PREFIX}${existing.vault_ref}`) : null)
    const isVault = Boolean(vaultMatch || existing?.is_vault_masked)
    const crm = isVault ? { contact_name: null, party_id: null, lead_id: null, owner_user_id: null } : lookupCrmContactByPhone(externalPhone)
    const vFields = applyVaultCallFields(direction, callerId, destination, payload, vaultMatch)

    let leadId = isVault ? null : (existing?.lead_id ?? crm.lead_id)
    const partyId = isVault ? null : (existing?.party_id ?? crm.party_id)

    // CRITICAL: NEVER auto-create a public CRM lead for Vault-protected callers!
    const normExtPhone = normalizePhone(externalPhone)
    if (!isVault && !isOut && !leadId && !partyId && normExtPhone.length >= 9 && getSetting('pbx_auto_leads')) {
      try {
        const created = createRecord(
          getDef('leads'),
          {
            company: `+${normExtPhone}`,
            contact_name: `Phone Enquiry (+${normExtPhone})`,
            phone: `+${normExtPhone}`,
            source: 'Phone',
            status: 'New',
            notes: `Auto-captured from SWK Cloud PBX incoming call on ${calledDid || 'SWK Line'} (${disposition || 'ended'}, ${duration}s).`,
          },
          SYSTEM_CTX,
        )
        leadId = created.id
      } catch {
        // Non-fatal: never drop call log if lead validation fails
      }
    }

    q.run(
      `INSERT INTO pbx_calls (
         pbx_call_id, call_id_with_rec, direction, event_state, caller_id, called_did, destination,
         internal_ext, user_id, contact_name, party_id, lead_id,
         is_vault_masked, vault_lead_id, vault_ref,
         disposition, duration_sec, is_recorded, started_at, ended_at, raw_json, created_at, updated_at
       ) VALUES (?, ?, ?, 'ended', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pbx_call_id) DO UPDATE SET
         call_id_with_rec = COALESCE(excluded.call_id_with_rec, pbx_calls.call_id_with_rec),
         event_state = 'ended',
         internal_ext = CASE WHEN excluded.internal_ext <> '' THEN excluded.internal_ext ELSE pbx_calls.internal_ext END,
         user_id = COALESCE(excluded.user_id, pbx_calls.user_id),
         contact_name = CASE WHEN excluded.is_vault_masked = 1 OR pbx_calls.is_vault_masked = 1 THEN COALESCE(excluded.contact_name, pbx_calls.contact_name) ELSE COALESCE(pbx_calls.contact_name, excluded.contact_name) END,
         party_id = CASE WHEN excluded.is_vault_masked = 1 OR pbx_calls.is_vault_masked = 1 THEN NULL ELSE COALESCE(pbx_calls.party_id, excluded.party_id) END,
         lead_id = CASE WHEN excluded.is_vault_masked = 1 OR pbx_calls.is_vault_masked = 1 THEN NULL ELSE COALESCE(pbx_calls.lead_id, excluded.lead_id) END,
         is_vault_masked = CASE WHEN excluded.is_vault_masked > pbx_calls.is_vault_masked THEN excluded.is_vault_masked ELSE pbx_calls.is_vault_masked END,
         vault_lead_id = COALESCE(pbx_calls.vault_lead_id, excluded.vault_lead_id),
         vault_ref = CASE WHEN pbx_calls.vault_ref = '' THEN excluded.vault_ref ELSE pbx_calls.vault_ref END,
         disposition = excluded.disposition,
         duration_sec = excluded.duration_sec,
         is_recorded = CASE WHEN excluded.is_recorded > pbx_calls.is_recorded THEN excluded.is_recorded ELSE pbx_calls.is_recorded END,
         ended_at = excluded.ended_at,
         raw_json = excluded.raw_json,
         updated_at = excluded.updated_at`,
      pbxCallId,
      callIdWithRec,
      direction,
      vFields.callerId,
      calledDid,
      vFields.destination,
      internalExt,
      userId ?? vaultMatch?.assigned_user_id ?? null,
      vFields.contactName ?? crm.contact_name,
      partyId,
      leadId,
      isVault ? 1 : 0,
      vFields.vaultLeadId ?? existing?.vault_lead_id ?? null,
      vFields.vaultRef || existing?.vault_ref || '',
      disposition,
      duration,
      isRecorded,
      new Date(Date.parse(now) - duration * 1000).toISOString(),
      now,
      vFields.rawJson,
      now,
      now,
    )
    const callRow = q.get<any>(`SELECT * FROM pbx_calls WHERE pbx_call_id = ?`, pbxCallId)
    emitPbxEvent({ type: 'call_ended', call: callRow, at: now }, callRow?.user_id ?? userId, isVault)

    const missedSet = new Set(['cancel', 'no answer', 'busy', 'failed'])
    const notifyUid = callRow?.user_id ?? userId
    if (!isOut && missedSet.has(disposition.toLowerCase()) && notifyUid) {
      const label = isVault
        ? `Vault Lead ${callRow?.vault_ref || vaultMatch?.vault_ref || 'VAULT'}`
        : (callRow?.contact_name || callerId)
      void dispatchPushToUser(notifyUid, {
        title: `Missed SWK Call`,
        body: `${label} · ${disposition}`,
        url: '/inside?tab=phone',
        tag: `swk-pbx-missed-${pbxCallId}`,
        channel: 'swk_messages',
      })
    }
    return { ok: true }
  }

  if (ev === 'NOTIFY_RECORD') {
    const callIdWithRec = String(payload.call_id_with_rec || '').trim()
    if (callIdWithRec) {
      q.run(
        `UPDATE pbx_calls
         SET call_id_with_rec = ?, is_recorded = 1, updated_at = ?
         WHERE pbx_call_id = ?`,
        callIdWithRec,
        now,
        pbxCallId,
      )
      const callRow = q.get<any>(`SELECT * FROM pbx_calls WHERE pbx_call_id = ?`, pbxCallId)
      if (callRow) {
        emitPbxEvent({ type: 'call_record_ready', call: callRow, at: now }, callRow.user_id, Boolean(callRow.is_vault_masked))
      }
    }
    return { ok: true }
  }

  return { ok: true }
}
