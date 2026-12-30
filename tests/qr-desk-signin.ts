import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// QR desk sign-in (desktop shows QR, signed-in phone approves) + Document Studio pure helpers.
const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-qr-desk-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-qr-desk-secret-0123456789abcd'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { describeBrowser } = await import('../src/server/routes/qr-login')
  const { studioCsv, studioWhatsappText } = await import('../src/web/components/studio/DocumentPreviewStudio')
  syncSchema()
  await seedReference()

  // Document Studio helpers: CSV formula injection neutralised, quoting kept.
  assert.equal(studioCsv(['A', 'B'], [['=1+1', 'x,y']]), "A,B\n'=1+1,\"x,y\"")
  assert.match(studioWhatsappText({ title: 'Sales', ref: 'R1', metrics: [{ label: 'Rows', value: '3' }], summary: '' }), /\*Sales\*\nRef: R1\n• Rows: 3\nShabib Siraj, \+971 55 155 4680\nSWK Properties LLC, RERA ORN 51517/)
  assert.equal(describeBrowser('Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/120 Safari/537'), 'Chrome on Windows')

  const pw = 'SwkQrDesk-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE lower(email) = ?`, hashPassword(pw), 'talha@swk.properties')

  const app = await buildApp()
  const H = { 'x-swk-client': 'web', 'content-type': 'application/json' }
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', remoteAddress: '127.0.70.1', headers: H, payload: { email: 'talha@swk.properties', password: pw } })
    assert.equal(login.statusCode, 200, login.body)
    const phone = 'swk_sid=' + login.cookies.find((c: any) => c.name === 'swk_sid')!.value

    const start = async () => {
      const r = await app.inject({ method: 'POST', url: '/api/public/qr-login/start', remoteAddress: '127.0.70.2', headers: { ...H, 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/120' }, payload: {} })
      assert.equal(r.statusCode, 200, r.body)
      return r.json() as { code: string; pollSecret: string }
    }
    const poll = (code: string, pollSecret: string) => app.inject({ method: 'POST', url: '/api/public/qr-login/poll', remoteAddress: '127.0.70.2', headers: H, payload: { code, pollSecret } })

    const { code, pollSecret } = await start()
    assert.equal((await poll(code, pollSecret)).json().status, 'pending')

    // approval needs a staff session
    assert.equal((await app.inject({ method: 'GET', url: `/api/auth/qr-login/${code}`, headers: H })).statusCode, 401)
    const info = await app.inject({ method: 'GET', url: `/api/auth/qr-login/${code}`, headers: { ...H, cookie: phone } })
    assert.equal(info.json().desktop.browser, 'Chrome on Windows', 'phone sees which computer asks')

    const ok = await app.inject({ method: 'POST', url: `/api/auth/qr-login/${code}/decision`, headers: { ...H, cookie: phone }, payload: { approve: true } })
    assert.equal(ok.statusCode, 200, ok.body)

    // the code alone (wrong poll secret) never collects the session
    assert.equal((await poll(code, 'x'.repeat(43))).json().status, 'expired')
    const got = await poll(code, pollSecret)
    assert.equal(got.json().status, 'approved')
    const desk = got.cookies.find((c: any) => c.name === 'swk_sid')
    assert.ok(desk?.value, 'desktop got a session cookie')
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { ...H, cookie: `swk_sid=${desk!.value}` } })
    assert.equal(me.statusCode, 200)
    assert.equal(me.json().user?.email ?? me.json().email, 'talha@swk.properties')

    // one use only
    assert.equal((await poll(code, pollSecret)).json().status, 'expired')
    assert.equal((await app.inject({ method: 'POST', url: `/api/auth/qr-login/${code}/decision`, headers: { ...H, cookie: phone }, payload: { approve: true } })).statusCode, 410)

    // decline path
    const second = await start()
    await app.inject({ method: 'POST', url: `/api/auth/qr-login/${second.code}/decision`, headers: { ...H, cookie: phone }, payload: { approve: false } })
    const denied = await poll(second.code, second.pollSecret)
    assert.equal(denied.json().status, 'denied')
    assert.ok(!denied.cookies.find((c: any) => c.name === 'swk_sid'), 'no session on decline')

    console.log('✅ QR desk sign-in suite passed')
  } finally {
    await app.close()
    if (!process.env.DATABASE_URL) { try { mainDb?.close?.() } catch { /* ignore */ } }
    if (createdTmp) { try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { /* ignore */ } }
  }
}

main().catch(err => { console.error('❌ QR desk sign-in test failed:', err); process.exit(1) })
