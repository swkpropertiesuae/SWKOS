/**
 * Whose leads, enquiries, deals and pipeline a user may read (rule: recordVisibility in src/server/staff-access.ts).
 * The engine applies it to every generic list and record; routes with their own SQL read through scopedDb(user).
 */
import { q } from '../db'
import { ADMIN_EMAILS, INDEPENDENT_EMAILS, isAdminSwkUser, isOwnerSwkUser, OWNER_EMAILS, recordVisibility } from '../staff-access'
import { CONFIDENTIAL_WA_ORIGINS } from '../integrations/whatsapp'

type User = { id: number; email?: string | null; role_name?: string | null; party_id?: number | null; permissions?: unknown } | null | undefined
/** users / agents / employees = columns naming the person responsible; via = visible when the linked record is. */
type Rule = { users?: string[]; agents?: string[]; employees?: string[]; via?: [column: string, table: string][] }

// jobs.owner_id is the property owner (a client), never a staff member.
const RULES: Record<string, Rule> = {
  leads: { users: ['owner_id', 'promoter_id'] },
  opportunities: { users: ['owner_id'] },
  cold_calls: { users: ['owner_id'] },
  activities: { users: ['owner_id'] },
  quotations: { users: ['salesperson_id'] },
  contracts: { users: ['owner_id'] },
  mortgage_cases: { users: ['owner_id'] },
  mortgage_desk_events: { users: ['owner_id'], via: [['mortgage_case_id', 'mortgage_cases']] },
  jobs: { agents: ['agent_id', 'buyer_agent_id'] },
  viewings: { agents: ['agent_id'] },
  offers: { agents: ['buyer_agent_id', 'listing_agent_id'] },
  sales_contracts: { users: ['prepared_by_id'], agents: ['listing_agent_id', 'buyer_agent_id'] },
  transactions: { agents: ['primary_agent_id', 'co_agent_id'] },
  dld_filings: { agents: ['agent_id'] },
  // the owner's name and number, the last price and the title deed are in here; the others see /api/secondary
  secondary_listings: { users: ['advisor_id'] },
  leases: { users: ['prepared_by_id'], agents: ['agent_id'] },
  agent_commissions: { agents: ['agent_id'] },
  expenses: { employees: ['employee_id'] },
  commission_payments: { agents: ['agent_id'] },
  commission_entitlements: { agents: ['agent_id'], employees: ['employee_id'] },
  communications: { users: ['assigned_user_id'], via: [['lead_id', 'leads'], ['job_id', 'jobs']] },
  whatsapp_messages: { via: [['lead_id', 'leads'], ['party_id', 'parties']] },
  message_drafts: { via: [['lead_id', 'leads']] },
  sequence_enrolments: { via: [['lead_id', 'leads']] },
  unit_holds: { via: [['lead_id', 'leads']] },
  job_charges: { via: [['job_id', 'jobs']] },
  job_events: { via: [['job_id', 'jobs']] },
  commercial_terms: { via: [['job_id', 'jobs']] },
  offplan_assignments: { via: [['job_id', 'jobs']] },
  developer_requests: { via: [['job_id', 'jobs']] },
  deal_withdrawals: { via: [['job_id', 'jobs']] },
  parties: { users: ['salesperson_id'] },
  contacts: { via: [['party_id', 'parties']] },
}

const list = (ids: number[]) => (ids.length ? ids.map(Number).join(',') : '-1')
const userIds = (emails: readonly string[]) => q.all<{ id: number }>(`SELECT id FROM users WHERE lower(email) IN (${emails.map(() => '?').join(',')})`, ...emails).map(r => Number(r.id))
const employeesOf = (uids: number[]) => q.all<{ id: number }>(`SELECT id FROM employees WHERE user_id IN (${list(uids)}) AND deleted_at IS NULL`).map(r => Number(r.id))
export const agentsOf = (uids: number[]) => q.all<{ id: number }>(
  `SELECT id FROM agents WHERE deleted_at IS NULL AND (lower(email) IN (SELECT lower(email) FROM users WHERE id IN (${list(uids)})) OR employee_id IN (SELECT id FROM employees WHERE user_id IN (${list(uids)}) AND deleted_at IS NULL))`,
).map(r => Number(r.id))

