/**
 * Morning check-in, one set of rules for the website and the app. A day counts only with
 *  1. the person's own phone (one phone per person; another one waits for approval),
 *  2. the right place: the office network, or a field sign-in with live GPS that the Manager, Admin or Owner approves, and
 *  3. for a field sign-in, a photo taken at that moment, showing the hand sign the server asked for. The office network needs no photo.
 * Anything odd (no location, far from the office) waits for the same approval instead of counting.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { ddmmyyyy } from '../../shared/dates'
import { googleMapsViewUrl, haversineMeters, resolveCommunityCoords } from '../../shared/geo'
import { UAE_COMMUNITIES } from '../../shared/uae-catalog/communities'
import { dirs } from '../config'
import { q, tx } from '../db'
import { createRecord, getDef, patchRecord, SYSTEM_CTX, type SessionUser } from '../engine'
import { persistUpload, removeStored } from '../integrations/storage'
import { notify } from '../notify'
import { attendanceClock, ensureTeamGroup, postAutomationMessage } from '../routes/chat'
import { endFieldDuty, startFieldDuty } from '../routes/field-gps'
import { getSetting } from '../settings'
import { isAdminSwkUser, isFullAccessSwkUser, isManagerSwkUser, isOwnerSwkUser } from '../staff-access'
import { bad, forbidden, HttpError, notFound, nowIso, nowLocal, todayStr } from '../util'
import { burnQrNonce, gpsFlags, type QrTokenInspection } from './attendance-security'
import { agentsOf } from './deal-scope'
import { firstTryToday, noteTry, officeNetworkFor, officeRefusal } from './office-network'
import { people } from './permits'

export function computeDubaiShiftInfo(now = new Date(), clientVariableHours = false) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now)
  const wk = parts.find(p => p.type === 'weekday')?.value || 'Mon'
  const hour = Number(parts.find(p => p.type === 'hour')?.value || 10)
  const min = Number(parts.find(p => p.type === 'minute')?.value || 0)
  const totalMins = hour * 60 + min
  const isSun = wk === 'Sun'
  const isSat = wk === 'Sat'
  const shiftName = isSun ? 'Sunday Holiday (Client Exception)' : isSat ? 'Saturday 10:00–16:00' : 'Mon–Fri 10:00–19:00'
  const shiftDurationMins = isSun ? 0 : isSat ? 6 * 60 : 9 * 60
  const isLate = !isSun && !clientVariableHours && totalMins > 10 * 60 + 5
  const lateMinutes = isLate ? Math.max(6, totalMins - 10 * 60) : 0
  return { weekday: wk, isSun, isSat, shiftName, shiftDurationMins, isLate, lateMinutes, totalMins }
}

const isBoss = (u: SessionUser) => isOwnerSwkUser(u) || isAdminSwkUser(u)
/** The Manager decides for the staff, never for himself; the Owner and the Admin decide for everyone. */
const mayDecide = (u: SessionUser, userId: number) => isFullAccessSwkUser(u) && (isBoss(u) || u.id !== userId)
const OFFICE_NEAR_M = 1000

// ------------------------------------------------------------------ photo
const HAND_SIGNS = ['a thumb up', 'one finger', 'two fingers', 'three fingers', 'four fingers', 'an open hand']
const PHOTO_MINUTES = 5
const photoTasks = new Map<string, { pose: string; exp: number }>()

/** What the next photo must show. A sign picked at that moment cannot be on an old photo, or on a photo of a photo. */
export function newPhotoTask() {
  const now = Date.now()
  for (const [k, v] of photoTasks) if (v.exp < now) photoTasks.delete(k)
  while (photoTasks.size >= 5000) photoTasks.delete(photoTasks.keys().next().value!)
  const photo_token = crypto.randomBytes(18).toString('base64url'), pose = HAND_SIGNS[crypto.randomInt(HAND_SIGNS.length)]!
  photoTasks.set(photo_token, { pose, exp: now + PHOTO_MINUTES * 60_000 })
  return { photo_token, pose, minutes: PHOTO_MINUTES }
}

/** Width and height from the JPEG header, so a small file cannot unpack into a picture that fills the memory. */
function jpegSize(b: Buffer): [number, number] | null {
  for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
    const marker = b[i + 1]!
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]
    i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}

