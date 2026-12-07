import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-mobile-v1-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'

const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { buildApp } = await import('../src/server/app')
const { config } = await import('../src/server/config')
const { db } = await import('../src/server/db')

async function main() {
  let app: any
  try {
    syncSchema()
    await seedReference()
    app = await buildApp()

    // 1. Native Owner Login (Bearer token)
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native' },
      payload: { email: config.accounts.ownerEmail, password: config.accounts.ownerPassword },
    })
    assert.equal(loginRes.statusCode, 200, `login failed: ${loginRes.body}`)
    const loginJson = loginRes.json() as any
    assert.ok(loginJson.token && loginJson.token.length > 20, 'login must return session token')
    assert.equal(loginJson.user.isOwner, true)
    assert.equal(loginJson.user.role, 'OWNER')

    const authHeaders = {
      authorization: `Bearer ${loginJson.token}`,
      'x-swk-client': 'native',
      'content-type': 'application/json',
    }

    // 2. /auth/me
    const meRes = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: authHeaders })
    assert.equal(meRes.statusCode, 200)
    assert.equal(meRes.json().authenticated, true)

    // 3. /dashboard/overview
    const dashRes = await app.inject({ method: 'GET', url: '/api/v1/dashboard/overview', headers: authHeaders })
    assert.equal(dashRes.statusCode, 200, dashRes.body)
    const dash = dashRes.json() as any
    assert.equal(dash.stageCounts.length, 12, 'must return all 12 real estate stages')
    assert.equal(dash.stageCounts[0].code, '01_inventory')

    // 4. Create Lead -> List Leads
    const leadCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/crm/leads',
      headers: authHeaders,
      payload: { contactName: 'Rashid Al Maktoum Test', contactPhone: '+971501112233', sourceChannel: 'Property Finder', propertyPriceAed: 3500000 },
    })
    assert.equal(leadCreate.statusCode, 200, leadCreate.body)
    assert.match(leadCreate.json().lead.reference_code, /^SWK-/)
    const leadsRes = await app.inject({ method: 'GET', url: '/api/v1/crm/leads', headers: authHeaders })
    assert.equal(leadsRes.statusCode, 200)
    assert.ok(leadsRes.json().leads.length >= 1)

    // 5. Create Task -> Toggle Done
    const taskCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: authHeaders,
      payload: { title: 'Confirm Form F cheque', priority: 'High' },
    })
    assert.equal(taskCreate.statusCode, 200, taskCreate.body)
    const tid = taskCreate.json().task.id
    const taskPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${tid}`,
      headers: authHeaders,
      payload: { status: 'Done' },
    })
    assert.equal(taskPatch.statusCode, 200)
    assert.equal(taskPatch.json().task.status, 'Done')

    // 6. Inside Chat + Summary + Calls + Office Notes + Attendance QR + Field GPS + UI Config + Letterhead
    const chatPost = await app.inject({
      method: 'POST',
      url: '/api/v1/chat',
      headers: authHeaders,
      payload: { channel: 'general', body: 'Al Saqr Tower morning standup at 10:00' },
    })
    assert.equal(chatPost.statusCode, 200, chatPost.body)
    const chatSum = await app.inject({ method: 'GET', url: '/api/v1/chat?summary=1', headers: authHeaders })
    assert.equal(chatSum.statusCode, 200)
    assert.ok(chatSum.json().channels.general)

    const callStart = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: authHeaders,
      payload: { action: 'start', channel: 'general', video: false },
    })
    assert.equal(callStart.statusCode, 200)
    assert.equal(callStart.json().call.status, 'ringing')

    const qrRes = await app.inject({ method: 'GET', url: '/api/v1/attendance/qr-terminal', headers: authHeaders })
    assert.equal(qrRes.statusCode, 200)
    assert.ok(String(qrRes.json().staffBadgeQrDataUrl).startsWith('data:image/png;base64,'))

    const attPost = await app.inject({
      method: 'POST',
      url: '/api/v1/attendance/checkin',
      headers: authHeaders,
      payload: { eventKind: 'CHECK_IN', wifiSsid: 'SWK_Properties' },
    })
    assert.equal(attPost.statusCode, 200)

    const gpsStart = await app.inject({
      method: 'POST',
      url: '/api/v1/field-gps',
      headers: authHeaders,
      payload: { action: 'start', purpose: 'Property Viewing', destinationLabel: 'Downtown Dubai', lat: 25.1972, lng: 55.2744 },
    })
    assert.equal(gpsStart.statusCode, 200)

    const uiRes = await app.inject({ method: 'GET', url: '/api/v1/office/ui-config', headers: authHeaders })
    assert.equal(uiRes.statusCode, 200)
    assert.equal(uiRes.json().config.heroBgColor, '#061428')

    const lhRes = await app.inject({ method: 'GET', url: '/api/v1/office/letterhead', headers: authHeaders })
    assert.equal(lhRes.statusCode, 200)
    assert.match(lhRes.json().letterhead.licence, /51517/)

    // 7. RBAC Zero-Leak: Restricted advisor cannot approve items or read another user's private DM
    const advisorLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native' },
      payload: { email: 'umar@swk.rent', password: config.accounts.bdmPassword },
    })
    assert.equal(advisorLogin.statusCode, 200, advisorLogin.body)
    const advHeaders = {
      authorization: `Bearer ${advisorLogin.json().token}`,
      'x-swk-client': 'native',
      'content-type': 'application/json',
    }
    const advApprove = await app.inject({
      method: 'POST',
      url: '/api/v1/approvals/exp:1/decide',
      headers: advHeaders,
      payload: { decision: 'APPROVE' },
    })
    assert.equal(advApprove.statusCode, 403, 'restricted advisor must be blocked from approving')
    const advDm = await app.inject({
      method: 'GET',
      url: '/api/v1/chat?channel=dm:1:2',
      headers: advHeaders,
    })
    assert.equal(advDm.statusCode, 403, 'advisor must be blocked from reading non-participant DM')

    // 8. Logout invalidates token
    const logoutRes = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: authHeaders })
    assert.equal(logoutRes.statusCode, 200)
    const afterLogout = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: authHeaders })
    assert.equal(afterLogout.statusCode, 401, 'token must be rejected after logout')

    console.log('✅ ALL MOBILE-NATIVE /api/v1/* & RBAC ZERO-LEAK TESTS PASSED!')
  } finally {
    if (app) try { await app.close() } catch {}
    try { db.close() } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