const CONFIDENTIAL_WA_ORIGINS_SQL = CONFIDENTIAL_WA_ORIGINS.map(o => `'${o.replace(/'/g, "''")}'`).join(',')

/** The filter for one table as SQL with ids already inlined (all integers), or null when the user may see every row. */
function condition(user: User, table: string): string | null {
  const rule = RULES[table]
  const mode = recordVisibility(user)
  const uid = Number(user?.id ?? 0)

  if (table === 'whatsapp_messages') {
    const privateGuard = `(owner_user_id = ${uid} OR COALESCE(crm_synced, 1) = 1)`
    const selfNoteGuard = `(COALESCE(origin, '') <> 'self_note' OR owner_user_id = ${uid})`
    const isOwnerOrAdmin = Boolean(user && !user.party_id && (isOwnerSwkUser(user) || isAdminSwkUser(user)))
    const confGuard = isOwnerOrAdmin ? null : `COALESCE(origin, '') NOT IN (${CONFIDENTIAL_WA_ORIGINS_SQL})`
    const baseParts = [privateGuard, selfNoteGuard, ...(confGuard ? [confGuard] : [])]
    if (mode === 'all') {
      return `(${baseParts.join(' AND ')})`
    }
    if (mode === 'own') {
      const or = [`owner_user_id = ${uid}`, `created_by = ${uid}`]
      for (const [c, t] of rule.via ?? []) or.push(`${c} IN (SELECT id FROM ${t} WHERE ${condition(user, t)})`)
      return `(${baseParts.join(' AND ')} AND (${or.join(' OR ')}))`
    }
    // Manager ('team'): sees shared company/Cloud API + managed staff CRM rows; NEVER Owner Shabib, Admin, or Independent Rex
    const independent = userIds([...INDEPENDENT_EMAILS])
    const outside = [...userIds([...OWNER_EMAILS]), ...userIds([...ADMIN_EMAILS]), ...independent]
    const via = (rule.via ?? []).map(([c, t]) => `(${c} IS NULL OR ${c} IN (SELECT id FROM ${t} WHERE ${condition(user, t)}))`)
    const teamGuard = `(owner_user_id = ${uid} OR created_by = ${uid} OR (COALESCE(owner_user_id, 0) NOT IN (${list(outside)}) AND COALESCE(created_by, 0) NOT IN (${list(independent)}) AND ${via.join(' AND ')}))`
    return `(${baseParts.join(' AND ')} AND ${teamGuard})`
  }

  if (!rule || mode === 'all') return null
  if (mode === 'own') {
    const or = [`created_by = ${uid}`]
    for (const c of rule.users ?? []) or.push(`${c} = ${uid}`)
    if (rule.agents) { const a = list(agentsOf([uid])); for (const c of rule.agents) or.push(`${c} IN (${a})`) }
    if (rule.employees) { const e = list(employeesOf([uid])); for (const c of rule.employees) or.push(`${c} IN (${e})`) }
    for (const [c, t] of rule.via ?? []) or.push(`${c} IN (SELECT id FROM ${t} WHERE ${condition(user, t)})`)
    if (table === 'parties') {
      // Clients on the person's own files, and companies that are not clients (developers, banks, suppliers).
      for (const [c, t] of [['client_id', 'jobs'], ['converted_party_id', 'leads'], ['party_id', 'opportunities'], ['tenant_id', 'leases'], ['landlord_id', 'leases'], ['buyer_id', 'offers'], ['party_id', 'mortgage_cases']] as const)
        or.push(`id IN (SELECT ${c} FROM ${t} WHERE ${condition(user, t)})`)
      or.push('(COALESCE(is_customer, 0) = 0 AND COALESCE(is_landlord, 0) = 0 AND COALESCE(is_tenant, 0) = 0)')
    }
    return `(${or.join(' OR ')})`
  }
  // Manager: hidden only when every person on the record is outside his departments. Records nobody is on yet stay
  // visible so he can hand them out, unless the Independent advisor entered them.
  const independent = userIds([...INDEPENDENT_EMAILS])
  const outside = [...userIds([...OWNER_EMAILS]), ...independent]
  const holders: [string, string][] = [
    ...(rule.users ?? []).map((c): [string, string] => [c, list(outside)]),
    ...(rule.agents?.length ? rule.agents.map((c): [string, string] => [c, list(agentsOf(outside))]) : []),
    ...(rule.employees?.length ? rule.employees.map((c): [string, string] => [c, list(employeesOf(outside))]) : []),
  ]
  const via = (rule.via ?? []).map(([c, t]) => `(${c} IS NULL OR ${c} IN (SELECT id FROM ${t} WHERE ${condition(user, t)}))`)
  if (!holders.length) return `(created_by = ${uid} OR (${[...via, `COALESCE(created_by, 0) NOT IN (${list(independent)})`].join(' AND ')}))`
  const nobody = holders.map(([c]) => `${c} IS NULL`).join(' AND ')
  const visible = `(created_by = ${uid} OR ${holders.map(([c, ids]) => `(${c} IS NOT NULL AND ${c} NOT IN (${ids}))`).join(' OR ')} OR (${nobody} AND COALESCE(created_by, 0) NOT IN (${list(independent)})))`
  if (table !== 'parties') return visible
  // A client whose only deals belong to people outside his departments is theirs, whoever typed the client in.
  const jobs = condition(user, 'jobs')
  return `(${visible} AND (id NOT IN (SELECT client_id FROM jobs WHERE client_id IS NOT NULL AND deleted_at IS NULL AND NOT ${jobs}) OR id IN (SELECT client_id FROM jobs WHERE client_id IS NOT NULL AND ${jobs})))`
}

