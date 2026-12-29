/**
 * Embedded Baileys v7 WhatsApp Linked-Device Manager
 *
 * Runs official WhiskeySockets `baileys@^7.3.1` directly inside SWK OS with:
 * - AES-256-GCM encrypted Signal auth state stored in SQLite/PostgreSQL (`wa_baileys_auth_keys`)
 * - Dual privacy modes per line (`personal_crm` vs `company_full`) + dedicated shared `company` slot
 * - RAM protection: `syncFullHistory: false`, silent logger, `wa_baileys_max_active` cap + LRU standby
 * - Anti-ban per-session outbound throttle (20 msgs/min)
 * - Company-only Leads Vault zero-leak interception & Owner self-chat command guard
 */
import makeWASocket, {
  BufferJSON,
  DisconnectReason,
  fetchLatestBaileysVersion,
  initAuthCreds,
  makeCacheableSignalKeyStore,
  proto,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataTypeMap,
  type WASocket,
} from 'baileys'
import QRCode from 'qrcode'
import { inDemo, q, tx } from '../db'
import { decryptSecret, encryptSecret, getSetting } from '../settings'
import { createRecord, getDef, insertRow, SYSTEM_CTX } from '../engine'
import { HttpError, nowIso, nowLocal } from '../util'
import { notify, notifyRole } from '../notify'
import { ADMIN_EMAILS, INDEPENDENT_EMAILS, isAdminSwkUser, isOwnerSwkUser, OWNER_EMAILS } from '../staff-access'
import { leadByPhone } from '../ai/tools'
import {
  getVaultLeadSecretsForServerMemory,
  lookupVaultMatchByPhone,
  scrubLeadSecretsFromText,
  VAULT_REF_PREFIX,
} from '../domain/lead-vault'
import { logIntegration } from './log'
import { findPartyByPhone, handleCustomerCommand, handleStaffCommand, normalizePhone, ownerNumbers } from './whatsapp'

export type BaileysPrivacyMode = 'personal_crm' | 'company_full'
export type BaileysSessionStatus = 'disconnected' | 'connecting' | 'qr' | 'connected' | 'sleeping' | 'logged_out' | 'error'

export interface BaileysSessionRow {
  id: number
  slot_key: string
  owner_user_id: number | null
  label: string
  phone_digits: string
  jid: string
  lid: string
  privacy_mode: BaileysPrivacyMode
  mode_locked: number
  is_company_default: number
  is_brief_sender: number
  status: BaileysSessionStatus
  last_error: string | null
  last_connected_at: string | null
  last_active_at: string | null
  created_at: string
  updated_at: string
  owner_name?: string | null
  owner_email?: string | null
}

export interface BaileysSessionView extends BaileysSessionRow {
  qrDataUrl: string | null
  qrExpiresAt: number | null
  pairingCode: string | null
  pairingExpiresAt: number | null
  live: boolean
  pinned: boolean
}

export type BaileysSocketFactory = (
  config: Parameters<typeof makeWASocket>[0],
  meta: { sessionId: number; slotKey: string },
) => WASocket

export class CorruptAuthStateError extends Error {
  constructor(sessionId: number, detail?: string) {
    super(`Encrypted WhatsApp session #${sessionId} could not be decrypted (corrupted or APP_SECRET changed). Please unlink and re-link.${detail ? ` (${detail})` : ''}`)
    this.name = 'CorruptAuthStateError'
  }
}

const silentLogger: any = {
  level: 'silent',
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  fatal: () => {},
  child: () => silentLogger,
}

const QR_PAIRING_TIMEOUT_MS = 120_000
const IDLE_SLEEP_MS = 20 * 60_000
const RATE_WINDOW_MS = 60_000
const RATE_MAX_PER_MIN = 20
const MAX_BOT_ECHO_IDS = 500
const RECONNECT_BACKOFF_MS = [3_000, 6_000, 15_000, 30_000, 60_000]
const SELF_CHAT_CMD_RE = /^(?:help|\?|menu|report|brief|today|status|morning|night|overdue|ar|outstanding|receivable|leads?|(?:track|deal|task|jarvis|\?)\s+.+)$/i

interface LiveRuntime {
  sessionId: number
  socket: WASocket
  qrDataUrl: string | null
  qrExpiresAt: number | null
  pairingCode: string | null
  pairingExpiresAt: number | null
  pairingTimer: ReturnType<typeof setTimeout> | null
  intentionalClose: boolean
  lastActiveMs: number
  openWaiters: Array<(ok: boolean) => void>
  readyWaiters: Array<(ok: boolean) => void>
  ready: boolean
}

const liveMap = new Map<number, LiveRuntime>()
const connectingMap = new Map<number, Promise<BaileysSessionView>>()
const reconnectAttemptsMap = new Map<number, number>()
const reconnectTimersMap = new Map<number, ReturnType<typeof setTimeout>>()
const sendTimestamps = new Map<number, number[]>()
const botSentIds = new Set<string>()
let testFactory: BaileysSocketFactory | null = null
let cachedWaVersion: { version: [number, number, number]; fetchedAt: number } | null = null
let versionInFlight: Promise<[number, number, number] | undefined> | null = null
let idleSweepTimer: ReturnType<typeof setInterval> | null = null
let shuttingDown = false

function clearReconnectTimer(sessionId: number) {
  const t = reconnectTimersMap.get(sessionId)
  if (t) {
    clearTimeout(t)
    reconnectTimersMap.delete(sessionId)
  }
}

export function setBaileysFactoryForTest(factory: BaileysSocketFactory | null) {
  testFactory = factory
  if (!factory) {
    for (const t of reconnectTimersMap.values()) clearTimeout(t)
    reconnectTimersMap.clear()
    reconnectAttemptsMap.clear()
    for (const rt of liveMap.values()) {
      rt.intentionalClose = true
      if (rt.pairingTimer) clearTimeout(rt.pairingTimer)
      for (const w of rt.openWaiters.splice(0)) w(false)
      for (const w of rt.readyWaiters.splice(0)) w(false)
      try { rt.socket.end(undefined) } catch { /* ignore */ }
    }
    liveMap.clear()
    connectingMap.clear()
    sendTimestamps.clear()
    botSentIds.clear()
  }
}

function trackBotSentId(id: string | null | undefined) {
  if (!id) return
  if (botSentIds.size >= MAX_BOT_ECHO_IDS) {
    const first = botSentIds.values().next().value
    if (first !== undefined) botSentIds.delete(first)
  }
  botSentIds.add(id)
}

function normalizeRow(r: any): BaileysSessionRow {
  return {
    id: Number(r.id),
    slot_key: String(r.slot_key),
    owner_user_id: r.owner_user_id != null ? Number(r.owner_user_id) : null,
    label: String(r.label || ''),
    phone_digits: String(r.phone_digits || ''),
    jid: String(r.jid || ''),
    lid: String(r.lid || ''),
    privacy_mode: r.privacy_mode === 'company_full' ? 'company_full' : 'personal_crm',
    mode_locked: Number(r.mode_locked || 0),
    is_company_default: Number(r.is_company_default || 0),
    is_brief_sender: Number(r.is_brief_sender || 0),
    status: (r.status || 'disconnected') as BaileysSessionStatus,
    last_error: r.last_error ? String(r.last_error) : null,
    last_connected_at: r.last_connected_at ? String(r.last_connected_at) : null,
    last_active_at: r.last_active_at ? String(r.last_active_at) : null,
    created_at: String(r.created_at || ''),
    updated_at: String(r.updated_at || ''),
    owner_name: r.owner_name ?? null,
    owner_email: r.owner_email ?? null,
  }
}

