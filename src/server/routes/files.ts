import type { FastifyInstance, FastifyRequest } from 'fastify'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { q, qi, tableExists } from '../db'
import { dirs, config } from '../config'
import { ENTITIES } from '../../shared/entities'
import {
  RESTRICTED_HR_PII_ENTITIES,
  canAccessShabibsCorner,
  canAccessSwkAdminLogic,
  canViewEmployeeRecords,
  isAdminSwkUser,
  isOwnerSwkUser,
  isRestrictedStaffUser,
} from '../../shared/swk-staff-access'
import { assertCan, getDef, getRecord, insertRow, can, audit } from '../engine'
import { bad, forbidden, notFound, nowIso, todayStr } from '../util'
import { idOf, verifyMagicHeaderBytes } from './helpers'
import { isR2Name, openStored, persistUpload, removeStored } from '../integrations/storage'
import { emitChange } from '../changefeed'
import { notify } from '../notify'
import {
  OWNER_ONLY_WORKSPACE_SCOPES,
  buildUserDocIdentity,
  canUserDeleteAttachment,
  canUserViewAttachment,
  resolveTargetUserForNotification,
} from '../domain/user-documents'

export { OWNER_ONLY_WORKSPACE_SCOPES }

export const BLOCKED_UPLOAD_EXTS = new Set(['exe', 'bat', 'cmd', 'com', 'msi', 'scr', 'js', 'mjs', 'vbs', 'sh', 'ps1', 'jar', 'dll', 'html', 'htm', 'xhtml', 'svg', 'xml', 'php', 'apk', 'app', 'iso', 'lnk'])
const BLOCKED = BLOCKED_UPLOAD_EXTS

/** Non-entity operational workspace scopes that accept universal file attachments. */
const WORKSPACE_SCOPES = new Set([
  'mortgage_desk_events',
  'forensic_field_reports',
  'closing_forensic_dossiers',
  'shabib_commission_expenses',
  'privacy_fast_track_jobs',
  'privacy_fast_track_invoices',
  'privacy_fast_track_docs',
])

const OWNER_SCOPE_SOFT_DELETE = new Set([
  'closing_forensic_dossiers',
  'shabib_commission_expenses',
  'privacy_fast_track_jobs',
])

export const INLINE_MEDIA_MIMES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogg: 'video/ogg',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  txt: 'text/plain; charset=utf-8',
}
const INLINE = INLINE_MEDIA_MIMES

export function verifyFileMagicBytes(fullPath: string, ext: string) {
  const fd = fs.openSync(fullPath, 'r')
  const buf = Buffer.alloc(512)
  let bytesRead = 0
  try { bytesRead = fs.readSync(fd, buf, 0, 512, 0) } finally { fs.closeSync(fd) }
  verifyMagicHeaderBytes(buf.subarray(0, bytesRead), ext)
}

