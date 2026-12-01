import type { Hooks } from '../hooks'
import { ENTITIES } from '../../shared/entities'
import { isOwnerSwkUser } from '../../shared/swk-staff-access'
import { inDemo, q } from '../db'
import { bad, forbidden, fromCents, r2, todayStr } from '../util'
import { createRecord, getDef, getRecord, type Ctx } from '../engine'
import { tx } from '../db'
import { postInvoice } from './finance'
import { notify } from '../notify'

/**
 * Owner-only customisation and the record rules for the SWK extras
 * (custom fields, warnings, commission payments, portal listings, custom invoices).
 */

/** The Owner, or the demo presenter inside the demo workspace. Nobody else may customise the OS. */
export function isOwnerUser(user: any): boolean {
  if (!user || user.party_id) return false
  if (isOwnerSwkUser(user)) return true
  return inDemo() && String(user.email || '').trim().toLowerCase() === 'demo@swkpropertiesuae.com'
}

const ownerOnly = (what: string): Pick<Hooks, 'beforeSave' | 'beforeDelete'> => ({
  beforeSave({ ctx }) { if (!ctx.system && !isOwnerUser(ctx.user)) throw forbidden(`Only the Owner can change ${what}.`) },
  beforeDelete({ ctx }) { if (!ctx.system && !isOwnerUser(ctx.user)) throw forbidden(`Only the Owner can delete ${what}.`) },
})

