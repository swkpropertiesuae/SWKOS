import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Readable } from 'node:stream'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { q, tx } from '../db'
import { dirs } from '../config'
import { openStored, persistUpload, removeStored, uploadCloud } from '../integrations/storage'
import { bad, forbidden, notFound, nowIso, nowLocal } from '../util'
import { notify } from '../notify'
import { canAccessCrmVault, canOpenEmployeeRecords, hardcodedAccountFor, SWK_STAFF_ACCOUNTS } from '../staff-access'
import type { SessionUser } from '../engine'
import { ddmmyyyy, showDates } from '../../shared/dates'

const execFileAsync = promisify(execFile)

function safeParsePages(raw: string | null | undefined): string[] {
  try {
    const v = JSON.parse(raw || '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : []
  } catch {
    return []
  }
}

function resolveContainedUpload(relPath: string, mustExist = true): { rootReal: string; full: string } {
  if (!relPath || relPath.includes('\0')) throw bad('Invalid upload path')
  fs.mkdirSync(dirs.uploads, { recursive: true })
  const rootReal = fs.realpathSync(dirs.uploads)
  const rootPrefix = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep
  const resolved = path.resolve(rootReal, relPath)
  if (!resolved.startsWith(rootPrefix)) throw bad('Invalid upload path')
  if (mustExist) {
    if (!fs.existsSync(resolved)) throw bad('Uploaded file not found')
    const real = fs.realpathSync(resolved)
    if (!real.startsWith(rootPrefix)) throw bad('Invalid upload path')
    return { rootReal, full: real }
  }
  return { rootReal, full: resolved }
}

/**
 * Controlled handover of lead data and staff documents (chain of custody):
 *   1. Admin Custody   – leads imported (CRM Vault → Import) and documents uploaded by the Admin; only Owner and Admin see them.
 *   2. With Manager    – Owner/Admin release a desk (or everything) to the Operations Manager.
 *   3. Staff           – the Manager dispatches leads with a masking policy (CRM Vault assign) and
 *                        releases each personal document to its named staff member.
 * Calling booklets carry client phone numbers, so the OS does not keep them (Owner's order, December 2026).
 */
export const DOC_KINDS = ['Personal Playbook', 'Field Guide', 'Roster Index', 'Other'] as const
export interface HandoverDocMeta {
  title: string
  kind: (typeof DOC_KINDS)[number]
  staff_email: string | null
}

function staffEmail(name: string): string | null {
  const first = name.toLowerCase().replace(/^(?:muhammad|mohammad)\s+/, '').split(/[\s_]+/)[0]
  return SWK_STAFF_ACCOUNTS.find(a => a.email.split('@')[0] === first)?.email ?? null
}

/** Recognises SWK file names (SWK_Playbook_<Name>_..., SWK_<Name>.pdf …). */
export function guessDocMeta(name: string): HandoverDocMeta | null {
  let m: RegExpMatchArray | null
  if ((m = name.match(/^SWK_Playbook_(Muhammad_)?([A-Za-z]+)_(.+)\.pdf$/i))) return { title: `Personal Playbook – ${m[2]}: ${m[3].replace(/_/g, ' ')}`, kind: 'Personal Playbook', staff_email: staffEmail(m[2]) }
  if ((m = name.match(/^SWK_([A-Za-z]+)\.pdf$/i))) return { title: `Field Guide – ${m[1]}`, kind: 'Field Guide', staff_email: staffEmail(m[1]) }
  if (/^00_SWK_7_Desks_.*Master_Roster_Index\.xlsx$/i.test(name)) return { title: '7 Desks Master Roster Index', kind: 'Roster Index', staff_email: null }
  return null
}

export const HANDOVER_DATASET = 'ejari_dialer_2026'

export const isTopCustodian = (u: SessionUser | null | undefined) => canOpenEmployeeRecords(u as any)
/** Rows in Admin Custody are hidden from everyone except Owner and Admin. */
export const custodyFilter = (u: SessionUser, alias = 'p') => {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(alias)) throw bad('Invalid query alias')
  return isTopCustodian(u) ? '' : ` AND (${alias}.custody IS NULL OR ${alias}.custody <> 'admin')`
}


const audit = (u: SessionUser, action: string, label: string, changes: unknown) =>
  q.run(`INSERT INTO audit_log(at, user_id, user_name, entity, record_id, record_label, action, changes) VALUES (?,?,?,?,?,?,?,?)`, nowIso(), u.id, u.name, 'custody_handover', null, label, action, JSON.stringify(changes))