interface Photo { token: string; pose: string; sha256: string; jpeg: Buffer }
async function readPhoto(b: Record<string, any>): Promise<Photo> {
  const raw = String(b.photo ?? '').replace(/^data:image\/jpeg;base64,/, ''), token = String(b.photo_token ?? '')
  if (!raw) throw new HttpError(400, 'A field sign-in needs a photo of you taken now. Take the photo and try again.', { reason: 'photo' })
  const task = photoTasks.get(token)
  if (!task || task.exp < Date.now()) throw new HttpError(400, `The photo is older than ${PHOTO_MINUTES} minutes. Take a new one.`, { reason: 'photo' })
  const buf = Buffer.from(raw, 'base64')
  const size = buf[0] === 0xff && buf[1] === 0xd8 && buf.length < 4 * 1024 * 1024 ? jpegSize(buf) : null
  if (!size || size[0] < 200 || size[1] < 200 || size[0] > 6000 || size[1] > 6000) throw new HttpError(400, 'This is not a photo from the camera. Take a new one.', { reason: 'photo' })
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex')
  if (q.get(`SELECT 1 FROM checkin_photos WHERE sha256 = ?`, sha256)) throw new HttpError(400, 'This photo was used before. Take a new one.', { reason: 'photo' })
  const img = await loadImage(buf).catch(() => null)
  if (!img) throw new HttpError(400, 'This photo cannot be opened. Take a new one.', { reason: 'photo' })
  const small = createCanvas(48, 48).getContext('2d')
  small.drawImage(img, 0, 0, 48, 48)
  const px = small.getImageData(0, 0, 48, 48).data, light: number[] = []
  for (let i = 0; i < px.length; i += 4) light.push(0.3 * px[i]! + 0.59 * px[i + 1]! + 0.11 * px[i + 2]!)
  const mean = light.reduce((a, v) => a + v, 0) / light.length, spread = Math.sqrt(light.reduce((a, v) => a + (v - mean) ** 2, 0) / light.length)
  if (mean < 18 || spread < 8) throw new HttpError(400, 'The photo is too dark or empty. Hold the phone in front of your face, in the light, and take a new one.', { reason: 'photo' })
  // Drawn again: smaller, and without the hidden details a phone writes into a photo.
  const k = Math.min(1, 720 / Math.max(img.width, img.height)), c = createCanvas(Math.round(img.width * k), Math.round(img.height * k))
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return { token, pose: task.pose, sha256, jpeg: c.toBuffer('image/jpeg', 74) }
}
async function storePhoto(p: Photo): Promise<string> {
  const rel = path.join('checkins', todayStr().slice(0, 7), `${crypto.randomBytes(16).toString('hex')}.jpg`)
  fs.mkdirSync(path.dirname(path.join(dirs.uploads, rel)), { recursive: true })
  fs.writeFileSync(path.join(dirs.uploads, rel), p.jpeg)
  return persistUpload(rel, 'image/jpeg')
}

/** The Owner, Admin and Manager see the photos; each person sees their own. */
export function checkinPhoto(u: SessionUser, eventId: number): string {
  const p = q.get<{ user_id: number; stored_name: string }>(`SELECT user_id, stored_name FROM checkin_photos WHERE event_id = ?`, eventId)
  if (!p || (!isFullAccessSwkUser(u) && Number(p.user_id) !== u.id)) throw notFound('No photo for this check-in')
  return p.stored_name
}

/** Check-in photos go after the same number of days as the GPS points (90 unless the setting says otherwise). */
export async function purgeOldCheckinPhotos(now = new Date()): Promise<number> {
  const days = Math.floor(Number(getSetting('gps_retention_days') ?? 90))
  if (!(days > 0)) return 0
  const old = q.all<{ event_id: number; stored_name: string }>(`SELECT event_id, stored_name FROM checkin_photos WHERE taken_at < ?`, new Date(now.getTime() - days * 86_400_000).toISOString())
  for (const p of old) { await removeStored(p.stored_name); q.run(`DELETE FROM checkin_photos WHERE event_id = ?`, p.event_id) }
  return old.length
}

