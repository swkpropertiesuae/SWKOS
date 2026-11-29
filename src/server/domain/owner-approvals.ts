import { q, tableExists } from '../db'

/**
 * The one definition of "waiting for the Owner's decision".
 * Used by the Executive Dashboard, Shabib's Workspace and the Owner morning brief, so all three show the same number.
 *
 * Not included: universal_approvals (Manager approval requests, decided by managers) and deal withdrawals
 * still in Manager review (counted separately in withdrawals_in_review, as they are not yet the Owner's call).
 */
export interface OwnerDecisionCounts {
  master_log: number
  seals: number
  deletes: number
  admin_decisions: number
  withdrawals: number
  withdrawals_in_review: number
  total: number
}

const count = (table: string, sql: string, ...args: unknown[]): number => {
  try {
    return tableExists(table) ? Number(q.val<number>(sql, ...args) ?? 0) : 0
  } catch {
    return 0
  }
}

export const OWNER_WITHDRAWAL_STATUS = 'Pending Owner (Shabib Siraj) Approval'

export function ownerDecisionCounts(): OwnerDecisionCounts {
  const master_log = count('master_change_requests', `SELECT COUNT(*) FROM master_change_requests WHERE status = 'Pending'`)
  const seals = count('document_seal_approvals', `SELECT COUNT(*) FROM document_seal_approvals WHERE status = 'Pending'`)
  const deletes = count('recycle_bin_requests', `SELECT COUNT(*) FROM recycle_bin_requests WHERE status = 'Pending Owner Approval' AND deleted_at IS NULL`)
  const admin_decisions = count('approval_requests', `SELECT COUNT(*) FROM approval_requests WHERE status = 'Pending'`)
  const withdrawals = count('deal_withdrawals', `SELECT COUNT(*) FROM deal_withdrawals WHERE status = ? AND deleted_at IS NULL`, OWNER_WITHDRAWAL_STATUS)
  const withdrawals_in_review = count('deal_withdrawals', `SELECT COUNT(*) FROM deal_withdrawals WHERE status = 'Pending Manager Review' AND deleted_at IS NULL`)
  return {
    master_log, seals, deletes, admin_decisions, withdrawals, withdrawals_in_review,
    total: master_log + seals + deletes + admin_decisions + withdrawals,
  }
}
