import type { FastifyInstance } from 'fastify'
import { RENAMED_LABELS } from '../../shared/renamed-labels'
import crypto from 'node:crypto'
import { q,qi,tx } from '../db'
import { ENTITIES } from '../../shared/entities'
import { optValue,type EntityDef,type FieldDef } from '../../shared/types'
import { createRecord,requestDeleteOrExecute,getDef,getRecord,labelsFor,listRecords,updateRecord,can,assertCan,maskRecs,dubaiClocks,maskedFieldsFor,MASK,titleCols,type Ctx } from '../engine'
import { canAccessDocumentTemplates, canViewEmployeeRecords, isAdminSwkUser, isOfficeAdminMeenakshi, isOwnerSwkUser, isRestrictedStaffUser, RESTRICTED_HR_PII_ENTITIES, RESTRICTED_STAFF_ALLOWED_ENTITIES } from '../staff-access'
import { legacyStageFor12, OFFICE_ADMIN_GATED_MASTER_ENTITIES, OWNER_ONLY_MASTER_ENTITIES, resolveStage12Code } from '../../shared/swk-pipeline'
import { bad,HttpError,forbidden,notFound,parseCsv,toCsv,nowLocal,nowIso,todayStr } from '../util'
import { body,idOf,parseListParams } from './helpers'
import { checkBulkExportDlp } from '../domain/enterprise'
import { hydrateTasksWithFollowUps } from './task-followups'
import { sanitizeCrudRowsForVault } from '../domain/lead-vault'
import { dubaiTime, showDates } from '../../shared/dates'

const AI_ADMIN_ENTITIES = new Set(['ai_agents', 'ai_runs', 'ai_actions', 'voice_calls'])
const DLP_TRACKED_ENTITIES = new Set(['parties', 'contacts', 'leads', 'opportunities', 'employees', 'investors', 'transactions'])
const LOOKUP_SAFE_FILTER_NAMES = new Set(['active', 'status', 'kind', 'type', 'category', 'emirate', 'department_division', 'currency', 'stage', 'priority'])

// Rolling 15-minute per-user retrieval counter to block chunked JSON/CSV bulk exfiltration
const dlpWindow = new Map<string, { rows: number; resetAt: number }>()
function trackDlpVolume(userId: number, entityKey: string, channel: 'list' | 'csv', rowCount: number): number {
  const now = Date.now()
  const windowMs = 15 * 60_000
  if (dlpWindow.size > 5000) {
    for (const [k, v] of dlpWindow) if (v.resetAt <= now) dlpWindow.delete(k)
  }
  const k = `${userId}:${entityKey}:${channel}`
  const cur = dlpWindow.get(k)
  const next = cur && cur.resetAt > now ? { rows: cur.rows + rowCount, resetAt: cur.resetAt } : { rows: rowCount, resetAt: now + windowMs }
  dlpWindow.set(k, next)
  return next.rows
}

function guard(def: EntityDef) {
  if (def.child) throw notFound('Unknown record type')
  return def
}

function cell(f: FieldDef, rec: any): string {
  const v = rec[f.name]
  if (v === null || v === undefined) return ''
  if (f.type === 'ref') return rec._labels?.[f.name] ?? ''
  if (f.type === 'bool') return v ? 'Yes' : 'No'
  if (f.type === 'json') return JSON.stringify(v)
  return String(v)
}

/** Resolve a CSV cell to a ref id by id, or by exact title / code / name match. */
function resolveRef(f: FieldDef, value: string): number | null {
  if (!value) return null
  if (/^\d+$/.test(value)) { const ok = q.val<number>(`SELECT id FROM ${qi(f.ref!)} WHERE id = ? AND deleted_at IS NULL`, Number(value)); if (ok) return ok }
  const rdef = ENTITIES[f.ref!]
  const cols = [...new Set([...rdef.fields.filter(x => x.search && x.type !== 'ref').map(x => x.name), ...titleCols(rdef).filter(c => rdef.fields.find(x => x.name === c)?.type !== 'ref')])]
  for (const c of cols) { const id = q.val<number>(`SELECT id FROM ${qi(rdef.key)} WHERE lower(${qi(c)}) = lower(?) AND deleted_at IS NULL LIMIT 1`, value); if (id) return id }
  // label match ("CODE – Name")
  const all = q.all<{ id: number }>(`SELECT id FROM ${qi(rdef.key)} WHERE deleted_at IS NULL LIMIT 5000`)
  const labels = labelsFor(rdef.key, all.map(a => a.id))
  for (const [id, l] of labels) if (l.toLowerCase() === value.toLowerCase()) return id
  return null
}