export const recordScopeSql = condition

const NOT_ALIAS = 'where|on|left|right|inner|outer|cross|join|group|order|limit|union|having|set|using|and|or|as'
const TABLES = new RegExp(`\\b(FROM|JOIN)\\s+(${Object.keys(RULES).join('|')})\\b(?:\\s+(?:AS\\s+)?(?!(?:${NOT_ALIAS})\\b)([a-z_]\\w*))?`, 'gi')

/** Rewrites a SELECT so every lead / deal table in it holds only the rows this user may see. */
export function scopeSql(user: User, sql: string): string {
  return sql.replace(TABLES, (m, kw: string, table: string, alias?: string) => {
    const cond = condition(user, table.toLowerCase())
    return cond ? `${kw} (SELECT * FROM ${table} WHERE ${cond}) ${alias ?? table}` : m
  })
}

/** The database reader limited to what this user may see. Reads only: use the engine for changes. */
export function scopedDb(user: User): Pick<typeof q, 'all' | 'get' | 'val'> {
  return {
    all: ((sql: string, ...a: any[]) => q.all(scopeSql(user, sql), ...a)) as typeof q.all,
    get: ((sql: string, ...a: any[]) => q.get(scopeSql(user, sql), ...a)) as typeof q.get,
    val: ((sql: string, ...a: any[]) => q.val(scopeSql(user, sql), ...a)) as typeof q.val,
  }
}

export type Person = { id: number; name: string; email: string }
/** The staff whose own entries (daily work, plans, claims, calls) this user may read. */
export function peopleFor(user: User): Person[] {
  const mode = recordVisibility(user)
  const outside = (e: string) => OWNER_EMAILS.has(e.toLowerCase()) || INDEPENDENT_EMAILS.has(e.toLowerCase())
  return q.all<any>(`SELECT id, name, email FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL ORDER BY name`)
    .map(u => ({ id: Number(u.id), name: String(u.name || u.email), email: String(u.email || '') }))
    .filter(u => mode === 'all' || u.id === Number(user?.id) || (mode === 'team' && !outside(u.email)))
}
