import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { proof } from './_checkin'

const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-qr-lockdown-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-qr-attendance-lockdown-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { currentQrToken, inspectQrToken } = await import('../src/server/domain/attendance-security')
  const { buildApp } = await import('../src/server/app')

  syncSchema()
  await seedReference()

  const pw = 'SwkQrLockdown-2026!'
  const setPw = (email: string) => {
    const uid = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email.toLowerCase())!
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), uid)
    return uid
  }
  const adminId = setPw('admin@swk.properties')
  const managerId = setPw('haseeb@swk.properties')
  const agentId = setPw('saifullah@swk.properties')
  assert.ok(adminId && managerId && agentId)

  const app = await buildApp()
  let ipSeq = 40
  const login = async (email: string) => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: `127.0.12.${ipSeq++}`,
      headers: { 'content-type': 'application/json', 'x-swk-client': 'web' },
      payload: { email, password: pw },
    })
    assert.equal(r.statusCode, 200, `Login failed for ${email}: ${r.body}`)
    return 'swk_sid=' + r.cookies.find((c: any) => c.name === 'swk_sid')!.value
  }

  const mkDeviceKey = () => {
    const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const j = kp.publicKey.export({ format: 'jwk' }) as any
    return { priv: kp.privateKey, pub: { kty: j.kty, crv: j.crv, x: j.x, y: j.y } }
  }

  try {
    const cookieAdmin = await login('admin@swk.properties')
    const cookieManager = await login('haseeb@swk.properties')

    // 1. Verify defaults: rotating 20s QR + live browser camera + office Wi-Fi
    const pubWifi = (await app.inject({ method: 'GET', url: '/api/public/reception-qr/wifi-config' })).json()
    assert.equal(pubWifi.qr_mode, 'rotating', 'Default QR mode must be rotating')
    assert.equal(pubWifi.qr_step_s, 20, 'Default QR rotation step must be 20 seconds')
    assert.equal(pubWifi.qr_require_live_camera, true, 'Live camera capture must be required by default')
    assert.deepEqual(Object.keys(pubWifi).sort(), ['detected_client_ip', 'ip_matches_office', 'office_ip_locked', 'qr_mode', 'qr_require_live_camera', 'qr_step_s', 'ssid'], 'signed-out pages get only the network status')
    const staffWifi = (await app.inject({ method: 'GET', url: '/api/swk-ops/attendance-setup', headers: { cookie: cookieAdmin } })).json()
    assert.equal(staffWifi.office_gps_enforce, false, 'A missing place sends the check-in to approval, it does not refuse it')

    // 2. Verify short-TTL rotating token expiry math (valid at t0 & t0+19s, EXPIRED at t0+45s!)
    const t0 = Date.now()
    const tok0 = currentQrToken(t0)
    assert.equal(tok0.mode, 'rotating')
    assert.equal(tok0.step_s, 20)
    assert.equal(tok0.max_ttl_s, 40)
    assert.equal(inspectQrToken(tok0.token, t0).valid, true)
    assert.equal(inspectQrToken(tok0.token, t0 + 19_000).valid, true)
    assert.equal(inspectQrToken(tok0.token, t0 + 45_000).valid, false, 'Screenshot older than 40s MUST expire')

    // 3. Lock office Wi-Fi IP as Admin
    const lockRes = await app.inject({
      method: 'POST',
      url: '/api/swk-ops/attendance-setup',
      headers: { cookie: cookieAdmin, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: { lock_current_ip: true },
    })
    assert.equal(lockRes.statusCode, 200, `Lock office IP failed: ${lockRes.body}`)

    const getToken = async () => {
      const r = await app.inject({
        method: 'GET',
        url: '/api/swk-ops/reception-token',
        headers: { cookie: cookieManager, 'x-swk-client': 'web' },
      })
      assert.equal(r.statusCode, 200)
      return r.json().token as string
    }

    const devKey = mkDeviceKey()
    const attemptCheckIn = async (
      payload: string,
      overrides: Record<string, any> = {},
      headers: Record<string, string> = {},
      remoteAddress?: string,
    ) => {
      const ch = (await app.inject({ method: 'GET', url: '/api/public/reception-qr/challenge', headers, remoteAddress })).json().challenge
      const sig = crypto.sign('sha256', Buffer.from(`${ch}.${payload}`), { key: devKey.priv, dsaEncoding: 'ieee-p1363' }).toString('base64url')
      return app.inject({
        method: 'POST',
        url: '/api/public/reception-qr/scan-login-checkin',
        remoteAddress,
        headers: { 'content-type': 'application/json', ...headers },
        payload: {
          email: 'saifullah@swk.properties',
          password: pw,
          qr_payload: payload,
          challenge: ch,
          device_pub: devKey.pub,
          device_sig: sig,
          device_name: 'iPhone 16 Pro',
          capture_source: 'live_camera',
          captured_at: new Date().toISOString(),
          ...(await proof(async () => (await app.inject({ method: 'GET', url: '/api/public/reception-qr/photo-task' })).json())),
          ...overrides,
        },
      })
    }

    // 4. Reject off-office network (mobile data / remote Wi-Fi IP)
    const offNet = await attemptCheckIn(await getToken(), {}, { 'cf-connecting-ip': '203.0.113.88' }, '203.0.113.88')
    assert.equal(offNet.statusCode, 403, `Non-office Wi-Fi must be rejected 403: ${offNet.body}`)

    // 5. Reject static screenshot / forwarded #c= link (missing live_camera capture attestation)
    const linkSpoof = await attemptCheckIn(await getToken(), { capture_source: 'link_hash' })
    assert.equal(linkSpoof.statusCode, 403, `Forwarded link spoof must be rejected 403, got ${linkSpoof.statusCode}: ${linkSpoof.body}`)
    assert.match(linkSpoof.json().error, /screenshot|camera/i)

    // 6. Reject stale camera capture timestamp (> 45s old)
    const staleCap = await attemptCheckIn(await getToken(), { captured_at: new Date(Date.now() - 60_000).toISOString() })
    assert.equal(staleCap.statusCode, 400, `Stale capture must be rejected 400, got ${staleCap.statusCode}`)

    // 7. The live code alone is not enough: no photo, no check-in
    const noPhoto = await attemptCheckIn(await getToken(), { photo: '' })
    assert.equal(noPhoto.statusCode, 400, noPhoto.body)
    assert.equal(noPhoto.json().details.reason, 'photo')
    //    The first phone of a person registers itself; code + office Wi-Fi + photo + place counts at once
    const validTok = await getToken()
    const okRes = await attemptCheckIn(validTok)
    assert.equal(okRes.statusCode, 200, `First check-in on the first phone counts at once: ${okRes.body}`)
    const okJson = okRes.json()
    assert.equal(okJson.verified, true)
    assert.equal(okJson.verification_summary.office_network_verified, true)
    assert.equal(okJson.waiting, false)
    assert.equal(okJson.verification_summary.qr_mode, 'rotating')
    assert.equal(okJson.verification_summary.capture_source, 'live_camera')

    const devices = (
      await app.inject({
        method: 'GET',
        url: '/api/swk-ops/attendance-control',
        headers: { cookie: cookieManager, 'x-swk-client': 'web' },
      })
    ).json().devices
    const registered = devices.find((d: any) => d.status === 'Approved')
    assert.ok(registered, 'The first phone must be recorded as Approved')

    // 8. Single-use rotating QR nonce burn: replaying exact same rotating token MUST fail 400!
    const replayRes = await attemptCheckIn(validTok)
    assert.equal(replayRes.statusCode, 400, `Replaying burned rotating QR frame must fail 400, got ${replayRes.statusCode}: ${replayRes.body}`)
    assert.match(replayRes.json().error, /already been used/i)

    // 9. Explicitly blocked device is still rejected 403
    await app.inject({
      method: 'POST',
      url: `/api/swk-ops/attendance-control/device/${registered.id}`,
      headers: { cookie: cookieManager, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: { approve: false },
    })
    const blockedRes = await attemptCheckIn(await getToken())
    assert.equal(blockedRes.statusCode, 403, `Explicitly blocked device must be rejected 403, got ${blockedRes.statusCode}: ${blockedRes.body}`)

    console.log('✅ QR Camera Attendance Lockdown (Office Wi-Fi + Photo + First Phone + 20s Rotating QR + Live Camera + Nonce Burn + Explicit Block) Test PASSED!')
  } finally {
    await app.close()
    if (!process.env.DATABASE_URL) {
      try { mainDb?.close?.() } catch { /* ignore */ }
    }
    if (createdTmp) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { /* ignore */ }
    }
  }
}

main().catch(err => {
  console.error('❌ QR attendance lockdown test failed:', err)
  process.exit(1)
})