/** Modules whose records point at an entity through a reference field (child tables count for their parent's module). */
let referencing: Map<string, Set<string>> | null = null
function referencingModules(key: string): Set<string> {
  if (!referencing) {
    referencing = new Map()
    const owner = new Map<string, string>() // child entity → the module of its parent
    for (const e of Object.values(ENTITIES)) for (const c of e.children ?? []) owner.set(c.entity, e.module)
    for (const e of Object.values(ENTITIES)) for (const f of e.fields) if (f.type === 'ref' && f.ref) { const set = referencing.get(f.ref) ?? new Set<string>(); set.add(owner.get(e.key) ?? e.module); referencing.set(f.ref, set) }
  }
  return referencing.get(key) ?? new Set()
}
/** A reference picker may list an entity's titles only to people who can view it, or who can create or edit something that refers to it. */
export function canLookup(user: any, def: EntityDef): boolean {
  if (RESTRICTED_HR_PII_ENTITIES.has(def.key)) return canViewEmployeeRecords(user)
  if (def.key === 'doc_templates') return canAccessDocumentTemplates(user)
  if (AI_ADMIN_ENTITIES.has(def.key)) {
    if (!user || user.party_id || isRestrictedStaffUser(user)) return false
    return user.permissions === '*' || user.role_name === 'Manager'
  }
  if (user && !user.party_id && isRestrictedStaffUser(user)) {
    return RESTRICTED_STAFF_ALLOWED_ENTITIES.has(def.key)
  }
  if (can(user, def.module, 'view')) return true
  return [...referencingModules(def.key)].some(m => can(user, m, 'create') || can(user, m, 'edit'))
}

function assertHrPiiRouteAccess(def: EntityDef, ctx: Ctx) {
  if (!ctx.system && RESTRICTED_HR_PII_ENTITIES.has(def.key) && !canViewEmployeeRecords(ctx.user)) {
    throw forbidden('Only the Owner, the Admin, the Operations Manager and HR can access employee, payroll, and staff visa records.')
  }
  if (!ctx.system && def.key === 'doc_templates' && !canAccessDocumentTemplates(ctx.user)) {
    throw forbidden('Document templates are restricted to Owner, Admin, HR, and Office Admin only.')
  }
}

function assertMasterLogMutationGate(def: EntityDef, ctx: Ctx) {
  if (ctx.system) return
  if (isOfficeAdminMeenakshi(ctx.user) && (OFFICE_ADMIN_GATED_MASTER_ENTITIES.has(def.key) || OWNER_ONLY_MASTER_ENTITIES.has(def.key))) {
    throw forbidden('Office Admin cannot modify CORE Master Log records directly. Submit a Master Log change request for Owner approval.')
  }
}

function syncJobPipelinePayload(def: EntityDef, payload: Record<string, any>) {
  if (def.key !== 'jobs') return payload
  const out = { ...payload }
  if (out.stage_12 && !out.operational_status) {
    out.operational_status = legacyStageFor12(String(out.stage_12))
  } else if (out.operational_status && !out.stage_12) {
    out.stage_12 = resolveStage12Code(null, String(out.operational_status), out.job_status)
  }
  return out
}

