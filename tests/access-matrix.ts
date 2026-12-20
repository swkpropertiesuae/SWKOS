import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Owner-controlled access matrix: on by default, Owner-only to change, narrows staff access when switched off.
const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-access-matrix-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-access-matrix-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { permissionForApiPath, resolveEffectiveRbac, sanitizeRoleOverrides } = await import('../src/shared/rbac-matrix')

  // Pure rules
  assert.equal(permissionForApiPath('GET', '/api/leases/12')?.key, 'leasing.leases')
  assert.equal(permissionForApiPath('GET', '/api/swk-ops/withdrawals')?.key, 'finance.withdrawals')
  assert.equal(permissionForApiPath('GET', '/api/auth/me'), null)
  assert.equal(permissionForApiPath('GET', '/api/e/leases/4')?.key, 'leasing.leases')
  assert.equal(permissionForApiPath('GET', '/api/e/announcements'), null)
  assert.equal(permissionForApiPath('GET', '/api/leasesX'), null, 'prefix must match whole path segments')
  assert.equal(resolveEffectiveRbac('Admin')['leasing.leases'], true, 'everything is on by default')
  assert.equal(resolveEffectiveRbac('Admin', { Admin: { 'leasing.leases': false } })['leasing.leases'], false)
  assert.equal(resolveEffectiveRbac('Admin', { Admin: { 'leasing.leases': false } }, { 'leasing.leases': true })['leasing.leases'], true, 'a personal setting wins over the role')
  assert.deepEqual(sanitizeRoleOverrides({ Owner: { 'leasing.leases': false }, Admin: { bogus: false, 'leasing.leases': 'no' } }), {}, 'Owner, unknown keys and non-booleans are dropped')

  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  syncSchema()
  await seedReference()

  const pw = 'SwkAccessMatrix-2026!'
  for (const email of ['shabib@swk.properties', 'admin@swk.properties']) {
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE lower(email) = ?`, hashPassword(pw), email)
  }
  const adminId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'admin@swk.properties'`)!

  const app = await buildApp()
  let ip = 10
  const login = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', remoteAddress: `127.0.44.${ip++}`, headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email, password: pw } })
    assert.equal(r.statusCode, 200, `login failed for ${email}: ${r.body}`)
    return 'swk_sid=' + r.cookies.find((c: any) => c.name === 'swk_sid')!.value
  }
  const call = (cookie: string, method: 'GET' | 'PUT', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie, 'x-swk-client': 'web', 'content-type': 'application/json' }, payload: payload as any })

  try {
    const owner = await login('shabib@swk.properties')
    const admin = await login('admin@swk.properties')

    assert.equal((await call(admin, 'GET', '/api/e/leases')).statusCode, 200, 'Admin reaches leases by default')
    assert.equal((await call(admin, 'GET', '/api/owner/rbac')).statusCode, 403, 'only the Owner reads the matrix')
    assert.equal((await call(admin, 'PUT', '/api/owner/rbac', { roleOverrides: { Admin: { 'leasing.leases': false } } })).statusCode, 403)

    // Admin cannot slip the matrix in through general settings
    await call(admin, 'PUT', '/api/admin/settings', { rbac_role_overrides: { Admin: { 'leasing.leases': false } } })
    assert.equal((await call(admin, 'GET', '/api/e/leases')).statusCode, 200, 'settings PUT must not change the matrix')

    // Owner switches leases off for the Admin role
    const off = await call(owner, 'PUT', '/api/owner/rbac', { roleOverrides: { Admin: { 'leasing.leases': false } } })
    assert.equal(off.statusCode, 200, off.body)
    const blocked = await call(admin, 'GET', '/api/e/leases')
    assert.equal(blocked.statusCode, 403)
    assert.match(blocked.json().error, /Tenancy contracts/)
    assert.equal((await call(owner, 'GET', '/api/e/leases')).statusCode, 200, 'the Owner is never restricted')
    assert.equal((await call(admin, 'GET', '/api/auth/rbac')).json().effective['leasing.leases'], false)

    // A personal setting turns it back on for this person only
    assert.equal((await call(owner, 'PUT', `/api/owner/rbac/users/${adminId}`, { overrides: { 'leasing.leases': true } })).statusCode, 200)
    assert.equal((await call(admin, 'GET', '/api/e/leases')).statusCode, 200)
    const ownerId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'shabib@swk.properties'`)!
    assert.equal((await call(owner, 'PUT', `/api/owner/rbac/users/${ownerId}`, { overrides: { 'leasing.leases': false } })).statusCode, 400, 'the Owner cannot be restricted')

    // Reset
    assert.equal((await call(owner, 'PUT', `/api/owner/rbac/users/${adminId}`, { overrides: {}, reset: true })).statusCode, 200)
    assert.equal((await call(owner, 'PUT', '/api/owner/rbac', { reset: true })).statusCode, 200)
    assert.equal((await call(admin, 'GET', '/api/e/leases')).statusCode, 200)

    console.log('✅ Access matrix suite passed')
  } finally {
    await app.close()
    if (!process.env.DATABASE_URL) { try { mainDb?.close?.() } catch { /* ignore */ } }
    if (createdTmp) { try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { /* ignore */ } }
  }
}

main().catch(err => { console.error('❌ Access matrix test failed:', err); process.exit(1) })
