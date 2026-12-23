/**
 * Every enquiry from outside (website forms, live chat, portals, ads, partners, client portal) in one list,
 * next to the lead it belongs to. The team is told at once; whoever has not been answered is raised again
 * after one hour, and then every hour between 09:00 and 21:00 Dubai time until somebody answers.
 */
import { isRestrictedPublicProfile } from '../../shared/zero-shabib-guard'
import { emitChange } from '../changefeed'
import { q } from '../db'
import { getDef, patchRecord, SYSTEM_CTX } from '../engine'
import { notify } from '../notify'
import { canHandleEnquiries } from '../staff-access'
import { nowIso } from '../util'

export type Side = 'visitor' | 'staff' | 'system'
/** Threads the other side reads inside our own pages, so a reply typed in the OS reaches them there. */
const LIVE_SOURCES = new Set(['Website chat', 'Partner message', 'Client portal'])
export const isLiveThread = (source: string) => LIVE_SOURCES.has(source)
export const enquiryRef = (id: number) => `ENQ-${String(id).padStart(5, '0')}`

/** Owner, Admin, Operations Manager and IT, plus the person the enquiry was given to. */
function audience(assignedTo?: number | null): number[] {
  const team = q.all<any>(`SELECT u.id, u.email, u.name, r.name AS role FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL`).filter(canHandleEnquiries).map(u => Number(u.id))
  return [...new Set([...team, ...(assignedTo ? [Number(assignedTo)] : [])])]
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const tell = (e: any, title: string, body: string, dedupe: string, op: 'create' | 'update' = 'update', except?: number) => {
  for (const id of audience(e.assigned_to)) {
    emitChange('enquiries', '', Number(e.id), op, id)
    if (id !== except) notify(id, title, clip(body, 180), `/enquiries?id=${e.id}`, 'enquiry', `${dedupe}:${id}`)
  }
}
/** Screens refresh without a pop-up. */
export const touch = (e: any) => { for (const id of audience(e.assigned_to)) emitChange('enquiries', '', Number(e.id), 'update', id) }

interface NewEnquiry { source: string; name?: string; phone?: string; email?: string; message?: string; pageUrl?: string; leadId?: number | null; partnerId?: number | null; partyId?: number | null; visitorHash?: string }

export function openEnquiry(b: NewEnquiry): number {
  const now = nowIso()
  const owner = b.leadId ? q.val<number>(`SELECT owner_id FROM leads WHERE id = ?`, b.leadId) ?? null : null
  const id = Number(q.insert(
    `INSERT INTO enquiries (source, name, phone, email, page_url, lead_id, partner_id, party_id, visitor_hash, status, assigned_to, waiting_since, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,'New',?,?,?,?)`,
    b.source, b.name ?? '', b.phone ?? '', b.email ?? '', b.pageUrl ?? '', b.leadId ?? null, b.partnerId ?? null, b.partyId ?? null, b.visitorHash ?? null, owner, now, now, now,
  ))
  if (b.message) q.insert(`INSERT INTO enquiry_messages (enquiry_id, from_side, body, created_at) VALUES (?, 'visitor', ?, ?)`, id, b.message, now)
  tell({ id, assigned_to: owner }, `New enquiry: ${b.name || b.phone || b.email || b.source}`, `${b.source}${b.message ? `. ${b.message}` : ''}`, `enquiry-${id}`, 'create')
  return id
}

/** A message from the visitor, partner or client: the enquiry waits for us again (and reopens if it was closed). */
export function visitorWrites(e: any, body: string): number {
  const now = nowIso()
  const id = Number(q.insert(`INSERT INTO enquiry_messages (enquiry_id, from_side, body, created_at) VALUES (?, 'visitor', ?, ?)`, e.id, body, now))
  q.run(`UPDATE enquiries SET waiting_since = COALESCE(waiting_since, ?), reminded_at = CASE WHEN waiting_since IS NULL THEN NULL ELSE reminded_at END, status = CASE WHEN status IN ('Closed','Answered') THEN 'In progress' ELSE status END, updated_at = ? WHERE id = ?`, now, now, e.id)
  tell(e, `${e.name || e.source} wrote again`, body, `enquiry-msg-${id}`)
  return id
}

/** Somebody of ours answered: the clock stops, and the lead counts as contacted. */
export function staffAnswers(e: any, user: { id: number }, body: string, side: Side = 'staff'): number {
  const now = nowIso()
  const id = Number(q.insert(`INSERT INTO enquiry_messages (enquiry_id, from_side, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)`, e.id, side, user.id, body, now))
  q.run(`UPDATE enquiries SET waiting_since = NULL, reminded_at = NULL, status = 'Answered', assigned_to = COALESCE(assigned_to, ?), first_response_at = COALESCE(first_response_at, ?), first_response_by = COALESCE(first_response_by, ?), updated_at = ? WHERE id = ?`, user.id, now, user.id, now, e.id)
  if (e.lead_id && q.val(`SELECT 1 FROM leads WHERE id = ? AND status = 'New' AND deleted_at IS NULL`, e.lead_id)) patchRecord(getDef('leads'), Number(e.lead_id), { status: 'Contacted' }, SYSTEM_CTX)
  touch({ ...e, assigned_to: e.assigned_to ?? user.id })
  return id
}

// ---------------------------------------------------------------- partner and client portal: one running conversation per account
type Account = { partnerId?: number; partyId?: number }
const threadOf = (a: Account) => a.partnerId
  ? q.get<any>(`SELECT * FROM enquiries WHERE partner_id = ? AND source = 'Partner message' ORDER BY id DESC LIMIT 1`, a.partnerId)
  : q.get<any>(`SELECT * FROM enquiries WHERE party_id = ? AND source = 'Client portal' ORDER BY id DESC LIMIT 1`, a.partyId)

/** What the other side may see: their words and ours, with a first name, never internal notes. */
export function outsideMessages(enquiryId: number, afterId = 0) {
  return q.all<any>(`SELECT m.id, m.from_side, m.body, m.created_at, u.name FROM enquiry_messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.enquiry_id = ? AND m.id > ? AND m.from_side <> 'system' ORDER BY m.id LIMIT 300`, enquiryId, afterId)
    .map(m => ({ id: Number(m.id), mine: m.from_side === 'visitor', by: m.from_side !== 'staff' ? '' : !m.name || isRestrictedPublicProfile({ name: m.name }) ? 'SWK Properties' : String(m.name).split(' ')[0], body: m.body, at: m.created_at }))
}
export function accountThread(a: Account) {
  const e = threadOf(a)
  return { messages: e ? outsideMessages(Number(e.id)) : [] }
}
export function accountWrites(a: Account & { source: string; name: string; phone: string; email: string }, body: string) {
  const e = threadOf(a)
  if (e) visitorWrites(e, body)
  else openEnquiry({ ...a, message: body })
  return accountThread(a)
}

/** Runs every minute. The first reminder comes one hour after the message, day or night; the next ones only 09:00–21:00. */
export function enquiryReminderTick(now = new Date()): number {
  // Answered from the lead itself (called, status changed): nothing left to remind about.
  q.run(`UPDATE enquiries SET waiting_since = NULL, status = 'Answered', first_response_at = COALESCE(first_response_at, (SELECT l.first_response_at FROM leads l WHERE l.id = enquiries.lead_id)) WHERE waiting_since IS NOT NULL AND source NOT IN ('Website chat','Partner message','Client portal') AND EXISTS (SELECT 1 FROM leads l WHERE l.id = enquiries.lead_id AND l.first_response_at IS NOT NULL AND l.first_response_at >= enquiries.waiting_since)`)
  const hourAgo = new Date(now.getTime() - 3600_000).toISOString()
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', hourCycle: 'h23' }).format(now))
  const day = hour >= 9 && hour < 21
  const late = q.all<any>(`SELECT * FROM enquiries WHERE waiting_since IS NOT NULL AND waiting_since <= ? AND (reminded_at IS NULL${day ? ' OR reminded_at <= ?' : ''}) ORDER BY id LIMIT 100`, hourAgo, ...(day ? [hourAgo] : []))
  for (const e of late) {
    const hours = Math.max(1, Math.floor((now.getTime() - new Date(e.waiting_since).getTime()) / 3600_000))
    q.run(`UPDATE enquiries SET reminded_at = ? WHERE id = ?`, now.toISOString(), e.id)
    tell(e, `Not answered for ${hours} ${hours === 1 ? 'hour' : 'hours'}: ${e.name || e.phone || e.source}`, `${e.source}. Please answer now.`, `enquiry-late-${e.id}-${now.toISOString().slice(0, 16)}`)
  }
  return late.length
}
