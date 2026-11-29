/** Mirrors OwnerDecisionCounts in src/server/domain/owner-approvals.ts (one definition of "waiting for the Owner"). */
export interface OwnerDecisionCounts {
  master_log: number
  seals: number
  deletes: number
  admin_decisions: number
  withdrawals: number
  withdrawals_in_review: number
  total: number
}

/** Each queue, in the order the Owner should see it, with the page where the decision is made. */
const QUEUES: { key: keyof OwnerDecisionCounts; one: string; many: string; to: string }[] = [
  { key: 'seals', one: 'seal request', many: 'seal requests', to: '/dashboard#seal-approvals' },
  { key: 'withdrawals', one: 'withdrawal', many: 'withdrawals', to: '/withdrawals' },
  { key: 'deletes', one: 'delete request', many: 'delete requests', to: '/recycle-bin' },
  { key: 'admin_decisions', one: 'admin decision', many: 'admin decisions', to: '/recycle-bin' },
  { key: 'master_log', one: 'Master Log change', many: 'Master Log changes', to: '/master-log' },
]

/** "2 seal requests · 1 delete request", or "Nothing waiting for you" when everything is clear. */
export function ownerDecisionSummary(c?: Partial<OwnerDecisionCounts> | null): string {
  const parts = QUEUES.filter(qd => Number(c?.[qd.key] ?? 0) > 0).map(qd => {
    const n = Number(c?.[qd.key])
    return `${n} ${n === 1 ? qd.one : qd.many}`
  })
  return parts.length ? parts.join(' · ') : 'Nothing waiting for you'
}

/** The page holding the first waiting item, so one click lands where the decision is made. */
export function ownerDecisionLink(c?: Partial<OwnerDecisionCounts> | null): string {
  return QUEUES.find(qd => Number(c?.[qd.key] ?? 0) > 0)?.to ?? '/recycle-bin'
}