// ------------------------------------------------------------------ one phone per person
/** The first phone a person checks in with is theirs. Any other phone waits until the Manager, Admin or Owner approves it. */
export function checkinPhone(u: SessionUser, deviceId: string, label: string) {
  if (!deviceId) throw new HttpError(403, 'The OS does not know this phone. Sign out of the app, sign in again, then check in.', { reason: 'phone' })
  const id = deviceId.slice(0, 80), now = nowIso()
  if (q.get(`SELECT 1 FROM staff_devices d JOIN users o ON o.id = d.user_id AND o.active = 1 AND o.deleted_at IS NULL WHERE d.device_id = ? AND d.user_id <> ? AND d.checkin_since IS NOT NULL`, id, u.id)) {
    throw new HttpError(403, 'This phone is registered to another person. Each person must use their own phone.', { reason: 'phone' })
  }
  const mine = q.get<any>(`SELECT * FROM staff_devices WHERE user_id = ? AND device_id = ?`, u.id, id)
  if (mine && (mine.status === 'Blocked' || mine.revoked_at)) throw new HttpError(403, 'This phone has been blocked by the Owner, Admin or Manager.', { reason: 'phone' })
  if (mine?.checkin_since) { q.run(`UPDATE staff_devices SET last_seen = ? WHERE id = ?`, now, mine.id); return }
  const other = q.get<any>(`SELECT label, checkin_since FROM staff_devices WHERE user_id = ? AND checkin_since IS NOT NULL ORDER BY id DESC LIMIT 1`, u.id)
  const own = !other || isBoss(u)
  if (mine) q.run(`UPDATE staff_devices SET last_seen = ?, checkin_since = ?, checkin_asked_at = ?${own ? `, status = 'Approved'` : ''} WHERE id = ?`, now, own ? now : null, own ? null : now, mine.id)
  else q.run(`INSERT INTO staff_devices(user_id, device_id, label, status, first_seen, last_seen, checkin_since, checkin_asked_at) VALUES (?,?,?,?,?,?,?,?)`, u.id, id, String(label || 'Phone').slice(0, 80), own ? 'Approved' : 'Pending', now, now, own ? now : null, own ? null : now)
  if (own) return
  tellDeciders(u.id, `${u.name} wants to check in with a new phone`, `Until now: ${other.label || 'another phone'}. Approve it only if the phone is really theirs.`, `checkin-phone-${id}-${todayStr()}`)
  throw new HttpError(403, `You check in with another phone (${other.label || 'registered'}, since ${ddmmyyyy(new Date(other.checkin_since))}). This phone now waits for approval by the Manager, Admin or Owner. When they approve it, check in again.`, { reason: 'phone_waiting' })
}

/** After an approval the new phone takes the place of the old one: still one phone per person. */
export function decidePhone(u: SessionUser, rowId: number, approve: boolean) {
  const d = q.get<any>(`SELECT * FROM staff_devices WHERE id = ?`, rowId)
  if (!d) throw notFound('Phone not found')
  if (!mayDecide(u, Number(d.user_id))) throw forbidden('Only the Owner or the Admin can decide about your own phone.')
  if (!approve) return d
  tx(() => {
    q.run(`UPDATE staff_devices SET checkin_since = NULL WHERE user_id = ? AND id <> ?`, d.user_id, d.id)
    q.run(`UPDATE staff_devices SET status = 'Approved', decided_by = ?, revoked_at = NULL, revoked_reason = NULL, checkin_since = COALESCE(checkin_since, ?), checkin_asked_at = NULL WHERE id = ?`, u.id, nowIso(), d.id)
  })
  if (d.checkin_asked_at) notify(Number(d.user_id), 'Your new phone is approved', 'You can check in with it now.', '/reception-qr', 'info', `checkin-phone-ok-${d.id}-${todayStr()}`)
  return d
}

/** The Manager and the Admin answer first; the Manager's own requests go to the Owner and the Admin. */
function tellDeciders(userId: number, title: string, body: string, dedupe: string) {
  const managers = people(isManagerSwkUser)
  const to = managers.includes(userId) ? people(p => isOwnerSwkUser(p) || isAdminSwkUser(p)) : [...managers, ...people(isAdminSwkUser)]
  for (const id of to) if (id !== userId) notify(id, title, body, '/check-ins', 'approval', dedupe)
}

