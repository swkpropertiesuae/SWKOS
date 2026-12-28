/**
 * Sections and custom lists, managed by the business itself:
 *  - Company layout: hide, rename or bring back any built-in section or menu item, and add your own sections of shortcuts.
 *    Hiding only removes it from menus; permissions still decide who can open a page.
 *  - Custom lists: a new kind of record (e.g. "Key handovers", "Supplier contacts") with the columns you choose,
 *    which staff can add to, edit, delete from and export.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, tx } from '../db'
import { HttpError, nowIso, toCsv } from '../util'
import { getSetting, setSettings } from '../settings'
import { canAccessSwkAdminLogic } from '../staff-access'
import { isOwnerUser } from '../domain/owner-custom'
import { idOf } from './helpers'
import { dubaiTime } from '../../shared/dates'

/** Sections and pages that can never be hidden, so nobody can lock the Owner out of the controls. */
export const LOCKED_SECTIONS = ['shabib_corner', 'admin']
export const LOCKED_ITEMS = ['/owner', '/decisions', '/admin/settings', '/admin/sections', '/customise-ui', '/lists']

const internalPath = z.string().trim().max(300).regex(/^\/[A-Za-z0-9/_\-?=&.%]*$/, 'Links must be a page inside SWK OS, starting with /')
const layoutSchema = z.object({
  hidden_sections: z.array(z.string().max(60)).max(100).default([]),
  hidden_items: z.array(z.string().max(300)).max(400).default([]),
  renamed: z.record(z.string().max(60), z.string().trim().min(1).max(60)).default({}),
  custom_sections: z.array(z.object({
    key: z.string().regex(/^custom_[a-z0-9_]{1,40}$/),
    label: z.string().trim().min(1).max(60),
    blurb: z.string().trim().max(160).default(''),
    items: z.array(z.object({ label: z.string().trim().min(1).max(60), to: internalPath, desc: z.string().trim().max(160).default('') })).max(40),
  })).max(30).default([]),
})
export type NavLayout = z.infer<typeof layoutSchema>

export function readLayout(): NavLayout {
  const raw = getSetting('nav_layout')
  const parsed = layoutSchema.safeParse(typeof raw === 'string' ? (() => { try { return JSON.parse(raw) } catch { return {} } })() : raw ?? {})
  return parsed.success ? parsed.data : layoutSchema.parse({})
}

// Customising the OS (sections, menus, list definitions) is for the Owner only.
const canEditLayout = (u: any) => isOwnerUser(u)
const canManageLists = (u: any) => canAccessSwkAdminLogic(u)
const canDefineLists = (u: any) => isOwnerUser(u)
const staffOnly = (req: FastifyRequest) => {
  if (!req.user || req.user.party_id) throw new HttpError(403, 'Staff only')
  return req.user
}

// ------------------------------------------------------------------ custom lists
const FIELD_TYPES = ['text', 'long_text', 'number', 'money', 'date', 'yes_no', 'choice', 'phone', 'email', 'link'] as const
const fieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  label: z.string().trim().min(1).max(60),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
}).refine(f => f.type !== 'choice' || f.options.length > 0, { message: 'A choice column needs at least one option' })
const listSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(240).default(''),
  section_key: z.string().max(60).default('tools'),
  visible_to: z.enum(['staff', 'management']).default('staff'),
  fields: z.array(fieldSchema).min(1, 'Add at least one column').max(40)
    .refine(fs => new Set(fs.map(f => f.key)).size === fs.length, { message: 'Two columns have the same name' }),
})
type ListField = z.infer<typeof fieldSchema>

const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'list'

function listRow(r: any) {
  let fields: ListField[] = []
  try { fields = JSON.parse(r.fields_json) } catch { /* keep empty */ }
  return { id: r.id, key: r.list_key, name: r.name, description: r.description, section_key: r.section_key, visible_to: r.visible_to, fields, created_by_name: r.created_by_name, created_at: r.created_at, updated_at: r.updated_at }
}

function visibleList(req: FastifyRequest, key: string) {
  const user = staffOnly(req)
  const r = q.get<any>(`SELECT * FROM custom_lists WHERE list_key = ? AND deleted_at IS NULL`, key)
  if (!r) throw new HttpError(404, 'This list does not exist or was deleted.')
  // "All staff" lists are open to every staff account, including restricted ones; management lists only to management.
  if (r.visible_to === 'management' && !canManageLists(user)) throw new HttpError(403, 'This list is for management only.')
  return listRow(r)
}

