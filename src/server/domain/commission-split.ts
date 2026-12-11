/**
 * SWK 50/50 net commission split, shared by deals (jobs), leases and transactions.
 *
 *   Company net pool = gross commission − 3rd-party (A2A) partner share
 *   Advisor share    = 50% of the pool (rounded to fils)
 *   Company share    = pool − advisor share   (so the two halves always add up to the pool exactly)
 *
 * The A2A amount is derived from the A2A % whenever a % is set, unless the user typed an amount themselves
 * (a manual amount on a new record, or an amount changed in this save).
 */
const r2 = (n: number) => Math.round(n * 100) / 100

export interface A2AInput {
  gross: number
  isA2A: boolean
  pct: number
  amount: number
  old?: { gross: number; pct: number; amount: number } | null
}

/** Returns the A2A partner amount to store. */
export function resolveA2AAmount({ gross, isA2A, pct, amount, old }: A2AInput): number {
  if (!isA2A) return r2(Math.max(0, amount || 0))
  if (pct > 0) {
    const manualOnNew = !old && amount > 0
    const manualEdit = !!old && amount > 0 && amount !== old.amount
    if (!manualOnNew && !manualEdit) return r2(gross * pct / 100)
  }
  return r2(Math.max(0, amount || 0))
}

export function splitNetPool(gross: number, a2a: number) {
  const netPool = Math.max(0, r2(gross - Math.max(0, a2a)))
  const advisor = r2(netPool / 2)
  return { netPool, advisor, company: r2(netPool - advisor) }
}
