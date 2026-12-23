/**
 * Who leads whom ("Reports to" on the employee record) and whose activity a person may open:
 * Owner and Admin everyone, the Operations Manager his departments, HR all staff (client details hidden),
 * a team leader the people below them, everybody else only themselves.
 */
import { q } from '../db'
import { canAssignCalls, canViewEmployeeRecords, isExemptFromOperationalTracking, recordVisibility } from '../staff-access'
import { peopleFor, type Person } from './deal-scope'

type User = NonNullable<Parameters<typeof peopleFor>[0]>

/** Owner, Admin and HR set up teams: the same people who hand out calling numbers. */
export const canBuildTeams = canAssignCalls

/** Users below this person in "Reports to", at any depth. */
export function reportsBelow(userId: number): number[] {
  const rows = q.all<any>(`SELECT id, user_id, manager_id FROM employees WHERE deleted_at IS NULL`)
  const seen = new Set(rows.filter(r => Number(r.user_id) === userId).map(r => Number(r.id)))
  const found: number[] = []
  for (let level = [...seen]; level.length;) {
    const next = rows.filter(r => r.manager_id && level.includes(Number(r.manager_id)) && !seen.has(Number(r.id)))
    for (const r of next) { seen.add(Number(r.id)); if (r.user_id) found.push(Number(r.user_id)) }
    level = next.map(r => Number(r.id))
  }
  return found
}

/** Everyone whose activity this user may open, themselves included. */
export function activityPeople(user: User): Person[] {
  if (recordVisibility(user) !== 'own') return peopleFor(user)
  const everyone = q.all<any>(`SELECT u.id, u.name, u.email, r.name AS role FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL ORDER BY u.name`)
  const below = new Set(reportsBelow(Number(user.id)))
  const hr = canViewEmployeeRecords(user)
  return everyone
    .filter(u => Number(u.id) === Number(user.id) || ((below.has(Number(u.id)) || hr) && !isExemptFromOperationalTracking(u)))
    .map(u => ({ id: Number(u.id), name: String(u.name || u.email), email: String(u.email || '') }))
}

/** Client names and phones in someone's activity: hidden from HR, shown to the person, their leaders and management. */
export const seesClientsOf = (user: User, userId: number) =>
  userId === Number(user.id) || recordVisibility(user) !== 'own' || reportsBelow(Number(user.id)).includes(userId)