/** Check and clean one row against the list's columns. Unknown keys are dropped; required columns must be filled. */
export function cleanRowData(fields: ListField[], input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of fields) {
    const v = input?.[f.key]
    const empty = v === undefined || v === null || (typeof v === 'string' && v.trim() === '')
    if (empty) {
      if (f.required) throw new HttpError(400, `${f.label} is required.`)
      continue
    }
    const str = String(v).trim()
    switch (f.type) {
      case 'number': case 'money': {
        const n = Number(str.replace(/,/g, ''))
        if (!Number.isFinite(n)) throw new HttpError(400, `${f.label} must be a number.`)
        out[f.key] = n; break
      }
      case 'date':
        if (!/^\d{4}-\d{2}-\d{2}$/.test(str) || Number.isNaN(Date.parse(str))) throw new HttpError(400, `${f.label} must be a date.`)
        out[f.key] = str; break
      case 'yes_no': out[f.key] = v === true || /^(yes|true|1)$/i.test(str); break
      case 'choice':
        if (!f.options.includes(str)) throw new HttpError(400, `${f.label} must be one of: ${f.options.join(', ')}.`)
        out[f.key] = str; break
      case 'email':
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) throw new HttpError(400, `${f.label} must be an email address.`)
        out[f.key] = str.slice(0, 200); break
      case 'link':
        if (!/^https?:\/\//i.test(str)) throw new HttpError(400, `${f.label} must start with https://`)
        out[f.key] = str.slice(0, 500); break
      case 'long_text': out[f.key] = str.slice(0, 5000); break
      default: out[f.key] = str.slice(0, 500)
    }
  }
  return out
}

const auditList = (req: FastifyRequest, id: number, action: string, label: string, changes?: unknown) =>
  q.run(`INSERT INTO audit_log(at, user_id, user_name, entity, record_id, record_label, action, changes, ip) VALUES (?,?,?,?,?,?,?,?,?)`,
    nowIso(), req.user?.id ?? null, req.user?.name ?? 'System', 'custom_lists', id, label, action, changes ? JSON.stringify(changes) : null, req.ip ?? null)

/** Company lists this person may open. */
export const customListsFor = (user: any) => q.all<any>(`SELECT * FROM custom_lists WHERE deleted_at IS NULL ORDER BY name`).map(listRow)
  .filter(l => l.visible_to !== 'management' || canManageLists(user))