// ------------------------------------------------------------------ checking in
interface Spot { lat: number; lng: number; accuracy: number }
export function readSpot(b: Record<string, any>): Spot | null {
  const [lat, lng, accuracy] = [b.gps_lat ?? b.latitude, b.gps_lng ?? b.longitude, b.gps_accuracy_m ?? b.accuracy].map(v => (v === null || v === undefined || v === '' ? NaN : Number(v))) as [number, number, number]
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null
  return { lat, lng, accuracy: Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 9999 }
}
/** Android tells the app when another app invents the location. */
function refuseFakeGps(u: SessionUser, b: Record<string, any>) {
  if (b.mocked !== true) return
  tellDeciders(u.id, `Fake location app on the phone of ${u.name}`, 'The phone said that its location was invented by another app. The check-in was refused.', `fake-gps-${u.id}-${todayStr()}`)
  throw new HttpError(403, 'This phone uses an app that fakes the location. Turn it off, then check in. The Manager has been told.', { reason: 'fake_gps' })
}
const officeSpot = (): [number, number] => [Number(getSetting('office_gps_lat') ?? 25.2131), Number(getSetting('office_gps_lng') ?? 55.2768)]
export const metersFromOffice = (s: Spot | null) => (s ? Math.round(haversineMeters(...officeSpot(), s.lat, s.lng)) : null)
const far = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`)

export function employeeOf(u: SessionUser): any {
  return q.get<any>(`SELECT * FROM employees WHERE (user_id = ? OR lower(email) = lower(?)) AND deleted_at IS NULL ORDER BY CASE WHEN user_id = ? THEN 0 ELSE 1 END, id LIMIT 1`, u.id, u.email, u.id)
    ?? createRecord(getDef('employees'), { name: u.name || u.email.split('@')[0], user_id: u.id, email: u.email, designation: 'Staff', status: 'Active', branch_id: u.branch_id ?? 1 }, SYSTEM_CTX)
}
const eventsOf = (employeeId: number, day: string) => q.all<any>(`SELECT * FROM attendance_events WHERE employee_id = ? AND work_date = ? AND deleted_at IS NULL ORDER BY check_in_at, id`, employeeId, day)
const isField = (e: any) => e.checkin_method === 'Field GPS'
const counts = (e: any) => e.field_review !== 'Pending' && e.field_review !== 'Rejected'

/** Writes the day into Attendance from the check-ins that count: the first one gives the time. A day whose check-ins were all refused is empty again. */
function settleDay(employeeId: number, day: string) {
  const events = eventsOf(employeeId, day), first = events.find(e => counts(e) && e.check_in_at)
  const row = q.get<any>(`SELECT * FROM attendance WHERE employee_id = ? AND att_date = ? AND deleted_at IS NULL`, employeeId, day)
  const ours = row && events.some(e => String(row.note || '').includes(e.event_no))
  if (!first) { if (ours) q.run(`UPDATE attendance SET deleted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), row.id); return }
  const fields = {
    check_in: first.check_in_at,
    checkin_mode: isField(first) ? 'Field Site Visit Live GPS' : first.terminal_type === 'Office Wi-Fi' ? 'Office Wi-Fi' : 'Office QR Scan',
    status: Number(first.late_minutes) > 0 ? 'Late' : isField(first) ? 'Field Site Visit' : 'Present',
    client_variable_hours: !!first.client_variable_hours,
  }
  const out = events.findLast(e => counts(e) && e.check_out_at)?.check_out_at
  if (!row) createRecord(getDef('attendance'), { employee_id: employeeId, att_date: day, ...fields, ...(out ? { check_out: out } : {}), note: `${isField(first) ? 'Field sign-in' : 'Office check-in'} (${first.event_no})` }, SYSTEM_CTX)
  else if (!row.check_in || (ours && (row.check_in !== fields.check_in || row.status !== fields.status))) patchRecord(getDef('attendance'), row.id, fields, SYSTEM_CTX)
}

/** The check-out of today goes on the check-in it ends, also while that one still waits for approval, and turns live location off. False: this person did not check in today. */
export function checkOutToday(u: SessionUser): boolean {
  const emp = employeeOf(u), e = eventsOf(emp.id, todayStr()).findLast(x => x.field_review !== 'Rejected')
  if (e) {
    q.run(`UPDATE attendance_events SET check_out_at = ?, updated_at = ? WHERE id = ?`, nowLocal(), nowIso(), e.id)
    endFieldDuty(emp.id, { visits: true })
  }
  return !!e
}

