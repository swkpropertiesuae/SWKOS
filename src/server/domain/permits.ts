/**
 * Trakheesi permits, the adverts that use them, and the alerts when the unit behind them is gone.
 *  - A permit belongs to a unit. Its adverts are the portal listings with the same permit number or the same unit.
 *  - When a unit is closed (next inventory list, DLD record) or the permit ended while an advert is live, the Manager is
 *    told. Without an answer three hours later the Owner is told.
 */
import { q, tx } from '../db'
import { createRecord, getDef, insertRow, patchRecord, SYSTEM_CTX, type Ctx } from '../engine'
import { notify } from '../notify'
import { isManagerSwkUser, isOwnerSwkUser } from '../staff-access'
import { bad, daysBetween, fromCents, nowIso, safeJson, todayStr } from '../util'
import { showDates, momentOf } from '../../shared/dates'
import { LISTING_PORTALS } from '../../shared/entities/swk-extras'

export const OWNER_AFTER_HOURS = 3
/** Found at night: the Manager is told from this hour on, and the three hours start then. */
export const MORNING = 7

export const people = (is: (u: { email: string; role_name: string | null }) => boolean) =>
  q.all<{ id: number; email: string; role_name: string | null }>(`SELECT u.id, u.email, r.name AS role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL`).filter(is).map(u => u.id)

// ------------------------------------------------------------------ adverts
export interface Advert { id: number; portal: string; title: string; listing_url: string | null; status: string; permit_no: string | null; unit_id: number | null; link_check?: string | null; link_checked_at?: string | null; website?: boolean }
/** Every advert that belongs to one of these permits or units, live or not. */
function allAdverts(): Advert[] {
  const portal = q.all<Advert>(`SELECT id, portal, title, listing_url, status, permit_no, unit_id, link_check, link_checked_at FROM portal_listings WHERE deleted_at IS NULL AND ((permit_no IS NOT NULL AND permit_no <> '') OR unit_id IS NOT NULL)`)
  const site = q.all<{ id: number; title: string; slug: string; status: string; payload: string | null }>(`SELECT id, title, slug, status, payload FROM website_listings WHERE deleted_at IS NULL AND payload LIKE '%permitNumber%'`).flatMap(w => {
    const permit_no = String(safeJson<any>(w.payload, {})?.dld?.permitNumber ?? '').trim()
    return permit_no ? [{ id: Number(w.id), portal: 'SWK website', title: w.title, listing_url: `/e/website_listings/${w.id}`, status: ['available', 'reserved'].includes(w.status) ? 'Live' : 'Sold / rented', permit_no, unit_id: null, website: true }] : []
  })
  return [...portal, ...site]
}
const permitKey = (s: unknown) => String(s ?? '').replace(/[^0-9a-z]/gi, '').toLowerCase()
export function advertIndex() {
  const byPermit = new Map<string, Advert[]>(), byUnit = new Map<number, Advert[]>()
  for (const a of allAdverts()) {
    if (permitKey(a.permit_no)) byPermit.set(permitKey(a.permit_no), [...(byPermit.get(permitKey(a.permit_no)) ?? []), a])
    if (a.unit_id) byUnit.set(Number(a.unit_id), [...(byUnit.get(Number(a.unit_id)) ?? []), a])
  }
  return (permitNo?: string | null, unitId?: number | null) => [...new Set([...(permitNo ? byPermit.get(permitKey(permitNo)) ?? [] : []), ...(unitId ? byUnit.get(Number(unitId)) ?? [] : [])])]
}
const live = (a: Advert) => ['Live', 'Paused'].includes(a.status)

