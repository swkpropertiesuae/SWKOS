/**
 * SWK Social Media Studio & Daily Publishing Hub:
 * 1. Staff upload raw videos/photos/content briefs -> Admin / IT edits & returns final edited content.
 * 2. Shared Daily Social Updates feed on the app with per-platform live status across
 *    Facebook, Instagram, X, Reddit, YouTube, WhatsApp, LinkedIn, and TikTok.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { config, dirs } from '../config'
import { q } from '../db'
import { dispatchPushToUser } from '../integrations/push'
import { persistUpload } from '../integrations/storage'
import { notify } from '../notify'
import { bad, forbidden, HttpError, notFound, nowIso } from '../util'
import { BLOCKED_UPLOAD_EXTS, INLINE_MEDIA_MIMES, sendStoredAttachment, verifyFileMagicBytes } from './files'
import { idOf } from './helpers'
import {
  isAdminSwkUser,
  isFullAccessSwkUser,
  isManagerSwkUser,
  isOfficeAdminUser,
  isOwnerSwkUser,
} from '../../shared/swk-staff-access'

export const SOCIAL_PLATFORM_KEYS = [
  'facebook',
  'instagram',
  'x',
  'reddit',
  'youtube',
  'whatsapp',
  'linkedin',
  'tiktok',
] as const

export type SocialPlatformId = (typeof SOCIAL_PLATFORM_KEYS)[number]

export const SOCIAL_PLATFORMS_META: {
  key: SocialPlatformId
  label: string
  shortLabel: string
  color: string
}[] = [
  { key: 'facebook', label: 'Facebook', shortLabel: 'FB', color: '#1877F2' },
  { key: 'instagram', label: 'Instagram', shortLabel: 'IG', color: '#E1306C' },
  { key: 'x', label: 'X (Twitter)', shortLabel: 'X', color: '#0F172A' },
  { key: 'reddit', label: 'Reddit', shortLabel: 'Reddit', color: '#FF4500' },
  { key: 'youtube', label: 'YouTube', shortLabel: 'YT', color: '#FF0000' },
  { key: 'whatsapp', label: 'WhatsApp', shortLabel: 'WA', color: '#25D366' },
  { key: 'linkedin', label: 'LinkedIn', shortLabel: 'IN', color: '#0A66C2' },
  { key: 'tiktok', label: 'TikTok', shortLabel: 'TT', color: '#111827' },
]

export const CONTENT_TYPES = [
  'Video / Reel',
  'Photo Carousel',
  'Property Tour',
  'Market Update',
  'Story / Status',
  'Infographic / Poster',
  'Written Post',
] as const

export const SUBMISSION_STATUSES = [
  'Submitted for Editing',
  'In Editing',
  'Edited & Returned',
  'Revision Requested',
  'Shared to Daily Feed',
] as const

const PLATFORM_ENUM = z.enum(SOCIAL_PLATFORM_KEYS)

const FILE_SCHEMA = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string().trim().min(1).max(200),
  mime: z.string().trim().max(120).optional().default('application/octet-stream'),
  size: z.coerce.number().int().min(0).optional().default(0),
  url: z.string().trim().min(1).max(400),
})

type StoredFile = z.infer<typeof FILE_SCHEMA>

type PlatformState = {
  status: 'pending' | 'scheduled' | 'posted'
  postUrl?: string
  updatedBy?: string
  updatedAt?: string
}

function dubaiToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (!raw) return fallback
  if (typeof raw === 'object') return raw as T
  try {
    return JSON.parse(String(raw)) as T
  } catch {
    return fallback
  }
}

function ensureStaff(req: any) {
  const u = req.user
  if (!u) throw new HttpError(401, 'Please sign in')
  if (u.party_id) throw forbidden('Company staff access required')
  return u
}

/** True for Owner, Admin, Operations Manager, Office Admin, IT / Digital Operations, and Marketing staff. */
export function isSocialMediaEditor(u: any): boolean {
  if (!u || u.party_id) return false
  if (isOwnerSwkUser(u) || isAdminSwkUser(u) || isManagerSwkUser(u) || isOfficeAdminUser(u) || isFullAccessSwkUser(u)) {
    return true
  }
  const roleStr = `${u.role_name || ''} ${u.designation || ''} ${u.department || ''}`.toLowerCase()
  if (/\b(it|digital|marketing|social|media|editor|admin|manager|owner)\b/i.test(roleStr)) return true
  const emp = q.get<{ designation?: string; department_id?: number }>(
    `SELECT e.designation, d.code AS dept_code, d.name AS dept_name
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
      WHERE e.user_id = ? AND e.deleted_at IS NULL
      LIMIT 1`,
    u.id,
  ) as any
  if (!emp) return false
  const empStr = `${emp.designation || ''} ${emp.dept_code || ''} ${emp.dept_name || ''}`.toLowerCase()
  return /\b(it|digital|marketing|social|media|editor)\b/i.test(empStr)
}