const managerUserId = () => q.val<number>(`SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'Manager' AND u.active = 1 AND u.deleted_at IS NULL AND u.party_id IS NULL ORDER BY u.id LIMIT 1`)

export function handoverOverview(u: SessionUser) {
  if (!canAccessCrmVault(u)) throw forbidden('Restricted to Owner, Admin and the Operations Manager.')
  const desks = q.all<any>(
    `SELECT COALESCE(p.suggested_agent, 'Unassigned') AS desk,
       SUM(CASE WHEN p.custody = 'admin' THEN 1 ELSE 0 END) AS admin_custody,
       SUM(CASE WHEN COALESCE(p.custody, 'manager') <> 'admin' AND p.assigned_user_id IS NULL THEN 1 ELSE 0 END) AS with_manager,
       SUM(CASE WHEN p.assigned_user_id IS NOT NULL THEN 1 ELSE 0 END) AS dispatched,
       COUNT(*) AS total
     FROM crm_vault_properties p WHERE p.source_dataset = ?${custodyFilter(u)}
     GROUP BY COALESCE(p.suggested_agent, 'Unassigned') ORDER BY desk`, HANDOVER_DATASET)
  const docs = q.all<any>(
    `SELECT d.id, d.title, d.kind, d.staff_email, d.contains_contacts, d.size, d.stage, d.manager_released_at, d.staff_released_at, u.name AS recipient_name
     FROM custody_documents d LEFT JOIN users u ON u.id = d.recipient_user_id
     ${isTopCustodian(u) ? '' : `WHERE d.stage <> 'Admin Custody'`} ORDER BY d.staff_email, d.kind`)
  const top = isTopCustodian(u)
  return {
    can_release_to_manager: top,
    desks: desks.map(d => ({ ...d, email: top ? staffEmail(String(d.desk)) : null })),
    recipients: top ? SWK_STAFF_ACCOUNTS.filter(a => a.roleName !== 'Owner' && a.roleName !== 'Admin').map(a => ({ email: a.email, name: a.name })) : [],
    docs,
  }
}

/** Owner/Admin: hand a desk (staff_email) or the whole handover to the Operations Manager. */
export function releaseToManager(u: SessionUser, staffEmail?: string | null) {
  if (!isTopCustodian(u)) throw forbidden('Only the Owner or the Admin can release a handover to the Operations Manager.')
  const resolvedStaff = staffEmail ? hardcodedAccountFor(staffEmail) : undefined
  const staffEmails = staffEmail
    ? Array.from(new Set([staffEmail.toLowerCase(), ...(resolvedStaff ? [resolvedStaff.email.toLowerCase(), ...resolvedStaff.aliases.map(a => a.toLowerCase())] : [])]))
    : []
  const local = resolvedStaff ? resolvedStaff.email.split('@')[0].toLowerCase() : (staffEmail ? staffEmail.split('@')[0].toLowerCase() : null)
  const now = nowIso()
  let leads = 0, docs = 0
  tx(() => {
    leads = q.run(`UPDATE crm_vault_properties SET custody = 'manager', updated_at = ? WHERE source_dataset = ? AND custody = 'admin'${local ? ` AND lower(suggested_agent) = ?` : ''}`, now, HANDOVER_DATASET, ...(local ? [local] : [])).changes
    const docFilter = staffEmails.length ? ` AND lower(staff_email) IN (${staffEmails.map(() => '?').join(',')})` : ''
    docs = q.run(`UPDATE custody_documents SET stage = 'With Manager', manager_released_at = ?, manager_released_by = ?, updated_at = ? WHERE stage = 'Admin Custody'${docFilter}`, now, u.id, now, ...staffEmails).changes
  })
  if (!leads && !docs) throw bad('Nothing left in Admin Custody for this selection.')
  audit(u, 'release-to-manager', `Released ${leads} leads and ${docs} documents to the Operations Manager${staffEmail ? ` (desk ${staffEmail})` : ''}`, { staffEmail, leads, docs })
  notify(managerUserId(), 'Handover released to you', `${u.name} released ${leads} leads and ${docs} documents${staffEmail ? ` for ${staffEmail}` : ''}. Set the masking policy and dispatch them to staff.`, '/crm-vault?tab=custody', 'approval')
  return { ok: true, leads, docs }
}

