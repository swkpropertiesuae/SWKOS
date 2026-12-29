import type { SessionUser } from '../engine'
import { getSetting, setSettings } from '../settings'
import { HttpError } from '../util'
import { isOwnerSwkUser } from '../staff-access'
import {
  permissionForApiPath,
  resolveEffectiveRbac,
  sanitizeRoleOverrides,
  sanitizeUserOverrides,
  type RbacRoleOverrides,
  type RbacUserOverrides,
} from '../../shared/rbac-matrix'

export function getRoleOverrides(): RbacRoleOverrides {
  return sanitizeRoleOverrides(getSetting('rbac_role_overrides'))
}

export function getAllUserOverrides(): Record<string, RbacUserOverrides> {
  const raw = getSetting<Record<string, unknown>>('rbac_user_overrides')
  const out: Record<string, RbacUserOverrides> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [uid, perms] of Object.entries(raw)) {
    if (!/^\d+$/.test(uid)) continue
    const clean = sanitizeUserOverrides(perms)
    if (Object.keys(clean).length) out[uid] = clean
  }
  return out
}

export function saveRoleOverrides(next: unknown): RbacRoleOverrides {
  const clean = sanitizeRoleOverrides(next)
  setSettings({ rbac_role_overrides: clean })
  return clean
}

/** Replace one user's overrides. A null value for a key removes that key (the role value applies again). */
export function saveUserOverrides(userId: number, patch: Record<string, boolean | null>): RbacUserOverrides {
  const all = getAllUserOverrides()
  const current: RbacUserOverrides = { ...(all[String(userId)] ?? {}) }
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete current[k]
    else current[k] = v
  }
  const clean = sanitizeUserOverrides(current)
  if (Object.keys(clean).length) all[String(userId)] = clean
  else delete all[String(userId)]
  setSettings({ rbac_user_overrides: all })
  return clean
}

export function effectiveRbacFor(user: SessionUser | null | undefined): Record<string, boolean> {
  if (!user || isOwnerSwkUser(user)) return resolveEffectiveRbac(null)
  return resolveEffectiveRbac(user.role_name, getRoleOverrides(), getAllUserOverrides()[String(user.id)] ?? {})
}

/**
 * Request gate: blocks a staff request only when the Owner has switched the matching permission off for the
 * user's role or for the user. The Owner, API keys and client-portal users are never handled here
 * (their own rules apply elsewhere).
 */
export function assertRbacAllowsRequest(
  user: SessionUser | null | undefined,
  method: string,
  path: string,
  fullUrl?: string,
  body?: unknown,
): void {
  if (!user || user.apiKey || user.party_id || isOwnerSwkUser(user)) return
  // Personal WhatsApp QR linking, briefings (own Owner/Admin checks), and caller's own scope=mine inbox
  // remain accessible even if the Owner switches off Company CRM WhatsApp (`crm.whatsapp`) in the matrix.
  if (
    path === '/api/whatsapp/baileys' || path.startsWith('/api/whatsapp/baileys/') ||
    path === '/api/whatsapp/briefings' || path.startsWith('/api/whatsapp/briefings/')
  ) {
    return
  }
  if (
    path === '/api/whatsapp/threads' || path.startsWith('/api/whatsapp/thread/') ||
    path === '/api/inside/whatsapp/threads' || path.startsWith('/api/inside/whatsapp/thread/')
  ) {
    const scopeParam = fullUrl ? new URL(fullUrl, 'http://localhost').searchParams.get('scope') : null
    if (scopeParam === 'mine') return
  }
  if ((path === '/api/whatsapp/send' || path === '/api/inside/whatsapp/send') && method.toUpperCase() === 'POST') {
    const bodyObj = body && typeof body === 'object' ? (body as Record<string, unknown>) : null
    // Strictly inspect parsed body (never URL query) so ?scope=mine cannot bypass a company/session send body
    if (bodyObj?.scope === 'mine' && !bodyObj?.session_id) return
    // Blind Vault dispatch over /api/inside/whatsapp/send stays governed by Vault assignment rather than CRM WhatsApp toggle
    if (path === '/api/inside/whatsapp/send' && typeof bodyObj?.to === 'string' && bodyObj.to.trim().toLowerCase().startsWith('vault:')) {
      return
    }
  }
  const perm = permissionForApiPath(method, path)
  if (!perm) return
  if (effectiveRbacFor(user)[perm.key] === false) {
    throw new HttpError(403, `The Owner has turned off "${perm.label}" for your account`)
  }
}