/** Adverts imported from the portals carry permit numbers: each number becomes a permit once. */
export function permitsFromAdverts(): number {
  const rows = q.all<any>(`SELECT id, permit_no, unit_id, property_id, purpose, agent_id, title, building FROM portal_listings WHERE deleted_at IS NULL AND permit_no IS NOT NULL AND permit_no <> '' ORDER BY (status = 'Live') DESC, id`)
  const have = new Set(q.all<{ permit_no: string }>(`SELECT permit_no FROM trakheesi_permits`).map(p => permitKey(p.permit_no)))
  let added = 0
  for (const r of rows) {
    const no = String(r.permit_no).trim(), key = permitKey(no)
    if (key.length < 4 || no.length > 40 || have.has(key)) continue
    have.add(key)
    insertRow(getDef('trakheesi_permits'), { permit_no: no, unit_id: r.unit_id, property_id: r.property_id, unit_label: String(r.building || r.title || '').slice(0, 200), purpose: r.purpose === 'Rent' ? 'Rent' : 'Sale', agent_id: r.agent_id, notes: 'From the portal adverts. Choose the unit, so the OS can watch it.' })
    added++
  }
  return added
}

// ------------------------------------------------------------------ alerts
export interface NewAlert { key: string; kind: 'Inventory list' | 'DLD record' | 'Permit ended'; title: string; details: string; sure?: boolean; permit_id?: number | null; unit_id?: number | null; list_id?: number | null; night?: boolean }
export function raiseAlert(a: NewAlert): boolean {
  if (q.val(`SELECT 1 FROM permit_alerts WHERE alert_key = ?`, a.key)) return false
  // One open question per unit is enough: a second source adds what it saw.
  const open = a.unit_id ? q.get<any>(`SELECT id, details FROM permit_alerts WHERE deleted_at IS NULL AND status = 'Open' AND unit_id = ?`, a.unit_id) : null
  if (open) { patchRecord(getDef('permit_alerts'), Number(open.id), { details: String(open.details ?? '').includes(a.details) ? open.details : `${open.details}\n${a.details}`.slice(0, 4000) }, SYSTEM_CTX); return false }
  insertRow(getDef('permit_alerts'), { alert_key: a.key, kind: a.kind, title: a.title.slice(0, 300), details: a.details, sure: a.sure !== false, permit_id: a.permit_id ?? null, unit_id: a.unit_id ?? null, list_id: a.list_id ?? null, status: 'Open', raised_at: nowIso(), from_night: !!a.night })
  return true
}

export interface UnitClosed { unit_id: number; reason: string }
/** Units that are not available any more: an alert for each one that has an active permit or a live advert. */
export function unitsClosed(units: UnitClosed[], list: { id: number | null; source: string }): number {
  if (!units.length) return 0
  const adverts = advertIndex(), active = q.all<any>(`SELECT id, permit_no, unit_id FROM trakheesi_permits WHERE deleted_at IS NULL AND status = 'Active' AND unit_id IS NOT NULL ORDER BY id`)
  let n = 0
  for (const u of units) {
    const permits = active.filter(p => Number(p.unit_id) === u.unit_id)
    const on = [...new Set([...permits.flatMap(p => adverts(p.permit_no, u.unit_id)), ...adverts(null, u.unit_id)])].filter(live)
    if (!permits.length && !on.length) continue
    const name = unitName(u.unit_id)
    if (raiseAlert({
      key: list.id ? `list:${list.id}:${u.unit_id}` : `unit:${u.unit_id}:${permits.map(p => p.id).join('.')}:${on.map(a => a.id).join('.')}:${u.reason}`, kind: 'Inventory list', unit_id: u.unit_id, permit_id: permits[0]?.id ?? null, list_id: list.id,
      title: `Remove the adverts: ${name}`,
      details: `${u.reason} (${list.source}).${permits.length ? ` Permit ${permits.map(p => p.permit_no).join(', ')}.` : ''} ${on.length ? `Live on ${on.map(a => a.portal).join(', ')}.` : 'No live advert is recorded in the OS: check the portals.'}`,
    })) n++
  }
  if (n) alertTick()
  return n
}
export function unitName(unitId: number): string {
  const u = q.get<any>(`SELECT u.unit_no, COALESCE(NULLIF(p.project_name, ''), p.title) AS project FROM units u LEFT JOIN properties p ON p.id = u.property_id WHERE u.id = ?`, unitId)
  return u ? `Unit ${u.unit_no}${u.project ? `, ${u.project}` : ''}` : `Unit #${unitId}`
}
/** A unit that is on the newest list again answers its own alert. */
export function unitsBack(unitIds: number[]) {
  const back = new Set(unitIds)
  for (const a of q.all<{ id: number; unit_id: number }>(`SELECT id, unit_id FROM permit_alerts WHERE deleted_at IS NULL AND status = 'Open' AND kind = 'Inventory list'`)) if (back.has(Number(a.unit_id))) patchRecord(getDef('permit_alerts'), Number(a.id), { status: 'Back on the list', answered_at: nowIso() }, SYSTEM_CTX)
}

