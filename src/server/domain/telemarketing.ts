/**
 * UAE marketing-call rules (Cabinet Resolutions 56 and 57 of 2024): marketing calls only from 9:00 to 18:00, and never to
 * a person who asked not to be contacted. Used wherever SWK OS itself places a call or sends a message to a prospect.
 */
import { q } from '../db'
import { normalizePhone } from '../integrations/whatsapp'
import { getSetting } from '../settings'
import { HttpError } from '../util'

export const DNC_RESULT = 'Not Interested / DNC'
/** The last nine digits are the same however the number was typed (0501234567, +971 50 123 4567, 971501234567). */
export const phoneKey = (phone: unknown) => normalizePhone(String(phone ?? '')).slice(-9)

/** Everyone who asked not to be contacted: a calling result, or a lead or client marked "Opted out". */
export function doNotContact(): Set<string> {
  const rows = q.all<{ phone: string }>(
    `SELECT phone FROM cold_calls WHERE status = ? AND deleted_at IS NULL
     UNION SELECT phone FROM call_numbers WHERE status = ?
     UNION SELECT phone FROM leads WHERE marketing_consent = 'Opted out' AND deleted_at IS NULL
     UNION SELECT phone FROM parties WHERE marketing_consent = 'Opted out' AND deleted_at IS NULL`,
    DNC_RESULT, DNC_RESULT,
  )
  return new Set(rows.map(r => phoneKey(r.phone)).filter(k => k.length === 9))
}

export function assertMayContact(phone: string) {
  if (doNotContact().has(phoneKey(phone))) throw new HttpError(403, 'This person asked not to be contacted. UAE rules do not allow marketing calls or messages to them.')
}

export function assertMayCall(phone: string, at = new Date()) {
  assertMayContact(phone)
  const [from, to] = String(getSetting('marketing_call_hours')).split('-')
  const time = at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit' })
  if (time < from! || time >= to!) throw new HttpError(403, `Marketing calls are allowed only from ${from} to ${to}, under UAE rules. Call again in that time.`)
}
