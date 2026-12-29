import crypto from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import {
  canAccessCrmVault,
  canOpenEmployeeRecords,
  isAdminSwkUser,
  isOwnerSwkUser,
} from '../staff-access'
import { recordScopeSql } from '../domain/deal-scope'
import { q, tx } from '../db'
import { audit, can, getDef } from '../engine'
import { liveBus, liveScope } from '../notify'
import { encryptSecret, getSetting, setSettings } from '../settings'
import { bad, conflict, forbidden, HttpError, notFound, nowIso, safeJson, dayStartIso, todayStr } from '../util'
import { escapeLike, idOf, safePublicBaseUrl } from './helpers'
import {
  fetchPbxWidgetAsset,
  fullPbxSipLogin,
  getPbxWebRtcKeyForUser,
  handlePbxWebhook,
  pbxConfigured,
  requestPbxCallback,
  requestPbxRecordingLink,
  sendPbxSms,
  setPbxExtensionRecording,
  syncPbxInventory,
  syncPbxStatistics,
  testPbxConnection,
  verifyPbxWebhookSignature,
  type PbxLiveEvent,
} from '../integrations/pbx'
import { CONFIDENTIAL_WA_ORIGINS, normalizePhone, sendWhatsApp, waCompanyRelayConfigured } from '../integrations/whatsapp'
import { logIntegration } from '../integrations/log'
import {
  canSeeUnmaskedVaultMatch,
  createVaultLead,
  deleteVaultLead,
  detectVaultMatchForCallRow,
  detectVaultMatchForSmsRow,
  importCrmLeadIntoVault,
  isLeadVaultCustodian,
  isOpaqueVaultToken,
  listSharedVaultLeadsForAgent,
  listVaultLeadLogs,
  listVaultLeadsForCustodian,
  logVaultLeadActivity,
  lookupVaultMatchByPhone,
  lookupVaultMatchByRef,
  MASKED_PHONE,
  recallVaultLead,
  redactPbxCallRowForUser,
  redactPbxSmsRowForUser,
  requireLeadVaultCustodian,
  resolveVaultTargetForUser,
  scrubLeadSecretsFromText,
  scrubUpstreamError,
  shareVaultLeadWithAgent,
  updateSharedVaultLeadProgress,
  updateVaultLead,
  VAULT_REF_PREFIX,
} from '../domain/lead-vault'
import { assertMayCall, assertMayContact } from '../domain/telemarketing'

const activeStreams = new Map<string, number>()

function sameSecret(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  if (ba.length === 0 || ba.length !== bb.length) return false
  return crypto.timingSafeEqual(ba, bb)
}

function requireStaff(req: FastifyRequest): number {
  if (!req.user || req.user.party_id) throw forbidden('Company staff only')
  return req.user.id
}

function requirePbxAdmin(req: FastifyRequest): number {
  const uid = requireStaff(req)
  if (!canOpenEmployeeRecords(req.user)) {
    throw forbidden('SWK Cloud PBX administration is restricted to Company Owner and System Administrator')
  }
  return uid
}

function cleanExtRow(r: any) {
  if (!r) return null
  return {
    id: r.id,
    user_id: r.user_id,
    extension_no: r.extension_no,
    pbx_id: r.pbx_id || String(getSetting('pbx_id') || ''),
    sip_login: r.sip_login || fullPbxSipLogin(r.extension_no, r.pbx_id),
    display_name: r.display_name || r.user_name || '',
    caller_id: r.caller_id || '',
    recording_enabled: Boolean(r.recording_enabled),
    is_default_responsible: Boolean(r.is_default_responsible),
    is_online: Boolean(r.is_online),
    active: Boolean(r.active),
    has_webrtc_key: Boolean(r.webrtc_key_enc),
    webrtc_key_expires_at: r.webrtc_key_expires_at || null,
    updated_at: r.updated_at,
    ...(r.user_name !== undefined ? { user_name: r.user_name, user_email: r.user_email, designation: r.designation || '' } : {}),
  }
}