function loadUserMeta(userId: number | null): { id: number; email: string; name: string; role_name: string } | null {
  if (!userId) return null
  const u = q.get<any>(
    `SELECT u.id, u.email, u.name, r.name AS role_name
       FROM users u LEFT JOIN roles r ON r.id = u.role_id
      WHERE u.id = ? AND u.deleted_at IS NULL`,
    userId,
  )
  return u ? { id: Number(u.id), email: String(u.email || ''), name: String(u.name || ''), role_name: String(u.role_name || '') } : null
}

export function isPinnedSession(row: BaileysSessionRow): boolean {
  if (row.slot_key === 'company' || row.is_company_default === 1 || row.is_brief_sender === 1 || row.privacy_mode === 'company_full') {
    return true
  }
  const u = loadUserMeta(row.owner_user_id)
  if (u && isOwnerSwkUser(u)) return true
  return false
}

export function getSessionById(sessionId: number): BaileysSessionRow | null {
  const r = q.get<any>(
    `SELECT s.*, u.name AS owner_name, u.email AS owner_email
       FROM wa_baileys_sessions s LEFT JOIN users u ON u.id = s.owner_user_id
      WHERE s.id = ?`,
    sessionId,
  )
  return r ? normalizeRow(r) : null
}

export function getUserSession(userId: number): BaileysSessionRow | null {
  const r = q.get<any>(
    `SELECT s.*, u.name AS owner_name, u.email AS owner_email
       FROM wa_baileys_sessions s LEFT JOIN users u ON u.id = s.owner_user_id
      WHERE s.slot_key = ?`,
    `user:${userId}`,
  )
  return r ? normalizeRow(r) : null
}

export function getOrCreateUserSession(userId: number, label?: string): BaileysSessionRow {
  const existing = getUserSession(userId)
  if (existing) {
    if (label && label.trim() && label.trim() !== existing.label) {
      q.run(`UPDATE wa_baileys_sessions SET label = ?, updated_at = ? WHERE id = ?`, label.trim().slice(0, 80), nowIso(), existing.id)
      return getSessionById(existing.id)!
    }
    return existing
  }
  const u = loadUserMeta(userId)
  const now = nowIso()
  const finalLabel = (label || (u ? `${u.name}'s WhatsApp` : `Staff #${userId}`)).trim().slice(0, 80)
  const id = q.insert(
    `INSERT INTO wa_baileys_sessions (slot_key, owner_user_id, label, privacy_mode, mode_locked, is_company_default, is_brief_sender, status, created_at, updated_at)
     VALUES (?,?,?,?,0,0,0,'disconnected',?,?)`,
    `user:${userId}`, userId, finalLabel, 'personal_crm', now, now,
  )
  return getSessionById(id)!
}

export function getOrCreateCompanySession(label?: string): BaileysSessionRow {
  const existing = q.get<any>(
    `SELECT s.*, u.name AS owner_name, u.email AS owner_email
       FROM wa_baileys_sessions s LEFT JOIN users u ON u.id = s.owner_user_id
      WHERE s.slot_key = 'company'`,
  )
  if (existing) {
    if (label && label.trim() && label.trim() !== existing.label) {
      q.run(`UPDATE wa_baileys_sessions SET label = ?, updated_at = ? WHERE id = ?`, label.trim().slice(0, 80), nowIso(), Number(existing.id))
      return getSessionById(Number(existing.id))!
    }
    return normalizeRow(existing)
  }
  const now = nowIso()
  const id = q.insert(
    `INSERT INTO wa_baileys_sessions (slot_key, owner_user_id, label, privacy_mode, mode_locked, is_company_default, is_brief_sender, status, created_at, updated_at)
     VALUES ('company', NULL, ?, 'company_full', 1, 1, 0, 'disconnected', ?, ?)`,
    (label || 'SWK Company Desk WhatsApp').trim().slice(0, 80), now, now,
  )
  return getSessionById(id)!
}

function toView(row: BaileysSessionRow): BaileysSessionView {
  const rt = inDemo() ? undefined : liveMap.get(row.id)
  const nowMs = Date.now()
  const qrValid = rt?.qrDataUrl && rt.qrExpiresAt && rt.qrExpiresAt > nowMs
  const pairValid = rt?.pairingCode && rt.pairingExpiresAt && rt.pairingExpiresAt > nowMs
  return {
    ...row,
    qrDataUrl: qrValid ? rt!.qrDataUrl : null,
    qrExpiresAt: qrValid ? rt!.qrExpiresAt : null,
    pairingCode: pairValid ? rt!.pairingCode : null,
    pairingExpiresAt: pairValid ? rt!.pairingExpiresAt : null,
    live: Boolean(rt) && row.status === 'connected',
    pinned: isPinnedSession(row),
  }
}

export function getSessionView(sessionId: number): BaileysSessionView | null {
  const row = getSessionById(sessionId)
  return row ? toView(row) : null
}

export function listAllSessions(): BaileysSessionView[] {
  const rows = q.all<any>(
    `SELECT s.*, u.name AS owner_name, u.email AS owner_email
       FROM wa_baileys_sessions s LEFT JOIN users u ON u.id = s.owner_user_id
      ORDER BY (CASE WHEN s.slot_key = 'company' THEN 0 ELSE 1 END), s.is_brief_sender DESC, s.is_company_default DESC, s.id ASC`,
  )
  return rows.map(r => toView(normalizeRow(r)))
}

/** Dedicated Company Baileys SIM (`slot_key='company'` or `is_company_default=1` with `owner_user_id IS NULL`). Never returns a personal/staff phone. */
export function findDedicatedCompanySession(): BaileysSessionRow | null {
  if (inDemo() || !getSetting('wa_baileys_enabled')) return null
  const r = q.get<any>(
    `SELECT s.*, u.name AS owner_name, u.email AS owner_email
       FROM wa_baileys_sessions s LEFT JOIN users u ON u.id = s.owner_user_id
      WHERE s.owner_user_id IS NULL
        AND (s.slot_key = 'company' OR s.is_company_default = 1)
        AND s.status IN ('connected', 'sleeping')
      ORDER BY (CASE WHEN s.status = 'connected' THEN 0 ELSE 1 END), s.is_company_default DESC, s.id ASC
      LIMIT 1`,
  )
  return r ? normalizeRow(r) : null
}

