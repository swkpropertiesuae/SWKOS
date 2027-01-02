import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-livekit-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'
process.env.SWK_ALLOW_LOCAL_TEST_ENDPOINTS = 'true'
delete process.env.LIVEKIT_URL
delete process.env.LIVEKIT_API_KEY
delete process.env.LIVEKIT_API_SECRET

const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { buildApp } = await import('../src/server/app')
const { config } = await import('../src/server/config')
const { db, q } = await import('../src/server/db')
const { createSession } = await import('../src/server/auth')
const { mintLiveKitToken, normalizeLiveKitUrls, verifyLiveKitToken } = await import('../src/server/lib/livekit')

async function main() {
  let app: any
  let mockServer: http.Server | null = null

  try {
    // 1. Unit tests for URL normalization and HS256 JWT token minting/verification
    assert.deepEqual(normalizeLiveKitUrls('https://swk-prod.livekit.cloud/'), {
      wsUrl: 'wss://swk-prod.livekit.cloud',
      httpUrl: 'https://swk-prod.livekit.cloud',
    })
    assert.deepEqual(normalizeLiveKitUrls('calls.swkpropertiesuae.com'), {
      wsUrl: 'wss://calls.swkpropertiesuae.com',
      httpUrl: 'https://calls.swkpropertiesuae.com',
    })
    assert.deepEqual(normalizeLiveKitUrls('ws://127.0.0.1:7880'), {
      wsUrl: 'ws://127.0.0.1:7880',
      httpUrl: 'http://127.0.0.1:7880',
    })

    const testKey = 'APISWKTEST123'
    const testSecret = 'super-secret-livekit-signing-key-32bytes!'
    const jwt = mintLiveKitToken({
      apiKey: testKey,
      apiSecret: testSecret,
      identity: '42',
      name: 'Waseem Khaliq',
      room: 'swk-room-abc123',
      ttlSeconds: 3600,
    })
    const decoded = verifyLiveKitToken(jwt, testSecret)
    assert.ok(decoded, 'minted LiveKit JWT must verify with matching secret')
    assert.equal(decoded!.iss, testKey)
    assert.equal(decoded!.sub, '42')
    assert.equal(decoded!.name, 'Waseem Khaliq')
    assert.equal((decoded!.video as any).roomJoin, true)
    assert.equal((decoded!.video as any).room, 'swk-room-abc123')
    assert.equal((decoded!.video as any).canPublish, true)
    assert.equal((decoded!.video as any).canSubscribe, true)
    assert.equal(verifyLiveKitToken(jwt, 'wrong-secret'), null, 'tampered or wrong secret must fail verification')

    // 2. Boot app and sign in Owner + 2 staff members
    syncSchema()
    await seedReference()
    app = await buildApp()

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native' },
      payload: { email: config.accounts.ownerEmail, password: config.accounts.ownerPassword },
    })
    assert.equal(loginRes.statusCode, 200, loginRes.body)
    const ownerToken = loginRes.json().token as string
    const ownerId = String(loginRes.json().user.id)
    const ownerHeaders = {
      authorization: `Bearer ${ownerToken}`,
      'x-swk-client': 'native',
      'content-type': 'application/json',
    }

    const otherStaff = q.all<{ id: number; name: string }>(
      `SELECT id, name FROM users WHERE id <> ? AND active = 1 AND deleted_at IS NULL AND party_id IS NULL ORDER BY id ASC LIMIT 2`,
      Number(ownerId),
    )
    assert.ok(otherStaff.length >= 2, 'need at least 2 seeded staff users for multi-party call test')
    const staffA = otherStaff[0]!
    const staffB = otherStaff[1]!
    const staffAToken = createSession(staffA.id, '127.0.0.1', 'test-ua').token
    const staffBToken = createSession(staffB.id, '127.0.0.1', 'test-ua').token
    const staffAHeaders = { authorization: `Bearer ${staffAToken}`, 'x-swk-client': 'native', 'content-type': 'application/json' }
    const staffBHeaders = { authorization: `Bearer ${staffBToken}`, 'x-swk-client': 'native', 'content-type': 'application/json' }

    // 3. Before configuration: status must be false & livekit join null
    const statusBefore = await app.inject({ method: 'GET', url: '/api/v1/calls/status', headers: ownerHeaders })
    assert.equal(statusBefore.statusCode, 200)
    assert.equal(statusBefore.json().configured, false)

    const intBefore = await app.inject({ method: 'GET', url: '/api/integrations', headers: ownerHeaders })
    assert.equal(intBefore.statusCode, 200)
    assert.equal(intBefore.json().status.livekit, false)

    // 4. Spin up local mock LiveKit Twirp RoomService/ListRooms endpoint to verify real connection test
    let verifiedAdminCall = false
    mockServer = http.createServer((req, res) => {
      if (req.method === 'POST' && req.url === '/twirp/livekit.RoomService/ListRooms') {
        const auth = String(req.headers.authorization || '')
        const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : ''
        const payload = verifyLiveKitToken(bearer, testSecret)
        if (!payload || payload.iss !== testKey || !(payload.video as any)?.roomList) {
          res.writeHead(401, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ msg: 'unauthorized' }))
          return
        }
        verifiedAdminCall = true
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ rooms: [{ name: 'room-1' }, { name: 'room-2' }] }))
        return
      }
      res.writeHead(404)
      res.end()
    })
    await new Promise<void>(resolve => mockServer!.listen(0, '127.0.0.1', () => resolve()))
    const port = (mockServer.address() as any).port
    const mockWsUrl = `ws://127.0.0.1:${port}`

    // 5. Configure LiveKit via Admin Settings API (secret must be masked when read back)
    const saveRes = await app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: ownerHeaders,
      payload: {
        livekit_url: mockWsUrl,
        livekit_api_key: testKey,
        livekit_api_secret: testSecret,
      },
    })
    assert.equal(saveRes.statusCode, 200, saveRes.body)

    const intAfter = await app.inject({ method: 'GET', url: '/api/integrations', headers: ownerHeaders })
    assert.equal(intAfter.statusCode, 200)
    assert.equal(intAfter.json().status.livekit, true)
    const lkSec = intAfter.json().sections.find((s: any) => s.key === 'livekit')
    assert.ok(lkSec, 'livekit section must exist in integrations catalog')
    assert.equal(lkSec.values.livekit_api_secret, '********', 'livekit_api_secret must be masked in GET /api/integrations')

    const testConnRes = await app.inject({ method: 'POST', url: '/api/integrations/livekit/test', headers: ownerHeaders })
    assert.equal(testConnRes.statusCode, 200, testConnRes.body)
    assert.equal(testConnRes.json().ok, true)
    assert.equal(testConnRes.json().rooms, 2)
    assert.equal(verifiedAdminCall, true, 'LiveKit test must authenticate with signed HS256 JWT against RoomService/ListRooms')

    // 6. Web Inside Chat 1:1 DM Call via threadId -> Callee rings -> Callee accepts -> Same LiveKit room -> Ends + Call Log
    const dmThreadRes = await app.inject({
      method: 'POST',
      url: '/api/chat/threads',
      headers: ownerHeaders,
      payload: { user_ids: [staffA.id] },
    })
    assert.equal(dmThreadRes.statusCode, 200, dmThreadRes.body)
    const dmThreadId = dmThreadRes.json().id as number

    const dmStart = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: ownerHeaders,
      payload: { action: 'start', threadId: dmThreadId, video: true },
    })
    assert.equal(dmStart.statusCode, 200, dmStart.body)
    const dmCall = dmStart.json().call
    const ownerLk = dmStart.json().livekit
    assert.equal(dmCall.status, 'ringing')
    assert.equal(dmCall.calleeId, String(staffA.id))
    assert.equal(ownerLk.url, mockWsUrl)
    const ownerJwt = verifyLiveKitToken(ownerLk.token, testSecret)
    assert.equal(ownerJwt?.sub, ownerId)
    assert.equal((ownerJwt?.video as any)?.room, dmCall.roomId)

    // Callee polls incoming calls
    const ringPoll = await app.inject({ method: 'GET', url: '/api/v1/calls', headers: staffAHeaders })
    assert.equal(ringPoll.statusCode, 200)
    assert.equal(ringPoll.json().call?.id, dmCall.id, 'callee must receive incoming ring')

    // Callee answers and gets token for the exact same LiveKit room
    const answerRes = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: staffAHeaders,
      payload: { action: 'accept', callId: dmCall.id },
    })
    assert.equal(answerRes.statusCode, 200, answerRes.body)
    assert.equal(answerRes.json().call.status, 'accepted')
    const calleeJwt = verifyLiveKitToken(answerRes.json().livekit.token, testSecret)
    assert.equal(calleeJwt?.sub, String(staffA.id))
    assert.equal((calleeJwt?.video as any)?.room, dmCall.roomId, 'callee must join the same LiveKit room as caller')

    // GET /api/v1/calls?id=... also returns valid livekit token (used by mobile-native CallScreen)
    const pollById = await app.inject({ method: 'GET', url: `/api/v1/calls?id=${encodeURIComponent(dmCall.id)}`, headers: ownerHeaders })
    assert.equal(pollById.statusCode, 200)
    assert.equal(pollById.json().livekit.url, mockWsUrl)
    assert.ok(verifyLiveKitToken(pollById.json().livekit.token, testSecret))

    // End DM call -> logs call summary into Inside thread
    const endDm = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: staffAHeaders,
      payload: { action: 'end', callId: dmCall.id },
    })
    assert.equal(endDm.statusCode, 200)
    assert.equal(endDm.json().call.status, 'ended')

    const msgsRes = await app.inject({ method: 'GET', url: `/api/chat/threads/${dmThreadId}/messages`, headers: ownerHeaders })
    assert.equal(msgsRes.statusCode, 200)
    assert.ok(
      msgsRes.json().messages.some((m: any) => m.kind === 'system' && String(m.body).includes('Video call')),
      'ended call must record a system call summary in the Inside thread',
    )

    // 7. Group Call Lifecycle: partial decline & partial leave must NOT kill the call for remaining participants
    const grpStart = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: ownerHeaders,
      payload: { action: 'start', channel: 'general', userIds: [String(staffA.id), String(staffB.id)], video: false },
    })
    assert.equal(grpStart.statusCode, 200, grpStart.body)
    const grpId = grpStart.json().call.id as string

    // Verify GET /api/v1/chat returns flat activeCall shape expected by mobile-native Thread screen
    const chatRes = await app.inject({ method: 'GET', url: '/api/v1/chat?channel=general', headers: ownerHeaders })
    assert.equal(chatRes.statusCode, 200)
    assert.equal(chatRes.json().activeCall?.id, grpId)
    assert.deepEqual(chatRes.json().activeCall?.joined, [ownerId], 'activeCall.joined must be flat string[] matching mobile-native')

    // StaffA declines -> call stays active for Owner and StaffB
    const decA = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: staffAHeaders,
      payload: { action: 'decline', callId: grpId },
    })
    assert.equal(decA.statusCode, 200)
    assert.equal(decA.json().call.status, 'ringing', 'single participant decline must not end group call')
    assert.ok(decA.json().call.group.declined.includes(String(staffA.id)))

    // StaffB joins -> status accepted, 2 joined
    const accB = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: staffBHeaders,
      payload: { action: 'accept', callId: grpId },
    })
    assert.equal(accB.statusCode, 200)
    assert.equal(accB.json().call.status, 'accepted')
    assert.equal(accB.json().call.group.joined.length, 2)

    // StaffB leaves -> Owner still in call so call stays accepted
    const leaveB = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: staffBHeaders,
      payload: { action: 'end', callId: grpId },
    })
    assert.equal(leaveB.statusCode, 200)
    assert.equal(leaveB.json().call.status, 'accepted', 'group call must stay active while others remain joined')
    assert.deepEqual(leaveB.json().call.group.joined, [ownerId])

    // Last participant (Owner) leaves -> group call finally ends
    const leaveOwner = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: ownerHeaders,
      payload: { action: 'end', callId: grpId },
    })
    assert.equal(leaveOwner.statusCode, 200)
    assert.equal(leaveOwner.json().call.status, 'ended', 'group call must end once last participant leaves')

    // 8. One person, two devices (SWK Inside and SWK OS, or the website). Both ring, one answers: LiveKit knows people by user id,
    //    so the other one must not join, or it throws the answering device out of the call.
    const staffA2Headers = { ...staffAHeaders, authorization: `Bearer ${createSession(staffA.id, '127.0.0.1', 'second device').token}` }
    const callAct = async (headers: Record<string, string>, payload: Record<string, unknown>) => (await app.inject({ method: 'POST', url: '/api/v1/calls', headers, payload })).json()
    const callOf = async (headers: Record<string, string>, id: string) => (await app.inject({ method: 'GET', url: `/api/v1/calls?id=${id}`, headers })).json()
    const two = (await callAct(ownerHeaders, { action: 'start', calleeId: String(staffA.id) })).call.id as string
    assert.equal((await callOf(staffA2Headers, two)).call.status, 'ringing', 'the second device rings too')
    assert.ok((await callAct(staffAHeaders, { action: 'accept', callId: two })).livekit.token)
    const second = await callOf(staffA2Headers, two)
    assert.deepEqual([second.call.status, second.livekit], ['ended', null], 'answered on the first device: the second closes its call screen and gets no room token')
    for (const action of ['end', 'decline', 'timeout']) await callAct(staffA2Headers, { action, callId: two })
    for (const headers of [staffAHeaders, ownerHeaders]) {
      const live = await callOf(headers, two)
      assert.equal(live.call.status, 'accepted', 'hanging up on the second device does not end the call of the first')
      assert.ok(live.livekit.token)
    }
    assert.ok((await callAct(staffA2Headers, { action: 'accept', callId: two })).livekit.token, 'the call can move to the second device')
    assert.equal((await callOf(staffAHeaders, two)).call.status, 'ended', 'and then the first one leaves')
    assert.equal((await callAct(staffA2Headers, { action: 'end', callId: two })).call.status, 'ended')
    assert.equal((await callOf(ownerHeaders, two)).call.status, 'ended', 'the device in the call ends it for both people')

    const team = (await callAct(ownerHeaders, { action: 'start', userIds: [String(staffA.id), String(staffB.id)] })).call.id as string
    await callAct(staffAHeaders, { action: 'accept', callId: team })
    assert.equal((await callOf(staffA2Headers, team)).call.status, 'ended', 'the same in a group call')
    await callAct(staffA2Headers, { action: 'end', callId: team })
    assert.ok((await callOf(ownerHeaders, team)).call.group.joined.includes(String(staffA.id)))
    await callAct(staffAHeaders, { action: 'end', callId: team })
    assert.equal((await callOf(staffA2Headers, team)).call.status, 'accepted', 'after leaving, the person can join again from any device')
    await callAct(ownerHeaders, { action: 'end', callId: team })

    console.log('✅ LiveKit JWT, Admin Integration Test, 1:1 & Group Calling Lifecycle tests PASSED!')
  } finally {
    if (mockServer) await new Promise<void>(resolve => mockServer!.close(() => resolve()))
    if (app) await app.close()
    try { db.close() } catch { /* ignore */ }
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

await main()