export interface CheckInFrom { ip: string; deviceId: string; label: string }
export interface CheckInResult { event: any; employee: any; already: boolean; waiting: boolean; late: number; time: string }

async function record(u: SessionUser, b: Record<string, any>, from: CheckInFrom, needsPhoto: boolean, make: (emp: any) => { fields: Record<string, any>; flags: string[]; at: Date; before?: () => void }): Promise<CheckInResult> {
  if (q.get(`SELECT 1 FROM attendance_events WHERE device_id = ? AND work_date = ? AND user_id <> ? AND deleted_at IS NULL`, from.deviceId, todayStr(), u.id)) {
    throw new HttpError(403, 'This phone has already checked in another person today. One phone, one person.', { reason: 'phone' })
  }
  // Installed apps from before the office check-in lost its photo step still send one: it is checked and kept.
  const photo = needsPhoto || b.photo ? await readPhoto(b) : null, stored = photo && await storePhoto(photo)
  try {
    return tx(() => {
      const emp = employeeOf(u), { fields, flags, at, before } = make(emp), shift = computeDubaiShiftInfo(at)
      before?.()
      const waiting = !isBoss(u) && (fields.checkin_method === 'Field GPS' || flags.length > 0)
      const event = createRecord(getDef('attendance_events'), {
        employee_id: emp.id, user_id: u.id, work_date: todayStr(), shift_name: shift.shiftName, grace_minutes: 5, check_in_at: nowLocal(at),
        duty_status: shift.isLate ? 'Late Arrival' : 'On Duty', late_minutes: shift.lateMinutes, manager_verified: !waiting, field_review: waiting ? 'Pending' : fields.checkin_method === 'Field GPS' ? 'Approved' : 'Not needed',
        device_id: from.deviceId, client_ip: from.ip, security_flags: flags.join('; ') || undefined, ...fields,
      }, SYSTEM_CTX)
      if (photo) {
        q.run(`INSERT INTO checkin_photos(event_id, user_id, stored_name, sha256, pose, taken_at) VALUES (?,?,?,?,?,?)`, event.id, u.id, stored, photo.sha256, photo.pose, nowIso())
        photoTasks.delete(photo.token)
      }
      settleDay(emp.id, todayStr())
      return { event, employee: emp, already: false, waiting, late: shift.lateMinutes, time: String(event.check_in_at) }
    })
  } catch (e) { if (stored) await removeStored(stored); throw e }
}
const already = (event: any, employee: any): CheckInResult => ({ event, employee, already: true, waiting: event.field_review === 'Pending', late: Number(event.late_minutes) || 0, time: String(event.check_in_at) })

