import crypto from 'node:crypto'
import { q } from '../db'
import { getSetting } from '../settings'
import { createRecord,getDef,insertRow,SYSTEM_CTX } from '../engine'
import { findCanonicalElevatedUser } from '../auth'
import { nowLocal,todayStr,fromCents,addDays } from '../util'
import { http,logIntegration } from './log'
import { businessSnapshot } from './snapshot'
import { notify, notifyRole } from '../notify'
import {
  getVaultLeadSecretsForServerMemory,
  lookupVaultMatchByPhone,
  scrubLeadSecretsFromText,
  scrubUpstreamError,
  VAULT_REF_PREFIX,
} from '../domain/lead-vault'

import {
  findBriefSenderSession,
  findDedicatedCompanySession,
  findOwnerConnectedSession,
  getSessionById,
  getUserSession,
  sendViaBaileys,
} from './whatsapp-baileys'
import { leadByPhone } from '../ai/tools'

const GRAPH = process.env.WA_GRAPH_URL || 'https://graph.facebook.com/v21.0'
const WA_PHONE_ID_RE = /^\d{6,25}$/
const MAX_ACK_ENTRIES = 5000
const ACK_TTL_MS = 6 * 3600_000
const STATUS_RANK: Record<string, number> = { queued: 0, sent: 1, failed: 1, delivered: 2, read: 3 }

export const CONFIDENTIAL_WA_ORIGINS = [
  'morning_briefing',
  'night_briefing',
  'attendance_1030',
  'daily report',
  'staff',
  'staff command',
  'owner_alert',
  'agent_owner',
] as const

const CONFIDENTIAL_ORIGIN_SET = new Set<string>(CONFIDENTIAL_WA_ORIGINS)

export type WhatsAppTransportScope = 'default' | 'company_only' | 'owner_briefing'

const escapeLike = (s: unknown) => String(s ?? '').replace(/[\\%_]/g, '\\$&')

function validatedPhoneNumberId(): string | null {
  const id = String(getSetting('wa_phone_number_id') || '').trim()
  return WA_PHONE_ID_RE.test(id) ? id : null
}

/** Strictly Meta Cloud API configuration status (preserved for existing Cloud API checks). */
export const waConfigured = () => !!getSetting('wa_enabled') && !!validatedPhoneNumberId() && !!getSetting('wa_access_token')

/** True when either Meta Cloud API or a dedicated shared Company Baileys SIM is connected. */
export const waCompanyRelayConfigured = () => waConfigured() || Boolean(findDedicatedCompanySession())

/** True when any usable WhatsApp line (Cloud API, dedicated Company SIM, caller's linked line, or Owner line) is ready. */
export function waAnyConfigured(userId?: number): boolean {
  if (waCompanyRelayConfigured()) return true
  if (userId) {
    const mine = getUserSession(userId)
    if (mine && (mine.status === 'connected' || mine.status === 'sleeping')) return true
  }
  return Boolean(findBriefSenderSession() || findOwnerConnectedSession())
}

/** Digits only, international format, using the default country code for local numbers. */
export function normalizePhone(raw: string | null | undefined): string {
  let d = String(raw ?? '').replace(/[^\d+]/g, '')
  if (!d) return ''
  if (d.startsWith('+')) return d.slice(1)
  d = d.replace(/^00/, '')
  const cc = String(getSetting('wa_default_country_code') || '971')
  if (d.startsWith('0')) return cc + d.slice(1)
  if (d.length <= 9) return cc + d
  return d
}
export const ownerNumbers = (): string[] => String(getSetting('wa_owner_numbers') || '').split(/[,;\s]+/).map(normalizePhone).filter(Boolean)

interface SendOpts {
  origin?: string
  party_id?: number | null
  lead_id?: number | null
  name?: string | null
  template?: boolean
  vaultMask?: { vaultRef: string; vaultLeadId?: number } | null
  sessionId?: number | null
  userId?: number | null
  transportScope?: WhatsAppTransportScope
}
const tplSafe = (t: string) => t.replace(/[\r\n\t]+/g, ' | ').replace(/ {4,}/g, '   ').slice(0, 1000)

