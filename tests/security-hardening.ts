/**
 * SWK OS — Defensive Security Hardening Regression Suite
 *
 * Verifies the critical/high fixes from the line-by-line audit:
 *  1. SSRF guard blocks loopback, RFC1918, CGNAT, link-local metadata, IPv6 + IPv6-mapped IPv4, non-http(s) schemes
 *  2. CSV formula-injection guard neutralises leading-whitespace formulas
 *  3. publicSettings() never returns raw seal / signature base64
 *  4. TOTP verification returns the matched step and rejects wrong codes
 *  5. Demo presenter account cannot authorise outside the demo workspace
 *  6. JSON body parser cannot pollute Object.prototype
 *  7. Calendar feed token cannot be redeemed as a password-reset invite
 *  8. Non-Owner Admin cannot mint an API key acting as the Owner
 *  9. API keys cannot change account security (TOTP setup)
 * 10. Restricted staff are blocked from HR PII and confidential document templates
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-sec-hardening-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.OFFPLAN_LAUNCHES = 'false'
process.env.NODE_ENV = 'test'

const { ensureDirs, config } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { q, db } = await import('../src/server/db')
const { buildApp } = await import('../src/server/app')
const { isPrivateIp, assertSafeExternalUrl } = await import('../src/server/lib/net-guard')
const { csvEscape } = await import('../src/server/util')
const { publicSettings, setSettings } = await import('../src/server/settings')
const { totpAt, verifyTotpStep } = await import('../src/server/auth')
const { can } = await import('../src/server/engine')

ensureDirs()
syncSchema()
await seedReference()
syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)

let passed = 0
const check = (name: string, cond: unknown) => {
  assert.ok(cond, `FAILED: ${name}`)
  passed++
  console.log(`  [PASS] ${name}`)
}

// 1. SSRF guard
for (const ip of ['127.0.0.1', '169.254.169.254', '10.0.0.1', '192.168.1.5', '100.64.0.1', '::1', '::ffff:127.0.0.1', '::ffff:169.254.169.254']) {
  check(`isPrivateIp blocks ${ip}`, isPrivateIp(ip))
}
check('isPrivateIp allows public 1.1.1.1', !isPrivateIp('1.1.1.1'))
for (const badUrl of ['http://127.0.0.1:8080/admin', 'http://169.254.169.254/latest/meta-data/', 'http://localhost/internal', 'file:///etc/passwd', 'gopher://127.0.0.1:6379/']) {
  let blocked = false
  try { await assertSafeExternalUrl(badUrl) } catch { blocked = true }
  check(`assertSafeExternalUrl rejects ${badUrl}`, blocked)
}

// 2. CSV formula injection
check('csvEscape neutralises leading-space formula', csvEscape('  =CMD()').startsWith("'"))
check('csvEscape neutralises leading-tab formula', csvEscape('\t+1+1').replace(/^"/, '').startsWith("'"))
check('csvEscape neutralises @SUM', csvEscape('@SUM(A1:A2)').startsWith("'"))
check('csvEscape keeps negative numbers intact', csvEscape('-1250.50') === '-1250.50')
check('csvEscape keeps plain text intact', csvEscape('Dubai Marina') === 'Dubai Marina')

// 3. publicSettings never leaks raw seal/signature
setSettings({
  document_seal: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
  document_signature: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAC',
})
const pub: any = publicSettings()
check('publicSettings exposes has_document_seal', pub.has_document_seal === true)
check('publicSettings exposes has_document_signature', pub.has_document_signature === true)
check('publicSettings blanks raw seal base64', !String(pub.document_seal || '').includes('base64'))
check('publicSettings blanks raw signature base64', !String(pub.document_signature || '').includes('base64'))

// 4. TOTP
const secret = 'JBSWY3DPEHPK3PXPJBSWY3DP'
const nowSec = Date.now() / 1000
const code = totpAt(secret, nowSec)
check('verifyTotpStep accepts current code and returns step', typeof verifyTotpStep(secret, code) === 'number')
check('verifyTotpStep rejects wrong code', verifyTotpStep(secret, code === '000000' ? '111111' : '000000') === null)
check('verifyTotpStep rejects malformed code', verifyTotpStep(secret, '12ab56') === null)

// 5. Demo presenter isolation
check(
  'demo presenter cannot pass can() outside demo DB',
  !can({ id: 9999, name: 'Demo', email: 'demo@swkpropertiesuae.com', role_id: 1, role_name: 'Admin', permissions: '*', branch_id: null, party_id: null } as any, 'jobs', 'view'),
)

const app = await buildApp()
async function loginAs(email: string, password: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email, password } })
  assert.equal(res.statusCode, 200, `Login failed for ${email}: ${res.body}`)
  return { cookie: String(res.headers['set-cookie'] || '').split(';')[0], 'x-swk-client': 'web' }
}

try {
  // 6. Prototype pollution
  const protoRes = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { 'content-type': 'application/json', 'x-swk-client': 'web' },
    payload: '{"email":"nobody@swk.properties","password":"bad","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}}}',
  })
  check('prototype pollution blocked', ({} as any).polluted === undefined && ({} as any).polluted2 === undefined && protoRes.statusCode >= 400)

  const ownerH = await loginAs(config.accounts.ownerEmail, config.accounts.ownerPassword)
  const adminH = await loginAs(config.accounts.adminSwkEmail, config.accounts.adminSwkPassword)
  const staffH = await loginAs('fareed@swk.rent', config.accounts.bdmPassword)

  // 7. Calendar feed token must never act as an invite / reset token
  const feed = await app.inject({ method: 'POST', url: '/api/calendar/feed-link', headers: { ...staffH, 'content-type': 'application/json' }, payload: {} })
  if (feed.statusCode === 200) {
    const tok = (feed.body.match(/[A-Za-z0-9_-]{24,}/g) || []).sort((a, b) => b.length - a.length)[0] || ''
    check('calendar feed token issued', tok.length >= 24)
    const abuse = await app.inject({ method: 'POST', url: '/api/public/invite/accept', headers: { 'content-type': 'application/json' }, payload: { token: tok, password: 'Hijacked-Password#2026!' } })
    check('calendar feed token rejected as invite/reset token', abuse.statusCode >= 400 && abuse.statusCode < 500)
  }

  // 8. Non-Owner Admin cannot issue an API key acting as the Owner
  const ownerId = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, config.accounts.ownerEmail.toLowerCase())!
  const adminId = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, config.accounts.adminSwkEmail.toLowerCase())!
  const escalate = await app.inject({ method: 'POST', url: '/api/admin/api-keys', headers: { ...adminH, 'content-type': 'application/json' }, payload: { name: 'Escalation attempt', user_id: ownerId, active: true } })
  check('Admin cannot mint API key acting as Owner (403)', escalate.statusCode === 403)

  // 9. API key cannot change account security
  const issue = await app.inject({ method: 'POST', url: '/api/admin/api-keys', headers: { ...ownerH, 'content-type': 'application/json' }, payload: { name: 'Security test key', user_id: adminId, active: true } })
  assert.equal(issue.statusCode, 200, issue.body)
  const apiKey = String((issue.json() as any).key || '')
  check('API key returned exactly once at creation', apiKey.length >= 20)
  const totpViaKey = await app.inject({ method: 'POST', url: '/api/auth/totp/setup', headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' }, payload: { password: 'x' } })
  check('API key cannot start TOTP setup (403)', totpViaKey.statusCode === 403)
  check('API key blocked from /api/swk-ops/recycle-bin (403)', (await app.inject({ method: 'GET', url: '/api/swk-ops/recycle-bin', headers: { authorization: `Bearer ${apiKey}` } })).statusCode === 403)
  check('API key blocked from /api/swk-ops/withdrawals (403)', (await app.inject({ method: 'GET', url: '/api/swk-ops/withdrawals', headers: { authorization: `Bearer ${apiKey}` } })).statusCode === 403)
  check('API key blocked from /api/seal-approvals (403)', (await app.inject({ method: 'GET', url: '/api/seal-approvals', headers: { authorization: `Bearer ${apiKey}` } })).statusCode === 403)
  check('API key blocked from /api/admin/settings (403)', (await app.inject({ method: 'GET', url: '/api/admin/settings', headers: { authorization: `Bearer ${apiKey}` } })).statusCode === 403)
  check('API key blocked from /api/owner/home (403)', (await app.inject({ method: 'GET', url: '/api/owner/home', headers: { authorization: `Bearer ${apiKey}` } })).statusCode === 403)
  const beforeForceOut = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${apiKey}` } })
  check('API key works on /api/auth/me before force_signout', beforeForceOut.statusCode === 200)
  const forceOut = await app.inject({ method: 'POST', url: '/api/swk-ops/owner-admin-control/action', headers: { ...ownerH, 'content-type': 'application/json' }, payload: { action: 'force_signout', notes: 'Security regression test' } })
  check('Owner force_signout on Admin succeeds', forceOut.statusCode === 200)
  const afterForceOut = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${apiKey}` } })
  check('Admin API key revoked after Owner force_signout (401)', afterForceOut.statusCode === 401)

  // 10. Restricted staff isolation
  check('restricted staff blocked from /api/e/employees', (await app.inject({ method: 'GET', url: '/api/e/employees', headers: staffH })).statusCode === 403)
  check('restricted staff blocked from /api/e/doc_templates', (await app.inject({ method: 'GET', url: '/api/e/doc_templates', headers: staffH })).statusCode === 403)
  check('restricted staff blocked from /api/admin/settings', (await app.inject({ method: 'GET', url: '/api/admin/settings', headers: staffH })).statusCode === 403)

  console.log(`\nSecurity hardening regression suite passed (${passed} checks).`)
} finally {
  await app.close()
  try { db.close() } catch {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch {}
}