/** However a unit was closed (a list, or a person changing its status), a permit or a live advert on it raises the alert. */
export function closedUnitsWithAdverts(): number {
  const rows = q.all<{ id: number; status: string }>(`SELECT u.id, u.status FROM units u WHERE u.deleted_at IS NULL AND u.status IN ('Sold', 'Rented', 'Blocked')
    AND (EXISTS (SELECT 1 FROM trakheesi_permits p WHERE p.unit_id = u.id AND p.deleted_at IS NULL AND p.status = 'Active')
      OR EXISTS (SELECT 1 FROM portal_listings l WHERE l.unit_id = u.id AND l.deleted_at IS NULL AND l.status IN ('Live', 'Paused')))
    AND NOT EXISTS (SELECT 1 FROM permit_alerts a WHERE a.unit_id = u.id AND a.deleted_at IS NULL AND a.status = 'Open')`)
  return unitsClosed(rows.map(r => ({ unit_id: Number(r.id), reason: `The unit is ${r.status}` })), { id: null, source: 'SWK OS' })
}

/** Every minute: tells the Manager about new alerts, and the Owner when three hours passed without an answer. */
export function alertTick(now = new Date()): { manager: number; owner: number } {
  const done = { manager: 0, owner: 0 }
  const open = q.all<any>(`SELECT * FROM permit_alerts WHERE deleted_at IS NULL AND status = 'Open' AND owner_alerted_at IS NULL ORDER BY id LIMIT 200`)
  if (!open.length) return done
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', hourCycle: 'h23' }).format(now))
  const managers = people(isManagerSwkUser), owners = people(isOwnerSwkUser)
  for (const a of open) {
    const link = `/permits?alert=${a.id}`, def = getDef('permit_alerts')
    if (!a.manager_alerted_at) {
      if (Number(a.from_night) && hour < MORNING) continue
      for (const id of managers) notify(id, a.title, showDates(a.details ?? ''), link, 'alert', `permit-alert-${a.id}`)
      patchRecord(def, Number(a.id), { manager_alerted_at: now.toISOString() }, SYSTEM_CTX)
      done.manager++
      if (managers.length) continue // without a Manager the Owner is told right away
    } else if (now.getTime() - momentOf(a.manager_alerted_at).getTime() < OWNER_AFTER_HOURS * 3600_000) continue
    for (const id of owners) notify(id, managers.length ? `No answer from the Manager for ${OWNER_AFTER_HOURS} hours: ${a.title}` : a.title, showDates(a.details ?? ''), link, 'alert', `permit-alert-owner-${a.id}`)
    patchRecord(def, Number(a.id), { owner_alerted_at: now.toISOString() }, SYSTEM_CTX)
    done.owner++
  }
  return done
}

