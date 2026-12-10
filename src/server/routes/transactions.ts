import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, tx } from '../db'
import { assertCan, createRecord, getDef, getRecord, listRecords, patchRecord } from '../engine'
import { bad, toCents, todayStr } from '../util'
import { idOf, need } from './helpers'

export default async function (app: FastifyInstance) {
  const salesContractDef = () => getDef('sales_contracts')
  const escrowAccountDef = () => getDef('escrow_accounts')

  const loadSalesContract = (req: any, edit = false) => {
    const id = idOf(req.params.id)
    if (edit) assertCan(req.ctx, 'transactions', 'edit')
    return { id, contract: getRecord(salesContractDef(), id, req.ctx, { children: { escrow_transactions: true } }) }
  }

  const loadEscrowAccount = (req: any, edit = false) => {
    const id = idOf(req.params.id)
    if (edit) assertCan(req.ctx, 'transactions', 'edit')
    return { id, escrow: getRecord(escrowAccountDef(), id, req.ctx, { children: { transactions: true } }) }
  }

  // Sales Contract status transitions
  app.post('/api/sales_contracts/:id/sign', async (req) => {
    const { id, contract } = loadSalesContract(req, true)
    if (contract.status !== 'Draft') throw bad('Only draft contracts can be signed')
    const b = z.object({ signed_date: z.string().date().optional(), witness1_id: z.number().int().optional(), witness2_id: z.number().int().optional() }).parse(req.body)
    return patchRecord(salesContractDef(), id, { status: 'Signed', signed_date: b.signed_date ?? todayStr(), witness1_id: b.witness1_id, witness2_id: b.witness2_id }, req.ctx)
  })

  app.post('/api/sales_contracts/:id/submit_dld', async (req) => {
    const { id, contract } = loadSalesContract(req, true)
    if (contract.status !== 'Signed') throw bad('Only signed contracts can be submitted to DLD')
    const b = z.object({ dld_application_no: z.string().min(1), dld_submission_date: z.string().date().optional() }).parse(req.body)
    return patchRecord(salesContractDef(), id, { status: 'DLD Submitted', dld_application_no: b.dld_application_no, dld_submission_date: b.dld_submission_date ?? todayStr() }, req.ctx)
  })

  app.post('/api/sales_contracts/:id/dld_approve', async (req) => {
    const { id, contract } = loadSalesContract(req, true)
    if (contract.status !== 'DLD Submitted') throw bad('Only DLD submitted contracts can be approved')
    const b = z.object({ dld_approval_date: z.string().date().optional(), title_deed_no: z.string().optional() }).parse(req.body)
    return patchRecord(salesContractDef(), id, { status: 'DLD Approved', dld_approval_date: b.dld_approval_date ?? todayStr(), title_deed_no: b.title_deed_no }, req.ctx)
  })

  app.post('/api/sales_contracts/:id/title_deed', async (req) => {
    const { id, contract } = loadSalesContract(req, true)
    if (contract.status !== 'DLD Approved') throw bad('Only DLD approved contracts can receive title deed')
    const b = z.object({ title_deed_no: z.string().min(1), title_deed_date: z.string().date().optional() }).parse(req.body)
    return patchRecord(salesContractDef(), id, { status: 'Title Deed Issued', title_deed_no: b.title_deed_no, title_deed_date: b.title_deed_date ?? todayStr() }, req.ctx)
  })

  app.post('/api/sales_contracts/:id/complete', async (req) => {
    const { id, contract } = loadSalesContract(req, true)
    if (contract.status !== 'Title Deed Issued') throw bad('Only contracts with title deed issued can be completed')
    const b = z.object({ handover_date: z.string().date().optional() }).parse(req.body)
    return patchRecord(salesContractDef(), id, { status: 'Completed', handover_date: b.handover_date ?? todayStr() }, req.ctx)
  })

  app.post('/api/sales_contracts/:id/cancel', async (req) => {
    const { id, contract } = loadSalesContract(req, true)
    const b = z.object({ reason: z.string().trim().min(10).max(1000) }).parse(req.body)
    if (['Completed', 'Cancelled'].includes(contract.status)) throw bad('Contract cannot be cancelled in its current state')
    const existingNotes = String(contract.notes || '').trim()
    const nextNotes = [existingNotes, `Cancellation reason (${todayStr()}): ${b.reason}`].filter(Boolean).join('\n')
    return patchRecord(salesContractDef(), id, { status: 'Cancelled', notes: nextNotes }, { ...req.ctx, auditReason: b.reason })
  })

  // Escrow Account management
  app.post('/api/escrow_accounts/:id/open', async (req) => {
    const { id, escrow } = loadEscrowAccount(req, true)
    if (escrow.status !== 'Opened') throw bad('Only opened escrow accounts can be opened')
    const b = z.object({ dld_escrow_ref: z.string().optional() }).parse(req.body)
    return patchRecord(escrowAccountDef(), id, { status: 'Funds Received', dld_escrow_ref: b.dld_escrow_ref }, req.ctx)
  })

  app.post('/api/escrow_accounts/:id/deposit', async (req) => {
    const b = z.object({
      type: z.enum(['Deposit', 'Fee', 'DLD Payment', 'Agent Commission', 'Seller Payout']),
      amount: z.number().finite().positive(),
      reference: z.string().max(100).optional(),
      description: z.string().max(500).optional(),
      from_party_id: z.number().int().positive().optional(),
      to_party_id: z.number().int().positive().optional(),
      related_invoice_id: z.number().int().positive().optional(),
    }).parse(req.body)
    return tx(() => {
      const { id, escrow } = loadEscrowAccount(req, true)
      if (['Funds Released', 'Closed', 'Cancelled'].includes(escrow.status)) {
        throw bad('Cannot deposit funds into a released, closed, or cancelled escrow account')
      }
      const transaction = createRecord(getDef('escrow_transactions'), { escrow_account_id: id, type: b.type, amount: b.amount, transaction_date: todayStr(), reference: b.reference, description: b.description, from_party_id: b.from_party_id, to_party_id: b.to_party_id, related_invoice_id: b.related_invoice_id }, req.ctx)
      const newReceived = Number(((escrow.received_amount ?? 0) + b.amount).toFixed(2))
      const patch: Record<string, any> = { received_amount: newReceived }
      if (
        ['Opened', 'Funds Received'].includes(escrow.status) &&
        escrow.expected_amount != null &&
        escrow.expected_amount > 0 &&
        newReceived >= escrow.expected_amount
      ) {
        patch.status = 'Funds Verified'
      }
      patchRecord(escrowAccountDef(), id, patch, req.ctx)
      return transaction
    })
  })

  app.post('/api/escrow_accounts/:id/release', async (req) => {
    assertCan(req.ctx, 'transactions', 'approve')
    const b = z.object({
      type: z.enum(['Seller Payout', 'Agent Commission', 'DLD Payment', 'Fee']),
      amount: z.number().finite().positive(),
      reference: z.string().max(100).optional(),
      description: z.string().max(500).optional(),
      to_party_id: z.number().int().positive(),
    }).parse(req.body)
    return tx(() => {
      const { id, escrow } = loadEscrowAccount(req, true)
      if (!['Funds Verified', 'DLD Submitted', 'Title Transfer Pending'].includes(escrow.status)) {
        throw bad('Escrow must be verified or in DLD process to release funds')
      }
      const heldAed = Number(escrow.received_amount ?? 0)
      const rawHeldCents = q.val<number>(`SELECT COALESCE(received_amount, 0) FROM escrow_accounts WHERE id = ? AND deleted_at IS NULL`, id) ?? 0
      if (b.amount > heldAed || toCents(b.amount) > rawHeldCents) {
        throw bad(`Release amount (${b.amount}) exceeds available escrow balance (${heldAed})`)
      }
      const newReceived = Number((heldAed - b.amount).toFixed(2))
      const transaction = createRecord(getDef('escrow_transactions'), { escrow_account_id: id, type: b.type, amount: b.amount, transaction_date: todayStr(), reference: b.reference, description: b.description, from_party_id: escrow.bank_id, to_party_id: b.to_party_id }, req.ctx)
      const patch: Record<string, any> = { received_amount: Math.max(0, newReceived) }
      if (newReceived <= 0) {
        patch.status = 'Funds Released'
      }
      patchRecord(escrowAccountDef(), id, patch, req.ctx)
      return transaction
    })
  })

  app.post('/api/escrow_accounts/:id/close', async (req) => {
    const { id, escrow } = loadEscrowAccount(req, true)
    if (escrow.status !== 'Funds Released' && escrow.status !== 'Closed') {
      throw bad('Only released or closed escrow accounts can be closed')
    }
    return patchRecord(escrowAccountDef(), id, { status: 'Closed', closed_date: todayStr() }, req.ctx)
  })

  // Escrow transaction search
  app.get('/api/search/escrow_transactions', async (req) => {
    need(req, 'transactions', 'view')
    const qs = z.object({
      escrow_account_id: z.string().trim().min(1).optional(),
      type: z.string().trim().max(60).optional(),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid from date (YYYY-MM-DD)').optional(),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid to date (YYYY-MM-DD)').optional(),
    }).parse(req.query ?? {})
    const filters: { field: string; op: string; value: any }[] = []
    if (qs.escrow_account_id !== undefined) {
      const escrowId = idOf(qs.escrow_account_id)
      getRecord(escrowAccountDef(), escrowId, req.ctx, { children: false })
      filters.push({ field: 'escrow_account_id', op: 'eq', value: escrowId })
    }
    if (qs.type) filters.push({ field: 'type', op: 'eq', value: qs.type })
    if (qs.from) filters.push({ field: 'transaction_date', op: 'gte', value: qs.from })
    if (qs.to) filters.push({ field: 'transaction_date', op: 'lte', value: qs.to })
    const res = listRecords(getDef('escrow_transactions'), { filters, pageSize: 200, sort: 'transaction_date', dir: 'desc' }, req.ctx)
    return res.rows
  })

  // Sales Contract search
  app.get('/api/search/sales_contracts', async (req) => {
    need(req, 'transactions', 'view')
    const qs = req.query as any
    const type = String(qs.type ?? 'contract_no'), op = String(qs.op ?? 'contains'), value = String(qs.value ?? '').trim()
    if (!value) throw bad('Enter a value to search for')
    const map: Record<string, { entity: string; field: string }> = {
      contract_no: { entity: 'sales_contracts', field: 'contract_no' },
      property: { entity: 'sales_contracts', field: 'property_id' },
      seller: { entity: 'sales_contracts', field: 'seller_id' },
      buyer: { entity: 'sales_contracts', field: 'buyer_id' },
      status: { entity: 'sales_contracts', field: 'status' },
      dld_application_no: { entity: 'sales_contracts', field: 'dld_application_no' },
      title_deed_no: { entity: 'sales_contracts', field: 'title_deed_no' }
    }
    const m = map[type]
    if (!m) throw bad('Unknown search type')
    const opSql = op === 'equals' ? 'eq' : op === 'starts with' ? 'starts' : op === 'ends with' ? 'ends' : op
    const filters = [{ field: m.field, op: opSql, value }]
    const res = listRecords(getDef('sales_contracts'), { filters, pageSize: 200, sort: 'contract_date', dir: 'desc' }, req.ctx)
    return { total: res.total, rows: res.rows.map(r => ({ id: r.id, contract_no: r.contract_no, property: r._labels.property_id ?? '', seller: r._labels.seller_id ?? '', buyer: r._labels.buyer_id ?? '', status: r.status, sale_price: r.sale_price, contract_date: r.contract_date, dld_application_no: r.dld_application_no, title_deed_no: r.title_deed_no })) }
  })

  // Escrow Account search
  app.get('/api/search/escrow_accounts', async (req) => {
    need(req, 'transactions', 'view')
    const qs = req.query as any
    const type = String(qs.type ?? 'account_no'), op = String(qs.op ?? 'contains'), value = String(qs.value ?? '').trim()
    if (!value) throw bad('Enter a value to search for')
    const map: Record<string, { entity: string; field: string }> = {
      account_no: { entity: 'escrow_accounts', field: 'account_no' },
      sales_contract: { entity: 'escrow_accounts', field: 'sales_contract_id' },
      bank: { entity: 'escrow_accounts', field: 'bank_id' },
      status: { entity: 'escrow_accounts', field: 'status' }
    }
    const m = map[type]
    if (!m) throw bad('Unknown search type')
    const opSql = op === 'equals' ? 'eq' : op === 'starts with' ? 'starts' : op === 'ends with' ? 'ends' : op
    const filters = [{ field: m.field, op: opSql, value }]
    const res = listRecords(getDef('escrow_accounts'), { filters, pageSize: 200, sort: 'opened_date', dir: 'desc' }, req.ctx)
    return { total: res.total, rows: res.rows.map(r => ({ id: r.id, account_no: r.account_no, sales_contract: r._labels.sales_contract_id ?? '', bank: r._labels.bank_id ?? '', status: r.status, expected_amount: r.expected_amount, received_amount: r.received_amount, opened_date: r.opened_date })) }
  })
}