function assertLinkedRecordAccess(
  req: FastifyRequest,
  entity: string,
  linkId: number,
  mode: 'view' | 'edit',
): { entity: string; id: number; label: string | null; isEntity: boolean } {
  const id = idOf(linkId)
  if (entity === 'tasks') {
    const t = q.get<any>(`SELECT id, title, assignee_id, created_by FROM tasks WHERE id = ? AND deleted_at IS NULL`, id)
    if (!t) throw notFound('Task not found')
    const user = req.user
    const allowed =
      Boolean(user && !user.party_id) &&
      (isOwnerSwkUser(user) ||
        isAdminSwkUser(user) ||
        Number(t.assignee_id) === Number(user!.id) ||
        Number(t.created_by) === Number(user!.id) ||
        can(user, 'projects', mode))
    if (!allowed) throw forbidden('You do not have permission to access attachments on this task')
    return { entity, id, label: String(t.title || `Task #${id}`), isEntity: true }
  }

  if (entity === 'users') {
    const targetUser = q.get<any>(`SELECT id, name FROM users WHERE id = ? AND deleted_at IS NULL`, id)
    if (!targetUser) throw notFound('User not found')
    const user = req.user
    const allowed =
      Boolean(user && !user.party_id) &&
      (Number(user!.id) === id || isOwnerSwkUser(user) || isAdminSwkUser(user) || canViewEmployeeRecords(user) || can(user, 'admin', mode))
    if (!allowed) throw forbidden('You do not have permission to access personal documents for this user')
    return { entity, id, label: String(targetUser.name || `User #${id}`), isEntity: true }
  }

  if (ENTITIES[entity]) {
    const user = req.user
    if (RESTRICTED_HR_PII_ENTITIES.has(entity) && !canViewEmployeeRecords(user)) {
      // Allow a staff member to view/upload attachments on their OWN employee/payslip/immigration/lifecycle record only
      const uident = user && !user.party_id ? buildUserDocIdentity(user) : null
      const isSelfRecord =
        Boolean(uident) &&
        ((entity === 'employees' && uident!.employeeIds.has(id)) ||
          (entity === 'payslips' && mode === 'view' && uident!.payslipIds.has(id)) ||
          (entity === 'immigration_cases' && mode === 'view' && uident!.immigrationIds.has(id)) ||
          (entity === 'hr_lifecycle_cases' && mode === 'view' && uident!.lifecycleIds.has(id)))
      if (!isSelfRecord) {
        throw forbidden('Access restricted: HR, payroll, salary, and staff visa records are only accessible to Owner, Admin, Operations Manager, and HR.')
      }
      const def = getDef(entity)
      const row = q.get<any>(`SELECT * FROM ${qi(entity)} WHERE id = ? AND deleted_at IS NULL`, id)
      if (!row) throw notFound(`${def.label} not found`)
      return { entity, id, label: String(row.name || row.emp_no || row.period || `${def.label} #${id}`), isEntity: true }
    }
    const def = getDef(entity)
    if (mode === 'edit') assertCan(req.ctx, def.module, 'edit')
    const r = getRecord(def, id, req.ctx, { children: false })
    return { entity, id, label: r._title ?? `${def.label} #${id}`, isEntity: true }
  }

  if (WORKSPACE_SCOPES.has(entity)) {
    if (!req.user || req.user.party_id) throw forbidden('Company staff access required')
    if (OWNER_ONLY_WORKSPACE_SCOPES.has(entity)) {
      if (!canAccessShabibsCorner(req.user)) {
        throw forbidden("This workspace section is restricted to Owner Shabib Siraj.")
      }
      if (tableExists(entity)) {
        const soft = OWNER_SCOPE_SOFT_DELETE.has(entity) ? ' AND deleted_at IS NULL' : ''
        const exists = q.get<any>(`SELECT id FROM ${qi(entity)} WHERE id = ?${soft}`, id)
        if (!exists) throw notFound('Record not found')
      }
      return { entity, id, label: `${entity}#${id}`, isEntity: false }
    }
    if (entity === 'mortgage_desk_events') {
      if (isRestrictedStaffUser(req.user) || (!can(req.user, 'sales', mode) && !canAccessSwkAdminLogic(req.user))) {
        throw forbidden('Mortgage Desk attachment access requires sales or leadership permissions.')
      }
      const ev = q.get<any>(`SELECT id, client_name FROM mortgage_desk_events WHERE id = ?`, id)
      if (!ev) throw notFound('Mortgage desk event not found')
      return { entity, id, label: String(ev.client_name || `mortgage_desk_events#${id}`), isEntity: false }
    }
    if (entity === 'forensic_field_reports') {
      const rep = q.get<any>(`SELECT id, submitted_by_user_id FROM forensic_field_reports WHERE id = ? AND deleted_at IS NULL`, id)
      if (!rep) throw notFound('Forensic field report not found')
      const isAuthor = Number(rep.submitted_by_user_id) === Number(req.user.id)
      if (!canAccessSwkAdminLogic(req.user) && !isAuthor) {
        throw forbidden('You do not have permission to access attachments on this field report.')
      }
      return { entity, id, label: `forensic_field_reports#${id}`, isEntity: false }
    }
  }

  throw bad(`Unsupported attachment target: ${entity}`)
}