/** Check-in at the office: from an accepted office network, with the person's own phone. No photo. */
export async function checkInAtOffice(u: SessionUser, b: Record<string, any>, from: CheckInFrom, how: { wifi: boolean; qr?: QrTokenInspection; ref?: string; gps?: { flags: string[]; note: string } }): Promise<CheckInResult> {
  const spot = readSpot(b), away = metersFromOffice(spot), network = officeNetworkFor(from.ip)
  if (!network) {
    if (b.connection === 'cellular') throw new HttpError(403, 'You are on mobile data. Connect to the office Wi-Fi to check in.', { reason: 'mobile_data' })
    noteTry(u, from.ip, away)
    throw officeRefusal(from.ip)
  }
  refuseFakeGps(u, b)
  checkinPhone(u, from.deviceId, from.label)
  const burn = () => { if (how.qr?.mode === 'rotating' && how.qr.nonceHash && how.qr.windowId !== null) burnQrNonce(how.qr.nonceHash, u.id, how.qr.windowId) }
  const emp = employeeOf(u), today = eventsOf(emp.id, todayStr()).find(e => !isField(e) && e.field_review !== 'Rejected')
  if (today) {
    burn()
    q.run(`UPDATE attendance SET check_out = NULL, note = COALESCE(note, '') || ?, updated_at = ? WHERE employee_id = ? AND att_date = ? AND check_out IS NOT NULL AND deleted_at IS NULL`, `\nRe-entry ${attendanceClock(nowLocal())}`, nowIso(), emp.id, todayStr())
    q.run(`UPDATE attendance_events SET check_out_at = NULL WHERE id = ? AND check_out_at IS NOT NULL`, today.id)
    return already(today, emp)
  }
  const flags: string[] = []
  if (!spot) flags.push('The phone did not share its location')
  else {
    if (away! > OFFICE_NEAR_M + Math.min(spot.accuracy, 1000)) flags.push(`The phone was ${far(away!)} from the office`)
    flags.push(...gpsFlags(u.id, spot.lat, spot.lng).filter(f => f.startsWith('Impossible')))
  }
  const tried = firstTryToday(u.id, from.ip)
  const r = await record(u, b, from, false, () => ({
    at: tried ? new Date(tried) : new Date(), flags: [...flags, ...(how.gps?.flags ?? [])], before: burn,
    fields: {
      terminal_type: how.wifi ? 'Office Wi-Fi' : 'Dynamic QR', checkin_method: 'Office Wi-Fi', qr_token_ref: how.ref ?? (how.wifi ? 'office-wifi-direct' : 'reception-qr'),
      ...(spot ? { gps_lat: String(spot.lat), gps_lng: String(spot.lng), gps_accuracy_m: Math.round(spot.accuracy) } : {}),
      notes: `Verified on ${network.name} · IP ${from.ip}${how.gps ? ` · ${how.gps.note}` : ''}${tried ? ' · time of the first try, before this Wi-Fi was accepted' : ''} · device ${from.deviceId.slice(0, 8)}`,
    },
  }))
  if (!r.waiting) endFieldDuty(emp.id) // started in the field, now in the office
  if (r.waiting) tellDeciders(u.id, `Check ${u.name}'s office check-in`, `${attendanceClock(r.time)} · ${r.event.security_flags}`, `checkin-${r.event.id}`)
  else try {
    ensureTeamGroup()
    const thread = q.val<number>(`SELECT id FROM chat_threads WHERE system_key = 'team' LIMIT 1`)
    if (thread) postAutomationMessage(thread, u.id, `✅ *Office Check-In* · *${r.employee.name}* checked in at *${attendanceClock(r.time)} GST* (${r.late > 0 ? `Late (${r.late}m)` : 'On Duty'} · Al Saqr Building SZR · ${network.name})`)
  } catch { /* attendance never fails because of the chat */ }
  return r
}

export const FIELD_REASONS = ['Client meeting', 'Property viewing', 'Listing visit', 'Developer meeting', 'Government or bank office', 'Marketing or flyers', 'Other'] as const
/** Sign-in of someone who starts the day outside the office. It counts only after the Manager, Admin or Owner approves it. Live location is on from this moment. */
export async function signInFromField(u: SessionUser, b: Record<string, any>, from: CheckInFrom): Promise<CheckInResult> {
  const reason = String(b.reason ?? '').trim(), place = String(b.place ?? '').trim().slice(0, 160)
  if (!(FIELD_REASONS as readonly string[]).includes(reason)) throw bad('Choose why you start outside the office')
  if (place.length < 5) throw bad('Write the building and the area, for example "Marina Gate 1, Dubai Marina"')
  refuseFakeGps(u, b)
  const spot = readSpot(b), limit = Math.max(150, Number(getSetting('gps_max_accuracy_m')) || 0)
  if (!spot) throw new HttpError(400, 'Turn on location for SWK OS. A field sign-in needs your live GPS place.', { reason: 'gps' })
  if (spot.accuracy > limit) throw new HttpError(400, `The GPS place is not exact enough (${spot.accuracy >= 9999 ? 'unknown' : `${Math.round(spot.accuracy)} m`}, the limit is ${limit} m). Go near a window or outside and try again.`, { reason: 'gps' })
  checkinPhone(u, from.deviceId, from.label)
  const emp = employeeOf(u), today = eventsOf(emp.id, todayStr()).find(e => e.field_review !== 'Rejected')
  if (today) {
    if (!today.check_out_at) startFieldDuty(u, today.event_no, place, spot)
    return already(today, emp)
  }
  const r = await record(u, b, from, true, () => ({
    at: new Date(), flags: fieldFlags(u.id, spot, place),
    fields: {
      terminal_type: 'Live GPS Field Check-In', checkin_method: 'Field GPS', variable_hours_reason: reason, place,
      gps_lat: String(spot.lat), gps_lng: String(spot.lng), gps_accuracy_m: Math.round(spot.accuracy),
    },
  }))
  startFieldDuty(u, r.event.event_no, place, spot)
  if (r.waiting) tellDeciders(u.id, `${u.name} starts outside the office: approve?`, `${attendanceClock(r.time)}${r.late ? ` (${r.late} min late)` : ''} · ${reason} · ${place}`, `checkin-${r.event.id}`)
  return r
}