/** The answer: the adverts are taken down (their status and the permit follow), or the unit is still available. */
export function answerAlert(id: number, answer: 'removed' | 'available', note: string, ctx: Ctx) {
  const a = q.get<any>(`SELECT * FROM permit_alerts WHERE id = ? AND deleted_at IS NULL`, id)
  if (!a) throw bad('This alert was removed')
  if (a.status !== 'Open') throw bad(`This alert is already answered: ${a.status}`)
  if (answer === 'available' && a.kind === 'Permit ended') throw bad('Open the permit and enter its new end date: that answers this alert')
  if (answer === 'available' && note.trim().length < 3) throw bad('Write in a few words why the adverts may stay')
  const sys = { ...ctx, system: true }
  const permit = a.permit_id ? q.get<any>(`SELECT * FROM trakheesi_permits WHERE id = ?`, a.permit_id) : null
  tx(() => {
    if (answer === 'removed') {
      const rent = (permit?.purpose ?? (a.unit_id && Number(q.val(`SELECT rent_annual FROM units WHERE id = ?`, a.unit_id)) > 0 && !Number(q.val(`SELECT sale_price FROM units WHERE id = ?`, a.unit_id)) ? 'Rent' : 'Sale')) === 'Rent'
      for (const ad of advertIndex()(permit?.permit_no, a.unit_id ?? permit?.unit_id).filter(live)) {
        if (!ad.website) patchRecord(getDef('portal_listings'), ad.id, { status: a.kind === 'Permit ended' ? 'Expired' : 'Sold / rented' }, sys)
        else if (a.kind !== 'Permit ended') patchRecord(getDef('website_listings'), ad.id, { status: rent ? 'rented' : 'sold' }, sys)
      }
      const permits = a.unit_id ? q.all<any>(`SELECT id FROM trakheesi_permits WHERE deleted_at IS NULL AND status = 'Active' AND unit_id = ?`, a.unit_id) : permit?.status === 'Active' ? [permit] : []
      for (const p of permits) patchRecord(getDef('trakheesi_permits'), Number(p.id), { status: a.kind === 'Permit ended' ? 'Expired' : 'Closed', closed_at: nowIso() }, sys)
    }
    // Still available: the unit goes back on the shelf, otherwise the same alert would come again.
    else if (a.unit_id && q.val(`SELECT 1 FROM units WHERE id = ? AND status IN ('Sold', 'Rented', 'Blocked')`, a.unit_id)) patchRecord(getDef('units'), Number(a.unit_id), { status: 'Available' }, sys)
    patchRecord(getDef('permit_alerts'), id, { status: answer === 'removed' ? 'Adverts removed' : 'Still available', answered_by: ctx.user?.id ?? null, answered_at: nowIso(), answer_note: note.trim().slice(0, 1000) }, sys)
  })
  if (a.owner_alerted_at) for (const o of people(isOwnerSwkUser)) if (o !== ctx.user?.id) notify(o, `Answered: ${a.title}`, `${ctx.user?.name ?? 'Manager'}: ${answer === 'removed' ? 'the adverts are removed' : `still available. ${note}`}`, `/permits?alert=${id}`, 'info', `permit-alert-done-${id}`)
}

/** Permits near their end: the Manager hears it 14, 7, 3 and 1 days before. One that ended with a live advert becomes an alert. */
export function permitExpiry(today = todayStr()): number {
  const adverts = advertIndex(), managers = people(isManagerSwkUser)
  let n = 0
  for (const p of q.all<any>(`SELECT * FROM trakheesi_permits WHERE deleted_at IS NULL AND status = 'Active' AND expiry_date IS NOT NULL AND expiry_date <> ''`)) {
    const left = daysBetween(today, p.expiry_date), name = p.unit_id ? unitName(Number(p.unit_id)) : p.unit_label || `permit ${p.permit_no}`
    if (left < 0) {
      const on = adverts(p.permit_no, p.unit_id).filter(live)
      if (on.length) { if (raiseAlert({ key: `ended:${p.id}:${p.expiry_date}`, kind: 'Permit ended', permit_id: Number(p.id), unit_id: p.unit_id, night: true, title: `Permit ended, adverts still live: ${name}`, details: `Permit ${p.permit_no} ended on ${p.expiry_date}. Live on ${on.map(a => a.portal).join(', ')}. Renew the permit or remove the adverts.` })) n++ }
      else patchRecord(getDef('trakheesi_permits'), Number(p.id), { status: 'Expired' }, SYSTEM_CTX)
    } else if (left <= 14) {
      const step = [1, 3, 7, 14].find(d => left <= d)
      for (const id of managers) notify(id, `Permit ends ${left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}: ${name}`, `Permit ${p.permit_no}, valid until ${showDates(p.expiry_date)}. Renew it, or take the adverts down in time.`, `/permits?id=${p.id}`, 'warning', `permit-exp-${p.id}-${p.expiry_date}-${step}:${id}`)
    }
  }
  return n
}

