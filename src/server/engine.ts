import { syncWorkQueues } from './domain/work'
import { recordScopeSql } from './domain/deal-scope'
import { isPg,db,q,qi,tx,currentDb,inDemo,type Row } from './db'
import { ENTITIES } from '../shared/entities'
import { dubaiTime } from '../shared/dates'
import { recordTitle,optValue,type EntityDef,type FieldDef,type Action } from '../shared/types'
import { bad,conflict,forbidden,fromCents,nowIso,nowLocal,notFound,safeJson,todayStr,toCents,HttpError,clamp } from './util'
import { getSetting } from './settings'
import { hooksFor,type HookArgs } from './hooks'
import { runAutomations } from './automation'
import { emitWebhooks } from './webhooks'
import { emitChange } from './changefeed'
import { notifyLeadership } from './notify'
import {
isRestrictedStaffUser,
RESTRICTED_STAFF_PERMISSIONS,
RESTRICTED_STAFF_ALLOWED_ENTITIES,
RESTRICTED_STAFF_SELF_SCOPED_ENTITIES,
RESTRICTED_HR_PII_ENTITIES,
canViewEmployeeRecords,
canAccessDocumentTemplates,
canAccessShabibsCorner,
isAdminSwkUser,
isOwnerSwkUser,
} from './staff-access'
import { canUserViewAttachment } from './domain/user-documents'

export type Perms = '*' | Record<string, string[]>
export interface SessionUser {
  id: number; name: string; email: string; role_id: number | null; role_name: string; permissions: Perms
  branch_id: number | null; party_id: number | null; apiKey?: boolean
}
export interface Ctx { vendorServiceTransition?: 'confirm' | 'reset'; jobTransition?: 'close' | 'reopen'; user: SessionUser | null; ip?: string; system?: boolean; auditReason?: string; recycleBin?: boolean; after?: (() => void)[] }
export const SYSTEM_CTX: Ctx = { user: null, system: true }

export type Rec = Record<string, any>

// ------------------------------------------------------------------ permissions
export function can(user: SessionUser | null, module: string, action: Action): boolean {
  if (!user) return false
  // Hard workspace isolation: demo presenter account can NEVER pass authorization checks outside demo DB.
  if (String(user.email || '').trim().toLowerCase() === 'demo@swkpropertiesuae.com' && !inDemo()) return false
  const p = user.permissions
  // Current AI tools read company-wide data. Limit them to company-wide users,
  // Operations Manager, and Independent brokerage advisor (scoped via ai/policy.ts).
  if (module === 'ai' && ((p !== '*' && user.role_name !== 'Manager' && user.role_name !== 'Independent') || user.party_id || isRestrictedStaffUser(user))) return false
  if (!user.party_id && isRestrictedStaffUser(user)) {
    const allowed = RESTRICTED_STAFF_PERMISSIONS[module]
    return !!allowed && (allowed.includes('*') || allowed.includes(action))
  }
  if (p === '*') return true
  const m = p[module]
  return !!m && (m.includes('*') || m.includes(action))
}
export function assertCan(ctx: Ctx, module: string, action: Action) {
  if (ctx.system) return
  if (!can(ctx.user, module, action)) throw forbidden(`You do not have ${action} access to ${module}`)
}

// Portal users (customers) are restricted to their own company's records.
const SCOPE: Record<string, string> = {
  jobs: 'client_id', invoices: 'party_id', quotations: 'customer_id', receipts: 'party_id', parties: 'id', tickets: 'customer_id', contracts: 'party_id', owner_statements: 'owner_id', mandates: 'owner_id', leases: 'tenant_id', transactions: 'buyer_id', maintenance: 'tenant_id|landlord_id|vendor_id',
}

// ------------------------------------------------------------------ custom fields
const cfCaches = new WeakMap<object, Record<string, FieldDef[]>>()
export function invalidateCustomFields() { cfCaches.delete(currentDb()) }
export function customFieldsFor(entity: string): FieldDef[] {
  let cfCache = cfCaches.get(currentDb())
  if (!cfCache) {
    cfCache = {}
    cfCaches.set(currentDb(), cfCache)
    for (const r of q.all(`SELECT * FROM custom_fields WHERE deleted_at IS NULL ORDER BY sort, id`)) {
      const allowed = ['number', 'money', 'percent', 'bool', 'date', 'datetime', 'select', 'textarea', 'phone', 'email', 'url']
      const type = (allowed.includes(r.type) ? r.type : 'text') as FieldDef['type']
      const f: FieldDef = { name: r.name, label: r.label, type, required: !!r.required, section: String(r.section || '').trim() || 'Custom fields', list: !!r.show_in_list, help: r.help || undefined }
      if (type === 'select') f.options = String(r.options ?? '').split(',').map((s: string) => s.trim()).filter(Boolean)
      ;(cfCache[r.entity] ??= []).push(f)
    }
  }
  return cfCache[entity] ?? []
}

export function getDef(key: string): EntityDef {
  const d = ENTITIES[key]
  if (!d) throw notFound(`Unknown record type "${key}"`)
  return d
}

// ------------------------------------------------------------------ conversion
const stored = (def: EntityDef) => def.fields.filter(f => !f.virtual)

function toDb(f: FieldDef, v: any): any {
  if (v === undefined || v === null || v === '') return null
  switch (f.type) {
    case 'money': return toCents(v)
    case 'bool': return v ? 1 : 0
    case 'json': return JSON.stringify(v)
    case 'int': case 'ref': return Math.trunc(Number(v))
    case 'number': case 'percent': return Number(v)
    default: return String(v)
  }
}
function fromDb(f: FieldDef, v: any): any {
  if (v === null || v === undefined) return null
  switch (f.type) {
    case 'money': return fromCents(v)
    case 'bool': return !!v
    case 'json': return safeJson(v, null)
    default: return v
  }
}

export function rowToApi(def: EntityDef, row: Row, light = false): Rec {
  const out: Rec = { id: row.id }
  for (const f of def.fields) {
    if (f.secret || f.writeOnly || f.virtual || (light && f.heavy)) continue
    out[f.name] = fromDb(f, row[f.name])
  }
  out.version = row.version; out.created_at = row.created_at; out.updated_at = row.updated_at; out.created_by = row.created_by; out.updated_by = row.updated_by
  if (def.customFields) out.custom = safeJson(row.custom, {})
  return out
}

