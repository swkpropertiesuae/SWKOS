import type { FastifyInstance } from 'fastify'
import { q, tableExists } from '../db'
import { getDef } from '../engine'
import { forbidden, fromCents, todayStr } from '../util'
import { isOwnerSwkUser } from '../../shared/swk-staff-access'
import { OWNER_WITHDRAWAL_STATUS, ownerDecisionCounts } from '../domain/owner-approvals'
import { einvoiceReadiness } from '../integrations/einvoice'

/**
 * Owner Home: everything waiting for the Owner's decision in one list, plus today's numbers.
 * Each decision is made through the queue's own endpoint (the page calls it), so every rule, notification and audit
 * entry of that queue still applies. This route only gathers the items.
 */
export interface OwnerDecisionItem {
  kind: 'seal' | 'withdrawal' | 'delete' | 'admin_decision' | 'master_log'
  id: number
  kind_label: string
  title: string
  detail: string
  requested_by: string | null
  requested_at: string | null
  amount_aed: number | null
  open_link: string
}

/** Singular name of a record type, e.g. developers → Developer. */
const entityLabel = (key: string) => { try { return getDef(key).label } catch { return String(key).replace(/_/g, ' ') } }

const safeAll = <T = any>(table: string, sql: string, ...args: unknown[]): T[] => {
  try { return tableExists(table) ? q.all<T>(sql, ...args) : [] } catch { return [] }
}
const safeVal = (sql: string, ...args: unknown[]): number => {
  try { return Number(q.val<number>(sql, ...args) ?? 0) } catch { return 0 }
}

export function ownerDecisionItems(): OwnerDecisionItem[] {
  const items: OwnerDecisionItem[] = []
  for (const r of safeAll<any>('document_seal_approvals', `SELECT * FROM document_seal_approvals WHERE status = 'Pending' ORDER BY id`)) {
    items.push({
      kind: 'seal', id: r.id, kind_label: 'Seal / signature',
      title: r.document_title || 'Document',
      detail: [r.recipient_name && `For ${r.recipient_name}`, r.include_seal && 'company seal', r.include_signature && 'your signature', r.reason].filter(Boolean).join(' · '),
      requested_by: r.requester_name ?? null, requested_at: r.created_at ?? null, amount_aed: null, open_link: '/dashboard#seal-approvals',
    })
  }
  for (const r of safeAll<any>('deal_withdrawals', `SELECT w.*, p.name AS client_name, u.name AS requested_by_name FROM deal_withdrawals w LEFT JOIN parties p ON p.id = w.client_id LEFT JOIN users u ON u.id = w.requested_by WHERE w.deleted_at IS NULL AND w.status = ? ORDER BY w.id`, OWNER_WITHDRAWAL_STATUS)) {
    items.push({
      kind: 'withdrawal', id: r.id, kind_label: 'Deal withdrawal',
      title: `${r.withdrawal_no ?? 'Withdrawal'}${r.client_name ? ` · ${r.client_name}` : ''}`,
      detail: [r.withdrawing_party && `${r.withdrawing_party} is withdrawing`, r.situation_and_reason, r.refundable_amount_to_client != null && `Refund AED ${fromCents(r.refundable_amount_to_client).toLocaleString('en-US')}`].filter(Boolean).join(' · '),
      requested_by: r.requested_by_name ?? null, requested_at: r.created_at ?? null,
      amount_aed: r.refundable_amount_to_client != null ? fromCents(r.refundable_amount_to_client) : null, open_link: '/withdrawals',
    })
  }
  for (const r of safeAll<any>('recycle_bin_requests', `SELECT * FROM recycle_bin_requests WHERE status = 'Pending Owner Approval' AND deleted_at IS NULL ORDER BY id`)) {
    items.push({
      kind: 'delete', id: r.id, kind_label: 'Delete request',
      title: `Delete ${r.record_label || `${r.entity_key} #${r.record_id}`}`,
      detail: r.reason ? `Reason: ${r.reason}` : '',
      requested_by: r.requested_by_name ?? null, requested_at: r.requested_at ?? r.created_at ?? null, amount_aed: null, open_link: '/recycle-bin',
    })
  }
  for (const r of safeAll<any>('approval_requests', `SELECT a.*, u.name AS requested_by_name FROM approval_requests a LEFT JOIN users u ON u.id = a.requested_by WHERE a.status = 'Pending' ORDER BY a.id`)) {
    items.push({
      kind: 'admin_decision', id: r.id, kind_label: r.entity === 'admin_decision' ? 'Manager decision' : `Approval: ${String(r.entity).replace(/_/g, ' ')}`,
      title: String(r.reason || '').split(' — ')[0]?.slice(0, 160) || 'Decision requested',
      detail: String(r.reason || '').split(' — ').slice(1).join(' — '),
      requested_by: r.requested_by_name ?? null, requested_at: r.requested_at ?? null, amount_aed: null, open_link: '/recycle-bin',
    })
  }
  for (const r of safeAll<any>('master_change_requests', `SELECT * FROM master_change_requests WHERE status = 'Pending' ORDER BY id`)) {
    items.push({
      kind: 'master_log', id: r.id, kind_label: 'Company record change',
      title: `${r.action === 'create' ? 'Add' : r.action === 'delete' ? 'Remove' : 'Change'} ${entityLabel(r.entity).toLowerCase()}${r.record_label ? `: ${r.record_label}` : ''}`,
      detail: r.reason ? `Reason: ${r.reason}` : '',
      requested_by: r.requested_by_name ?? null, requested_at: r.requested_at ?? null, amount_aed: null, open_link: '/master-log',
    })
  }
  return items.sort((a, b) => String(a.requested_at ?? '').localeCompare(String(b.requested_at ?? '')))
}

