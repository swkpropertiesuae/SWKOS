import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q } from '../db'
import { audit, getDef } from '../engine'
import { HttpError } from '../util'
import { isOwnerSwkUser } from '../../shared/swk-staff-access'
import { RBAC_MODULES, RBAC_PERMISSIONS, RBAC_ROLES, resolveEffectiveRbac } from '../../shared/rbac-matrix'
import { effectiveRbacFor, getAllUserOverrides, getRoleOverrides, saveRoleOverrides, saveUserOverrides } from '../lib/rbac-enforce'

/** Owner-only access matrix: who may use which SWK OS area, by role and per person. */
export default async function (app: FastifyInstance) {
  const ownerOnly = (req: any) => {
    if (req.user?.party_id || req.user?.apiKey || !isOwnerSwkUser(req.user)) throw new HttpError(403, 'Only the Owner can change the access matrix')
  }

  const catalog = () => ({
    roles: RBAC_ROLES,
    modules: RBAC_MODULES,
    permissions: RBAC_PERMISSIONS.map(({ key, moduleId, label, description }) => ({ key, moduleId, label, description })),
  })

  app.get('/api/owner/rbac', async (req) => {
    ownerOnly(req)
    const roleOverrides = getRoleOverrides()
    const matrix = Object.fromEntries(RBAC_ROLES.map(r => [r.role, resolveEffectiveRbac(r.role, roleOverrides)]))
    return { ok: true, ...catalog(), roleOverrides, matrix }
  })

  app.put('/api/owner/rbac', async (req) => {
    ownerOnly(req)
    const b = z.object({ roleOverrides: z.record(z.string(), z.record(z.string(), z.boolean())).optional(), reset: z.boolean().optional() }).parse(req.body)
    const saved = saveRoleOverrides(b.reset ? {} : b.roleOverrides ?? {})
    audit(req.ctx, getDef('users'), 0, b.reset ? 'rbac-reset' : 'rbac-update', saved, 'Access matrix')
    const matrix = Object.fromEntries(RBAC_ROLES.map(r => [r.role, resolveEffectiveRbac(r.role, saved)]))
    return { ok: true, roleOverrides: saved, matrix }
  })

  app.get('/api/owner/rbac/users', async (req) => {
    ownerOnly(req)
    const roleOverrides = getRoleOverrides()
    const userOverrides = getAllUserOverrides()
    const users = q.all<{ id: number; name: string; email: string; role_name: string | null }>(
      `SELECT u.id, u.name, u.email, r.name AS role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.deleted_at IS NULL AND u.active = 1 AND u.party_id IS NULL ORDER BY u.name`,
    )
    return {
      ok: true,
      users: users
        .filter(u => !isOwnerSwkUser({ email: u.email, role_name: u.role_name }))
        .map(u => ({
          ...u,
          overrides: userOverrides[String(u.id)] ?? {},
          effective: resolveEffectiveRbac(u.role_name, roleOverrides, userOverrides[String(u.id)] ?? {}),
        })),
    }
  })

  app.put('/api/owner/rbac/users/:id', async (req) => {
    ownerOnly(req)
    const id = Number((req.params as any).id)
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid user')
    const target = q.get<{ id: number; name: string; email: string; role_name: string | null }>(
      `SELECT u.id, u.name, u.email, r.name AS role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND u.deleted_at IS NULL AND u.party_id IS NULL`, id,
    )
    if (!target) throw new HttpError(404, 'User not found')
    if (isOwnerSwkUser({ email: target.email, role_name: target.role_name })) throw new HttpError(400, 'The Owner cannot be restricted')
    const b = z.object({ overrides: z.record(z.string(), z.boolean().nullable()), reset: z.boolean().optional() }).parse(req.body)
    let patch = b.overrides
    if (b.reset) patch = Object.fromEntries(RBAC_PERMISSIONS.map(p => [p.key, null]))
    const saved = saveUserOverrides(id, patch)
    audit(req.ctx, getDef('users'), id, b.reset ? 'rbac-user-reset' : 'rbac-user-update', saved, target.name)
    return { ok: true, overrides: saved, effective: resolveEffectiveRbac(target.role_name, getRoleOverrides(), saved) }
  })

  // Any signed-in staff member can see their own effective access (used to hide switched-off areas).
  app.get('/api/auth/rbac', async (req) => ({ ok: true, effective: effectiveRbacFor(req.user) }))
}