function resolveBaileysTargetSession(scope: WhatsAppTransportScope, explicitSessionId?: number | null) {
  if (explicitSessionId) return getSessionById(explicitSessionId)
  if (scope === 'owner_briefing') {
    return findBriefSenderSession() || findDedicatedCompanySession() || findOwnerConnectedSession()
  }
  // Both 'company_only' and 'default' strictly require a dedicated Company SIM (never Owner's personal phone or a staff SIM)
  return findDedicatedCompanySession()
}

/** Send a WhatsApp message via explicit Baileys session, scoped Baileys line, or Meta Cloud API. */
export async function sendWhatsApp(
  toRaw: string,
  text: string,
  o: SendOpts & { tpl?: string } = {},
): Promise<{ ok: boolean; error?: string; transport?: 'cloud_api' | 'baileys'; sessionId?: number | null }> {
  const to = normalizePhone(toRaw)
  const scope: WhatsAppTransportScope = o.transportScope ?? 'default'
  const explicitSess = o.sessionId ? getSessionById(o.sessionId) : null
  const isPersonalExplicit = Boolean(explicitSess && explicitSess.slot_key !== 'company' && explicitSess.privacy_mode === 'personal_crm')

  const detectedVault = o.vaultMask
    ? { vault_ref: o.vaultMask.vaultRef }
    : isPersonalExplicit
      ? null
      : lookupVaultMatchByPhone(to)
  const storedWaId = detectedVault ? `${VAULT_REF_PREFIX}${detectedVault.vault_ref}` : to
  const storedName = detectedVault ? `Vault Lead ${detectedVault.vault_ref}` : (o.name ?? null)
  const base = {
    at: nowLocal(),
    direction: 'out',
    wa_id: storedWaId,
    contact_name: storedName,
    body: text,
    origin: detectedVault ? `${VAULT_REF_PREFIX}${detectedVault.vault_ref}` : (o.origin ?? 'manual'),
    party_id: detectedVault ? null : (o.party_id ?? null),
    lead_id: detectedVault ? null : (o.lead_id ?? null),
  }
  if (!to) return { ok: false, error: 'No valid phone number' }

  const sendOverBaileys = async (sessId: number) => {
    const sess = getSessionById(sessId)
    if (!sess) {
      const err = 'Linked WhatsApp line not found'
      insertRow(getDef('whatsapp_messages'), { ...base, status: 'failed', error: err, session_id: sessId, transport: 'baileys', crm_synced: 1 })
      return { ok: false, error: err, transport: 'baileys' as const, sessionId: sessId }
    }
    const isComp = sess.slot_key === 'company' || sess.privacy_mode === 'company_full'
    const personalVaultMatch = !isComp ? lookupVaultMatchByPhone(to) : null
    const personalBlockedVault = Boolean(
      personalVaultMatch && !(personalVaultMatch.share_mode === 'unmasked' && personalVaultMatch.assigned_user_id === sess.owner_user_id),
    )
    const matchedParty = (detectedVault || personalBlockedVault) ? null : (base.party_id ? { party_id: base.party_id } : findPartyByPhone(to))
    const matchedLead = (detectedVault || personalBlockedVault) ? null : (base.lead_id ? { id: base.lead_id } : leadByPhone(to))
    const crmSynced = personalBlockedVault
      ? 0
      : (isComp || Boolean(detectedVault) || Boolean(matchedParty) || Boolean(matchedLead) || scope === 'owner_briefing' ? 1 : 0)
    const storedOwnerUserId = detectedVault ? null : sess.owner_user_id
    const r = await sendViaBaileys(sess.id, to, text)
    if (!r.ok) {
      const err = scrubUpstreamError(r.error ?? 'Linked WhatsApp send failed')
      insertRow(getDef('whatsapp_messages'), {
        ...base,
        party_id: matchedParty?.party_id ?? null,
        lead_id: matchedLead?.id ?? null,
        status: 'failed',
        error: err,
        session_id: sess.id,
        owner_user_id: storedOwnerUserId,
        crm_synced: crmSynced,
        transport: 'baileys',
      })
      return { ok: false, error: err, transport: 'baileys' as const, sessionId: sess.id }
    }
    insertRow(getDef('whatsapp_messages'), {
      ...base,
      party_id: matchedParty?.party_id ?? null,
      lead_id: matchedLead?.id ?? null,
      status: 'sent',
      wa_message_id: r.messageId ?? null,
      session_id: sess.id,
      owner_user_id: storedOwnerUserId,
      crm_synced: crmSynced,
      transport: 'baileys',
    })
    return { ok: true, transport: 'baileys' as const, sessionId: sess.id }
  }

  // 1. Explicit Baileys sessionId requested
  if (o.sessionId) {
    return sendOverBaileys(o.sessionId)
  }

  // 2. Owner briefings prefer linked Baileys briefing/company/owner line first, then Cloud API
  if (scope === 'owner_briefing') {
    const bSess = resolveBaileysTargetSession('owner_briefing')
    if (bSess) return sendOverBaileys(bSess.id)
  }

  // 3. Meta Cloud API (preferred when configured for company_only & default, or fallback for owner_briefing)
  const phoneNumberId = validatedPhoneNumberId()
  if (getSetting('wa_enabled') && phoneNumberId && getSetting('wa_access_token')) {
    const tplName = o.tpl ? String(getSetting(o.tpl) || '') : ''
    const payload: any = tplName
      ? { messaging_product: 'whatsapp', to, type: 'template', template: { name: tplName, language: { code: getSetting('wa_template_lang') || 'en' }, components: [{ type: 'body', parameters: [{ type: 'text', text: tplSafe(text) }] }] } }
      : { messaging_product: 'whatsapp', to, type: 'text', text: { body: text.slice(0, 4000), preview_url: true } }
    try {
      const r = await http(`${GRAPH}/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getSetting('wa_access_token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        label: 'WhatsApp Graph API',
      })
      if (!r.ok) {
        const err = scrubUpstreamError(r.data?.error?.message ?? r.text.slice(0, 200))
        insertRow(getDef('whatsapp_messages'), { ...base, status: 'failed', error: err, crm_synced: 1, transport: 'cloud_api' })
        logIntegration('whatsapp', 'send', false, `Send to ${storedWaId} failed: ${err}`, detectedVault ? undefined : (r.data ?? r.text))
        return { ok: false, error: err, transport: 'cloud_api', sessionId: null }
      }
      insertRow(getDef('whatsapp_messages'), { ...base, status: 'sent', wa_message_id: r.data?.messages?.[0]?.id ?? null, crm_synced: 1, transport: 'cloud_api' })
      return { ok: true, transport: 'cloud_api', sessionId: null }
    } catch (e: any) {
      const err = scrubUpstreamError(e?.message ?? e)
      insertRow(getDef('whatsapp_messages'), { ...base, status: 'failed', error: err, crm_synced: 1, transport: 'cloud_api' })
      return { ok: false, error: err, transport: 'cloud_api', sessionId: null }
    }
  }

  // 4. Dedicated Company Baileys SIM fallback (ONLY for dedicated shared Company slot — never personal/staff phones)
  const dedicatedCompany = resolveBaileysTargetSession(scope)
  if (dedicatedCompany) {
    return sendOverBaileys(dedicatedCompany.id)
  }

  const err = !phoneNumberId && getSetting('wa_phone_number_id')
    ? 'Invalid WhatsApp phone number ID'
    : scope === 'company_only'
      ? 'Connect a dedicated Company WhatsApp SIM or Meta Cloud API to send blind Vault or automated client messages.'
      : 'WhatsApp is not connected. Link WhatsApp by QR code or configure Meta Cloud API.'
  insertRow(getDef('whatsapp_messages'), { ...base, status: 'failed', error: err, crm_synced: 1, transport: 'none' })
  return { ok: false, error: err }
}

function splitWhatsAppChunks(text: string, maxLen = 3800): string[] {
  if (text.length <= maxLen) return [text]
  const chunks: string[] = []
  let rest = text
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf('\n', maxLen)
    if (cut < maxLen * 0.5) cut = maxLen
    chunks.push(rest.slice(0, cut).trimEnd())
    rest = rest.slice(cut).trimStart()
  }
  if (rest) chunks.push(rest)
  return chunks
}

/** Resolve all Owner WhatsApp recipients (wa_owner_numbers + Owner's linked phone for "Message Yourself" self-delivery). */
export function resolveOwnerBriefRecipients(): string[] {
  const out = new Set<string>(ownerNumbers())
  if (getSetting('wa_brief_send_to_owner_self')) {
    const ownerSess = findOwnerConnectedSession()
    if (ownerSess?.phone_digits) out.add(normalizePhone(ownerSess.phone_digits))
  }
  return [...out].filter(Boolean)
}

/** Shared Owner delivery path used by Morning Brief, Night Brief, 10:30 Attendance, and messageOwners() alerts. */
export async function deliverToOwners(
  text: string,
  opts: { origin?: string; tpl?: string; name?: string } = {},
): Promise<{ ok: boolean; sentTo: string[]; transport: string | null; errors: string[] }> {
  const recipients = resolveOwnerBriefRecipients()
  if (!recipients.length) {
    return { ok: false, sentTo: [], transport: null, errors: ['No Owner WhatsApp linked and no Owner / manager numbers configured.'] }
  }
  const rawOrigin = String(opts.origin ?? '').trim()
  const safeOrigin = CONFIDENTIAL_ORIGIN_SET.has(rawOrigin)
    ? rawOrigin
    : rawOrigin === 'agent'
      ? 'agent_owner'
      : 'owner_alert'
  const chunks = splitWhatsAppChunks(text)
  const sentTo: string[] = []
  const errors: string[] = []
  let transport: string | null = null
  for (const num of recipients) {
    let allOk = true
    for (const chunk of chunks) {
      const r = await sendWhatsApp(num, chunk, {
        origin: safeOrigin,
        tpl: opts.tpl,
        name: opts.name ?? 'Shabib Siraj',
        transportScope: 'owner_briefing',
      })
      if (r.transport) transport = r.transport
      if (!r.ok) {
        allOk = false
        errors.push(`${num}: ${r.error ?? 'failed'}`)
        break
      }
    }
    if (allOk) sentTo.push(num)
  }
  return { ok: sentTo.length > 0, sentTo, transport, errors }
}

export async function messageOwners(text: string, origin = 'owner_alert', tpl = 'wa_tpl_report') {
  await deliverToOwners(text, { origin, tpl })
}

// ------------------------------------------------------------------ lookup helpers
/** Exact normalized international E.164 digit matching (never country-code-less suffix matching). */
export function findPartyByPhone(phone: string): { party_id: number; contact?: string } | null {
  const norm = normalizePhone(phone)
  if (norm.length < 7) return null
  for (const c of q.all(`SELECT party_id, name, mobile, phone FROM contacts WHERE deleted_at IS NULL AND party_id IS NOT NULL`)) {
    if ((c.mobile && normalizePhone(c.mobile) === norm) || (c.phone && normalizePhone(c.phone) === norm)) {
      return { party_id: c.party_id, contact: c.name }
    }
  }
  for (const p of q.all(`SELECT id, phone FROM parties WHERE deleted_at IS NULL AND phone IS NOT NULL`)) {
    if (normalizePhone(p.phone) === norm) return { party_id: p.id }
  }
  return null
}
export function phonesForParty(partyId: number): string[] {
  const out = new Set<string>()
  for (const c of q.all(`SELECT mobile, phone FROM contacts WHERE party_id = ? AND deleted_at IS NULL`, partyId)) { if (c.mobile) out.add(normalizePhone(c.mobile)); else if (c.phone) out.add(normalizePhone(c.phone)) }
  return [...out].filter(Boolean)
}

// ------------------------------------------------------------------ summaries for commands
function trackSummary(query: string, partyId?: number): string {
  const key = query.trim().slice(0, 120)
  if (!key) return 'Send: deal <deal no.> or track <deal no.>'
  const likeKey = `%${escapeLike(key.toUpperCase())}%`
  const j = partyId !== undefined
    ? q.get(`SELECT j.* FROM jobs j WHERE j.deleted_at IS NULL AND (j.job_no = ? OR UPPER(j.deal_name) LIKE ? ESCAPE '\\') AND j.client_id = ? ORDER BY j.deal_date DESC LIMIT 1`, key.toUpperCase(), likeKey, partyId)
    : q.get(`SELECT j.* FROM jobs j WHERE j.deleted_at IS NULL AND (j.job_no = ? OR UPPER(j.deal_name) LIKE ? ESCAPE '\\') ORDER BY j.deal_date DESC LIMIT 1`, key.toUpperCase(), likeKey)
  if (!j) return `No deal found for "${key}"${partyId ? ' on your account' : ''}.`
  const ev = q.all(`SELECT event_at, event_type FROM job_events WHERE job_id = ? AND deleted_at IS NULL AND visible_to_customer = 1 ORDER BY event_at DESC, id DESC LIMIT 3`, j.id)
  const property = j.property_id ? q.val<string>(`SELECT title FROM properties WHERE id = ?`, j.property_id) : ''
  return [`Deal ${j.job_no} – ${j.job_status}`, `${j.deal_name ?? ''}${property ? ' · ' + property : ''}${j.target_close ? `  Target close ${String(j.target_close).slice(0, 10)}` : ''}`, ...ev.map(e => `• ${String(e.event_at).replace('T', ' ')} ${e.event_type}`)].join('\n')
}
function overdueSummary(partyId?: number): string {
  const rows = partyId !== undefined
    ? q.all(`SELECT i.invoice_no, i.due_date, i.balance, i.currency, pr.name FROM invoices i JOIN parties pr ON pr.id = i.party_id WHERE i.status IN ('Posted','Partially paid') AND i.doc_type IN ('Tax Invoice','Debit Note') AND i.balance > 0 AND i.party_id = ? AND i.deleted_at IS NULL ORDER BY i.due_date LIMIT 12`, partyId)
    : q.all(`SELECT i.invoice_no, i.due_date, i.balance, i.currency, pr.name FROM invoices i JOIN parties pr ON pr.id = i.party_id WHERE i.status IN ('Posted','Partially paid') AND i.doc_type IN ('Tax Invoice','Debit Note') AND i.balance > 0 AND i.due_date < ? AND i.deleted_at IS NULL ORDER BY i.due_date LIMIT 12`, todayStr())
  if (!rows.length) return partyId ? 'You have no open invoices. Thank you!' : 'No overdue invoices.'
  return (partyId ? 'Your open invoices:\n' : 'Overdue invoices:\n') + rows.map(r => `• ${r.invoice_no} ${partyId ? '' : r.name + ' '}${r.currency} ${fromCents(r.balance).toLocaleString('en-US')} due ${r.due_date}`).join('\n')
}
/** Handles customer self-service commands ("deal <ref>", "track <ref>", "statement") on Company lines. */
export function handleCustomerCommand(rawText: string, partyId: number): string | null {
  const text = rawText.trim()
  const cmd = text.toLowerCase()
  if (/^(?:track|deal)\s+/.test(cmd)) return trackSummary(text.replace(/^(?:track|deal)\s+/i, ''), partyId)
  if (/^(statement|balance|outstanding|invoices?)$/.test(cmd)) return overdueSummary(partyId)
  return null
}
function leadsSummary(): string {
  const rows = q.all(`SELECT lead_no, company, phone, source FROM leads WHERE status = 'New' AND deleted_at IS NULL ORDER BY id DESC LIMIT 8`)
  return rows.length ? 'New leads:\n' + rows.map(r => `• ${r.lead_no} ${r.company}${r.phone ? ' ' + r.phone : ''} (${r.source ?? ''})`).join('\n') : 'No new leads.'
}

// ------------------------------------------------------------------ inbound
export function verifySignature(raw: Buffer | string, header: string | undefined): boolean {
  const secret = String(getSetting('wa_app_secret') || '')
  if (!secret) return false // never accept unsigned inbound traffic: without the app secret anyone could impersonate a staff number
  if (!header?.startsWith('sha256=')) return false
  const h = crypto.createHmac('sha256', secret).update(raw).digest('hex')
  const a = Buffer.from(header.slice(7)), b = Buffer.from(h)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

const lastAck = new Map<string, number>()
function shouldSendAck(from: string): boolean {
  const now = Date.now()
  if (lastAck.size >= MAX_ACK_ENTRIES) {
    for (const [k, ts] of lastAck.entries()) {
      if (now - ts > ACK_TTL_MS) lastAck.delete(k)
    }
    while (lastAck.size >= MAX_ACK_ENTRIES) {
      const oldestKey = lastAck.keys().next().value
      if (oldestKey === undefined) break
      lastAck.delete(oldestKey)
    }
  }
  if (now - (lastAck.get(from) ?? 0) > ACK_TTL_MS) {
    lastAck.set(from, now)
    return true
  }
  return false
}

export async function handleWebhook(body: any) {
  for (const entry of body?.entry ?? []) for (const ch of entry?.changes ?? []) {
    const v = ch?.value ?? {}
    for (const st of v.statuses ?? []) {
      const map: Record<string, string> = { sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed' }
      const nextStatus = map[st.status]
      if (!st.id || !nextStatus) continue
      const existing = q.get<{ status: string }>(`SELECT status FROM whatsapp_messages WHERE wa_message_id = ?`, st.id)
      if (!existing) continue
      const curRank = STATUS_RANK[String(existing.status || '').toLowerCase()] ?? 0
      const nextRank = STATUS_RANK[nextStatus] ?? 0
      // Enforce monotonic progression (prevent replayed callbacks from regressing delivered/read -> sent/failed).
      if (nextRank < curRank) continue
      if (nextStatus === 'failed' && curRank >= 2) continue
      q.run(`UPDATE whatsapp_messages SET status = ?, error = ? WHERE wa_message_id = ?`, nextStatus, nextStatus === 'failed' ? (st.errors?.[0]?.title ?? 'failed') : null, st.id)
    }
    const names: Record<string, string> = {}
    for (const c of v.contacts ?? []) names[c.wa_id] = c.profile?.name ?? ''
    for (const m of v.messages ?? []) {
      try { await onMessage(m, names[m.from] ?? '') } catch (e: any) { logIntegration('whatsapp', 'inbound', false, `Inbound handler error: ${e?.message ?? e}`) }
    }
  }
}

export async function handleStaffCommand(rawText: string): Promise<string> {
  const text = rawText.trim()
  const cmd = text.toLowerCase()
  if (/^(help|\?|menu)$/.test(cmd)) {
    return 'Commands:\n• report – business brief\n• morning – complete morning brief\n• night – complete night brief\n• overdue – overdue invoices\n• leads – new leads\n• deal <reference>\n• task <text> – create a task\nOr ask Jarvis anything (prefix with "jarvis " in self-chat).'
  }
  if (/^(report|brief|today|status)$/.test(cmd)) return businessSnapshot().text
  if (/^morning(?:\s+brief)?$/.test(cmd)) return (await import('./owner-briefings')).buildOwnerMorningBrief().text
  if (/^night(?:\s+brief)?$/.test(cmd)) return (await import('./owner-briefings')).buildOwnerNightBrief().text
  if (/^(overdue|ar|outstanding|receivable)/.test(cmd)) return overdueSummary()
  if (/^leads?$/.test(cmd)) return leadsSummary()
  if (/^(?:track|deal)\s+/.test(cmd)) return trackSummary(text.replace(/^(?:track|deal)\s+/i, ''))
  if (/^task\s+/.test(cmd)) {
    const r = createRecord(getDef('tasks'), { title: text.replace(/^task\s+/i, '').slice(0, 200), kind: 'Follow-up', priority: 'Medium', description: 'Created from WhatsApp' }, SYSTEM_CTX)
    return `Task created: ${r._title}`
  }
  const { aiConfigured } = await import('../ai/llm')
  if (aiConfigured()) {
    const { chatWithAgent } = await import('../ai/agents')
    const ownerCaller = findCanonicalElevatedUser(true)
    const out = await chatWithAgent('Jarvis', text, { channel: 'whatsapp' }, ownerCaller)
    return out.slice(0, 1500)
  }
  return 'AI is not configured. Type "help" for commands.'
}

async function onMessage(m: any, profile: string) {
  const from = normalizePhone(String(m.from ?? ''))
  if (!from) return
  if (q.get(`SELECT id FROM whatsapp_messages WHERE wa_message_id = ?`, m.id)) return
  const text: string = m.type === 'text' ? m.text?.body ?? '' : m.type === 'button' ? m.button?.text ?? '' : m.type === 'interactive' ? (m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '') : `[${m.type}]`
  const staff = ownerNumbers().includes(from)

  // HARDCODED VAULT INTERCEPT: Never store raw wa_id, never auto-create public CRM lead, never broadcast real profile/phone
  const vaultMatch = !staff ? lookupVaultMatchByPhone(from) : null
  if (vaultMatch) {
    const token = `${VAULT_REF_PREFIX}${vaultMatch.vault_ref}`
    insertRow(getDef('whatsapp_messages'), {
      at: nowLocal(),
      direction: 'in',
      wa_id: token,
      contact_name: `Vault Lead ${vaultMatch.vault_ref}`,
      body: text,
      status: 'received',
      wa_message_id: m.id,
      party_id: null,
      lead_id: null,
      origin: token,
      crm_synced: 1,
      transport: 'cloud_api',
    })
    if (vaultMatch.assigned_user_id) {
      const secrets = vaultMatch.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(vaultMatch.id) : null
      notify(
        vaultMatch.assigned_user_id,
        `WhatsApp · Vault Lead ${vaultMatch.vault_ref}`,
        scrubLeadSecretsFromText(text, secrets).slice(0, 160),
        '/inside?tab=vault',
        'info',
      )
    }
    return
  }

  const known = staff ? null : findPartyByPhone(from)
  const rowBase = { at: nowLocal(), direction: 'in', wa_id: from, contact_name: profile || known?.contact || null, body: text, status: 'received', wa_message_id: m.id, party_id: known?.party_id ?? null, origin: staff ? 'staff' : known ? 'customer' : 'unknown', crm_synced: 1, transport: 'cloud_api' }
  const rowId = insertRow(getDef('whatsapp_messages'), rowBase)
  const cmd = text.trim().toLowerCase()
  const reply = (t: string) => sendWhatsApp(from, t, { origin: staff ? 'staff command' : 'bot', party_id: known?.party_id ?? null, name: profile })

  if (staff && getSetting('wa_staff_bot')) {
    return void (await reply(await handleStaffCommand(text)))
  }

  if (known && getSetting('wa_customer_bot')) {
    if (/^(?:track|deal)\s+/.test(cmd)) return void (await reply(trackSummary(text.replace(/^(?:track|deal)\s+/i, ''), known.party_id)))
    if (/^(statement|balance|outstanding|invoices?)$/.test(cmd)) return void (await reply(overdueSummary(known.party_id)))
    notifyRole('crm', `WhatsApp from ${profile || from}`, text.slice(0, 160), '/whatsapp', 'info')
    if (shouldSendAck(from)) { await reply('Thank you for your message. Our team will reply shortly. You can also send "deal <reference>" or "statement".') }
    return
  }

  if (!staff && getSetting('wa_auto_leads')) {
    const existing = q.get(
      `SELECT id FROM leads WHERE deleted_at IS NULL AND status NOT IN ('Converted','Unqualified') AND replace(replace(replace(replace(replace(phone,'+',''),' ',''),'-',''),'(',''),')','') = ? ORDER BY id DESC LIMIT 1`,
      from,
    )
    let leadId = existing?.id as number | undefined
    if (!leadId) {
      const lead = createRecord(getDef('leads'), { company: profile || `WhatsApp ${from}`, contact_name: profile || null, phone: '+' + from, source: 'WhatsApp', status: 'New', notes: `First message: ${text.slice(0, 500)}` }, SYSTEM_CTX)
      leadId = lead.id
      notifyRole('crm', `New WhatsApp lead: ${profile || from}`, text.slice(0, 160), `/e/leads/${lead.id}`, 'info')
      q.run(`UPDATE whatsapp_messages SET lead_id = ? WHERE id = ?`, leadId, rowId)
      if (shouldSendAck(from)) { await reply(`Hello${profile ? ' ' + profile : ''}, thank you for contacting SWK Properties. We have received your enquiry and a specialist will get back to you shortly.`) }
    } else q.run(`UPDATE whatsapp_messages SET lead_id = ? WHERE id = ?`, leadId, rowId)
  }
}

// ------------------------------------------------------------------ automations (called from scheduler / hooks)
export async function ownerDailyReport() {
  if (!waAnyConfigured() || !getSetting('wa_owner_daily_report')) return
  await messageOwners(businessSnapshot().text, 'daily report', 'wa_tpl_report')
}
function automationTransportReady(): boolean {
  if (waConfigured()) return true
  return Boolean(getSetting('wa_baileys_allow_automations')) && waCompanyRelayConfigured()
}
export async function overdueReminders() {
  if (!automationTransportReady() || !getSetting('wa_auto_overdue')) return
  const today = todayStr(), cut = addDays(today, -7)
  const rows = q.all(`SELECT i.id, i.invoice_no, i.due_date, i.balance, i.currency, i.party_id, pr.name FROM invoices i JOIN parties pr ON pr.id = i.party_id WHERE i.status IN ('Posted','Partially paid') AND i.doc_type IN ('Tax Invoice','Debit Note') AND i.balance > 0 AND i.due_date < ? AND i.deleted_at IS NULL LIMIT 40`, today)
  let sentOverBaileys = 0
  for (const i of rows) {
    const last = q.val<string>(`SELECT MAX(at) FROM whatsapp_messages WHERE origin = ? AND direction = 'out'`, `reminder:${i.id}`)
    if (last && last.slice(0, 10) > cut) continue
    const text = `Dear ${i.name}, a friendly reminder that invoice ${i.invoice_no} for ${i.currency} ${fromCents(i.balance).toLocaleString('en-US')} was due on ${i.due_date}. Please arrange payment or reply if you need a copy. Thank you – SWK Properties.`
    for (const ph of phonesForParty(i.party_id).slice(0, 2)) {
      if (sentOverBaileys > 0 && !waConfigured() && process.env.NODE_ENV === 'production') {
        await new Promise(r => setTimeout(r, 1500))
      }
      const res = await sendWhatsApp(ph, text, { origin: `reminder:${i.id}`, party_id: i.party_id, tpl: 'wa_tpl_reminder', transportScope: 'company_only' })
      if (res.transport === 'baileys') sentOverBaileys++
    }
  }
}
export async function notifyMilestone(jobId: number, type: string, location?: string | null) {
  try {
    if (!automationTransportReady() || !getSetting('wa_auto_milestones')) return
    const j = q.get(`SELECT job_no, client_id FROM jobs WHERE id = ?`, jobId)
    if (!j?.client_id) return
    const text = `Update on job ${j.job_no}: ${type}${location ? ' – ' + location : ''}. Reply "track ${j.job_no}" for the latest status.`
    for (const ph of phonesForParty(j.client_id).slice(0, 2)) {
      await sendWhatsApp(ph, text, { origin: 'milestone', party_id: j.client_id, tpl: 'wa_tpl_notify', transportScope: 'company_only' })
    }
  } catch { /* never block the job */ }
}
export async function testWhatsApp(): Promise<{ ok: boolean; error?: string }> {
  const phoneNumberId = validatedPhoneNumberId()
  if (!getSetting('wa_enabled') || !getSetting('wa_access_token') || !phoneNumberId) {
    return { ok: false, error: !phoneNumberId && getSetting('wa_phone_number_id') ? 'WhatsApp Phone Number ID must be 6–25 digits' : 'Enable WhatsApp and enter the phone number ID and access token' }
  }
  try {
    const r = await http(`${GRAPH}/${phoneNumberId}?fields=display_phone_number,verified_name`, {
      headers: { Authorization: `Bearer ${getSetting('wa_access_token')}` },
      label: 'WhatsApp Graph API',
    })
    return r.ok ? { ok: true } : { ok: false, error: r.data?.error?.message ?? `HTTP ${r.status}` }
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) }
  }
}