export function findBriefSenderSession(): BaileysSessionRow | null {
  if (inDemo() || !getSetting('wa_baileys_enabled')) return null
  const r = q.get<any>(
    `SELECT s.*, u.name AS owner_name, u.email AS owner_email
       FROM wa_baileys_sessions s LEFT JOIN users u ON u.id = s.owner_user_id
      WHERE s.is_brief_sender = 1 AND s.status IN ('connected', 'sleeping')
      ORDER BY (CASE WHEN s.status = 'connected' THEN 0 ELSE 1 END), s.id ASC
      LIMIT 1`,
  )
  return r ? normalizeRow(r) : null
}

export function findOwnerConnectedSession(): BaileysSessionRow | null {
  if (inDemo() || !getSetting('wa_baileys_enabled')) return null
  const emails = [...OWNER_EMAILS]
  const r = q.get<any>(
    `SELECT s.*, u.name AS owner_name, u.email AS owner_email
       FROM wa_baileys_sessions s JOIN users u ON u.id = s.owner_user_id
      WHERE lower(u.email) IN (${emails.map(() => '?').join(',')})
        AND s.status IN ('connected', 'sleeping')
      ORDER BY (CASE WHEN s.status = 'connected' THEN 0 ELSE 1 END), s.id ASC
      LIMIT 1`,
    ...emails,
  )
  return r ? normalizeRow(r) : null
}

export function updateSessionConfig(
  sessionId: number,
  patch: Partial<Pick<BaileysSessionRow, 'label' | 'privacy_mode' | 'mode_locked' | 'is_company_default' | 'is_brief_sender'>>,
): BaileysSessionRow {
  const existing = getSessionById(sessionId)
  if (!existing) throw new HttpError(404, 'WhatsApp session not found')
  const now = nowIso()
  tx(() => {
    if (patch.is_company_default === 1) {
      q.run(`UPDATE wa_baileys_sessions SET is_company_default = 0, updated_at = ? WHERE id <> ? AND is_company_default = 1`, now, sessionId)
    }
    if (patch.is_brief_sender === 1) {
      q.run(`UPDATE wa_baileys_sessions SET is_brief_sender = 0, updated_at = ? WHERE id <> ? AND is_brief_sender = 1`, now, sessionId)
    }
    const label = patch.label !== undefined ? String(patch.label).trim().slice(0, 80) : existing.label
    const privacyMode = patch.privacy_mode !== undefined ? (patch.privacy_mode === 'company_full' ? 'company_full' : 'personal_crm') : existing.privacy_mode
    const modeLocked = patch.mode_locked !== undefined ? (patch.mode_locked ? 1 : 0) : existing.mode_locked
    const isCompanyDefault = patch.is_company_default !== undefined ? (patch.is_company_default ? 1 : 0) : existing.is_company_default
    const isBriefSender = patch.is_brief_sender !== undefined ? (patch.is_brief_sender ? 1 : 0) : existing.is_brief_sender
    q.run(
      `UPDATE wa_baileys_sessions
          SET label = ?, privacy_mode = ?, mode_locked = ?, is_company_default = ?, is_brief_sender = ?, updated_at = ?
        WHERE id = ?`,
      label, privacyMode, modeLocked, isCompanyDefault, isBriefSender, now, sessionId,
    )
  })
  return getSessionById(sessionId)!
}

// ------------------------------------------------------------------ Encrypted DB Auth State
function encryptAuthValue(val: unknown): string {
  const json = JSON.stringify(val, BufferJSON.replacer)
  return encryptSecret(json)
}

function decryptAuthValue(rawEnc: string): { ok: true; value: any } | { ok: false; error: string } {
  const plain = decryptSecret(rawEnc)
  if (!plain) return { ok: false, error: 'decryption returned empty payload' }
  try {
    return { ok: true, value: JSON.parse(plain, BufferJSON.reviver) }
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) }
  }
}

export async function useEncryptedDbAuthState(sessionId: number): Promise<{
  state: AuthenticationState
  saveCreds: () => Promise<void>
  hasSavedCreds: boolean
}> {
  const credsRow = q.get<{ value_enc: string }>(
    `SELECT value_enc FROM wa_baileys_auth_keys WHERE session_id = ? AND key_type = 'creds' AND key_id = 'main'`,
    sessionId,
  )
  let creds: AuthenticationCreds
  let hasSavedCreds = false
  if (credsRow) {
    const parsed = decryptAuthValue(credsRow.value_enc)
    if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') {
      throw new CorruptAuthStateError(sessionId, parsed.ok ? 'invalid creds structure' : parsed.error)
    }
    creds = parsed.value as AuthenticationCreds
    hasSavedCreds = true
  } else {
    creds = initAuthCreds()
  }

  const upsertKey = (keyType: string, keyId: string, val: unknown) => {
    const now = nowIso()
    q.run(
      `INSERT INTO wa_baileys_auth_keys (session_id, key_type, key_id, value_enc, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(session_id, key_type, key_id) DO UPDATE SET value_enc = excluded.value_enc, updated_at = excluded.updated_at`,
      sessionId, keyType, keyId, encryptAuthValue(val), now,
    )
  }

  const decodeTypedValue = (type: string, value: any) => {
    if (type === 'app-state-sync-key' && value) {
      return proto.Message.AppStateSyncKeyData.fromObject(value)
    }
    return value
  }

  const keys: AuthenticationState['keys'] = {
    get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
      const data: { [id: string]: SignalDataTypeMap[T] } = {}
      if (!ids.length) return data
      const placeholders = ids.map(() => '?').join(',')
      const rows = q.all<{ key_id: string; value_enc: string }>(
        `SELECT key_id, value_enc FROM wa_baileys_auth_keys WHERE session_id = ? AND key_type = ? AND key_id IN (${placeholders})`,
        sessionId, String(type), ...ids,
      )
      for (const r of rows) {
        const parsed = decryptAuthValue(r.value_enc)
        if (!parsed.ok || parsed.value === null || parsed.value === undefined) continue
        data[r.key_id] = decodeTypedValue(String(type), parsed.value)
      }
      return data
    },
    set: async (data) => {
      tx(() => {
        for (const [category, entries] of Object.entries(data)) {
          if (!entries) continue
          for (const [id, value] of Object.entries(entries)) {
            if (value !== null && value !== undefined) {
              upsertKey(category, id, value)
            } else {
              q.run(`DELETE FROM wa_baileys_auth_keys WHERE session_id = ? AND key_type = ? AND key_id = ?`, sessionId, category, id)
            }
          }
        }
      })
    },
    clear: async () => {
      q.run(`DELETE FROM wa_baileys_auth_keys WHERE session_id = ? AND key_type <> 'creds'`, sessionId)
    },
  }

  return {
    state: { creds, keys },
    saveCreds: async () => {
      upsertKey('creds', 'main', creds)
    },
    hasSavedCreds,
  }
}

function wipeSessionAuthKeys(sessionId: number) {
  q.run(`DELETE FROM wa_baileys_auth_keys WHERE session_id = ?`, sessionId)
}

