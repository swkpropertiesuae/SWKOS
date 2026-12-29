import { q, tx } from '../db'
import { audit, getDef } from '../engine'
import { decryptSecret, encryptSecret, hmacWithAppSecret } from '../settings'
import { bad, forbidden, notFound, nowIso } from '../util'
import { liveBus, liveScope, notify } from '../notify'
import { dispatchPushToUser } from '../integrations/push'
import { normalizePhone } from '../integrations/whatsapp'
import { canAccessCrmVault, isAdminSwkUser, isManagerSwkUser, isOwnerSwkUser } from '../staff-access'
import type { SessionUser } from '../engine'

export const MASKED_PHONE = '•••••••••• (Vault Masked)'
export const MASKED_EMAIL = '••••••@•••••• (Vault Masked)'
export const MASKED_DETAIL = 'Restricted by Vault Policy'
export const VAULT_REF_PREFIX = 'vault:'

export const VAULT_LEAD_CATEGORIES = [
  'Buyer',
  'Seller',
  'Tenant',
  'Landlord',
  'Investor',
  'Developer',
  'VIP Referral',
] as const

export const VAULT_LEAD_STATUSES = [
  'In Vault',
  'Shared',
  'Contacted',
  'Qualified',
  'Viewing',
  'Negotiation',
  'Closed Won',
  'Closed Lost',
  'On Hold',
] as const

export interface VaultPhoneMatch {
  kind: 'inside_vault_lead' | 'crm_vault_property'
  id: number
  vault_ref: string
  assigned_user_id: number | null
  /** 'unmasked' when Management shared the lead with its contact details visible to the assigned agent. */
  share_mode?: 'masked' | 'unmasked'
}

export type VaultShareMode = 'masked' | 'unmasked'
export const VAULT_SHARE_MODES: readonly VaultShareMode[] = ['masked', 'unmasked']

const shareModeOf = (v: unknown): VaultShareMode => (v === 'unmasked' ? 'unmasked' : 'masked')

export interface VaultLeadSecrets {
  id: number
  vault_ref: string
  client_name: string
  phone: string
  secondary_phone: string
  email: string
  exact_unit: string
  private_details: string
  assigned_user_id: number | null
}

function cleanStr(v: unknown, max = 500): string {
  if (v === null || v === undefined) return ''
  return String(v).trim().slice(0, max)
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, '\\$&')
}

function sanitizeSecretInput(v: unknown, max = 500): string {
  const s = cleanStr(v, max)
  // Prevent enc:v1: spoofing from bypassing encryption
  return s.startsWith('enc:v1:') ? '' : s
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * HARDCODED CUSTODY BOUNDARY:
 * ONLY Supreme Owner (shabib@swk.properties) and System Admin (admin@swk.properties)
 * can create, edit, reveal, share, recall, or see raw contact details for Leads Vault records.
 * Managers, HR, Office Admin, Agents, Restricted Staff, and Portal users are ALWAYS masked.
 */
export function isLeadVaultCustodian(
  user:
    | { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null }
    | null
    | undefined,
): boolean {
  if (!user || user.party_id) return false
  return isOwnerSwkUser(user) || isAdminSwkUser(user)
}

export function canSeeUnmaskedVaultMatch(
  user:
    | { email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null }
    | null
    | undefined,
  match: VaultPhoneMatch | null | undefined,
): boolean {
  if (!user || user.party_id) return false
  if (!match) return true
  if (match.kind === 'inside_vault_lead') {
    if (isLeadVaultCustodian(user)) return true
    // Unmasked assignment: only the agent the lead is shared with sees its contact details.
    return match.share_mode === 'unmasked' && match.assigned_user_id != null && match.assigned_user_id === (user as any).id
  }
  return canAccessCrmVault(user)
}

export function vaultPhoneHash(raw: string | null | undefined): string {
  const norm = normalizePhone(raw)
  if (!norm || norm.length < 6) return ''
  return hmacWithAppSecret('inside-vault-phone:' + norm)
}

export function vaultEmailHash(raw: string | null | undefined): string {
  const s = cleanStr(raw, 250).toLowerCase()
  if (!s || !s.includes('@')) return ''
  return hmacWithAppSecret('inside-vault-email:' + s)
}

function legacyCrmPhoneHash(raw: string | null | undefined): string[] {
  const out = new Set<string>()
  const rawDigits = String(raw ?? '').replace(/\D+/g, '')
  if (rawDigits.length >= 6) out.add(hmacWithAppSecret('crm-phone:' + rawDigits))
  const norm = normalizePhone(raw)
  if (norm.length >= 6) out.add(hmacWithAppSecret('crm-phone:' + norm))
  return [...out]
}

/**
 * Scrubs emails and phone-like digit sequences from free text while leaving dates (YYYY-MM-DD)
 * and currency amounts with commas (AED 2,500,000) intact.
 */
export function scrubSensitivePii(input: string | null | undefined): string {
  let out = String(input ?? '')
  if (!out) return ''
  // Neutralize email addresses
  out = out.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED EMAIL]')
  // Neutralize phone numbers (7+ digits separated by spaces, dashes, dots, or parens)
  out = out.replace(/(?:\+?\d[\d\s().-]{6,20}\d)/g, (match) => {
    const trimmed = match.trim()
    // Preserve ISO dates (2026-12-09) and slash/dot dates (09/12/2026, 09.12.2026)
    if (/^\d{4}[-/.]\d{2}[-/.]\d{2}$/.test(trimmed) || /^\d{2}[-/.]\d{2}[-/.]\d{4}$/.test(trimmed)) {
      return match
    }
    const digits = trimmed.replace(/\D+/g, '')
    if (digits.length >= 7) return '[REDACTED NUMBER]'
    return match
  })
  return out
}

/**
 * Scrubs both generic PII patterns and vendor-name strings out of upstream error responses
 * before storing in logs or returning to clients.
 */
export function scrubUpstreamError(err: unknown): string {
  const base = String(err ?? '').replace(/zadarma/gi, 'Cloud PBX')
  return scrubSensitivePii(base).slice(0, 260)
}

const COMMON_RE_WORDS = new Set([
  'dubai', 'marina', 'downtown', 'palm', 'jumeirah', 'hills', 'estate', 'creek', 'harbour',
  'tower', 'towers', 'villa', 'villas', 'apartment', 'penthouse', 'studio', 'bedroom',
  'buyer', 'seller', 'tenant', 'landlord', 'investor', 'client', 'owner', 'lead', 'vault',
  'property', 'properties', 'business', 'bay', 'jlt', 'jvc', 'jvt', 'emaar', 'damac', 'nakheel',
  'sobha', 'azizi', 'binghatti', 'meraas', 'aldar', 'ready', 'offplan', 'cash', 'mortgage',
])

/**
 * Scrubs a specific Vault Lead's own decrypted secrets (phone, secondary phone, local suffix,
 * email, client name, exact unit) out of any text before returning to non-custodians.
 */
