/** Expenses, on the website and in the app: money a person spent for the company, and money one staff member owes another. */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { emitChange } from '../changefeed'
import { config, dirs } from '../config'
import { q } from '../db'
import { peopleFor, scopedDb } from '../domain/deal-scope'
import { expenseAction } from '../domain/finance'
import { can, createRecord, getDef, patchRecord } from '../engine'
import { persistUpload, removeStored } from '../integrations/storage'
import { notify, notifyRole } from '../notify'
import { bad, forbidden, fromCents, HttpError, notFound, nowIso, toCents, todayStr } from '../util'
import { isOwnerSwkUser, recordVisibility } from '../../shared/swk-staff-access'
import { BLOCKED_UPLOAD_EXTS, sendStoredAttachment, verifyFileMagicBytes } from './files'
import { idOf, uploadName } from './helpers'

export const EXPENSE_CATEGORIES = ['Travel', 'Fuel', 'Client entertainment', 'Meals', 'Communication', 'Office supplies', 'Accommodation', 'Marketing', 'Training', 'Other']

export const staffOnly = (req: FastifyRequest) => {
  const u = req.user
  if (!u) throw new HttpError(401, 'Please sign in')
  if (u.party_id || (u as any).apiKey) throw forbidden('Company staff access required')
  return u
}
const nameOf = (id: unknown) => String(q.val(`SELECT COALESCE(NULLIF(name, ''), email) FROM users WHERE id = ?`, id) ?? '')
const claimantOf = (e: any) => Number(q.val(`SELECT user_id FROM employees WHERE id = ?`, e.employee_id) ?? 0) || Number(e.created_by)
const isApprover = (u: any) => recordVisibility(u) !== 'own' && can(u, 'finance', 'approve')

/** Claims between staff this user may see: his own two sides; the Manager's when both people are in his departments; all for Owner and Admin. */
export function staffClaims(u: any): any[] {
  const rows = q.all<any>(`SELECT * FROM staff_claims WHERE deleted_at IS NULL ORDER BY claim_date DESC, id DESC`)
  if (recordVisibility(u) === 'all') return rows
  const mine = new Set(peopleFor(u).map(p => p.id))
  return rows.filter(c => [c.from_user_id, c.to_user_id].some(x => Number(x) === Number(u.id)) || (mine.has(Number(c.from_user_id)) && mine.has(Number(c.to_user_id))))
}
export const companyExpenses = (u: any) => scopedDb(u).all<any>(`SELECT * FROM expenses WHERE deleted_at IS NULL ORDER BY expense_date DESC, id DESC`)

const companyRow = (u: any, e: any) => {
  const who = claimantOf(e), mine = who === Number(u.id), approver = isApprover(u)
  const actions = [
    ...(e.status === 'Submitted' && approver && (!mine || isOwnerSwkUser(u)) ? ['approve', 'reject'] : []),
    ...(e.status === 'Approved' && mine && !e.claimed_on ? ['claim'] : []),
    ...(e.status === 'Approved' && approver && !mine && ![e.approver_id, e.created_by].map(Number).includes(Number(u.id)) ? ['pay'] : []),
    ...(['Submitted', 'Rejected', 'Draft'].includes(e.status) && mine ? ['cancel'] : []),
  ]
  return {
    kind: 'company' as const, id: Number(e.id), no: String(e.expense_no ?? ''), date: String(e.expense_date), from: nameOf(who), fromId: who, to: 'Company', category: String(e.category ?? ''), description: String(e.description ?? ''),
    amount: fromCents(e.amount), status: e.status === 'Submitted' ? 'Waiting' : e.status === 'Approved' && e.claimed_on ? 'Claimed' : String(e.status), reply: String(e.notes ?? '').trim(), receipt: Boolean(e.receipt), claimedOn: e.claimed_on ?? null, paidOn: e.paid_on ?? null, mine, actions,
  }
}
const staffRow = (u: any, c: any) => {
  const from = Number(c.from_user_id) === Number(u.id), to = Number(c.to_user_id) === Number(u.id)
  return {
    kind: 'staff' as const, id: Number(c.id), no: `SC${c.id}`, date: String(c.claim_date), from: nameOf(c.from_user_id), fromId: Number(c.from_user_id), to: nameOf(c.to_user_id), category: String(c.category), description: String(c.description),
    amount: fromCents(c.amount), status: String(c.status), reply: String(c.reply), receipt: Boolean(c.receipt), claimedOn: String(c.claim_date), paidOn: c.settled_at ?? null, mine: from || to,
    actions: [...(to && c.status === 'Waiting' ? ['accept', 'decline'] : []), ...(from && c.status === 'Accepted' ? ['received'] : []), ...(from && ['Waiting', 'Declined'].includes(c.status) ? ['cancel'] : [])],
  }
}