// ------------------------------------------------------------------ validation
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** System / ledger / regulatory state-machine select fields that must stay within their canonical enum values. */
const STRICT_SELECT_FIELDS: Record<string, ReadonlySet<string>> = {
  automation_rules: new Set(['trigger', 'action', 'operator']),
  ai_agents: new Set(['autonomy', 'schedule']),
  accounts: new Set(['type']),
  vat_codes: new Set(['category']),
  job_charges: new Set(['kind']),
  dld_filings: new Set(['status']),
  aml_reports: new Set(['status']),
  invoices: new Set(['status', 'doc_type']),
  bills: new Set(['status']),
  journal_entries: new Set(['status']),
}
const HAS_ZONE = /T.*(Z|[+-]\d{2}:?\d{2})$/i
function coerceIn(f: FieldDef, v: any, entityKey?: string): any {
  if (v === undefined) return undefined
  if (v === null || v === '') return null
  switch (f.type) {
    case 'text': case 'textarea': case 'phone': return String(v).trim().slice(0, f.maxLength ?? (f.type === 'textarea' ? 20000 : 1000))
    case 'email': { const s = String(v).trim().toLowerCase(); if (!EMAIL.test(s)) throw bad(`${f.label}: invalid e-mail address`); return s }
    case 'url': { const s = String(v).trim(); if (!/^(?:https?:\/\/[^\s]+|\/(?![\/\\])[^\s]*)$/i.test(s)) throw bad(`${f.label}: must start with http://, https://, or a site-relative path (/…)`); return s }
    case 'int': { const n = Number(v); if (!Number.isFinite(n) || !Number.isInteger(n)) throw bad(`${f.label}: must be a whole number`); return n }
    case 'number': case 'percent': case 'money': {
      const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v)
      if (!Number.isFinite(n)) throw bad(`${f.label}: must be a number`)
      if (f.min !== undefined && n < f.min) throw bad(`${f.label}: minimum ${f.min}`)
      if (f.max !== undefined && n > f.max) throw bad(`${f.label}: maximum ${f.max}`)
      return n
    }
    case 'date': { const s = String(v).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) throw bad(`${f.label}: invalid date`); return s }
    case 'datetime': {
      const s = String(v).replace(' ', 'T')
      if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?/.test(s) || isNaN(Date.parse(s.slice(0, 10)))) throw bad(`${f.label}: invalid date/time`)
      // A value with a zone is an exact moment. Server stamps keep it; fields people fill in hold Dubai clock time.
      if (HAS_ZONE.test(s)) { if (Number.isNaN(Date.parse(s))) throw bad(`${f.label}: invalid date/time`); return f.readonly ? new Date(s).toISOString() : dubaiTime(s) }
      return s.length === 10 ? s + 'T00:00' : s.slice(0, 16)
    }
    case 'bool': return v === true || v === 1 || v === '1' || v === 'true' || v === 'on' || v === 'yes' || v === 'Yes'
    case 'select': {
      const s = String(v).trim().slice(0, f.maxLength ?? 200)
      if (!s) return null
      const strict = Boolean(entityKey && STRICT_SELECT_FIELDS[entityKey]?.has(f.name))
      if (strict) {
        const ok = (f.options ?? []).map(optValue)
        if (!ok.includes(s)) throw bad(`${f.label}: "${s}" is not a valid option`)
      }
      return s
    }
    case 'ref': { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw bad(`${f.label}: invalid reference`); return n }
    case 'json': return v
  }
}

function defaultValue(f: FieldDef, ctx: Ctx): any {
  const d = f.default
  if (d === undefined || d === null) return f.type === 'bool' ? false : undefined
  if (d === 'today') return todayStr()
  if (d === 'now') return nowLocal()
  if (d === 'me') return ctx.user?.id
  return d
}

// ------------------------------------------------------------------ labels
export function titleCols(def: EntityDef): string[] {
  const names = new Set<string>(def.title)
  if (def.titleFmt) for (const m of def.titleFmt.matchAll(/\{(\w+)\}/g)) names.add(m[1])
  return [...names].filter(n => def.fields.some(f => f.name === n))
}

/** Resolve display labels for ids of an entity (bounded recursion depth to prevent reference loops). */
export function labelsFor(entityKey: string, ids: number[], depth = 0): Map<number, string> {
  const out = new Map<number, string>()
  if (depth > 3) return out
  const uniq = [...new Set(ids.filter(n => Number.isInteger(n) && n > 0))]
  if (!uniq.length) return out
  const def = ENTITIES[entityKey]
  if (!def) return out
  const cols = titleCols(def)
  const sel = ['id', ...cols].map(qi).join(',')
  const nestedIds: Record<string, number[]> = {}
  const rows: Row[] = []
  for (let i = 0; i < uniq.length; i += 400) {
    const chunk = uniq.slice(i, i + 400)
    rows.push(...q.all(`SELECT ${sel}, deleted_at FROM ${qi(entityKey)} WHERE id IN (${chunk.map(() => '?').join(',')})`, ...chunk))
  }
  for (const r of rows) for (const c of cols) {
    const f = def.fields.find(x => x.name === c)!
    if (f.type === 'ref' && r[c]) (nestedIds[f.ref!] ??= []).push(r[c])
  }
  const nested: Record<string, Map<number, string>> = {}
  for (const [k, v] of Object.entries(nestedIds)) nested[k] = labelsFor(k, v, depth + 1)
  for (const r of rows) {
    const lab: Record<string, string> = {}
    for (const c of cols) {
      const f = def.fields.find(x => x.name === c)!
      if (f.type === 'ref') lab[c] = nested[f.ref!]?.get(r[c]) ?? ''
    }
    const rec: Rec = {}
    for (const c of cols) rec[c] = fromDb(def.fields.find(x => x.name === c)!, r[c])
    rec.id = r.id
    const t = recordTitle(def, rec, lab)
    out.set(r.id, r.deleted_at ? `${t} (deleted)` : t)
  }
  return out
}

export function attachLabels(def: EntityDef, recs: Rec[]) {
  const refs = def.fields.filter(f => f.type === 'ref' && !f.secret)
  const byEntity: Record<string, number[]> = {}
  for (const r of recs) for (const f of refs) if (r[f.name]) (byEntity[f.ref!] ??= []).push(r[f.name])
  const maps: Record<string, Map<number, string>> = {}
  for (const [k, ids] of Object.entries(byEntity)) maps[k] = labelsFor(k, ids)
  for (const r of recs) {
    const lab: Record<string, string> = {}
    for (const f of refs) if (r[f.name]) lab[f.name] = maps[f.ref!]?.get(r[f.name]) ?? `#${r[f.name]}`
    r._labels = lab
    r._title = recordTitle(def, r, lab)
  }
}

// ------------------------------------------------------------------ numbering
export function nextSeq(key: string): number {
  q.run(`INSERT INTO sequences(key, value) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET value = sequences.value + 1`, key)
  return q.val<number>(`SELECT value FROM sequences WHERE key = ?`, key)!
}
export function formatNumber(key: string, pattern: string, tokens: Record<string, string>, date: string): string {
  const d = date || todayStr()
  const base: Record<string, string> = { YYYY: d.slice(0, 4), YY: d.slice(2, 4), MM: d.slice(5, 7), DD: d.slice(8, 10), ...tokens }
  let pad = 4
  const withoutSeq = pattern.replace(/\{seq:(\d+)\}/, (_m, n) => { pad = Number(n); return '\u0000' }).replace(/\{(\w+)\}/g, (_m, t) => base[t] ?? '')
  // The sequence key keeps its historical NUL marker on SQLite (changing it would restart numbering); PostgreSQL text cannot hold NUL.
  const seq = nextSeq(`${key}|${isPg ? withoutSeq.replace('\u0000', '{seq}') : withoutSeq}`)
  return withoutSeq.replace('\u0000', String(seq).padStart(pad, '0'))
}

// ------------------------------------------------------------------ filters
export interface Filter { field: string; op: string; value?: any }
export interface ListParams { q?: string; page?: number; pageSize?: number; sort?: string; dir?: string; filters?: Filter[]; ids?: number[]; includeDeleted?: boolean }

const likeEsc = (s: string) => s.replace(/[\\%_]/g, m => '\\' + m)

// Searchable titles can be numbers (revision/original number). Both dialects
// support CAST AS TEXT; PostgreSQL cannot apply ILIKE directly to a bigint.
const searchCol = (name: string) => `CAST(${qi(name)} AS TEXT)`