export function scrubLeadSecretsFromText(text: string | null | undefined, secrets: VaultLeadSecrets | null | undefined): string {
  let out = scrubSensitivePii(text)
  if (!out || !secrets) return out

  const scrubDigitsVariants = (raw: string) => {
    const norm = normalizePhone(raw)
    const rawDigits = raw.replace(/\D+/g, '')
    const candidates = new Set<string>()
    for (const d of [norm, rawDigits]) {
      if (d.length >= 7) {
        candidates.add(d)
        candidates.add(d.slice(-9))
        candidates.add(d.slice(-7))
      }
    }
    for (const seq of candidates) {
      if (seq.length < 7) continue
      const pattern = seq.split('').join('[\\s().-]*')
      out = out.replace(new RegExp(pattern, 'g'), '[REDACTED NUMBER]')
    }
  }

  if (secrets.phone) scrubDigitsVariants(secrets.phone)
  if (secrets.secondary_phone) scrubDigitsVariants(secrets.secondary_phone)

  if (secrets.email) {
    out = out.replace(new RegExp(escapeRegex(secrets.email), 'gi'), '[REDACTED EMAIL]')
    const local = secrets.email.split('@')[0] || ''
    if (local.length >= 5) {
      out = out.replace(new RegExp(`\\b${escapeRegex(local)}\\b`, 'gi'), '[REDACTED]')
    }
  }

  if (secrets.client_name && secrets.client_name.length >= 2) {
    out = out.replace(new RegExp(escapeRegex(secrets.client_name), 'gi'), `Protected Lead (${secrets.vault_ref})`)
    const tokens = secrets.client_name.split(/[\s,.-]+/).filter(t => t.length >= 4)
    for (const tok of tokens) {
      if (COMMON_RE_WORDS.has(tok.toLowerCase())) continue
      out = out.replace(new RegExp(`\\b${escapeRegex(tok)}\\b`, 'gi'), '[REDACTED NAME]')
    }
  }

  if (secrets.exact_unit && secrets.exact_unit.length >= 3) {
    out = out.replace(new RegExp(escapeRegex(secrets.exact_unit), 'gi'), '[REDACTED UNIT]')
  }

  return out
}

export function isOpaqueVaultToken(raw: string | null | undefined): boolean {
  return String(raw || '').trim().toLowerCase().startsWith(VAULT_REF_PREFIX)
}

export function parseVaultRefToken(raw: string | null | undefined): string | null {
  const s = String(raw || '').trim()
  if (!s) return null
  if (s.toLowerCase().startsWith(VAULT_REF_PREFIX)) {
    const ref = s.slice(VAULT_REF_PREFIX.length).trim().toUpperCase()
    return ref || null
  }
  if (/^VL-\d{3,}$/i.test(s)) return s.toUpperCase()
  return null
}

export function lookupVaultMatchByRef(refOrToken: string | null | undefined): VaultPhoneMatch | null {
  const ref = parseVaultRefToken(refOrToken)
  if (!ref) return null
  const row = q.get<{ id: number; vault_ref: string; assigned_user_id: number | null; share_mode: string | null }>(
    `SELECT id, vault_ref, assigned_user_id, share_mode FROM inside_vault_leads WHERE deleted_at IS NULL AND upper(vault_ref) = ? LIMIT 1`,
    ref,
  )
  if (row) {
    return { kind: 'inside_vault_lead', id: row.id, vault_ref: row.vault_ref, assigned_user_id: row.assigned_user_id, share_mode: shareModeOf(row.share_mode) }
  }
  const crmRow = q.get<{ id: number; external_deal_id: string; assigned_user_id: number | null }>(
    `SELECT id, external_deal_id, assigned_user_id FROM crm_vault_properties WHERE upper(external_deal_id) = ? LIMIT 1`,
    ref,
  )
  if (crmRow) {
    return {
      kind: 'crm_vault_property',
      id: crmRow.id,
      vault_ref: crmRow.external_deal_id,
      assigned_user_id: crmRow.assigned_user_id,
    }
  }
  return null
}

/**
 * Checks whether a phone number (or opaque 'vault:VL-0001' token) belongs to ANY protected
 * Leads Vault entry (checked first — strictest Owner/Admin custody) OR legacy CRM Vault Property.
 */
export function lookupVaultMatchByPhone(rawPhone: string | null | undefined): VaultPhoneMatch | null {
  const s = String(rawPhone ?? '').trim()
  if (!s) return null
  if (isOpaqueVaultToken(s)) return lookupVaultMatchByRef(s)

  const h = vaultPhoneHash(s)
  if (h) {
    const ivl = q.get<{ id: number; vault_ref: string; assigned_user_id: number | null; share_mode: string | null }>(
      `SELECT id, vault_ref, assigned_user_id, share_mode
       FROM inside_vault_leads
       WHERE deleted_at IS NULL AND (phone_hash = ? OR secondary_phone_hash = ?)
       ORDER BY id DESC LIMIT 1`,
      h,
      h,
    )
    if (ivl) {
      return {
        kind: 'inside_vault_lead',
        id: ivl.id,
        vault_ref: ivl.vault_ref,
        assigned_user_id: ivl.assigned_user_id,
        share_mode: shareModeOf(ivl.share_mode),
      }
    }
  }

  const crmHashes = legacyCrmPhoneHash(s)
  for (const ch of crmHashes) {
    const crm = q.get<{ id: number; external_deal_id: string; assigned_user_id: number | null }>(
      `SELECT id, external_deal_id, assigned_user_id
       FROM crm_vault_properties
       WHERE direct_mobile_hash = ?
       ORDER BY id DESC LIMIT 1`,
      ch,
    )
    if (crm) {
      return {
        kind: 'crm_vault_property',
        id: crm.id,
        vault_ref: crm.external_deal_id,
        assigned_user_id: crm.assigned_user_id,
      }
    }
  }

  return null
}

/** Server-memory-only decryptor for masked relay / scrubbing. NEVER serialize directly to non-custodians. */
export function getVaultLeadSecretsForServerMemory(vaultLeadId: number): VaultLeadSecrets | null {
  const r = q.get<any>(
    `SELECT id, vault_ref, client_name_enc, phone_enc, secondary_phone_enc, email_enc, exact_unit_enc, private_details_enc, assigned_user_id
     FROM inside_vault_leads
     WHERE id = ? AND deleted_at IS NULL`,
    vaultLeadId,
  )
  if (!r) return null
  return {
    id: r.id,
    vault_ref: r.vault_ref,
    client_name: r.client_name_enc ? decryptSecret(r.client_name_enc) : '',
    phone: r.phone_enc ? decryptSecret(r.phone_enc) : '',
    secondary_phone: r.secondary_phone_enc ? decryptSecret(r.secondary_phone_enc) : '',
    email: r.email_enc ? decryptSecret(r.email_enc) : '',
    exact_unit: r.exact_unit_enc ? decryptSecret(r.exact_unit_enc) : '',
    private_details: r.private_details_enc ? decryptSecret(r.private_details_enc) : '',
    assigned_user_id: r.assigned_user_id ?? null,
  }
}

export function resolveVaultTargetForUser(
  user: SessionUser,
  idOrRef: number | string,
  useSecondary = false,
): { lead: VaultLeadSecrets; phoneE164: string; phoneDigits: string } {
  if (!user || user.party_id) throw forbidden('Company staff only')
  let leadId: number | null = null
  if (typeof idOrRef === 'number') {
    leadId = idOrRef
  } else {
    const match = lookupVaultMatchByRef(idOrRef)
    if (match?.kind === 'inside_vault_lead') leadId = match.id
  }
  if (!leadId) throw notFound('Vault lead not found')

  const lead = getVaultLeadSecretsForServerMemory(leadId)
  if (!lead) throw notFound('Vault lead not found')

  if (!isLeadVaultCustodian(user) && lead.assigned_user_id !== user.id) {
    throw forbidden('This Vault Lead is not shared with your account')
  }

  const rawPhone = useSecondary && lead.secondary_phone ? lead.secondary_phone : lead.phone
  const digits = normalizePhone(rawPhone)
  if (!digits || digits.length < 6) {
    throw bad(useSecondary ? 'No valid secondary phone on file for this Vault Lead' : 'No valid phone number on file for this Vault Lead')
  }
  return { lead, phoneE164: `+${digits}`, phoneDigits: digits }
}

/**
 * Retroactively stamps any pre-existing pbx_calls, pbx_sms, and whatsapp_messages rows
 * matching a newly added/updated Vault Lead so historical records can NEVER leak raw digits.
 */
