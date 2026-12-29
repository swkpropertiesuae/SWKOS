/**
 * WhatsApp Linked-Device (Baileys), 2x Daily Owner Briefings, and Multi-Scope Inbox helpers & routes.
 *
 * Security invariants:
 * - Client Portal users (party_id != null) receive 403 on every endpoint.
 * - Any staff member can connect and message on their own WhatsApp (scope=mine) without needing crm:edit.
 * - Non-CRM rows (crm_synced = 0) on a personal_crm line are NEVER exposed to anyone except owner_user_id.
 * - Confidential Owner briefings & staff-bot origins are strictly Owner & Admin only.
 * - On company_full staff lines: Owner & Admin may view AND reply (audited); Manager Haseeb is view-only
 *   on managed staff lines and strictly blocked (403) from Owner, Admin, and Independent (Rex) lines.
 * - Blind Vault tokens (vault:VL-xxxx) ALWAYS send over company_only transport (Cloud API or dedicated 'company' SIM).
 */
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { inDemo, q } from '../db'
import { can, type SessionUser } from '../engine'
import { notify } from '../notify'
import { getSetting } from '../settings'
import {
  ADMIN_EMAILS,
  INDEPENDENT_EMAILS,
  OWNER_EMAILS,
  isAdminSwkUser,
  isManagerSwkUser,
  isOwnerSwkUser,
} from '../staff-access'
import { bad, forbidden, HttpError, notFound, nowIso } from '../util'
import { recordScopeSql } from '../domain/deal-scope'
import {
  VAULT_REF_PREFIX,
  canSeeUnmaskedVaultMatch,
  getVaultLeadSecretsForServerMemory,
  isOpaqueVaultToken,
  logVaultLeadActivity,
  lookupVaultMatchByPhone,
  lookupVaultMatchByRef,
  resolveVaultTargetForUser,
  scrubLeadSecretsFromText,
  scrubUpstreamError,
} from '../domain/lead-vault'
import { assertMayContact } from '../domain/telemarketing'
import {
  CONFIDENTIAL_WA_ORIGINS,
  findPartyByPhone,
  normalizePhone,
  sendWhatsApp,
  waAnyConfigured,
  waCompanyRelayConfigured,
  waConfigured,
} from '../integrations/whatsapp'
import {
  connectSession,
  disconnectSession,
  getOrCreateCompanySession,
  getOrCreateUserSession,
  getSessionById,
  getSessionView,
  getUserSession,
  listAllSessions,
  updateSessionConfig,
  type BaileysSessionRow,
  type BaileysSessionView,
} from '../integrations/whatsapp-baileys'
import {
  getBriefingsConfig,
  sendOwnerCompleteBrief,
  updateBriefingsConfig,
} from '../integrations/owner-briefings'
import { idOf } from './helpers'

const CONFIDENTIAL_SQL = CONFIDENTIAL_WA_ORIGINS.map(o => `'${o.replace(/'/g, "''")}'`).join(',')

export function isTopWhatsAppAdmin(user: SessionUser | null | undefined): boolean {
  return Boolean(user && !user.party_id && (isOwnerSwkUser(user) || isAdminSwkUser(user)))
}

export function isWhatsAppManager(user: SessionUser | null | undefined): boolean {
  return Boolean(user && !user.party_id && isManagerSwkUser(user))
}

function requireStaff(req: any): number {
  if (!req.user || req.user.party_id) throw forbidden('This area is for company staff only')
  return req.user.id
}

function requireOwnerOrAdmin(req: any): SessionUser {
  if (!isTopWhatsAppAdmin(req.user)) {
    throw forbidden('Only the Owner or System Administrator can manage this WhatsApp setting')
  }
  return req.user!
}

function writeWaAudit(req: any, entity: string, recordId: number | null, label: string, action: string, changes: Record<string, unknown>) {
  try {
    q.run(
      `INSERT INTO audit_log(at, user_id, user_name, entity, record_id, record_label, action, changes, ip) VALUES (?,?,?,?,?,?,?,?,?)`,
      nowIso(),
      req.user?.id ?? null,
      req.user?.name ?? 'System',
      entity,
      recordId,
      label,
      action,
      JSON.stringify(changes),
      req.ctx?.ip ?? null,
    )
  } catch { /* never break user action on audit write */ }
}

function ownerEmailOfSession(sess: Pick<BaileysSessionRow, 'owner_user_id'>): string {
  if (!sess.owner_user_id) return ''
  return String(q.val<string>(`SELECT email FROM users WHERE id = ?`, sess.owner_user_id) ?? '').trim().toLowerCase()
}

function isOutsideManagerOversight(email: string): boolean {
  const e = email.trim().toLowerCase()
  return Boolean(e && (OWNER_EMAILS.has(e) || ADMIN_EMAILS.has(e) || INDEPENDENT_EMAILS.has(e)))
}

export function canViewBaileysSession(user: SessionUser | null | undefined, sess: BaileysSessionRow): boolean {
  if (!user || user.party_id) return false
  if (sess.owner_user_id && Number(sess.owner_user_id) === user.id) return true
  if (sess.slot_key === 'company') {
    return isTopWhatsAppAdmin(user) || isWhatsAppManager(user) || can(user, 'crm', 'view')
  }
  // Never allow anyone (even Owner) to inspect another staff member's personal_crm line directly
  if (sess.privacy_mode !== 'company_full') return false
  if (isTopWhatsAppAdmin(user)) return true
  if (isWhatsAppManager(user)) {
    const email = ownerEmailOfSession(sess)
    return Boolean(email && !isOutsideManagerOversight(email))
  }
  return false
}