function setSessionStatus(sessionId: number, status: BaileysSessionStatus, extra?: { lastError?: string | null; phoneDigits?: string; jid?: string; lid?: string; connectedNow?: boolean }) {
  const now = nowIso()
  const parts = ['status = ?', 'updated_at = ?']
  const args: any[] = [status, now]
  if (extra?.lastError !== undefined) { parts.push('last_error = ?'); args.push(extra.lastError) }
  if (extra?.phoneDigits !== undefined) { parts.push('phone_digits = ?'); args.push(extra.phoneDigits) }
  if (extra?.jid !== undefined) { parts.push('jid = ?'); args.push(extra.jid) }
  if (extra?.lid !== undefined) { parts.push('lid = ?'); args.push(extra.lid) }
  if (extra?.connectedNow) { parts.push('last_connected_at = ?', 'last_active_at = ?'); args.push(now, now) }
  args.push(sessionId)
  q.run(`UPDATE wa_baileys_sessions SET ${parts.join(', ')} WHERE id = ?`, ...args)
}

// ------------------------------------------------------------------ Helpers: JID / Phone / Text Extraction
function digitsFromJid(jid: string | null | undefined): string {
  if (!jid) return ''
  const bare = String(jid).split('@')[0] || ''
  const userPart = bare.split(':')[0] || ''
  const digits = userPart.replace(/\D/g, '')
  return digits.length >= 7 ? normalizePhone('+' + digits) : ''
}

function bareLid(lid: string | null | undefined): string {
  const s = String(lid || '').trim().toLowerCase()
  if (!s) return ''
  const [left, domain] = s.split('@')
  return domain ? `${(left || '').split(':')[0]}@${domain}` : left || ''
}

async function resolvePeerPhoneDigits(sock: WASocket, key: any, session?: BaileysSessionRow | null): Promise<string> {
  const jid = String(key?.remoteJid || '')
  if (!jid || jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid.endsWith('@newsletter') || jid === 'status@broadcast') {
    return ''
  }
  if (jid.endsWith('@s.whatsapp.net')) {
    return digitsFromJid(jid)
  }
  const alt = String(key?.remoteJidAlt || '')
  if (alt.endsWith('@s.whatsapp.net')) {
    return digitsFromJid(alt)
  }
  if (jid.endsWith('@lid')) {
    try {
      const pn = await (sock as any)?.signalRepository?.lidMapping?.getPNForLID?.(jid)
      if (pn) return digitsFromJid(String(pn))
    } catch { /* ignore */ }
    // Fallback for self-chat ("Message Yourself") when @lid matches the session's own persisted LID
    if (session?.lid && session.phone_digits && bareLid(jid) === bareLid(session.lid)) {
      return session.phone_digits
    }
  }
  return ''
}

function extractMessageText(message: any): string | null {
  if (!message || typeof message !== 'object') return null
  const unwrapped = message.ephemeralMessage?.message
    || message.viewOnceMessage?.message
    || message.viewOnceMessageV2?.message
    || message.documentWithCaptionMessage?.message
    || message

  if (unwrapped.protocolMessage || unwrapped.senderKeyDistributionMessage || unwrapped.reactionMessage) {
    return null
  }
  if (typeof unwrapped.conversation === 'string' && unwrapped.conversation.trim()) {
    return unwrapped.conversation
  }
  if (typeof unwrapped.extendedTextMessage?.text === 'string' && unwrapped.extendedTextMessage.text.trim()) {
    return unwrapped.extendedTextMessage.text
  }
  if (unwrapped.imageMessage) {
    const cap = unwrapped.imageMessage.caption?.trim()
    return cap ? `[Image] ${cap}` : '[Image]'
  }
  if (unwrapped.videoMessage) {
    const cap = unwrapped.videoMessage.caption?.trim()
    return cap ? `[Video] ${cap}` : '[Video]'
  }
  if (unwrapped.documentMessage) {
    const fn = unwrapped.documentMessage.fileName || 'file'
    const cap = unwrapped.documentMessage.caption?.trim()
    return cap ? `[Document: ${fn}] ${cap}` : `[Document: ${fn}]`
  }
  if (unwrapped.audioMessage) {
    return unwrapped.audioMessage.ptt ? '[Voice note]' : '[Audio]'
  }
  if (unwrapped.locationMessage || unwrapped.liveLocationMessage) {
    return '[Location]'
  }
  if (unwrapped.contactMessage || unwrapped.contactsArrayMessage) {
    return '[Contact]'
  }
  if (unwrapped.buttonsResponseMessage?.selectedDisplayText) {
    return String(unwrapped.buttonsResponseMessage.selectedDisplayText)
  }
  if (unwrapped.listResponseMessage?.title) {
    return String(unwrapped.listResponseMessage.title)
  }
  return null
}

// ------------------------------------------------------------------ Cap & Idle Sleep
async function enforceSocketCap(forSessionId: number) {
  const maxActive = Math.max(1, Math.min(20, Number(getSetting('wa_baileys_max_active') || 8)))
  const activeIds = [...liveMap.keys()].filter(id => id !== forSessionId)
  if (activeIds.length < maxActive) return

  let needed = activeIds.length - maxActive + 1
  const candidates: { id: number; lastActiveMs: number }[] = []
  for (const id of activeIds) {
    const row = getSessionById(id)
    if (!row || isPinnedSession(row)) continue
    const rt = liveMap.get(id)
    candidates.push({ id, lastActiveMs: rt?.lastActiveMs ?? 0 })
  }
  candidates.sort((a, b) => a.lastActiveMs - b.lastActiveMs)
  if (candidates.length < needed) {
    throw new HttpError(429, `All ${maxActive} active WhatsApp slots are occupied by Owner/Company lines. Raise "Max simultaneous active Linked-Device sockets" in Admin → Integrations.`)
  }
  for (let i = 0; i < needed; i++) {
    await disconnectSession(candidates[i]!.id, { sleep: true })
  }
}

function ensureIdleSweeper() {
  if (idleSweepTimer) return
  idleSweepTimer = setInterval(() => {
    if (!getSetting('wa_baileys_sleep_idle_personal')) return
    const cutoff = Date.now() - IDLE_SLEEP_MS
    for (const [id, rt] of liveMap.entries()) {
      if (rt.lastActiveMs >= cutoff) continue
      const row = getSessionById(id)
      if (!row || row.status !== 'connected' || isPinnedSession(row)) continue
      void disconnectSession(id, { sleep: true }).catch(() => {})
    }
  }, 5 * 60_000)
  idleSweepTimer.unref()
}