export function stampExistingCommsForVaultLead(vaultLeadId: number, vaultRef: string, rawPhones: string[]) {
  const norms = [...new Set(rawPhones.map(p => normalizePhone(p)).filter(p => p.length >= 6))]
  if (!norms.length) return
  const token = `${VAULT_REF_PREFIX}${vaultRef}`
  const label = `Vault Lead ${vaultRef}`
  const now = nowIso()

  const normSet = new Set(norms)

  const calls = q.all<{ id: number; direction: string; caller_id: string; destination: string }>(
    `SELECT id, direction, caller_id, destination FROM pbx_calls WHERE is_vault_masked = 0`,
  )
  for (const c of calls) {
    const cNorm = normalizePhone(c.caller_id)
    const dNorm = normalizePhone(c.destination)
    if (normSet.has(cNorm) || normSet.has(dNorm)) {
      q.run(
        `UPDATE pbx_calls
         SET is_vault_masked = 1,
             vault_lead_id = ?,
             vault_ref = ?,
             caller_id = CASE WHEN direction = 'in' THEN ? ELSE caller_id END,
             destination = CASE WHEN direction = 'out' THEN ? ELSE destination END,
             contact_name = ?,
             party_id = NULL,
             lead_id = NULL,
             raw_json = ?,
             updated_at = ?
         WHERE id = ?`,
        vaultLeadId,
        vaultRef,
        token,
        token,
        label,
        JSON.stringify({ vault_masked: true, vault_ref: vaultRef }),
        now,
        c.id,
      )
    }
  }

  const smsRows = q.all<{ id: number; phone: string }>(
    `SELECT id, phone FROM pbx_sms WHERE is_vault_masked = 0`,
  )
  for (const s of smsRows) {
    if (normSet.has(normalizePhone(s.phone))) {
      q.run(
        `UPDATE pbx_sms
         SET phone = ?,
             contact_name = ?,
             party_id = NULL,
             lead_id = NULL,
             is_vault_masked = 1,
             vault_lead_id = ?,
             vault_ref = ?
         WHERE id = ?`,
        token,
        label,
        vaultLeadId,
        vaultRef,
        s.id,
      )
    }
  }

  const waRows = q.all<{ id: number; wa_id: string }>(
    `SELECT w.id, w.wa_id
       FROM whatsapp_messages w
       LEFT JOIN wa_baileys_sessions s ON s.id = w.session_id
      WHERE w.deleted_at IS NULL
        AND w.wa_id NOT LIKE 'vault:%'
        AND COALESCE(w.crm_synced, 1) = 1
        AND (w.session_id IS NULL OR s.slot_key = 'company' OR s.privacy_mode = 'company_full')`,
  )
  for (const w of waRows) {
    if (normSet.has(normalizePhone(w.wa_id))) {
      q.run(
        `UPDATE whatsapp_messages
         SET wa_id = ?,
             contact_name = ?,
             party_id = NULL,
             lead_id = NULL,
             updated_at = ?
         WHERE id = ?`,
        token,
        label,
        now,
        w.id,
      )
    }
  }
}

function nextVaultRef(): string {
  const maxId = Number(q.val<number>(`SELECT COALESCE(MAX(id), 0) FROM inside_vault_leads`) ?? 0)
  let seq = maxId + 1
  while (true) {
    const candidate = `VL-${String(seq).padStart(4, '0')}`
    const exists = q.val<number>(`SELECT 1 FROM inside_vault_leads WHERE vault_ref = ? LIMIT 1`, candidate)
    if (!exists) return candidate
    seq++
  }
}

export function logVaultLeadActivity(
  vaultLeadId: number,
  user: { id: number; name: string },
  channel: string,
  status: string,
  summary: string,
) {
  q.run(
    `INSERT INTO inside_vault_lead_logs (vault_lead_id, user_id, user_name, channel, status, summary, created_at)
     VALUES (?,?,?,?,?,?,?)`,
    vaultLeadId,
    user.id,
    user.name,
    cleanStr(channel, 40),
    cleanStr(status, 40),
    // Never log raw numbers or emails in audit/activity trail
    scrubSensitivePii(cleanStr(summary, 500)),
    nowIso(),
  )
}

/** Sends a strictly masked Inside Chat DM notifying an agent of a newly shared Vault Lead. */
function sendMaskedVaultShareDm(fromUser: SessionUser, targetUserId: number, body: string): number {
  const now = nowIso()
  let tid = q.val<number>(
    `SELECT t.id FROM chat_threads t
     WHERE t.kind = 'dm'
       AND (SELECT COUNT(*) FROM chat_members c WHERE c.thread_id = t.id) = 2
       AND EXISTS (SELECT 1 FROM chat_members c WHERE c.thread_id = t.id AND c.user_id = ?)
       AND EXISTS (SELECT 1 FROM chat_members c WHERE c.thread_id = t.id AND c.user_id = ?)`,
    fromUser.id,
    targetUserId,
  )

  if (!tid) {
    tid = tx(() => {
      const id = q.insert(
        `INSERT INTO chat_threads (title, kind, created_by, created_at, description) VALUES (NULL, 'dm', ?, ?, NULL)`,
        fromUser.id,
        now,
      )
      q.run(`INSERT INTO chat_members (thread_id, user_id, role, joined_at) VALUES (?,?, 'member', ?)`, id, fromUser.id, now)
      if (targetUserId !== fromUser.id) {
        q.run(`INSERT INTO chat_members (thread_id, user_id, role, joined_at) VALUES (?,?, 'member', ?)`, id, targetUserId, now)
      }
      return id
    })
  }

  const msgId = q.insert(
    `INSERT INTO chat_messages (thread_id, user_id, body, kind, created_at) VALUES (?,?,?, 'text', ?)`,
    tid,
    fromUser.id,
    body.slice(0, 3500),
    now,
  )
  q.run(
    `UPDATE chat_members SET last_read_id = ?, last_delivered_id = ?, archived = 0 WHERE thread_id = ? AND user_id = ?`,
    msgId,
    msgId,
    tid,
    fromUser.id,
  )
  q.run(`UPDATE chat_members SET archived = 0 WHERE thread_id = ? AND muted = 0`, tid)

  const scope = liveScope()
  const msgShape = {
    id: msgId,
    user_id: fromUser.id,
    name: fromUser.name,
    kind: 'text',
    body,
    created_at: now,
    edited: false,
    forwarded: false,
    file: null,
    reply: null,
    reactions: [],
    status: null,
  }
  for (const uid of [...new Set([fromUser.id, targetUserId])]) {
    const prefs = q.get<{ muted: number }>(`SELECT muted FROM chat_members WHERE thread_id = ? AND user_id = ?`, tid, uid)
    liveBus.emit(`chat:${scope}:${uid}`, {
      type: 'message',
      thread_id: tid,
      thread_title: fromUser.name,
      group: false,
      muted: !!prefs?.muted,
      message: msgShape,
    })
    if (uid !== fromUser.id && !prefs?.muted) {
      void dispatchPushToUser(uid, {
        title: `${fromUser.name} · Protected Vault Lead`,
        body: body.split('\n')[0]?.replace(/\*/g, '').slice(0, 200) || 'A protected Vault Lead was shared with you',
        url: `/inside?tab=vault`,
        tag: `swk-vault-share-${tid}`,
        channel: 'swk_messages',
        threadId: tid,
        liveKey: `chat:${msgId}`,
      })
    }
  }
  return tid
}

// =========================================================================
// Owner & Admin Custodian Operations
// =========================================================================

export interface VaultLeadCreateInput {
  client_name: string
  phone: string
  secondary_phone?: string
  email?: string
  exact_unit?: string
  private_details?: string
  lead_category?: string
  community_area?: string
  property_interest?: string
  budget_band?: string
  source?: string
  agent_brief?: string
  assigned_user_id?: number | null
  send_chat_dm?: boolean
}

