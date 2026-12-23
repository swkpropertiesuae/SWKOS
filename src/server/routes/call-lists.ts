/**
 * Bulk calling lists. Owner and Admin upload a file of any size with phone numbers; Owner, Admin and HR hand numbers to
 * staff; each person works through a sheet of the numbers given to them. Every hand-out and every call is kept.
 */
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { emitChange } from '../changefeed'
import { dirs } from '../config'
import { inDemo, q, tx } from '../db'
import { phoneOf, readBulkRows, sheetShape, type BulkRow, type SheetShape } from '../domain/bulk-rows'
import { activityPeople } from '../domain/team'
import { DNC_RESULT, doNotContact, phoneKey } from '../domain/telemarketing'
import { audit, createRecord, getDef, patchRecord } from '../engine'
import { notify } from '../notify'
import { bad, conflict, forbidden, notFound, nowIso, safeJson, todayStr, toCsv } from '../util'
import { COLD_CALL_STATUSES } from '../../shared/entities/crm'
import { canAssignCalls as canAssign, recordVisibility } from '../staff-access'
import { staffOnly } from './expenses'
import { idOf } from './helpers'
import { showDates } from '../../shared/dates'

/** Below the 12 MB body limit and Cloudflare's 100 MB: the file itself may be any size. */
const CHUNK = 8 * 1024 * 1024
const RESULTS = COLD_CALL_STATUSES.filter(s => s !== 'New')
const canUpload = (u: any) => recordVisibility(u) === 'all'
const tempFile = (id: number) => path.join(dirs.data, 'call-lists', `${runKey(id)}.upload`)
/** Imports running in this process. A list still marked Reading without one was cut off by a restart. */
const running = new Set<string>()
const runKey = (id: number) => `${inDemo() ? 'demo' : 'live'}-${id}`
const tick = () => new Promise(r => setImmediate(r))

/** Reads the uploaded file into call_numbers in batches, letting other requests through between them. */
export async function importCallList(id: number, file: string) {
  const columns: string[] = [], seen = new Set<number>(), blocked = doNotContact()
  let total = 0, noNumber = 0, duplicates = 0, batch: unknown[][] = []
  const flush = () => {
    if (!batch.length) return
    const rows = batch
    batch = []
    tx(() => {
      q.run(`INSERT INTO call_numbers (list_id, phone, name, data, status) VALUES ${rows.map(() => '(?,?,?,?,?)').join(',')}`, ...rows.flat())
      q.run(`UPDATE call_lists SET total_rows = ?, no_number = ?, duplicates = ?, updated_at = ? WHERE id = ?`, total, noNumber, duplicates, nowIso(), id)
    })
  }
  const add = (cells: string[], shape: SheetShape, at: number[]) => {
    if (!cells.some(Boolean)) return
    let phone = ''
    for (const c of shape.phone) if ((phone = phoneOf(cells[c] ?? ''))) break
    const key = Number(phone.slice(1))
    const status = !phone ? 'No number' : seen.has(key) ? 'Duplicate' : blocked.has(phoneKey(phone)) ? 'Do not contact' : 'New'
    total++
    if (!phone) noNumber++
    else if (status === 'Duplicate') duplicates++
    else seen.add(key)
    const data: string[] = []
    cells.forEach((v, i) => { if (v) { while (at[i] === undefined) at.push(column(`Column ${at.length + 1}`)); data[at[i]!] = v } })
    batch.push([id, phone, (cells[shape.name] ?? '').slice(0, 200), JSON.stringify(Array.from(data, v => v ?? '')), status])
  }
  const column = (name: string) => { const i = columns.indexOf(name); return i >= 0 ? i : columns.push(name) - 1 }
  let sheet: string | null = null, waiting: string[][] = [], shape: SheetShape | null = null, at: number[] = []
  const start = () => {
    shape = sheetShape(waiting)
    const used = new Map<string, number>()
    at = shape.headers.map(h => { const n = (used.get(h) ?? 0) + 1; used.set(h, n); return column(n > 1 ? `${h} (${n})` : h) })
    for (const r of waiting.slice(shape.first)) add(r, shape, at)
    waiting = []
  }
  const push = async (r: BulkRow) => {
    if (r.sheet !== sheet) { if (waiting.length) start(); sheet = r.sheet; shape = null; waiting = [] }
    if (!shape) { waiting.push(r.cells); if (waiting.length === 200) start() } else add(r.cells, shape, at)
    if (batch.length >= 500) { flush(); await tick() }
  }
  for await (const r of readBulkRows(file)) await push(r)
  if (waiting.length) start()
  while (batch.length) flush()
  if (!total) throw bad('No rows were found in this file.')
  if (noNumber === total) throw bad('No phone numbers were found in this file. Check that one column holds the phone numbers.')
  q.run(`UPDATE call_lists SET status = 'Ready', columns_json = ?, updated_at = ? WHERE id = ?`, JSON.stringify(columns), nowIso(), id)
}

