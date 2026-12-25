import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Isolated production-mode fixture: set env BEFORE importing any server module.
const ownTmpDir = !process.env.DATABASE_URL ? fs.mkdtempSync(path.join(os.tmpdir(), 'swk-auth-recovery-')) : null
if (ownTmpDir) process.env.DATA_DIR = ownTmpDir
process.env.NODE_ENV = 'production'
process.env.PUBLIC_URL = 'https://os.swkproperties.test'
// Deliberately include CRLF / whitespace as often happens when .env is edited on Windows.
process.env.OWNER_PASSWORD = 'Owner#Prod2026x\r\n'
process.env.ADMIN_SWK_PASSWORD = ''
process.env.ADMIN_PASSWORD = 'Admin#Prod2026x  '
process.env.MANAGER_PASSWORD = 'Manager#Prod2026x\r'

async function run() {
  const { q, db } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference, applyConfiguredPasswords, syncSwkStaffRoster } = await import('../src/server/seed')
  const { runStartupDataTasks } = await import('../src/server/startup-data')
  const { attemptLogin, hashPassword, validatePasswordStrength } = await import('../src/server/auth')
  const { checkPasswordForCheckin } = await import('../src/server/domain/attendance-security')
  const { buildApp } = await import('../src/server/app')
  const { SWK_STAFF_ACCOUNTS } = await import('../src/server/staff-access')
  const crypto = await import('node:crypto')

  let checks = 0
  const check = (label: string, cond: unknown) => {
    assert.ok(cond, label)
    checks++
    console.log('  ✓', label)
  }

  syncSchema()
  await seedReference()
  await runStartupDataTasks()

  const canLogin = (email: string, pw: string) => {
    try {
      const r = attemptLogin(email, pw, undefined, '127.0.0.1', 'test')
      return 'user' in r
    } catch {
      return false
    }
  }

  // The temporary password pattern that was once published. No account may ever open with it again.
  const published = (first: string) => `${first}@swk2026`

  // 1. Owner & Admin stay strictly protected by their configured env secrets.
  check('Owner signs in with trimmed OWNER_PASSWORD', canLogin('shabib@swk.properties', 'Owner#Prod2026x'))
  check('Owner cannot sign in with the published pattern', !canLogin('shabib@swk.properties', published('Shabib')))
  check('Admin signs in with trimmed ADMIN_PASSWORD fallback', canLogin('admin@swk.properties', 'Admin#Prod2026x'))
  check('Admin cannot sign in with the published pattern', !canLogin('admin@swk.properties', published('Admin')))
  check('Admin alias signs in (admin@swk.property -> admin@swk.properties)', canLogin('admin@swk.property', 'Admin#Prod2026x'))

  // 1b. A production database from before 22/12/2026: staff still hold the published temporary password. Start-up closes those accounts.
  const staleStaff: Array<[string, string]> = [
    ['haseeb@swk.properties', 'Haseeb'],
    ['fareed@swk.rent', 'Fareed'],
    ['rahaba@swk.properties', 'Rahaba'],
    ['rex@swk.properties', 'Rex'],
    ['asif@swk.properties', 'Asifkhan'],
  ]
  const setPw = (email: string, pw: string, must = 1) =>
    q.run(`UPDATE users SET password_hash = ?, must_change_password = ?, failed_logins = 0, locked_until = NULL WHERE lower(email) = ?`, hashPassword(pw), must, email)
  for (const [email, first] of staleStaff) setPw(email, published(first))
  setPw('shahid@swk.rent', 'Shahid-Personal#77', 0)
  check('before start-up the published password still opens the account', canLogin('fareed@swk.rent', published('Fareed')))
  const fareedUid = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'fareed@swk.rent' AND deleted_at IS NULL`)
  q.run(`INSERT INTO sessions(id, user_id, created_at, expires_at, last_seen) VALUES ('stale-session', ?, ?, ?, ?)`, fareedUid, new Date().toISOString(), new Date(Date.now() + 3600_000).toISOString(), new Date().toISOString())
  q.run(`DELETE FROM settings WHERE key = 'pwreset:retire-published-2026-12-22'`)
  await runStartupDataTasks()
  for (const [email, first] of staleStaff) check(`start-up closes the published password of ${email}`, !canLogin(email, published(first)))
  check('start-up ends the sessions of a closed account', !q.val(`SELECT 1 FROM sessions WHERE id = 'stale-session'`))
  check('the Manager returns to the configured secret', canLogin('haseeb@swk.properties', 'Manager#Prod2026x'))
  check('a personal password is left alone', canLogin('shahid@swk.rent', 'Shahid-Personal#77'))
  let refused = ''
  try { validatePasswordStrength(published('Fareed')) } catch (e: any) { refused = e.message }
  check('the published pattern cannot be chosen again', /easy to guess/.test(refused))

  // An Admin hands out one-time temporary passwords; each must be replaced at the first sign-in.
  const tmp = { haseeb: 'Temp-Haseeb#4471', fareed: 'Temp-Fareed#9025' }
  setPw('haseeb@swk.properties', tmp.haseeb)
  setPw('fareed@swk.rent', tmp.fareed)

  // 2. Simulate production damage from a28edb2's retireSwk2026PatternPasswords() on Owner & Admin
  //    while Saifullah has already set a personal password (must_change_password = 0):
  const randomClobber = () => hashPassword(crypto.randomBytes(12).toString('base64url') + 'aA1')
  const now = new Date().toISOString()
  const futureLock = new Date(Date.now() + 15 * 60_000).toISOString().slice(0, 16)
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES ('pwreset:retire-swk2026-pattern', '1', ?) ON CONFLICT(key) DO UPDATE SET value = '1'`, now)
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 5, locked_until = ? WHERE lower(email) = 'admin@swk.properties'`, randomClobber(), futureLock)
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 5, locked_until = ? WHERE lower(email) = 'shabib@swk.properties'`, randomClobber(), futureLock)
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, failed_logins = 0, locked_until = NULL WHERE lower(email) = 'saifullah@swk.properties'`, hashPassword('Saifullah-Personal#99'))

  check('clobbered Admin cannot sign in before recovery', !canLogin('admin@swk.properties', 'Admin#Prod2026x'))

  // Run startup recovery (simulating container restart on the hardened build).
  await runStartupDataTasks()

  check('recovery restores Admin to configured env password & unlocks', canLogin('admin@swk.properties', 'Admin#Prod2026x'))
  check('recovery clears Admin must_change_password when env secret applied', q.val<number>(`SELECT must_change_password FROM users WHERE lower(email) = 'admin@swk.properties'`) === 0)
  check('recovery restores Owner to configured env password & unlocks', canLogin('shabib@swk.properties', 'Owner#Prod2026x'))
  check('subsequent startup preserves Saifullah personal password ', canLogin('saifullah@swk.properties', 'Saifullah-Personal#99'))

  // 2b. Verify recovery is idempotent (a subsequent personal password change is NOT overwritten on next restart).
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0 WHERE lower(email) = 'admin@swk.properties'`, hashPassword('Admin-NewPersonal#2026'))
  await runStartupDataTasks()
  check('second restart preserves Admin personal password after recovery', canLogin('admin@swk.properties', 'Admin-NewPersonal#2026'))

  // 2c. Verify hardened recovery NEVER falls back to Admin@swk2026 when ADMIN_SWK_PASSWORD/ADMIN_PASSWORD is unset.
  const prevAdminEnv = process.env.ADMIN_PASSWORD
  delete process.env.ADMIN_PASSWORD
  delete process.env.ADMIN_SWK_PASSWORD
  q.run(`DELETE FROM settings WHERE key = 'pwreset:recover-retired-2026-11-25'`)
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 5, locked_until = ? WHERE lower(email) = 'admin@swk.properties'`, randomClobber(), futureLock)
  await runStartupDataTasks()
  check('hardened recovery refuses Admin@swk2026 fallback when env secret is unset', !canLogin('admin@swk.properties', published('Admin')))
  // Restore env password and verify applyConfiguredPasswords unlocks and applies a new env secret.
  process.env.ADMIN_SWK_PASSWORD = 'Admin#Fresh2026!'
  applyConfiguredPasswords()
  check('new ADMIN_SWK_PASSWORD applies immediately and clears must_change_password', canLogin('admin@swk.properties', 'Admin#Fresh2026!') && q.val<number>(`SELECT must_change_password FROM users WHERE lower(email) = 'admin@swk.properties'`) === 0)
  process.env.ADMIN_PASSWORD = prevAdminEnv

  // 3. Expired lockout resets failed_logins so 1 typo does not immediately re-lock for another 15 minutes.
  const expiredLock = new Date(Date.now() - 5 * 60_000).toISOString().slice(0, 16)
  q.run(`UPDATE users SET failed_logins = 5, locked_until = ? WHERE lower(email) = 'saifullah@swk.properties'`, expiredLock)
  check('wrong password after expired lockout still fails', !canLogin('saifullah@swk.properties', 'WrongPass123!'))
  const afterExpiredFail = q.get<{ failed_logins: number; locked_until: string | null }>(`SELECT failed_logins, locked_until FROM users WHERE lower(email) = 'saifullah@swk.properties'`)!
  check('expired lockout resets failed_logins to 1 instead of instant re-lock', afterExpiredFail.failed_logins === 1 && afterExpiredFail.locked_until === null)
  check('Saifullah can still sign in right after 1 typo post-lockout', canLogin('saifullah@swk.properties', 'Saifullah-Personal#99'))

  // 4. checkPasswordForCheckin blocks temporary passwords until replaced, resolves aliases, and isolates failures per account on shared office IP.
  const officeIp = '2.50.42.191'
  let blockedOnDemoPw = false
  try { checkPasswordForCheckin('fareed@swk.properties', tmp.fareed, officeIp) } catch (e: any) { blockedOnDemoPw = e?.status === 403 }
  check('QR check-in requires staff to replace temporary password before checking in', blockedOnDemoPw)
  for (let i = 0; i < 8; i++) {
    try { checkPasswordForCheckin('talha@swk.properties', 'Wrong-Pass!', officeIp) } catch { /* expected */ }
  }

  // 5. HTTP app tests: Web + Mobile forced temporary password reset flow, shared IP rate limit, Admin reset & Owner reset_password.
  const app = await buildApp()
  try {
    // 5a. Web OS forced temporary password reset flow for Mohammad Haseeb (temporary -> personal password).
    // Give Haseeb a temporary password + must_change_password=1 in case prior recovery step applied MANAGER_PASSWORD.
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 0, locked_until = NULL WHERE lower(email) = 'haseeb@swk.properties'`, hashPassword(tmp.haseeb))
    const haseebLoginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'x-swk-client': 'web' },
      payload: { email: 'haseeb@swk.properties', password: tmp.haseeb },
    })
    check('Web login with a temporary password succeeds', haseebLoginRes.statusCode === 200)
    const haseebCookie = 'swk_sid=' + haseebLoginRes.cookies.find((c: any) => c.name === 'swk_sid')!.value
    const haseebMeBefore = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: haseebCookie } })
    const haseebMeBodyBefore = haseebMeBefore.json()
    check('Web /api/auth/me flags mustChangePassword and sends the access flags', haseebMeBodyBefore.mustChangePassword === true && haseebMeBodyBefore.access.manager === true && haseebMeBodyBefore.access.owner === false)

    const haseebChangeRes = await app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      headers: { 'x-swk-client': 'web', cookie: haseebCookie },
      payload: { current: tmp.haseeb, next: 'Haseeb-Personal#2026!' },
    })
    check('Web /api/auth/change-password replaces temporary password cleanly', haseebChangeRes.statusCode === 200)
    const haseebMeAfter = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: haseebCookie } })
    const haseebMeBodyAfter = haseebMeAfter.json()
    check('Web /api/auth/me clears mustChangePassword after personal reset', haseebMeBodyAfter.mustChangePassword === false)

    // Verify restart does NOT overwrite Haseeb's new personal password
    await runStartupDataTasks()
    check('Restart preserves Haseeb personal password after demo reset', canLogin('haseeb@swk.properties', 'Haseeb-Personal#2026!'))

    // 5b. Mobile Native forced temporary password reset flow for Fareed (temporary -> personal password).
    const mobileLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'x-swk-client': 'native' },
      payload: { email: 'fareed@swk.rent', password: tmp.fareed },
    })
    check('Mobile /api/v1/auth/login with a temporary password succeeds', mobileLoginRes.statusCode === 200)
    const mobileLoginBody = mobileLoginRes.json()
    check('Mobile login returns user.mustChangePassword === true for temporary password', mobileLoginBody.user?.mustChangePassword === true && typeof mobileLoginBody.token === 'string')

    const mobileBlockedRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: { 'x-swk-client': 'native', authorization: `Bearer ${mobileLoginBody.token}` },
    })
    check('Mobile API blocks dashboard until temporary password is replaced (403)', mobileBlockedRes.statusCode === 403)

    const mobileChangeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { 'x-swk-client': 'native', authorization: `Bearer ${mobileLoginBody.token}` },
      payload: { current: tmp.fareed, next: 'Fareed-Personal#2026!' },
    })
    check('Mobile /api/v1/auth/change-password replaces temporary password', mobileChangeRes.statusCode === 200 && mobileChangeRes.json().user?.mustChangePassword === false)
    const mobileMeAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { 'x-swk-client': 'native', authorization: `Bearer ${mobileLoginBody.token}` },
    })
    check('Mobile /api/v1/auth/me confirms mustChangePassword === false after update', mobileMeAfter.statusCode === 200 && mobileMeAfter.json().user?.mustChangePassword === false)
    const mobileUnlockedRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: { 'x-swk-client': 'native', authorization: `Bearer ${mobileLoginBody.token}` },
    })
    check('Mobile dashboard unlocks immediately after temporary password is replaced (200)', mobileUnlockedRes.statusCode === 200)
    check('Fareed signs in with new personal password after mobile reset', canLogin('fareed@swk.rent', 'Fareed-Personal#2026!'))
    const fareedId = checkPasswordForCheckin('fareed@swk.properties', 'Fareed-Personal#2026!', officeIp)
    check('QR check-in resolves fareed@swk.properties alias after personal reset and is not blocked by Talha failures on shared office IP', fareedId > 0)

    // 5c. 12 failed attempts for one user on shared office IP must NOT rate-limit Admin on the same office IP.
    for (let i = 0; i < 12; i++) {
      await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { 'x-swk-client': 'web', 'cf-connecting-ip': officeIp },
        payload: { email: 'nonexistent-office-user@swk.properties', password: 'WrongPassword1!' },
      })
    }
    const adminLoginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'x-swk-client': 'web', 'cf-connecting-ip': officeIp },
      payload: { email: 'admin@swk.properties', password: 'Admin#Fresh2026!' },
    })
    check('Admin login on shared office IP is not 429 rate-limited by another user failing', adminLoginRes.statusCode === 200)
    const adminCookie = 'swk_sid=' + adminLoginRes.cookies.find((c: any) => c.name === 'swk_sid')!.value

    // Admin resetting a locked staff user's password via PUT /api/e/users/:id unlocks their account.
    const talhaRow = q.get<{ id: number; version: number; role_id: number }>(`SELECT id, version, role_id FROM users WHERE lower(email) = 'talha@swk.properties'`)!
    q.run(`UPDATE users SET failed_logins = 5, locked_until = ? WHERE id = ?`, futureLock, talhaRow.id)
    const resetRes = await app.inject({
      method: 'PUT',
      url: `/api/e/users/${talhaRow.id}`,
      headers: { 'x-swk-client': 'web', cookie: adminCookie, 'x-swk-audit-reason': 'Password reset for Talha' },
      payload: {
        name: 'Talha Shabbir',
        email: 'talha@swk.properties',
        role_id: talhaRow.role_id,
        password: 'Talha-Reset#2026!',
        active: true,
        must_change_password: false,
        version: talhaRow.version,
      },
    })
    check('Admin PUT /api/e/users/:id password reset succeeds', resetRes.statusCode === 200)
    check('User whose password was reset by Admin is unlocked and can sign in immediately', canLogin('talha@swk.properties', 'Talha-Reset#2026!'))

    // Alias password-reset request (/api/public/invite/forgot) resolves fareed@swk.properties -> fareed@swk.rent.
    const forgotRes = await app.inject({
      method: 'POST',
      url: '/api/public/invite/forgot',
      headers: { 'x-swk-client': 'web' },
      payload: { email: 'fareed@swk.properties' },
    })
    check('/api/public/invite/forgot returns 200 for alias', forgotRes.statusCode === 200)
    const fareedUserId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'fareed@swk.rent' AND deleted_at IS NULL`)!
    const inviteCount = q.val<number>(`SELECT COUNT(*) FROM user_invites WHERE user_id = ? AND kind = 'reset' AND used_at IS NULL`, fareedUserId) ?? 0
    check('/api/public/invite/forgot created reset invite for canonical fareed@swk.rent account', inviteCount >= 1)

    // Owner reset_password validates explicit password strength and applies cleanly.
    const ownerLoginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'x-swk-client': 'web' },
      payload: { email: 'shabib@swk.properties', password: 'Owner#Prod2026x' },
    })
    check('Owner HTTP login succeeds', ownerLoginRes.statusCode === 200)
    const ownerCookie = 'swk_sid=' + ownerLoginRes.cookies.find((c: any) => c.name === 'swk_sid')!.value
    const weakResetRes = await app.inject({
      method: 'POST',
      url: '/api/swk-ops/owner-admin-control/action',
      headers: { 'x-swk-client': 'web', cookie: ownerCookie },
      payload: { action: 'reset_password', new_password: 'weak' },
    })
    check('Owner reset_password rejects weak password', weakResetRes.statusCode === 400)
    const goodResetRes = await app.inject({
      method: 'POST',
      url: '/api/swk-ops/owner-admin-control/action',
      headers: { 'x-swk-client': 'web', cookie: ownerCookie },
      payload: { action: 'reset_password', new_password: 'Admin-OwnerSet#2026!' },
    })
    check('Owner reset_password applies strong password', goodResetRes.statusCode === 200)
    check('Admin signs in immediately with Owner-set password', canLogin('admin@swk.properties', 'Admin-OwnerSet#2026!'))

    // Missing leadership account self-heals via syncSwkStaffRoster().
    const adminRec = q.get<{ id: number }>(`SELECT id FROM users WHERE lower(email) = 'admin@swk.properties'`)!
    q.run(`DELETE FROM sessions WHERE user_id = ?`, adminRec.id)
    q.run(`UPDATE users SET deleted_at = ? WHERE id = ?`, now, adminRec.id)
    syncSwkStaffRoster()
    const healedAdmin = q.get<{ id: number }>(`SELECT id FROM users WHERE lower(email) = 'admin@swk.properties' AND deleted_at IS NULL`)
    check('syncSwkStaffRoster recreates missing Admin account', !!healedAdmin)
  } finally {
    await app.close()
    db.close()
    if (ownTmpDir) fs.rmSync(ownTmpDir, { recursive: true, force: true })
  }

  void SWK_STAFF_ACCOUNTS
  console.log(`\nAll ${checks} auth login & recovery regression checks passed!`)
}

run().catch(e => {
  console.error(e)
  process.exit(1)
})