/**
 * Who may ASSIGN (share / recall) Vault leads to agents: the Owner, the Admin and the Operations
 * Manager. The Manager assigns without ever seeing raw contact details: only the Owner and the
 * Admin (custodians) create leads or read their secrets.
 */
export function canAssignVaultLeads(user: SessionUser | null | undefined): boolean {
  if (!user || user.party_id) return false
  return isLeadVaultCustodian(user) || isManagerSwkUser(user)
}

export function requireVaultAssigner(user: SessionUser | null | undefined) {
  if (!canAssignVaultLeads(user)) throw forbidden('Only the Owner, Admin or Operations Manager can assign Vault leads')
}

export function requireLeadVaultCustodian(user: SessionUser | null | undefined) {
  if (!isLeadVaultCustodian(user)) {
    throw forbidden('Leads Vault administration is strictly restricted to the Company Owner and System Administrator.')
  }
}

export function createVaultLead(user: SessionUser, input: VaultLeadCreateInput, ctx?: any) {
  requireLeadVaultCustodian(user)
  const clientName = sanitizeSecretInput(input.client_name, 160)
  const phone = sanitizeSecretInput(input.phone, 40)
  if (!clientName) throw bad('Client name is required')
  if (normalizePhone(phone).length < 6) throw bad('Enter a valid phone number')

  const secPhone = sanitizeSecretInput(input.secondary_phone, 40)
  const email = sanitizeSecretInput(input.email, 160)
  const exactUnit = sanitizeSecretInput(input.exact_unit, 200)
  const privateDetails = sanitizeSecretInput(input.private_details, 2000)

  const category = (VAULT_LEAD_CATEGORIES as readonly string[]).includes(String(input.lead_category || ''))
    ? String(input.lead_category)
    : 'Buyer'

  const ref = nextVaultRef()
  const now = nowIso()

  const id = q.insert(
    `INSERT INTO inside_vault_leads (
      vault_ref, lead_category,
      client_name_enc, phone_enc, phone_hash,
      secondary_phone_enc, secondary_phone_hash,
      email_enc, email_hash,
      exact_unit_enc, private_details_enc,
      community_area, property_interest, budget_band, source, agent_brief,
      status, created_by, created_at, updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'In Vault',?,?,?)`,
    ref,
    category,
    encryptSecret(clientName),
    encryptSecret(phone),
    vaultPhoneHash(phone),
    secPhone ? encryptSecret(secPhone) : '',
    secPhone ? vaultPhoneHash(secPhone) : '',
    email ? encryptSecret(email) : '',
    email ? vaultEmailHash(email) : '',
    exactUnit ? encryptSecret(exactUnit) : '',
    privateDetails ? encryptSecret(privateDetails) : '',
    cleanStr(input.community_area, 160),
    cleanStr(input.property_interest, 200),
    cleanStr(input.budget_band, 120),
    cleanStr(input.source || 'Direct', 80),
    cleanStr(input.agent_brief, 2000),
    user.id,
    now,
    now,
  )

  stampExistingCommsForVaultLead(id, ref, [phone, secPhone])
  logVaultLeadActivity(id, user, 'vault', 'Created', `Stored ${ref} (${category}) in Leads Vault`)

  if (ctx) {
    audit(ctx, getDef('branches'), id, 'vault_lead_create', { vault_ref: ref, category }, `Leads Vault ${ref}`)
  }

  if (input.assigned_user_id && Number.isInteger(input.assigned_user_id)) {
    shareVaultLeadWithAgent(user, id, input.assigned_user_id, { sendChatDm: input.send_chat_dm !== false }, ctx)
  }

  return getCustodianVaultLeadById(user, id)
}

export function updateVaultLead(
  user: SessionUser,
  vaultLeadId: number,
  patch: Partial<VaultLeadCreateInput> & { status?: string },
  ctx?: any,
) {
  requireLeadVaultCustodian(user)
  const existing = q.get<any>(`SELECT * FROM inside_vault_leads WHERE id = ? AND deleted_at IS NULL`, vaultLeadId)
  if (!existing) throw notFound('Vault lead not found')

  const sets: string[] = []
  const args: any[] = []
  const updatedPhones: string[] = []

  const setEnc = (col: string, val: unknown, max = 500) => {
    if (val === undefined) return
    const clean = sanitizeSecretInput(val, max)
    sets.push(`${col} = ?`)
    args.push(clean ? encryptSecret(clean) : '')
  }

  if (patch.client_name !== undefined) {
    const clean = sanitizeSecretInput(patch.client_name, 160)
    if (!clean) throw bad('Client name cannot be empty')
    sets.push(`client_name_enc = ?`)
    args.push(encryptSecret(clean))
  }
  if (patch.phone !== undefined) {
    const clean = sanitizeSecretInput(patch.phone, 40)
    if (normalizePhone(clean).length < 6) throw bad('Enter a valid phone number')
    sets.push(`phone_enc = ?`, `phone_hash = ?`)
    args.push(encryptSecret(clean), vaultPhoneHash(clean))
    updatedPhones.push(clean)
  }
  if (patch.secondary_phone !== undefined) {
    const clean = sanitizeSecretInput(patch.secondary_phone, 40)
    sets.push(`secondary_phone_enc = ?`, `secondary_phone_hash = ?`)
    args.push(clean ? encryptSecret(clean) : '', clean ? vaultPhoneHash(clean) : '')
    if (clean) updatedPhones.push(clean)
  }
  if (patch.email !== undefined) {
    const clean = sanitizeSecretInput(patch.email, 160)
    sets.push(`email_enc = ?`, `email_hash = ?`)
    args.push(clean ? encryptSecret(clean) : '', clean ? vaultEmailHash(clean) : '')
  }
  setEnc('exact_unit_enc', patch.exact_unit, 200)
  setEnc('private_details_enc', patch.private_details, 2000)

  if (patch.lead_category !== undefined && (VAULT_LEAD_CATEGORIES as readonly string[]).includes(patch.lead_category)) {
    sets.push(`lead_category = ?`)
    args.push(patch.lead_category)
  }
  if (patch.community_area !== undefined) { sets.push(`community_area = ?`); args.push(cleanStr(patch.community_area, 160)) }
  if (patch.property_interest !== undefined) { sets.push(`property_interest = ?`); args.push(cleanStr(patch.property_interest, 200)) }
  if (patch.budget_band !== undefined) { sets.push(`budget_band = ?`); args.push(cleanStr(patch.budget_band, 120)) }
  if (patch.source !== undefined) { sets.push(`source = ?`); args.push(cleanStr(patch.source, 80)) }
  if (patch.agent_brief !== undefined) { sets.push(`agent_brief = ?`); args.push(cleanStr(patch.agent_brief, 2000)) }
  if (patch.status !== undefined) {
    if (!(VAULT_LEAD_STATUSES as readonly string[]).includes(patch.status)) throw bad('Invalid status')
    sets.push(`status = ?`)
    args.push(patch.status)
  }

  if (sets.length) {
    sets.push(`updated_at = ?`)
    args.push(nowIso(), vaultLeadId)
    q.run(`UPDATE inside_vault_leads SET ${sets.join(', ')} WHERE id = ?`, ...args)
  }

  if (updatedPhones.length) {
    stampExistingCommsForVaultLead(vaultLeadId, existing.vault_ref, updatedPhones)
  }

  logVaultLeadActivity(vaultLeadId, user, 'vault', 'Updated', `Updated vault lead ${existing.vault_ref}`)
  if (ctx) {
    audit(ctx, getDef('branches'), vaultLeadId, 'vault_lead_update', { vault_ref: existing.vault_ref }, `Leads Vault ${existing.vault_ref}`)
  }
  return getCustodianVaultLeadById(user, vaultLeadId)
}

