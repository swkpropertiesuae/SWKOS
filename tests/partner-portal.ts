import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// SWK Partner Portal: apply -> management approval -> partner sign-in -> referral becomes an SWK lead -> payout.
const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-partner-portal-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-partner-portal-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { signPartnerToken, verifyPartnerToken } = await import('../src/server/routes/partners')
  syncSchema()
  await seedReference()

  // token rules
  assert.equal(verifyPartnerToken(signPartnerToken(7)), 7)
  assert.equal(verifyPartnerToken(signPartnerToken(7, Math.floor(Date.now() / 1000) - 5)), null, 'expired token rejected')
  assert.equal(verifyPartnerToken(signPartnerToken(7).replace(/.$/, c => (c === 'A' ? 'B' : 'A'))), null, 'tampered token rejected')

  const staffPw = 'SwkPartnerStaff-2026!'
  for (const email of ['shabib@swk.properties', 'talha@swk.properties']) {
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE lower(email) = ?`, hashPassword(staffPw), email)
  }

  const app = await buildApp()
  let ip = 10
  const H = { 'x-swk-client': 'web', 'content-type': 'application/json' }
  const staffLogin = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', remoteAddress: `127.0.55.${ip++}`, headers: H, payload: { email, password: staffPw } })
    assert.equal(r.statusCode, 200, r.body)
    return 'swk_sid=' + r.cookies.find((c: any) => c.name === 'swk_sid')!.value
  }

  try {
    const partnerPw = 'PartnerAgency-2026!'
    const apply = { partnerType: 'agent', contactName: 'Layla Haddad', agencyName: 'Marina Homes RE', email: 'layla@marinahomes.ae', phone: '+971501234567', reraBrn: 'BRN-55221', password: partnerPw, agreement: true }

    assert.equal((await app.inject({ method: 'POST', url: '/api/public/partners/apply', headers: { 'content-type': 'application/json' }, payload: apply })).statusCode, 403, 'client header required')
    const missingBrn = await app.inject({ method: 'POST', url: '/api/public/partners/apply', remoteAddress: `127.0.56.${ip++}`, headers: H, payload: { ...apply, reraBrn: '' } })
    assert.equal(missingBrn.statusCode, 400, 'agents must give a RERA BRN or ORN')
    const ok = await app.inject({ method: 'POST', url: '/api/public/partners/apply', remoteAddress: `127.0.56.${ip++}`, headers: H, payload: apply })
    assert.equal(ok.statusCode, 201, ok.body)
    const dup = await app.inject({ method: 'POST', url: '/api/public/partners/apply', remoteAddress: `127.0.56.${ip++}`, headers: H, payload: apply })
    assert.equal(dup.statusCode, 201, 'duplicate email answers the same (no enumeration)')
    assert.equal(q.val(`SELECT COUNT(*) FROM partner_agencies`), 1)

    const pending = await app.inject({ method: 'POST', url: '/api/public/partners/login', remoteAddress: `127.0.57.${ip++}`, headers: H, payload: { email: apply.email, password: partnerPw } })
    assert.equal(pending.statusCode, 403, 'pending partner cannot sign in')

    const owner = await staffLogin('shabib@swk.properties')
    const staff = await staffLogin('talha@swk.properties')
    assert.equal((await app.inject({ method: 'GET', url: '/api/partners', headers: { ...H, cookie: staff } })).statusCode, 403, 'restricted staff cannot manage partners')
    const list = await app.inject({ method: 'GET', url: '/api/partners', headers: { ...H, cookie: owner } })
    assert.equal(list.statusCode, 200, list.body)
    const partner = list.json().partners[0]
    assert.equal(partner.status, 'Pending')
    assert.equal(partner.password_hash, undefined, 'never expose the password hash')
    assert.equal((await app.inject({ method: 'POST', url: `/api/partners/${partner.id}/decision`, headers: { ...H, cookie: owner }, payload: { action: 'approve', splitPct: 30 } })).statusCode, 200)

    const wrong = await app.inject({ method: 'POST', url: '/api/public/partners/login', remoteAddress: `127.0.57.${ip++}`, headers: H, payload: { email: apply.email, password: 'nope-nope-nope' } })
    assert.equal(wrong.statusCode, 401)
    const login = await app.inject({ method: 'POST', url: '/api/public/partners/login', remoteAddress: `127.0.57.${ip++}`, headers: H, payload: { email: apply.email, password: partnerPw } })
    assert.equal(login.statusCode, 200, login.body)
    const pc = 'swk_partner=' + login.cookies.find((c: any) => c.name === 'swk_partner')!.value

    // a partner cookie is not a staff session
    assert.equal((await app.inject({ method: 'GET', url: '/api/e/leads', headers: { ...H, cookie: pc } })).statusCode, 401)

    const ref = await app.inject({ method: 'POST', url: '/api/public/partners/referrals', headers: { ...H, cookie: pc }, payload: { clientName: 'Omar Al Mansoori', clientPhone: '+971559876543', department: 'Secondary Projects', interest: 'Villa Sale', budgetAed: 4500000, community: 'Arabian Ranches', clientConsent: true } })
    assert.equal(ref.statusCode, 201, ref.body)
    const lead = q.get<any>(`SELECT l.* FROM leads l JOIN partner_referrals r ON r.lead_id = l.id WHERE r.id = ?`, ref.json().referralId)
    assert.ok(lead, 'referral created an SWK lead')
    assert.equal(lead.source, 'Partner agency (A2A)')
    assert.equal(lead.department_division, 'Secondary Projects')

    const refs = (await app.inject({ method: 'GET', url: '/api/public/partners/referrals', headers: { ...H, cookie: pc } })).json().referrals
    assert.equal(refs.length, 1)
    assert.equal(refs[0].client_first_name, 'Omar')
    assert.ok(!JSON.stringify(refs).includes('9876543'), 'partner never sees the client phone')
    assert.ok(!JSON.stringify(refs).includes('Mansoori'), 'partner sees first name only')

    // payout
    const pay = await app.inject({ method: 'POST', url: `/api/partners/${partner.id}/payouts`, headers: { ...H, cookie: owner }, payload: { referralId: ref.json().referralId, amountAed: 15000 } })
    assert.equal(pay.statusCode, 201, pay.body)
    assert.equal((await app.inject({ method: 'POST', url: `/api/partners/payouts/${pay.json().payoutId}/paid`, headers: { ...H, cookie: owner }, payload: { reference: 'TT-001' } })).statusCode, 200)
    const me = (await app.inject({ method: 'GET', url: '/api/public/partners/me', headers: { ...H, cookie: pc } })).json()
    assert.equal(me.dashboard.paidAed, 15000)
    assert.equal(me.partner.splitPct, 30)

    // suspension cuts access at once
    assert.equal((await app.inject({ method: 'POST', url: `/api/partners/${partner.id}/decision`, headers: { ...H, cookie: owner }, payload: { action: 'suspend' } })).statusCode, 200)
    assert.equal((await app.inject({ method: 'GET', url: '/api/public/partners/me', headers: { ...H, cookie: pc } })).statusCode, 403)

    console.log('✅ Partner portal suite passed')
  } finally {
    await app.close()
    if (!process.env.DATABASE_URL) { try { mainDb?.close?.() } catch { /* ignore */ } }
    if (createdTmp) { try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { /* ignore */ } }
  }
}

main().catch(err => { console.error('❌ Partner portal test failed:', err); process.exit(1) })
