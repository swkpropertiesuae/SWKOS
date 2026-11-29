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

/** Each queue, in the order the Owner should see it. */
const QUEUES: { key: keyof OwnerDecisionCounts; one: string; many: string }[] = [
  { key: 'seals', one: 'seal request', many: 'seal requests' },
  { key: 'withdrawals', one: 'withdrawal', many: 'withdrawals' },
  { key: 'deletes', one: 'delete request', many: 'delete requests' },
  { key: 'admin_decisions', one: 'Manager decision', many: 'Manager decisions' },
  { key: 'master_log', one: 'company record change', many: 'company record changes' },
]

/** "2 seal requests · 1 delete request", or "Nothing waiting for you" when everything is clear. */
export function ownerDecisionSummary(c?: Partial<OwnerDecisionCounts> | null): string {
  const parts = QUEUES.filter(qd => Number(c?.[qd.key] ?? 0) > 0).map(qd => {
    const n = Number(c?.[qd.key])
    return `${n} ${n === 1 ? qd.one : qd.many}`
  })
  return parts.length ? parts.join(' · ') : 'Nothing waiting for you'
}

/** Every Owner decision is made on the Decisions page, so one click lands where all of them can be approved. */
export function ownerDecisionLink(_c?: Partial<OwnerDecisionCounts> | null): string {
  return '/decisions'
}