function editorUserIds(excludeUserId?: number): number[] {
  const users = q.all<any>(
    `SELECT u.id, u.email, u.name, r.name AS role_name
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
      WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL`,
  )
  return users
    .filter(u => u.id !== excludeUserId && isSocialMediaEditor(u))
    .map(u => Number(u.id))
}

function serializeSubmission(r: any) {
  return {
    id: Number(r.id),
    refNo: String(r.ref_no || `SM-${r.id}`),
    userId: Number(r.user_id),
    authorName: String(r.author_name || 'SWK Staff'),
    title: String(r.title || ''),
    contentType: String(r.content_type || 'Video / Reel'),
    caption: String(r.caption || ''),
    briefNotes: String(r.brief_notes || ''),
    targetPlatforms: safeJsonParse<SocialPlatformId[]>(r.target_platforms_json, []),
    rawFiles: safeJsonParse<StoredFile[]>(r.raw_files_json, []),
    status: String(r.status || 'Submitted for Editing'),
    editorUserId: r.editor_user_id ? Number(r.editor_user_id) : null,
    editorName: String(r.editor_name || ''),
    editedFiles: safeJsonParse<StoredFile[]>(r.edited_files_json, []),
    editedCaption: String(r.edited_caption || ''),
    editedHashtags: String(r.edited_hashtags || ''),
    editorNotes: String(r.editor_notes || ''),
    editedAt: r.edited_at ? String(r.edited_at) : null,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  }
}

function serializeDailyUpdate(r: any) {
  const platforms = safeJsonParse<Record<string, PlatformState>>(r.platforms_json, {})
  const normalizedPlatforms: Record<SocialPlatformId, PlatformState> = {} as any
  for (const p of SOCIAL_PLATFORM_KEYS) {
    const existing = platforms[p]
    normalizedPlatforms[p] = existing
      ? {
          status: existing.status === 'posted' || existing.status === 'scheduled' ? existing.status : 'pending',
          postUrl: existing.postUrl || '',
          updatedBy: existing.updatedBy || '',
          updatedAt: existing.updatedAt || '',
        }
      : { status: 'pending', postUrl: '', updatedBy: '', updatedAt: '' }
  }
  const postedCount = SOCIAL_PLATFORM_KEYS.filter(k => normalizedPlatforms[k].status === 'posted').length
  return {
    id: Number(r.id),
    updateDate: String(r.update_date || ''),
    submissionId: r.submission_id ? Number(r.submission_id) : null,
    createdBy: Number(r.created_by),
    authorName: String(r.author_name || 'SWK Team'),
    title: String(r.title || ''),
    caption: String(r.caption || ''),
    hashtags: String(r.hashtags || ''),
    shareLink: String(r.share_link || ''),
    files: safeJsonParse<StoredFile[]>(r.files_json, []),
    platforms: normalizedPlatforms,
    postedCount,
    totalPlatforms: SOCIAL_PLATFORM_KEYS.length,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  }
}