// ------------------------------------------------------------------ Inbound Message Handler
async function handleBaileysUpsert(sessionId: number, sock: WASocket, upsert: { type?: string; messages?: any[] }) {
  if (upsert?.type && upsert.type !== 'notify') return
  const session = getSessionById(sessionId)
  if (!session) return

  for (const msg of upsert?.messages ?? []) {
    try {
      const key = msg?.key
      if (!key?.remoteJid) continue
      const peerDigits = await resolvePeerPhoneDigits(sock, key, session)
      if (!peerDigits) continue

      const msgId = String(key.id || '')
      if (msgId && botSentIds.has(msgId)) continue
      if (msgId && q.get(`SELECT id FROM whatsapp_messages WHERE wa_message_id = ? AND session_id = ? AND deleted_at IS NULL`, msgId, sessionId)) {
        continue
      }

      const text = extractMessageText(msg.message)
      if (!text) continue

      const fromMe = Boolean(key.fromMe)
      const isSelfChat = Boolean(session.phone_digits) && peerDigits === session.phone_digits
      const isCompanyLine = session.slot_key === 'company' || session.privacy_mode === 'company_full'
      const direction = fromMe ? 'out' : 'in'
      const profileName = !fromMe && msg.pushName ? String(msg.pushName).slice(0, 120) : ''

      // 1. Owner/Admin self-chat ("Message Yourself") explicit commands
      if (isSelfChat && fromMe) {
        const ownerUser = loadUserMeta(session.owner_user_id)
        const canBot = Boolean(ownerUser && (isOwnerSwkUser(ownerUser) || isAdminSwkUser(ownerUser)) && getSetting('wa_staff_bot'))
        const trimmed = text.trim()
        const isExplicitCmd = canBot && SELF_CHAT_CMD_RE.test(trimmed)
        insertRow(getDef('whatsapp_messages'), {
          at: nowLocal(),
          direction: 'out',
          wa_id: peerDigits,
          contact_name: ownerUser?.name || 'Owner',
          body: text,
          status: 'sent',
          wa_message_id: msgId || null,
          party_id: null,
          lead_id: null,
          origin: isExplicitCmd ? 'staff' : 'self_note',
          session_id: sessionId,
          owner_user_id: session.owner_user_id,
          crm_synced: 0,
          transport: 'baileys',
        })
        if (isExplicitCmd) {
          const cleanCmd = trimmed.replace(/^(?:jarvis|\?)\s+/i, '').trim()
          const answer = await handleStaffCommand(cleanCmd)
          const sendRes = await sendViaBaileys(sessionId, peerDigits, answer, { trackBotEcho: true })
          insertRow(getDef('whatsapp_messages'), {
            at: nowLocal(),
            direction: 'out',
            wa_id: peerDigits,
            contact_name: ownerUser?.name || 'Owner',
            body: answer,
            status: sendRes.ok ? 'sent' : 'failed',
            error: sendRes.ok ? null : (sendRes.error ?? 'Failed'),
            wa_message_id: sendRes.messageId ?? null,
            party_id: null,
            lead_id: null,
            origin: 'staff command',
            session_id: sessionId,
            owner_user_id: session.owner_user_id,
            crm_synced: 0,
            transport: 'baileys',
          })
        }
        continue
      }

      // 2. Leads Vault Zero-Leak Intercept — ONLY on company / company_full lines (NEVER personal_crm / Owner's personal phone)
      if (isCompanyLine && !isSelfChat) {
        const vaultMatch = lookupVaultMatchByPhone(peerDigits)
        if (vaultMatch) {
          const token = `${VAULT_REF_PREFIX}${vaultMatch.vault_ref}`
          insertRow(getDef('whatsapp_messages'), {
            at: nowLocal(),
            direction,
            wa_id: token,
            contact_name: `Vault Lead ${vaultMatch.vault_ref}`,
            body: text,
            status: fromMe ? 'sent' : 'received',
            wa_message_id: msgId || null,
            party_id: null,
            lead_id: null,
            origin: token,
            session_id: sessionId,
            owner_user_id: null,
            crm_synced: 1,
            transport: 'baileys',
          })
          if (!fromMe && vaultMatch.assigned_user_id) {
            const secrets = vaultMatch.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(vaultMatch.id) : null
            notify(
              vaultMatch.assigned_user_id,
              `WhatsApp · Vault Lead ${vaultMatch.vault_ref}`,
              scrubLeadSecretsFromText(text, secrets).slice(0, 160),
              '/inside?tab=vault',
              'info',
            )
          }
          continue
        }
      }

      // 3. Privacy mode & CRM matching (immutable at ingestion time; suppress masked/unassigned Vault matches on personal_crm)
      const personalVaultMatch = !isCompanyLine ? lookupVaultMatchByPhone(peerDigits) : null
      const unmaskedAssignedVault = Boolean(
        personalVaultMatch &&
          session.owner_user_id &&
          personalVaultMatch.assigned_user_id === session.owner_user_id &&
          personalVaultMatch.share_mode === 'unmasked',
      )
      const blockedPersonalVault = Boolean(personalVaultMatch && !unmaskedAssignedVault)
      const knownParty = blockedPersonalVault ? null : findPartyByPhone(peerDigits)
      const knownLead = blockedPersonalVault ? null : leadByPhone(peerDigits)
      const isOwnerSender = isCompanyLine && !fromMe && ownerNumbers().includes(peerDigits)
      const crmSynced = blockedPersonalVault
        ? 0
        : isCompanyLine
          ? 1
          : (knownParty || knownLead || unmaskedAssignedVault ? 1 : 0)

      const rowId = insertRow(getDef('whatsapp_messages'), {
        at: nowLocal(),
        direction,
        wa_id: peerDigits,
        contact_name: profileName || knownParty?.contact || knownLead?.company || null,
        body: text,
        status: fromMe ? 'sent' : 'received',
        wa_message_id: msgId || null,
        party_id: knownParty?.party_id ?? null,
        lead_id: knownLead?.id ?? null,
        origin: isOwnerSender ? 'staff' : fromMe ? 'phone' : knownParty ? 'customer' : knownLead ? 'lead' : 'unknown',
        session_id: sessionId,
        owner_user_id: session.owner_user_id,
        crm_synced: crmSynced,
        transport: 'baileys',
      })

      const rt = liveMap.get(sessionId)
      if (rt) rt.lastActiveMs = Date.now()
      q.run(`UPDATE wa_baileys_sessions SET last_active_at = ? WHERE id = ?`, nowIso(), sessionId)

      if (fromMe) continue

      // 4. Company-line-only Staff Bot, Customer Bot, Auto-Lead capture & strictly-scoped notifications
      if (isOwnerSender && getSetting('wa_staff_bot')) {
        const answer = await handleStaffCommand(text)
        const sendRes = await sendViaBaileys(sessionId, peerDigits, answer, { trackBotEcho: true })
        insertRow(getDef('whatsapp_messages'), {
          at: nowLocal(),
          direction: 'out',
          wa_id: peerDigits,
          contact_name: profileName || 'Owner',
          body: answer,
          status: sendRes.ok ? 'sent' : 'failed',
          error: sendRes.ok ? null : (sendRes.error ?? 'Failed'),
          wa_message_id: sendRes.messageId ?? null,
          party_id: null,
          lead_id: null,
          origin: 'staff command',
          session_id: sessionId,
          owner_user_id: session.owner_user_id,
          crm_synced: 1,
          transport: 'baileys',
        })
        continue
      }

      if (isCompanyLine && !isOwnerSender && knownParty && getSetting('wa_customer_bot')) {
        const custAnswer = handleCustomerCommand(text, knownParty.party_id)
        if (custAnswer) {
          const sendRes = await sendViaBaileys(sessionId, peerDigits, custAnswer, { trackBotEcho: true })
          insertRow(getDef('whatsapp_messages'), {
            at: nowLocal(),
            direction: 'out',
            wa_id: peerDigits,
            contact_name: profileName || knownParty.contact || null,
            body: custAnswer,
            status: sendRes.ok ? 'sent' : 'failed',
            error: sendRes.ok ? null : (sendRes.error ?? 'Failed'),
            wa_message_id: sendRes.messageId ?? null,
            party_id: knownParty.party_id,
            lead_id: null,
            origin: 'bot',
            session_id: sessionId,
            owner_user_id: session.owner_user_id,
            crm_synced: 1,
            transport: 'baileys',
          })
          continue
        }
      }

      const ownerMeta = loadUserMeta(session.owner_user_id)
      const ownerEmailLower = String(ownerMeta?.email || '').trim().toLowerCase()
      const isIsolatedOwnerSession = Boolean(
        ownerEmailLower && (OWNER_EMAILS.has(ownerEmailLower) || ADMIN_EMAILS.has(ownerEmailLower) || INDEPENDENT_EMAILS.has(ownerEmailLower)),
      )

      if (isCompanyLine && !isOwnerSender && !knownParty && !knownLead && getSetting('wa_auto_leads')) {
        const lead = createRecord(getDef('leads'), {
          company: profileName || `WhatsApp ${peerDigits}`,
          contact_name: profileName || null,
          phone: '+' + peerDigits,
          source: 'WhatsApp',
          status: 'New',
          notes: `First message: ${text.slice(0, 500)}`,
        }, SYSTEM_CTX)
        q.run(`UPDATE whatsapp_messages SET lead_id = ? WHERE id = ?`, lead.id, rowId)
        if (session.slot_key === 'company') {
          notifyRole('crm', `New WhatsApp lead: ${profileName || peerDigits}`, text.slice(0, 160), `/e/leads/${lead.id}`, 'info')
        } else if (session.owner_user_id) {
          notify(session.owner_user_id, `New WhatsApp lead: ${profileName || peerDigits}`, text.slice(0, 160), `/e/leads/${lead.id}`, 'info')
        }
      } else {
        if (session.owner_user_id) {
          notify(session.owner_user_id, `WhatsApp from ${profileName || '+' + peerDigits}`, text.slice(0, 160), '/whatsapp', 'info')
        }
        // Only broadcast to crm:approve role for shared Company Desk non-Vault chats (NEVER Owner/Admin/Rex or Vault Leads)
        if (session.slot_key === 'company' && !personalVaultMatch && !isOwnerSender && !isIsolatedOwnerSession && crmSynced === 1) {
          notifyRole('crm', `WhatsApp from ${profileName || '+' + peerDigits}`, text.slice(0, 160), '/whatsapp', 'info')
        }
      }
    } catch (e: any) {
      logIntegration('whatsapp', 'baileys_inbound', false, String(e?.message ?? e).slice(0, 200))
    }
  }
}