export default async function layoutRoutes(app: FastifyInstance) {
  // Layout + the custom lists this person can see (drives the menu and launcher).
  app.get('/api/layout', async (req) => {
    const user = staffOnly(req)
    const lists = customListsFor(user)
    return { layout: readLayout(), lists, can_edit_layout: canEditLayout(user), can_manage_lists: canDefineLists(user), locked_sections: LOCKED_SECTIONS, locked_items: LOCKED_ITEMS }
  })

  app.put('/api/layout', async (req) => {
    const user = staffOnly(req)
    if (!canEditLayout(user)) throw new HttpError(403, 'Only the Owner or Admin can change the company sections.')
    const next = layoutSchema.parse(req.body ?? {})
    next.hidden_sections = next.hidden_sections.filter(k => !LOCKED_SECTIONS.includes(k))
    next.hidden_items = next.hidden_items.filter(t => !LOCKED_ITEMS.includes(t.split('?')[0]!))
    const before = readLayout()
    setSettings({ nav_layout: next })
    q.run(`INSERT INTO audit_log(at, user_id, user_name, entity, record_id, record_label, action, changes, ip) VALUES (?,?,?,?,?,?,?,?,?)`,
      nowIso(), user.id, user.name, 'nav_layout', 0, 'Company sections', 'update', JSON.stringify({ before, after: next }), req.ip ?? null)
    return { layout: next }
  })

  // ---- custom lists
  app.post('/api/lists', async (req, reply) => {
    const user = staffOnly(req)
    if (!canDefineLists(user)) throw new HttpError(403, 'Only the Owner can create a new list.')
    const b = listSchema.parse(req.body ?? {})
    let key = slug(b.name)
    for (let n = 2; q.get(`SELECT id FROM custom_lists WHERE list_key = ?`, key); n++) key = `${slug(b.name).slice(0, 36)}-${n}`
    const now = nowIso()
    const id = q.insert(`INSERT INTO custom_lists(list_key, name, description, section_key, visible_to, fields_json, created_by, created_by_name, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      key, b.name, b.description, b.section_key, b.visible_to, JSON.stringify(b.fields), user.id, user.name, now, now)
    auditList(req, id, 'create', b.name, b)
    reply.status(201)
    return listRow(q.get(`SELECT * FROM custom_lists WHERE id = ?`, id))
  })

  app.put('/api/lists/:key', async (req) => {
    const user = staffOnly(req)
    if (!canDefineLists(user)) throw new HttpError(403, 'Only the Owner can change a list.')
    const cur = visibleList(req, (req.params as { key: string }).key)
    const b = listSchema.parse(req.body ?? {})
    q.run(`UPDATE custom_lists SET name = ?, description = ?, section_key = ?, visible_to = ?, fields_json = ?, updated_at = ? WHERE id = ?`,
      b.name, b.description, b.section_key, b.visible_to, JSON.stringify(b.fields), nowIso(), cur.id)
    auditList(req, cur.id, 'update', b.name, { before: cur, after: b })
    return listRow(q.get(`SELECT * FROM custom_lists WHERE id = ?`, cur.id))
  })

  // Deleting a list hides it and its rows (kept in the database, recoverable). Owner or Admin only.
  app.delete('/api/lists/:key', async (req) => {
    const user = staffOnly(req)
    if (!canEditLayout(user)) throw new HttpError(403, 'Only the Owner can delete a list.')
    const cur = visibleList(req, (req.params as { key: string }).key)
    const now = nowIso()
    tx(() => {
      q.run(`UPDATE custom_lists SET deleted_at = ?, list_key = ?, updated_at = ? WHERE id = ?`, now, `${cur.key}~deleted-${cur.id}`, now, cur.id)
      q.run(`UPDATE custom_list_rows SET deleted_at = ? WHERE list_id = ? AND deleted_at IS NULL`, now, cur.id)
      auditList(req, cur.id, 'delete', cur.name)
    })
    return { ok: true }
  })

  app.get('/api/lists/:key', async (req) => {
    const list = visibleList(req, (req.params as { key: string }).key)
    const rows = q.all<any>(`SELECT * FROM custom_list_rows WHERE list_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 5000`, list.id)
      .map(r => ({ id: r.id, data: (() => { try { return JSON.parse(r.data_json) } catch { return {} } })(), created_by_name: r.created_by_name, created_at: r.created_at, updated_at: r.updated_at }))
    return { list, rows, can_manage: canManageLists(req.user), can_define: canDefineLists(req.user) }
  })

  app.get('/api/lists/:key/export.csv', async (req, reply) => {
    const list = visibleList(req, (req.params as { key: string }).key)
    const rows = q.all<any>(`SELECT * FROM custom_list_rows WHERE list_id = ? AND deleted_at IS NULL ORDER BY id`, list.id)
    const headers = [...list.fields.map(f => f.label), 'Added by', 'Added on']
    const data = rows.map(r => {
      let d: any = {}
      try { d = JSON.parse(r.data_json) } catch { /* empty */ }
      return [...list.fields.map(f => (f.type === 'yes_no' ? (d[f.key] ? 'Yes' : 'No') : d[f.key] ?? '')), r.created_by_name ?? '', dubaiTime(String(r.created_at)).slice(0, 10)]
    })
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${list.key}.csv"`)
    return toCsv(headers, data)
  })

  app.post('/api/lists/:key/rows', async (req, reply) => {
    const list = visibleList(req, (req.params as { key: string }).key)
    const data = cleanRowData(list.fields, (req.body as any)?.data ?? {})
    if (!Object.keys(data).length) throw new HttpError(400, 'Fill in at least one column.')
    const now = nowIso()
    const id = q.insert(`INSERT INTO custom_list_rows(list_id, data_json, created_by, created_by_name, created_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?)`,
      list.id, JSON.stringify(data), req.user!.id, req.user!.name, now, req.user!.id, now)
    reply.status(201)
    return { id, data }
  })

  app.put('/api/lists/:key/rows/:id', async (req) => {
    const list = visibleList(req, (req.params as { key: string }).key)
    const rowId = idOf((req.params as { id: string }).id)
    const cur = q.get<any>(`SELECT * FROM custom_list_rows WHERE id = ? AND list_id = ? AND deleted_at IS NULL`, rowId, list.id)
    if (!cur) throw new HttpError(404, 'Row not found')
    const data = cleanRowData(list.fields, (req.body as any)?.data ?? {})
    q.run(`UPDATE custom_list_rows SET data_json = ?, updated_by = ?, updated_at = ? WHERE id = ?`, JSON.stringify(data), req.user!.id, nowIso(), rowId)
    return { id: rowId, data }
  })

  // Staff can delete their own rows; management can delete any row.
  app.delete('/api/lists/:key/rows/:id', async (req) => {
    const list = visibleList(req, (req.params as { key: string }).key)
    const rowId = idOf((req.params as { id: string }).id)
    const cur = q.get<any>(`SELECT * FROM custom_list_rows WHERE id = ? AND list_id = ? AND deleted_at IS NULL`, rowId, list.id)
    if (!cur) throw new HttpError(404, 'Row not found')
    if (Number(cur.created_by) !== Number(req.user!.id) && !canManageLists(req.user)) throw new HttpError(403, 'You can delete only the rows you added. Ask a Manager to delete this one.')
    q.run(`UPDATE custom_list_rows SET deleted_at = ? WHERE id = ?`, nowIso(), rowId)
    let before: unknown = null
    try { before = JSON.parse(cur.data_json || 'null') } catch { before = cur.data_json }
    auditList(req, list.id, 'delete-row', `${list.name} row ${rowId}`, before)
    return { ok: true }
  })
}