// ------------------------------------------------------------------ the section
export interface PermitInput { permit_no?: string; unit_id?: number | null; unit_label?: string; purpose?: 'Sale' | 'Rent'; issue_date?: string | null; expiry_date?: string | null; status?: 'Active' | 'Closed' | 'Cancelled'; agent_id?: number | null; notes?: string }
export function savePermit(id: number | null, b: PermitInput, ctx: Ctx): number {
  const sys = { ...ctx, system: true }, def = getDef('trakheesi_permits')
  const old = id ? q.get<any>(`SELECT * FROM trakheesi_permits WHERE id = ? AND deleted_at IS NULL`, id) : null
  if (id && !old) throw bad('This permit was removed')
  const no = String(b.permit_no ?? old?.permit_no ?? '').trim()
  if (permitKey(no).length < 4) throw bad('Enter the permit number as it stands on the Trakheesi permit')
  const twin = q.all<any>(`SELECT id, permit_no FROM trakheesi_permits WHERE deleted_at IS NULL`).find(p => Number(p.id) !== id && permitKey(p.permit_no) === permitKey(no))
  if (twin) throw bad(`Permit ${no} is already in the OS`)
  const unit = b.unit_id ? q.get<any>(`SELECT id, unit_no, property_id, status FROM units WHERE id = ? AND deleted_at IS NULL`, b.unit_id) : null
  if (b.unit_id && !unit) throw bad('The chosen unit was removed. Choose another one.')
  const issue = b.issue_date === undefined ? old?.issue_date : b.issue_date, expiry = b.expiry_date === undefined ? old?.expiry_date : b.expiry_date
  if (issue && expiry && expiry < issue) throw bad('The end date is before the start date')
  const ended = !!expiry && expiry < todayStr()
  const status = b.status === 'Closed' || b.status === 'Cancelled' ? b.status : ended ? 'Expired' : b.status ?? (old?.status === 'Expired' ? 'Active' : old?.status ?? 'Active')
  const rec: Record<string, unknown> = { permit_no: no, issue_date: issue ?? null, expiry_date: expiry ?? null, status, closed_at: status === 'Closed' || status === 'Cancelled' ? old?.closed_at ?? nowIso() : null }
  if (b.unit_id !== undefined) Object.assign(rec, { unit_id: unit ? Number(unit.id) : null, property_id: unit ? Number(unit.property_id) : null })
  for (const k of ['unit_label', 'purpose', 'agent_id', 'notes'] as const) if (b[k] !== undefined) rec[k] = b[k]
  const out = id ? patchRecord(def, id, rec, sys) : createRecord(def, rec, sys)
  if (status !== 'Expired') for (const a of q.all<{ id: number }>(`SELECT id FROM permit_alerts WHERE deleted_at IS NULL AND status = 'Open' AND kind = 'Permit ended' AND permit_id = ?`, Number(out.id))) {
    patchRecord(getDef('permit_alerts'), Number(a.id), { status: status === 'Active' ? 'Still available' : 'Adverts removed', answered_by: ctx.user?.id ?? null, answered_at: nowIso(), answer_note: status === 'Active' ? 'The permit was renewed' : `The permit was ${status.toLowerCase()}` }, sys)
  }
  closedUnitsWithAdverts()
  return Number(out.id)
}