export function canReplyOnBaileysSession(user: SessionUser | null | undefined, sess: BaileysSessionRow): boolean {
  if (!user || user.party_id) return false
  if (sess.owner_user_id && Number(sess.owner_user_id) === user.id) return true
  if (sess.slot_key === 'company') {
    return isTopWhatsAppAdmin(user) || isWhatsAppManager(user) || can(user, 'crm', 'edit')
  }
  // User Decision #1: Owner & Admin may view AND send replies on staff Company SIMs; Manager is strictly view-only
  return sess.privacy_mode === 'company_full' && isTopWhatsAppAdmin(user)
}

function formatLineLabel(row: {
  session_id?: number | null
  transport?: string | null
  session_label?: string | null
  session_slot?: string | null
  session_privacy?: string | null
}): string {
  if (!row.session_id || row.transport === 'cloud_api') return 'Cloud API'
  if (row.session_slot === 'company') return row.session_label || 'Company Desk SIM'
  if (row.session_privacy === 'personal_crm') return `${row.session_label || 'Staff'} · CRM sync`
  return `${row.session_label || 'Staff'} · Company SIM`
}

export type ParsedScope =
  | { kind: 'mine' }
  | { kind: 'company' }
  | { kind: 'session'; sessionId: number }

export function parseWhatsAppScope(rawScope: unknown, user: SessionUser): ParsedScope {
  const s = String(rawScope ?? '').trim().toLowerCase()
  if (s === 'mine') return { kind: 'mine' }
  if (s === 'company') return { kind: 'company' }
  if (s.startsWith('session:')) {
    const id = Number(s.slice('session:'.length))
    if (!Number.isInteger(id) || id <= 0) throw bad('Invalid WhatsApp session scope')
    return { kind: 'session', sessionId: id }
  }
  if (!s) {
    return can(user, 'crm', 'view') ? { kind: 'company' } : { kind: 'mine' }
  }
  throw bad('Unsupported WhatsApp inbox scope')
}