// ------------------------------------------------------------------ Connect / Disconnect / Send
async function resolveWaVersion(): Promise<[number, number, number] | undefined> {
  if (testFactory) return [2, 3000, 1015901307]
  if (cachedWaVersion && Date.now() - cachedWaVersion.fetchedAt < 6 * 3600_000) {
    return cachedWaVersion.version
  }
  if (!versionInFlight) {
    versionInFlight = fetchLatestBaileysVersion()
      .then(res => {
        cachedWaVersion = { version: res.version, fetchedAt: Date.now() }
        return res.version
      })
      .catch(() => cachedWaVersion?.version)
      .finally(() => { versionInFlight = null })
  }
  return versionInFlight
}

function waitForSocketReady(rt: LiveRuntime, timeoutMs = 15_000): Promise<boolean> {
  if (rt.ready) return Promise.resolve(true)
  return new Promise<boolean>(resolve => {
    const timer = setTimeout(() => resolve(false), timeoutMs)
    timer.unref()
    rt.readyWaiters.push(ok => {
      clearTimeout(timer)
      resolve(ok)
    })
  })
}

export async function connectSession(sessionId: number, opts?: { pairingPhone?: string }): Promise<BaileysSessionView> {
  if (inDemo()) {
    throw new HttpError(403, 'WhatsApp Linked Devices are disabled in the demo workspace.')
  }
  if (!getSetting('wa_baileys_enabled')) {
    throw new HttpError(403, 'WhatsApp Linked Devices (Baileys) are disabled by the administrator.')
  }
  const existing = getSessionById(sessionId)
  if (!existing) throw new HttpError(404, 'WhatsApp session not found')

  // Validate pairing phone upfront BEFORE evicting any socket or creating a new socket
  let normalizedPairingPhone: string | null = null
  if (opts?.pairingPhone) {
    const digits = normalizePhone(opts.pairingPhone)
    if (!digits || digits.length < 8) {
      throw new HttpError(400, 'Enter a valid WhatsApp phone number with country code (e.g. 9715XXXXXXXX).')
    }
    normalizedPairingPhone = digits
  }

  const inflight = connectingMap.get(sessionId)
  if (inflight) return inflight

  const run = (async (): Promise<BaileysSessionView> => {
    clearReconnectTimer(sessionId)
    const alreadyLive = liveMap.get(sessionId)
    if (alreadyLive && existing.status === 'connected' && !normalizedPairingPhone) {
      alreadyLive.lastActiveMs = Date.now()
      return getSessionView(sessionId)!
    }

    // Load encrypted auth state & WA version before evicting anyone so corrupt creds or network errors fail cleanly
    let auth: Awaited<ReturnType<typeof useEncryptedDbAuthState>>
    try {
      auth = await useEncryptedDbAuthState(sessionId)
    } catch (e: any) {
      if (e instanceof CorruptAuthStateError) {
        setSessionStatus(sessionId, 'error', { lastError: e.message })
        return getSessionView(sessionId)!
      }
      throw e
    }
    const version = await resolveWaVersion()

    // Close stale live socket for this session if reconnecting
    if (alreadyLive) {
      alreadyLive.intentionalClose = true
      if (alreadyLive.pairingTimer) clearTimeout(alreadyLive.pairingTimer)
      for (const w of alreadyLive.openWaiters.splice(0)) w(false)
      for (const w of alreadyLive.readyWaiters.splice(0)) w(false)
      try { alreadyLive.socket.end(undefined) } catch { /* ignore */ }
      liveMap.delete(sessionId)
    }

    // Enforce socket cap AFTER all async awaits and right before synchronous liveMap.set() to prevent TOCTOU races
    await enforceSocketCap(sessionId)
    setSessionStatus(sessionId, 'connecting', { lastError: null })

    const socketConfig: Parameters<typeof makeWASocket>[0] = {
      auth: {
        creds: auth.state.creds,
        keys: makeCacheableSignalKeyStore(auth.state.keys, silentLogger),
      },
      logger: silentLogger,
      browser: ['SWK OS', 'Chrome', '1.0.0'],
      syncFullHistory: false,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      ...(version ? { version } : {}),
    }
    const sock = testFactory
      ? testFactory(socketConfig, { sessionId, slotKey: existing.slot_key })
      : makeWASocket(socketConfig)

    const rt: LiveRuntime = {
      sessionId,
      socket: sock,
      qrDataUrl: null,
      qrExpiresAt: null,
      pairingCode: null,
      pairingExpiresAt: null,
      pairingTimer: null,
      intentionalClose: false,
      lastActiveMs: Date.now(),
      openWaiters: [],
      readyWaiters: [],
      ready: Boolean(testFactory),
    }
    liveMap.set(sessionId, rt)
    ensureIdleSweeper()

    if (!auth.state.creds.registered) {
      rt.pairingTimer = setTimeout(() => {
        const cur = getSessionById(sessionId)
        if (cur && cur.status !== 'connected') {
          void disconnectSession(sessionId, { logout: false }).catch(() => {})
        }
      }, QR_PAIRING_TIMEOUT_MS)
      rt.pairingTimer.unref()
    }

    sock.ev.on('creds.update', () => {
      void auth.saveCreds().catch(err => logIntegration('whatsapp', 'baileys_creds', false, String(err?.message ?? err)))
    })

    sock.ev.on('connection.update', (update: any) => {
      if (liveMap.get(sessionId) !== rt) return
      if (update.qr || update.connection === 'open') {
        rt.ready = true
        for (const w of rt.readyWaiters.splice(0)) w(true)
      }
      if (update.qr) {
        void QRCode.toDataURL(String(update.qr), { width: 280, margin: 2 })
          .then(url => {
            if (liveMap.get(sessionId) !== rt) return
            rt.qrDataUrl = url
            rt.qrExpiresAt = Date.now() + 55_000
            setSessionStatus(sessionId, 'qr', { lastError: null })
          })
          .catch(() => {})
      }
      if (update.connection === 'open') {
        reconnectAttemptsMap.delete(sessionId)
        clearReconnectTimer(sessionId)
        rt.qrDataUrl = null
        rt.qrExpiresAt = null
        rt.pairingCode = null
        rt.pairingExpiresAt = null
        if (rt.pairingTimer) { clearTimeout(rt.pairingTimer); rt.pairingTimer = null }
        const meId = String(sock.user?.id || auth.state.creds.me?.id || '')
        const meLid = String((sock.user as any)?.lid || '')
        const digits = digitsFromJid(meId)
        setSessionStatus(sessionId, 'connected', {
          lastError: null,
          phoneDigits: digits || existing.phone_digits,
          jid: meId || existing.jid,
          lid: meLid || existing.lid,
          connectedNow: true,
        })
        for (const w of rt.openWaiters.splice(0)) w(true)
      }
      if (update.connection === 'close') {
        if (rt.pairingTimer) { clearTimeout(rt.pairingTimer); rt.pairingTimer = null }
        for (const w of rt.openWaiters.splice(0)) w(false)
        for (const w of rt.readyWaiters.splice(0)) w(false)
        liveMap.delete(sessionId)
        if (rt.intentionalClose || shuttingDown) return

        const statusCode = Number(update.lastDisconnect?.error?.output?.statusCode ?? update.lastDisconnect?.error?.statusCode ?? 0)
        const errMsg = String(update.lastDisconnect?.error?.message || `Disconnected (${statusCode || 'closed'})`).slice(0, 200)
        if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
          reconnectAttemptsMap.delete(sessionId)
          clearReconnectTimer(sessionId)
          wipeSessionAuthKeys(sessionId)
          setSessionStatus(sessionId, 'logged_out', { lastError: 'WhatsApp was unlinked on your phone. Scan QR to connect again.' })
          if (existing.owner_user_id) {
            notify(existing.owner_user_id, 'WhatsApp disconnected', 'Your linked WhatsApp was logged out. Open WhatsApp to scan QR again.', '/whatsapp', 'warn')
          }
          return
        }
        const attempts = reconnectAttemptsMap.get(sessionId) ?? 0
        if (attempts < RECONNECT_BACKOFF_MS.length) {
          const delay = RECONNECT_BACKOFF_MS[attempts]!
          reconnectAttemptsMap.set(sessionId, attempts + 1)
          setSessionStatus(sessionId, 'connecting', { lastError: errMsg })
          clearReconnectTimer(sessionId)
          const timer = setTimeout(() => {
            reconnectTimersMap.delete(sessionId)
            if (shuttingDown) return
            const cur = getSessionById(sessionId)
            if (!cur || cur.status === 'disconnected' || cur.status === 'logged_out' || cur.status === 'sleeping') return
            void connectSession(sessionId).catch(() => {})
          }, delay)
          timer.unref()
          reconnectTimersMap.set(sessionId, timer)
        } else {
          reconnectAttemptsMap.delete(sessionId)
          setSessionStatus(sessionId, 'error', { lastError: `${errMsg} (stopped after ${RECONNECT_BACKOFF_MS.length} retries — click Reconnect)` })
        }
      }
    })

    sock.ev.on('messages.upsert', (upsert: any) => {
      if (liveMap.get(sessionId) !== rt) return
      void handleBaileysUpsert(sessionId, sock, upsert)
    })

    if (normalizedPairingPhone && !auth.state.creds.registered) {
      try {
        if (!testFactory) {
          // Baileys v7 requires WebSocket + Noise handshake open before requestPairingCode()
          const ready = await waitForSocketReady(rt, 15_000)
          if (!ready) throw new Error('Timed out waiting for WhatsApp connection before generating pairing code.')
        }
        const code = await sock.requestPairingCode(normalizedPairingPhone)
        rt.pairingCode = String(code || '').trim()
        rt.pairingExpiresAt = Date.now() + QR_PAIRING_TIMEOUT_MS
        setSessionStatus(sessionId, 'qr', { lastError: null, phoneDigits: normalizedPairingPhone })
      } catch (e: any) {
        rt.intentionalClose = true
        if (rt.pairingTimer) { clearTimeout(rt.pairingTimer); rt.pairingTimer = null }
        for (const w of rt.openWaiters.splice(0)) w(false)
        for (const w of rt.readyWaiters.splice(0)) w(false)
        liveMap.delete(sessionId)
        try { sock.end(undefined) } catch { /* ignore */ }
        const msg = String(e?.message ?? 'Could not generate 8-digit pairing code').slice(0, 200)
        setSessionStatus(sessionId, 'error', { lastError: msg })
        throw new HttpError(502, msg)
      }
    }

    return getSessionView(sessionId)!
  })()

  connectingMap.set(sessionId, run)
  try {
    return await run
  } finally {
    if (connectingMap.get(sessionId) === run) connectingMap.delete(sessionId)
  }
}