export default async function ownerHomeRoutes(app: FastifyInstance) {
  app.get('/api/owner/home', async (req) => {
    if (!isOwnerSwkUser(req.user)) throw forbidden('Owner Home is for the Company Owner.')
    const today = todayStr()
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
    const monthStart = `${today.slice(0, 7)}-01`
    return {
      decisions: ownerDecisionItems(),
      // Legal deadlines the Owner must act on (shown only when close or missed).
      einvoicing: (() => { const r = einvoiceReadiness(today); return r.level === 'warn' || r.level === 'overdue' ? r : null })(),
      counts: ownerDecisionCounts(),
      today: {
        date: today,
        staff_total: safeVal(`SELECT COUNT(*) FROM employees WHERE deleted_at IS NULL AND COALESCE(status, 'Active') IN ('Active', 'Probation')`),
        staff_checked_in: safeVal(`SELECT COUNT(DISTINCT employee_id) FROM attendance WHERE att_date = ? AND deleted_at IS NULL`, today),
        new_leads_today: safeVal(`SELECT COUNT(*) FROM leads WHERE substr(created_at, 1, 10) = ? AND deleted_at IS NULL`, today),
        new_leads_unassigned: safeVal(`SELECT COUNT(*) FROM leads WHERE status = 'New' AND deleted_at IS NULL`),
        viewings_today: safeVal(`SELECT COUNT(*) FROM viewings WHERE substr(scheduled_at, 1, 10) = ? AND deleted_at IS NULL AND COALESCE(status, '') <> 'Cancelled'`, today),
        viewings_7d: safeVal(`SELECT COUNT(*) FROM viewings WHERE substr(scheduled_at, 1, 10) >= ? AND deleted_at IS NULL`, weekAgo),
        open_deals: safeVal(`SELECT COUNT(*) FROM jobs WHERE deleted_at IS NULL AND COALESCE(job_status, '') NOT IN ('Completed', 'Cancelled')`),
        collected_month_aed: fromCents(safeVal(`SELECT COALESCE(SUM(amount), 0) FROM receipts WHERE deleted_at IS NULL AND status = 'Posted' AND substr(COALESCE(receipt_date, created_at), 1, 10) >= ?`, monthStart)),
        overdue_tasks: safeVal(`SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND COALESCE(status, '') <> 'Done' AND due_date IS NOT NULL AND due_date < ?`, today),
      },
    }
  })
}