export default async function (app: FastifyInstance) {
  // ------------------------------------------------------------ lookup (reference pickers)
  app.get('/api/e/:entity/lookup', async (req) => {
    const def = guard(getDef((req.params as any).entity))
    const qs = req.query as any
    const user = req.user!
    if (user.party_id && def.module !== 'masters') throw forbidden()
    if (!canLookup(user, def)) throw forbidden(`You do not have view access to ${def.module}`)
    const masked = new Set(maskedFieldsFor(def, req.ctx))
    let filters: any[] = []
    if (qs.filter) {
      let parsed: any
      try { parsed = JSON.parse(String(qs.filter)) } catch { throw bad('Invalid filter') }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw bad('Invalid filter')
      for (const [field, value] of Object.entries(parsed)) {
        const f = def.fields.find(x => x.name === field && !x.secret && !x.virtual)
        const safeFilterField =
          Boolean(f) &&
          !masked.has(field) &&
          (f!.type === 'bool' || f!.type === 'select' || f!.type === 'ref' || LOOKUP_SAFE_FILTER_NAMES.has(field) || field.startsWith('is_') || field.endsWith('_id'))
        if (!safeFilterField) throw bad(`Unsupported lookup filter field: ${field}`)
        filters.push({ field, op: 'eq', value })
      }
    }
    const ids = qs.ids ? String(qs.ids).split(',').map(Number).filter(n => Number.isInteger(n) && n > 0) : undefined
    const res = listRecords(
      def,
      { q: qs.q, pageSize: Math.min(Math.max(1, Number(qs.limit) || 20), 100), filters, ids, sort: def.defaultSort?.field ?? undefined, dir: def.defaultSort?.dir },
      req.ctx,
      { lookup: true },
    )
    return res.rows.map(r => ({ id: r.id, label: r._title, sub: def.fields.find(f => f.name === 'status')?.type === 'select' ? r.status : undefined }))
  })

  // ------------------------------------------------------------ quick-create (custom value from any RefSelect dropdown)
  const QUICK_CREATE_BLOCKED = new Set([
    'users', 'roles', 'invoices', 'bills', 'receipts', 'payments',
    'journal_entries', 'payslips', 'dld_filings', 'aml_reports', 'audit_log', 'sessions',
  ])
  app.post('/api/e/:entity/quick-create', async (req, reply) => {
    const def = guard(getDef((req.params as any).entity))
    const user = req.user!
    if (user.party_id) throw forbidden('Portal users cannot quick-create records')
    if (def.readonlyApi || QUICK_CREATE_BLOCKED.has(def.key)) {
      throw bad(`Create ${def.label} from its dedicated form instead of quick-add.`)
    }
    assertHrPiiRouteAccess(def, req.ctx)
    assertMasterLogMutationGate(def, req.ctx)
    assertCan(req.ctx, def.module, 'create')
    const b = body<{ label?: string; filter?: Record<string, any> }>(req)
    const label = String(b.label ?? '').trim().slice(0, 200)
    if (!label) throw bad('Enter a custom value to create.')

    // Primary text title field (e.g. name, title, deal_name, company, unit_no, subject, code)
    const primaryCol =
      def.title.find(c => {
        const fd = def.fields.find(x => x.name === c)
        return fd && !fd.readonly && !fd.computed && fd.type !== 'ref' && fd.name !== def.numbering?.field
      }) ??
      def.fields.find(x => !x.readonly && !x.computed && x.type === 'text' && x.name !== def.numbering?.field)?.name
    if (!primaryCol) throw bad(`Quick-add is not available for ${def.label}.`)

    // Deduplicate strictly within caller's authorized scope (never leak out-of-branch/broker records via system:true)
    const existingScoped = listRecords(
      def,
      { filters: [{ field: primaryCol, op: 'eq', value: label }], pageSize: 5 },
      req.ctx,
      { lookup: true },
    ).rows.find(r => String(r[primaryCol] ?? '').toLowerCase() === label.toLowerCase())
    if (existingScoped) {
      return { id: existingScoped.id, label: existingScoped._title, created: false }
    }

    const payload: Record<string, any> = { [primaryCol]: label }
    // Apply caller refFilter values (e.g. { is_customer: 1 }, { property_id: 42 })
    if (b.filter && typeof b.filter === 'object') {
      for (const [k, v] of Object.entries(b.filter)) {
        const fd = def.fields.find(x => x.name === k)
        if (fd && !fd.readonly && !fd.computed && !fd.secret) payload[k] = v
      }
    }
    // Auto-generate short unique code when `code` is required & not auto-numbered
    const codeField = def.fields.find(x => x.name === 'code' && x.required && !x.readonly && x.name !== def.numbering?.field)
    if (codeField && !payload.code) {
      const base = label.replace(/[^A-Za-z0-9]+/g, '').toUpperCase().slice(0, 10) || 'CUST'
      let candidate = base
      let n = 1
      while (q.val(`SELECT 1 FROM ${qi(def.key)} WHERE lower(code) = lower(?) AND deleted_at IS NULL`, candidate)) {
        candidate = `${base.slice(0, 8)}${++n}`
      }
      payload.code = candidate
    }
    // Fill any other required writable fields with clean defaults
    for (const f of def.fields) {
      if (!f.required || f.readonly || f.computed || f.virtual || payload[f.name] !== undefined) continue
      if (f.default !== undefined && f.default !== null) continue
      if (f.type === 'select' && f.options?.length) payload[f.name] = optValue(f.options[0])
      else if (f.type === 'date') payload[f.name] = todayStr()
      else if (f.type === 'datetime') payload[f.name] = nowLocal()
      else if (f.type === 'bool') payload[f.name] = false
      else if (f.type === 'int' || f.type === 'number' || f.type === 'money' || f.type === 'percent') payload[f.name] = f.min ?? 0
      else if (f.type === 'ref' && f.ref) {
        const refRow = listRecords(getDef(f.ref), { pageSize: 1, sort: 'id', dir: 'asc' }, req.ctx, { lookup: true }).rows[0]
        if (refRow?.id) payload[f.name] = refRow.id
      } else if (f.type === 'text' || f.type === 'textarea') {
        payload[f.name] = label
      }
    }

    const created = createRecord(def, syncJobPipelinePayload(def, payload), req.ctx)
    reply.status(201)
    return { id: created.id, label: created._title, created: true }
  })

  // ------------------------------------------------------------ list
  app.get('/api/e/:entity', async (req) => {
    const def = guard(getDef((req.params as any).entity))
    assertHrPiiRouteAccess(def, req.ctx)
    const p = parseListParams(req.query as any)
    p.pageSize = Math.min(Math.max(1, Number(p.pageSize) || 25), 200)
    const res = listRecords(def, p, req.ctx)
    if (DLP_TRACKED_ENTITIES.has(def.key) && req.user && !req.user.party_id && !isOwnerSwkUser(req.user) && !isAdminSwkUser(req.user)) {
      const vol = trackDlpVolume(req.user.id, def.key, 'list', res.rows.length)
      if (vol > 200) checkBulkExportDlp(def.key, vol, req.ctx)
    }
    dubaiClocks(def, maskRecs(def, res.rows, req.ctx))
    res.rows = sanitizeCrudRowsForVault(def.key, res.rows, req.user)
    if (def.key === 'tasks') {
      res.rows = hydrateTasksWithFollowUps(res.rows)
    }
    return res
  })

  // ------------------------------------------------------------ export / template / import
  app.get('/api/e/:entity/export.csv', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req, reply) => {
    const def = guard(getDef((req.params as any).entity))
    assertHrPiiRouteAccess(def, req.ctx)
    assertCan(req.ctx, def.module, 'export')
    const p = parseListParams(req.query as any)
    const res = listRecords(def, { ...p, page: 1, pageSize: 2000 }, req.ctx)
    const cumRows = req.user ? trackDlpVolume(req.user.id, def.key, 'csv', res.rows.length) : res.rows.length
    checkBulkExportDlp(def.key, Math.max(res.rows.length, cumRows), req.ctx)
    dubaiClocks(def, maskRecs(def, res.rows, req.ctx))
    res.rows = sanitizeCrudRowsForVault(def.key, res.rows, req.user)
    const fields = def.fields.filter(f => !f.secret && !f.virtual && f.type !== 'json' && !f.hidden || f.list)
    const csv = toCsv(['ID', ...fields.map(f => f.label)], res.rows.map(r => [r.id, ...fields.map(f => cell(f, r))]))
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${def.key}-${todayStr()}.csv"`)
    return csv
  })
  app.get('/api/e/:entity/template.csv', async (req, reply) => {
    const def = guard(getDef((req.params as any).entity))
    assertHrPiiRouteAccess(def, req.ctx)
    assertCan(req.ctx, def.module, 'create')
    const fields = def.fields.filter(f => !f.secret && !f.virtual && !f.readonly && !f.computed && f.type !== 'json' && !f.hidden)
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${def.key}-import-template.csv"`)
    return toCsv(fields.map(f => f.label), [fields.map(f => (f.type === 'select' ? optValue(f.options![0]) : f.type === 'date' ? '2026-01-31' : f.type === 'bool' ? 'Yes' : f.type === 'ref' ? 'code or name' : ''))])
  })
  app.post('/api/e/:entity/import', async (req) => {
    const def = guard(getDef((req.params as any).entity))
    if (req.user?.party_id) throw forbidden('Portal users cannot import records')
    assertHrPiiRouteAccess(def, req.ctx)
    assertMasterLogMutationGate(def, req.ctx)
    assertCan(req.ctx, def.module, 'create')
    if (def.readonlyApi || def.children?.length) throw bad('This record type cannot be imported from CSV')
    const b = body<{ csv: string; dryRun?: boolean; force?: boolean }>(req)
    const fileHash = crypto.createHash('sha256').update(String(b.csv ?? '')).digest('hex')
    // Same file into the same record type twice would post every row twice; refuse unless the caller says so.
    const prior = !b.dryRun && !b.force ? q.get(`SELECT id, imported_at FROM import_batches WHERE entity = ? AND file_hash = ?`, def.key, fileHash) : null
    if (prior) throw new HttpError(409, `This exact file was already imported as batch #${prior.id} on ${showDates(dubaiTime(String(prior.imported_at)).slice(0, 10))}. Send force=true only if you really want the rows again.`)
    const rows = parseCsv(String(b.csv ?? ''))
    if (rows.length < 2) throw bad('The file has no data rows')
    if (rows.length > 5001) throw bad('Import is limited to 5,000 rows at a time')
    // HubSpot, Excel and portal exports use their own column names; translate the common ones, and join first + last name.
    const ALIAS: Record<string, string> = { 'phone number': 'phone', 'mobile phone number': 'phone', 'mobile number': 'phone', 'company name': 'company', 'email address': 'email' }
    const fi = rows[0].findIndex(h => /^first name$/i.test(h.trim())), li = rows[0].findIndex(h => /^last name$/i.test(h.trim()))
    if (def.key === 'leads' && fi >= 0 && !rows[0].some(h => /^(company|company \/ client name|client name)$/i.test(h.trim()))) {
      rows[0].push('company'); for (let r = 1; r < rows.length; r++) rows[r].push([rows[r][fi], li >= 0 ? rows[r][li] : ''].filter(Boolean).join(' ').trim())
    }
    const head = rows[0].map(h => { const k = h.trim().toLowerCase(); return ALIAS[k] ?? k })
    const fields = def.fields.filter(f => !f.secret && !f.virtual && !f.readonly && !f.computed && f.type !== 'json')
    const match = (h: string) => fields.find(f => f.label.toLowerCase() === h || f.name.toLowerCase() === h)
    const map = head.map(h => match(h) ?? match(RENAMED_LABELS[h] ?? ''))
    if (!map.some(Boolean)) throw bad('No columns matched. Download the template to see the expected column names.')
    const errors: { row: number; error: string }[] = []
    let created = 0
    for (let i = 1; i < rows.length; i++) {
      try {
        const payload: Record<string, any> = {}
        map.forEach((f, ci) => {
          if (!f) return
          const raw = (rows[i][ci] ?? '').trim()
          if (raw === '') return
          if (f.type === 'ref') { const id = resolveRef(f, raw); if (!id) throw bad(`${f.label}: "${raw}" not found`); payload[f.name] = id }
          else if (f.type === 'bool') payload[f.name] = /^(1|true|yes|y)$/i.test(raw)
          else if (f.type === 'select') { const o = (f.options ?? []).map(optValue).find(x => x.toLowerCase() === raw.toLowerCase()); if (!o) throw bad(`${f.label}: "${raw}" is not one of ${(f.options ?? []).map(optValue).join(', ')}`); payload[f.name] = o }
          else payload[f.name] = raw
        })
        if (b.dryRun) { tx(() => { const r = createRecord(def, payload, req.ctx); throw Object.assign(new Error('rollback'), { rolled: r }) }) }
        else { createRecord(def, payload, req.ctx); created++ }
      } catch (e: any) {
        if (e?.message === 'rollback') { created++; continue }
        errors.push({ row: i + 1, error: e?.message ?? String(e) })
      }
    }
    let batchId: number | null = null
    if (!b.dryRun) {
      q.run(`INSERT INTO import_batches (entity, file_hash, created, failed, imported_by, imported_at) VALUES (?,?,?,?,?,?) ON CONFLICT(entity, file_hash) DO UPDATE SET created = excluded.created, failed = excluded.failed, imported_at = excluded.imported_at`, def.key, fileHash, created, errors.length, req.user?.id ?? null, nowIso())
      batchId = q.val<number>(`SELECT id FROM import_batches WHERE entity = ? AND file_hash = ?`, def.key, fileHash) ?? null
    }
    // Failed rows come back as a CSV (original columns plus the reason) so they can be corrected and re-sent.
    const failedCsv = errors.length ? toCsv([...rows[0], 'import_error'], errors.map(e => [...rows[e.row - 1], e.error])) : null
    return { created, errors: errors.slice(0, 200), failed: errors.length, dryRun: !!b.dryRun, batchId, failedCsv }
  })

  // ------------------------------------------------------------ bulk
  app.post('/api/e/:entity/bulk', async (req) => {
    const def = guard(getDef((req.params as any).entity))
    if (req.user?.party_id) throw forbidden('Portal users cannot run bulk actions')
    assertHrPiiRouteAccess(def, req.ctx)
    assertMasterLogMutationGate(def, req.ctx)
    const b = body<{ ids: number[]; action: 'delete' | 'set'; field?: string; value?: any; reason?: string }>(req)
    if (!Array.isArray(b.ids) || !b.ids.length) throw bad('Select at least one record')
    if (b.ids.length > 500) throw bad('Bulk actions are limited to 500 records')
    if (b.action === 'set') {
      const f = def.fields.find(x => x.name === b.field && !x.secret && !x.readonly && !x.computed && !x.virtual)
      if (!f) throw bad('Invalid or non-editable bulk field')
    }
    const ok: number[] = [], failed: { id: number; error: string }[] = []
    for (const id of b.ids) {
      try {
        if (b.action === 'delete') requestDeleteOrExecute(def, Number(id), req.ctx, b.reason)
        else if (b.action === 'set' && b.field) updateRecord(def, Number(id), { [b.field]: b.value, __reason: b.reason }, req.ctx)
        else throw bad('Unknown bulk action')
        ok.push(id)
      } catch (e: any) { failed.push({ id, error: e?.message ?? String(e) }) }
    }
    return { ok: ok.length, failed }
  })

  // ------------------------------------------------------------ single record
  app.get('/api/e/:entity/:id', async (req) => {
    const p = req.params as any
    const def = guard(getDef(p.entity))
    assertHrPiiRouteAccess(def, req.ctx)
    const masked = dubaiClocks(def, maskRecs(def, [getRecord(def, idOf(p.id), req.ctx)], req.ctx))
    const sanitized = sanitizeCrudRowsForVault(def.key, masked, req.user)
    if (!sanitized.length) throw forbidden('This record is protected in Leads Vault')
    const rec = sanitized[0]
    if (def.key === 'tasks' && rec) {
      return hydrateTasksWithFollowUps([rec])[0]
    }
    return rec
  })
  // Party blocks for print documents (invoices, quotations, …): { [party_id]: { name, address… } }
  app.get('/api/print/:entity/:id/parties', async (req) => {
    const p = req.params as any
    const def = guard(getDef(p.entity))
    assertHrPiiRouteAccess(def, req.ctx)
    const row = getRecord(def, idOf(p.id), req.ctx, { children: false })
    const cols = def.fields.filter(f => f.type === 'ref' && f.ref === 'parties').map(f => f.name)
    if (!cols.length) return {}
    const ids = [...new Set(cols.map(c => row[c]).filter((v): v is number => Number.isInteger(Number(v)) && Number(v) > 0).map(Number))]
    if (!ids.length) return {}
    const rows = q.all(`SELECT id, code, name, legal_name, contact_person, address1, address2, city, state, po_box, phone, email, website, trn, country_id FROM parties WHERE deleted_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`, ...ids)
    maskRecs(getDef('parties'), rows, req.ctx)
    const countryIds = [...new Set(rows.map(r => r.country_id).filter(Boolean))] as number[]
    const countryNames = countryIds.length ? Object.fromEntries(q.all(`SELECT id, name FROM countries WHERE id IN (${countryIds.map(() => '?').join(',')})`, ...countryIds).map((c: any) => [c.id, c.name])) : {}
    const out: Record<string, any> = {}
    for (const r of rows) out[r.id] = { ...r, _labels: { country_id: countryNames[r.country_id] ?? null } }
    return out
  })
  // ------------------------------------------------------------ offline sync
  // The web app queues these field-work saves while offline and replays them here. Each action carries a client-made key:
  // a replay returns the stored result instead of creating the record again, and an edit made on a stale version is reported as a conflict.
  const OFFLINE_ENTITIES = new Set(['inspections', 'viewings', 'property_visits', 'snagging_items', 'activities'])
  app.post('/api/sync/actions', async (req) => {
    if (req.user?.party_id) throw forbidden('Offline sync is available to company staff only')
    const uid = req.user!.id
    const b = body<{ device_id?: string; actions: { key: string; op: 'create' | 'update'; entity: string; id?: number; payload: Record<string, any>; queued_at?: string }[] }>(req)
    if (!Array.isArray(b.actions) || b.actions.length > 100) throw bad('Send between 1 and 100 actions')
    const results: any[] = []
    for (const a of b.actions) {
      const key = String(a?.key ?? '')
      if (!/^[\w-]{8,80}$/.test(key)) { results.push({ key, status: 'rejected', error: 'Invalid action key' }); continue }
      const scopedKey = `u${uid}:${key}`
      const prior = q.get(`SELECT result_json FROM offline_sync_queue_log WHERE user_id = ? AND idempotency_key IN (?, ?)`, uid, scopedKey, key)
      if (prior) { results.push({ ...JSON.parse(prior.result_json), key, replay: true }); continue }
      let result: any
      try {
        if (!OFFLINE_ENTITIES.has(a.entity)) throw bad('This record type cannot be saved offline')
        const def = guard(getDef(a.entity))
        if (a.op === 'create') result = { status: 'synced', id: tx(() => createRecord(def, a.payload ?? {}, req.ctx)).id }
        else if (a.op === 'update') result = { status: 'synced', id: tx(() => updateRecord(def, idOf(a.id), a.payload ?? {}, req.ctx)).id }
        else throw bad('Unknown operation')
      } catch (e: any) {
        result = { status: e?.status === 409 ? 'conflict' : 'rejected', error: e?.message ?? String(e) }
      }
      q.run(`INSERT INTO offline_sync_queue_log (idempotency_key, user_id, device_id, action_type, payload_json, result_json, queued_at, synced_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
        scopedKey, uid, String(b.device_id ?? '').slice(0, 80) || null, `${a.op}:${a.entity}`, JSON.stringify(a.payload ?? {}), JSON.stringify(result), a.queued_at ?? nowIso(), nowIso())
      results.push({ ...result, key })
    }
    return { results }
  })

  app.post('/api/e/:entity', async (req, reply) => {
    const def = guard(getDef((req.params as any).entity))
    assertHrPiiRouteAccess(def, req.ctx)
    assertMasterLogMutationGate(def, req.ctx)
    const rec = createRecord(def, syncJobPipelinePayload(def, body(req)), req.ctx)
    reply.status(201)
    return dubaiClocks(def, [rec])[0]
  })
  app.put('/api/e/:entity/:id', async (req) => {
    const p = req.params as any
    const def = guard(getDef(p.entity))
    assertHrPiiRouteAccess(def, req.ctx)
    assertMasterLogMutationGate(def, req.ctx)
    // A masked field comes back as the placeholder; sending it back must not overwrite the real value.
    const b = syncJobPipelinePayload(def, body<Record<string, any>>(req))
    for (const f of maskedFieldsFor(def, req.ctx)) if (b[f] === MASK) delete b[f]
    return dubaiClocks(def, maskRecs(def, [updateRecord(def, idOf(p.id), b, req.ctx)], req.ctx))[0]
  })
  app.delete('/api/e/:entity/:id', async (req) => {
    const p = req.params as any
    const qs = (req.query ?? {}) as any
    const b = (req.body ?? {}) as any
    const def = guard(getDef(p.entity))
    assertHrPiiRouteAccess(def, req.ctx)
    assertMasterLogMutationGate(def, req.ctx)
    const reason = String(b?.reason ?? qs?.reason ?? req.ctx.auditReason ?? '').trim() || undefined
    const recycle = qs?.recycle === '1' || b?.recycle === true || req.ctx.recycleBin
    return requestDeleteOrExecute(def, idOf(p.id), { ...req.ctx, recycleBin: recycle }, reason)
  })
}
export type { Ctx }