export default async function (app: FastifyInstance) {
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: CHUNK + 1024 }, (_req, body, done) => done(null, body))
  const uploader = (req: any) => { const u = staffOnly(req); if (!canUpload(u)) throw forbidden('Only the Owner and Admin can upload calling lists.'); return u }
  const assigner = (req: any) => { const u = staffOnly(req); if (!canAssign(u)) throw forbidden('Only the Owner, Admin and HR can assign numbers.'); return u }
  const listOf = (req: any) => { const l = q.get<any>(`SELECT * FROM call_lists WHERE id = ? AND deleted_at IS NULL`, idOf(req.params.id)); if (!l) throw notFound('Calling list not found'); return l }
  const failed = (id: number, message: string) => q.run(`UPDATE call_lists SET status = 'Failed', error = ?, updated_at = ? WHERE id = ?`, message.slice(0, 500), nowIso(), id)

  // ── upload ──
  app.post('/api/v1/call-lists', async req => {
    const u = uploader(req)
    const b = z.object({ name: z.string().trim().min(2, 'Give the list a name').max(160), fileName: z.string().trim().min(1).max(200) }).parse(req.body)
    const now = nowIso()
    const id = Number(q.insert(`INSERT INTO call_lists (name, file_name, uploaded_by, created_at, updated_at) VALUES (?,?,?,?,?)`, b.name, b.fileName, u.id, now, now))
    fs.mkdirSync(path.dirname(tempFile(id)), { recursive: true })
    fs.writeFileSync(tempFile(id), '')
    return { id, chunk: CHUNK }
  })
  /** One piece of the file. `at` is where it belongs, so a piece sent twice after a lost answer is not added twice. */
  app.put('/api/v1/call-lists/:id/part', { bodyLimit: CHUNK + 1024 }, async req => {
    uploader(req)
    const l = listOf(req), file = tempFile(Number(l.id)), at = Number((req.query as any).at)
    if (l.status !== 'Uploading' || !fs.existsSync(file)) throw bad('This upload has ended. Start it again.')
    if (!Buffer.isBuffer(req.body)) throw bad('Send the file as application/octet-stream')
    const size = fs.statSync(file).size
    if (at + req.body.length === size && at < size) return { size }
    if (at !== size) throw conflict(`Continue from ${size}`)
    await fs.promises.appendFile(file, req.body)
    return { size: size + req.body.length }
  })
  app.post('/api/v1/call-lists/:id/read', async req => {
    uploader(req)
    const l = listOf(req), id = Number(l.id), key = runKey(id)
    if (l.status !== 'Uploading') throw bad('This file was already read.')
    q.run(`UPDATE call_lists SET status = 'Reading', updated_at = ? WHERE id = ?`, nowIso(), id)
    audit(req.ctx, getDef('cold_calls'), id, 'calling-list-upload', { file: [null, l.file_name] }, l.name)
    running.add(key)
    void importCallList(id, tempFile(id))
      .catch(e => {
        if (!(e as any).statusCode && !(e as any).status) req.log.error(e, 'calling list import')
        q.run(`DELETE FROM call_numbers WHERE list_id = ?`, id)
        failed(id, (e as any).statusCode || (e as any).status ? (e as Error).message : 'This file could not be read. Save it as Excel (.xlsx) or CSV and upload it again.')
      })
      .finally(() => { running.delete(key); fs.rmSync(tempFile(id), { force: true }); emitChange('cold_calls', 'crm', 0, 'update') })
    return { ok: true }
  })
  app.delete('/api/v1/call-lists/:id', async req => {
    uploader(req)
    const l = listOf(req)
    if (running.has(runKey(Number(l.id)))) throw bad('Wait until the file has been read.')
    q.run(`UPDATE call_lists SET deleted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), l.id)
    fs.rmSync(tempFile(Number(l.id)), { force: true })
    audit(req.ctx, getDef('cold_calls'), Number(l.id), 'calling-list-delete', {}, l.name)
    emitChange('cold_calls', 'crm', 0, 'update')
    return { ok: true }
  })

  // ── lists, hand-out and its record ──
  const CALLED = `last_called_at IS NOT NULL`
  app.get('/api/v1/call-lists', async req => {
    const u = assigner(req)
    const rows = q.all<any>(`SELECT l.*, u.name AS by_name FROM call_lists l LEFT JOIN users u ON u.id = l.uploaded_by WHERE l.deleted_at IS NULL ORDER BY l.id DESC`)
    for (const l of rows) if (l.status === 'Reading' && !running.has(runKey(Number(l.id)))) { failed(Number(l.id), 'The server restarted while the file was being read. Upload it again.'); l.status = 'Failed'; l.error = 'The server restarted while the file was being read. Upload it again.' }
    const n = new Map(q.all<any>(`SELECT list_id, SUM(CASE WHEN assigned_to IS NULL AND status = 'New' THEN 1 ELSE 0 END) free, SUM(CASE WHEN assigned_to IS NOT NULL THEN 1 ELSE 0 END) assigned, SUM(CASE WHEN ${CALLED} THEN 1 ELSE 0 END) called, SUM(CASE WHEN status LIKE 'Interested%' THEN 1 ELSE 0 END) interested FROM call_numbers GROUP BY list_id`).map(r => [Number(r.list_id), r]))
    return {
      canUpload: canUpload(u),
      lists: rows.map(l => { const c = n.get(Number(l.id)); return { id: Number(l.id), name: l.name, fileName: l.file_name, status: l.status, error: l.error, by: l.by_name ?? '', date: l.created_at, total: Number(l.total_rows), noNumber: Number(l.no_number), duplicates: Number(l.duplicates), free: Number(c?.free ?? 0), assigned: Number(c?.assigned ?? 0), called: Number(c?.called ?? 0), interested: Number(c?.interested ?? 0) } }),
      people: q.all<any>(`SELECT id, name, email FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL ORDER BY name`).map(p => ({ id: Number(p.id), name: String(p.name || p.email) })),
    }
  })
  app.get('/api/v1/call-lists/:id', async req => {
    assigner(req)
    const l = listOf(req)
    return {
      staff: q.all<any>(`SELECT n.assigned_to id, u.name, COUNT(*) assigned, SUM(CASE WHEN ${CALLED} THEN 1 ELSE 0 END) called, SUM(CASE WHEN n.status LIKE 'Interested%' THEN 1 ELSE 0 END) interested, SUM(CASE WHEN n.follow_up_date IS NOT NULL AND n.follow_up_date <> '' THEN 1 ELSE 0 END) follow_up FROM call_numbers n JOIN users u ON u.id = n.assigned_to WHERE n.list_id = ? GROUP BY n.assigned_to, u.name ORDER BY u.name`, l.id)
        .map(r => ({ id: Number(r.id), name: r.name, assigned: Number(r.assigned), called: Number(r.called), left: Number(r.assigned) - Number(r.called), interested: Number(r.interested), followUp: Number(r.follow_up) })),
      record: q.all<any>(`SELECT a.*, u.name, b.name AS by_name FROM call_assignments a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN users b ON b.id = a.by_user_id WHERE a.list_id = ? ORDER BY a.id DESC`, l.id)
        .map(a => ({ id: Number(a.id), date: a.created_at, name: a.name ?? '', action: a.action, quantity: Number(a.quantity), by: a.by_name ?? '' })),
    }
  })
  const record = (listId: number, userId: number, action: string, n: number, by: number) => q.run(`INSERT INTO call_assignments (list_id, user_id, action, quantity, by_user_id, created_at) VALUES (?,?,?,?,?,?)`, listId, userId, action, n, by, nowIso())

  app.post('/api/v1/call-lists/:id/assign', async req => {
    const u = assigner(req), l = listOf(req)
    if (l.status !== 'Ready') throw bad('Wait until the file has been read.')
    const b = z.object({ people: z.array(z.object({ userId: z.number().int().positive(), count: z.number().int().positive() })).min(1, 'Choose who gets numbers').max(500) }).parse(req.body)
    const staff = new Set(q.all<any>(`SELECT id FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL`).map(r => Number(r.id)))
    if (b.people.some(p => !staff.has(p.userId))) throw bad('A chosen staff member was not found.')
    const free = Number(q.val(`SELECT COUNT(*) FROM call_numbers WHERE list_id = ? AND assigned_to IS NULL AND status = 'New'`, l.id))
    const want = b.people.reduce((s, p) => s + p.count, 0)
    if (want > free) throw bad(`Only ${free} numbers are left in this list, and you chose ${want}.`)
    tx(() => {
      for (const p of b.people) {
        const n = q.run(`UPDATE call_numbers SET assigned_to = ?, assigned_at = ? WHERE id IN (SELECT id FROM call_numbers WHERE list_id = ? AND assigned_to IS NULL AND status = 'New' ORDER BY id LIMIT ?)`, p.userId, nowIso(), l.id, p.count).changes
        record(Number(l.id), p.userId, 'Given', n, Number(u.id))
      }
    })
    for (const p of b.people) notify(p.userId, `${p.count} numbers to call`, `${l.name}, from ${u.name}`, '/my-calls', 'task')
    emitChange('cold_calls', 'crm', 0, 'update')
    return { ok: true }
  })
  /** Numbers not called yet go back to the list, to give to somebody else. */
  app.post('/api/v1/call-lists/:id/take-back', async req => {
    const u = assigner(req), l = listOf(req)
    const { userId } = z.object({ userId: z.number().int().positive() }).parse(req.body)
    const n = tx(() => {
      const changes = q.run(`UPDATE call_numbers SET assigned_to = NULL, assigned_at = NULL WHERE list_id = ? AND assigned_to = ? AND status = 'New' AND last_called_at IS NULL`, l.id, userId).changes
      if (changes) record(Number(l.id), userId, 'Taken back', changes, Number(u.id))
      return changes
    })
    if (!n) throw bad('Every number was already called.')
    emitChange('cold_calls', 'crm', 0, 'update')
    return { count: n }
  })
  /** The whole list with the results, as one CSV of any length. */
  app.get('/api/v1/call-lists/:id/export', async (req, reply) => {
    uploader(req)
    const l = listOf(req), columns = safeJson<string[]>(l.columns_json, [])
    const names = new Map(q.all<any>(`SELECT id, name FROM users`).map(x => [Number(x.id), x.name]))
    async function* pages() {
      yield toCsv(['Phone', 'Name', 'Assigned to', 'Assigned on', 'Result', 'Remark', 'Calls', 'Last called', 'Follow-up', ...columns], [])
      for (let last = 0; ;) {
        const rows = q.all<any>(`SELECT * FROM call_numbers WHERE list_id = ? AND id > ? ORDER BY id LIMIT 1000`, l.id, last)
        if (!rows.length) return
        last = Number(rows.at(-1)!.id)
        const text = toCsv(['x'], rows.map(r => { const d = safeJson<string[]>(r.data, []); return [r.phone, r.name, names.get(Number(r.assigned_to)) ?? '', showDates(r.assigned_at ?? ''), r.status, r.remark, r.attempts, showDates(r.last_called_at ?? ''), showDates(r.follow_up_date ?? ''), ...columns.map((_, i) => showDates(d[i] ?? ''))] }))
        yield text.slice(text.indexOf('\n'))
        await tick()
      }
    }
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="calling-list-${l.id}.csv"`)
    return reply.send(Readable.from(pages()))
  })

  // ── the sheet of one person ──
  app.get('/api/v1/my-calls', async req => {
    const u = staffOnly(req)
    const p = z.object({ user: z.union([z.literal('team'), z.coerce.number().int().positive()]).optional(), list: z.coerce.number().int().positive().optional(), view: z.enum(['todo', 'followups', 'today', 'all']).default('todo'), q: z.string().trim().max(80).default(''), page: z.coerce.number().int().min(1).default(1) }).parse(req.query)
    const people = canAssign(u) ? q.all<any>(`SELECT id, name, email FROM users WHERE deleted_at IS NULL AND party_id IS NULL ORDER BY name`).map(x => ({ id: Number(x.id), name: String(x.name || x.email) })) : activityPeople(u).map(({ id, name }) => ({ id, name }))
    const team = p.user === 'team' && people.length > 1
    const who = typeof p.user === 'number' ? p.user : Number(u.id)
    if (!people.some(x => x.id === who)) throw forbidden('You can open only your own numbers.')
    const owners = team ? people.map(x => x.id) : [who]
    const today = todayStr(), dayStart = new Date(`${today}T00:00:00+04:00`).toISOString()
    const base = `n.assigned_to IN (${owners.map(() => '?').join(',')}) AND l.deleted_at IS NULL${p.list ? ' AND n.list_id = ?' : ''}`, args: unknown[] = [...owners, ...(p.list ? [p.list] : [])]
    const VIEWS = { todo: `n.last_called_at IS NULL`, followups: `n.follow_up_date IS NOT NULL AND n.follow_up_date <> '' AND n.follow_up_date <= '${today}'`, today: `n.last_called_at >= '${dayStart}'`, all: '1 = 1' }
    const from = `FROM call_numbers n JOIN call_lists l ON l.id = n.list_id WHERE ${base}`
    const c = q.get<any>(`SELECT COUNT(*) all_n, ${(['todo', 'followups', 'today'] as const).map(v => `SUM(CASE WHEN ${VIEWS[v]} THEN 1 ELSE 0 END) ${v}`).join(', ')}, SUM(CASE WHEN n.status LIKE 'Interested%' THEN 1 ELSE 0 END) interested ${from}`, ...args)
    const like = `%${p.q.toLowerCase().replace(/[\\%_]/g, m => `\\${m}`)}%`
    const where = `${from} AND ${VIEWS[p.view]}${p.q ? ` AND (lower(n.name) LIKE ? ESCAPE '\\' OR n.phone LIKE ? ESCAPE '\\' OR lower(n.data) LIKE ? ESCAPE '\\')` : ''}`, all = [...args, ...(p.q ? [like, like, like] : [])]
    const count = Number(q.val(`SELECT COUNT(*) ${where}`, ...all))
    const rows = q.all<any>(`SELECT n.*, l.name AS list_name, l.columns_json ${where} ORDER BY ${p.view === 'todo' ? 'n.id' : p.view === 'followups' ? 'n.follow_up_date, n.id' : 'n.last_called_at DESC, n.id'} LIMIT 50 OFFSET ?`, ...all, (p.page - 1) * 50)
    const lists = q.all<any>(`SELECT l.id, l.name, COUNT(*) n ${from.replace(' AND n.list_id = ?', '')} GROUP BY l.id, l.name ORDER BY l.id DESC`, ...owners)
    return {
      userId: team ? 'team' : who, canCall: !team && who === Number(u.id), people: people.length > 1 ? people : [], lists: lists.map(l => ({ id: Number(l.id), name: l.name, count: Number(l.n) })), results: RESULTS,
      counts: { all: Number(c.all_n ?? 0), todo: Number(c.todo ?? 0), followups: Number(c.followups ?? 0), today: Number(c.today ?? 0), interested: Number(c.interested ?? 0) },
      count, page: p.page, pages: Math.max(1, Math.ceil(count / 50)),
      rows: rows.map(r => { const cols = safeJson<string[]>(r.columns_json, []); return { id: Number(r.id), phone: r.phone, name: r.name, list: r.list_name, staff: people.find(x => x.id === Number(r.assigned_to))?.name ?? '', status: r.status, remark: r.remark, followUp: r.follow_up_date || null, calls: Number(r.attempts), lastCalled: r.last_called_at, details: safeJson<string[]>(r.data, []).map((v, i) => ({ label: cols[i] ?? `Column ${i + 1}`, value: v })).filter(d => d.value) } }),
    }
  })

  /** The result of one call. It also goes to the Cold Calling Sheet, so reports, follow-ups and "make a lead" work on it. */
  app.post('/api/v1/my-calls/:id', async req => {
    const u = staffOnly(req)
    const b = z.object({ status: z.enum(RESULTS as [string, ...string[]]), remark: z.string().trim().max(2000).default(''), followUp: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Write the date as DD/MM/YYYY')]).default('') }).parse(req.body)
    const n = q.get<any>(`SELECT n.*, l.name AS list_name FROM call_numbers n JOIN call_lists l ON l.id = n.list_id WHERE n.id = ? AND n.assigned_to = ? AND l.deleted_at IS NULL`, idOf((req.params as any).id), u.id)
    if (!n) throw notFound('This number is not assigned to you.')
    const now = nowIso(), remark = b.remark || n.remark
    tx(() => {
      // the same person in another list is not called again (UAE marketing-call rules)
      if (b.status === DNC_RESULT) q.run(`UPDATE call_numbers SET status = 'Do not contact', assigned_to = NULL WHERE phone = ? AND id <> ? AND last_called_at IS NULL`, n.phone, n.id)
      const ctx = { ...req.ctx, system: true }, def = getDef('cold_calls')
      const rec = { status: b.status, remarks: remark, follow_up_date: b.followUp || null, attempts: Number(n.attempts) + 1, last_called_at: now }
      const known = n.cold_call_id && q.get(`SELECT id FROM cold_calls WHERE id = ? AND deleted_at IS NULL`, n.cold_call_id)
      const callId = known ? (patchRecord(def, Number(n.cold_call_id), rec, ctx), Number(n.cold_call_id)) : createRecord(def, { ...rec, phone: n.phone, contact_name: n.name, list_name: n.list_name, owner_id: u.id }, ctx).id
      q.run(`UPDATE call_numbers SET status = ?, remark = ?, follow_up_date = ?, attempts = attempts + 1, last_called_at = ?, cold_call_id = ? WHERE id = ?`, b.status, remark, b.followUp || null, now, callId, n.id)
      q.run(`INSERT INTO call_logs (number_id, list_id, user_id, status, remark, follow_up_date, called_at) VALUES (?,?,?,?,?,?,?)`, n.id, n.list_id, u.id, b.status, b.remark, b.followUp || null, now)
    })
    return { ok: true }
  })
}