export async function disconnectSession(sessionId: number, opts?: { logout?: boolean; sleep?: boolean }): Promise<BaileysSessionView | null> {
  if (inDemo()) {
    throw new HttpError(403, 'WhatsApp Linked Devices are disabled in the demo workspace.')
  }
  const row = getSessionById(sessionId)
  if (!row) return null
  clearReconnectTimer(sessionId)
  reconnectAttemptsMap.delete(sessionId)
  const rt = liveMap.get(sessionId)
  if (rt) {
    rt.intentionalClose = true
    if (rt.pairingTimer) { clearTimeout(rt.pairingTimer); rt.pairingTimer = null }
    for (const w of rt.openWaiters.splice(0)) w(false)
    for (const w of rt.readyWaiters.splice(0)) w(false)
    liveMap.delete(sessionId)
    try {
      if (opts?.logout) await rt.socket.logout().catch(() => rt.socket.end(undefined))
      else rt.socket.end(undefined)
    } catch { /* ignore */ }
  }
  if (opts?.logout) {
    wipeSessionAuthKeys(sessionId)
    setSessionStatus(sessionId, 'logged_out', { lastError: null, phoneDigits: '', jid: '', lid: '' })
  } else if (opts?.sleep) {
    setSessionStatus(sessionId, 'sleeping', { lastError: null })
  } else {
    setSessionStatus(sessionId, 'disconnected', { lastError: null })
  }
  return getSessionView(sessionId)
}