export function deleteVaultLead(user: SessionUser, vaultLeadId: number, ctx?: any) {
  requireLeadVaultCustodian(user)
  const existing = q.get<{ id: number; vault_ref: string }>(
    `SELECT id, vault_ref FROM inside_vault_leads WHERE id = ? AND deleted_at IS NULL`,
    vaultLeadId,
  )
  if (!existing) throw notFound('Vault lead not found')
  const now = nowIso()
  q.run(
    `UPDATE inside_vault_leads SET deleted_at = ?, assigned_user_id = NULL, assigned_at = NULL, updated_at = ? WHERE id = ?`,
    now,
    now,
    vaultLeadId,
  )
  logVaultLeadActivity(vaultLeadId, user, 'vault', 'Archived', `Archived vault lead ${existing.vault_ref}`)
  if (ctx) {
    audit(ctx, getDef('branches'), vaultLeadId, 'vault_lead_delete', { vault_ref: existing.vault_ref }, `Leads Vault ${existing.vault_ref}`)
  }
  return { ok: true, id: vaultLeadId }
}

export function shareVaultLeadWithAgent(
  user: SessionUser,
  vaultLeadId: number,
  targetUserId: number,
  opts: { sendChatDm?: boolean; note?: string; shareMode?: VaultShareMode } = {},
  ctx?: any,
) {
  requireVaultAssigner(user)
  const shareMode = shareModeOf(opts.shareMode)
  const lead = q.get<any>(`SELECT * FROM inside_vault_leads WHERE id = ? AND deleted_at IS NULL`, vaultLeadId)
  if (!lead) throw notFound('Vault lead not found')

  const staff = q.get<{ id: number; name: string; email: string }>(
    `SELECT id, name, email FROM users WHERE id = ? AND active = 1 AND deleted_at IS NULL AND party_id IS NULL`,
    targetUserId,
  )
  if (!staff) throw bad('Target staff member not found or inactive')

  const now = nowIso()
  const nextStatus = lead.status === 'In Vault' ? 'Shared' : lead.status
  q.run(
    `UPDATE inside_vault_leads
     SET assigned_user_id = ?, assigned_by_user_id = ?, assigned_at = ?, status = ?, share_mode = ?, updated_at = ?
     WHERE id = ?`,
    staff.id,
    user.id,
    now,
    nextStatus,
    shareMode,
    now,
    vaultLeadId,
  )

  const secrets = getVaultLeadSecretsForServerMemory(vaultLeadId)
  const safeNote = opts.note ? scrubLeadSecretsFromText(opts.note, secrets) : ''
  const safeArea = scrubLeadSecretsFromText(lead.community_area || 'Dubai', secrets)
  const safeInterest = scrubLeadSecretsFromText(lead.property_interest || 'Property enquiry', secrets)
  const safeBudget = scrubLeadSecretsFromText(lead.budget_band || 'See brief', secrets)

  logVaultLeadActivity(vaultLeadId, user, 'share', 'Shared', `Shared ${lead.vault_ref} with ${staff.name} (${shareMode === 'unmasked' ? 'contact details visible' : 'masked'})`)
  if (ctx) {
    audit(
      ctx,
      getDef('branches'),
      vaultLeadId,
      'vault_lead_share',
      { vault_ref: lead.vault_ref, assigned_user_id: staff.id, staff_name: staff.name, share_mode: shareMode },
      `Shared ${lead.vault_ref} with ${staff.name}`,
    )
  }

  notify(
    staff.id,
    `Protected Vault Lead Shared · ${lead.vault_ref}`,
    shareMode === 'unmasked'
      ? `${lead.lead_category} · ${safeArea} · ${safeInterest}. Open Leads in SWK Inside to call, message and add remarks.`
      : `${lead.lead_category} · ${safeArea} · ${safeInterest}. Number & private details are strictly masked — open Leads in SWK Inside to call or message.`,
    '/inside?tab=vault',
    'info',
  )

  let chatThreadId: number | null = null
  if (opts.sendChatDm !== false) {
    const dmBody = [
      `🔒 *Protected Vault Lead Shared · ${lead.vault_ref}*`,
      `• Category: ${lead.lead_category}`,
      `• Area: ${safeArea}`,
      `• Requirement: ${safeInterest}`,
      `• Budget: ${safeBudget}`,
      shareMode === 'unmasked' ? '• Contact Details: visible in your Leads tab' : `• Contact Details: ${MASKED_PHONE} (Masked)`,
      safeNote ? `• Note: ${safeNote}` : '',
      `Open the *Vault* tab in SWK Inside to place a Masked Call, SMS, or WhatsApp message.`,
    ]
      .filter(Boolean)
      .join('\n')
    chatThreadId = sendMaskedVaultShareDm(user, staff.id, dmBody)
  }

  return {
    ok: true,
    id: vaultLeadId,
    vault_ref: lead.vault_ref,
    assigned_user_id: staff.id,
    assigned_user_name: staff.name,
    share_mode: shareMode,
    chat_thread_id: chatThreadId,
  }
}

export function recallVaultLead(user: SessionUser, vaultLeadId: number, reason?: string, ctx?: any) {
  requireVaultAssigner(user)
  const lead = q.get<{ id: number; vault_ref: string; assigned_user_id: number | null }>(
    `SELECT id, vault_ref, assigned_user_id FROM inside_vault_leads WHERE id = ? AND deleted_at IS NULL`,
    vaultLeadId,
  )
  if (!lead) throw notFound('Vault lead not found')

  const now = nowIso()
  q.run(
    `UPDATE inside_vault_leads
     SET assigned_user_id = NULL, assigned_at = NULL, status = 'In Vault', share_mode = 'masked', updated_at = ?
     WHERE id = ?`,
    now,
    vaultLeadId,
  )

  logVaultLeadActivity(
    vaultLeadId,
    user,
    'recall',
    'Recalled',
    reason ? `Recalled ${lead.vault_ref}: ${scrubSensitivePii(reason).slice(0, 200)}` : `Recalled ${lead.vault_ref} back to Owner/Admin Vault`,
  )

  if (lead.assigned_user_id) {
    notify(
      lead.assigned_user_id,
      `Vault Lead Recalled · ${lead.vault_ref}`,
      `${lead.vault_ref} has been recalled to the Owner/Admin Leads Vault.`,
      '/inside?tab=vault',
      'info',
    )
  }

  if (ctx) {
    audit(ctx, getDef('branches'), vaultLeadId, 'vault_lead_recall', { vault_ref: lead.vault_ref }, `Recalled ${lead.vault_ref}`)
  }

  return { ok: true, id: vaultLeadId, vault_ref: lead.vault_ref }
}

function shapeCustodianLead(r: any) {
  return {
    id: r.id,
    vault_ref: r.vault_ref,
    lead_category: r.lead_category,
    client_name: r.client_name_enc ? decryptSecret(r.client_name_enc) : '',
    phone: r.phone_enc ? decryptSecret(r.phone_enc) : '',
    secondary_phone: r.secondary_phone_enc ? decryptSecret(r.secondary_phone_enc) : '',
    email: r.email_enc ? decryptSecret(r.email_enc) : '',
    exact_unit: r.exact_unit_enc ? decryptSecret(r.exact_unit_enc) : '',
    private_details: r.private_details_enc ? decryptSecret(r.private_details_enc) : '',
    community_area: r.community_area || '',
    property_interest: r.property_interest || '',
    budget_band: r.budget_band || '',
    source: r.source || '',
    agent_brief: r.agent_brief || '',
    status: r.status || 'In Vault',
    assigned_user_id: r.assigned_user_id ?? null,
    assigned_user_name: r.assigned_user_name || '',
    assigned_user_email: r.assigned_user_email || '',
    assigned_by_name: r.assigned_by_name || '',
    assigned_at: r.assigned_at || null,
    agent_notes: r.agent_notes || '',
    share_mode: shareModeOf(r.share_mode),
    last_contacted_at: r.last_contacted_at || null,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }
}

