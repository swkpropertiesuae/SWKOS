import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { dirs } from '../config'
import { emitChange } from '../changefeed'
import { q } from '../db'
import { createRecord, getDef, insertRow, patchRecord } from '../engine'
import { persistUpload, removeStored, useR2 } from '../integrations/storage'
import { isAdminSwkUser, isManagerSwkUser, isOwnerSwkUser } from '../staff-access'
import { bad, forbidden, HttpError, notFound, todayStr } from '../util'
import { applyList, availableUnits, INVENTORY_ACCEPT, listForCheck, listRows, OPEN, previewList, startReading, type StockQuery } from '../domain/inventory-lists'
import { answerAlert, permitsPage, saveAdvert, savePermit } from '../domain/permits'
import { BUSINESS_LINES } from '../../shared/business-lines'
import { LIST_SENDERS, LISTING_PORTALS } from '../../shared/entities/swk-extras'
import { INLINE_MEDIA_MIMES, sendStoredAttachment } from './files'
import { assertSafeHttpUrl, body, idOf, uploadName, verifyMagicHeaderBytes } from './helpers'

const MAX_FILE = 40 * 1024 * 1024, MAX_FILES = 12
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date').refine(d => !Number.isNaN(Date.parse(d)), 'This date does not exist')

export const staffOf = (req: FastifyRequest) => {
  if (!req.user) throw new HttpError(401, 'Please sign in')
  if (req.user.party_id || (req.user as any).apiKey) throw forbidden('Company staff access required')
  return req.user
}
export const isBoss = (u: FastifyRequest['user']) => isOwnerSwkUser(u) || isAdminSwkUser(u) || isManagerSwkUser(u)
export const bossOf = (req: FastifyRequest) => {
  const u = staffOf(req)
  if (!isBoss(u)) throw forbidden('Only the Owner, Admin and Manager can do this')
  return u
}

const text = z.string().trim().max(400)
const answers = z.object({
  checked: z.array(z.number().int().nonnegative()).max(20_000).default([]),
  edits: z.array(z.object({ unit: z.number().int().nonnegative(), field: z.enum(['unit_no', 'building', 'project', 'bedrooms', 'unit_type', 'area_sqft', 'sale_price', 'rent_annual', 'service_charge_annual', 'status', 'floor_no', 'view']), value: z.union([z.string().max(400), z.number(), z.null()]) })).max(20_000).default([]),
  drop: z.array(z.number().int().nonnegative()).max(5000).default([]),
  add: z.array(z.object({ unit_no: text, project: text.optional(), bedrooms: text.optional(), area_sqft: text.optional(), price: text.optional(), status: text.optional() })).max(500).default([]),
  buildings: z.array(z.object({ name: z.string().max(400), property_id: z.number().int().positive().nullable().optional(), new_title: text.optional(), line: z.enum(BUSINESS_LINES).optional() })).max(1000).default([]),
  gone: z.enum(['Sold', 'Rented', 'Blocked', 'keep']).default('Sold'),
  keep_units: z.array(z.number().int().positive()).max(5000).optional(),
  absent: z.record(z.string(), z.enum(['closed', 'keep'])).default({}),
})
const permitZ = z.object({
  permit_no: z.string().trim().max(40).optional(), unit_id: z.number().int().positive().nullable().optional(), unit_label: z.string().trim().max(200).optional(), purpose: z.enum(['Sale', 'Rent']).optional(),
  issue_date: day.nullable().optional(), expiry_date: day.nullable().optional(), status: z.enum(['Active', 'Closed', 'Cancelled']).optional(), agent_id: z.number().int().positive().nullable().optional(), notes: z.string().trim().max(2000).optional(),
})
const advertZ = z.object({ portal: z.enum([...LISTING_PORTALS, 'SWK Direct']), listing_url: z.string().trim().max(600), published_date: day.nullable().optional() })