/** What the person who approves should look at twice. */
function fieldFlags(userId: number, s: Spot, place: string): string[] {
  const flags = gpsFlags(userId, s.lat, s.lng), office = metersFromOffice(s)!
  if (office < 200) flags.push('This is the office: use the office check-in')
  const named = resolveCommunityCoords(place), off = named ? Math.round(haversineMeters(named.lat, named.lng, s.lat, s.lng)) : 0
  if (named && off > 6000) flags.push(`${named.matched} is ${far(off)} from this GPS place`)
  const before = q.all<any>(`SELECT work_date, gps_lat, gps_lng, place FROM attendance_events WHERE user_id = ? AND checkin_method = 'Field GPS' AND work_date < ? AND deleted_at IS NULL ORDER BY work_date DESC LIMIT 60`, userId, todayStr())
    .filter(e => haversineMeters(Number(e.gps_lat), Number(e.gps_lng), s.lat, s.lng) < 150)
  if (before.length) flags.push(`Same spot as on ${before.slice(0, 3).map(e => `${dmy(e.work_date)}${e.place ? ` (${e.place})` : ''}`).join(', ')}${before.length > 3 ? ` and ${before.length - 3} more days` : ''}`)
  return flags
}
const dmy = (day: string) => day.split('-').reverse().join('/')

// ------------------------------------------------------------------ approval
export function decideCheckIn(u: SessionUser, eventId: number, d: { approve: boolean; time_agreed?: boolean; reason?: string }) {
  const e = q.get<any>(`SELECT * FROM attendance_events WHERE id = ? AND deleted_at IS NULL`, eventId)
  if (!e || (d.approve && !['Pending', 'Rejected'].includes(e.field_review)) || (!d.approve && e.field_review === 'Rejected')) throw new HttpError(404, 'Nothing waiting for approval')
  if (!mayDecide(u, Number(e.user_id))) throw forbidden('The Owner or the Admin decides about your own check-in.')
  const reason = String(d.reason ?? '').trim().slice(0, 300)
  tx(() => {
    patchRecord(getDef('attendance_events'), eventId, { field_review: d.approve ? 'Approved' : 'Rejected', manager_verified: d.approve, corrected_by: u.id, correction_reason: reason || null, ...(d.approve && d.time_agreed ? { client_variable_hours: true, duty_status: 'On Duty', late_minutes: 0 } : {}) }, { ...SYSTEM_CTX, user: u })
    settleDay(Number(e.employee_id), e.work_date)
  })
  if (!d.approve) endFieldDuty(Number(e.employee_id), { signIn: e.event_no })
  const what = `${isField(e) ? 'field sign-in' : 'office check-in'} of ${dmy(e.work_date)}, ${attendanceClock(e.check_in_at)}`
  if (d.approve) notify(Number(e.user_id), 'Your check-in is approved', `Your ${what} counts now.`, '/reception-qr', 'info')
  else notify(Number(e.user_id), 'Your check-in was not accepted', `Your ${what} does not count.${reason ? ` ${reason}` : ''}${e.work_date === todayStr() ? ' Check in again.' : ''}`, '/reception-qr', 'warn')
}

const near = (lat: number, lng: number) => {
  let best = { name: '', m: Infinity }
  for (const c of UAE_COMMUNITIES) { const m = haversineMeters(lat, lng, c.lat, c.lng); if (m < best.m) best = { name: c.name, m } }
  return best.m < 15_000 ? `${far(Math.round(best.m))} from the middle of ${best.name}` : ''
}