export function getCustodianVaultLeadById(user: SessionUser, id: number) {
  requireLeadVaultCustodian(user)
  const r = q.get<any>(
    `SELECT l.*,
            au.name AS assigned_user_name, au.email AS assigned_user_email,
            ab.name AS assigned_by_name
     FROM inside_vault_leads l
     LEFT JOIN users au ON au.id = l.assigned_user_id
     LEFT JOIN users ab ON ab.id = l.assigned_by_user_id
     WHERE l.id = ? AND l.deleted_at IS NULL`,
    id,
  )
  if (!r) throw notFound('Vault lead not found')
  return shapeCustodianLead(r)
}

export function listVaultLeadsForCustodian(
  user: SessionUser,
  params: { q?: string; status?: string; assigned_user_id?: string; category?: string } = {},
) {
  requireLeadVaultCustodian(user)
  const where: string[] = ['l.deleted_at IS NULL']
  const args: any[] = []
  if (params.status && params.status !== 'all') {
    where.push('l.status = ?')
    args.push(params.status)
  }
  if (params.category && params.category !== 'all') {
    where.push('l.lead_category = ?')
    args.push(params.category)
  }
  if (params.assigned_user_id === 'unassigned') {
    where.push('l.assigned_user_id IS NULL')
  } else if (params.assigned_user_id && /^\d+$/.test(params.assigned_user_id)) {
    where.push('l.assigned_user_id = ?')
    args.push(Number(params.assigned_user_id))
  }

  const rawRows = q.all<any>(
    `SELECT l.*,
            au.name AS assigned_user_name, au.email AS assigned_user_email,
            ab.name AS assigned_by_name
     FROM inside_vault_leads l
     LEFT JOIN users au ON au.id = l.assigned_user_id
     LEFT JOIN users ab ON ab.id = l.assigned_by_user_id
     WHERE ${where.join(' AND ')}
     ORDER BY l.id DESC
     LIMIT 300`,
    ...args,
  )

  let rows = rawRows.map(shapeCustodianLead)
  const search = cleanStr(params.q, 120).toLowerCase()
  if (search) {
    rows = rows.filter(r =>
      [
        r.vault_ref,
        r.client_name,
        r.phone,
        r.secondary_phone,
        r.email,
        r.exact_unit,
        r.community_area,
        r.property_interest,
        r.budget_band,
        r.assigned_user_name,
        r.agent_brief,
      ]
        .join(' ')
        .toLowerCase()
        .includes(search),
    )
  }

  const staff = q.all<any>(
    `SELECT u.id, u.name, u.email, COALESCE(u.designation, r.name, '') AS designation
     FROM users u
     LEFT JOIN roles r ON r.id = u.role_id
     WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL
     ORDER BY u.name ASC`,
  )

  const summary = {
    total: q.val<number>(`SELECT COUNT(*) FROM inside_vault_leads WHERE deleted_at IS NULL`) ?? 0,
    shared: q.val<number>(`SELECT COUNT(*) FROM inside_vault_leads WHERE deleted_at IS NULL AND assigned_user_id IS NOT NULL`) ?? 0,
    unassigned: q.val<number>(`SELECT COUNT(*) FROM inside_vault_leads WHERE deleted_at IS NULL AND assigned_user_id IS NULL`) ?? 0,
  }

  return { rows, staff, summary }
}

export function listVaultLeadLogs(user: SessionUser, vaultLeadId: number) {
  requireLeadVaultCustodian(user)
  const exists = q.val<number>(`SELECT 1 FROM inside_vault_leads WHERE id = ?`, vaultLeadId)
  if (!exists) throw notFound('Vault lead not found')
  const rows = q.all<any>(
    `SELECT * FROM inside_vault_lead_logs WHERE vault_lead_id = ? ORDER BY id DESC LIMIT 200`,
    vaultLeadId,
  )
  return { rows }
}

export function importCrmLeadIntoVault(
  user: SessionUser,
  crmLeadId: number,
  opts: { assigned_user_id?: number | null; send_chat_dm?: boolean; scrub_crm_lead?: boolean } = {},
  ctx?: any,
) {
  requireLeadVaultCustodian(user)
  const crm = q.get<any>(`SELECT * FROM leads WHERE id = ? AND deleted_at IS NULL`, crmLeadId)
  if (!crm) throw notFound('CRM lead not found')
  const phone = cleanStr(crm.phone, 40)
  if (normalizePhone(phone).length < 6) throw bad('CRM lead does not have a valid phone number')

  const created = createVaultLead(
    user,
    {
      client_name: cleanStr(crm.contact_name || crm.company || 'Imported Lead', 160),
      phone,
      email: cleanStr(crm.email, 160),
      lead_category: 'Buyer',
      community_area: cleanStr(crm.community || '', 160),
      property_interest: cleanStr(crm.interest || crm.company || '', 200),
      budget_band: crm.budget ? `AED ${Number(crm.budget).toLocaleString('en-US')}` : '',
      source: cleanStr(crm.source || 'CRM Import', 80),
      private_details: cleanStr(crm.notes, 2000),
      agent_brief: 'Imported into Leads Vault by Owner/Admin. Contact details are strictly masked.',
      assigned_user_id: opts.assigned_user_id ?? null,
      send_chat_dm: opts.send_chat_dm,
    },
    ctx,
  )

  if (opts.scrub_crm_lead) {
    q.run(
      `UPDATE leads SET phone = ?, email = ?, contact_name = ?, notes = ?, updated_at = ? WHERE id = ?`,
      MASKED_PHONE,
      MASKED_EMAIL,
      `Moved to Vault (${created.vault_ref})`,
      `Protected in Leads Vault (${created.vault_ref})`,
      nowIso(),
      crmLeadId,
    )
  }

  return created
}

// =========================================================================
// Staff / Agent Hardcoded Zero-Leak Views
// =========================================================================

/**
 * HARDCODED ZERO-LEAK AGENT PROJECTION:
 * - SQL query explicitly omits EVERY encrypted & hash column.
 * - No configuration toggle exists to unmask ANY contact field.
 * - Phone, secondary phone, email, real client name, exact unit, and private details
 *   are ALWAYS replaced by fixed masked constants.
 * - Even safe narrative fields (agent_brief, community_area, etc.) are passed through
 *   scrubLeadSecretsFromText() so accidental pastes of phone/email/name NEVER leak.
 */
