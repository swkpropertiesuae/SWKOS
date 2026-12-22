import { rateLimitKey } from '../app'
import { config } from '../config'
import { q } from '../db'
import type { SessionUser } from '../engine'
import { getSetting } from '../settings'
import { isFullAccessSwkUser } from '../staff-access'
import { HttpError, nowIso } from '../util'

/** Shared by every password sign-in (web, installed web app, SWK OS app, SWK Inside), so no door is weaker than another. */

// Secondary IP-only limiter: stops password spraying across many e-mail addresses.
const ipLoginHits = new Map<string, number[]>()
export function checkIpLoginRate(req: any) {
  const ip = rateLimitKey(req)
  const now = Date.now()
  const windowMs = 60_000
  const maxPerMin = config.isProd ? 30 : 60
  if (ipLoginHits.size > 5000) {
    for (const [k, ts] of ipLoginHits) {
      const fresh = ts.filter(t => now - t < windowMs)
      if (fresh.length) ipLoginHits.set(k, fresh)
      else ipLoginHits.delete(k)
    }
  }
  const list = (ipLoginHits.get(ip) ?? []).filter(t => now - t < windowMs)
  if (list.length >= maxPerMin) throw new HttpError(429, 'Too many sign-in attempts from this network. Please wait a minute.')
  list.push(now)
  ipLoginHits.set(ip, list)
}

const hasBlockedDevice = (userId: number) =>
  Boolean(q.val<number>(`SELECT 1 FROM staff_devices WHERE user_id = ? AND (status = 'Blocked' OR revoked_at IS NOT NULL) LIMIT 1`, userId))

/**
 * Records the phone a staff member signs in from and refuses a blocked or unapproved one.
 * Without a device id (an app build from before device binding) the sign-in works only while nothing needs a device check.
 */
export function registerStaffDevice(user: SessionUser, d: { deviceId?: string; name?: string; platform?: string; appVersion?: string; userAgent?: string; onePersonPerDevice?: boolean }): 'Approved' | 'Pending' | null {
  const selfApprove = isFullAccessSwkUser(user)
  const needsApproval = Boolean(getSetting('mobile_require_device_approval'))
  const hasAnyBlockedDevice = !selfApprove && hasBlockedDevice(user.id)
  const deviceId = d.deviceId
  if (!deviceId) {
    if (hasAnyBlockedDevice || (needsApproval && !selfApprove)) throw new HttpError(403, 'Update the app to the latest version, then sign in again.')
    return null
  }
  if (d.onePersonPerDevice && q.get(`SELECT user_id FROM staff_devices WHERE device_id = ? AND user_id <> ? LIMIT 1`, deviceId, user.id)) {
    throw new HttpError(403, 'This device is registered to another person. Each person must use their own phone.')
  }
  const existingDev = q.get<{ id: number; status: string; label: string | null; revoked_at: string | null }>(
    `SELECT id, status, label, revoked_at FROM staff_devices WHERE user_id = ? AND device_id = ?`,
    user.id,
    deviceId,
  )
  if (existingDev && (existingDev.status === 'Blocked' || !!existingDev.revoked_at)) {
    throw new HttpError(403, 'This device has been blocked or revoked by an administrator.')
  }
  const now = nowIso()
  const label = String(d.name || d.userAgent || 'SWK Mobile').trim().slice(0, 80) || 'SWK Mobile'
  const platform = d.platform ? String(d.platform).trim().slice(0, 40) : null
  const appVersion = d.appVersion ? String(d.appVersion).trim().slice(0, 40) : null
  let deviceStatus: 'Approved' | 'Pending'
  if (existingDev) {
    deviceStatus = existingDev.status === 'Approved' || selfApprove ? 'Approved' : 'Pending'
    q.run(
      `UPDATE staff_devices SET status = ?, label = ?, platform = COALESCE(?, platform), app_version = COALESCE(?, app_version), last_seen = ? WHERE id = ?`,
      deviceStatus,
      d.name ? label : (existingDev.label || label),
      platform,
      appVersion,
      now,
      existingDev.id,
    )
  } else {
    // Reinstalls and app-data resets mint new device ids, so a full list must not lock the person out
    // (an admin locked out cannot clean it up). Retire the least recently used devices; blocked or revoked
    // rows stay as the security record and do not count.
    const live = q.all<{ id: number; device_id: string }>(
      `SELECT id, device_id FROM staff_devices WHERE user_id = ? AND status <> 'Blocked' AND revoked_at IS NULL ORDER BY last_seen ASC, id ASC`,
      user.id,
    )
    for (const old of live.slice(0, Math.max(0, live.length - 9))) {
      q.run(`DELETE FROM sessions WHERE user_id = ? AND device_id = ?`, user.id, old.device_id)
      q.run(`DELETE FROM staff_devices WHERE id = ?`, old.id)
    }
    deviceStatus = selfApprove ? 'Approved' : 'Pending'
    q.run(
      `INSERT INTO staff_devices (user_id, device_id, label, status, first_seen, last_seen, platform, app_version) VALUES (?,?,?,?,?,?,?,?)`,
      user.id,
      deviceId,
      label,
      deviceStatus,
      now,
      now,
      platform,
      appVersion,
    )
  }
  if ((needsApproval || hasAnyBlockedDevice) && deviceStatus !== 'Approved') {
    throw new HttpError(403, hasAnyBlockedDevice
      ? 'A device on your account was blocked or revoked by an administrator. New mobile devices require approval.'
      : 'This mobile device is pending approval by the Owner or Manager.')
  }
  return deviceStatus
}