export async function sendStoredAttachment(f: Record<string, any>, req: any, reply: any, opts?: { forceDownload?: boolean; cachePublic?: boolean }) {
  const fileName = String(f.file_name || 'file')
  const storedName = String(f.stored_name || '')
  const ext = path.extname(fileName).slice(1).toLowerCase()
  const isDangerousExt = BLOCKED.has(ext)
  const rawMime = String(f.mime || '')
  const isDangerousMime = /html|script|svg|xml|xhtml/i.test(rawMime)
  const contentType = isDangerousExt
    ? 'application/octet-stream'
    : (INLINE[ext] ?? (!isDangerousMime && rawMime ? rawMime : 'application/octet-stream'))
  const inline = !isDangerousExt && !isDangerousMime && Boolean(INLINE[ext]) && !opts?.forceDownload

  reply
    .header('content-type', contentType)
    .header('x-content-type-options', 'nosniff')
    .header('content-security-policy', "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'")
    .header('content-disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(fileName)}`)
  if (opts?.cachePublic) {
    reply.header('cache-control', 'public, max-age=3600')
  }

  // Support HTTP Range requests for local video/media streaming (smooth scrubbing on Web + Android WebView)
  if (!isR2Name(storedName)) {
    const uploadsBase = path.resolve(dirs.uploads)
    const full = path.resolve(uploadsBase, storedName)
    if (!full.startsWith(uploadsBase + path.sep) || !fs.existsSync(full)) throw notFound('The stored file is missing')
    let realFull: string
    try {
      const realBase = fs.realpathSync(uploadsBase)
      realFull = fs.realpathSync(full)
      if (!realFull.startsWith(realBase + path.sep)) throw notFound('The stored file is missing')
    } catch {
      throw notFound('The stored file is missing')
    }
    const stat = fs.statSync(realFull)
    const rangeHeader = typeof req.headers?.range === 'string' ? req.headers.range : ''
    reply.header('accept-ranges', 'bytes')
    if (rangeHeader.startsWith('bytes=')) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
      if (m && (m[1] || m[2])) {
        let start: number
        let end: number
        if (!m[1]) {
          const suffix = Number(m[2])
          if (!Number.isFinite(suffix) || suffix <= 0) {
            start = -1
            end = -1
          } else {
            start = Math.max(0, stat.size - suffix)
            end = stat.size - 1
          }
        } else {
          start = Number(m[1])
          end = m[2] ? Math.min(stat.size - 1, Number(m[2])) : stat.size - 1
        }
        if (start >= 0 && end >= start && start < stat.size) {
          reply
            .code(206)
            .header('content-range', `bytes ${start}-${end}/${stat.size}`)
            .header('content-length', String(end - start + 1))
          return reply.send(fs.createReadStream(realFull, { start, end }))
        }
      }
    }
    reply.header('content-length', String(stat.size))
    return reply.send(fs.createReadStream(realFull))
  }

  const stream = await openStored(storedName)
  if (!stream) throw notFound('The stored file is missing')
  return reply.send(stream)
}