/** Writes down where the unit is advertised: portal and link. The same link twice updates the first one. */
export function saveAdvert(permitId: number, b: { portal: string; listing_url: string; published_date?: string | null }, ctx: Ctx): number {
  const p = q.get<any>(`SELECT * FROM trakheesi_permits WHERE id = ? AND deleted_at IS NULL`, permitId)
  if (!p) throw bad('This permit was removed')
  if (p.status !== 'Active') throw bad(`This permit is ${String(p.status).toLowerCase()}. An advert needs a valid permit.`)
  if (![...LISTING_PORTALS, 'SWK Direct'].includes(b.portal as any)) throw bad('Choose the platform')
  const def = getDef('portal_listings'), sys = { ...ctx, system: true }
  const old = q.get<{ id: number }>(`SELECT id FROM portal_listings WHERE deleted_at IS NULL AND listing_url = ?`, b.listing_url)
  const u = p.unit_id ? q.get<any>(`SELECT * FROM units WHERE id = ?`, p.unit_id) : null
  const rec: Record<string, unknown> = { portal: b.portal, listing_url: b.listing_url, permit_no: p.permit_no, unit_id: p.unit_id, property_id: p.property_id, purpose: p.purpose, agent_id: p.agent_id, status: 'Live', expiry_date: p.expiry_date, published_date: b.published_date || todayStr(), link_check: null, link_checked_at: null }
  if (old) return Number(patchRecord(def, Number(old.id), rec, sys).id)
  const price = u ? fromCents(p.purpose === 'Rent' ? u.rent_annual : u.sale_price) : 0
  return Number(createRecord(def, { ...rec, title: p.unit_id ? unitName(Number(p.unit_id)) : p.unit_label || `Permit ${p.permit_no}`, bedrooms: u?.bedrooms ?? null, size_sqft: u?.area_sqft ?? null, ...(price > 0 ? { price } : {}), department: p.purpose === 'Rent' ? 'Leasing' : 'Secondary' }, sys).id)
}

export function permitsPage() {
  const adverts = advertIndex()
  const names = new Map(q.all<any>(`SELECT u.id, u.unit_no, u.status, COALESCE(NULLIF(pr.project_name, ''), pr.title) AS project FROM units u LEFT JOIN properties pr ON pr.id = u.property_id WHERE u.id IN (SELECT unit_id FROM trakheesi_permits WHERE deleted_at IS NULL AND unit_id IS NOT NULL)`).map(u => [Number(u.id), u]))
  const permits = q.all<any>(`SELECT p.*, a.name AS agent_name FROM trakheesi_permits p LEFT JOIN agents a ON a.id = p.agent_id WHERE p.deleted_at IS NULL ORDER BY (p.status = 'Active') DESC, COALESCE(p.expiry_date, '9999'), p.id DESC LIMIT 2000`).map(p => {
    const u = p.unit_id ? names.get(Number(p.unit_id)) : null
    return {
      id: Number(p.id), permit_no: p.permit_no, unit_id: p.unit_id ? Number(p.unit_id) : null, unit_no: u?.unit_no ?? null, project: u?.project ?? null, unit_status: u?.status ?? null, unit_label: p.unit_label,
      purpose: p.purpose, issue_date: p.issue_date, expiry_date: p.expiry_date, status: p.status, agent_id: p.agent_id ? Number(p.agent_id) : null, agent_name: p.agent_name, notes: p.notes, dld_status: p.dld_status, dld_checked_at: p.dld_checked_at,
      adverts: adverts(p.permit_no, p.unit_id).map(a => ({ id: Number(a.id), portal: a.portal, url: a.listing_url, status: a.status, website: !!a.website, link_check: a.link_check ?? null, link_checked_at: a.link_checked_at ?? null })),
    }
  })
  const alerts = q.all<any>(`SELECT a.*, u.name AS answered_name, p.permit_no FROM permit_alerts a LEFT JOIN users u ON u.id = a.answered_by LEFT JOIN trakheesi_permits p ON p.id = a.permit_id WHERE a.deleted_at IS NULL ORDER BY (a.status = 'Open') DESC, a.id DESC LIMIT 200`).map(a => ({
    id: Number(a.id), title: a.title, details: a.details, kind: a.kind, sure: !!Number(a.sure), status: a.status, permit_id: a.permit_id ? Number(a.permit_id) : null, permit_no: a.permit_no, unit_id: a.unit_id ? Number(a.unit_id) : null,
    raised_at: a.raised_at, manager_alerted_at: a.manager_alerted_at, owner_alerted_at: a.owner_alerted_at, answered_name: a.answered_name, answered_at: a.answered_at, answer_note: a.answer_note,
  }))
  return { permits, alerts }
}