/** Inventory lists of developers and management, the open units for all staff, and the Trakheesi permits with their alerts. */
export default async function (app: FastifyInstance) {
  app.get('/api/available-inventory', async (req) => {
    const boss = isBoss(staffOf(req))
    const waiting = boss ? Number(q.val(`SELECT COUNT(*) FROM inventory_lists WHERE deleted_at IS NULL AND status IN ('Reading', 'To check', 'Not readable')`) ?? 0) : 0
    return { can_edit: boss, statuses: OPEN, waiting, ...availableUnits(req.query as StockQuery, boss) }
  })

  app.get('/api/inventory-lists', async (req) => { bossOf(req); return { accept: INVENTORY_ACCEPT, senders: LIST_SENDERS, lists: listRows() } })

  app.post('/api/inventory-lists', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const u = bossOf(req)
    if (!req.isMultipart()) throw bad('Upload the list')
    const fields: Record<string, string> = {}, files: { name: string; buf: Buffer }[] = []
    for await (const part of req.parts()) {
      if (part.type === 'field') { fields[part.fieldname] = String(part.value); continue }
      const name = uploadName(part.filename, 'list'), chunks: Buffer[] = []
      let total = 0
      for await (const c of part.file) { total += c.length; if (total > MAX_FILE) throw new HttpError(413, `${name} is larger than 40 MB`); chunks.push(c as Buffer) }
      if (!total) throw bad(`${name} is empty`)
      files.push({ name, buf: Buffer.concat(chunks, total) })
      if (files.length > MAX_FILES) throw bad(`Upload at most ${MAX_FILES} files for one list`)
    }
    const message = String(fields.message ?? '').trim()
    if (message) files.push({ name: 'Message.txt', buf: Buffer.from(message.slice(0, 500_000), 'utf8') })
    if (!files.length) throw bad('Choose the file of the list, or paste the message')
    const f = z.object({ source_name: z.string().trim().min(2, 'Write who sent the list').max(120), source_kind: z.enum(LIST_SENDERS).default('Developer'), offered: z.enum(['Sale', 'Rent']).default('Sale'), received_date: day.default(todayStr()), full_list: z.enum(['yes', 'no']).default('yes') }).parse(fields)
    if (f.received_date > todayStr()) throw bad('The date of the list is in the future')
    const accept = new Set(INVENTORY_ACCEPT.split(','))
    for (const x of files) {
      const ext = path.extname(x.name).toLowerCase()
      if (/^(MZ|\x7fELF)/.test(x.buf.toString('latin1', 0, 4))) throw bad(`${x.name} is a program, not a list`)
      // Some price-list systems write a web page and call it .xls: the reader opens it, and it is never shown in the browser.
      if (accept.has(ext) && ext !== '.xls') verifyMagicHeaderBytes(x.buf.subarray(0, 1024), ext.slice(1))
    }
    const stored: { name: string; stored: string; size: number; mime: string }[] = []
    try {
      const month = todayStr().slice(0, 7)
      fs.mkdirSync(path.join(dirs.uploads, month), { recursive: true })
      for (const x of files) {
        const ext = path.extname(x.name).toLowerCase().replace(/[^.a-z0-9]/g, ''), rel = path.join(month, crypto.randomBytes(16).toString('hex') + ext), mime = INLINE_MEDIA_MIMES[ext.slice(1)] ?? 'application/octet-stream'
        fs.writeFileSync(path.join(dirs.uploads, rel), x.buf)
        stored.push({ name: x.name, stored: rel, size: x.buf.length, mime })
        stored.at(-1)!.stored = await persistUpload(rel, mime)
      }
    } catch (e: any) {
      await Promise.all(stored.map(s => removeStored(s.stored)))
      if (e instanceof HttpError) throw e
      console.error('inventory list upload', e)
      throw new HttpError(500, `The file could not be stored: ${e?.code === 'ENOSPC' ? 'the disk of the server is full' : useR2() ? `Cloudflare R2 did not take it (${e?.name ?? 'no answer'})` : `the server could not write it (${e?.code ?? 'unknown reason'})`}. Nothing was added. Tell the Admin.`)
    }
    const list = createRecord(getDef('inventory_lists'), { ...f, full_list: f.full_list === 'yes', status: 'Reading', file_names: stored.map(s => s.name).join(', ').slice(0, 400), uploaded_by: u.id }, { ...req.ctx, system: true })
    for (const s of stored) insertRow(getDef('attachments'), { file_name: s.name, stored_name: s.stored, size: s.size, mime: s.mime, category: 'Inventory list', link_entity: 'inventory_lists', link_id: list.id, link_label: f.source_name, doc_version: 1 }, req.ctx)
    emitChange('inventory_lists', 'properties', Number(list.id), 'create', u.id)
    void startReading(Number(list.id))
    return { id: Number(list.id) }
  })

  app.get('/api/inventory-lists/:id', async (req) => { bossOf(req); return listForCheck(idOf((req.params as any).id)) })
  app.post('/api/inventory-lists/:id/preview', async (req) => { bossOf(req); return previewList(idOf((req.params as any).id), answers.parse(body(req))) })
  app.post('/api/inventory-lists/:id/apply', async (req) => { bossOf(req); return applyList(req.ctx, idOf((req.params as any).id), answers.parse(body(req))) })
  app.post('/api/inventory-lists/:id/discard', async (req) => {
    bossOf(req)
    const id = idOf((req.params as any).id), l = q.get<any>(`SELECT status FROM inventory_lists WHERE id = ? AND deleted_at IS NULL`, id)
    if (!l) throw notFound('This list was removed')
    if (['In use', 'Replaced'].includes(l.status)) throw bad('This list is already in use')
    patchRecord(getDef('inventory_lists'), id, { status: 'Discarded' }, { ...req.ctx, system: true })
    return { ok: true }
  })
  app.get('/api/inventory-lists/files/:id', async (req, reply) => {
    bossOf(req)
    const f = q.get<any>(`SELECT * FROM attachments WHERE id = ? AND deleted_at IS NULL AND link_entity = 'inventory_lists'`, idOf((req.params as any).id))
    if (!f) throw notFound('This file was removed')
    return sendStoredAttachment(f, req, reply)
  })

  // Phones with an older SWK OS app still know the first version of this screen.
  for (const p of ['projects', 'preview', 'apply']) app.route({ method: ['GET', 'POST'], url: `/api/inventory-import/${p}`, handler: async (req) => { staffOf(req); throw new HttpError(410, 'Inventory lists have moved. Update the SWK OS app, or use Available inventory on the website.') } })

  // ---------------------------------------------------------------- Trakheesi permits
  app.get('/api/permits', async (req) => {
    const boss = isBoss(staffOf(req))
    return { can_edit: boss, portals: [...LISTING_PORTALS, 'SWK Direct'], ...permitsPage(), ...(boss ? { agents: q.all<any>(`SELECT id, name FROM agents WHERE deleted_at IS NULL ORDER BY name`).map(a => ({ id: Number(a.id), name: a.name })) } : {}) }
  })
  app.post('/api/permits', async (req) => { bossOf(req); return { id: savePermit(null, permitZ.parse(body(req)), req.ctx) } })
  app.put('/api/permits/:id', async (req) => { bossOf(req); return { id: savePermit(idOf((req.params as any).id), permitZ.parse(body(req)), req.ctx) } })
  app.post('/api/permits/:id/adverts', async (req) => {
    bossOf(req)
    const b = advertZ.parse(body(req))
    return { id: saveAdvert(idOf((req.params as any).id), { ...b, listing_url: assertSafeHttpUrl(b.listing_url, 'Link to the advert') }, req.ctx) }
  })
  app.post('/api/permits/adverts/:id/removed', async (req) => {
    bossOf(req)
    const id = idOf((req.params as any).id)
    if (!q.val(`SELECT 1 FROM portal_listings WHERE id = ? AND deleted_at IS NULL`, id)) throw notFound('This advert was removed')
    patchRecord(getDef('portal_listings'), id, { status: 'Expired' }, { ...req.ctx, system: true })
    return { ok: true }
  })
  app.post('/api/permits/alerts/:id', async (req) => {
    bossOf(req)
    const b = z.object({ answer: z.enum(['removed', 'available']), note: z.string().trim().max(1000).default('') }).parse(body(req))
    answerAlert(idOf((req.params as any).id), b.answer, b.note, req.ctx)
    return { ok: true }
  })
}