export default async function (app: FastifyInstance) {
  app.get('/api/social-media/overview', async (req) => {
    const u = ensureStaff(req)
    const query = req.query as Record<string, string | undefined>
    const today = dubaiToday()
    const targetDate = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : today
    const editor = isSocialMediaEditor(u)

    const subRows = editor
      ? q.all<any>(`SELECT * FROM social_media_submissions WHERE deleted_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT 100`)
      : q.all<any>(
          `SELECT * FROM social_media_submissions
            WHERE deleted_at IS NULL
              AND (user_id = ? OR status IN ('Edited & Returned', 'Shared to Daily Feed'))
            ORDER BY updated_at DESC, id DESC
            LIMIT 100`,
          u.id,
        )

    const updateRows = q.all<any>(
      `SELECT * FROM social_media_daily_updates WHERE deleted_at IS NULL ORDER BY update_date DESC, id DESC LIMIT 60`,
    )

    const submissions = subRows.map(serializeSubmission)
    const dailyUpdates = updateRows.map(serializeDailyUpdate)
    const todaysUpdates = dailyUpdates.filter(d => d.updateDate === targetDate)

    const dailyPlatformSummary = SOCIAL_PLATFORMS_META.map(pm => {
      let postedToday = 0
      let scheduledToday = 0
      let lastUpdatedAt = ''
      let lastUpdatedBy = ''
      let postUrl = ''
      for (const upd of todaysUpdates) {
        const st = upd.platforms[pm.key]
        if (st?.status === 'posted') {
          postedToday++
          if (!lastUpdatedAt || (st.updatedAt && st.updatedAt > lastUpdatedAt)) {
            lastUpdatedAt = st.updatedAt || upd.updatedAt
            lastUpdatedBy = st.updatedBy || upd.authorName
            postUrl = st.postUrl || ''
          }
        } else if (st?.status === 'scheduled') {
          scheduledToday++
        }
      }
      return {
        platform: pm.key,
        label: pm.label,
        shortLabel: pm.shortLabel,
        color: pm.color,
        postedToday,
        scheduledToday,
        totalToday: todaysUpdates.length,
        lastUpdatedAt: lastUpdatedAt || null,
        lastUpdatedBy: lastUpdatedBy || null,
        postUrl: postUrl || null,
      }
    })

    return {
      todayDubai: today,
      date: targetDate,
      isEditor: editor,
      platforms: SOCIAL_PLATFORMS_META,
      contentTypes: CONTENT_TYPES,
      dailyPlatformSummary,
      submissions,
      dailyUpdates,
      counts: {
        pendingEdit: submissions.filter(s => s.status === 'Submitted for Editing' || s.status === 'Revision Requested').length,
        inEditing: submissions.filter(s => s.status === 'In Editing').length,
        editedReturned: submissions.filter(s => s.status === 'Edited & Returned').length,
        todayUpdatesCount: todaysUpdates.length,
        platformsPostedToday: dailyPlatformSummary.filter(p => p.postedToday > 0).length,
        totalPlatforms: SOCIAL_PLATFORMS_META.length,
      },
    }
  })

  /** Upload raw or edited videos, photos, reels, graphics, or briefs for Social Media Studio. */
  app.post('/api/social-media/upload', async (req) => {
    const u = ensureStaff(req)
    const parts = (req as any).parts?.()
    if (!parts) throw bad('Multipart upload required')
    const uploaded: StoredFile[] = []
    fs.mkdirSync(dirs.uploads, { recursive: true })

    for await (const part of parts) {
      if (part.type !== 'file') continue
      const safeName =
        String(part.filename || 'media')
          .replace(/[^\w.\-() ]+/g, '_')
          .replace(/^\.+/, '')
          .slice(0, 140) || 'media'
      const ext = path.extname(safeName).slice(1).toLowerCase()
      if (ext && BLOCKED_UPLOAD_EXTS.has(ext)) {
        part.file.resume()
        throw bad(`File extension ".${ext}" is not allowed`)
      }
      const buf = await part.toBuffer()
      const maxBytes = Math.max(10, config.maxUploadMb) * 1024 * 1024
      if (buf.length > maxBytes) {
        throw bad(`File "${safeName}" exceeds the ${Math.max(10, config.maxUploadMb)} MB upload limit`)
      }
      const storedName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}-${safeName}`
      const fullPath = path.join(dirs.uploads, storedName)
      fs.writeFileSync(fullPath, buf)
      try {
        verifyFileMagicBytes(fullPath, ext)
      } catch (err) {
        fs.rmSync(fullPath, { force: true })
        throw err
      }
      const rawMime = String(part.mimetype || '').trim()
      const mime = rawMime && rawMime !== 'application/octet-stream' ? rawMime : INLINE_MEDIA_MIMES[ext] || 'application/octet-stream'
      const finalStored = await persistUpload(storedName, mime)
      const now = nowIso()
      const id = q.insert(
        `INSERT INTO attachments (file_name, category, link_entity, link_id, link_label, size, mime, stored_name, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        safeName,
        'Social Media',
        'social_media',
        0,
        'social_media',
        buf.length,
        mime,
        finalStored,
        u.id,
        now,
        now,
      )
      uploaded.push({
        id: String(id),
        name: safeName,
        mime,
        size: buf.length,
        url: `/api/social-media/files/${id}`,
      })
    }

    if (!uploaded.length) throw bad('Attach at least one video, photo, or content file')
    return { ok: true, files: uploaded }
  })

  /** Stream or download original raw / edited social media files for authenticated SWK staff. */
  app.get('/api/social-media/files/:id', async (req, reply) => {
    ensureStaff(req)
    const id = idOf((req.params as any).id)
    const f = q.get<any>(`SELECT * FROM attachments WHERE id = ? AND link_entity = 'social_media' AND deleted_at IS NULL`, id)
    if (!f) throw notFound('Social media file not found')
    return sendStoredAttachment(f, req, reply, { forceDownload: (req.query as any)?.download === '1' })
  })

  /** Staff submits raw video / photos / content for Admin / IT editing. */
  app.post('/api/social-media/submissions', async (req) => {
    const u = ensureStaff(req)
    const b = z
      .object({
        title: z.string().trim().min(2).max(200),
        contentType: z.string().trim().max(60).optional().default('Video / Reel'),
        caption: z.string().trim().max(4000).optional().default(''),
        briefNotes: z.string().trim().max(4000).optional().default(''),
        targetPlatforms: z.array(PLATFORM_ENUM).optional().default(['instagram', 'facebook', 'whatsapp']),
        rawFiles: z.array(FILE_SCHEMA).max(12).optional().default([]),
      })
      .parse(req.body || {})

    if (!b.rawFiles.length && !b.caption && !b.briefNotes) {
      throw bad('Upload at least one video/photo/file or write your content script/caption.')
    }

    const now = nowIso()
    const seq = (q.val<number>(`SELECT COUNT(*) FROM social_media_submissions`) ?? 0) + 1
    const refNo = `SM-${dubaiToday().slice(2, 4)}${String(seq).padStart(4, '0')}`
    const id = q.insert(
      `INSERT INTO social_media_submissions
        (ref_no, user_id, author_name, title, content_type, caption, brief_notes, target_platforms_json, raw_files_json, status, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      refNo,
      u.id,
      u.name || u.email || 'SWK Staff',
      b.title,
      b.contentType,
      b.caption,
      b.briefNotes,
      JSON.stringify(b.targetPlatforms),
      JSON.stringify(b.rawFiles),
      'Submitted for Editing',
      now,
      now,
    )

    const row = q.get<any>(`SELECT * FROM social_media_submissions WHERE id = ?`, id)
    const editors = editorUserIds(u.id)
    for (const eid of editors) {
      notify(
        eid,
        `New Social Media content for editing: ${b.title}`,
        `${u.name || 'Staff'} uploaded ${b.contentType}${b.rawFiles.length ? ` (${b.rawFiles.length} file${b.rawFiles.length > 1 ? 's' : ''})` : ''} (${refNo}).`,
        '/social-media',
        'task',
        `sm-sub-${id}-${eid}`,
      )
      void dispatchPushToUser(eid, {
        title: `Social Media Edit Request (${refNo})`,
        body: `${u.name || 'Staff'}: ${b.title}`,
        url: '/social-media',
        tag: `swk-sm-sub-${id}`,
        channel: 'swk_ops_alerts',
      }).catch(() => {})
    }

    return { ok: true, submission: serializeSubmission(row) }
  })

  /** Admin / IT Editor updates status and sends back edited video / graphics / caption. */
  app.patch('/api/social-media/submissions/:id/edit', async (req) => {
    const u = ensureStaff(req)
    if (!isSocialMediaEditor(u)) {
      throw forbidden('Only Admin, IT / Digital Operations, Manager, or Owner can send back edited content.')
    }
    const id = idOf((req.params as any).id)
    const existing = q.get<any>(`SELECT * FROM social_media_submissions WHERE id = ? AND deleted_at IS NULL`, id)
    if (!existing) throw notFound('Submission not found')

    const b = z
      .object({
        status: z.enum(SUBMISSION_STATUSES).optional(),
        editedFiles: z.array(FILE_SCHEMA).max(12).optional(),
        editedCaption: z.string().trim().max(4000).optional(),
        editedHashtags: z.string().trim().max(1000).optional(),
        editorNotes: z.string().trim().max(4000).optional(),
        publishToDailyFeed: z.boolean().optional().default(false),
        shareLink: z.string().trim().max(500).optional().default(''),
      })
      .parse(req.body || {})

    const now = nowIso()
    const nextEditedFiles = b.editedFiles !== undefined ? b.editedFiles : safeJsonParse<StoredFile[]>(existing.edited_files_json, [])
    const nextCaption = b.editedCaption !== undefined ? b.editedCaption : String(existing.edited_caption || existing.caption || '')
    const nextHashtags = b.editedHashtags !== undefined ? b.editedHashtags : String(existing.edited_hashtags || '')
    const nextNotes = b.editorNotes !== undefined ? b.editorNotes : String(existing.editor_notes || '')
    const nextStatus = b.publishToDailyFeed
      ? 'Shared to Daily Feed'
      : b.status || (nextEditedFiles.length > 0 ? 'Edited & Returned' : 'In Editing')

    q.run(
      `UPDATE social_media_submissions
          SET status = ?,
              editor_user_id = ?,
              editor_name = ?,
              edited_files_json = ?,
              edited_caption = ?,
              edited_hashtags = ?,
              editor_notes = ?,
              edited_at = ?,
              updated_at = ?
        WHERE id = ?`,
      nextStatus,
      u.id,
      u.name || u.email || 'Admin / IT',
      JSON.stringify(nextEditedFiles),
      nextCaption,
      nextHashtags,
      nextNotes,
      nextStatus === 'Edited & Returned' || nextStatus === 'Shared to Daily Feed' ? now : existing.edited_at,
      now,
      id,
    )

    let createdUpdate: any = null
    if (b.publishToDailyFeed) {
      const filesForFeed = nextEditedFiles.length ? nextEditedFiles : safeJsonParse<StoredFile[]>(existing.raw_files_json, [])
      const targetPlats = safeJsonParse<SocialPlatformId[]>(existing.target_platforms_json, [])
      const initialMap: Record<string, PlatformState> = {}
      for (const pk of SOCIAL_PLATFORM_KEYS) {
        initialMap[pk] = {
          status: targetPlats.includes(pk) ? 'scheduled' : 'pending',
          postUrl: '',
          updatedBy: u.name || 'Admin / IT',
          updatedAt: now,
        }
      }
      const updId = q.insert(
        `INSERT INTO social_media_daily_updates
          (update_date, submission_id, created_by, author_name, title, caption, hashtags, share_link, files_json, platforms_json, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        dubaiToday(),
        id,
        u.id,
        u.name || existing.author_name || 'SWK Media Team',
        existing.title,
        nextCaption,
        nextHashtags,
        b.shareLink || '',
        JSON.stringify(filesForFeed),
        JSON.stringify(initialMap),
        now,
        now,
      )
      const updRow = q.get<any>(`SELECT * FROM social_media_daily_updates WHERE id = ?`, updId)
      createdUpdate = serializeDailyUpdate(updRow)
    }

    if (Number(existing.user_id) !== Number(u.id)) {
      const notifTitle =
        nextStatus === 'Edited & Returned' || nextStatus === 'Shared to Daily Feed'
          ? `Edited content ready: ${existing.title}`
          : `Social Media status updated (${nextStatus}): ${existing.title}`
      notify(
        Number(existing.user_id),
        notifTitle,
        `${u.name || 'Admin / IT'} updated ${existing.ref_no}${nextNotes ? ` — ${nextNotes.slice(0, 140)}` : ''}.`,
        '/social-media',
        'info',
        `sm-edit-${id}-${now.slice(0, 16)}`,
      )
      void dispatchPushToUser(Number(existing.user_id), {
        title: notifTitle,
        body: nextNotes || 'Open Social Media Studio to view and share your edited content.',
        url: '/social-media',
        tag: `swk-sm-edit-${id}`,
        channel: 'swk_ops_alerts',
      }).catch(() => {})
    }

    const updated = q.get<any>(`SELECT * FROM social_media_submissions WHERE id = ?`, id)
    return {
      ok: true,
      submission: serializeSubmission(updated),
      dailyUpdate: createdUpdate,
    }
  })

  app.delete('/api/social-media/submissions/:id', async (req) => {
    const u = ensureStaff(req)
    const id = idOf((req.params as any).id)
    const existing = q.get<any>(`SELECT * FROM social_media_submissions WHERE id = ? AND deleted_at IS NULL`, id)
    if (!existing) throw notFound('Submission not found')
    if (Number(existing.user_id) !== Number(u.id) && !isSocialMediaEditor(u)) {
      throw forbidden('Only the author or Admin / IT can remove this submission.')
    }
    q.run(`UPDATE social_media_submissions SET deleted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), id)
    return { ok: true }
  })

  /** Share new content directly into the Daily Social Updates feed (or promote an edited submission). */
  app.post('/api/social-media/daily-updates', async (req) => {
    const u = ensureStaff(req)
    const b = z
      .object({
        submissionId: z.coerce.number().int().positive().optional(),
        updateDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        title: z.string().trim().min(2).max(200).optional(),
        caption: z.string().trim().max(4000).optional(),
        hashtags: z.string().trim().max(1000).optional().default(''),
        shareLink: z.string().trim().max(500).optional().default(''),
        files: z.array(FILE_SCHEMA).max(12).optional(),
        postedPlatforms: z.array(PLATFORM_ENUM).optional().default([]),
        scheduledPlatforms: z.array(PLATFORM_ENUM).optional().default([]),
      })
      .parse(req.body || {})

    const now = nowIso()
    let sub: any = null
    if (b.submissionId) {
      sub = q.get<any>(`SELECT * FROM social_media_submissions WHERE id = ? AND deleted_at IS NULL`, b.submissionId)
      if (!sub) throw notFound('Linked submission not found')
    }

    const title = b.title || (sub ? String(sub.title) : '')
    if (title.length < 2) throw bad('Enter a title for the daily social update.')
    const subEditedFiles = sub ? safeJsonParse<StoredFile[]>(sub.edited_files_json, []) : []
    const subRawFiles = sub ? safeJsonParse<StoredFile[]>(sub.raw_files_json, []) : []
    const files = b.files?.length ? b.files : subEditedFiles.length ? subEditedFiles : subRawFiles
    const caption = b.caption !== undefined ? b.caption : sub ? String(sub.edited_caption || sub.caption || '') : ''
    const hashtags = b.hashtags || (sub ? String(sub.edited_hashtags || '') : '')

    const postedSet = new Set(b.postedPlatforms)
    const scheduledSet = new Set(b.scheduledPlatforms)
    const platformsMap: Record<string, PlatformState> = {}
    for (const pk of SOCIAL_PLATFORM_KEYS) {
      platformsMap[pk] = {
        status: postedSet.has(pk) ? 'posted' : scheduledSet.has(pk) ? 'scheduled' : 'pending',
        postUrl: '',
        updatedBy: postedSet.has(pk) || scheduledSet.has(pk) ? u.name || u.email || 'SWK Team' : '',
        updatedAt: postedSet.has(pk) || scheduledSet.has(pk) ? now : '',
      }
    }

    const updId = q.insert(
      `INSERT INTO social_media_daily_updates
        (update_date, submission_id, created_by, author_name, title, caption, hashtags, share_link, files_json, platforms_json, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      b.updateDate || dubaiToday(),
      sub ? sub.id : null,
      u.id,
      u.name || u.email || 'SWK Team',
      title,
      caption,
      hashtags,
      b.shareLink || '',
      JSON.stringify(files),
      JSON.stringify(platformsMap),
      now,
      now,
    )

    if (sub) {
      q.run(`UPDATE social_media_submissions SET status = 'Shared to Daily Feed', updated_at = ? WHERE id = ?`, now, sub.id)
    }

    const row = q.get<any>(`SELECT * FROM social_media_daily_updates WHERE id = ?`, updId)
    return { ok: true, dailyUpdate: serializeDailyUpdate(row) }
  })

  /** Update a single platform's daily update status (Pending / Scheduled / Posted + optional live URL). */
  app.patch('/api/social-media/daily-updates/:id/platform', async (req) => {
    const u = ensureStaff(req)
    const id = idOf((req.params as any).id)
    const existing = q.get<any>(`SELECT * FROM social_media_daily_updates WHERE id = ? AND deleted_at IS NULL`, id)
    if (!existing) throw notFound('Daily update not found')

    const b = z
      .object({
        platform: PLATFORM_ENUM,
        status: z.enum(['pending', 'scheduled', 'posted']),
        postUrl: z.string().trim().max(500).optional(),
      })
      .parse(req.body || {})

    const now = nowIso()
    const current = safeJsonParse<Record<string, PlatformState>>(existing.platforms_json, {})
    current[b.platform] = {
      status: b.status,
      postUrl: b.postUrl !== undefined ? b.postUrl : current[b.platform]?.postUrl || '',
      updatedBy: u.name || u.email || 'SWK Team',
      updatedAt: now,
    }

    q.run(
      `UPDATE social_media_daily_updates SET platforms_json = ?, updated_at = ? WHERE id = ?`,
      JSON.stringify(current),
      now,
      id,
    )

    const updated = q.get<any>(`SELECT * FROM social_media_daily_updates WHERE id = ?`, id)
    return { ok: true, dailyUpdate: serializeDailyUpdate(updated) }
  })

  app.delete('/api/social-media/daily-updates/:id', async (req) => {
    const u = ensureStaff(req)
    const id = idOf((req.params as any).id)
    const existing = q.get<any>(`SELECT * FROM social_media_daily_updates WHERE id = ? AND deleted_at IS NULL`, id)
    if (!existing) throw notFound('Daily update not found')
    if (Number(existing.created_by) !== Number(u.id) && !isSocialMediaEditor(u)) {
      throw forbidden('Only the author or Admin / IT can delete this daily update.')
    }
    q.run(`UPDATE social_media_daily_updates SET deleted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), id)
    return { ok: true }
  })
}