export function listSharedVaultLeadsForAgent(
  user: SessionUser,
  params: { q?: string; status?: string } = {},
) {
  if (!user || user.party_id) throw forbidden('Company staff only')
  const where: string[] = ['l.deleted_at IS NULL', 'l.assigned_user_id = ?']
  const args: any[] = [user.id]

  if (params.status && params.status !== 'all') {
    where.push('l.status = ?')
    args.push(params.status)
  }
  if (params.q && params.q.trim()) {
    // Anti-oracle search: ONLY searches non-sensitive safe columns
    const like = `%${escapeLike(params.q.trim().toLowerCase())}%`
    where.push(
      `(lower(l.vault_ref) LIKE ? ESCAPE '\\' OR lower(l.lead_category) LIKE ? ESCAPE '\\' OR lower(l.community_area) LIKE ? ESCAPE '\\' OR lower(l.property_interest) LIKE ? ESCAPE '\\' OR lower(l.budget_band) LIKE ? ESCAPE '\\' OR lower(l.status) LIKE ? ESCAPE '\\' OR lower(l.agent_notes) LIKE ? ESCAPE '\\')`,
    )
    args.push(like, like, like, like, like, like, like)
  }

  // Explicitly NEVER select *_enc or *_hash columns
  const rows = q.all<any>(
    `SELECT l.id, l.vault_ref, l.lead_category,
            CASE WHEN l.phone_enc <> '' THEN 1 ELSE 0 END AS has_phone,
            CASE WHEN l.secondary_phone_enc <> '' THEN 1 ELSE 0 END AS has_secondary_phone,
            CASE WHEN l.email_enc <> '' THEN 1 ELSE 0 END AS has_email,
            l.community_area, l.property_interest, l.budget_band, l.source,
            l.agent_brief, l.status, l.assigned_at, l.agent_notes, l.last_contacted_at, l.updated_at,
            l.share_mode, ab.name AS shared_by_name
     FROM inside_vault_leads l
     LEFT JOIN users ab ON ab.id = l.assigned_by_user_id
     WHERE ${where.join(' AND ')}
     ORDER BY l.assigned_at DESC, l.id DESC
     LIMIT 200`,
    ...args,
  )

  return {
    rows: rows.map(r => {
      const secrets = getVaultLeadSecretsForServerMemory(r.id)
      // Unmasked only when Management chose to share this lead with its contact details visible
      // AND it is shared with this exact agent. Everything else keeps the fixed masked constants.
      const open = shareModeOf(r.share_mode) === 'unmasked' && secrets != null && secrets.assigned_user_id === user.id
      return {
        id: r.id,
        vault_ref: r.vault_ref,
        lead_category: r.lead_category,
        share_mode: open ? 'unmasked' : 'masked',
        client_name: open && secrets!.client_name ? secrets!.client_name : `Protected Lead (${r.vault_ref})`,
        phone_display: r.has_phone ? (open ? secrets!.phone : MASKED_PHONE) : 'No Phone on File',
        secondary_phone_display: r.has_secondary_phone ? (open ? secrets!.secondary_phone : MASKED_PHONE) : '',
        email_display: r.has_email ? (open ? secrets!.email : MASKED_EMAIL) : '',
        exact_unit_display: open && secrets!.exact_unit ? secrets!.exact_unit : MASKED_DETAIL,
        private_details_display: open && secrets!.private_details ? secrets!.private_details : MASKED_DETAIL,
        has_phone: Boolean(r.has_phone),
        has_secondary_phone: Boolean(r.has_secondary_phone),
        has_email: Boolean(r.has_email),
        is_hardcoded_masked: !open,
        // Safe scrubbed requirement fields
        community_area: open ? r.community_area || '' : scrubLeadSecretsFromText(r.community_area || '', secrets),
        property_interest: open ? r.property_interest || '' : scrubLeadSecretsFromText(r.property_interest || '', secrets),
        budget_band: open ? r.budget_band || '' : scrubLeadSecretsFromText(r.budget_band || '', secrets),
        source: open ? r.source || '' : scrubLeadSecretsFromText(r.source || '', secrets),
        agent_brief: open ? r.agent_brief || '' : scrubLeadSecretsFromText(r.agent_brief || '', secrets),
        status: r.status || 'Shared',
        shared_by_name: r.shared_by_name || 'Management',
        assigned_at: r.assigned_at,
        agent_notes: open ? r.agent_notes || '' : scrubLeadSecretsFromText(r.agent_notes || '', secrets),
        last_contacted_at: r.last_contacted_at,
        updated_at: r.updated_at,
      }
    }),
  }
}

export function updateSharedVaultLeadProgress(
  user: SessionUser,
  vaultLeadId: number,
  patch: { status?: string; agent_notes?: string },
) {
  if (!user || user.party_id) throw forbidden('Company staff only')
  const row = q.get<{ id: number; vault_ref: string; assigned_user_id: number | null; status: string }>(
    `SELECT id, vault_ref, assigned_user_id, status FROM inside_vault_leads WHERE id = ? AND deleted_at IS NULL`,
    vaultLeadId,
  )
  if (!row) throw notFound('Vault lead not found')
  if (!isLeadVaultCustodian(user) && row.assigned_user_id !== user.id) {
    throw forbidden('This Vault Lead is not shared with your account')
  }
  if (patch.status && !(VAULT_LEAD_STATUSES as readonly string[]).includes(patch.status)) {
    throw bad(`Invalid status: ${patch.status}`)
  }
  const now = nowIso()
  const safeNotes = patch.agent_notes !== undefined ? cleanStr(patch.agent_notes, 4000) : null
  q.run(
    `UPDATE inside_vault_leads
     SET status = COALESCE(?, status),
         agent_notes = COALESCE(?, agent_notes),
         updated_at = ?
     WHERE id = ?`,
    patch.status ?? null,
    safeNotes,
    now,
    vaultLeadId,
  )
  logVaultLeadActivity(
    vaultLeadId,
    user,
    'progress',
    patch.status || row.status,
    `Updated progress${patch.status ? ` to ${patch.status}` : ''}`,
  )
  return { ok: true, id: vaultLeadId }
}

// =========================================================================
// Hardcoded Cross-Channel Redactors (PBX Calls, SMS, SSE, WhatsApp, CRUD)
// =========================================================================

export function detectVaultMatchForCallRow(row: any): VaultPhoneMatch | null {
  if (!row) return null
  if (row.vault_lead_id) {
    const lead = q.get<{ id: number; vault_ref: string; assigned_user_id: number | null }>(
      `SELECT id, vault_ref, assigned_user_id FROM inside_vault_leads WHERE id = ?`,
      row.vault_lead_id,
    )
    if (lead) return { kind: 'inside_vault_lead', id: lead.id, vault_ref: lead.vault_ref, assigned_user_id: lead.assigned_user_id }
  }
  if (row.vault_ref) {
    const m = lookupVaultMatchByRef(row.vault_ref)
    if (m) return m
  }
  const m1 = lookupVaultMatchByPhone(row.caller_id)
  if (m1) return m1
  const m2 = lookupVaultMatchByPhone(row.destination)
  if (m2) return m2
  return null
}

/**
 * Redacts a pbx_calls record for the requesting user.
 * For non-custodians, ANY call touching a Vault Lead (either stamped or matched dynamically by phone)
 * has ZERO raw digits, ZERO real name, ZERO CRM links, ZERO recording link/flag, and scrubbed notes.
 */
export function redactPbxCallRowForUser(row: any, user: SessionUser | null | undefined) {
  const match = detectVaultMatchForCallRow(row)
  const isMasked = Boolean(row.is_vault_masked || match)
  const allowUnmasked = !isMasked || canSeeUnmaskedVaultMatch(user, match)
  const vaultRef = row.vault_ref || match?.vault_ref || 'VAULT'
  const vaultLeadId = row.vault_lead_id || (match?.kind === 'inside_vault_lead' ? match.id : null)

  if (!isMasked) {
    return {
      id: row.id,
      pbx_call_id: row.pbx_call_id,
      call_id_with_rec: row.call_id_with_rec ?? null,
      direction: row.direction,
      event_state: row.event_state,
      caller_id: row.caller_id || '',
      called_did: row.called_did || '',
      destination: row.destination || '',
      internal_ext: row.internal_ext || '',
      user_id: row.user_id ?? null,
      user_name: row.user_name || '',
      contact_name: row.contact_name || '',
      party_id: row.party_id ?? null,
      lead_id: row.lead_id ?? null,
      is_vault_masked: false,
      vault_lead_id: null,
      vault_ref: '',
      disposition: row.disposition || '',
      duration_sec: Number(row.duration_sec || 0),
      is_recorded: Boolean(row.is_recorded),
      has_recording: Boolean(row.is_recorded || row.call_id_with_rec || row.recording_url),
      started_at: row.started_at,
      answered_at: row.answered_at ?? null,
      ended_at: row.ended_at ?? null,
      notes: row.notes || '',
    }
  }

  const secrets = vaultLeadId ? getVaultLeadSecretsForServerMemory(vaultLeadId) : null
  const maskedLabel = `Vault Lead ${vaultRef}`
  const isIn = row.direction === 'in'
  const isOut = row.direction === 'out'

  return {
    id: row.id,
    pbx_call_id: row.pbx_call_id,
    call_id_with_rec: allowUnmasked ? (row.call_id_with_rec ?? null) : null,
    direction: row.direction,
    event_state: row.event_state,
    caller_id: isIn ? MASKED_PHONE : (row.internal_ext || row.caller_id || ''),
    called_did: allowUnmasked ? (row.called_did || '') : '',
    destination: isOut ? MASKED_PHONE : (row.internal_ext || ''),
    internal_ext: row.internal_ext || '',
    user_id: row.user_id ?? null,
    user_name: row.user_name || '',
    contact_name: maskedLabel,
    party_id: null,
    lead_id: null,
    is_vault_masked: true,
    vault_lead_id: vaultLeadId,
    vault_ref: vaultRef,
    disposition: row.disposition || '',
    duration_sec: Number(row.duration_sec || 0),
    is_recorded: allowUnmasked ? Boolean(row.is_recorded) : false,
    has_recording: allowUnmasked ? Boolean(row.is_recorded || row.call_id_with_rec || row.recording_url) : false,
    started_at: row.started_at,
    answered_at: row.answered_at ?? null,
    ended_at: row.ended_at ?? null,
    notes: allowUnmasked ? (row.notes || '') : scrubLeadSecretsFromText(row.notes || '', secrets),
  }
}