export default async function (app: FastifyInstance) {
  app.get('/api/files/staff-targets', async (req) => {
    const u = req.user
    if (!u || u.party_id) throw forbidden('Company staff access required')
    const canTargetAll = isOwnerSwkUser(u) || isAdminSwkUser(u) || canViewEmployeeRecords(u)
    if (!canTargetAll) {
      return {
        canTargetAll: false,
        users: [{ id: Number(u.id), name: String(u.name || u.email || 'Me'), designation: 'My Personal Vault' }],
      }
    }
    const rows = q.all<{ id: number; name: string; designation: string | null }>(
      `SELECT id, name, designation FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL ORDER BY name ASC LIMIT 100`,
    )
    return {
      canTargetAll: true,
      users: rows.map(r => ({
        id: Number(r.id),
        name: String(r.name || 'Staff'),
        designation: String(r.designation || 'SWK Team'),
      })),
    }
  })

  app.get('/api/files', async (req) => {
    const qs = (req.query ?? {}) as Record<string, string>
    const entity = String(qs.link_entity || '').trim()
    const linkId = Number(qs.link_id)
    if (!entity || !Number.isInteger(linkId) || linkId <= 0) {
      throw bad('Provide link_entity and link_id to list attachments')
    }
    assertLinkedRecordAccess(req, entity, linkId, 'view')
    const rows = q.all<any>(
      `SELECT a.id, a.file_name, a.size, a.mime, a.category, a.doc_version, a.expiry_date, a.note, a.created_at, a.created_by, u.name AS uploader_name
       FROM attachments a
       LEFT JOIN users u ON u.id = a.created_by
       WHERE a.link_entity = ? AND a.link_id = ? AND a.deleted_at IS NULL
       ORDER BY a.id DESC
       LIMIT 100`,
      entity,
      linkId,
    )
    return {
      rows: rows.map(r => ({
        id: Number(r.id),
        file_name: String(r.file_name || 'file'),
        size: Number(r.size || 0),
        mime: r.mime ?? null,
        category: r.category ?? 'General',
        doc_version: Number(r.doc_version || 1),
        expiry_date: r.expiry_date ?? null,
        note: r.note ?? null,
        created_at: String(r.created_at || ''),
        uploader_name: r.uploader_name ?? null,
        download_url: `/api/files/${r.id}/download`,
      })),
    }
  })

  app.post('/api/files', async (req) => {
    if (!req.isMultipart()) throw bad('Expected a multipart upload')
    // Cheap gate before any byte is written: company staff may attach to records they can access (enforced below).
    const mayUpload =
      Boolean(req.user && !req.user.party_id) ||
      can(req.user, 'documents', 'create') ||
      Object.values(ENTITIES).some(e => can(req.user, e.module, 'edit'))
    if (!mayUpload) throw forbidden('You do not have permission to upload files')
    const out: any[] = []
    const fields: Record<string, string> = {}
    const staged: { name: string; stored: string; size: number; mime: string }[] = []
    const saved: { name: string; stored: string; size: number; mime: string }[] = []
    const pending: string[] = [] // files on disk / R2 that no record points to yet
    const dayDir = path.join(dirs.uploads, todayStr().slice(0, 7))
    fs.mkdirSync(dayDir, { recursive: true })
    let link: { entity: string; id: number; label: string | null; isEntity: boolean } | null = null
    try {
      for await (const part of req.parts()) {
        if (part.type === 'field') { fields[part.fieldname] = String(part.value); continue }
        const orig = path.basename(part.filename || 'file').replace(/[^\w.\- ()]+/g, '_').slice(0, 150)
        const ext = path.extname(orig).slice(1).toLowerCase()
        if (BLOCKED.has(ext)) { part.file.resume(); throw bad(`Files of type .${ext} are not allowed`) }
        const stored = path.join(todayStr().slice(0, 7), crypto.randomBytes(16).toString('hex') + (ext ? '.' + ext : ''))
        const full = path.join(dirs.uploads, stored)
        pending.push(stored)
        await pipeline(part.file, fs.createWriteStream(full))
        if ((part.file as any).truncated) throw bad(`File exceeds the ${config.maxUploadMb} MB limit`)
        verifyFileMagicBytes(full, ext)
        const size = fs.statSync(full).size
        const safeMime = INLINE[ext] ?? (part.mimetype && !/html|script|svg|xml|xhtml/i.test(part.mimetype) ? part.mimetype : 'application/octet-stream')
        staged.push({ name: orig, stored, size, mime: safeMime })
      }
      if (!staged.length) throw bad('No file received')
      const qs = (req.query ?? {}) as Record<string, string>
      const entity = fields.link_entity || qs.link_entity || ''
      const linkId = Number(fields.link_id || qs.link_id)
      // Verify record access BEFORE pushing any bytes to R2 storage!
      if (entity) {
        link = assertLinkedRecordAccess(req, entity, linkId, 'edit')
      } else assertCan(req.ctx, 'documents', 'create')
      for (const s of staged) {
        const kept = await persistUpload(s.stored, s.mime)
        const idx = pending.indexOf(s.stored)
        if (idx >= 0) pending[idx] = kept
        saved.push({ name: s.name, stored: kept, size: s.size, mime: s.mime })
      }
    } catch (e) {
      await Promise.all(pending.map(n => removeStored(n)))
      throw e
    }
    const entity = link?.entity, linkId = link?.id ?? 0, label = link?.label ?? null
    const now = nowIso()
    for (const f of saved) {
      const prev = q.get(`SELECT MAX(doc_version) v FROM attachments WHERE file_name = ? AND link_entity IS ? AND link_id IS ? AND deleted_at IS NULL`, f.name, entity ?? null, entity ? linkId : null)
      const docVersion = (prev?.v ?? 0) + 1
      const category = fields.category || 'General'
      const id = insertRow(
        getDef('attachments'),
        {
          file_name: f.name,
          stored_name: f.stored,
          size: f.size,
          mime: f.mime,
          category,
          link_entity: entity ?? null,
          link_id: entity ? linkId : null,
          link_label: label,
          expiry_date: fields.expiry_date || null,
          note: fields.note || null,
          doc_version: docVersion,
        },
        req.ctx,
      )
      audit(req.ctx, getDef('attachments'), id, 'upload', { file: [null, f.name] }, f.name)
      if (entity && link?.isEntity) audit(req.ctx, getDef(entity), linkId, 'attachment', { file: [null, f.name] }, label ?? '')
      emitChange('attachments', 'documents', id, 'create', req.user?.id ?? null)
      const notifyUid = req.user ? resolveTargetUserForNotification(entity ?? null, entity ? linkId : null, req.user.id) : null
      if (notifyUid) {
        notify(
          notifyUid,
          `New document uploaded: ${f.name}`,
          `${req.user?.name || 'SWK OS'} uploaded ${f.name} (${category}) to your documents.`,
          '/documents',
          'info',
        )
      }
      out.push({
        id,
        file_name: f.name,
        size: f.size,
        mime: f.mime,
        category,
        doc_version: docVersion,
        created_at: now,
        uploader_name: req.user?.name ?? null,
        download_url: `/api/files/${id}/download`,
      })
    }
    return out
  })

  app.get('/api/files/:id/download', async (req, reply) => {
    const id = idOf((req.params as any).id)
    const f = q.get(`SELECT * FROM attachments WHERE id = ? AND deleted_at IS NULL`, id)
    if (!f) throw notFound('File not found')
    const ent = String(f.link_entity || '').trim()
    if (ent && (ENTITIES[ent] || WORKSPACE_SCOPES.has(ent)) && Number(f.link_id) > 0) {
      assertLinkedRecordAccess(req, ent, Number(f.link_id), 'view')
    } else if (ent) {
      if (!canUserViewAttachment(f, req.user)) {
        throw forbidden('You do not have permission to download this document')
      }
    } else if (!req.user || req.user.party_id) {
      assertCan(req.ctx, 'documents', 'view')
    }
    return sendStoredAttachment(f, req, reply, { forceDownload: (req.query as any).inline === '0' })
  })

  app.delete('/api/files/:id', async (req) => {
    const id = idOf((req.params as any).id)
    const f = q.get(`SELECT * FROM attachments WHERE id = ? AND deleted_at IS NULL`, id)
    if (!f) throw notFound('File not found')
    const ent = String(f.link_entity || '').trim()
    if (ent && (ENTITIES[ent] || WORKSPACE_SCOPES.has(ent)) && Number(f.link_id) > 0) {
      // Always verify caller still has access to the linked record even if they originally uploaded it
      const mode = Number(f.created_by) === Number(req.user?.id) ? 'view' : 'edit'
      assertLinkedRecordAccess(req, ent, Number(f.link_id), mode)
    } else if (ent) {
      if (!canUserDeleteAttachment(f, req.user)) {
        throw forbidden('You do not have permission to delete this document')
      }
    } else assertCan(req.ctx, 'documents', 'delete')
    q.run(`UPDATE attachments SET deleted_at = ? WHERE id = ?`, nowIso(), id)
    audit(req.ctx, getDef('attachments'), id, 'delete', { file: [f.file_name, null] }, f.file_name)
    if (f.link_entity && ENTITIES[f.link_entity]) {
      audit(req.ctx, getDef(f.link_entity), f.link_id, 'attachment-removed', { file: [f.file_name, null] }, f.link_label ?? '')
    }
    emitChange('attachments', 'documents', id, 'delete', req.user?.id ?? null)
    return { ok: true }
  })
}