export default async function (app: FastifyInstance) {
  const webhookLimit = { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }

  // =================================================================== Public Cloud PBX Webhooks
  const handleEcho = async (req: FastifyRequest, reply: any) => {
    const paramSecret = String((req.params as any)?.secret || '').trim()
    const configuredSecret = String(getSetting('pbx_webhook_secret') || '').trim()
    if (paramSecret) {
      if (!configuredSecret || !sameSecret(configuredSecret, paramSecret)) {
        return reply.status(404).send({ error: 'Not found' })
      }
    } else if (configuredSecret) {
      return reply.status(404).send({ error: 'Not found' })
    }
    const qs = (req.query as any) ?? {}
    const echo = String(qs.zd_echo ?? qs.echo ?? '').trim()
    if (!echo || !/^[A-Za-z0-9_.-]{1,128}$/.test(echo)) {
      return reply.status(400).send({ error: 'Missing or invalid verification echo token' })
    }
    return reply
      .header('x-content-type-options', 'nosniff')
      .type('text/plain; charset=utf-8')
      .send(echo)
  }

  const handleNotify = async (req: FastifyRequest, reply: any) => {
    const paramSecret = String((req.params as any)?.secret || '').trim()
    const configuredSecret = String(getSetting('pbx_webhook_secret') || '').trim()
    if (paramSecret) {
      if (!configuredSecret || !sameSecret(configuredSecret, paramSecret)) {
        return reply.status(404).send({ error: 'Not found' })
      }
    } else if (configuredSecret) {
      return reply.status(404).send({ error: 'Not found' })
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>
    const sig = String(req.headers['signature'] || '')
    if (!verifyPbxWebhookSignature(body, sig)) {
      logIntegration('pbx', 'webhook', false, `Rejected webhook event ${body?.event || '(unknown)'}: invalid signature`)
      return reply.status(401).send({ error: 'Invalid Cloud PBX signature' })
    }
    try {
      const result = await handlePbxWebhook(body)
      return reply.send(result)
    } catch (err: any) {
      logIntegration('pbx', 'webhook', false, `Webhook error: ${scrubUpstreamError(err?.message ?? err)}`)
      return reply.status(500).send({ error: 'Webhook processing failed' })
    }
  }

  app.get('/api/public/pbx', webhookLimit, handleEcho)
  app.get('/api/public/pbx/:secret', webhookLimit, handleEcho)
  app.post('/api/public/pbx', webhookLimit, handleNotify)
  app.post('/api/public/pbx/:secret', webhookLimit, handleNotify)

  // =================================================================== Staff Cloud PBX Endpoints
  app.get('/api/pbx/me', async (req) => {
    const uid = requireStaff(req)
    const ext = q.get<any>(
      `SELECT p.*, u.name AS user_name, u.email AS user_email, COALESCE(u.designation, r.name, '') AS designation
       FROM pbx_extensions p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE p.user_id = ? AND p.active = 1`,
      uid,
    )
    const canAdmin = canOpenEmployeeRecords(req.user)
    const canViewAll = canAccessCrmVault(req.user)
    const directNumbers = safeJson<any[]>(getSetting('pbx_direct_numbers'), [])
    return {
      configured: pbxConfigured(),
      enabled: Boolean(getSetting('pbx_enabled')),
      webrtc_enabled: Boolean(getSetting('pbx_webrtc_enabled')),
      pbx_id: String(getSetting('pbx_id') || ''),
      default_did: String(getSetting('pbx_default_did') || ''),
      sms_sender_id: String(getSetting('pbx_sms_sender_id') || ''),
      direct_numbers: directNumbers,
      extension: cleanExtRow(ext),
      is_admin: canAdmin,
      can_manage_vault: isLeadVaultCustodian(req.user),
      can_view_all_calls: canViewAll,
      can_whatsapp: can(req.user, 'crm', 'view'),
      can_email: can(req.user, 'crm', 'view') || can(req.user, 'finance', 'view') || can(req.user, 'admin', 'view'),
    }
  })

  app.post('/api/pbx/webrtc-key', async (req) => {
    const uid = requireStaff(req)
    const body = z.object({ force: z.boolean().optional() }).parse(req.body ?? {})
    if (!getSetting('pbx_webrtc_enabled')) {
      throw bad('SWK Phone browser WebRTC calling is disabled by your administrator')
    }
    const r = await getPbxWebRtcKeyForUser(uid, Boolean(body.force))
    if (!r.ok) throw bad(r.error)
    return r
  })

  app.get('/api/pbx/webrtc-assets/*', async (req, reply) => {
    requireStaff(req)
    const rawPath = String((req.params as any)?.['*'] || '')
    const res = await fetchPbxWidgetAsset(rawPath)
    if (!res.ok) return reply.status(res.status).send({ error: res.error })
    return reply
      .header('x-content-type-options', 'nosniff')
      .header('cache-control', 'private, max-age=3600')
      .type(res.contentType)
      .send(res.body)
  })

  app.get('/api/pbx/directory', async (req) => {
    requireStaff(req)
    const rows = q.all<any>(
      `SELECT u.id AS user_id, u.name, u.email, COALESCE(u.designation, r.name, '') AS designation,
              p.extension_no, p.pbx_id, p.sip_login, p.display_name, p.caller_id, p.is_online, p.active AS ext_active
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       LEFT JOIN pbx_extensions p ON p.user_id = u.id AND p.active = 1
       WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL
       ORDER BY CASE WHEN p.extension_no IS NULL THEN 1 ELSE 0 END, p.extension_no ASC, u.name ASC`,
    )
    return {
      entries: rows.map(r => ({
        user_id: r.user_id,
        name: r.name,
        email: r.email,
        designation: r.designation,
        extension_no: r.extension_no || null,
        sip_login: r.extension_no ? (r.sip_login || fullPbxSipLogin(r.extension_no, r.pbx_id)) : null,
        display_name: r.display_name || r.name,
        caller_id: r.caller_id || '',
        is_online: Boolean(r.is_online),
        has_extension: Boolean(r.extension_no && r.ext_active),
      })),
    }
  })

  app.post('/api/pbx/callback', async (req) => {
    const uid = requireStaff(req)
    if (!pbxConfigured()) throw bad('SWK Cloud PBX is not configured yet')
    const b = z.object({
      to: z.string().trim().min(2).max(64),
      from: z.string().trim().max(40).optional(),
      predicted: z.boolean().optional(),
    }).parse(req.body ?? {})

    const myExt = q.get<{ extension_no: string; pbx_id: string; sip_login: string; caller_id: string }>(
      `SELECT extension_no, pbx_id, sip_login, caller_id FROM pbx_extensions WHERE user_id = ? AND active = 1`,
      uid,
    )
    const isAdmin = canOpenEmployeeRecords(req.user)
    const fromExt = (isAdmin && b.from?.trim()) ? b.from.trim() : myExt?.extension_no
    if (!fromExt) {
      throw bad('No SWK Cloud PBX extension is assigned to your account. Ask an administrator to assign your extension in PBX Admin.')
    }
    const sipRef = myExt?.sip_login || fullPbxSipLogin(fromExt, myExt?.pbx_id)

    // Support opaque 'vault:VL-0001' target safely in server memory
    if (isOpaqueVaultToken(b.to)) {
      const { lead, phoneE164 } = resolveVaultTargetForUser(req.user!, b.to)
      assertMayCall(phoneE164)
      const res = await requestPbxCallback({
        from: fromExt,
        to: phoneE164,
        sip: sipRef || fromExt,
        predicted: b.predicted,
        vaultMask: { id: lead.id, vaultRef: lead.vault_ref },
      })
      if (!res.ok) throw bad(res.error)
      q.run(`UPDATE inside_vault_leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), lead.id)
      logVaultLeadActivity(lead.id, req.user!, 'pbx_call', 'Initiated', `Masked callback initiated from Ext ${fromExt}`)
      return { ok: true, from: fromExt, to: MASKED_PHONE, is_vault_masked: true, vault_ref: lead.vault_ref, data: res.data }
    }

    if (!/^[+0-9*#() -]+$/.test(b.to)) {
      throw bad('Invalid destination number')
    }
    const cleanTo = b.to.replace(/[() -]/g, '')

    // Anti-bypass: if raw digits match a protected Vault Lead and caller is not custodian
    const vaultMatch = lookupVaultMatchByPhone(cleanTo)
    if (vaultMatch && !canSeeUnmaskedVaultMatch(req.user, vaultMatch)) {
      if (vaultMatch.assigned_user_id !== uid) {
        throw forbidden('This number is protected in Leads Vault and not assigned to your account.')
      }
    }

    const res = await requestPbxCallback({
      from: fromExt,
      to: cleanTo,
      sip: sipRef || fromExt,
      predicted: b.predicted,
      vaultMask: vaultMatch?.kind === 'inside_vault_lead' ? { id: vaultMatch.id, vaultRef: vaultMatch.vault_ref } : null,
    })
    if (!res.ok) throw bad(res.error)

    const maskedResp = Boolean(vaultMatch && !canSeeUnmaskedVaultMatch(req.user, vaultMatch))
    return {
      ok: true,
      from: fromExt,
      to: maskedResp ? MASKED_PHONE : cleanTo,
      is_vault_masked: maskedResp,
      ...(maskedResp && vaultMatch ? { vault_ref: vaultMatch.vault_ref } : {}),
      data: res.data,
    }
  })

  app.get('/api/pbx/calls', async (req) => {
    const uid = requireStaff(req)
    const canViewAll = canAccessCrmVault(req.user)
    const custodian = isLeadVaultCustodian(req.user)
    const qs = req.query as any
    const search = String(qs?.q || '').trim()
    const direction = String(qs?.direction || '').trim()
    const limit = Math.max(1, Math.min(200, Number(qs?.limit) || 60))

    const myExt = q.val<string>(`SELECT extension_no FROM pbx_extensions WHERE user_id = ? AND active = 1`, uid) || ''
    const where: string[] = ['1=1']
    const args: any[] = []

    if (!canViewAll) {
      if (myExt) {
        where.push(`(c.user_id = ? OR c.internal_ext = ?)`)
        args.push(uid, myExt)
      } else {
        where.push(`c.user_id = ?`)
        args.push(uid)
      }
    }
    if (direction && ['in', 'out', 'internal'].includes(direction)) {
      where.push(`c.direction = ?`)
      args.push(direction)
    }
    if (search) {
      const like = `%${escapeLike(search.toLowerCase())}%`
      if (custodian) {
        where.push(
          `(lower(c.caller_id) LIKE ? ESCAPE '\\' OR lower(c.destination) LIKE ? ESCAPE '\\' OR lower(COALESCE(c.contact_name,'')) LIKE ? ESCAPE '\\' OR lower(c.vault_ref) LIKE ? ESCAPE '\\' OR lower(c.internal_ext) LIKE ? ESCAPE '\\' OR lower(c.notes) LIKE ? ESCAPE '\\')`,
        )
        args.push(like, like, like, like, like, like)
      } else {
        // Anti-oracle: for vault-masked rows, NEVER search raw caller_id/destination/contact_name
        where.push(
          `(
            (c.is_vault_masked = 0 AND (lower(c.caller_id) LIKE ? ESCAPE '\\' OR lower(c.destination) LIKE ? ESCAPE '\\' OR lower(COALESCE(c.contact_name,'')) LIKE ? ESCAPE '\\' OR lower(c.internal_ext) LIKE ? ESCAPE '\\' OR lower(c.notes) LIKE ? ESCAPE '\\'))
            OR
            (c.is_vault_masked = 1 AND (lower(c.vault_ref) LIKE ? ESCAPE '\\' OR lower(c.notes) LIKE ? ESCAPE '\\'))
          )`,
        )
        args.push(like, like, like, like, like, like, like)
      }
    }

    const rawRows = q.all<any>(
      `SELECT c.*, u.name AS user_name
       FROM pbx_calls c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY c.started_at DESC, c.id DESC
       LIMIT ?`,
      ...args,
      limit,
    )

    const out: any[] = []
    for (const r of rawRows) {
      const match = detectVaultMatchForCallRow(r)
      if ((r.is_vault_masked || match) && !canSeeUnmaskedVaultMatch(req.user, match)) {
        // Non-custodians only see vault calls belonging to themselves or their own extension
        const allowedOwner = r.user_id === uid || (match && match.assigned_user_id === uid) || (myExt && r.internal_ext === myExt)
        if (!allowedOwner) continue
      }
      const redacted = redactPbxCallRowForUser(r, req.user)
      // Post-redaction search verification to defeat pre-vault unstamped oracle queries
      if (search && !custodian && redacted.is_vault_masked) {
        const sLow = search.toLowerCase()
        const haystack = `${redacted.vault_ref} ${redacted.contact_name} ${redacted.notes} ${redacted.internal_ext}`.toLowerCase()
        if (!haystack.includes(sLow)) continue
      }
      out.push(redacted)
    }

    return { rows: out }
  })

  app.post('/api/pbx/calls/:id/notes', async (req) => {
    const uid = requireStaff(req)
    const id = idOf((req.params as any).id)
    const row = q.get<any>(`SELECT * FROM pbx_calls WHERE id = ?`, id)
    if (!row) throw notFound('Call record not found')
    const canViewAll = canAccessCrmVault(req.user)
    const myExt = q.val<string>(`SELECT extension_no FROM pbx_extensions WHERE user_id = ? AND active = 1`, uid) || ''
    if (!canViewAll && row.user_id !== uid && (!myExt || row.internal_ext !== myExt)) {
      throw forbidden('You can only add notes to your own calls')
    }
    const { notes } = z.object({ notes: z.string().max(4000) }).parse(req.body ?? {})
    q.run(`UPDATE pbx_calls SET notes = ?, updated_at = ? WHERE id = ?`, notes.trim(), nowIso(), id)
    return { ok: true }
  })

  app.get('/api/pbx/calls/:id/recording', async (req) => {
    const uid = requireStaff(req)
    const id = idOf((req.params as any).id)
    const row = q.get<any>(`SELECT * FROM pbx_calls WHERE id = ?`, id)
    if (!row) throw notFound('Call record not found')

    // HARDCODED ZERO-LEAK GATE: Vault call recordings may embed phone digits in upstream URLs or spoken audio
    const vaultMatch = detectVaultMatchForCallRow(row)
    if ((row.is_vault_masked || vaultMatch) && !canSeeUnmaskedVaultMatch(req.user, vaultMatch)) {
      throw forbidden('Call recordings for Vault Leads are strictly restricted to the Company Owner and System Administrator.')
    }

    const canViewAll = canAccessCrmVault(req.user)
    const myExt = q.val<string>(`SELECT extension_no FROM pbx_extensions WHERE user_id = ? AND active = 1`, uid) || ''
    if (!canViewAll && row.user_id !== uid && (!myExt || row.internal_ext !== myExt)) {
      throw forbidden('You can only access recordings for your own calls')
    }
    if (!row.is_recorded && !row.call_id_with_rec && !row.recording_url) {
      throw bad('No recording is available for this call')
    }

    // Reuse cached link if still valid for at least 5 minutes
    if (row.recording_url && row.recording_expires_at) {
      const expMs = Date.parse(row.recording_expires_at)
      if (Number.isFinite(expMs) && expMs > Date.now() + 5 * 60_000) {
        return { ok: true, url: row.recording_url, expires_at: row.recording_expires_at, cached: true }
      }
    }

    const r = await requestPbxRecordingLink({
      callId: row.call_id_with_rec || undefined,
      pbxCallId: row.pbx_call_id || undefined,
      lifetimeSec: 86400,
    })
    if (!r.ok) throw bad(r.error)

    const expiresAt = r.lifetime_till
      ? new Date(r.lifetime_till.replace(' ', 'T') + (r.lifetime_till.includes('Z') ? '' : 'Z')).toISOString()
      : new Date(Date.now() + 23 * 3600_000).toISOString()
    q.run(
      `UPDATE pbx_calls SET recording_url = ?, recording_expires_at = ?, updated_at = ? WHERE id = ?`,
      r.url,
      expiresAt,
      nowIso(),
      id,
    )
    return { ok: true, url: r.url, links: r.links, expires_at: expiresAt, cached: false }
  })

  // ------------------------------------------------------------------ Cloud PBX Business SMS
  app.get('/api/pbx/sms', async (req) => {
    const uid = requireStaff(req)
    const canViewAll = canAccessCrmVault(req.user)
    const rawPhoneParam = String((req.query as any)?.phone || '').trim()

    if (rawPhoneParam) {
      // Opaque vault thread lookup: ?phone=vault:VL-0001
      if (isOpaqueVaultToken(rawPhoneParam)) {
        const match = lookupVaultMatchByRef(rawPhoneParam)
        if (!match) return { configured: pbxConfigured(), phone: rawPhoneParam, messages: [] }
        if (!canSeeUnmaskedVaultMatch(req.user, match) && match.assigned_user_id !== uid) {
          throw forbidden('This Vault Lead SMS thread is not shared with your account.')
        }
        const canonicalToken = `${VAULT_REF_PREFIX}${match.vault_ref}`
        const rows = q.all<any>(
          `SELECT s.*, u.name AS user_name
           FROM pbx_sms s LEFT JOIN users u ON u.id = s.user_id
           WHERE s.phone = ? OR (s.vault_lead_id = ? AND s.is_vault_masked = 1)
           ORDER BY s.id ASC LIMIT 200`,
          canonicalToken,
          match.kind === 'inside_vault_lead' ? match.id : -1,
        )
        return {
          configured: pbxConfigured(),
          phone: canonicalToken,
          is_vault_masked: true,
          vault_ref: match.vault_ref,
          messages: rows.map(r => redactPbxSmsRowForUser(r, req.user)),
        }
      }

      // Raw phone query: anti-probe guard
      const phoneFilter = normalizePhone(rawPhoneParam)
      const vaultMatch = lookupVaultMatchByPhone(phoneFilter)
      if (vaultMatch && !canSeeUnmaskedVaultMatch(req.user, vaultMatch)) {
        throw forbidden('This number is protected in Leads Vault. Access assigned Vault Lead conversations via Leads Vault.')
      }

      const rows = canViewAll
        ? q.all<any>(
            `SELECT s.*, u.name AS user_name FROM pbx_sms s LEFT JOIN users u ON u.id = s.user_id WHERE s.phone = ? ORDER BY s.id ASC LIMIT 200`,
            phoneFilter,
          )
        : q.all<any>(
            `SELECT s.*, u.name AS user_name FROM pbx_sms s LEFT JOIN users u ON u.id = s.user_id WHERE s.phone = ? AND (s.user_id = ? OR s.user_id IS NULL) ORDER BY s.id ASC LIMIT 200`,
            phoneFilter,
            uid,
          )
      return {
        configured: pbxConfigured(),
        phone: phoneFilter,
        messages: rows.map(r => redactPbxSmsRowForUser(r, req.user)),
      }
    }

    const all = canViewAll
      ? q.all<any>(
          `SELECT s.*, u.name AS user_name FROM pbx_sms s LEFT JOIN users u ON u.id = s.user_id ORDER BY s.id DESC LIMIT 400`,
        )
      : q.all<any>(
          `SELECT s.*, u.name AS user_name
           FROM pbx_sms s
           LEFT JOIN users u ON u.id = s.user_id
           LEFT JOIN inside_vault_leads vl ON vl.id = s.vault_lead_id AND vl.deleted_at IS NULL
           WHERE (s.is_vault_masked = 0 AND (s.user_id = ? OR s.user_id IS NULL))
              OR (s.is_vault_masked = 1 AND vl.assigned_user_id = ?)
           ORDER BY s.id DESC LIMIT 400`,
          uid,
          uid,
        )

    const threadsMap = new Map<string, any>()
    for (const rawRow of all) {
      const match = detectVaultMatchForSmsRow(rawRow)
      if ((rawRow.is_vault_masked || match) && !canSeeUnmaskedVaultMatch(req.user, match)) {
        if (!match || match.assigned_user_id !== uid) continue
      }
      const m = redactPbxSmsRowForUser(rawRow, req.user)
      if (!threadsMap.has(m.phone)) {
        threadsMap.set(m.phone, {
          phone: m.phone,
          display_phone: m.display_phone,
          contact_name: m.contact_name || '',
          party_id: m.party_id,
          lead_id: m.lead_id,
          is_vault_masked: m.is_vault_masked,
          vault_lead_id: m.vault_lead_id,
          vault_ref: m.vault_ref,
          last_body: m.body,
          last_direction: m.direction,
          last_status: m.status,
          last_at: m.created_at,
          count: 1,
        })
      } else {
        const t = threadsMap.get(m.phone)!
        t.count++
        if (!t.contact_name && m.contact_name) t.contact_name = m.contact_name
      }
    }
    return {
      configured: pbxConfigured(),
      sender_id: String(getSetting('pbx_sms_sender_id') || getSetting('pbx_default_did') || ''),
      threads: [...threadsMap.values()],
    }
  })

  app.post('/api/pbx/sms/send', async (req) => {
    const uid = requireStaff(req)
    if (!pbxConfigured()) throw bad('SWK Cloud PBX is not configured yet')
    const b = z.object({
      number: z.string().trim().min(5).max(64),
      message: z.string().trim().min(1).max(1000),
      caller_id: z.string().trim().max(32).optional(),
    }).parse(req.body ?? {})

    // Support opaque 'vault:VL-0001' target cleanly
    if (isOpaqueVaultToken(b.number)) {
      const { lead, phoneDigits } = resolveVaultTargetForUser(req.user!, b.number)
      assertMayContact(phoneDigits)
      const r = await sendPbxSms({
        number: phoneDigits,
        message: b.message,
        callerId: b.caller_id,
        userId: uid,
        vaultMask: { id: lead.id, vaultRef: lead.vault_ref, assignedUserId: lead.assigned_user_id },
      })
      if (!r.ok) throw bad(r.error)
      q.run(`UPDATE inside_vault_leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), lead.id)
      logVaultLeadActivity(lead.id, req.user!, 'sms', 'Sent', `Blind SMS sent (${b.message.length} chars)`)
      return { ok: true, id: r.id, sms: redactPbxSmsRowForUser(r.sms, req.user) }
    }

    // Anti-bypass: block non-custodian probing/sending to raw digits belonging to a Vault Lead
    const vaultMatch = lookupVaultMatchByPhone(b.number)
    if (vaultMatch && !canSeeUnmaskedVaultMatch(req.user, vaultMatch)) {
      throw forbidden('This number is protected in Leads Vault. Send messages through your shared Vault Lead card.')
    }

    const r = await sendPbxSms({
      number: b.number,
      message: b.message,
      callerId: b.caller_id,
      userId: uid,
      vaultMask: vaultMatch?.kind === 'inside_vault_lead'
        ? { id: vaultMatch.id, vaultRef: vaultMatch.vault_ref, assignedUserId: vaultMatch.assigned_user_id }
        : null,
    })
    if (!r.ok) throw bad(r.error)
    return { ok: true, id: r.id, sms: redactPbxSmsRowForUser(r.sms, req.user) }
  })

  // ------------------------------------------------------------------ Live SSE Stream
  app.get('/api/pbx/stream', async (req, reply) => {
    const uid = requireStaff(req)
    const scope = liveScope()
    const key = `${scope}:${uid}`
    const current = activeStreams.get(key) ?? 0
    if (current >= 6) throw new HttpError(429, 'Too many concurrent SWK Phone live streams')
    activeStreams.set(key, current + 1)

    reply.hijack()
    const res = reply.raw
    const baseHeaders = reply.getHeaders() as Record<string, string | string[] | number | undefined>
    res.writeHead(200, {
      ...baseHeaders,
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })
    res.write('retry: 3000\n\n')
    res.write(`event: pbx\ndata: ${JSON.stringify({ type: 'connected', at: nowIso() })}\n\n`)

    const onEvent = (evt: PbxLiveEvent) => {
      try {
        res.write(`event: pbx\ndata: ${JSON.stringify(evt)}\n\n`)
      } catch { /* closed */ }
    }
    const channel = `pbx:${scope}:${uid}`
    liveBus.on(channel, onEvent)
    const heartbeat = setInterval(() => {
      try { res.write(': ping\n\n') } catch { /* closed */ }
    }, 25_000)

    let closed = false
    const cleanup = () => {
      if (closed) return
      closed = true
      clearInterval(heartbeat)
      liveBus.off(channel, onEvent)
      const n = (activeStreams.get(key) ?? 1) - 1
      if (n <= 0) activeStreams.delete(key)
      else activeStreams.set(key, n)
    }
    req.raw.on('close', cleanup)
    req.raw.on('error', cleanup)
  })

  // ------------------------------------------------------------------ Unified Inside App Summary
  app.get('/api/inside/summary', async (req) => {
    const uid = requireStaff(req)
    const canViewAll = canAccessCrmVault(req.user)
    const canAdmin = canOpenEmployeeRecords(req.user)
    const canManageVault = isLeadVaultCustodian(req.user)
    const canWa = can(req.user, 'crm', 'view')
    const canEmail = can(req.user, 'crm', 'view') || can(req.user, 'finance', 'view') || can(req.user, 'admin', 'view')

    const chatUnread = Number(
      q.val<number>(
        `SELECT COALESCE(SUM(
           (SELECT COUNT(*) FROM chat_messages m
            WHERE m.thread_id = cm.thread_id AND m.id > cm.last_read_id AND m.user_id <> ? AND m.deleted_at IS NULL AND m.kind <> 'system')
         ), 0)
         FROM chat_members cm WHERE cm.user_id = ? AND cm.archived = 0`,
        uid,
        uid,
      ) ?? 0,
    )

    const dayStart = dayStartIso(todayStr())
    const myExt = q.get<any>(
      `SELECT * FROM pbx_extensions WHERE user_id = ? AND active = 1`,
      uid,
    )
    const missedCalls = Number(
      canManageVault
        ? q.val<number>(
            `SELECT COUNT(*) FROM pbx_calls WHERE direction = 'in' AND lower(disposition) IN ('cancel','no answer','busy','failed') AND started_at >= ?`,
            dayStart,
          ) ?? 0
        : q.val<number>(
            `SELECT COUNT(*) FROM pbx_calls WHERE direction = 'in' AND (user_id = ? OR internal_ext = ?) AND lower(disposition) IN ('cancel','no answer','busy','failed') AND started_at >= ?`,
            uid,
            myExt?.extension_no || '__none__',
            dayStart,
          ) ?? 0,
    )
    const smsToday = Number(
      canManageVault
        ? q.val<number>(`SELECT COUNT(*) FROM pbx_sms WHERE created_at >= ?`, dayStart) ?? 0
        : q.val<number>(`SELECT COUNT(*) FROM pbx_sms WHERE is_vault_masked = 0 AND (user_id = ? OR user_id IS NULL) AND created_at >= ?`, uid, dayStart) ?? 0,
    )

    let waThreads = 0
    if (canWa) {
      const topAdmin = Boolean(req.user && !req.user.party_id && (isOwnerSwkUser(req.user) || isAdminSwkUser(req.user)))
      const confSql = CONFIDENTIAL_WA_ORIGINS.map(o => `'${o.replace(/'/g, "''")}'`).join(',')
      const confClause = topAdmin ? '' : ` AND COALESCE(origin, '') NOT IN (${confSql})`
      const scopeCond = recordScopeSql(req.user, 'whatsapp_messages')
      const distinctWa = q.all<{ wa_id: string }>(
        `SELECT DISTINCT wa_id FROM whatsapp_messages
          WHERE deleted_at IS NULL
            AND COALESCE(crm_synced, 1) = 1
            AND COALESCE(origin, '') <> 'self_note'${confClause}
            AND (wa_id LIKE 'vault:%'${scopeCond ? ` OR (${scopeCond})` : ' OR 1=1'})`,
      )
      for (const row of distinctWa) {
        const vm = lookupVaultMatchByPhone(row.wa_id)
        if (!vm || canSeeUnmaskedVaultMatch(req.user, vm) || vm.assigned_user_id === uid) {
          waThreads++
        }
      }
    }

    const vaultMyCount = Number(
      q.val<number>(`SELECT COUNT(*) FROM inside_vault_leads WHERE deleted_at IS NULL AND assigned_user_id = ?`, uid) ?? 0,
    )
    const vaultTotalCount = canManageVault
      ? Number(q.val<number>(`SELECT COUNT(*) FROM inside_vault_leads WHERE deleted_at IS NULL`) ?? 0)
      : vaultMyCount

    return {
      chat_unread: chatUnread,
      pbx_missed_today: missedCalls,
      pbx_sms_today: smsToday,
      whatsapp_threads: waThreads,
      vault_my_count: vaultMyCount,
      vault_total_count: vaultTotalCount,
      pbx_configured: pbxConfigured(),
      pbx_webrtc_enabled: Boolean(getSetting('pbx_webrtc_enabled')),
      whatsapp_configured: waCompanyRelayConfigured(),
      sip_configured: Boolean(getSetting('sip_enabled') && getSetting('sip_ws_url')),
      my_extension: cleanExtRow(myExt),
      permissions: {
        can_admin: canAdmin,
        can_manage_vault: canManageVault,
        can_view_all_calls: canViewAll,
        can_whatsapp: canWa,
        can_email: canEmail,
      },
    }
  })

  // ===================================================================
  // HARDCODED ZERO-LEAK LEADS VAULT — Staff Shared Leads Endpoints
  // ===================================================================

  app.get('/api/inside/vault/my', async (req) => {
    requireStaff(req)
    const qs = req.query as any
    return listSharedVaultLeadsForAgent(req.user!, {
      q: typeof qs?.q === 'string' ? qs.q : undefined,
      status: typeof qs?.status === 'string' ? qs.status : undefined,
    })
  })

  app.patch('/api/inside/vault/my/:id', async (req) => {
    requireStaff(req)
    const id = idOf((req.params as any).id)
    const b = z.object({
      status: z.string().trim().max(40).optional(),
      agent_notes: z.string().max(4000).optional(),
    }).parse(req.body ?? {})
    return updateSharedVaultLeadProgress(req.user!, id, b)
  })

  app.get('/api/inside/vault/my/:id/history', async (req) => {
    requireStaff(req)
    const id = idOf((req.params as any).id)
    const { lead } = resolveVaultTargetForUser(req.user!, id)
    const token = `${VAULT_REF_PREFIX}${lead.vault_ref}`
    const custodian = isLeadVaultCustodian(req.user)

    const smsRows = q.all<any>(
      `SELECT s.*, u.name AS user_name
       FROM pbx_sms s LEFT JOIN users u ON u.id = s.user_id
       WHERE s.phone = ? OR (s.vault_lead_id = ? AND s.is_vault_masked = 1)
       ORDER BY s.id ASC LIMIT 120`,
      token,
      lead.id,
    ).map(r => redactPbxSmsRowForUser(r, req.user))

    const waRows = q.all<any>(
      `SELECT id, direction, body, status, origin, error, at
       FROM whatsapp_messages
       WHERE deleted_at IS NULL AND wa_id = ? AND COALESCE(crm_synced, 1) = 1
       ORDER BY id ASC LIMIT 120`,
      token,
    ).map(r => ({
      id: r.id,
      direction: r.direction,
      body: custodian ? (r.body || '') : scrubLeadSecretsFromText(r.body || '', lead),
      status: r.status,
      at: r.at,
      error: r.error ? scrubUpstreamError(r.error) : null,
    }))

    return {
      vault_ref: lead.vault_ref,
      sms: smsRows,
      whatsapp: waRows,
    }
  })

  app.post('/api/inside/vault/my/:id/call', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const uid = requireStaff(req)
    const id = idOf((req.params as any).id)
    const b = z.object({ use_secondary: z.boolean().optional() }).parse(req.body ?? {})
    const { lead, phoneE164 } = resolveVaultTargetForUser(req.user!, id, Boolean(b.use_secondary))
    assertMayCall(phoneE164)
    const now = nowIso()

    // 1) Primary: Cloud PBX server-side callback (rings agent extension, then bridges to lead without ever revealing phone)
    const myExt = q.get<{ extension_no: string; pbx_id: string; sip_login: string }>(
      `SELECT extension_no, pbx_id, sip_login FROM pbx_extensions WHERE user_id = ? AND active = 1`,
      uid,
    )
    if (pbxConfigured() && myExt) {
      const sipRef = myExt.sip_login || fullPbxSipLogin(myExt.extension_no, myExt.pbx_id)
      const res = await requestPbxCallback({
        from: myExt.extension_no,
        to: phoneE164,
        sip: sipRef || myExt.extension_no,
        vaultMask: { id: lead.id, vaultRef: lead.vault_ref },
      })
      if (!res.ok) {
        logVaultLeadActivity(lead.id, req.user!, 'pbx_call', 'Failed', `Masked call failed: ${res.error}`)
        throw new HttpError(502, `Masked call could not be placed: ${res.error}. Contact number remains strictly masked.`)
      }
      q.run(`UPDATE inside_vault_leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?`, now, now, lead.id)
      logVaultLeadActivity(lead.id, req.user!, 'pbx_call', 'Initiated', `Cloud PBX masked callback initiated from Ext ${myExt.extension_no}`)
      return {
        ok: true,
        mode: 'pbx_callback',
        vault_ref: lead.vault_ref,
        from_ext: myExt.extension_no,
        phone_display: MASKED_PHONE,
        message: `SWK Cloud PBX is ringing your extension (${myExt.extension_no}). Answer to connect directly to ${lead.vault_ref} with full number masking.`,
      }
    }

    // 2) Secondary: SIP WebRTC single-use opaque vault token (if SIP trunk is configured for user)
    const sipExt = q.get<{ extension_no: string }>(
      `SELECT extension_no FROM sip_extensions WHERE user_id = ? AND active = 1`,
      uid,
    )
    if (getSetting('sip_enabled') && getSetting('sip_ws_url') && sipExt) {
      const rawToken = 'vt_' + crypto.randomBytes(12).toString('hex')
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
      const expiresAt = new Date(Date.now() + 90_000).toISOString()
      const prefix = String(getSetting('sip_vault_bridge_prefix') || '').trim()
      q.run(
        `INSERT INTO sip_vault_call_tokens (token_hash, property_id, user_id, target_phone_enc, created_at, expires_at, consumed_at)
         VALUES (?,?,?,?,?,?,NULL)`,
        tokenHash,
        -lead.id,
        uid,
        encryptSecret(phoneE164),
        now,
        expiresAt,
      )
      q.run(`UPDATE inside_vault_leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?`, now, now, lead.id)
      logVaultLeadActivity(lead.id, req.user!, 'sip_call', 'Token Issued', `Single-use masked SIP call token issued for Ext ${sipExt.extension_no}`)
      return {
        ok: true,
        mode: 'sip_token',
        vault_ref: lead.vault_ref,
        dial_target: `${prefix}${rawToken}`,
        display_label: `Protected Lead (${lead.vault_ref})`,
        phone_display: MASKED_PHONE,
        expires_at: expiresAt,
        message: `Single-use masked SIP bridge token ready for ${lead.vault_ref}. Lead number never leaves the server.`,
      }
    }

    // Strict fail-closed: NEVER reveal the phone number
    logVaultLeadActivity(lead.id, req.user!, 'pbx_call', 'Not Configured', 'Requested masked call; no PBX or SIP extension assigned')
    throw new HttpError(
      409,
      'Masked calling requires an active SWK Cloud PBX extension (or SIP Trunk extension) assigned to your account. Ask Owner or Admin to assign your extension in PBX Admin. Lead contact details remain strictly locked.',
    )
  })

  app.post('/api/inside/vault/my/:id/sms', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const uid = requireStaff(req)
    const id = idOf((req.params as any).id)
    const b = z.object({
      message: z.string().trim().min(1).max(1000),
      use_secondary: z.boolean().optional(),
    }).parse(req.body ?? {})
    const { lead, phoneDigits } = resolveVaultTargetForUser(req.user!, id, Boolean(b.use_secondary))
    assertMayContact(phoneDigits)
    if (!pbxConfigured()) {
      throw new HttpError(409, 'SWK Cloud PBX SMS is not configured yet. Lead contact details remain strictly masked.')
    }
    const r = await sendPbxSms({
      number: phoneDigits,
      message: b.message,
      userId: uid,
      vaultMask: { id: lead.id, vaultRef: lead.vault_ref, assignedUserId: lead.assigned_user_id },
    })
    if (!r.ok) {
      logVaultLeadActivity(lead.id, req.user!, 'sms', 'Failed', `Masked SMS failed: ${r.error}`)
      throw new HttpError(502, `Masked SMS failed: ${r.error}. Lead contact details remain strictly masked.`)
    }
    const now = nowIso()
    q.run(`UPDATE inside_vault_leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?`, now, now, lead.id)
    logVaultLeadActivity(lead.id, req.user!, 'sms', 'Sent', `Sent blind masked SMS (${b.message.length} chars)`)
    return {
      ok: true,
      id: r.id,
      vault_ref: lead.vault_ref,
      sms: redactPbxSmsRowForUser(r.sms, req.user),
    }
  })

  app.post('/api/inside/vault/my/:id/whatsapp', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    const id = idOf((req.params as any).id)
    const b = z.object({
      message: z.string().trim().min(1).max(2000),
      use_secondary: z.boolean().optional(),
    }).parse(req.body ?? {})
    const { lead, phoneDigits } = resolveVaultTargetForUser(req.user!, id, Boolean(b.use_secondary))
    assertMayContact(phoneDigits)
    const signedMessage = `${b.message}\n\n— ${req.user!.name}, SWK Properties LLC (Dubai)`
    const res = await sendWhatsApp(phoneDigits, signedMessage, {
      origin: `vault:${lead.vault_ref}`,
      vaultMask: { vaultRef: lead.vault_ref, vaultLeadId: lead.id },
      transportScope: 'company_only',
    })
    const now = nowIso()
    if (!res.ok) {
      const cleanErr = scrubUpstreamError(res.error || 'WhatsApp Business API not configured')
      logVaultLeadActivity(lead.id, req.user!, 'whatsapp', 'Failed', `Masked WhatsApp failed: ${cleanErr}`)
      throw new HttpError(409, `Masked WhatsApp could not send: ${cleanErr}. Lead number remains strictly masked.`)
    }
    q.run(`UPDATE inside_vault_leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?`, now, now, lead.id)
    logVaultLeadActivity(lead.id, req.user!, 'whatsapp', 'Sent', `Sent blind masked WhatsApp message (${b.message.length} chars)`)
    return {
      ok: true,
      vault_ref: lead.vault_ref,
      wa_id: `${VAULT_REF_PREFIX}${lead.vault_ref}`,
    }
  })

  // ===================================================================
  // HARDCODED ZERO-LEAK LEADS VAULT — Owner & Admin Custodian Endpoints
  // ===================================================================

  app.get('/api/inside/vault/admin/leads', async (req) => {
    requireStaff(req)
    requireLeadVaultCustodian(req.user)
    const qs = req.query as any
    return listVaultLeadsForCustodian(req.user!, {
      q: typeof qs?.q === 'string' ? qs.q : undefined,
      status: typeof qs?.status === 'string' ? qs.status : undefined,
      assigned_user_id: typeof qs?.assigned_user_id === 'string' ? qs.assigned_user_id : undefined,
      category: typeof qs?.category === 'string' ? qs.category : undefined,
    })
  })

  app.post('/api/inside/vault/admin/leads', async (req) => {
    requireStaff(req)
    requireLeadVaultCustodian(req.user)
    const b = z.object({
      client_name: z.string().trim().min(1).max(160),
      phone: z.string().trim().min(6).max(40),
      secondary_phone: z.string().trim().max(40).optional(),
      email: z.string().trim().max(160).optional(),
      exact_unit: z.string().trim().max(200).optional(),
      private_details: z.string().max(2000).optional(),
      lead_category: z.string().trim().max(40).optional(),
      community_area: z.string().trim().max(160).optional(),
      property_interest: z.string().trim().max(200).optional(),
      budget_band: z.string().trim().max(120).optional(),
      source: z.string().trim().max(80).optional(),
      agent_brief: z.string().max(2000).optional(),
      assigned_user_id: z.number().int().positive().nullable().optional(),
      send_chat_dm: z.boolean().optional(),
    }).parse(req.body ?? {})
    const row = createVaultLead(req.user!, b, req.ctx)
    return { ok: true, row }
  })

  app.put('/api/inside/vault/admin/leads/:id', async (req) => {
    requireStaff(req)
    requireLeadVaultCustodian(req.user)
    const id = idOf((req.params as any).id)
    const b = z.object({
      client_name: z.string().trim().min(1).max(160).optional(),
      phone: z.string().trim().min(6).max(40).optional(),
      secondary_phone: z.string().trim().max(40).optional(),
      email: z.string().trim().max(160).optional(),
      exact_unit: z.string().trim().max(200).optional(),
      private_details: z.string().max(2000).optional(),
      lead_category: z.string().trim().max(40).optional(),
      community_area: z.string().trim().max(160).optional(),
      property_interest: z.string().trim().max(200).optional(),
      budget_band: z.string().trim().max(120).optional(),
      source: z.string().trim().max(80).optional(),
      agent_brief: z.string().max(2000).optional(),
      status: z.string().trim().max(40).optional(),
    }).parse(req.body ?? {})
    const row = updateVaultLead(req.user!, id, b, req.ctx)
    return { ok: true, row }
  })

  app.delete('/api/inside/vault/admin/leads/:id', async (req) => {
    requireStaff(req)
    requireLeadVaultCustodian(req.user)
    const id = idOf((req.params as any).id)
    return deleteVaultLead(req.user!, id, req.ctx)
  })

  app.post('/api/inside/vault/admin/leads/:id/share', async (req) => {
    requireStaff(req)
    requireLeadVaultCustodian(req.user)
    const id = idOf((req.params as any).id)
    const b = z.object({
      user_id: z.number().int().positive(),
      send_chat_dm: z.boolean().optional(),
      note: z.string().max(600).optional(),
    }).parse(req.body ?? {})
    return shareVaultLeadWithAgent(req.user!, id, b.user_id, { sendChatDm: b.send_chat_dm, note: b.note }, req.ctx)
  })

  app.post('/api/inside/vault/admin/leads/:id/recall', async (req) => {
    requireStaff(req)
    requireLeadVaultCustodian(req.user)
    const id = idOf((req.params as any).id)
    const b = z.object({ reason: z.string().max(300).optional() }).parse(req.body ?? {})
    return recallVaultLead(req.user!, id, b.reason, req.ctx)
  })

  app.get('/api/inside/vault/admin/leads/:id/logs', async (req) => {
    requireStaff(req)
    requireLeadVaultCustodian(req.user)
    const id = idOf((req.params as any).id)
    return listVaultLeadLogs(req.user!, id)
  })

  app.post('/api/inside/vault/admin/import-crm-lead/:leadId', async (req) => {
    requireStaff(req)
    requireLeadVaultCustodian(req.user)
    const crmLeadId = idOf((req.params as any).leadId)
    const b = z.object({
      assigned_user_id: z.number().int().positive().nullable().optional(),
      send_chat_dm: z.boolean().optional(),
      scrub_crm_lead: z.boolean().optional(),
    }).parse(req.body ?? {})
    const row = importCrmLeadIntoVault(req.user!, crmLeadId, b, req.ctx)
    return { ok: true, row }
  })

  // =================================================================== Owner / Admin Cloud PBX Config
  app.get('/api/pbx/admin/config', async (req) => {
    requirePbxAdmin(req)
    const hasKey = Boolean(String(getSetting('pbx_api_key') || '').trim())
    const hasSecret = Boolean(String(getSetting('pbx_api_secret') || '').trim())
    const hasWebhookSecret = Boolean(String(getSetting('pbx_webhook_secret') || '').trim())
    const base = safePublicBaseUrl()
    return {
      pbx_enabled: Boolean(getSetting('pbx_enabled')),
      pbx_api_key: hasKey ? '********' : '',
      pbx_api_key_set: hasKey,
      pbx_api_secret: hasSecret ? '********' : '',
      pbx_api_secret_set: hasSecret,
      pbx_id: String(getSetting('pbx_id') || ''),
      pbx_default_did: String(getSetting('pbx_default_did') || ''),
      pbx_sms_sender_id: String(getSetting('pbx_sms_sender_id') || ''),
      pbx_webhook_secret: hasWebhookSecret ? '********' : '',
      pbx_webhook_secret_set: hasWebhookSecret,
      webhook_url_preview: hasWebhookSecret ? `${base}/api/public/pbx/••••••••` : `${base}/api/public/pbx`,
      pbx_auto_leads: Boolean(getSetting('pbx_auto_leads')),
      pbx_auto_route: Boolean(getSetting('pbx_auto_route')),
      pbx_webrtc_enabled: Boolean(getSetting('pbx_webrtc_enabled')),
      pbx_recording_default: Boolean(getSetting('pbx_recording_default')),
      pbx_numbers: safeJson<string[]>(getSetting('pbx_numbers'), []),
      direct_numbers: safeJson<any[]>(getSetting('pbx_direct_numbers'), []),
    }
  })

  app.put('/api/pbx/admin/config', async (req) => {
    requirePbxAdmin(req)
    const b = z.object({
      pbx_enabled: z.boolean().optional(),
      pbx_api_key: z.string().trim().max(200).optional(),
      pbx_api_secret: z.string().trim().max(200).optional(),
      pbx_id: z.string().trim().max(64).optional(),
      pbx_default_did: z.string().trim().max(40).optional(),
      pbx_sms_sender_id: z.string().trim().max(32).optional(),
      pbx_auto_leads: z.boolean().optional(),
      pbx_auto_route: z.boolean().optional(),
      pbx_webrtc_enabled: z.boolean().optional(),
      pbx_recording_default: z.boolean().optional(),
      regenerate_webhook_secret: z.boolean().optional(),
      clear_webhook_secret: z.boolean().optional(),
    }).parse(req.body ?? {})

    const patch: Record<string, any> = {}
    if (b.pbx_enabled !== undefined) patch.pbx_enabled = b.pbx_enabled
    if (b.pbx_api_key !== undefined && b.pbx_api_key !== '********' && b.pbx_api_key !== '') {
      patch.pbx_api_key = b.pbx_api_key
    }
    if (b.pbx_api_secret !== undefined && b.pbx_api_secret !== '********' && b.pbx_api_secret !== '') {
      patch.pbx_api_secret = b.pbx_api_secret
    }
    if (b.pbx_id !== undefined) patch.pbx_id = b.pbx_id
    if (b.pbx_default_did !== undefined) patch.pbx_default_did = b.pbx_default_did
    if (b.pbx_sms_sender_id !== undefined) patch.pbx_sms_sender_id = b.pbx_sms_sender_id
    if (b.pbx_auto_leads !== undefined) patch.pbx_auto_leads = b.pbx_auto_leads
    if (b.pbx_auto_route !== undefined) patch.pbx_auto_route = b.pbx_auto_route
    if (b.pbx_webrtc_enabled !== undefined) patch.pbx_webrtc_enabled = b.pbx_webrtc_enabled
    if (b.pbx_recording_default !== undefined) patch.pbx_recording_default = b.pbx_recording_default

    let generatedWebhookUrl: string | undefined
    const existingWh = String(getSetting('pbx_webhook_secret') || '').trim()
    if (b.clear_webhook_secret) {
      patch.pbx_webhook_secret = ''
    } else if (b.regenerate_webhook_secret || (b.pbx_enabled === true && !existingWh)) {
      const secret = 'pbx_' + crypto.randomBytes(20).toString('hex')
      patch.pbx_webhook_secret = secret
      generatedWebhookUrl = `${safePublicBaseUrl()}/api/public/pbx/${secret}`
    }

    setSettings(patch)
    const auditSnap = { ...patch }
    for (const k of ['pbx_api_key', 'pbx_api_secret', 'pbx_webhook_secret']) {
      if (k in auditSnap) auditSnap[k] = '[redacted]'
    }
    audit(req.ctx, getDef('branches'), 0, 'pbx_config', auditSnap, 'SWK Cloud PBX configuration')

    return {
      ok: true,
      configured: pbxConfigured(),
      ...(generatedWebhookUrl ? { generated_webhook_url: generatedWebhookUrl } : {}),
    }
  })

  app.post('/api/pbx/admin/test', async (req) => {
    requirePbxAdmin(req)
    const b = z.object({
      pbx_api_key: z.string().trim().optional(),
      pbx_api_secret: z.string().trim().optional(),
    }).parse(req.body ?? {})
    const overrideKey = b.pbx_api_key && b.pbx_api_key !== '********' ? b.pbx_api_key : undefined
    const overrideSecret = b.pbx_api_secret && b.pbx_api_secret !== '********' ? b.pbx_api_secret : undefined
    const res = await testPbxConnection(
      overrideKey && overrideSecret ? { apiKey: overrideKey, apiSecret: overrideSecret } : undefined,
    )
    logIntegration('pbx', 'test', Boolean(res.ok), res.ok ? (res as any).message : `Test failed: ${res.error}`)
    return res
  })

  app.post('/api/pbx/admin/sync-pbx', async (req) => {
    requirePbxAdmin(req)
    const r = await syncPbxInventory()
    if (!r.ok) throw bad(r.error)
    return r
  })

  app.post('/api/pbx/admin/sync-history', async (req) => {
    requirePbxAdmin(req)
    const b = z.object({
      start: z.string().trim().max(32).optional(),
      end: z.string().trim().max(32).optional(),
    }).parse(req.body ?? {})
    const r = await syncPbxStatistics(b)
    if (!r.ok) throw bad(r.error)
    return r
  })

  app.get('/api/pbx/admin/extensions', async (req) => {
    requirePbxAdmin(req)
    const rows = q.all<any>(
      `SELECT p.*, u.name AS user_name, u.email AS user_email, COALESCE(u.designation, r.name, '') AS designation
       FROM pbx_extensions p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.deleted_at IS NULL AND u.party_id IS NULL
       ORDER BY p.extension_no ASC, u.name ASC`,
    ).map(cleanExtRow)

    const staff = q.all<any>(
      `SELECT u.id, u.name, u.email, COALESCE(u.designation, r.name, '') AS designation, r.name AS role_name
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL
       ORDER BY u.name ASC`,
    )
    return {
      rows,
      staff,
      pbx_id: String(getSetting('pbx_id') || ''),
      pbx_numbers: safeJson<string[]>(getSetting('pbx_numbers'), []),
      direct_numbers: safeJson<any[]>(getSetting('pbx_direct_numbers'), []),
    }
  })

  app.put('/api/pbx/admin/extensions', async (req) => {
    requirePbxAdmin(req)
    const b = z.object({
      user_id: z.number().int().positive(),
      extension_no: z.string().trim().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/, 'Invalid extension number'),
      pbx_id: z.string().trim().max(64).optional(),
      sip_login: z.string().trim().max(120).optional(),
      display_name: z.string().trim().max(120).optional(),
      caller_id: z.string().trim().max(40).optional(),
      recording_enabled: z.boolean().optional(),
      is_default_responsible: z.boolean().optional(),
      active: z.boolean().optional(),
      apply_recording_to_pbx: z.boolean().optional(),
    }).parse(req.body ?? {})

    const targetUser = q.get<{ id: number; name: string; party_id: number | null }>(
      `SELECT id, name, party_id FROM users WHERE id = ? AND deleted_at IS NULL`,
      b.user_id,
    )
    if (!targetUser || targetUser.party_id) throw bad('Target staff member not found')

    const clash = q.get<{ user_id: number }>(
      `SELECT user_id FROM pbx_extensions WHERE extension_no = ? AND user_id <> ?`,
      b.extension_no,
      b.user_id,
    )
    if (clash) throw conflict(`Extension ${b.extension_no} is already assigned to another staff member`)

    const resolvedPbxId = (b.pbx_id || String(getSetting('pbx_id') || '')).trim()
    const resolvedSipLogin = (b.sip_login || fullPbxSipLogin(b.extension_no, resolvedPbxId)).trim()
    const now = nowIso()

    tx(() => {
      if (b.is_default_responsible) {
        q.run(`UPDATE pbx_extensions SET is_default_responsible = 0`)
      }
      const existing = q.get<{ id: number; extension_no: string; sip_login: string }>(
        `SELECT id, extension_no, sip_login FROM pbx_extensions WHERE user_id = ?`,
        b.user_id,
      )
      if (existing) {
        const sipChanged = existing.extension_no !== b.extension_no || existing.sip_login !== resolvedSipLogin
        q.run(
          `UPDATE pbx_extensions
           SET extension_no = ?, pbx_id = ?, sip_login = ?, display_name = ?, caller_id = ?,
               recording_enabled = ?, is_default_responsible = ?, active = ?,
               webrtc_key_enc = CASE WHEN ? = 1 THEN '' ELSE webrtc_key_enc END,
               webrtc_key_expires_at = CASE WHEN ? = 1 THEN NULL ELSE webrtc_key_expires_at END,
               updated_at = ?
           WHERE user_id = ?`,
          b.extension_no,
          resolvedPbxId,
          resolvedSipLogin,
          b.display_name || targetUser.name,
          b.caller_id ?? '',
          b.recording_enabled === false ? 0 : 1,
          b.is_default_responsible ? 1 : 0,
          b.active === false ? 0 : 1,
          sipChanged ? 1 : 0,
          sipChanged ? 1 : 0,
          now,
          b.user_id,
        )
      } else {
        q.run(
          `INSERT INTO pbx_extensions (
             user_id, extension_no, pbx_id, sip_login, display_name, caller_id,
             recording_enabled, is_default_responsible, active, created_at, updated_at
           ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          b.user_id,
          b.extension_no,
          resolvedPbxId,
          resolvedSipLogin,
          b.display_name || targetUser.name,
          b.caller_id ?? '',
          b.recording_enabled === false ? 0 : 1,
          b.is_default_responsible ? 1 : 0,
          b.active === false ? 0 : 1,
          now,
          now,
        )
      }
    })

    let recordingSyncError: string | undefined
    if (b.apply_recording_to_pbx && pbxConfigured()) {
      const recRes = await setPbxExtensionRecording(b.extension_no, b.recording_enabled !== false)
      if (!recRes.ok) recordingSyncError = recRes.error
    }

    audit(
      req.ctx,
      getDef('users'),
      b.user_id,
      'pbx_extension',
      { extension_no: b.extension_no, sip_login: resolvedSipLogin },
      `Assigned Cloud PBX ext ${b.extension_no} to ${targetUser.name}`,
    )

    const saved = q.get<any>(
      `SELECT p.*, u.name AS user_name, u.email AS user_email, COALESCE(u.designation, r.name, '') AS designation
       FROM pbx_extensions p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE p.user_id = ?`,
      b.user_id,
    )
    return {
      ok: true,
      row: cleanExtRow(saved),
      ...(recordingSyncError ? { recording_sync_warning: recordingSyncError } : {}),
    }
  })

  app.delete('/api/pbx/admin/extensions/:userId', async (req) => {
    requirePbxAdmin(req)
    const userId = idOf((req.params as any).userId)
    const existing = q.get<{ extension_no: string }>(`SELECT extension_no FROM pbx_extensions WHERE user_id = ?`, userId)
    if (!existing) throw notFound('Cloud PBX extension assignment not found')
    q.run(`DELETE FROM pbx_extensions WHERE user_id = ?`, userId)
    audit(req.ctx, getDef('users'), userId, 'pbx_extension_delete', { extension_no: existing.extension_no }, 'Removed Cloud PBX extension')
    return { ok: true }
  })

  // ------------------------------------------------------------------ Blacklist Management
  app.get('/api/pbx/admin/blacklist', async (req) => {
    requirePbxAdmin(req)
    const rows = q.all<any>(
      `SELECT b.*, u.name AS created_by_name
       FROM pbx_blacklist b
       LEFT JOIN users u ON u.id = b.created_by
       ORDER BY b.id DESC`,
    )
    return { rows }
  })

  app.post('/api/pbx/admin/blacklist', async (req) => {
    const uid = requirePbxAdmin(req)
    const b = z.object({
      phone: z.string().trim().min(5).max(40),
      reason: z.string().trim().max(240).optional(),
    }).parse(req.body ?? {})
    const norm = normalizePhone(b.phone)
    if (norm.length < 5) throw bad('Invalid phone number')
    const id = q.insert(
      `INSERT INTO pbx_blacklist (phone, reason, created_by, created_at) VALUES (?,?,?,?)`,
      norm,
      b.reason || 'Blocked spam/unwanted caller',
      uid,
      nowIso(),
    )
    return { ok: true, id, phone: norm }
  })

  app.delete('/api/pbx/admin/blacklist/:id', async (req) => {
    requirePbxAdmin(req)
    const id = idOf((req.params as any).id)
    q.run(`DELETE FROM pbx_blacklist WHERE id = ?`, id)
    return { ok: true }
  })
}
