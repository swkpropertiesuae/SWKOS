// SWK Inside on Android: the phone's own live connection and FCM pushes work together without losing or doubling an
// alert, and the native call ring starts and stops with the call.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-inside-live-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'
process.env.SWK_ALLOW_LOCAL_TEST_ENDPOINTS = 'true'
process.env.SWK_LIVE_ACK_WAIT_MS = '400'

const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { buildApp } = await import('../src/server/app')
const { config } = await import('../src/server/config')
const { db, q } = await import('../src/server/db')
const { createSession } = await import('../src/server/auth')
const push = await import('../src/server/integrations/push')

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Sent = { token: string; message: Record<string, any>; tag: string }

async function main() {
  let app: any
  const sent: Sent[] = []
  const streams: AbortController[] = []
  try {
    syncSchema()
    await seedReference()
    app = await buildApp()
    const base = await app.listen({ port: 0, host: '127.0.0.1' })

    push.setPushTransportForTests({
      sendFcm: async (sub, message, payload) => {
        sent.push({ token: sub.endpoint_or_token, message, tag: payload.tag })
      },
    })

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native' },
      payload: { email: config.accounts.ownerEmail, password: config.accounts.ownerPassword },
    })
    assert.equal(login.statusCode, 200, login.body)
    const ownerId = Number(login.json().user.id)
    const ownerHeaders = { authorization: `Bearer ${login.json().token}`, 'x-swk-client': 'native', 'content-type': 'application/json' }
    const staff = q.all<{ id: number }>(
      `SELECT id FROM users WHERE id <> ? AND active = 1 AND deleted_at IS NULL AND party_id IS NULL ORDER BY id ASC LIMIT 2`,
      ownerId,
    )
    assert.ok(staff.length >= 2, 'need two staff users')
    const a = staff[0]!.id
    const b = staff[1]!.id
    const aToken = createSession(a, '127.0.0.1', 'test-ua').token
    const bToken = createSession(b, '127.0.0.1', 'test-ua').token
    const aHeaders = { authorization: `Bearer ${aToken}`, 'x-swk-client': 'native', 'content-type': 'application/json' }
    const bHeaders = { authorization: `Bearer ${bToken}`, 'x-swk-client': 'native', 'content-type': 'application/json' }

    // Each phone registers its FCM token.
    const aFcm = 'fcm-token-alpha-' + 'x'.repeat(40)
    const bFcm = 'fcm-token-bravo-' + 'y'.repeat(40)
    for (const [h, token] of [[aHeaders, aFcm], [bHeaders, bFcm]] as const) {
      const r = await app.inject({ method: 'POST', url: '/api/push/subscribe', headers: h, payload: { channel: 'fcm', token } })
      assert.equal(r.statusCode, 200, r.body)
    }

    const dm = await app.inject({ method: 'POST', url: '/api/chat/threads', headers: ownerHeaders, payload: { user_ids: [a] } })
    assert.equal(dm.statusCode, 200, dm.body)
    const tid = dm.json().id as number
    const say = async (body: string) => {
      const r = await app.inject({ method: 'POST', url: `/api/chat/threads/${tid}/messages`, headers: ownerHeaders, payload: { body } })
      assert.equal(r.statusCode, 200, r.body)
      return r.json().id as number
    }
    const chatPushesTo = (token: string) => sent.filter((s) => s.token === token && s.tag === `swk-chat-${tid}`)

    // 1. No live connection: the push goes out at once.
    await say('first')
    await sleep(100)
    assert.equal(chatPushesTo(aFcm).length, 1, 'without a live connection the phone gets the push')

    // 2. The phone's background connection is open (it names its push token).
    const openStream = async (headers: Record<string, string>, token: string) => {
      const ac = new AbortController()
      streams.push(ac)
      const res = await fetch(`${base}/api/inside/stream`, {
        headers: { ...headers, 'x-swk-live-service': '1', 'x-swk-live-push-token': token },
        signal: ac.signal,
      })
      assert.equal(res.status, 200)
      const reader = res.body!.getReader()
      let text = ''
      const events: any[] = []
      void (async () => {
        try {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            text += Buffer.from(value).toString('utf8')
            let i: number
            while ((i = text.indexOf('\n\n')) >= 0) {
              const block = text.slice(0, i)
              text = text.slice(i + 2)
              const ev = /^event: (.*)$/m.exec(block)?.[1]
              const data = /^data: (.*)$/m.exec(block)?.[1]
              if (ev && data) events.push({ event: ev, data: JSON.parse(data) })
            }
          }
        } catch {
          /* aborted */
        }
      })()
      for (let i = 0; i < 50 && !events.some((e) => e.event === 'ready'); i++) await sleep(20)
      assert.ok(events.some((e) => e.event === 'ready'), 'stream must say ready')
      return { ac, events }
    }
    const aStream = await openStream(aHeaders, aFcm)
    assert.equal(push.isDeliveredByLiveService(aFcm), true)

    // 2a. The phone confirms it showed the message: no duplicate push.
    sent.length = 0
    const m2 = await say('second')
    for (let i = 0; i < 50 && !aStream.events.some((e) => e.event === 'chat' && e.data?.message?.id === m2); i++) await sleep(10)
    assert.ok(aStream.events.some((e) => e.event === 'chat' && e.data?.message?.id === m2), 'live connection carries the message')
    const ack = await app.inject({ method: 'POST', url: '/api/inside/live-ack', headers: aHeaders, payload: { token: aFcm, keys: [`chat:${m2}`] } })
    assert.equal(ack.statusCode, 200, ack.body)
    await sleep(700)
    assert.equal(chatPushesTo(aFcm).length, 0, 'a confirmed message must not be pushed again')

    // 2b. No confirmation (connection stalled): the push still goes out after the short wait.
    sent.length = 0
    await say('third')
    await sleep(100)
    assert.equal(chatPushesTo(aFcm).length, 0, 'the push waits for the confirmation first')
    await sleep(700)
    assert.equal(chatPushesTo(aFcm).length, 1, 'an unconfirmed message is pushed anyway')

    // 2c. A confirmation for an older message does not cover a new one.
    sent.length = 0
    await say('fourth')
    await sleep(700)
    assert.equal(chatPushesTo(aFcm).length, 1, 'each message needs its own confirmation')

    // 2d. Someone else cannot confirm on this phone's behalf.
    sent.length = 0
    const m5 = await say('fifth')
    const forged = await app.inject({ method: 'POST', url: '/api/inside/live-ack', headers: bHeaders, payload: { token: aFcm, keys: [`chat:${m5}`] } })
    assert.equal(forged.statusCode, 200)
    await sleep(700)
    assert.equal(chatPushesTo(aFcm).length, 1, "another user's confirmation must be ignored")

    // 2e. Alerts confirmed by the phone are not pushed twice either.
    sent.length = 0
    const { notify } = await import('../src/server/notify')
    notify(a, 'Lead assigned', 'Marina 2BR', '/inside/leads', 'info')
    await sleep(50)
    const alert = aStream.events.filter((e) => e.event === 'notify').pop()
    assert.ok(alert?.data?.id, 'live connection carries the alert')
    await app.inject({ method: 'POST', url: '/api/inside/live-ack', headers: aHeaders, payload: { token: aFcm, keys: [`ops:${alert.data.id}`] } })
    await sleep(700)
    assert.equal(sent.filter((s) => s.token === aFcm && s.tag === `swk-ops-${alert.data.id}`).length, 0, 'confirmed alert is not pushed')

    // 3. Connection closed: pushes go straight out again.
    aStream.ac.abort()
    for (let i = 0; i < 50 && push.isDeliveredByLiveService(aFcm); i++) await sleep(20)
    assert.equal(push.isDeliveredByLiveService(aFcm), false, 'closing the stream ends live delivery')
    sent.length = 0
    await say('sixth')
    await sleep(100)
    assert.equal(chatPushesTo(aFcm).length, 1)

    // 4. Native call ring: register a call token and check the server says it can ring this phone.
    const reg = await app.inject({ method: 'POST', url: '/api/v1/calls/voip-token', headers: aHeaders, payload: { token: aFcm, type: 'fcm', platform: 'android' } })
    assert.equal(reg.statusCode, 200, reg.body)
    assert.equal(reg.json().ring, true, 'with FCM set up the phone is rung natively')
    const apnsLike = 'a'.repeat(64)
    const regB = await app.inject({ method: 'POST', url: '/api/v1/calls/voip-token', headers: bHeaders, payload: { token: apnsLike, platform: 'ios' } })
    assert.equal(regB.json().ring, false, 'an old iPhone token is never used for the native ring')

    sent.length = 0
    const start = await app.inject({ method: 'POST', url: '/api/v1/calls', headers: ownerHeaders, payload: { action: 'start', threadId: tid, video: false } })
    assert.equal(start.statusCode, 200, start.body)
    const callId = start.json().call.id as string
    await sleep(100)
    const ring = sent.find((s) => s.token === aFcm && s.message?.message?.data?.messageType === 'incomingCall')
    assert.ok(ring, 'callee phone gets the native incomingCall ring')
    const ev = JSON.parse(ring!.message.message.data.incomingCall)
    assert.equal(ev.serverCallId, callId)
    assert.equal(ev.hasVideo, false)
    assert.equal(ring!.message.message.android.priority, 'HIGH')
    assert.ok(!ring!.message.message.notification, 'the ring is data-only so the app shows its own call screen')

    sent.length = 0
    const end = await app.inject({ method: 'POST', url: '/api/v1/calls', headers: ownerHeaders, payload: { action: 'cancel', callId } })
    assert.equal(end.statusCode, 200, end.body)
    await sleep(100)
    const stop = sent.find((s) => s.token === aFcm && s.message?.message?.data?.messageType === 'callEnded')
    assert.ok(stop, 'the ring stops on the callee phone when the caller hangs up')
    assert.equal(JSON.parse(stop!.message.message.data.callEnded).serverCallId, callId)
    const finalStatus = end.json().call.status as string

    // 5. A late tap on a stale call notification cannot bring the call back.
    const late = await app.inject({ method: 'POST', url: '/api/v1/calls', headers: aHeaders, payload: { action: 'accept', callId } })
    assert.equal(late.statusCode, 200, late.body)
    assert.equal(late.json().call.status, finalStatus, 'a finished call stays finished')
    assert.equal(late.json().livekit, null)

    console.log('✅ Inside live delivery: confirmations, fallback pushes, native call ring and finished-call guard PASSED')
  } finally {
    for (const s of streams) s.abort()
    push.setPushTransportForTests(null)
    if (app) await app.close()
    try {
      db.close()
    } catch {
      /* ignore */
    }
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

await main()