/** Manager (or Owner/Admin): give a personal document to its staff member. Contact-bearing files stay with management. */
export function releaseDocToStaff(u: SessionUser, docId: number) {
  if (!canAccessCrmVault(u)) throw forbidden('Restricted to Owner, Admin and the Operations Manager.')
  const d = q.get<any>(`SELECT * FROM custody_documents WHERE id = ?`, docId)
  if (!d) throw notFound('Document not found')
  if (d.contains_contacts) throw bad('This file contains client phone numbers and cannot be given to staff. Dispatch its leads through the CRM Vault, where numbers stay masked.')
  if (d.stage !== 'With Manager') throw bad(d.stage === 'Admin Custody' ? 'The Admin has not released this document to the Operations Manager yet.' : 'This document is already with the staff member.')
  const target = q.get<{ id: number; name: string }>(`SELECT id, name FROM users WHERE lower(email) = ? AND active = 1 AND deleted_at IS NULL`, String(d.staff_email || '').toLowerCase())
  if (!target) throw bad('This document has no active staff recipient.')
  const now = nowIso()
  q.run(`UPDATE custody_documents SET stage = 'Released to Staff', recipient_user_id = ?, staff_released_at = ?, staff_released_by = ?, updated_at = ? WHERE id = ?`, target.id, now, u.id, now, docId)
  audit(u, 'release-to-staff', `${d.title} released to ${target.name}`, { docId, to: target.id })
  notify(target.id, 'New document from management', `${d.title} is now available under My Assigned Deals → My documents.`, '/my-deals', 'info')
  return { ok: true }
}

/** Owner/Admin: pull a document back into Admin Custody from any stage. */
export function recallDoc(u: SessionUser, docId: number) {
  if (!isTopCustodian(u)) throw forbidden('Only the Owner or the Admin can recall a document.')
  const r = q.run(`UPDATE custody_documents SET stage = 'Admin Custody', recipient_user_id = NULL, manager_released_at = NULL, manager_released_by = NULL, staff_released_at = NULL, staff_released_by = NULL, updated_at = ? WHERE id = ?`, nowIso(), docId)
  if (!r.changes) throw notFound('Document not found')
  audit(u, 'recall', `Document ${docId} recalled to Admin Custody`, { docId })
  return { ok: true }
}

export function myDocs(u: SessionUser) {
  // size is omitted: staff only see the reading copy
  return q.all(`SELECT id, title, kind, staff_released_at FROM custody_documents WHERE recipient_user_id = ? AND stage = 'Released to Staff' AND contains_contacts = 0 ORDER BY kind, title`, u.id)
}