export const customFieldOwnerHooks: Hooks = {
  ...ownerOnly('custom fields, columns and sections'),
  beforeSave(a) {
    ownerOnly('custom fields, columns and sections').beforeSave!(a)
    const { rec } = a
    const entity = String(rec.entity ?? '').trim()
    const def = ENTITIES[entity]
    if (!def) throw bad(`Unknown record type "${entity}"`, { field: 'entity' })
    rec.entity = entity
    const name = String(rec.name ?? '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
    if (!/^[a-z][a-z0-9_]{1,40}$/.test(name)) throw bad('Field key must start with a letter and use only letters, digits and _', { field: 'name' })
    if (def.fields.some(f => f.name === name) || ['id', 'custom', 'version', 'created_at', 'updated_at', 'created_by', 'updated_by', 'deleted_at'].includes(name)) {
      throw bad(`"${name}" is already a built-in field of ${def.plural}. Choose another key.`, { field: 'name' })
    }
    const dup = q.val<number>(`SELECT id FROM custom_fields WHERE entity = ? AND name = ? AND deleted_at IS NULL AND id <> ?`, entity, name, Number(a.old?.id ?? 0))
    if (dup) throw bad(`${def.plural} already has a custom field "${name}"`, { field: 'name' })
    rec.name = name
    if (rec.type === 'select' && !String(rec.options ?? '').split(',').some(s => s.trim())) throw bad('Add at least one option for a drop-down field', { field: 'options' })
  },
}

export const warningHooks: Hooks = {
  ...ownerOnly('the warning register'),
  beforeSave(a) {
    ownerOnly('the warning register').beforeSave!(a)
    const { rec, isNew, ctx } = a
    if (rec.employee_id) {
      const e = q.get<any>(`SELECT e.name, e.designation, d.name AS dept FROM employees e LEFT JOIN departments d ON d.id = e.department_id WHERE e.id = ?`, rec.employee_id)
      if (e) {
        if (!rec.employee_name) rec.employee_name = e.name
        if (!rec.designation) rec.designation = e.designation
        if (!rec.department && e.dept) rec.department = e.dept
      }
    }
    if (!String(rec.employee_name ?? '').trim()) throw bad('Choose the employee', { field: 'employee_name' })
    if (isNew) rec.issued_by_name = ctx.user?.name ?? 'Owner'
    if (rec.status === 'Acknowledged by employee' && !rec.acknowledged_at) rec.acknowledged_at = new Date().toISOString().slice(0, 16)
  },
  afterSave({ rec, isNew }) {
    if (!isNew || !rec.employee_id) return
    const uid = q.val<number>(`SELECT COALESCE(e.user_id, u.id) FROM employees e LEFT JOIN users u ON lower(u.email) = lower(e.email) AND u.deleted_at IS NULL WHERE e.id = ?`, rec.employee_id)
    if (uid) notify(uid, `You have received a ${String(rec.level).toLowerCase()}`, `${rec.warning_no} · ${rec.category}. Open it to read and acknowledge.`, '/my-warnings', 'approval')
  },
}

/** Sum of live payments recorded against a commission, in AED. */
export function commissionPaid(commissionId: number, exceptId = 0): number {
  return fromCents(q.val<number>(`SELECT COALESCE(SUM(amount), 0) FROM commission_payments WHERE commission_id = ? AND deleted_at IS NULL AND status NOT IN ('Bounced', 'Reversed') AND id <> ?`, commissionId, exceptId) ?? 0)
}

export const commissionPaymentHooks: Hooks = {
  beforeSave({ rec, old, ctx, isNew }) {
    const c = q.get<any>(`SELECT * FROM agent_commissions WHERE id = ? AND deleted_at IS NULL`, rec.commission_id)
    if (!c) throw bad('Choose the commission this payment is for', { field: 'commission_id' })
    if (['Cancelled', 'Disputed'].includes(c.status)) throw bad(`This commission is ${c.status.toLowerCase()} and cannot be paid`)
    rec.agent_id = c.agent_id
    if (!rec.agent_iban) rec.agent_iban = q.val<string>(`SELECT bank_iban FROM agents WHERE id = ?`, c.agent_id) ?? null
    const amount = r2(Number(rec.amount) || 0)
    if (amount <= 0) throw bad('Enter the amount paid', { field: 'amount' })
    const live = !['Bounced', 'Reversed'].includes(String(rec.status))
    const due = fromCents(c.agent_share) - fromCents(c.holdback_amount ?? 0) * (c.holdback_released ? 0 : 1)
    const already = commissionPaid(c.id, Number(old?.id ?? 0))
    if (live && amount + already > fromCents(c.agent_share) + 0.01) {
      throw bad(`This would pay AED ${(amount + already).toLocaleString('en-US')} but the agent share is AED ${fromCents(c.agent_share).toLocaleString('en-US')} (AED ${Math.max(0, due - already).toLocaleString('en-US')} payable now).`, { field: 'amount' })
    }
    if (isNew) rec.recorded_by_id = ctx.user?.id ?? null
  },
  afterSave({ rec }) {
    const c = q.get<any>(`SELECT id, agent_share, status FROM agent_commissions WHERE id = ?`, rec.commission_id)
    if (!c) return
    const paid = commissionPaid(c.id)
    const share = fromCents(c.agent_share)
    if (share > 0 && paid >= share - 0.01 && c.status !== 'Paid') {
      q.run(`UPDATE agent_commissions SET status = 'Paid', paid_date = ?, version = version + 1 WHERE id = ?`, rec.payment_date || todayStr(), c.id)
    } else if (paid < share - 0.01 && c.status === 'Paid') {
      q.run(`UPDATE agent_commissions SET status = 'Approved', paid_date = NULL, version = version + 1 WHERE id = ?`, c.id)
    }
  },
}

export const portalListingHooks: Hooks = {
  beforeSave({ rec }) {
    if (rec.agent_id && !rec.agent_name) rec.agent_name = q.val<string>(`SELECT name FROM agents WHERE id = ?`, rec.agent_id) ?? null
    if (!rec.agent_id && rec.agent_name) {
      const id = q.val<number>(`SELECT id FROM agents WHERE deleted_at IS NULL AND lower(name) = lower(?)`, String(rec.agent_name).trim())
      if (id) rec.agent_id = id
    }
  },
}

interface InvLine { description?: string; qty?: number | string; rate?: number | string; vat_pct?: number | string; unit?: string }

/** Totals are always recomputed on the server from the lines; the browser's figures are never trusted. */
export const customInvoiceHooks: Hooks = {
  beforeSave({ rec, old, ctx }) {
    // once posted to the ledger the invoice is final: only the status may change; corrections go through a credit note
    if (old?.ledger_invoice_id && !ctx.system) {
      const same = (k: string) => JSON.stringify(rec[k] ?? null) === JSON.stringify(old[k] ?? null)
      if (!['doc_type', 'invoice_date', 'supply_date', 'currency', 'ex_rate', 'bill_to_company', 'bill_to_trn', 'data'].every(same)) throw bad('This invoice is posted to the accounts. Issue a credit note to change it.')
      rec.ledger_invoice_id = old.ledger_invoice_id; rec.party_id = old.party_id
    } else if (!ctx.system) { rec.ledger_invoice_id = old?.ledger_invoice_id ?? null; rec.party_id = old?.party_id ?? null }
    const data = (rec.data && typeof rec.data === 'object' ? rec.data : {}) as { lines?: InvLine[]; discount?: number | string }
    const lines = Array.isArray(data.lines) ? data.lines.slice(0, 200) : []
    let sub = 0, vat = 0
    for (const l of lines) {
      const net = r2((Number(l.qty) || 0) * (Number(l.rate) || 0))
      const pct = Math.min(100, Math.max(0, Number(l.vat_pct) || 0))
      sub += net; vat += r2(net * pct / 100)
    }
    const discount = Math.max(0, Number(data.discount) || 0)
    if (discount > sub + 0.001) throw bad('The discount is larger than the subtotal')
    // UAE VAT: a discount on the whole invoice reduces the taxable amount proportionally
    const ratio = sub > 0 ? (sub - discount) / sub : 1
    rec.subtotal = r2(sub - discount)
    rec.vat_total = r2(vat * ratio)
    rec.total = r2(rec.subtotal + rec.vat_total)
    const fx = rec.currency === 'AED' ? 1 : Number(rec.ex_rate) || 0
    if (rec.currency !== 'AED' && fx <= 0) throw bad('Enter the AED exchange rate for a foreign-currency invoice (UAE VAT law asks for the AED amount)', { field: 'ex_rate' })
    rec.ex_rate = fx
    rec.total_aed = r2(rec.total * fx)
    rec.data = { ...data, lines }
  },
}

/**
 * Post an Invoice Designer invoice to the accounts: a standard Tax Invoice / Credit Note with the same number,
 * the customer (found or created by name), one line per designer line with its UAE VAT code, then the normal
 * posting (journal, receivables, VAT return). Proforma invoices and quotations are not tax documents and are refused.
 */
export function postCustomInvoice(id: number, ctx: Ctx, opts: { credit_reason?: string } = {}) {
  return tx(() => {
    const ci = getRecord(getDef('custom_invoices'), id, ctx)
    if (ci.ledger_invoice_id) throw bad('This invoice is already posted to the accounts')
    if (['Proforma Invoice', 'Quotation'].includes(ci.doc_type)) throw bad(`A ${ci.doc_type.toLowerCase()} is not a tax document and is not posted. Change it to a Tax Invoice first.`)
    if (ci.status === 'Cancelled') throw bad('A cancelled invoice cannot be posted')
    const data = (ci.data ?? {}) as { lines?: { description?: string; unit?: string; qty?: number; rate?: number; vat_pct?: number; vat_exempt?: boolean }[]; discount?: number; notes?: string; terms?: string; reference?: string }
    const lines = (data.lines ?? []).filter(l => (Number(l.qty) || 0) * (Number(l.rate) || 0) > 0)
    if (!lines.length) throw bad('Add at least one line with a price before posting')
    const credit = ci.doc_type === 'Credit Note'
    if (credit && !String(opts.credit_reason ?? '').trim()) throw bad('A tax credit note must state the reason it is issued')

    // customer
    const name = String(ci.bill_to_company ?? '').trim()
    let partyId = q.val<number>(`SELECT id FROM parties WHERE deleted_at IS NULL AND lower(name) = lower(?)`, name)
    if (!partyId) {
      const trn = String(ci.bill_to_trn ?? '').replace(/\s/g, '')
      partyId = createRecord(getDef('parties'), { name, is_customer: true, trn: /^\d{15}$/.test(trn) ? trn : null, email: ci.bill_to_email ?? null, phone: ci.bill_to_phone ?? null, address1: ci.bill_to_address ?? null }, ctx).id
    }
    const vatCode = (pct: number, exempt?: boolean) => q.val<number>(`SELECT id FROM vat_codes WHERE code = ? AND deleted_at IS NULL`, exempt ? 'ES' : pct >= 5 ? 'SR' : 'ZR') ?? null
    const sub = lines.reduce((s, l) => s + r2((Number(l.qty) || 0) * (Number(l.rate) || 0)), 0)
    const ratio = sub > 0 ? (sub - Math.min(sub, Math.max(0, Number(data.discount) || 0))) / sub : 1
    const invLines = lines.map(l => {
      const qty = Number(l.qty) || 0, rate = Number(l.rate) || 0
      return ratio < 1
        ? { description: `${l.description ?? ''} (${qty} × ${rate.toFixed(2)}, after discount)`.trim(), unit: l.unit ?? null, qty: 1, rate: r2(qty * rate * ratio), vat_code_id: vatCode(Number(l.vat_pct) || 0, l.vat_exempt) }
        : { description: l.description ?? '', unit: l.unit ?? null, qty, rate, vat_code_id: vatCode(Number(l.vat_pct) || 0, l.vat_exempt) }
    })
    const inv = createRecord(getDef('invoices'), {
      doc_type: credit ? 'Credit Note' : 'Tax Invoice', party_id: partyId, invoice_date: ci.invoice_date, supply_date: ci.supply_date ?? null, due_date: ci.due_date ?? null,
      currency: ci.currency, ex_rate: ci.ex_rate, reference: data.reference ?? null, notes: data.notes ?? null, terms: data.terms ?? null,
      custom_no: ci.invoice_no, credit_reason: credit ? opts.credit_reason : null, children: { lines: invLines },
    }, ctx)
    const posted = postInvoice(inv.id, ctx)
    q.run(`UPDATE custom_invoices SET ledger_invoice_id = ?, party_id = ?, status = CASE WHEN status = 'Draft' THEN 'Issued' ELSE status END, version = version + 1, updated_at = ? WHERE id = ?`, inv.id, partyId, new Date().toISOString(), id)
    return { invoice_id: inv.id, invoice_no: posted.invoice_no ?? ci.invoice_no, total: posted.total, vat_total: posted.vat_total }
  })
}