export function listScopedWhatsAppThreads(user: SessionUser, scope: ParsedScope, opts: { webhookUrl?: string; insideStyle?: boolean } = {}) {
  const uid = user.id
  const topAdmin = isTopWhatsAppAdmin(user)

  // 1. Personal inbox (scope=mine)
  if (scope.kind === 'mine') {
    const sess = getUserSession(uid)
    if (!sess) {
      return {
        scope: 'mine',
        configured: false,
        can_reply: false,
        can_message_any_number: false,
        session: null,
        webhook: opts.webhookUrl,
        threads: [],
      }
    }
    const confClause = topAdmin ? '' : ` AND COALESCE(origin, '') NOT IN (${CONFIDENTIAL_SQL})`
    const rows = q.all<any>(
      `SELECT m.wa_id, m.contact_name, m.party_id, p.name AS party_name, m.direction, m.body, m.at, m.crm_synced, m.session_id, m.transport
         FROM whatsapp_messages m
         LEFT JOIN parties p ON p.id = m.party_id
        WHERE m.deleted_at IS NULL
          AND m.id IN (
            SELECT MAX(id) FROM whatsapp_messages
             WHERE deleted_at IS NULL AND session_id = ? AND owner_user_id = ?${confClause}
             GROUP BY wa_id
          )
        ORDER BY m.id DESC LIMIT 150`,
      sess.id,
      uid,
    )
    const threads: any[] = []
    for (const r of rows) {
      if (isOpaqueVaultToken(r.wa_id)) {
        const vm = lookupVaultMatchByRef(r.wa_id)
        if (!vm) continue
        const allowUnmasked = canSeeUnmaskedVaultMatch(user, vm)
        if (!allowUnmasked && vm.assigned_user_id !== uid) continue
        const secrets = vm.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(vm.id) : null
        threads.push({
          wa_id: `${VAULT_REF_PREFIX}${vm.vault_ref}`,
          name: `Vault Lead ${vm.vault_ref}`,
          party: '',
          direction: r.direction,
          last: allowUnmasked ? r.body : scrubLeadSecretsFromText(r.body, secrets),
          at: r.at,
          is_vault_masked: !allowUnmasked,
          vault_lead_id: vm.kind === 'inside_vault_lead' ? vm.id : null,
          vault_ref: vm.vault_ref,
          crm_synced: true,
          session_id: sess.id,
          line_label: sess.label,
          can_sync_to_crm: false,
        })
        continue
      }
      const synced = r.crm_synced === undefined || r.crm_synced === null ? true : Number(r.crm_synced) === 1
      threads.push({
        wa_id: r.wa_id,
        name: r.contact_name || r.party_name || '',
        party: r.party_name || '',
        direction: r.direction,
        last: r.body,
        at: r.at,
        is_vault_masked: false,
        crm_synced: synced,
        session_id: sess.id,
        line_label: sess.label,
        can_sync_to_crm: sess.privacy_mode === 'personal_crm' && !synced && !isOpaqueVaultToken(r.wa_id),
      })
    }
    return {
      scope: 'mine',
      configured: sess.status === 'connected' || sess.status === 'sleeping',
      can_reply: true,
      can_message_any_number: true,
      session: getSessionView(sess.id),
      webhook: opts.webhookUrl,
      threads,
    }
  }

  // 2. Direct inspection of a specific session (scope=session:<id>)
  if (scope.kind === 'session') {
    const sess = getSessionById(scope.sessionId)
    if (!sess) throw notFound('WhatsApp session not found')
    if (!canViewBaileysSession(user, sess)) {
      throw forbidden('You are not authorized to inspect this WhatsApp line')
    }
    const isOwn = Boolean(sess.owner_user_id && Number(sess.owner_user_id) === uid)
    const syncClause = isOwn ? '' : ` AND COALESCE(crm_synced, 1) = 1 AND COALESCE(origin, '') <> 'self_note'`
    const confClause = topAdmin ? '' : ` AND COALESCE(origin, '') NOT IN (${CONFIDENTIAL_SQL})`
    const rows = q.all<any>(
      `SELECT m.wa_id, m.contact_name, m.party_id, p.name AS party_name, m.direction, m.body, m.at, m.crm_synced, m.session_id, m.transport
         FROM whatsapp_messages m
         LEFT JOIN parties p ON p.id = m.party_id
        WHERE m.deleted_at IS NULL
          AND m.id IN (
            SELECT MAX(id) FROM whatsapp_messages
             WHERE deleted_at IS NULL AND session_id = ?${syncClause}${confClause}
             GROUP BY wa_id
          )
        ORDER BY m.id DESC LIMIT 150`,
      sess.id,
    )
    const lineLabel = formatLineLabel({
      session_id: sess.id,
      transport: 'baileys',
      session_label: sess.label,
      session_slot: sess.slot_key,
      session_privacy: sess.privacy_mode,
    })
    const threads: any[] = []
    for (const r of rows) {
      const vaultMatch = lookupVaultMatchByPhone(r.wa_id)
      if (vaultMatch) {
        const allowUnmasked = canSeeUnmaskedVaultMatch(user, vaultMatch)
        if (!allowUnmasked && vaultMatch.assigned_user_id !== uid) continue
        const secrets = vaultMatch.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(vaultMatch.id) : null
        threads.push({
          wa_id: `${VAULT_REF_PREFIX}${vaultMatch.vault_ref}`,
          name: opts.insideStyle && allowUnmasked && secrets?.client_name ? secrets.client_name : `Vault Lead ${vaultMatch.vault_ref}`,
          party: '',
          direction: r.direction,
          last: allowUnmasked ? r.body : scrubLeadSecretsFromText(r.body, secrets),
          at: r.at,
          is_vault_masked: opts.insideStyle ? !allowUnmasked : true,
          vault_lead_id: vaultMatch.kind === 'inside_vault_lead' ? vaultMatch.id : null,
          vault_ref: vaultMatch.vault_ref,
          session_id: sess.id,
          line_label: lineLabel,
          crm_synced: true,
        })
        continue
      }
      threads.push({
        wa_id: r.wa_id,
        name: r.contact_name || r.party_name || '',
        party: r.party_name || '',
        direction: r.direction,
        last: r.body,
        at: r.at,
        is_vault_masked: false,
        session_id: sess.id,
        line_label: lineLabel,
        crm_synced: r.crm_synced === undefined || r.crm_synced === null ? true : Number(r.crm_synced) === 1,
      })
    }
    const canReply = canReplyOnBaileysSession(user, sess)
    return {
      scope: `session:${sess.id}`,
      configured: sess.status === 'connected' || sess.status === 'sleeping',
      can_reply: canReply,
      can_message_any_number: canReply,
      session: getSessionView(sess.id),
      webhook: opts.webhookUrl,
      threads,
    }
  }

  // 3. Company & CRM merged inbox (scope=company)
  const seeCrm = can(user, 'crm', 'view')
  const scopeCond = recordScopeSql(user, 'whatsapp_messages')
  const confClause = topAdmin ? '' : ` AND COALESCE(origin, '') NOT IN (${CONFIDENTIAL_SQL})`
  const visibleSubquery = `
    SELECT * FROM whatsapp_messages
     WHERE deleted_at IS NULL
       AND COALESCE(crm_synced, 1) = 1
       AND COALESCE(origin, '') <> 'self_note'${confClause}
       AND (wa_id LIKE 'vault:%'${scopeCond ? ` OR (${scopeCond})` : ' OR 1=1'})
  `
  const rows = q.all<any>(
    `SELECT m.wa_id, m.contact_name, m.party_id, p.name AS party_name, m.direction, m.body, m.at, m.session_id, m.transport, m.crm_synced,
            s.label AS session_label, s.slot_key AS session_slot, s.privacy_mode AS session_privacy
       FROM (${visibleSubquery}) m
       LEFT JOIN parties p ON p.id = m.party_id
       LEFT JOIN wa_baileys_sessions s ON s.id = m.session_id
      WHERE m.id IN (SELECT MAX(id) FROM (${visibleSubquery}) sub GROUP BY wa_id)
      ORDER BY m.id DESC LIMIT 150`,
  )
  const threads: any[] = []
  for (const r of rows) {
    const lineLabel = formatLineLabel(r)
    const vaultMatch = lookupVaultMatchByPhone(r.wa_id)
    if (!vaultMatch) {
      if (!seeCrm) continue
      threads.push({
        wa_id: r.wa_id,
        name: r.contact_name || r.party_name || (opts.insideStyle ? `+${r.wa_id}` : ''),
        party: r.party_name || '',
        direction: r.direction,
        last: r.body,
        at: r.at,
        is_vault_masked: false,
        session_id: r.session_id ? Number(r.session_id) : null,
        line_label: lineLabel,
        transport: r.transport || 'cloud_api',
        crm_synced: true,
      })
      continue
    }
    const allowUnmasked = canSeeUnmaskedVaultMatch(user, vaultMatch)
    if (!allowUnmasked && vaultMatch.assigned_user_id !== uid) continue
    const secrets = vaultMatch.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(vaultMatch.id) : null
    threads.push({
      wa_id: `${VAULT_REF_PREFIX}${vaultMatch.vault_ref}`,
      name: opts.insideStyle && allowUnmasked && secrets?.client_name ? secrets.client_name : (opts.insideStyle ? `Lead ${vaultMatch.vault_ref}` : `Vault Lead ${vaultMatch.vault_ref}`),
      party: '',
      direction: r.direction,
      last: allowUnmasked ? r.body : scrubLeadSecretsFromText(r.body, secrets),
      at: r.at,
      is_vault_masked: opts.insideStyle ? !allowUnmasked : true,
      vault_lead_id: vaultMatch.kind === 'inside_vault_lead' ? vaultMatch.id : null,
      vault_ref: vaultMatch.vault_ref,
      session_id: r.session_id ? Number(r.session_id) : null,
      line_label: lineLabel,
      transport: r.transport || 'cloud_api',
      crm_synced: true,
    })
  }
  return {
    scope: 'company',
    configured: waCompanyRelayConfigured(),
    cloud_api_configured: waConfigured(),
    can_reply: can(user, 'crm', 'edit'),
    can_message_any_number: can(user, 'crm', 'edit'),
    webhook: opts.webhookUrl,
    threads,
  }
}