/** Everything the Owner, Admin and Manager need to judge one day: photo, place, time, booked viewing and warnings. */
export function checkInBoard(u: SessionUser, day: string) {
  const rows = q.all<any>(
    `SELECT e.*, COALESCE(emp.name, usr.name) AS person, usr.email, d.label AS phone, p.pose, decider.name AS decided_by_name
     FROM attendance_events e LEFT JOIN employees emp ON emp.id = e.employee_id LEFT JOIN users usr ON usr.id = e.user_id LEFT JOIN checkin_photos p ON p.event_id = e.id
     LEFT JOIN staff_devices d ON d.device_id = e.device_id AND d.user_id = e.user_id LEFT JOIN users decider ON decider.id = e.corrected_by
     WHERE e.deleted_at IS NULL AND e.check_in_at IS NOT NULL AND (e.work_date = ? OR e.field_review = 'Pending') ORDER BY e.check_in_at DESC, e.id DESC LIMIT 200`, day)
  const cards = rows.map(e => {
    const lat = Number(e.gps_lat), lng = Number(e.gps_lng), hasSpot = !!e.gps_lat && Number.isFinite(lat) && Number.isFinite(lng)
    const agents = isField(e) ? agentsOf([Number(e.user_id)]) : []
    const viewings = agents.length ? q.all<any>(`SELECT scheduled_at, property_title, meeting_point FROM viewings WHERE deleted_at IS NULL AND status <> 'Cancelled' AND substr(scheduled_at, 1, 10) = ? AND agent_id IN (${agents.join(',')}) ORDER BY scheduled_at`, e.work_date) : []
    return {
      id: Number(e.id), user_id: Number(e.user_id), name: String(e.person || 'Staff'), email: String(e.email || ''), field: isField(e), day: e.work_date, time: String(e.check_in_at).slice(11, 16), late_minutes: Number(e.late_minutes) || 0, time_agreed: !!e.client_variable_hours,
      review: e.field_review || 'Not needed', reason: e.variable_hours_reason || '', place: e.place || '', near: hasSpot && isField(e) ? near(lat, lng) : '', map_url: hasSpot ? googleMapsViewUrl(lat, lng) : '', accuracy_m: hasSpot ? Number(e.gps_accuracy_m) || null : null,
      from_office: hasSpot ? far(metersFromOffice({ lat, lng, accuracy: 0 })!) : '', flags: String(e.security_flags || '').split('; ').filter(Boolean), pose: e.pose || '', photo: e.pose !== null, phone: e.phone || '',
      viewings: viewings.map(v => `${String(v.scheduled_at).slice(11, 16)} ${v.property_title || v.meeting_point || 'viewing'}`), decided_by: e.decided_by_name || '', answer: e.correction_reason || '', mine: !mayDecide(u, Number(e.user_id)),
    }
  })
  return {
    day,
    waiting: cards.filter(c => c.review === 'Pending'),
    checked: cards.filter(c => c.review !== 'Pending' && c.day === day),
    phones: q.all<any>(`SELECT d.id, d.user_id, o.name, d.label, d.platform, d.checkin_asked_at AS asked_at, (SELECT x.label FROM staff_devices x WHERE x.user_id = d.user_id AND x.checkin_since IS NOT NULL LIMIT 1) AS current_phone FROM staff_devices d JOIN users o ON o.id = d.user_id WHERE d.checkin_asked_at IS NOT NULL AND d.checkin_since IS NULL AND d.status <> 'Blocked' AND d.revoked_at IS NULL ORDER BY d.checkin_asked_at DESC LIMIT 50`)
      .map(p => ({ ...p, mine: !mayDecide(u, Number(p.user_id)) })),
  }
}

/** Names of the staff whose sign-in still waits today, for the 10:30 report. */
export const waitingToday = () => q.all<{ name: string }>(`SELECT emp.name FROM attendance_events e JOIN employees emp ON emp.id = e.employee_id WHERE e.work_date = ? AND e.field_review = 'Pending' AND e.deleted_at IS NULL ORDER BY e.id`, todayStr()).map(r => r.name)

/** What the check-in screen of this person shows for today. */
export function myCheckInToday(u: SessionUser) {
  const emp = q.get<any>(`SELECT id FROM employees WHERE (user_id = ? OR lower(email) = lower(?)) AND deleted_at IS NULL ORDER BY CASE WHEN user_id = ? THEN 0 ELSE 1 END, id LIMIT 1`, u.id, u.email, u.id)
  const e = emp ? eventsOf(emp.id, todayStr()).at(-1) : null
  return e ? { state: e.field_review === 'Pending' ? 'waiting' as const : e.field_review === 'Rejected' ? 'refused' as const : 'done' as const, field: isField(e), time: String(e.check_in_at).slice(11, 16), late_minutes: Number(e.late_minutes) || 0, place: e.place || '', answer: e.correction_reason || '' } : null
}