export default async function (app: FastifyInstance) {
  app.get('/api/v1/expenses', async req => {
    const u = staffOnly(req)
    return {
      company: companyExpenses(u).map(e => companyRow(u, e)), staff: staffClaims(u).map(c => staffRow(u, c)),
      seesOthers: recordVisibility(u) !== 'own', categories: EXPENSE_CATEGORIES,
      // Names only: anyone may claim from any colleague.
      people: q.all<any>(`SELECT id, name, email FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL AND id <> ? ORDER BY name`, u.id).map(p => ({ id: Number(p.id), name: String(p.name || p.email) })),
      accounts: isApprover(u) ? q.all<any>(`SELECT id, name FROM bank_accounts WHERE deleted_at IS NULL ORDER BY id`).map(b => ({ id: Number(b.id), name: String(b.name) })) : [],
    }
  })

  app.post('/api/v1/expenses', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async req => {
    const u = staffOnly(req)
    const b = z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Write the date as DD/MM/YYYY'), category: z.enum(EXPENSE_CATEGORIES as [string, ...string[]]),
      description: z.string().trim().min(2, 'Write what the money was spent on').max(500), amount: z.coerce.number().positive('Enter the amount').max(10_000_000), claimFrom: z.number().int().positive().optional(),
    }).parse(req.body)
    if (b.date > todayStr()) throw bad('The date cannot be in the future.')
    if (b.claimFrom) {
      if (b.claimFrom === Number(u.id)) throw bad('Choose a colleague, not yourself.')
      if (!q.get(`SELECT id FROM users WHERE id = ? AND deleted_at IS NULL AND active = 1 AND party_id IS NULL`, b.claimFrom)) throw bad('This staff member was not found.')
      const now = nowIso()
      const id = Number(q.insert(`INSERT INTO staff_claims (from_user_id, to_user_id, claim_date, category, description, amount, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`, u.id, b.claimFrom, b.date, b.category, b.description, toCents(b.amount), now, now))
      notify(b.claimFrom, `${u.name} claims AED ${b.amount} from you`, b.description, '/expenses-claims', 'approval')
      emitChange('expenses', '', id, 'create')
      return { kind: 'staff', id }
    }
    const emp = q.val<number>(`SELECT id FROM employees WHERE deleted_at IS NULL AND (user_id = ? OR (user_id IS NULL AND lower(email) = lower(?))) ORDER BY user_id IS NULL, id`, u.id, u.email)
    if (!emp) throw bad('Your sign-in is not linked to an employee record yet. Ask HR to link it.')
    const ctx = { ...req.ctx, system: true }
    const e = createRecord(getDef('expenses'), { employee_id: emp, expense_date: b.date, category: b.category, description: b.description, amount: b.amount }, ctx)
    expenseAction(e.id, 'submit', {}, ctx)
    emitChange('expenses', '', e.id, 'create')
    return { kind: 'company', id: e.id }
  })

  const load = (req: FastifyRequest) => {
    const u = staffOnly(req)
    const p = req.params as { kind: string; id: string }
    const id = idOf(p.id)
    const row = p.kind === 'staff' ? staffClaims(u).find(c => Number(c.id) === id) : companyExpenses(u).find(e => Number(e.id) === id)
    if (!row) throw notFound('Expense not found')
    return { u, id, staff: p.kind === 'staff', row, view: p.kind === 'staff' ? staffRow(u, row) : companyRow(u, row) }
  }

  app.post('/api/v1/expenses/:kind/:id/receipt', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async req => {
    const { u, id, staff, row, view } = load(req)
    if (view.fromId !== Number(u.id) || !['Waiting', 'Rejected', 'Declined'].includes(view.status)) throw forbidden('A receipt can be added only to your own claim while it is waiting.')
    if (!req.isMultipart()) throw bad('Choose a photo or PDF of the receipt')
    for await (const part of req.parts()) {
      if (part.type !== 'file') continue
      const name = uploadName(part.filename, 'receipt'), ext = path.extname(name).slice(1).toLowerCase()
      if (BLOCKED_UPLOAD_EXTS.has(ext)) { part.file.resume(); throw bad('Choose a photo or PDF of the receipt') }
      const stored = path.join(todayStr().slice(0, 7), `${crypto.randomBytes(16).toString('hex')}${ext ? `.${ext}` : ''}`), full = path.join(dirs.uploads, stored)
      fs.mkdirSync(path.dirname(full), { recursive: true })
      try {
        await pipeline(part.file, fs.createWriteStream(full))
        if ((part.file as any).truncated) throw new HttpError(413, `This file is too large. The limit is ${config.maxUploadMb} MB.`)
        verifyFileMagicBytes(full, ext)
      } catch (e) { fs.rmSync(full, { force: true }); throw e }
      const kept = await persistUpload(stored, part.mimetype)
      if (staff) q.run(`UPDATE staff_claims SET receipt = ?, receipt_name = ?, updated_at = ? WHERE id = ?`, kept, name, nowIso(), id)
      else q.run(`UPDATE expenses SET receipt = ?, receipt_name = ?, updated_at = ? WHERE id = ?`, kept, name, nowIso(), id)
      if (row.receipt) void removeStored(row.receipt)
      emitChange('expenses', '', id, 'update')
      return { ok: true }
    }
    throw bad('Choose a photo or PDF of the receipt')
  })
  app.get('/api/v1/expenses/:kind/:id/receipt', async (req, reply) => {
    const { row } = load(req)
    if (!row.receipt) throw notFound('This expense has no receipt')
    return sendStoredAttachment({ file_name: row.receipt_name || 'receipt', stored_name: row.receipt }, req, reply)
  })

  app.post('/api/v1/expenses/:kind/:id/:action', async req => {
    const { u, id, staff, row, view } = load(req)
    const action = String((req.params as any).action)
    const b = z.object({ note: z.string().trim().max(500).optional().default(''), accountId: z.number().int().positive().optional() }).parse(req.body ?? {})
    if (!view.actions.includes(action)) throw bad('This step is not possible now. Reload the page to see the current state.')
    const now = nowIso(), ctx = { ...req.ctx, system: true }
    if (staff) {
      const set = (sql: string, ...a: unknown[]) => q.run(`UPDATE staff_claims SET ${sql}, updated_at = ? WHERE id = ?`, ...a, now, id)
      if (action === 'cancel') set('deleted_at = ?', now)
      else if (action === 'received') { set(`status = 'Settled', settled_at = ?`, todayStr()); notify(row.to_user_id, `${u.name} received AED ${view.amount} from you`, view.description, '/expenses-claims') }
      else { set('status = ?, reply = ?, decided_at = ?', action === 'accept' ? 'Accepted' : 'Declined', b.note, now); notify(row.from_user_id, `${u.name} ${action === 'accept' ? 'accepted' : 'declined'} your claim of AED ${view.amount}`, b.note || view.description, '/expenses-claims') }
    } else if (action === 'claim') {
      patchRecord(getDef('expenses'), id, { claimed_on: todayStr() }, ctx)
      notifyRole('finance', `${view.from} claims AED ${view.amount}`, `${view.no} · ${view.description}`, '/expenses-claims', 'approval', `exp-claim-${id}`)
    } else if (action === 'cancel') q.run(`UPDATE expenses SET deleted_at = ? WHERE id = ?`, now, id)
    else if (action === 'pay') expenseAction(id, 'pay', { bank_account_id: b.accountId }, req.ctx)
    else {
      if (b.note) q.run(`UPDATE expenses SET notes = ? WHERE id = ?`, b.note, id)
      expenseAction(id, action as 'approve' | 'reject', {}, ctx)
      if (action === 'reject') notify(view.fromId, `Expense ${view.no} was not approved`, b.note || view.description, '/expenses-claims')
    }
    emitChange('expenses', '', id, 'update')
    return { ok: true }
  })
}
