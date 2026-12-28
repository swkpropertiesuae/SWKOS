import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { proof } from './_checkin'

const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-bw-parity-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-betterway-parity-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword, signRoleGrant } = await import('../src/server/auth')
  const { liveBus, liveScope } = await import('../src/server/notify')
  const { buildApp } = await import('../src/server/app')

  syncSchema()
  await seedReference()

  const pw = 'SwkParityTest-2026!'
  const setPw = (email: string) => {
    const uid = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email.toLowerCase())!
    assert.ok(uid, `Missing seeded user ${email}`)
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), uid)
    return uid
  }

  const adminId = setPw('admin@swk.properties')
  const ownerId = setPw('shabib@swk.properties')
  const agentId = setPw('saifullah@swk.properties')
  const staff2Id = setPw('talha@swk.properties')

  // Ensure an Office Admin user exists with a valid signed role grant so we verify Office Admin LiveKit access
  let officeAdminEmail = 'officeadmin@swk.properties'
  let officeAdminId = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, officeAdminEmail)
  if (!officeAdminId) {
    const roleId = q.val<number>(`SELECT id FROM roles WHERE lower(name) = 'office admin'`)!
    assert.ok(roleId, 'Office Admin role must exist')
    const ts = new Date().toISOString()
    officeAdminId = q.insert(
      `INSERT INTO users (email, name, password_hash, role_id, active, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 0, ?, ?)`,
      officeAdminEmail,
      'SWK Office Admin',
      hashPassword(pw),
      roleId,
      ts,
      ts,
    )
    const sig = signRoleGrant(officeAdminId, officeAdminEmail, 'Office Admin')
    q.run(`UPDATE users SET role_grant_sig = ? WHERE id = ?`, sig, officeAdminId)
  } else {
    setPw(officeAdminEmail)
  }

  const app = await buildApp()
  let ipSeq = 80

  const loginWeb = async (email: string) => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: `127.0.18.${ipSeq++}`,
      headers: { 'content-type': 'application/json', 'x-swk-client': 'web' },
      payload: { email, password: pw },
    })
    assert.equal(r.statusCode, 200, `Web login failed for ${email}: ${r.body}`)
    return 'swk_sid=' + r.cookies.find((c: any) => c.name === 'swk_sid')!.value
  }

  const loginMobile = async (email: string) => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: `127.0.19.${ipSeq++}`,
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native', 'x-swk-build': '48' },
      payload: { email, password: pw, device_id: `test-phone-of-${email.split('@')[0]}` },
    })
    assert.equal(r.statusCode, 200, `Mobile login failed for ${email}: ${r.body}`)
    return r.json().token as string
  }

  try {
    const cookieAdmin = await loginWeb('admin@swk.properties')
    const cookieAgent = await loginWeb('saifullah@swk.properties')
    const cookieOfficeAdmin = await loginWeb(officeAdminEmail)
    const tokAgent = await loginMobile('saifullah@swk.properties')
    const tokOwner = await loginMobile('shabib@swk.properties')
    const tokStaff2 = await loginMobile('talha@swk.properties')

    const photoTask = async () => (await app.inject({ method: 'GET', url: '/api/public/reception-qr/photo-task' })).json()

    // 1. The Admin chooses the office Wi-Fi
    const lockRes = await app.inject({
      method: 'POST',
      url: '/api/swk-ops/attendance-setup',
      headers: { cookie: cookieAdmin, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: { lock_current_ip: true, office_wifi_ssid: 'XAVIER BUSINESS' },
    })
    assert.equal(lockRes.statusCode, 200, `Lock Wi-Fi failed: ${lockRes.body}`)

    // 2. Web office Wi-Fi check-in on the person's first phone: photo and place, no approval
    const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const jwk = kp.publicKey.export({ format: 'jwk' }) as any
    const ch = (await app.inject({ method: 'GET', url: '/api/public/reception-qr/challenge' })).json().challenge
    const sig = crypto.sign('sha256', Buffer.from(`${ch}.WIFI_CHECKIN`), { key: kp.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')

    const webWifiRes = await app.inject({
      method: 'POST',
      url: '/api/attendance/wifi-checkin',
      headers: { cookie: cookieAgent, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: {
        challenge: ch,
        device_pub: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
        device_sig: sig,
        device_name: 'Pixel 9 Pro',
        ...(await proof(photoTask)),
      },
    })
    assert.equal(webWifiRes.statusCode, 200, `Web Wi-Fi check-in must succeed 200 without approval: ${webWifiRes.body}`)
    assert.equal(webWifiRes.json().verified, true)
    assert.equal(webWifiRes.json().verification_summary.capture_source, 'office_wifi')

    // 3. Mobile Build 48 GET + POST /api/v1/attendance/checkin (action: 'wifi_checkin') from a phone that is far away: it waits
    const mobGet = await app.inject({
      method: 'GET',
      url: '/api/v1/attendance/checkin',
      headers: { authorization: `Bearer ${tokStaff2}`, 'x-swk-client': 'native' },
    })
    assert.equal(mobGet.statusCode, 200, `Mobile GET attendance/checkin failed: ${mobGet.body}`)
    const mobGetJson = mobGet.json()
    assert.equal(mobGetJson.officeWifiSsid, 'XAVIER BUSINESS')
    assert.equal(mobGetJson.onOfficeWifiIp, true)

    const mobWifiPost = await app.inject({
      method: 'POST',
      url: '/api/v1/attendance/checkin',
      headers: { authorization: `Bearer ${tokStaff2}`, 'x-swk-client': 'native', 'content-type': 'application/json' },
      payload: {
        action: 'wifi_checkin',
        wifiSsid: 'XAVIER BUSINESS',
        localIp: '192.168.0.44',
        ...(await proof(photoTask)),
        // On the office Wi-Fi by remote access, but the phone is 20 km away
        gps_lat: 25.1000,
        gps_lng: 55.1000,
      },
    })
    assert.equal(mobWifiPost.statusCode, 200, `Mobile Wi-Fi check-in from far away: ${mobWifiPost.body}`)
    assert.equal(mobWifiPost.json().ok, true)
    assert.equal(mobWifiPost.json().waiting, true, 'a phone far from the office waits for the Manager')
    assert.ok(mobWifiPost.json().dubaiTimeStr)

    // 4. Mobile Expo Push Token registration + cross-user handover + deactivation in push_subscriptions
    const sharedExpoToken = 'ExponentPushToken[SWKTestDeviceToken123456]'
    const regA = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/device-token',
      headers: { authorization: `Bearer ${tokAgent}`, 'x-swk-client': 'native', 'content-type': 'application/json' },
      payload: { action: 'register', token: sharedExpoToken, platform: 'android', deviceName: 'Galaxy S25' },
    })
    assert.equal(regA.statusCode, 200, `Expo push register A failed: ${regA.body}`)
    const rowA = q.get<any>(`SELECT user_id, channel, active FROM push_subscriptions WHERE endpoint_or_token = ?`, sharedExpoToken)
    assert.equal(rowA?.user_id, agentId)
    assert.equal(rowA?.channel, 'expo')
    assert.equal(rowA?.active, 1)

    // Handover to User B (owner) on the same phone -> token moves cleanly to owner
    const regB = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/device-token',
      headers: { authorization: `Bearer ${tokOwner}`, 'x-swk-client': 'native', 'content-type': 'application/json' },
      payload: { action: 'register', token: sharedExpoToken, platform: 'android', deviceName: 'Galaxy S25' },
    })
    assert.equal(regB.statusCode, 200)
    const rowB = q.get<any>(`SELECT user_id, channel, active FROM push_subscriptions WHERE endpoint_or_token = ?`, sharedExpoToken)
    assert.equal(rowB?.user_id, ownerId, 'Expo token must hand over to the newly signed-in user')
    assert.equal(rowB?.active, 1)

    // 5. POST /api/v1/chat emits liveBus SSE event for real-time Web & Mobile delivery
    const seenLive: Array<{ uid: number; ev: any }> = []
    const ownerChatEvent = `chat:${liveScope()}:${ownerId}`
    const onOwnerChat = (ev: any) => seenLive.push({ uid: ownerId, ev })
    liveBus.on(ownerChatEvent, onOwnerChat)
    try {
      const dmChan = `dm:${[String(agentId), String(ownerId)].sort().join(':')}`
      const chatRes = await app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: { authorization: `Bearer ${tokAgent}`, 'x-swk-client': 'native', 'content-type': 'application/json' },
        payload: { channel: dmChan, body: 'Live parity check from SWK Mobile!' },
      })
      assert.equal(chatRes.statusCode, 200, `POST /api/v1/chat failed: ${chatRes.body}`)
      assert.ok(
        seenLive.some((x) => x.uid === ownerId && x.ev?.type === 'message' && x.ev?.message?.body === 'Live parity check from SWK Mobile!'),
        'POST /api/v1/chat MUST emit real-time liveBus message event to recipient',
      )
    } finally {
      liveBus.off(ownerChatEvent, onOwnerChat)
    }

    // Deactivate token on sign-out
    const delTok = await app.inject({
      method: 'DELETE',
      url: '/api/v1/notifications/device-token',
      headers: { authorization: `Bearer ${tokOwner}`, 'x-swk-client': 'native', 'content-type': 'application/json' },
      payload: { token: sharedExpoToken },
    })
    assert.equal(delTok.statusCode, 200)
    assert.equal(q.val<number>(`SELECT active FROM push_subscriptions WHERE endpoint_or_token = ?`, sharedExpoToken), 0)

    // 6. LiveKit Settings RBAC: Office Admin CAN read & write, regular staff CANNOT (403)
    const lkForbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/settings/livekit',
      headers: { cookie: cookieAgent, 'x-swk-client': 'web' },
    })
    assert.equal(lkForbidden.statusCode, 403, 'Regular staff must be forbidden from LiveKit settings')

    const lkOfficeGet = await app.inject({
      method: 'GET',
      url: '/api/v1/settings/livekit',
      headers: { cookie: cookieOfficeAdmin, 'x-swk-client': 'web' },
    })
    assert.equal(lkOfficeGet.statusCode, 200, `Office Admin must be able to read LiveKit settings: ${lkOfficeGet.body}`)
    assert.equal(lkOfficeGet.json().canEdit, true)

    const lkOfficePatch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings/livekit',
      headers: { cookie: cookieOfficeAdmin, 'x-swk-client': 'web', 'content-type': 'application/json' },
      payload: {
        url: 'wss://swk-test.livekit.cloud',
        apiKey: 'APIswkTestKey99999',
        apiSecret: 'super-secret-value-never-echoed',
      },
    })
    assert.equal(lkOfficePatch.statusCode, 200, `Office Admin must be able to save LiveKit settings: ${lkOfficePatch.body}`)
    assert.equal(lkOfficePatch.json().configured, true)
    assert.ok(!lkOfficePatch.body.includes('super-secret-value-never-echoed'), 'LiveKit API secret must NEVER be echoed in response')

    // 7. Mobile Update Status endpoint: knows outdated builds, asks nobody to update & NEVER exposes github.com URLs
    const { setPublishedBuildsForTests } = await import('../src/server/routes/app-download')
    setPublishedBuildsForTests({ os: 48, inside: null })
    const updOld = await app.inject({
      method: 'GET',
      url: '/api/v1/mobile/update-status',
      headers: { authorization: `Bearer ${tokAgent}`, 'x-swk-client': 'native', 'x-swk-build': '45' },
    })
    assert.equal(updOld.statusCode, 200)
    const updOldJson = updOld.json()
    assert.equal(updOldJson.latestBuild, 48)
    assert.equal(updOldJson.myBuild, 45)
    assert.equal(updOldJson.needsUpdate, false, 'nobody is asked to update')
    assert.match(updOldJson.downloadUrl, /\/get-app$/)
    assert.ok(!JSON.stringify(updOldJson).toLowerCase().includes('github'), 'Update status must NEVER contain GitHub links')

    const updCur = await app.inject({
      method: 'GET',
      url: '/api/v1/mobile/update-status',
      headers: { authorization: `Bearer ${tokAgent}`, 'x-swk-client': 'native', 'x-swk-app-build': '48' },
    })
    assert.equal(updCur.statusCode, 200)
    assert.equal(updCur.json().needsUpdate, false)

    // 8. Brand Isolation Guard across all new/updated SWK parity files
    const checkFiles = [
      'src/web/components/QuickInsideHomeWidget.tsx',
      'src/web/components/MobileAppHomeCard.tsx',
      'src/web/components/ReceptionDuplexPoster.tsx',
      'src/web/pages/PublicAppDownloadPage.tsx',
      'mobile-native/src/components/quick-inside-home.tsx',
      'mobile-native/src/components/app-update-banner.tsx',
      'mobile-native/src/app/(app)/check-in.tsx',
      'mobile-native/src/lib/geofence.ts',
      'mobile-native/src/lib/calls/media.native.ts',
    ]
    for (const rel of checkFiles) {
      const txt = fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
      assert.ok(!/betterwaymortgages|Betterway_Mortgage|Oud Metha|com\.betterway/i.test(txt), `Brand bleed detected in ${rel}!`)
      assert.ok(!/github\.com/i.test(txt), `GitHub URL leaked in ${rel}!`)
    }

    console.log('✅ Betterway OS Full Parity Suite (Zero-Approval Wi-Fi Check-In, Expo Push + Handover, Live Chat SSE, Office Admin LiveKit, Update Banner & Brand Isolation) PASSED!')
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

main().catch((err) => {
  console.error('❌ Betterway parity test failed:', err)
  process.exit(1)
})