export function listScopedWhatsAppMessages(user: SessionUser, rawWaId: string, scope: ParsedScope) {
  const uid = user.id
  const topAdmin = isTopWhatsAppAdmin(user)
  const cleanRaw = String(rawWaId ?? '').trim()

  // 1. Personal inbox thread
  if (scope.kind === 'mine') {
    const sess = getUserSession(uid)
    if (!sess) return []
    if (isOpaqueVaultToken(cleanRaw)) {
      const vm = lookupVaultMatchByRef(cleanRaw)
      if (!vm) return []
      const allowUnmasked = canSeeUnmaskedVaultMatch(user, vm)
      if (!allowUnmasked && vm.assigned_user_id !== uid) throw forbidden('This Vault Lead WhatsApp thread is not shared with your account.')
      const secrets = vm.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(vm.id) : null
      return q.all<any>(
        `SELECT m.id, m.direction, m.body, m.status, m.origin, m.error, m.at, m.session_id, m.transport, m.crm_synced
           FROM whatsapp_messages m
          WHERE m.deleted_at IS NULL AND m.session_id = ? AND m.owner_user_id = ? AND m.wa_id = ?
          ORDER BY m.id DESC LIMIT 200`,
        sess.id,
        uid,
        `${VAULT_REF_PREFIX}${vm.vault_ref}`,
      ).reverse().map(m => ({
        ...m,
        body: allowUnmasked ? m.body : scrubLeadSecretsFromText(m.body, secrets),
        error: m.error ? scrubUpstreamError(m.error) : m.error,
        line_label: sess.label,
      }))
    }
    const waId = normalizePhone(cleanRaw)
    const confClause = topAdmin ? '' : ` AND COALESCE(m.origin, '') NOT IN (${CONFIDENTIAL_SQL})`
    return q.all<any>(
      `SELECT m.id, m.direction, m.body, m.status, m.origin, m.error, m.at, m.session_id, m.transport, m.crm_synced
         FROM whatsapp_messages m
        WHERE m.deleted_at IS NULL AND m.session_id = ? AND m.owner_user_id = ? AND m.wa_id = ?${confClause}
        ORDER BY m.id DESC LIMIT 200`,
      sess.id,
      uid,
      waId,
    ).reverse().map(m => ({ ...m, line_label: sess.label }))
  }

  // 2. Specific session inspection thread
  if (scope.kind === 'session') {
    const sess = getSessionById(scope.sessionId)
    if (!sess) throw notFound('WhatsApp session not found')
    if (!canViewBaileysSession(user, sess)) throw forbidden('You are not authorized to inspect this WhatsApp line')
    const isOwn = Boolean(sess.owner_user_id && Number(sess.owner_user_id) === uid)
    const syncClause = isOwn ? '' : ` AND COALESCE(m.crm_synced, 1) = 1 AND COALESCE(m.origin, '') <> 'self_note'`
    const confClause = topAdmin ? '' : ` AND COALESCE(m.origin, '') NOT IN (${CONFIDENTIAL_SQL})`
    const lineLabel = formatLineLabel({
      session_id: sess.id,
      transport: 'baileys',
      session_label: sess.label,
      session_slot: sess.slot_key,
      session_privacy: sess.privacy_mode,
    })

    if (isOpaqueVaultToken(cleanRaw)) {
      const match = lookupVaultMatchByRef(cleanRaw)
      if (!match) return []
      const allowUnmasked = canSeeUnmaskedVaultMatch(user, match)
      if (!allowUnmasked && match.assigned_user_id !== uid) throw forbidden('This Vault Lead WhatsApp thread is not shared with your account.')
      const secrets = match.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(match.id) : null
      return q.all<any>(
        `SELECT m.id, m.direction, m.body, m.status, m.origin, m.error, m.at, m.session_id, m.transport, m.crm_synced
           FROM whatsapp_messages m
          WHERE m.deleted_at IS NULL AND m.session_id = ? AND m.wa_id = ?${syncClause}${confClause}
          ORDER BY m.id DESC LIMIT 200`,
        sess.id,
        `${VAULT_REF_PREFIX}${match.vault_ref}`,
      ).reverse().map(m => ({
        ...m,
        body: allowUnmasked ? m.body : scrubLeadSecretsFromText(m.body, secrets),
        error: m.error ? scrubUpstreamError(m.error) : m.error,
        line_label: lineLabel,
      }))
    }

    const waId = normalizePhone(cleanRaw)
    const vaultMatch = lookupVaultMatchByPhone(waId)
    if (vaultMatch && !canSeeUnmaskedVaultMatch(user, vaultMatch)) {
      throw forbidden('This number is protected in Leads Vault. Access assigned conversations via Leads Vault.')
    }
    return q.all<any>(
      `SELECT m.id, m.direction, m.body, m.status, m.origin, m.error, m.at, m.session_id, m.transport, m.crm_synced
         FROM whatsapp_messages m
        WHERE m.deleted_at IS NULL AND m.session_id = ? AND m.wa_id = ?${syncClause}${confClause}
        ORDER BY m.id DESC LIMIT 200`,
      sess.id,
      waId,
    ).reverse().map(m => ({ ...m, line_label: lineLabel }))
  }

  // 3. Company & CRM merged thread
  if (isOpaqueVaultToken(cleanRaw)) {
    const match = lookupVaultMatchByRef(cleanRaw)
    if (!match) return []
    const allowUnmasked = canSeeUnmaskedVaultMatch(user, match)
    if (!allowUnmasked && match.assigned_user_id !== uid) {
      throw forbidden('This Vault Lead WhatsApp thread is not shared with your account.')
    }
    const token = `${VAULT_REF_PREFIX}${match.vault_ref}`
    const secrets = match.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(match.id) : null
    const rows = q.all<any>(
      `SELECT m.id, m.direction, m.body, m.status, m.origin, m.error, m.at, m.session_id, m.transport, m.crm_synced,
              s.label AS session_label, s.slot_key AS session_slot, s.privacy_mode AS session_privacy
         FROM whatsapp_messages m
         LEFT JOIN wa_baileys_sessions s ON s.id = m.session_id
        WHERE m.wa_id = ? AND m.deleted_at IS NULL AND COALESCE(m.crm_synced, 1) = 1
        ORDER BY m.id DESC LIMIT 200`,
      token,
    ).reverse()
    return rows.map(m => ({
      id: m.id,
      direction: m.direction,
      body: allowUnmasked ? m.body : scrubLeadSecretsFromText(m.body, secrets),
      status: m.status,
      origin: m.origin,
      error: m.error ? scrubUpstreamError(m.error) : m.error,
      at: m.at,
      session_id: m.session_id ? Number(m.session_id) : null,
      transport: m.transport || 'cloud_api',
      line_label: formatLineLabel(m),
    }))
  }

  if (!can(user, 'crm', 'view')) {
    throw forbidden('You can open WhatsApp conversations of your assigned leads only')
  }
  const waId = normalizePhone(cleanRaw)
  const vaultMatch = lookupVaultMatchByPhone(waId)
  if (vaultMatch && !canSeeUnmaskedVaultMatch(user, vaultMatch)) {
    throw forbidden('This number is protected in Leads Vault. Access assigned conversations via Leads Vault.')
  }
  const scopeCond = recordScopeSql(user, 'whatsapp_messages')
  const confClause = topAdmin ? '' : ` AND COALESCE(origin, '') NOT IN (${CONFIDENTIAL_SQL})`
  const rows = q.all<any>(
    `SELECT m.id, m.direction, m.body, m.status, m.origin, m.error, m.at, m.session_id, m.transport, m.crm_synced,
            s.label AS session_label, s.slot_key AS session_slot, s.privacy_mode AS session_privacy
       FROM (
         SELECT * FROM whatsapp_messages
          WHERE deleted_at IS NULL
            AND COALESCE(crm_synced, 1) = 1
            AND COALESCE(origin, '') <> 'self_note'${confClause}${scopeCond ? ` AND (${scopeCond})` : ''}
       ) m
       LEFT JOIN wa_baileys_sessions s ON s.id = m.session_id
      WHERE m.wa_id = ?
      ORDER BY m.id DESC LIMIT 200`,
    waId,
  ).reverse()
  return rows.map(m => ({
    id: m.id,
    direction: m.direction,
    body: m.body,
    status: m.status,
    origin: m.origin,
    error: m.error,
    at: m.at,
    session_id: m.session_id ? Number(m.session_id) : null,
    transport: m.transport || 'cloud_api',
    line_label: formatLineLabel(m),
  }))
}