/** Owner/Admin: store an uploaded document in Admin Custody (the cloud when one is chosen). Re-uploading a name replaces it and returns it to Admin Custody. */
export async function addDoc(u: SessionUser, file: { name: string; stored: string; mime: string }, fallback: Partial<HandoverDocMeta>) {
  const created: string[] = []
  let pagesDir = ''
  let rootPrefix = ''
  try {
    if (!isTopCustodian(u)) throw forbidden('Only the Owner or the Admin can upload handover documents.')
    const { rootReal, full } = resolveContainedUpload(file.stored, true)
    rootPrefix = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep
    created.push(file.stored)
    // Cloudflare Containers wipe the local disk on restart: there, files must go to a cloud.
    if (process.env.REQUIRE_DATABASE_URL === 'true' && !uploadCloud()) throw bad('Choose the AWS bucket or Cloudflare R2 under Settings → Storage before uploading documents. This server\'s disk is wiped on every restart.')
    const lowerName = file.name.toLowerCase()
    const pdf = lowerName.endsWith('.pdf')
    const xlsx = lowerName.endsWith('.xlsx')
    if (!pdf && !xlsx) throw bad(`${file.name}: only PDF and Excel (.xlsx) files are supported.`)
    // Dialer workbooks are not stored: their leads are already in the CRM Vault.
    if (/_Dialer_(Workbook|Master)\./i.test(file.name)) throw bad(`${file.name}: dialer workbooks are not stored. Their leads are already in the CRM Vault.`)
    if (/Calling_Booklet\./i.test(file.name)) throw bad(`${file.name}: calling booklets hold client phone numbers, and the OS no longer keeps them.`)
    const fileBuf = fs.readFileSync(full)
    const head = fileBuf.subarray(0, 4).toString('latin1')
    if (pdf ? head !== '%PDF' : !head.startsWith('PK')) throw bad(`${file.name} is not a valid ${pdf ? 'PDF' : 'Excel'} file.`)
    const meta = guessDocMeta(file.name) ?? (fallback.kind ? { title: fallback.title || file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '), kind: fallback.kind, staff_email: fallback.staff_email || null } : null)
    if (!meta) throw bad(`${file.name}: file name not recognised. Choose the document type and staff member, then upload it again.`)
    const size = fileBuf.length
    const sha256 = crypto.createHash('sha256').update(fileBuf).digest('hex')
    const pageNames: string[] = []
    if (pdf) {
      // Staff see these page images, exactly as issued; the PDF itself stays with management.
      const rel = path.join(path.dirname(file.stored), crypto.randomBytes(8).toString('hex'))
      const resolvedPages = resolveContainedUpload(rel, false).full
      fs.mkdirSync(resolvedPages, { recursive: true })
      pagesDir = fs.realpathSync(resolvedPages)
      if (!pagesDir.startsWith(rootPrefix)) throw bad('Invalid page output directory')
      await execFileAsync(
        'pdftoppm',
        ['-r', '100', '-f', '1', '-l', '200', '-jpeg', '-jpegopt', 'quality=75', '--', full, path.join(pagesDir, 'p')],
        { timeout: 120_000 },
      )
      for (const n of fs.readdirSync(pagesDir).sort()) {
        const kept = await persistUpload(path.join(rel, n), 'image/jpeg')
        created.push(kept)
        pageNames.push(kept)
      }
      if (uploadCloud()) fs.rmSync(pagesDir, { recursive: true, force: true }) // pages now live in the cloud
    }
    const stored = await persistUpload(file.stored, file.mime)
    created[0] = stored
    const old = q.get<any>(`SELECT id, stored_name, page_names FROM custody_documents WHERE name = ?`, file.name)
    const now = nowIso()
    if (old) q.run(`UPDATE custody_documents SET title = ?, kind = ?, staff_email = ?, mime = ?, size = ?, sha256 = ?, stored_name = ?, page_names = ?, stage = 'Admin Custody', recipient_user_id = NULL, manager_released_at = NULL, manager_released_by = NULL, staff_released_at = NULL, staff_released_by = NULL, updated_at = ? WHERE id = ?`, meta.title, meta.kind, meta.staff_email, file.mime, size, sha256, stored, JSON.stringify(pageNames), now, old.id)
    else q.run(`INSERT INTO custody_documents(name, title, kind, staff_email, mime, size, sha256, bundle_offset, stored_name, page_names, stage, created_at, updated_at) VALUES (?,?,?,?,?,?,?,0,?,?,'Admin Custody',?,?)`, file.name, meta.title, meta.kind, meta.staff_email, file.mime, size, sha256, stored, JSON.stringify(pageNames), now, now)
    if (old) await removeDocFiles(old)
    audit(u, 'upload', meta.title, { name: file.name, pages: pageNames.length })
    return { name: file.name, title: meta.title, kind: meta.kind, staff_email: meta.staff_email, pages: pageNames.length, replaced: !!old }
  } catch (e) {
    await Promise.all(created.map(n => removeStored(n)))
    if (pagesDir && rootPrefix && pagesDir.startsWith(rootPrefix)) fs.rmSync(pagesDir, { recursive: true, force: true })
    throw e
  }
}

async function removeDocFiles(d: { stored_name?: string | null; page_names?: string | null }) {
  const names = [d.stored_name, ...safeParsePages(d.page_names)].filter(Boolean) as string[]
  await Promise.all(names.map(n => removeStored(n)))
}

/** Calling booklets hold client phone numbers: any that are still stored go, with their files. Runs at every start, so an old backup cannot bring them back. */
export async function deleteCallingBooklets(): Promise<number> {
  const old = q.all<any>(`SELECT id, title, stored_name, page_names FROM custody_documents WHERE contains_contacts = 1 OR kind = 'Calling Booklet'`)
  for (const d of old) { await removeDocFiles(d); q.run(`DELETE FROM custody_documents WHERE id = ?`, d.id) }
  return old.length
}

/** Owner/Admin: delete a document and its stored files. */
export async function deleteDoc(u: SessionUser, docId: number) {
  if (!isTopCustodian(u)) throw forbidden('Only the Owner or the Admin can delete a handover document.')
  const d = q.get<any>(`SELECT * FROM custody_documents WHERE id = ?`, docId)
  if (!d) throw notFound('Document not found')
  q.run(`DELETE FROM custody_documents WHERE id = ?`, docId)
  await removeDocFiles(d)
  audit(u, 'delete', d.title, { docId })
  return { ok: true }
}

/** Returns the original file only to management, at its current custody stage. */
export async function openDoc(u: SessionUser, docId: number): Promise<{ name: string; mime: string; body: Readable }> {
  const d = q.get<any>(`SELECT * FROM custody_documents WHERE id = ?`, docId)
  if (!d) throw notFound('Document not found')
  // The original file stays with management; staff view the page images (readDoc / docPage).
  const ok = isTopCustodian(u) || (canAccessCrmVault(u) && d.stage !== 'Admin Custody')
  if (!ok) throw forbidden('The original file is held by management. Open the view copy instead.')
  const body = d.stored_name ? await openStored(d.stored_name) : null
  if (!body) throw bad('The stored file is missing. Upload the document again.')
  audit(u, 'download', d.title, { docId })
  return { name: d.name, mime: d.mime, body }
}

function viewable(u: SessionUser, docId: number) {
  const d = q.get<any>(`SELECT * FROM custody_documents WHERE id = ?`, docId)
  if (!d) throw notFound('Document not found')
  const ok = canAccessCrmVault(u) ? isTopCustodian(u) || d.stage !== 'Admin Custody' : d.stage === 'Released to Staff' && d.recipient_user_id === u.id && !d.contains_contacts
  if (!ok) throw forbidden('This document has not been released to you.')
  const pages: string[] = safeParsePages(d.page_names)
  if (!pages.length) throw bad('No view copy is available for this document.')
  return { d, pages }
}

/** View copy: the original pages as images, watermarked server-side and in the viewer with the reader's identity. */
export function readDoc(u: SessionUser, docId: number) {
  const { d, pages } = viewable(u, docId)
  audit(u, 'read', d.title, { docId })
  return { title: d.title, kind: d.kind, pages: pages.length, watermark: `${u.name} · ${u.email} · ${ddmmyyyy(new Date())} · Confidential – SWK Properties` }
}

async function renderWatermarkedPage(rawBuf: Buffer, watermarkText: string): Promise<Buffer> {
  const img = await loadImage(rawBuf)
  const w = Math.max(1, img.width)
  const h = Math.max(1, img.height)
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)

  // Repeating diagonal forensic reader watermark burned directly into pixels
  ctx.save()
  ctx.translate(w / 2, h / 2)
  ctx.rotate(-Math.PI / 6)
  const fontSize = Math.max(13, Math.round(w * 0.018))
  ctx.font = `700 ${fontSize}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const stepX = Math.max(320, Math.round(w * 0.55))
  const stepY = Math.max(180, Math.round(h * 0.24))
  for (let y = -h; y <= h; y += stepY) {
    for (let x = -w; x <= w; x += stepX) {
      ctx.fillStyle = 'rgba(15, 42, 51, 0.14)'
      ctx.fillText(watermarkText, x, y)
    }
  }
  ctx.restore()

  // Bottom forensic identity strip
  const barH = Math.max(22, Math.round(h * 0.025))
  ctx.fillStyle = 'rgba(15, 42, 51, 0.78)'
  ctx.fillRect(0, h - barH, w, barH)
  ctx.fillStyle = '#b3dcf4'
  ctx.font = `600 ${Math.max(10, Math.round(barH * 0.5))}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(watermarkText, w / 2, h - barH / 2)

  return canvas.toBuffer('image/jpeg', 85)
}

export async function docPage(u: SessionUser, docId: number, page: number): Promise<Readable> {
  const { pages } = viewable(u, docId)
  if (!Number.isInteger(page) || page < 1 || page > pages.length) throw notFound('Page not found')
  const name = pages[page - 1]
  if (!name) throw notFound('Page not found')
  const body = await openStored(name)
  if (!body) throw bad('The stored page is missing. Upload the document again.')
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of body) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as any)
    total += b.length
    if (total > 20 * 1024 * 1024) throw bad('Stored page exceeds maximum size.')
    chunks.push(b)
  }
  const rawBuf = Buffer.concat(chunks, total)
  const wm = `${u.name} · ${u.email} · ${showDates(nowLocal())} Dubai time · CONFIDENTIAL – SWK PROPERTIES`
  try {
    const marked = await renderWatermarkedPage(rawBuf, wm)
    return Readable.from(marked)
  } catch {
    throw bad('Unable to render watermarked document page.')
  }
}