function checkRateLimit(sessionId: number): boolean {
  const now = Date.now()
  const cutoff = now - RATE_WINDOW_MS
  const list = (sendTimestamps.get(sessionId) ?? []).filter(ts => ts > cutoff)
  if (list.length >= RATE_MAX_PER_MIN) {
    sendTimestamps.set(sessionId, list)
    return false
  }
  list.push(now)
  sendTimestamps.set(sessionId, list)
  return true
}

async function waitUntilOpen(sessionId: number, timeoutMs = 15_000): Promise<boolean> {
  const row = getSessionById(sessionId)
  if (row?.status === 'connected' && liveMap.has(sessionId)) return true
  const rt = liveMap.get(sessionId)
  if (!rt) return false
  return new Promise<boolean>(resolve => {
    const timer = setTimeout(() => resolve(false), timeoutMs)
    timer.unref()
    rt.openWaiters.push(ok => {
      clearTimeout(timer)
      resolve(ok)
    })
  })
}

export async function sendViaBaileys(
  sessionId: number,
  toDigitsRaw: string,
  text: string,
  opts?: { trackBotEcho?: boolean },
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  if (inDemo()) return { ok: false, error: 'WhatsApp Linked Devices are disabled in the demo workspace.' }
  const toDigits = normalizePhone(toDigitsRaw)
  if (!toDigits) return { ok: false, error: 'No valid phone number' }

  const row = getSessionById(sessionId)
  if (!row) return { ok: false, error: 'Linked WhatsApp line not found' }

  if (!liveMap.has(sessionId) && row.status === 'sleeping') {
    try {
      await connectSession(sessionId)
      const opened = await waitUntilOpen(sessionId, 15_000)
      if (!opened) return { ok: false, error: 'Linked WhatsApp line is waking up. Please retry in a few seconds.' }
    } catch (e: any) {
      return { ok: false, error: String(e?.message ?? e) }
    }
  } else if (row.status === 'connecting' || connectingMap.has(sessionId)) {
    try {
      const pending = connectingMap.get(sessionId)
      if (pending) await pending
      const opened = await waitUntilOpen(sessionId, 15_000)
      if (!opened) return { ok: false, error: 'Linked WhatsApp line is still connecting. Please retry in a few seconds.' }
    } catch (e: any) {
      return { ok: false, error: String(e?.message ?? e) }
    }
  }

  const rt = liveMap.get(sessionId)
  const fresh = getSessionById(sessionId)
  if (!rt || fresh?.status !== 'connected') {
    return { ok: false, error: 'Linked WhatsApp line is not connected. Open WhatsApp to scan QR or reconnect.' }
  }

  if (!checkRateLimit(sessionId)) {
    return { ok: false, error: 'Anti-ban rate limit reached (max 20 messages/minute per WhatsApp line). Wait a moment and retry.' }
  }

  const targetJid = `${toDigits}@s.whatsapp.net`
  try {
    const sent = await rt.socket.sendMessage(targetJid, { text: text.slice(0, 4096) })
    const messageId = sent?.key?.id ? String(sent.key.id) : undefined
    if (opts?.trackBotEcho !== false && messageId) {
      trackBotSentId(messageId)
    }
    rt.lastActiveMs = Date.now()
    q.run(`UPDATE wa_baileys_sessions SET last_active_at = ? WHERE id = ?`, nowIso(), sessionId)
    return { ok: true, messageId }
  } catch (e: any) {
    const err = String(e?.message ?? e).slice(0, 200)
    logIntegration('whatsapp', 'baileys_send', false, `Session #${sessionId} send failed: ${err}`)
    return { ok: false, error: err }
  }
}

export async function bootBaileysSessions(): Promise<void> {
  if (inDemo() || !getSetting('wa_baileys_enabled')) return
  const maxActive = Math.max(1, Math.min(20, Number(getSetting('wa_baileys_max_active') || 8)))
  const sleepPersonal = Boolean(getSetting('wa_baileys_sleep_idle_personal'))
  const rows = q.all<any>(
    `SELECT s.*, u.name AS owner_name, u.email AS owner_email
       FROM wa_baileys_sessions s
       LEFT JOIN users u ON u.id = s.owner_user_id
       JOIN wa_baileys_auth_keys k ON k.session_id = s.id AND k.key_type = 'creds' AND k.key_id = 'main'
      WHERE s.status NOT IN ('logged_out', 'disconnected')
      ORDER BY s.is_brief_sender DESC,
               s.is_company_default DESC,
               (CASE WHEN s.slot_key = 'company' THEN 1 ELSE 0 END) DESC,
               (CASE WHEN s.privacy_mode = 'company_full' THEN 1 ELSE 0 END) DESC,
               s.id ASC`,
  ).map(normalizeRow)

  // Prioritize pinned sessions (Company Desk, Brief Sender, Company Default, Owner Shabib) ahead of staff personal lines
  rows.sort((a, b) => Number(isPinnedSession(b)) - Number(isPinnedSession(a)))

  let started = 0
  for (const r of rows) {
    const pinned = isPinnedSession(r)
    if ((sleepPersonal && !pinned) || started >= maxActive) {
      setSessionStatus(r.id, 'sleeping', { lastError: null })
      continue
    }
    started++
    void connectSession(r.id).catch(err => logIntegration('whatsapp', 'baileys_boot', false, `Session #${r.id}: ${err?.message ?? err}`))
  }
}

export async function shutdownBaileysSessions(): Promise<void> {
  shuttingDown = true
  if (idleSweepTimer) { clearInterval(idleSweepTimer); idleSweepTimer = null }
  for (const t of reconnectTimersMap.values()) clearTimeout(t)
  reconnectTimersMap.clear()
  reconnectAttemptsMap.clear()
  for (const rt of liveMap.values()) {
    rt.intentionalClose = true
    if (rt.pairingTimer) clearTimeout(rt.pairingTimer)
    for (const w of rt.openWaiters.splice(0)) w(false)
    for (const w of rt.readyWaiters.splice(0)) w(false)
    try { rt.socket.end(undefined) } catch { /* ignore */ }
  }
  liveMap.clear()
  connectingMap.clear()
  shuttingDown = false
}