export async function sendScopedWhatsAppMessage(
  req: any,
  input: { to: string; text: string; scope?: string; session_id?: number },
  opts: { fromInside?: boolean } = {},
) {
  const user = req.user as SessionUser
  const uid = user.id

  // Case A: Blind Vault token -> ALWAYS company_only relay (Cloud API or dedicated 'company' SIM)
  if (isOpaqueVaultToken(input.to)) {
    if (input.scope === 'mine') {
      throw bad('Vault Lead messages must be sent through the Company WhatsApp relay, not a personal phone.')
    }
    if (input.session_id) {
      const targetSess = getSessionById(input.session_id)
      if (!targetSess || targetSess.slot_key !== 'company') {
        throw forbidden('Vault Lead messages can only be sent through the dedicated Company Desk WhatsApp SIM or Meta Cloud API.')
      }
    }
    const { lead, phoneDigits } = resolveVaultTargetForUser(user, input.to)
    assertMayContact(phoneDigits)
    const res = await sendWhatsApp(phoneDigits, input.text, {
      origin: `${VAULT_REF_PREFIX}${lead.vault_ref}`,
      vaultMask: { vaultRef: lead.vault_ref, vaultLeadId: lead.id },
      transportScope: 'company_only',
    })
    logVaultLeadActivity(
      lead.id,
      user,
      'whatsapp',
      res.ok ? 'Sent' : 'Failed',
      `${opts.fromInside ? 'WhatsApp from SWK Inside' : 'Blind WhatsApp message via inbox'} (${input.text.length} chars)`,
    )
    if (opts.fromInside) {
      if (!res.ok) throw new HttpError(409, scrubUpstreamError(res.error || 'WhatsApp is not connected'))
      q.run(`UPDATE inside_vault_leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), lead.id)
      return { ok: true, transport: res.transport ?? null, sessionId: res.sessionId ?? null }
    }
    return res
  }

  // Case B: Personal linked line (scope === 'mine') — allowed for any non-client staff without crm:edit
  if (input.scope === 'mine') {
    const mySess = getUserSession(uid)
    if (!mySess) throw bad('Link your WhatsApp phone first using QR code or Pairing Code.')
    const vaultMatch = lookupVaultMatchByPhone(input.to)
    if (vaultMatch && !canSeeUnmaskedVaultMatch(user, vaultMatch)) {
      throw forbidden('This number is protected in Leads Vault. Send messages through your shared Vault Lead card.')
    }
    assertMayContact(input.to)
    const res = await sendWhatsApp(input.to, input.text, {
      sessionId: mySess.id,
      origin: user.name,
    })
    if (opts.fromInside && !res.ok) throw new HttpError(409, scrubUpstreamError(res.error || 'WhatsApp is not connected'))
    return res
  }

  // Case C: Explicit session_id or scope === 'session:<id>'
  let targetSessionId = input.session_id
  if (!targetSessionId && input.scope?.startsWith('session:')) {
    const parsed = Number(input.scope.slice('session:'.length))
    if (Number.isInteger(parsed) && parsed > 0) targetSessionId = parsed
  }
  if (targetSessionId) {
    const sess = getSessionById(targetSessionId)
    if (!sess) throw notFound('WhatsApp session not found')
    if (!canReplyOnBaileysSession(user, sess)) {
      throw forbidden('You are not authorized to send messages from this WhatsApp line')
    }
    const vaultMatch = lookupVaultMatchByPhone(input.to)
    if (vaultMatch) {
      if (!canSeeUnmaskedVaultMatch(user, vaultMatch)) {
        throw forbidden('This number is protected in Leads Vault. Send messages through your shared Vault Lead card.')
      }
      // Never leak a Vault Lead's real phone onto a staff member's physical WhatsApp device unless that SIM owner is also authorized unmasked
      if (sess.slot_key !== 'company' && sess.owner_user_id && Number(sess.owner_user_id) !== uid) {
        const simOwner = q.get<any>(
          `SELECT u.id, u.email, u.party_id, r.name AS role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.id = ?`,
          sess.owner_user_id,
        )
        if (!simOwner || !canSeeUnmaskedVaultMatch(simOwner, vaultMatch)) {
          throw forbidden('Vault Lead messages cannot be routed through a staff member’s physical phone — use the dedicated Company Desk SIM or Meta Cloud API.')
        }
      }
    }
    assertMayContact(input.to)
    const isProxySend = Boolean(sess.owner_user_id && Number(sess.owner_user_id) !== uid)
    const originLabel = isProxySend ? `${user.name} (via ${sess.label})` : user.name
    const res = await sendWhatsApp(input.to, input.text, {
      sessionId: sess.id,
      origin: originLabel,
      vaultMask: vaultMatch?.kind === 'inside_vault_lead' ? { vaultRef: vaultMatch.vault_ref, vaultLeadId: vaultMatch.id } : null,
    })
    if (isProxySend) {
      writeWaAudit(req, 'wa_baileys_sessions', sess.id, sess.label, 'send_as_company_sim', {
        to_last4: normalizePhone(input.to).slice(-4),
        ok: res.ok,
        length: input.text.length,
      })
    }
    if (opts.fromInside && !res.ok) throw new HttpError(409, scrubUpstreamError(res.error || 'WhatsApp is not connected'))
    return res
  }

  // Case D: Company & CRM send (default)
  if (!can(user, 'crm', 'edit')) {
    throw forbidden(opts.fromInside ? 'You can message your assigned leads only' : 'CRM edit access is required to send from the Company WhatsApp line')
  }
  const vaultMatch = lookupVaultMatchByPhone(input.to)
  if (vaultMatch && !canSeeUnmaskedVaultMatch(user, vaultMatch)) {
    throw forbidden('This number is protected in Leads Vault. Send messages through your shared Vault Lead card.')
  }
  assertMayContact(input.to)
  const res = await sendWhatsApp(input.to, input.text, {
    origin: user.name,
    vaultMask: vaultMatch?.kind === 'inside_vault_lead' ? { vaultRef: vaultMatch.vault_ref, vaultLeadId: vaultMatch.id } : null,
    transportScope: 'company_only',
  })
  if (opts.fromInside && !res.ok) throw new HttpError(409, scrubUpstreamError(res.error || 'WhatsApp is not connected'))
  return res
}

function enrichSessionForUi(view: BaileysSessionView, caller: SessionUser) {
  const ownerRow = view.owner_user_id
    ? q.get<{ name: string; email: string }>(`SELECT name, email FROM users WHERE id = ?`, view.owner_user_id)
    : null
  return {
    ...view,
    owner_name: ownerRow?.name ?? (view.slot_key === 'company' ? 'Company Desk' : null),
    owner_email: ownerRow?.email ?? null,
    can_view: canViewBaileysSession(caller, view),
    can_reply: canReplyOnBaileysSession(caller, view),
  }
}

export default async function whatsappBaileysRoutes(app: FastifyInstance) {
  // 1. Live connection status (self + team company SIMs + Owner/Admin allSessions & briefings)
  app.get('/api/whatsapp/baileys/status', async (req) => {
    const uid = requireStaff(req)
    const user = req.user!
    const topAdmin = isTopWhatsAppAdmin(user)
    const mgr = isWhatsAppManager(user)

    const myRow = getUserSession(uid)
    const myView = myRow ? getSessionView(myRow.id) : null
    const allViews = listAllSessions()

    const teamSessions = allViews
      .filter(s => {
        if (s.owner_user_id && Number(s.owner_user_id) === uid) return false
        return canViewBaileysSession(user, s)
      })
      .map(s => enrichSessionForUi(s, user))

    const payload: Record<string, any> = {
      enabled: Boolean(getSetting('wa_baileys_enabled')),
      maxActive: Number(getSetting('wa_baileys_max_active') ?? 8),
      cloudApiConfigured: waConfigured(),
      companyRelayConfigured: waCompanyRelayConfigured(),
      anyConfigured: waAnyConfigured(uid),
      is_owner_or_admin: topAdmin,
      is_manager: mgr,
      mySession: myView ? enrichSessionForUi(myView, user) : null,
      qrDataUrl: myView?.qrDataUrl ?? null,
      qrExpiresAt: myView?.qrExpiresAt ?? null,
      pairingCode: myView?.pairingCode ?? null,
      teamSessions,
    }

    if (topAdmin) {
      payload.allSessions = allViews.map(s => enrichSessionForUi(s, user))
      payload.briefings = getBriefingsConfig()
    }
    return payload
  })

  // 2. Connect / Start QR or Pairing Code session
  app.post('/api/whatsapp/baileys/connect', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const uid = requireStaff(req)
    const user = req.user!
    if (inDemo()) {
      throw forbidden('WhatsApp Linked Devices are disabled in the demo workspace.')
    }
    if (!getSetting('wa_baileys_enabled')) {
      throw forbidden('WhatsApp QR linking is currently disabled in settings.')
    }
    const b = z.object({
      slot: z.enum(['mine', 'company']).optional(),
      sessionId: z.number().int().positive().optional(),
      privacy_mode: z.enum(['personal_crm', 'company_full']).optional(),
      label: z.string().trim().min(1).max(80).optional(),
      pairing_phone: z.string().trim().max(30).optional(),
    }).parse(req.body ?? {})

    const topAdmin = isTopWhatsAppAdmin(user)
    let sess: BaileysSessionRow | null = null

    if (b.slot === 'company') {
      requireOwnerOrAdmin(req)
      sess = getOrCreateCompanySession(b.label)
    } else if (b.sessionId) {
      sess = getSessionById(b.sessionId)
      if (!sess) throw notFound('WhatsApp session not found')
      if (!topAdmin && Number(sess.owner_user_id) !== uid) {
        throw forbidden('You can only connect your own WhatsApp session')
      }
    } else {
      sess = getOrCreateUserSession(uid, b.label || `${user.name} WhatsApp`)
    }

    const patch: { label?: string; privacy_mode?: 'personal_crm' | 'company_full' } = {}
    if (b.label) patch.label = b.label
    if (b.privacy_mode && b.privacy_mode !== sess.privacy_mode) {
      if (sess.slot_key === 'company') {
        patch.privacy_mode = 'company_full'
      } else if (sess.mode_locked && !topAdmin) {
        throw forbidden('Your SIM privacy mode is locked by the Owner/Admin.')
      } else {
        patch.privacy_mode = b.privacy_mode
      }
    }
    if (Object.keys(patch).length) {
      sess = updateSessionConfig(sess.id, patch) ?? sess
    }

    const view = await connectSession(sess.id, { pairingPhone: b.pairing_phone || undefined })
    return { ok: true, session: enrichSessionForUi(view, user) }
  })

  // 3. Disconnect or Unlink (logout + wipe encrypted auth keys)
  app.post('/api/whatsapp/baileys/disconnect', async (req) => {
    const uid = requireStaff(req)
    const user = req.user!
    if (inDemo()) {
      throw forbidden('WhatsApp Linked Devices are disabled in the demo workspace.')
    }
    const b = z.object({
      sessionId: z.number().int().positive(),
      logout: z.boolean().optional(),
    }).parse(req.body ?? {})

    const sess = getSessionById(b.sessionId)
    if (!sess) throw notFound('WhatsApp session not found')
    const topAdmin = isTopWhatsAppAdmin(user)
    if (!topAdmin && Number(sess.owner_user_id) !== uid) {
      throw forbidden('You can only disconnect your own WhatsApp session')
    }

    const view = await disconnectSession(sess.id, { logout: Boolean(b.logout) })
    if (b.logout && topAdmin && Number(sess.owner_user_id) !== uid) {
      writeWaAudit(req, 'wa_baileys_sessions', sess.id, sess.label, 'unlink_device', {
        owner_user_id: sess.owner_user_id,
        slot_key: sess.slot_key,
      })
    }
    return { ok: true, session: view ? enrichSessionForUi(view, user) : null }
  })

  // 4. Update session label, privacy_mode, lock, company default, or brief sender
  app.patch('/api/whatsapp/baileys/session/:id', async (req) => {
    const uid = requireStaff(req)
    const user = req.user!
    const id = idOf((req.params as any).id)
    const sess = getSessionById(id)
    if (!sess) throw notFound('WhatsApp session not found')

    const b = z.object({
      label: z.string().trim().min(1).max(80).optional(),
      privacy_mode: z.enum(['personal_crm', 'company_full']).optional(),
      mode_locked: z.boolean().optional(),
      is_company_default: z.boolean().optional(),
      is_brief_sender: z.boolean().optional(),
    }).parse(req.body ?? {})

    const topAdmin = isTopWhatsAppAdmin(user)
    const isOwn = Boolean(sess.owner_user_id && Number(sess.owner_user_id) === uid)
    if (!isOwn && !topAdmin) {
      throw forbidden('You can only modify your own WhatsApp session')
    }
    if (!topAdmin && (b.mode_locked !== undefined || b.is_company_default !== undefined || b.is_brief_sender !== undefined)) {
      throw forbidden('Only Owner or Admin can change lock, Company default, or briefing sender settings')
    }
    if (b.privacy_mode !== undefined && b.privacy_mode !== sess.privacy_mode) {
      if (sess.slot_key === 'company' && b.privacy_mode !== 'company_full') {
        throw bad('The shared Company Desk SIM must stay in Company SIM mode')
      }
      if (sess.mode_locked && !topAdmin) {
        throw forbidden('This WhatsApp line is locked as a Company SIM by the Owner/Admin')
      }
    }

    const updated = updateSessionConfig(sess.id, {
      ...(b.label !== undefined ? { label: b.label } : {}),
      ...(b.privacy_mode !== undefined ? { privacy_mode: b.privacy_mode } : {}),
      ...(b.mode_locked !== undefined ? { mode_locked: b.mode_locked ? 1 : 0 } : {}),
      ...(b.is_company_default !== undefined ? { is_company_default: b.is_company_default ? 1 : 0 } : {}),
      ...(b.is_brief_sender !== undefined ? { is_brief_sender: b.is_brief_sender ? 1 : 0 } : {}),
    })
    if (!updated) throw notFound('WhatsApp session not found')

    const govChanged =
      (b.privacy_mode !== undefined && b.privacy_mode !== sess.privacy_mode) ||
      (b.mode_locked !== undefined && Number(b.mode_locked) !== sess.mode_locked) ||
      (b.is_company_default !== undefined && Number(b.is_company_default) !== sess.is_company_default) ||
      (b.is_brief_sender !== undefined && Number(b.is_brief_sender) !== sess.is_brief_sender)

    if (topAdmin && govChanged) {
      writeWaAudit(req, 'wa_baileys_sessions', sess.id, updated.label, 'update_whatsapp_policy', {
        privacy_mode: [sess.privacy_mode, updated.privacy_mode],
        mode_locked: [sess.mode_locked, updated.mode_locked],
        is_company_default: [sess.is_company_default, updated.is_company_default],
        is_brief_sender: [sess.is_brief_sender, updated.is_brief_sender],
      })
      if (sess.owner_user_id && Number(sess.owner_user_id) !== uid && (b.privacy_mode !== undefined || b.mode_locked !== undefined)) {
        const modeLabel = updated.privacy_mode === 'company_full' ? 'Company SIM (Full Owner Visibility)' : 'Personal SIM (Private + CRM Client Sync)'
        notify(
          Number(sess.owner_user_id),
          'Your WhatsApp line mode was updated',
          `${user.name} set your linked WhatsApp line to ${modeLabel}${updated.mode_locked ? ' (Locked)' : ''}.`,
          '/whatsapp',
          'info',
        )
      }
    }

    const view = getSessionView(updated.id)
    return { ok: true, session: view ? enrichSessionForUi(view, user) : updated }
  })

  // 5. Explicit opt-in sync of a personal_crm thread to CRM once Lead/Party exists
  app.post('/api/whatsapp/baileys/sync-thread', async (req) => {
    const uid = requireStaff(req)
    const user = req.user!
    const b = z.object({ waId: z.string().trim().min(5).max(80) }).parse(req.body ?? {})
    if (isOpaqueVaultToken(b.waId)) {
      throw bad('Vault Lead threads cannot be manually synced from a personal WhatsApp line.')
    }
    const mySess = getUserSession(uid)
    if (!mySess) throw notFound('No linked WhatsApp session found for your account')

    const waId = normalizePhone(b.waId)
    if (waId.length < 7) throw bad('Invalid WhatsApp phone number')

    const vaultMatch = lookupVaultMatchByPhone(waId)
    if (vaultMatch && !canSeeUnmaskedVaultMatch(user, vaultMatch)) {
      throw forbidden('This number belongs to a protected Leads Vault record.')
    }

    const party = findPartyByPhone(waId)
    let lead: { id: number } | null = null
    for (const row of q.all<{ id: number; phone: string | null }>(`SELECT id, phone FROM leads WHERE deleted_at IS NULL AND phone IS NOT NULL ORDER BY id DESC`)) {
      if (row.phone && normalizePhone(row.phone) === waId) {
        lead = { id: Number(row.id) }
        break
      }
    }
    if (!party && !lead) {
      throw bad(`Create a Lead or Client Contact for +${waId} before syncing this thread to CRM.`)
    }

    const r = q.run(
      `UPDATE whatsapp_messages
          SET crm_synced = 1,
              party_id = COALESCE(party_id, ?),
              lead_id = COALESCE(lead_id, ?)
        WHERE session_id = ?
          AND owner_user_id = ?
          AND wa_id = ?
          AND deleted_at IS NULL
          AND COALESCE(crm_synced, 0) = 0
          AND COALESCE(origin, '') NOT IN (${CONFIDENTIAL_SQL}, 'self_note')`,
      party?.party_id ?? null,
      lead?.id ?? null,
      mySess.id,
      uid,
      waId,
    )
    return { ok: true, updated: r.changes, waId, party_id: party?.party_id ?? null, lead_id: lead?.id ?? null }
  })

  // 6. Owner Briefings config (Owner & Admin only)
  app.get('/api/whatsapp/briefings/config', async (req) => {
    requireOwnerOrAdmin(req)
    return getBriefingsConfig()
  })

  // 7. Update Owner Briefings config (Owner & Admin only)
  app.put('/api/whatsapp/briefings/config', async (req) => {
    requireOwnerOrAdmin(req)
    const b = z.object({
      morning_enabled: z.boolean().optional(),
      morning_time: z.string().trim().optional(),
      night_enabled: z.boolean().optional(),
      night_time: z.string().trim().optional(),
      send_to_owner_self: z.boolean().optional(),
      include_1030_attendance: z.boolean().optional(),
      allow_baileys_automations: z.boolean().optional(),
      owner_numbers: z.string().max(500).optional(),
    }).parse(req.body ?? {})

    const updated = updateBriefingsConfig(b)
    writeWaAudit(req, 'settings', null, 'WhatsApp Owner Briefings', 'update_briefings_config', b)
    return updated
  })

  // 8. Send Morning or Night Complete Company Brief immediately (Owner & Admin only)
  app.post('/api/whatsapp/briefings/send-now', { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    requireOwnerOrAdmin(req)
    const b = z.object({ kind: z.enum(['morning', 'night']) }).parse(req.body ?? {})
    return await sendOwnerCompleteBrief(b.kind, { manual: true })
  })
}