export function detectVaultMatchForSmsRow(row: any): VaultPhoneMatch | null {
  if (!row) return null
  if (row.vault_lead_id) {
    const lead = q.get<{ id: number; vault_ref: string; assigned_user_id: number | null }>(
      `SELECT id, vault_ref, assigned_user_id FROM inside_vault_leads WHERE id = ?`,
      row.vault_lead_id,
    )
    if (lead) return { kind: 'inside_vault_lead', id: lead.id, vault_ref: lead.vault_ref, assigned_user_id: lead.assigned_user_id }
  }
  if (row.vault_ref) {
    const m = lookupVaultMatchByRef(row.vault_ref)
    if (m) return m
  }
  return lookupVaultMatchByPhone(row.phone)
}

export function redactPbxSmsRowForUser(row: any, user: SessionUser | null | undefined) {
  const match = detectVaultMatchForSmsRow(row)
  const isMasked = Boolean(row.is_vault_masked || match)
  const allowUnmasked = !isMasked || canSeeUnmaskedVaultMatch(user, match)
  const vaultRef = row.vault_ref || match?.vault_ref || 'VAULT'
  const vaultLeadId = row.vault_lead_id || (match?.kind === 'inside_vault_lead' ? match.id : null)

  if (!isMasked) {
    return {
      id: row.id,
      direction: row.direction,
      phone: row.phone,
      display_phone: `+${row.phone}`,
      sender_id: row.sender_id || '',
      body: row.body || '',
      status: row.status || 'sent',
      cost: row.cost ?? null,
      parts: row.parts ?? 1,
      error: row.error ? scrubUpstreamError(row.error) : null,
      user_id: row.user_id ?? null,
      user_name: row.user_name || '',
      contact_name: row.contact_name || '',
      party_id: row.party_id ?? null,
      lead_id: row.lead_id ?? null,
      is_vault_masked: false,
      vault_lead_id: null,
      vault_ref: '',
      created_at: row.created_at,
    }
  }

  const secrets = vaultLeadId ? getVaultLeadSecretsForServerMemory(vaultLeadId) : null
  const opaquePhone = `${VAULT_REF_PREFIX}${vaultRef}`
  return {
    id: row.id,
    direction: row.direction,
    phone: opaquePhone,
    display_phone: MASKED_PHONE,
    sender_id: row.sender_id || '',
    body: allowUnmasked ? (row.body || '') : scrubLeadSecretsFromText(row.body || '', secrets),
    status: row.status || 'sent',
    cost: allowUnmasked ? (row.cost ?? null) : null,
    parts: row.parts ?? 1,
    error: row.error ? scrubUpstreamError(row.error) : null,
    user_id: row.user_id ?? null,
    user_name: row.user_name || '',
    contact_name: `Vault Lead ${vaultRef}`,
    party_id: null,
    lead_id: null,
    is_vault_masked: true,
    vault_lead_id: vaultLeadId,
    vault_ref: vaultRef,
    created_at: row.created_at,
  }
}

export function redactPbxEventForUser<T extends { call?: any; sms?: any }>(evt: T, user: SessionUser | null | undefined): T {
  const out: any = { ...evt }
  if (evt.call) out.call = redactPbxCallRowForUser(evt.call, user)
  if (evt.sms) out.sms = redactPbxSmsRowForUser(evt.sms, user)
  return out
}

/**
 * Sanitizes generic CRUD / CSV export rows for whatsapp_messages and voice_calls
 * so non-custodians can NEVER bypass Leads Vault masking via /api/e/whatsapp_messages or /api/e/voice_calls.
 */
export function sanitizeCrudRowsForVault(entityKey: string, rows: any[], user: SessionUser | null | undefined): any[] {
  if (!rows.length) return rows
  if (entityKey !== 'whatsapp_messages' && entityKey !== 'voice_calls') return rows

  const isTopOwnerOrAdmin = Boolean(user && !user.party_id && (isOwnerSwkUser(user) || isAdminSwkUser(user)))
  const confidentialOrigins = new Set(['morning_briefing', 'night_briefing', 'attendance_1030', 'daily report', 'staff', 'staff command', 'owner_alert', 'agent_owner'])
  const prefiltered = entityKey === 'whatsapp_messages'
    ? rows.filter(r => {
        const crmSynced = r.crm_synced === undefined || r.crm_synced === null ? 1 : Number(r.crm_synced)
        if (crmSynced === 0 && (!user || Number(r.owner_user_id) !== user.id)) return false
        const orig = String(r.origin || '')
        if (orig === 'self_note' && (!user || Number(r.owner_user_id) !== user.id)) return false
        if (!isTopOwnerOrAdmin && confidentialOrigins.has(orig)) return false
        return true
      })
    : rows

  if (isLeadVaultCustodian(user)) return prefiltered

  const out: any[] = []
  for (const r of prefiltered) {
    if (entityKey === 'whatsapp_messages') {
      const match = lookupVaultMatchByPhone(r.wa_id)
      if (!match) {
        out.push(r)
        continue
      }
      if (canSeeUnmaskedVaultMatch(user, match)) {
        out.push(r)
        continue
      }
      // Hide unassigned vault threads completely from non-custodians
      if (!user || match.assigned_user_id !== user.id) continue
      const secrets = match.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(match.id) : null
      out.push({
        ...r,
        wa_id: `${VAULT_REF_PREFIX}${match.vault_ref}`,
        contact_name: `Vault Lead ${match.vault_ref}`,
        party_id: null,
        lead_id: null,
        body: scrubLeadSecretsFromText(r.body, secrets),
        error: r.error ? scrubUpstreamError(r.error) : r.error,
        _labels: r._labels ? { ...r._labels, party_id: null, lead_id: null } : r._labels,
      })
      continue
    }

    if (entityKey === 'voice_calls') {
      const mFrom = lookupVaultMatchByPhone(r.from_number)
      const mTo = lookupVaultMatchByPhone(r.to_number)
      const match = mFrom || mTo
      if (!match || canSeeUnmaskedVaultMatch(user, match)) {
        out.push(r)
        continue
      }
      const secrets = match.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(match.id) : null
      out.push({
        ...r,
        from_number: mFrom ? MASKED_PHONE : r.from_number,
        to_number: mTo ? MASKED_PHONE : r.to_number,
        caller_name: `Vault Lead ${match.vault_ref}`,
        summary: scrubLeadSecretsFromText(r.summary, secrets),
        transcript: typeof r.transcript === 'string' ? scrubLeadSecretsFromText(r.transcript, secrets) : r.transcript,
      })
    }
  }
  return out
}