// Opt-in record scoping: roles listed in the branch_scoped_roles setting (comma separated) only see rows of their own branch, plus rows with no branch.
function branchScope(def: EntityDef, ctx: Ctx): number | null {
  const u = ctx.user
  if (ctx.system || !u || u.party_id || !u.branch_id || !def.fields.some(f => f.name === 'branch_id')) return null
  const roles = String(getSetting('branch_scoped_roles') || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
  return roles.includes(u.role_name.toLowerCase()) ? u.branch_id : null
}

export const MASK = '••••'
/** Fields named in the masked_fields setting ("employees.basic_salary, parties.passport_no") show as •••• to everyone except administrators. */
export function maskedFieldsFor(def: EntityDef, ctx: Ctx): string[] {
  const u = ctx.user
  if (ctx.system || !u || u.permissions === '*' || can(u, 'admin', 'edit')) return []
  return String(getSetting('masked_fields') || '').split(',').map(x => x.trim().split('.')).filter(x => x[0] === def.key && x[1]).map(x => x[1])
}
export function maskRecs(def: EntityDef, recs: Rec[], ctx: Ctx): Rec[] {
  const f = maskedFieldsFor(def, ctx)
  if (f.length) for (const r of recs) for (const n of f) if (r[n] !== null && r[n] !== undefined && r[n] !== '') r[n] = MASK
  return recs
}

/** What leaves the server in lists, forms and exports: every date-and-time field as Dubai clock time. */
export function dubaiClocks(def: EntityDef, recs: Rec[]): Rec[] {
  for (const f of def.fields) if (f.type === 'datetime') for (const r of recs) if (typeof r[f.name] === 'string' && HAS_ZONE.test(r[f.name])) r[f.name] = dubaiTime(r[f.name])
  return recs
}

function refSearchSubquery(f: FieldDef, op: string, value: any): { sql: string; args: any[] } | null {
  const rdef = ENTITIES[f.ref!]
  if (!rdef) return null
  const cols = [...new Set([...titleCols(rdef).filter(c => rdef.fields.find(x => x.name === c)?.type !== 'ref'), ...rdef.fields.filter(x => x.search && x.type !== 'ref').map(x => x.name)])]
  if (!cols.length) return null
  const v = likeEsc(String(value))
  const pat = op === 'starts' ? `${v}%` : op === 'ends' ? `%${v}` : op === 'eq' ? v : `%${v}%`
  return { sql: `${qi(f.name)} IN (SELECT id FROM ${qi(rdef.key)} WHERE ${cols.map(c => `${searchCol(c)} LIKE ? ESCAPE '\\'`).join(' OR ')})`, args: cols.map(() => pat) }
}

function buildWhere(def: EntityDef, p: ListParams, ctx: Ctx): { where: string; args: any[] } {
  const cl: string[] = []; const args: any[] = []
  if (!p.includeDeleted) cl.push('deleted_at IS NULL')
  if (p.ids?.length) {
    const safeIds = p.ids.slice(0, 500)
    cl.push(`id IN (${safeIds.map(() => '?').join(',')})`)
    args.push(...safeIds)
  }
  const bs = branchScope(def, ctx)
  if (bs) { cl.push('(branch_id = ? OR branch_id IS NULL)'); args.push(bs) }
  const scope = ctx.user?.party_id && !ctx.system ? SCOPE[def.key] : undefined
  if (ctx.user?.party_id && !ctx.system) {
    if (!scope) { cl.push('1=0') } else { const cols = scope.split('|'); cl.push('(' + cols.map(c => `${qi(c)} = ?`).join(' OR ') + ')'); args.push(...cols.map(() => ctx.user!.party_id)) }
  }
  if(!ctx.system&&def.key==='work_items'){
    const sources=Object.values(ENTITIES).filter(e=>can(ctx.user,e.module,'view')&&!(RESTRICTED_HR_PII_ENTITIES.has(e.key)&&!canViewEmployeeRecords(ctx.user))).map(e=>e.key)
    if(!sources.length)cl.push('1=0');else{cl.push(`source_entity IN (${sources.map(()=>'?').join(',')})`);args.push(...sources)}
  }
  if (!ctx.system && def.key === 'attachments' && ctx.user && !ctx.user.party_id) {
    const uid = Number(ctx.user.id ?? 0)
    if (!canAccessShabibsCorner(ctx.user)) {
      const ownerOnly = ['closing_forensic_dossiers', 'shabib_commission_expenses', 'privacy_fast_track_jobs', 'privacy_fast_track_invoices', 'privacy_fast_track_docs']
      cl.push(`(link_entity IS NULL OR link_entity = '' OR link_entity NOT IN (${ownerOnly.map(() => '?').join(',')}))`)
      args.push(...ownerOnly)
    }
    if (!canViewEmployeeRecords(ctx.user)) {
      const myEmps = ownEmployeeIds(ctx.user)
      const empCond = myEmps.length
        ? `(link_entity = 'employees' AND link_id IN (${myEmps.map(() => '?').join(',')})) OR (link_entity = 'payslips' AND link_id IN (SELECT id FROM payslips WHERE deleted_at IS NULL AND employee_id IN (${myEmps.map(() => '?').join(',')})))`
        : '1=0'
      const hrEntities = [...RESTRICTED_HR_PII_ENTITIES]
      cl.push(`(link_entity IS NULL OR link_entity = '' OR link_entity NOT IN (${hrEntities.map(() => '?').join(',')}) OR ${empCond})`)
      args.push(...hrEntities, ...myEmps, ...myEmps)
    }
    if (!canViewEmployeeRecords(ctx.user) && !isOwnerSwkUser(ctx.user) && !isAdminSwkUser(ctx.user) && !can(ctx.user, 'admin', 'view')) {
      cl.push(`(link_entity != 'users' OR link_id = ? OR created_by = ?)`)
      args.push(uid, uid)
    }
    cl.push(`(COALESCE(link_entity, '') != 'inside-chat' OR created_by = ?)`)
    args.push(uid)
  }
  if(!ctx.system&&def.key==='shift_handovers'&&!can(ctx.user,'admin','view')){cl.push('(from_user_id=? OR to_user_id=?)');args.push(ctx.user?.id??0,ctx.user?.id??0)}
  if (!ctx.system && ctx.user && !ctx.user.party_id && isRestrictedStaffUser(ctx.user)) {
    if (!RESTRICTED_STAFF_ALLOWED_ENTITIES.has(def.key)) {
      cl.push('1=0')
    } else if (RESTRICTED_STAFF_SELF_SCOPED_ENTITIES.has(def.key)) {
      const uid = ctx.user.id ?? 0
      const uemail = (ctx.user.email || '').toLowerCase()
      const hasUserIdCol = def.fields.some(f => f.name === 'user_id')
      if (hasUserIdCol) {
        cl.push(`(user_id = ? OR employee_id IN (SELECT id FROM employees WHERE (user_id = ? OR lower(email) = ?) AND deleted_at IS NULL))`)
        args.push(uid, uid, uemail)
      } else {
        cl.push(`employee_id IN (SELECT id FROM employees WHERE (user_id = ? OR lower(email) = ?) AND deleted_at IS NULL)`)
        args.push(uid, uemail)
      }
    }
  }
  if (!ctx.system && ctx.user && !ctx.user.party_id) {
    const mine = recordScopeSql(ctx.user, def.key)
    if (mine) cl.push(mine)
  }
  const masked = new Set(maskedFieldsFor(def, ctx))
  if (p.q && p.q.trim()) {
    const cols = [...new Set([...def.fields.filter(f => f.search && f.type !== 'ref').map(f => f.name), ...titleCols(def).filter(c => def.fields.find(x => x.name === c)?.type !== 'ref')])].filter(c => !masked.has(c))
    const term = `%${likeEsc(p.q.trim())}%`
    if (cols.length) { cl.push('(' + cols.map(c => `${searchCol(c)} LIKE ? ESCAPE '\\'`).join(' OR ') + ')'); args.push(...cols.map(() => term)) }
  }
  for (const flt of (p.filters ?? []).slice(0, 30)) {
    if (masked.has(flt.field)) continue
    const f = def.fields.find(x => x.name === flt.field && !x.secret)
    const sys = ['id', 'created_at', 'updated_at'].includes(flt.field)
    if (!f && !sys) continue
    const col = qi(flt.field)
    const type = f?.type ?? 'text'
    const raw = flt.value
    const val = (v: any) => (f ? toDb(f, v) : v)
    // "On", "on or after", "on or before" a day: a stored moment counts for its day in Dubai.
    const byDay = (type === 'datetime' || flt.field === 'created_at' || flt.field === 'updated_at') && /^(\d{4}-\d{2}-\d{2}|\.\.)+$/.test([raw].flat().join('..'))
    const at = byDay ? `dubai_day(${col})` : col
    switch (flt.op) {
      case 'null': cl.push(`(${col} IS NULL OR CAST(${col} AS TEXT) = '')`); break
      case 'notnull': cl.push(`(${col} IS NOT NULL AND CAST(${col} AS TEXT) <> '')`); break
      case 'eq': case '=': case undefined as any:
        if (raw === undefined || raw === '') break
        if (type === 'ref' && typeof raw === 'string' && !/^\d+$/.test(raw)) { const s = refSearchSubquery(f!, 'eq', raw); if (s) { cl.push(s.sql); args.push(...s.args) } }
        else { cl.push(`${at} = ?`); args.push(val(raw)) }
        break
      case 'ne': if (raw === undefined || raw === '') break; cl.push(`(${col} IS NULL OR ${col} <> ?)`); args.push(val(raw)); break
      case 'contains': case 'starts': case 'ends': {
        if (raw === undefined || raw === '') break
        if (type === 'ref' && f) { const s = refSearchSubquery(f, flt.op, raw); if (s) { cl.push(s.sql); args.push(...s.args) } break }
        const v = likeEsc(String(raw))
        cl.push(`CAST(${col} AS TEXT) LIKE ? ESCAPE '\\'`); args.push(flt.op === 'starts' ? `${v}%` : flt.op === 'ends' ? `%${v}` : `%${v}%`)
        break
      }
      case 'gt': case 'gte': case 'lt': case 'lte': {
        if (raw === undefined || raw === '') break
        const opMap: Record<string, string> = { gt: '>', gte: '>=', lt: '<', lte: '<=' }
        cl.push(`${at} ${opMap[flt.op]} ?`); args.push(val(raw)); break
      }
      case 'in': {
        const arr = (Array.isArray(raw) ? raw : String(raw ?? '').split(',')).map(x => String(x).trim()).filter(Boolean)
        if (!arr.length) break
        cl.push(`${col} IN (${arr.map(() => '?').join(',')})`); args.push(...arr.map(x => val(x)))
        break
      }
      case 'between': {
        const [a, b] = Array.isArray(raw) ? raw : String(raw ?? '').split('..')
        if (a) { cl.push(`${at} >= ?`); args.push(val(a)) }
        if (b) { cl.push(`${at} <= ?`); args.push(val(b)) }
        break
      }
    }
  }
  return { where: cl.length ? 'WHERE ' + cl.join(' AND ') : '', args }
}

const AI_ADMIN_ENTITIES = new Set(['ai_agents', 'ai_runs', 'ai_actions', 'voice_calls'])

function assertSpecialEntityAccess(def: EntityDef, ctx: Ctx) {
  if (ctx.system) return
  if (RESTRICTED_HR_PII_ENTITIES.has(def.key) && !canViewEmployeeRecords(ctx.user)) {
    throw forbidden('Access restricted: HR, payroll, salary, and staff visa records are only accessible to Owner, Admin, Operations Manager, and HR.')
  }
  if (def.key === 'doc_templates' && !canAccessDocumentTemplates(ctx.user)) {
    throw forbidden('Access restricted: Document templates are restricted to Owner, Admin, HR, and Office Admin.')
  }
  if (AI_ADMIN_ENTITIES.has(def.key)) {
    const u = ctx.user
    if (!u || u.party_id || isRestrictedStaffUser(u) || (u.permissions !== '*' && u.role_name !== 'Manager')) {
      throw forbidden('Access restricted: AI employee governance and voice logs require executive leadership privileges.')
    }
  }
}

function ownEmployeeIds(user: SessionUser): number[] {
  const uemail = (user.email || '').toLowerCase()
  return q.all<{ id: number }>(
    `SELECT id FROM employees WHERE (user_id = ? OR lower(email) = ?) AND deleted_at IS NULL`,
    user.id,
    uemail,
  ).map(r => r.id)
}

// ------------------------------------------------------------------ read
export function listRecords(def: EntityDef, p: ListParams, ctx: Ctx, opts: { lookup?: boolean } = {}) {
  assertSpecialEntityAccess(def, ctx)
  if (!ctx.system && ctx.user && !ctx.user.party_id && isRestrictedStaffUser(ctx.user)) {
    if (!RESTRICTED_STAFF_ALLOWED_ENTITIES.has(def.key)) {
      throw forbidden('Access restricted: Your account has access only to Attendance, Company Manual, Market Pulse, and General features.')
    }
  } else if (!opts.lookup) {
    assertCan(ctx, def.module, 'view')
  }
  const { where, args } = buildWhere(def, p, ctx)
  const masked = new Set(maskedFieldsFor(def, ctx))
  const page = Math.max(1, Math.trunc(p.page ?? 1))
  const maxPage = ctx.system ? 100000 : 2000
  const pageSize = clamp(Math.trunc(p.pageSize ?? 25), 1, maxPage)
  const requestedSort = p.sort && !masked.has(p.sort) ? p.sort : undefined
  const sortField = def.fields.find(f => f.name === requestedSort && !f.secret && !f.virtual)?.name ?? (['id', 'created_at', 'updated_at'].includes(requestedSort ?? '') ? requestedSort : undefined) ?? def.defaultSort?.field ?? 'id'
  const dir = (p.dir ?? (requestedSort ? 'asc' : def.defaultSort?.dir ?? 'desc')).toLowerCase() === 'asc' ? 'ASC' : 'DESC'
  const total = q.val<number>(`SELECT COUNT(*) FROM ${qi(def.key)} ${where}`, ...args) ?? 0
  const rows = q.all(`SELECT * FROM ${qi(def.key)} ${where} ORDER BY ${qi(sortField)} ${dir}, id DESC LIMIT ? OFFSET ?`, ...args, pageSize, (page - 1) * pageSize)
  const recs = rows.map(r => rowToApi(def, r, true))
  attachLabels(def, recs)
  if(def.key==='shift_handovers'&&!ctx.system)recs.forEach(r=>redactHandover(r,ctx))
  if (!ctx.system) maskRecs(def, recs, ctx)
  return { rows: recs, total, page, pageSize }
}

function redactHandover(r:Rec,ctx:Ctx){
 const snap=r.snapshot;if(!snap||typeof snap!=='object')return
 const readable=(i:Rec)=>can(ctx.user,getDef(i.source_entity).module,'view')&&!(RESTRICTED_HR_PII_ENTITIES.has(i.source_entity)&&!canViewEmployeeRecords(ctx.user))
 const items=(snap.items??[]).filter(readable),issues=(snap.critical_issues??[]).filter(readable)
 r.snapshot={...snap,items,critical_issues:issues,jobs:can(ctx.user,'sales','view')?snap.jobs:[],pending_communications:can(ctx.user,'admin','view')?snap.pending_communications:[]}
 r.snapshot.hidden_items=(snap.items??[]).length-items.length
}

export function getRecord(def: EntityDef, id: number, ctx: Ctx, opts: { children?: boolean | Record<string, boolean | object>; includeDeleted?: boolean; unmask?: boolean } = {}): Rec {
  assertSpecialEntityAccess(def, ctx)
  if (!ctx.system && ctx.user && !ctx.user.party_id && isRestrictedStaffUser(ctx.user)) {
    if (!RESTRICTED_STAFF_ALLOWED_ENTITIES.has(def.key)) {
      throw forbidden('Access restricted: Your account has access only to Attendance, Company Manual, Market Pulse, and General features.')
    }
  } else {
    assertCan(ctx, def.module, 'view')
  }
  const row = q.get(`SELECT * FROM ${qi(def.key)} WHERE id = ?`, id)
  if (!row || (row.deleted_at && !opts.includeDeleted)) throw notFound()
  const bs = branchScope(def, ctx)
  if (bs && row.branch_id && row.branch_id !== bs) throw notFound()
  const scope = ctx.user?.party_id && !ctx.system ? SCOPE[def.key] : undefined
  if (ctx.user?.party_id && !ctx.system && (!scope || !scope.split('|').some(c => row[c] === ctx.user!.party_id))) throw notFound()
  if (!ctx.system && ctx.user && !ctx.user.party_id && isRestrictedStaffUser(ctx.user) && RESTRICTED_STAFF_SELF_SCOPED_ENTITIES.has(def.key)) {
    const myEmps = ownEmployeeIds(ctx.user)
    const hasUserIdCol = def.fields.some(f => f.name === 'user_id')
    const ownsByUser = hasUserIdCol && Number(row.user_id) === ctx.user.id
    const ownsByEmp = row.employee_id != null && myEmps.includes(Number(row.employee_id))
    if (!ownsByUser && !ownsByEmp) throw notFound()
  }
  if(!ctx.system&&def.key==='work_items'&&(!can(ctx.user,getDef(row.source_entity).module,'view')||(RESTRICTED_HR_PII_ENTITIES.has(row.source_entity)&&!canViewEmployeeRecords(ctx.user))))throw notFound()
  if (!ctx.system && def.key === 'attachments' && ctx.user && !ctx.user.party_id) {
    if (!canUserViewAttachment(row, ctx.user)) {
      throw forbidden('Access restricted: you do not have permission to view this document.')
    }
  }
  if(!ctx.system&&def.key==='shift_handovers'&&!can(ctx.user,'admin','view')&&row.from_user_id!==ctx.user?.id&&row.to_user_id!==ctx.user?.id)throw notFound()
  if (!ctx.system && ctx.user && !ctx.user.party_id) {
    const mine = recordScopeSql(ctx.user, def.key)
    if (mine && !q.val(`SELECT 1 FROM ${qi(def.key)} WHERE id = ? AND ${mine}`, id)) throw notFound()
  }
  const rec = rowToApi(def, row)
  attachLabels(def, [rec])
  if(def.key==='shift_handovers'&&!ctx.system)redactHandover(rec,ctx)
  if(['bills','payments','quotations','purchase_orders'].includes(def.key)) rec._approval=q.get(`SELECT r.*,u.name requested_by_name FROM approval_requests r LEFT JOIN users u ON u.id=r.requested_by WHERE r.entity=? AND r.record_id=? AND r.status='Pending'`,def.key,id) ?? null
  if (opts.children !== false && def.children?.length) rec.children = loadChildren(def, id)
  if (!ctx.system && !opts.unmask) maskRecs(def, [rec], ctx)
  return rec
}

export function loadChildren(def: EntityDef, id: number): Record<string, Rec[]> {
  const out: Record<string, Rec[]> = {}
  for (const c of def.children ?? []) {
    const cdef = ENTITIES[c.entity]
    const rows = q.all(`SELECT * FROM ${qi(c.entity)} WHERE ${qi(c.fk)} = ? AND deleted_at IS NULL ORDER BY ${cdef.fields.some(f => f.name === 'seq') ? 'seq,' : ''} id`, id)
    const recs = rows.map(r => rowToApi(cdef, r))
    attachLabels(cdef, recs)
    out[c.key] = recs
  }
  return out
}

export function findOne(entity: string, where: string, ...args: any[]): Rec | null {
  const def = getDef(entity)
  const row = q.get(`SELECT * FROM ${qi(entity)} WHERE deleted_at IS NULL AND (${where}) LIMIT 1`, ...args)
  return row ? rowToApi(def, row) : null
}

// ------------------------------------------------------------------ write
function assertRefs(def: EntityDef, rec: Rec, old?: Rec | null) {
  for (const f of def.fields) {
    if (f.type !== 'ref' || !rec[f.name]) continue
    const unchanged = old != null && old[f.name] != null && Number(old[f.name]) === Number(rec[f.name])
    const ok = unchanged
      ? q.val<number>(`SELECT 1 FROM ${qi(f.ref!)} WHERE id = ?`, rec[f.name])
      : q.val<number>(`SELECT 1 FROM ${qi(f.ref!)} WHERE id = ? AND deleted_at IS NULL`, rec[f.name])
    if (!ok) throw bad(`${f.label}: referenced record no longer exists`)
  }
}
function assertUnique(def: EntityDef, rec: Rec, id: number | null) {
  for (const f of def.fields) {
    if (!f.unique || rec[f.name] === null || rec[f.name] === undefined || rec[f.name] === '') continue
    const dup = q.val<number>(`SELECT id FROM ${qi(def.key)} WHERE ${qi(f.name)} = ? AND deleted_at IS NULL AND id <> ? LIMIT 1`, toDb(f, rec[f.name]), id ?? 0)
    if (dup) throw conflict(`${f.label} "${rec[f.name]}" already exists`)
  }
}

/** Apply client payload to a record, honouring field flags. */
function applyPayload(def: EntityDef, base: Rec, payload: Rec, isNew: boolean, ctx: Ctx) {
  const out: Rec = { ...base }
  const masked = new Set(isNew ? [] : maskedFieldsFor(def, ctx))
  for (const f of def.fields) {
    if (f.secret) continue
    const writable = !f.readonly && !f.computed && !f.virtual
    if (f.virtual) { if (payload[f.name] !== undefined) out[f.name] = payload[f.name]; continue }
    if (!writable && !ctx.system) continue
    if (payload[f.name] !== undefined) {
      if (masked.has(f.name) && payload[f.name] === MASK) continue
      out[f.name] = coerceIn(f, payload[f.name], def.key)
    }
  }
  if (isNew) for (const f of def.fields) if (out[f.name] === undefined || (out[f.name] === null && !f.computed && f.default !== undefined && payload[f.name] === undefined)) {
    const d = defaultValue(f, ctx)
    if (d !== undefined && !f.virtual) out[f.name] = coerceIn(f, d, def.key)
  }
  return out
}

function checkRequired(def: EntityDef, rec: Rec) {
  for (const f of def.fields) {
    if (!f.required || f.virtual || f.computed) continue
    const v = rec[f.name]
    if (v === null || v === undefined || v === '') throw bad(`${f.label} is required`, { field: f.name })
  }
}

function validateCustom(def: EntityDef, incoming: any, previous: Rec = {}): Rec {
  if (!def.customFields) return {}
  const defs = customFieldsFor(def.key)
  const out: Rec = { ...previous }
  if (incoming && typeof incoming === 'object') for (const f of defs) if (incoming[f.name] !== undefined) {
    const v = coerceIn(f, incoming[f.name])
    if (v === null) delete out[f.name]; else out[f.name] = v
  }
  for (const f of defs) if (f.required && (out[f.name] === undefined || out[f.name] === null || out[f.name] === '')) throw bad(`${f.label} is required`)
  return out
}

function writeRow(def: EntityDef, rec: Rec, ctx: Ctx, id: number | null, customJson: string | null, expectedVersion?: number): number {
  const now = nowIso(); const uid = ctx.user?.id ?? null
  const fields = stored(def)
  const wf = fields.filter(f => !(f.secret && rec[f.name] === undefined))
  if (id === null) {
    const cols = [...wf.map(f => f.name), 'custom', 'version', 'created_at', 'updated_at', 'created_by', 'updated_by']
    const vals = [...wf.map(f => toDb(f, rec[f.name])), customJson, 1, now, now, uid, uid]
    return q.insert(`INSERT INTO ${qi(def.key)} (${cols.map(qi).join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...vals)
  }
  const sets = [...wf.map(f => `${qi(f.name)} = ?`), 'custom = ?', 'version = version + 1', 'updated_at = ?', 'updated_by = ?']
  const vals = [...wf.map(f => toDb(f, rec[f.name])), customJson, now, uid]
  const res = db.prepare(`UPDATE ${qi(def.key)} SET ${sets.join(',')} WHERE id = ? ${expectedVersion ? 'AND version = ?' : ''}`).run(...vals, id, ...(expectedVersion ? [expectedVersion] : []))
  if (res.changes === 0) throw conflict('This record was changed by someone else. Reload and try again.')
  return id
}

/** Strip server-owned keys from client supplied child rows. */
function sanitizeChildren(def: EntityDef, incoming: any, ctx: Ctx): Record<string, Rec[]> {
  const out: Record<string, Rec[]> = {}
  if (!incoming || typeof incoming !== 'object') return out
  for (const c of def.children ?? []) {
    const rows = incoming[c.key]
    if (!Array.isArray(rows)) continue
    const cdef = ENTITIES[c.entity]
    out[c.key] = rows.map((raw: Rec) => {
      const row: Rec = {}
      if (raw.id) row.id = Number(raw.id)
      for (const f of cdef.fields) {
        if (f.secret || f.virtual || raw[f.name] === undefined) continue
        if ((f.readonly || f.computed) && !ctx.system) continue
        row[f.name] = raw[f.name]
      }
      return row
    })
  }
  return out
}

function saveChildren(def: EntityDef, parentId: number, incoming: Record<string, Rec[]>, ctx: Ctx, changed: Record<string, [number, number]>) {
  for (const c of def.children ?? []) {
    const rows = incoming[c.key]
    if (!Array.isArray(rows)) continue
    const cdef = ENTITIES[c.entity]
    const existing = q.all(`SELECT id FROM ${qi(c.entity)} WHERE ${qi(c.fk)} = ? AND deleted_at IS NULL`, parentId).map(r => r.id as number)
    const keep = new Set<number>()
    let seq = 0
    let touched = false
    for (const raw of rows) {
      seq++
      const rid = raw.id && existing.includes(Number(raw.id)) ? Number(raw.id) : null
      const base: Rec = rid ? rowToApi(cdef, q.get(`SELECT * FROM ${qi(c.entity)} WHERE id = ?`, rid)!) : {}
      const rec: Rec = { ...base }
      for (const f of cdef.fields) {
        if (f.secret || f.virtual) continue
        if (raw[f.name] !== undefined) rec[f.name] = coerceIn(f, raw[f.name], cdef.key)
      }
      rec[c.fk] = parentId
      if (cdef.fields.some(f => f.name === 'seq') && !rec.seq) rec.seq = seq
      if (!rid) for (const f of cdef.fields) if (rec[f.name] === undefined) { const d = defaultValue(f, ctx); if (d !== undefined) rec[f.name] = coerceIn(f, d, cdef.key) }
      checkRequired(cdef, rec)
      assertRefs(cdef, rec)
      if (rid) {
        const before = JSON.stringify(base)
        const after = JSON.stringify({ ...base, ...rec })
        if (before !== after) touched = true
        writeRow(cdef, rec, ctx, rid, null); keep.add(rid)
      } else { keep.add(writeRow(cdef, rec, ctx, null, null)); touched = true }
    }
    const drop = existing.filter(i => !keep.has(i))
    for (const i of drop) q.run(`DELETE FROM ${qi(c.entity)} WHERE id = ?`, i)
    if (drop.length || touched) changed[c.key] = [existing.length, rows.length]
  }
}

function auditLog(ctx: Ctx, def: EntityDef, id: number, action: string, changes: any, label: string) {
  if (def.key === 'custom_fields') invalidateCustomFields()
  q.run(`INSERT INTO audit_log(at, user_id, user_name, entity, record_id, record_label, action, changes, ip) VALUES (?,?,?,?,?,?,?,?,?)`,
    nowIso(), ctx.user?.id ?? null, ctx.user?.name ?? 'System', def.key, id, label, action, changes ? JSON.stringify(changes) : null, ctx.ip ?? null)
}
export const audit = auditLog

function diffRecords(def: EntityDef, a: Rec, b: Rec): Record<string, [any, any]> {
  const d: Record<string, [any, any]> = {}
  for (const f of def.fields) {
    if (f.secret || f.writeOnly || f.virtual) continue
    const x = a[f.name] ?? null, y = b[f.name] ?? null
    if (JSON.stringify(x) !== JSON.stringify(y)) d[f.name] = [x, y]
  }
  return d
}

function fireHooks(phase: 'beforeSave' | 'afterSave', args: HookArgs) {
  const h = hooksFor(args.def.key)
  h[phase]?.(args)
}

export function createRecord(def: EntityDef, payload: Rec, ctx: Ctx): Rec {
  assertSpecialEntityAccess(def, ctx)
  if (!ctx.system && ctx.user && !ctx.user.party_id && isRestrictedStaffUser(ctx.user) && !RESTRICTED_STAFF_SELF_SCOPED_ENTITIES.has(def.key)) {
    throw forbidden('Access restricted: Your account has access only to Attendance, Company Manual, Market Pulse, and General features.')
  }
  assertCan(ctx, def.module, 'create')
  if (def.readonlyApi && !ctx.system) throw forbidden('This record type is read-only')
  if (def.child && !ctx.system) throw forbidden('Edit this through its parent record')
  if (!ctx.system && ctx.user?.party_id && !SCOPE[def.key]) throw forbidden('Portal accounts cannot create this record type')
  const after: (() => void)[] = []
  const c2: Ctx = { ...ctx, after }
  const result = tx(() => {
    let rec = applyPayload(def, {}, payload, true, c2)
    // Enforce self-ownership on restricted staff self-scoped records
    if (!ctx.system && ctx.user && !ctx.user.party_id && isRestrictedStaffUser(ctx.user) && RESTRICTED_STAFF_SELF_SCOPED_ENTITIES.has(def.key)) {
      const myEmps = ownEmployeeIds(ctx.user)
      if (def.fields.some(f => f.name === 'user_id')) rec.user_id = ctx.user.id
      if (def.fields.some(f => f.name === 'employee_id')) {
        if (rec.employee_id && !myEmps.includes(Number(rec.employee_id))) throw forbidden('You can only submit records for your own employee profile')
        if (!rec.employee_id && myEmps[0]) rec.employee_id = myEmps[0]
      }
    }
    // Enforce portal party_id lock on create
    if (!ctx.system && ctx.user?.party_id) {
      const scopeCols = (SCOPE[def.key] || '').split('|').filter(Boolean)
      if (scopeCols.length === 1 && scopeCols[0] !== 'id') {
        rec[scopeCols[0]] = ctx.user.party_id
      } else if (scopeCols.length > 1 && !scopeCols.some(c => Number(rec[c]) === ctx.user!.party_id)) {
        rec[scopeCols[0]] = ctx.user.party_id
      }
    }
    if(def.key==='purchase_orders' && !ctx.system && rec.status!=='Draft') throw bad('New purchase orders must start as drafts')
    const children = sanitizeChildren(def, payload.children, c2)
    const h = hooksFor(def.key)
    h.beforeSave?.({ def, rec, old: null, children, isNew: true, ctx: c2 })
    checkRequired(def, rec)
    assertRefs(def, rec)
    assertUnique(def, rec, null)
    if (def.numbering && !rec[def.numbering.field]) {
      const tokens = h.tokens?.(rec) ?? {}
      rec[def.numbering.field] = formatNumber(def.key, def.numbering.pattern, tokens, h.numberDate?.(rec) ?? todayStr())
    }
    const custom = validateCustom(def, payload.custom)
    const id = writeRow(def, rec, c2, null, Object.keys(custom).length ? JSON.stringify(custom) : null)
    rec.id = id
    const ch: Record<string, [number, number]> = {}
    saveChildren(def, id, children, c2, ch)
    // let hooks recompute from persisted children (totals etc.)
    fireHooks('afterSave', { def, rec, old: null, children, isNew: true, ctx: c2 })
    const fresh = getRecord(def, id, SYSTEM_CTX)
    const label = fresh._title
    auditLog(c2, def, id, 'create', null, label)
    after.push(() => emitWebhooks(def.key + '.created', fresh))
    after.push(() => emitChange(def.key, def.module, id, 'create'))
    syncWorkQueues(def.key,fresh)
    runAutomations(def.key, 'created', fresh, null)
    return ctx.system ? fresh : maskRecs(def, [{ ...fresh }], c2)[0]
  })
  after.forEach(fn => { try { fn() } catch { /* post-commit side effects must not fail the request */ } })
  return result
}

export function updateRecord(def: EntityDef, id: number, payload: Rec, ctx: Ctx): Rec {
  assertSpecialEntityAccess(def, ctx)
  if (!ctx.system && ctx.user && !ctx.user.party_id && isRestrictedStaffUser(ctx.user) && !RESTRICTED_STAFF_SELF_SCOPED_ENTITIES.has(def.key)) {
    throw forbidden('Access restricted: Your account has access only to Attendance, Company Manual, Market Pulse, and General features.')
  }
  assertCan(ctx, def.module, 'edit')
  if (def.readonlyApi && !ctx.system) throw forbidden('This record type is read-only')
  if (def.child && !ctx.system) throw forbidden('Edit this through its parent record')
  const after: (() => void)[] = []
  const c2: Ctx = { ...ctx, after }
  const result = tx(() => {
    const oldFull = getRecord(def, id, ctx, { children: true, unmask: true })
    const old = { ...oldFull }
    if (payload.version !== undefined && Number(payload.version) !== old.version && !ctx.system) throw conflict('This record was changed by someone else. Reload and try again.')
    const rec = applyPayload(def, old, payload, false, c2)
    // Prevent restricted staff from reassigning self-scoped records to another employee/user
    if (!ctx.system && ctx.user && !ctx.user.party_id && isRestrictedStaffUser(ctx.user) && RESTRICTED_STAFF_SELF_SCOPED_ENTITIES.has(def.key)) {
      if (def.fields.some(f => f.name === 'user_id')) rec.user_id = old.user_id ?? ctx.user.id
      if (def.fields.some(f => f.name === 'employee_id')) rec.employee_id = old.employee_id
    }
    // Prevent portal users from reassigning records out of their party scope
    if (!ctx.system && ctx.user?.party_id) {
      const scopeCols = (SCOPE[def.key] || '').split('|').filter(Boolean)
      for (const col of scopeCols) {
        if (col !== 'id' && old[col] === ctx.user.party_id) rec[col] = ctx.user.party_id
      }
    }
    if (def.key === 'purchase_orders' && !ctx.system && rec.status === 'Approved' && old.status !== 'Approved') throw bad('Use the independent approval workflow')
    if (['bills','payments','quotations','purchase_orders'].includes(def.key)) {
      const changing = Object.keys(payload).some(k => !['version','approval_status','status'].includes(k) && JSON.stringify(payload[k]) !== JSON.stringify(old[k]))
      if (changing && (old.approval_status === 'Approved' || (def.key === 'purchase_orders' && old.status === 'Approved'))) {
        if (def.key === 'purchase_orders') rec.status = 'Draft'
        else rec.approval_status = 'Not required'
      }
      if(changing && (old.approval_status==='Pending' || (def.key==='purchase_orders' && old.status==='Pending approval'))) {
        if(def.key==='purchase_orders') rec.status='Draft'
        else rec.approval_status='Not required'
      }
      if (changing) q.run(`UPDATE approval_requests SET status='Superseded',decided_at=? WHERE entity=? AND record_id=? AND status='Pending'`,nowIso(),def.key,id)
    }
    const children = sanitizeChildren(def, payload.children, c2)
    const h = hooksFor(def.key)
    h.beforeSave?.({ def, rec, old, children, isNew: false, ctx: c2 })
    checkRequired(def, rec)
    assertRefs(def, rec, old)
    assertUnique(def, rec, id)
    const custom = def.customFields ? validateCustom(def, payload.custom, old.custom ?? {}) : {}
    const expectedVersion = !ctx.system && payload.version !== undefined ? Number(payload.version) : undefined
    writeRow(def, rec, c2, id, def.customFields && Object.keys(custom).length ? JSON.stringify(custom) : null, expectedVersion)
    const ch: Record<string, [number, number]> = {}
    saveChildren(def, id, children, c2, ch)
    fireHooks('afterSave', { def, rec, old, children, isNew: false, ctx: c2 })
    const fresh = getRecord(def, id, SYSTEM_CTX)
    const d = diffRecords(def, old, fresh)
    delete d.updated_at
    const changes: Rec = { ...d }
    if (Object.keys(ch).length) changes._children = ch
    const reason = String(payload?.__reason ?? ctx.auditReason ?? '').trim()
    if (reason && Object.keys(changes).length) changes._reason = reason
    if (Object.keys(changes).length) {
      auditLog(c2, def, id, 'update', changes, fresh._title)
      if (!ctx.system && reason) {
        after.push(() => notifyLeadership(
          `Record Edited: ${def.label} (${fresh._title})`,
          `${ctx.user?.name ?? 'User'} (${ctx.user?.role_name ?? 'Staff'}) edited ${def.label} "${fresh._title}". Reason: ${reason}`,
          `/e/${def.key}/${id}`,
          'audit',
        ))
      }
    }
    after.push(() => emitWebhooks(def.key + '.updated', fresh))
    after.push(() => emitChange(def.key, def.module, id, 'update'))
    syncWorkQueues(def.key,fresh)
    if (Object.keys(changes).length) runAutomations(def.key, 'updated', fresh, old, d)
    return ctx.system ? fresh : maskRecs(def, [{ ...fresh }], c2)[0]
  })
  after.forEach(fn => { try { fn() } catch { /* ignore */ } })
  return result
}

/** Internal helper for server logic: patch fields without client restrictions (still audited, hooks run). */
export function patchRecord(def: EntityDef, id: number, patch: Rec, ctx: Ctx): Rec {
  return updateRecord(def, id, patch, { ...ctx, system: true, user: ctx.user })
}

function referencedBy(def: EntityDef, id: number): { entity: string; label: string; count: number }[] {
  const out: { entity: string; label: string; count: number }[] = []
  const childKeys = new Set((def.children ?? []).map(c => c.entity))
  for (const other of Object.values(ENTITIES)) {
    if (childKeys.has(other.key)) continue
    for (const f of other.fields) {
      if (f.type === 'ref' && f.ref === def.key) {
        const n = q.val<number>(`SELECT COUNT(*) FROM ${qi(other.key)} WHERE ${qi(f.name)} = ? AND deleted_at IS NULL`, id) ?? 0
        if (n) out.push({ entity: other.key, label: other.plural, count: n })
      }
    }
  }
  return out
}

export function deleteRecord(def: EntityDef, id: number, ctx: Ctx) {
  assertSpecialEntityAccess(def, ctx)
  assertCan(ctx, def.module, 'delete')
  if ((def.noDelete || def.readonlyApi || def.child) && !ctx.system) throw forbidden(`${def.plural} cannot be deleted${def.noDelete ? ' — cancel or void them instead' : ''}`)
  const reason = String(ctx.auditReason ?? '').trim()
  tx(() => {
    const rec = getRecord(def, id, ctx, { children: false })
    const used = referencedBy(def, id)
    if (used.length) throw conflict(`Cannot delete: used by ${used.map(u => `${u.count} ${u.label}`).join(', ')}`)
    hooksFor(def.key).beforeDelete?.({ def, rec, ctx })
    const now = nowIso()
    // free unique values so they can be reused
    q.run(`UPDATE ${qi(def.key)} SET deleted_at = ?, updated_at = ?, updated_by = ?, version = version + 1 WHERE id = ?`, now, now, ctx.user?.id ?? null, id)
    auditLog(ctx, def, id, 'delete', reason ? { _reason: reason } : null, rec._title)
    q.run(`DELETE FROM record_likes WHERE entity = ? AND record_id = ?`, def.key, id)
    if (!ctx.system && reason) {
      notifyLeadership(
        `Record Deleted: ${def.label} (${rec._title})`,
        `${ctx.user?.name ?? 'Owner'} deleted ${def.label} "${rec._title}". Reason: ${reason}`,
        `/admin/audit`,
        'audit',
      )
    }
  })
  emitWebhooks(def.key + '.deleted', { id })
  emitChange(def.key, def.module, id, 'delete')
}

/**
 * Route non-Owner deletions (or explicit recycle-bin deletions) to the Pending Delete Bin (`recycle_bin_requests`)
 * with mandatory reason & instant alerts to leadership. Only Supreme Owner (or demo Admin inside demo) may delete directly.
 */
export function requestDeleteOrExecute(def: EntityDef, id: number, ctx: Ctx, explicitReason?: string): { ok: true; pending_owner_approval?: boolean; queued_for_owner_approval?: boolean; bin_request_id?: number; recycle_request?: Rec; message?: string } {
  assertSpecialEntityAccess(def, ctx)
  assertCan(ctx, def.module, 'delete')
  if ((def.noDelete || def.readonlyApi || def.child) && !ctx.system) throw forbidden(`${def.plural} cannot be deleted${def.noDelete ? ' — cancel or void them instead' : ''}`)

  const reason = String(explicitReason ?? ctx.auditReason ?? '').trim()
  const isOwner = isOwnerSwkUser(ctx.user) || (inDemo() && String(ctx.user?.email || '').toLowerCase() === 'demo@swkpropertiesuae.com')
  const sendToBin = Boolean(ctx.recycleBin || (!ctx.system && !isOwner))

  if (sendToBin) {
    if (!reason || reason.length < 3) {
      throw bad('A specific reason is required to delete a record. Your request will be sent to leadership and held in the Pending Delete Bin until Owner approval.')
    }
    return tx(() => {
      const rec = getRecord(def, id, ctx, { children: false })
      const used = referencedBy(def, id)
      if (used.length) throw conflict(`Cannot delete: used by ${used.map(u => `${u.count} ${u.label}`).join(', ')}`)
      hooksFor(def.key).beforeDelete?.({ def, rec, ctx })
      // Strip any secret/writeOnly/heavy fields from the stored snapshot
      const safeSnap: Rec = { id: rec.id, _title: rec._title }
      for (const f of def.fields) {
        if (f.secret || f.writeOnly || f.heavy || f.virtual) continue
        if (rec[f.name] !== undefined) safeSnap[f.name] = rec[f.name]
      }
      const existingPending = q.get<{ id: number }>(
        `SELECT id FROM recycle_bin_requests WHERE entity_key = ? AND record_id = ? AND status = 'Pending Owner Approval' AND deleted_at IS NULL`,
        def.key,
        id,
      )
      const binDef = getDef('recycle_bin_requests')
      const requesterLabel = `${ctx.user?.name ?? 'Staff'} (${ctx.user?.role_name ?? 'User'})`
      const binRec = existingPending
        ? updateRecord(binDef, existingPending.id, { reason, requested_by: ctx.user?.id ?? null, requested_by_name: requesterLabel, requested_at: nowIso(), record_snapshot: safeSnap }, SYSTEM_CTX)
        : createRecord(binDef, {
            entity_key: def.key,
            record_id: id,
            record_label: rec._title,
            reason,
            requested_by: ctx.user?.id ?? null,
            requested_by_name: requesterLabel,
            requested_at: nowIso(),
            alerted_owner_manager_it: true,
            status: 'Pending Owner Approval',
            record_snapshot: safeSnap,
          }, SYSTEM_CTX)
      auditLog(ctx, def, id, 'delete_pending_bin', { _reason: reason, bin_request_id: binRec.id, status: 'Pending Owner Approval' }, rec._title)
      notifyLeadership(
        `Pending Delete Request: ${def.label} (${rec._title})`,
        `${ctx.user?.name ?? 'Staff'} (${ctx.user?.role_name ?? 'User'}) requested to delete ${def.label} "${rec._title}". Reason: "${reason}". Pending Owner approval in Recycle Bin.`,
        `/recycle-bin`,
        'approval',
      )
      return {
        ok: true as const,
        pending_owner_approval: true,
        queued_for_owner_approval: true,
        bin_request_id: binRec.id,
        recycle_request: binRec,
        message: 'Placed in Pending Delete Bin. Leadership has been notified; the record will only be deleted once Owner approves.',
      }
    })
  }

  deleteRecord(def, id, { ...ctx, auditReason: reason || ctx.auditReason })
  return { ok: true }
}

/** Insert a row without running hooks (used by server logic for child tables such as job_events). */
export function insertRow(def: EntityDef, rec: Rec, ctx: Ctx = SYSTEM_CTX): number {
  for (const f of def.fields) if (rec[f.name] === undefined) { const d = defaultValue(f, ctx); if (d !== undefined) rec[f.name] = d }
  return writeRow(def, rec, ctx, null, null)
}

// ------------------------------------------------------------------ thousands of records at once
/** Every statement is a trip to the database, and the whole OS waits for it: a list with thousands of rows is saved in blocks. */
const BLOCK = 100
function insertBlocks(table: string, cols: string[], rows: any[][]) {
  for (let i = 0; i < rows.length; i += BLOCK) {
    const part = rows.slice(i, i + BLOCK)
    q.run(`INSERT INTO ${qi(table)} (${cols.map(qi).join(',')}) VALUES ${part.map(() => `(${cols.map(() => '?').join(',')})`).join(',')}`, ...part.flat())
  }
}
const systemRow = (def: EntityDef, values: Rec, isNew: boolean): Rec => {
  const rec = applyPayload(def, {}, values, isNew, SYSTEM_CTX)
  for (const f of def.fields) if (f.secret && values[f.name] !== undefined) rec[f.name] = values[f.name] // server-only columns
  return rec
}
/** New records with checked values. The caller checks references, and calls recordsSaved with the ids afterwards. */
export function createRecords(def: EntityDef, payloads: Rec[], ctx: Ctx) {
  const fields = stored(def), now = nowIso(), uid = ctx.user?.id ?? null
  insertBlocks(def.key, [...fields.map(f => f.name), 'version', 'created_at', 'updated_at', 'created_by', 'updated_by'], payloads.map(p => {
    const rec = systemRow(def, p, true)
    checkRequired(def, rec)
    return [...fields.map(f => toDb(f, rec[f.name])), 1, now, now, uid, uid]
  }))
}
/** Changes only the given columns, one statement per different set of values. */
export function changeRecords(def: EntityDef, ids: number[], values: Rec, ctx: Ctx) {
  const rec = systemRow(def, values, false), fields = stored(def).filter(f => rec[f.name] !== undefined)
  for (let i = 0; i < ids.length; i += BLOCK) {
    const part = ids.slice(i, i + BLOCK)
    q.run(`UPDATE ${qi(def.key)} SET ${fields.map(f => `${qi(f.name)} = ?`).join(',')}, version = version + 1, updated_at = ?, updated_by = ? WHERE id IN (${part.map(() => '?').join(',')})`, ...fields.map(f => toDb(f, rec[f.name])), nowIso(), ctx.user?.id ?? null, ...part)
  }
}
export interface SavedRecord { id: number; label: string; action: 'create' | 'update'; changes: Record<string, [any, any]> | null }
/** History of all of them, and the automation rules and webhooks when there are any. */
export function recordsSaved(def: EntityDef, saved: SavedRecord[], ctx: Ctx) {
  if (!saved.length) return
  insertBlocks('audit_log', ['at', 'user_id', 'user_name', 'entity', 'record_id', 'record_label', 'action', 'changes', 'ip'], saved.map(s => [nowIso(), ctx.user?.id ?? null, ctx.user?.name ?? 'System', def.key, s.id, s.label, s.action, s.changes ? JSON.stringify(s.changes) : null, ctx.ip ?? null]))
  if (q.val(`SELECT 1 FROM automation_rules WHERE entity = ? AND active = 1 AND deleted_at IS NULL LIMIT 1`, def.key) || q.val(`SELECT 1 FROM webhooks WHERE active = 1 AND deleted_at IS NULL LIMIT 1`)) for (const s of saved) {
    const rec = getRecord(def, s.id, SYSTEM_CTX), event = s.action === 'create' ? 'created' : 'updated'
    emitWebhooks(`${def.key}.${event}`, rec)
    runAutomations(def.key, event, rec, null, s.changes ?? undefined)
  }
}

export { HttpError }

