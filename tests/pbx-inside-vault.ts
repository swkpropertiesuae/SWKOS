import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

// Isolated temp DATA_DIR & local test endpoints BEFORE importing server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-pbx-vault-'))
process.env.DATA_DIR = tmpDir
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = ''
  process.env.REQUIRE_DATABASE_URL = 'false'
}
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.OFFPLAN_LAUNCHES = 'false'
process.env.NODE_ENV = 'test'
process.env.SWK_ALLOW_LOCAL_TEST_ENDPOINTS = 'true'

const TEST_API_KEY = 'pbx_test_key_990011'
const TEST_API_SECRET = 'pbx_test_secret_super_secure_887766'

function encodeRfc1738(str: string): string {
  return encodeURIComponent(str)
    .replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, '+')
}

function expectedAuthHeader(methodPath: string, params: Record<string, string>): string {
  const qs = Object.keys(params)
    .sort()
    .map(k => `${encodeRfc1738(k)}=${encodeRfc1738(params[k]!)}`)
    .join('&')
  const md5Hex = crypto.createHash('md5').update(qs, 'utf8').digest('hex')
  const hmacHex = crypto.createHmac('sha1', TEST_API_SECRET).update(`${methodPath}${qs}${md5Hex}`, 'utf8').digest('hex')
  return `${TEST_API_KEY}:${Buffer.from(hmacHex, 'utf8').toString('base64')}`
}

function signWebhook(signStr: string): string {
  const hmacHex = crypto.createHmac('sha1', TEST_API_SECRET).update(signStr, 'utf8').digest('hex')
  return Buffer.from(hmacHex, 'utf8').toString('base64')
}

// Start local mock Cloud PBX + WhatsApp Graph API server
const mockState = {
  webrtcKeyCalls: 0,
  callbackReceived: null as Record<string, string> | null,
  smsReceived: null as Record<string, string> | null,
  waReceived: null as any,
  recordingReqCalls: 0,
  failNextCallbackWithVendorLeak: false,
}

const mockUpstream = http.createServer((req, res) => {
  const chunks: Buffer[] = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    const rawBody = Buffer.concat(chunks).toString('utf8')

    const reply = (obj: any, code = 200) => {
      res.writeHead(code, { 'content-type': 'application/json' })
      res.end(JSON.stringify(obj))
    }

    // Mock Meta WhatsApp Graph endpoint
    if (u.pathname.startsWith('/graph/')) {
      try { mockState.waReceived = JSON.parse(rawBody) } catch { mockState.waReceived = rawBody }
      return reply({ messages: [{ id: `wamid.mock_${Date.now()}` }] })
    }

    const params: Record<string, string> = {}
    const srcParams = req.method === 'POST' || req.method === 'PUT' ? new URLSearchParams(rawBody) : u.searchParams
    for (const [k, v] of srcParams.entries()) params[k] = v

    const gotAuth = String(req.headers.authorization || '')
    const wantAuth = expectedAuthHeader(u.pathname, params)
    if (gotAuth !== wantAuth) {
      return reply({ status: 'error', message: `Bad Zadarma signature: got ${gotAuth}` }, 401)
    }

    if (u.pathname === '/v1/info/timezone/') {
      // this phone account is set to UTC+2
      const unixtime = Math.floor(Date.now() / 1000)
      return reply({ status: 'success', unixtime, datetime: new Date(unixtime * 1000 + 2 * 3600_000).toISOString().slice(0, 19).replace('T', ' '), timezone: 'UTC+2' })
    }
    if (u.pathname === '/v1/info/balance/') {
      return reply({ status: 'success', balance: 142.75, currency: 'USD' })
    }
    if (u.pathname === '/v1/pbx/internal/') {
      return reply({ status: 'success', pbx_id: '987654', numbers: ['100', '101', '102'] })
    }
    if (/^\/v1\/pbx\/internal\/\d+\/status\/$/.test(u.pathname)) {
      const ext = u.pathname.split('/')[4]
      return reply({ status: 'success', pbx_id: '987654', number: ext, is_online: ext === '101' ? 'true' : 'false' })
    }
    if (u.pathname === '/v1/direct_numbers/') {
      return reply({
        status: 'success',
        info: [{ number: '97145001122', status: 'on', sip: '987654-100', description: 'Dubai HQ Main' }],
      })
    }
    if (u.pathname === '/v1/webrtc/get_key/') {
      mockState.webrtcKeyCalls++
      return reply({ status: 'success', key: `webrtc_key_${params.sip}_${mockState.webrtcKeyCalls}` })
    }
    if (u.pathname === '/v1/request/callback/') {
      if (mockState.failNextCallbackWithVendorLeak) {
        mockState.failNextCallbackWithVendorLeak = false
        return reply({ status: 'error', message: `Zadarma gateway timeout dialing ${params.to}` }, 502)
      }
      mockState.callbackReceived = params
      return reply({ status: 'success', from: params.from, to: params.to, time: Math.floor(Date.now() / 1000) })
    }
    if (u.pathname === '/v1/pbx/record/request/') {
      mockState.recordingReqCalls++
      return reply({
        status: 'success',
        link: `https://recordings.example.test/${params.call_id || params.pbx_call_id}.mp3`,
        lifetime_till: new Date(Date.now() + 86400_000).toISOString().slice(0, 19).replace('T', ' '),
      })
    }
    if (u.pathname === '/v1/sms/send/') {
      mockState.smsReceived = params
      return reply({ status: 'success', messages: 1, cost: 0.04, currency: 'USD' })
    }
    if (u.pathname === '/v1/pbx/internal/recording/') {
      return reply({ status: 'success', id: params.id, status_set: params.status })
    }
    if (u.pathname === '/v1/statistics/pbx/') {
      return reply({
        status: 'success',
        stats: [
          {
            pbx_call_id: 'in_hist_001',
            sip: '987654-100',
            clid: '971504445566',
            destination: '97145001122',
            disposition: 'answered',
            seconds: 95,
            is_recorded: 'true',
            callstart: '2026-12-09 10:00:00',
          },
        ],
      })
    }
    reply({ status: 'error', message: `Unhandled mock path ${u.pathname}` }, 404)
  })
})

await new Promise<void>(resolve => mockUpstream.listen(0, '127.0.0.1', () => resolve()))
const mockPort = (mockUpstream.address() as any).port
process.env.PBX_API_BASE_URL = `http://127.0.0.1:${mockPort}`
process.env.WA_GRAPH_URL = `http://127.0.0.1:${mockPort}/graph`

const { ensureDirs, config } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { q, db } = await import('../src/server/db')
const { buildApp } = await import('../src/server/app')
const { createRecord, getDef, SYSTEM_CTX } = await import('../src/server/engine')
const { hashPassword } = await import('../src/server/auth')
const { publicSettings, setSettings } = await import('../src/server/settings')
const { signPbxRequest } = await import('../src/server/integrations/pbx')
const { liveBus, liveScope } = await import('../src/server/notify')
const { handleWebhook: handleWaWebhook } = await import('../src/server/integrations/whatsapp')
const { isAllowedPathForRestrictedStaff } = await import('../src/server/staff-access')

ensureDirs()
syncSchema()
await seedReference()
;(await import('../src/server/settings')).setSettings({ marketing_call_hours: '00:00-24:00' }) // this suite runs at any hour; the hours have their own suite
syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)

let passed = 0
const check = (name: string, cond: unknown) => {
  assert.ok(cond, `FAILED: ${name}`)
  passed++
  console.log(`  [PASS] ${name}`)
}

function assertZeroSecrets(label: string, payload: unknown, forbiddenStrings: string[]) {
  const hay = (typeof payload === 'string' ? payload : JSON.stringify(payload)).toLowerCase()
  for (const secret of forbiddenStrings) {
    assert.ok(!hay.includes(secret.toLowerCase()), `ZERO-LEAK VIOLATION in ${label}: found "${secret}" inside ${hay.slice(0, 600)}`)
  }
  passed++
  console.log(`  [PASS] Zero-leak verified (${label})`)
}

const app = await buildApp()

async function loginAs(email: string, password: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { 'content-type': 'application/json', 'x-swk-client': 'web' },
    payload: { email, password },
  })
  assert.equal(res.statusCode, 200, `Login failed for ${email}: ${res.body}`)
  return { cookie: String(res.headers['set-cookie'] || '').split(';')[0], 'x-swk-client': 'web' }
}

try {
  // =========================================================================
  // PART 1: White-Label Compliance & Core Cloud PBX Suite
  // =========================================================================
  const manifestText = fs.readFileSync(path.resolve('public/inside-manifest.webmanifest'), 'utf8')
  check('PWA manifest contains ZERO mention of vendor name', !/zadarma/i.test(manifestText))

  const sigOut = signPbxRequest('/v1/request/callback/', { to: '+971501234567', from: '101', sip: '987654-101' }, TEST_API_KEY, TEST_API_SECRET)
  check(
    'signPbxRequest matches RFC1738 + MD5 + HMAC-SHA1-hex + Base64 spec',
    sigOut.authHeader === expectedAuthHeader('/v1/request/callback/', { to: '+971501234567', from: '101', sip: '987654-101' }),
  )
  check('Restricted staff can access /inside', isAllowedPathForRestrictedStaff('/inside'))
  check('Restricted staff can access /inside?tab=vault', isAllowedPathForRestrictedStaff('/inside?tab=vault'))

  const ownerH = await loginAs('shabib@swk.properties', config.accounts.ownerPassword)
  const adminH = await loginAs('admin@swk.properties', config.accounts.adminSwkPassword)
  const managerH = await loginAs('haseeb@swk.properties', config.accounts.managerPassword)
  const hrH = await loginAs('rahaba@swk.properties', config.accounts.bdmPassword)
  const staffH = await loginAs('fareed@swk.rent', config.accounts.bdmPassword)
  const otherStaffH = await loginAs('talha@swk.properties', config.accounts.bdmPassword)

  // Portal user for strict isolation check
  const partyRec = createRecord(getDef('parties'), { name: 'Portal Test Landlord', party_type: 'Landlord', phone: '+971501119999' }, SYSTEM_CTX)
  const portalRoleId = q.val<number>(`SELECT id FROM roles WHERE name LIKE '%Portal%' OR name LIKE '%Customer%' LIMIT 1`) || q.val<number>(`SELECT MIN(id) FROM roles`)!
  const now = new Date().toISOString()
  q.insert(
    `INSERT INTO users(name, email, password_hash, role_id, party_id, active, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    'Portal User',
    'portal-pbx-test@example.com',
    hashPassword('PortalTest#2026!'),
    portalRoleId,
    partyRec.id,
    1,
    0,
    now,
    now,
  )
  const portalH = await loginAs('portal-pbx-test@example.com', 'PortalTest#2026!')

  // Integrations catalog white-label check
  const integRes = await app.inject({ method: 'GET', url: '/api/integrations', headers: ownerH })
  assert.equal(integRes.statusCode, 200)
  assertZeroSecrets('GET /api/integrations white-label', integRes.body, ['zadarma'])

  // RBAC guards on PBX & Vault Admin
  check('Portal user blocked from /api/pbx/me (403)', (await app.inject({ method: 'GET', url: '/api/pbx/me', headers: portalH })).statusCode === 403)
  check('Portal user blocked from /api/inside/summary (403)', (await app.inject({ method: 'GET', url: '/api/inside/summary', headers: portalH })).statusCode === 403)
  check('Portal user blocked from /api/inside/vault/my (403)', (await app.inject({ method: 'GET', url: '/api/inside/vault/my', headers: portalH })).statusCode === 403)
  check('Restricted staff blocked from /api/pbx/admin/config (403)', (await app.inject({ method: 'GET', url: '/api/pbx/admin/config', headers: staffH })).statusCode === 403)
  check('Manager (Haseeb) blocked from /api/inside/vault/admin/leads (403)', (await app.inject({ method: 'GET', url: '/api/inside/vault/admin/leads', headers: managerH })).statusCode === 403)
  check('HR (Rahaba) blocked from /api/inside/vault/admin/leads (403)', (await app.inject({ method: 'GET', url: '/api/inside/vault/admin/leads', headers: hrH })).statusCode === 403)
  check('Restricted staff blocked from /api/inside/vault/admin/leads (403)', (await app.inject({ method: 'GET', url: '/api/inside/vault/admin/leads', headers: staffH })).statusCode === 403)
  check('Admin CAN access /api/inside/vault/admin/leads (200)', (await app.inject({ method: 'GET', url: '/api/inside/vault/admin/leads', headers: adminH })).statusCode === 200)
  check('Generic CRUD /api/e/inside_vault_leads returns 404', (await app.inject({ method: 'GET', url: '/api/e/inside_vault_leads', headers: managerH })).statusCode === 404)

  // Configure Cloud PBX & WhatsApp mock
  setSettings({ wa_enabled: true, wa_phone_number_id: '1234567890', wa_access_token: 'mock_wa_token' })
  const cfgSave = await app.inject({
    method: 'PUT',
    url: '/api/pbx/admin/config',
    headers: { ...ownerH, 'content-type': 'application/json' },
    payload: {
      pbx_enabled: true,
      pbx_api_key: TEST_API_KEY,
      pbx_api_secret: TEST_API_SECRET,
      pbx_sms_sender_id: 'SWKProp',
      pbx_auto_route: true,
      pbx_auto_leads: true,
      pbx_webrtc_enabled: true,
      regenerate_webhook_secret: true,
    },
  })
  assert.equal(cfgSave.statusCode, 200, cfgSave.body)
  const generatedWebhookUrl = String((cfgSave.json() as any).generated_webhook_url || '')
  check('Webhook URL generated with white-labeled path /api/public/pbx/pbx_', generatedWebhookUrl.includes('/api/public/pbx/pbx_'))
  const webhookPath = new URL(generatedWebhookUrl).pathname

  const cfgGet = await app.inject({ method: 'GET', url: '/api/pbx/admin/config', headers: ownerH })
  assertZeroSecrets('GET /api/pbx/admin/config white-label', cfgGet.body, ['zadarma', TEST_API_KEY, TEST_API_SECRET])
  const pub: any = publicSettings()
  check('publicSettings() redacts PBX secrets', pub.pbx_api_key === '********' && pub.pbx_api_secret === '********' && pub.pbx_webhook_secret === '********')

  const testRes = await app.inject({ method: 'POST', url: '/api/pbx/admin/test', headers: { ...ownerH, 'content-type': 'application/json' }, payload: {} })
  assert.equal(testRes.statusCode, 200, testRes.body)
  check('POST /api/pbx/admin/test succeeds and never exposes the PBX balance', (testRes.json() as any).ok === true && !('balance' in (testRes.json() as any)) && !/balance|142\.75/i.test(JSON.stringify(testRes.json())))
  assertZeroSecrets('POST /api/pbx/admin/test white-label', testRes.body, ['zadarma'])

  const syncRes = await app.inject({ method: 'POST', url: '/api/pbx/admin/sync-pbx', headers: { ...ownerH, 'content-type': 'application/json' }, payload: {} })
  assert.equal(syncRes.statusCode, 200, syncRes.body)
  const syncBody = syncRes.json() as any
  check('POST /api/pbx/admin/sync-pbx discovers PBX ID, extensions & DIDs without the balance', !('balance' in syncBody) && syncBody.pbx_id === '987654' && syncBody.pbx_numbers.length === 3 && syncBody.direct_numbers.length === 1)
  const histRes = await app.inject({ method: 'POST', url: '/api/pbx/admin/sync-history', headers: { ...ownerH, 'content-type': 'application/json' }, payload: {} })
  const hist = q.get<any>(`SELECT started_at, ended_at FROM pbx_calls WHERE pbx_call_id = 'in_hist_001'`)
  check('Call history keeps the exact moment, whatever time zone the phone account is set to', histRes.statusCode === 200 && hist?.started_at === '2026-12-09T08:00:00.000Z' && hist?.ended_at === '2026-12-09T08:01:35.000Z')

  const ownerId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'shabib@swk.properties'`)!
  const fareedId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'fareed@swk.rent'`)!
  const haseebId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'haseeb@swk.properties'`)!

  await app.inject({
    method: 'PUT',
    url: '/api/pbx/admin/extensions',
    headers: { ...ownerH, 'content-type': 'application/json' },
    payload: { user_id: ownerId, extension_no: '100', is_default_responsible: true, recording_enabled: true },
  })
  const assignFareed = await app.inject({
    method: 'PUT',
    url: '/api/pbx/admin/extensions',
    headers: { ...ownerH, 'content-type': 'application/json' },
    payload: { user_id: fareedId, extension_no: '101', caller_id: '97145001122', recording_enabled: true, apply_recording_to_pbx: true },
  })
  assert.equal(assignFareed.statusCode, 200, assignFareed.body)
  check('Fareed extension assigned with sip_login 987654-101', (assignFareed.json() as any).row.sip_login === '987654-101')

  // Duplicate conflict
  check(
    'Duplicate extension assignment rejected (409)',
    (await app.inject({
      method: 'PUT',
      url: '/api/pbx/admin/extensions',
      headers: { ...ownerH, 'content-type': 'application/json' },
      payload: { user_id: ownerId, extension_no: '101' },
    })).statusCode === 409,
  )

  // WebRTC key mint & cache
  const key1 = await app.inject({ method: 'POST', url: '/api/pbx/webrtc-key', headers: { ...staffH, 'content-type': 'application/json' }, payload: {} })
  const key2 = await app.inject({ method: 'POST', url: '/api/pbx/webrtc-key', headers: { ...staffH, 'content-type': 'application/json' }, payload: {} })
  check('WebRTC key minted then served from encrypted cache', (key1.json() as any).cached === false && (key2.json() as any).cached === true && mockState.webrtcKeyCalls === 1)

  // Normal non-vault callback, SMS, webhooks, blacklist, recording
  const cbRes = await app.inject({ method: 'POST', url: '/api/pbx/callback', headers: { ...staffH, 'content-type': 'application/json' }, payload: { to: '+971 50 999 8877' } })
  assert.equal(cbRes.statusCode, 200)
  check('Normal Click-to-Call bridges Ext 101 to destination', mockState.callbackReceived?.from === '101' && mockState.callbackReceived?.to === '+971509998877')

  const echoOk = await app.inject({ method: 'GET', url: `${webhookPath}?zd_echo=VerifyToken_2026` })
  check('Webhook echo responds with exact plain text token', echoOk.statusCode === 200 && echoOk.body === 'VerifyToken_2026')
  check('Webhook forged Signature returns 401', (await app.inject({ method: 'POST', url: webhookPath, headers: { 'content-type': 'application/x-www-form-urlencoded', signature: 'bad' }, payload: 'event=NOTIFY_START&caller_id=971501112233' })).statusCode === 401)

  // Blacklist
  await app.inject({ method: 'POST', url: '/api/pbx/admin/blacklist', headers: { ...ownerH, 'content-type': 'application/json' }, payload: { phone: '+971500000999', reason: 'Spam test' } })
  const callStart = '2026-12-09 12:15:00'
  const blkStart = await app.inject({
    method: 'POST',
    url: webhookPath,
    headers: { 'content-type': 'application/x-www-form-urlencoded', signature: signWebhook(`97150000099997145001122${callStart}`) },
    payload: new URLSearchParams({ event: 'NOTIFY_START', caller_id: '971500000999', called_did: '97145001122', call_start: callStart, pbx_call_id: 'in_spam_001' }).toString(),
  })
  check('Blacklisted caller blocked with redirect=blacklist', (blkStart.json() as any).redirect === 'blacklist')

  // =========================================================================
  // PART 2: RED-TEAM HARDCODED ZERO-LEAK LEADS VAULT SUITE
  // =========================================================================
  const VAULT_SECRETS = [
    '971507778899',
    '507778899',
    '7778899',
    '8899',
    '971556664433',
    '6664433',
    '4433',
    'mansoor',
    'al-falasi',
    'falasi',
    'privateoffice.ae',
    '108b',
    'ae99887766',
    '24m',
    'zadarma',
  ]

  // 1. Owner creates a highly confidential Vault Lead (even with accidental PII inside agent_brief!)
  const createVaultRes = await app.inject({
    method: 'POST',
    url: '/api/inside/vault/admin/leads',
    headers: { ...ownerH, 'content-type': 'application/json' },
    payload: {
      client_name: 'Sheikh Mansoor Al-Falasi',
      phone: '+971 50 777 8899',
      secondary_phone: '+971 55 666 4433',
      email: 'mansoor.alfalasi@privateoffice.ae',
      exact_unit: 'Burj Khalifa Penthouse 108B',
      private_details: 'Passport #AE99887766, net floor AED 24M',
      lead_category: 'VIP Referral',
      community_area: 'Downtown Dubai',
      property_interest: '4BR Sky Collection Penthouse',
      budget_band: 'AED 20M – 30M',
      source: 'Owner Direct',
      agent_brief: 'Cash buyer ready this week. Accidental paste: +971 50 777 8899, mansoor.alfalasi@privateoffice.ae, Sheikh Mansoor Al-Falasi, Burj Khalifa Penthouse 108B.',
    },
  })
  assert.equal(createVaultRes.statusCode, 200, createVaultRes.body)
  const vaultLead = (createVaultRes.json() as any).row
  check('Owner creates Vault Lead with VL-0001 ref and decrypted custodian view', vaultLead.vault_ref === 'VL-0001' && vaultLead.phone === '+971 50 777 8899')

  // 2. Owner shares VL-0001 with restricted staff Fareed (with accidental PII in share note!)
  const shareRes = await app.inject({
    method: 'POST',
    url: `/api/inside/vault/admin/leads/${vaultLead.id}/share`,
    headers: { ...ownerH, 'content-type': 'application/json' },
    payload: {
      user_id: fareedId,
      send_chat_dm: true,
      note: 'Please call Sheikh Mansoor Al-Falasi at +971507778899 today!',
    },
  })
  assert.equal(shareRes.statusCode, 200, shareRes.body)
  const shareJson = shareRes.json() as any
  check('Owner shares VL-0001 with Fareed and dispatches Inside Chat DM', shareJson.ok === true && Boolean(shareJson.chat_thread_id))

  // 3. Verify Fareed's GET /api/inside/vault/my has ZERO secrets anywhere (not even last 4 digits!)
  const fareedVaultRes = await app.inject({ method: 'GET', url: '/api/inside/vault/my', headers: staffH })
  assert.equal(fareedVaultRes.statusCode, 200, fareedVaultRes.body)
  const fareedVaultRows = (fareedVaultRes.json() as any).rows
  check('Fareed sees shared VL-0001 card with hardcoded masks', fareedVaultRows.length === 1 && fareedVaultRows[0].vault_ref === 'VL-0001' && fareedVaultRows[0].is_hardcoded_masked === true && fareedVaultRows[0].phone_display === '•••••••••• (Vault Masked)')
  assertZeroSecrets('GET /api/inside/vault/my (Fareed)', fareedVaultRes.body, VAULT_SECRETS)

  // 4. Verify the Inside Chat DM delivered to Fareed has ZERO secrets!
  const dmMsgsRes = await app.inject({ method: 'GET', url: `/api/chat/threads/${shareJson.chat_thread_id}/messages`, headers: staffH })
  assert.equal(dmMsgsRes.statusCode, 200, dmMsgsRes.body)
  check('Inside Chat DM contains VL-0001 masked share card', dmMsgsRes.body.includes('VL-0001'))
  assertZeroSecrets('Inside Chat DM share message', dmMsgsRes.body, VAULT_SECRETS)

  // 5. Verify unassigned staff (Talha) sees 0 leads & gets 403 on all actions
  const talhaVaultRes = await app.inject({ method: 'GET', url: '/api/inside/vault/my', headers: otherStaffH })
  check('Unassigned staff (Talha) sees 0 Vault Leads', ((talhaVaultRes.json() as any).rows || []).length === 0)
  check('Unassigned staff blocked from masked call (403)', (await app.inject({ method: 'POST', url: `/api/inside/vault/my/${vaultLead.id}/call`, headers: { ...otherStaffH, 'content-type': 'application/json' }, payload: {} })).statusCode === 403)
  check('Unassigned staff blocked from blind SMS (403)', (await app.inject({ method: 'POST', url: `/api/inside/vault/my/${vaultLead.id}/sms`, headers: { ...otherStaffH, 'content-type': 'application/json' }, payload: { message: 'Hi' } })).statusCode === 403)
  check('Unassigned staff blocked from blind WhatsApp (403)', (await app.inject({ method: 'POST', url: `/api/inside/vault/my/${vaultLead.id}/whatsapp`, headers: { ...otherStaffH, 'content-type': 'application/json' }, payload: { message: 'Hi' } })).statusCode === 403)

  // 6. Verify upstream error scrubbing (both vendor name AND phone digits scrubbed!)
  mockState.failNextCallbackWithVendorLeak = true
  const errCallRes = await app.inject({ method: 'POST', url: `/api/inside/vault/my/${vaultLead.id}/call`, headers: { ...staffH, 'content-type': 'application/json' }, payload: {} })
  check('Failed masked call scrubs vendor name & phone digits from error response', errCallRes.statusCode === 502)
  assertZeroSecrets('Failed masked call error', errCallRes.body, VAULT_SECRETS)

  // 7. Successful Masked Call via Vault Lead endpoint
  const maskedCallRes = await app.inject({ method: 'POST', url: `/api/inside/vault/my/${vaultLead.id}/call`, headers: { ...staffH, 'content-type': 'application/json' }, payload: {} })
  assert.equal(maskedCallRes.statusCode, 200, maskedCallRes.body)
  check('Server-side masked call dials real phone in server memory only', mockState.callbackReceived?.to === '+971507778899' && mockState.callbackReceived?.from === '101')
  assertZeroSecrets('POST /api/inside/vault/my/:id/call response', maskedCallRes.body, VAULT_SECRETS)

  // 8. Inbound Cloud PBX webhooks for Vault Lead phone (NOTIFY_START -> NOTIFY_INTERNAL -> NOTIFY_END -> NOTIFY_RECORD)
  const capturedFareedSse: any[] = []
  const capturedHaseebSse: any[] = []
  const scope = liveScope()
  const onFareedSse = (e: any) => capturedFareedSse.push(e)
  const onHaseebSse = (e: any) => capturedHaseebSse.push(e)
  liveBus.on(`pbx:${scope}:${fareedId}`, onFareedSse)
  liveBus.on(`pbx:${scope}:${haseebId}`, onHaseebSse)

  const leadsCountBefore = q.val<number>(`SELECT COUNT(*) FROM leads`) ?? 0
  const vStart = await app.inject({
    method: 'POST',
    url: webhookPath,
    headers: { 'content-type': 'application/x-www-form-urlencoded', signature: signWebhook(`97150777889997145001122${callStart}`) },
    payload: new URLSearchParams({ event: 'NOTIFY_START', caller_id: '971507778899', called_did: '97145001122', call_start: callStart, pbx_call_id: 'in_vault_001' }).toString(),
  })
  assert.equal(vStart.statusCode, 200, vStart.body)
  const vStartJson = vStart.json() as any
  check('NOTIFY_START for Vault Lead emits masked caller_name "Vault Lead VL-0001" and routes to Fareed Ext 101', vStartJson.caller_name === 'Vault Lead VL-0001' && vStartJson.redirect === '101')
  assertZeroSecrets('NOTIFY_START webhook response', vStart.body, VAULT_SECRETS)

  await app.inject({
    method: 'POST',
    url: webhookPath,
    headers: { 'content-type': 'application/x-www-form-urlencoded', signature: signWebhook(`97150777889997145001122${callStart}`) },
    payload: new URLSearchParams({ event: 'NOTIFY_END', caller_id: '971507778899', called_did: '97145001122', internal: '101', call_start: callStart, duration: '65', disposition: 'answered', is_recorded: '1', call_id_with_rec: 'rec_vault_001', pbx_call_id: 'in_vault_001' }).toString(),
  })
  await app.inject({
    method: 'POST',
    url: webhookPath,
    headers: { 'content-type': 'application/x-www-form-urlencoded', signature: signWebhook(`in_vault_001rec_vault_001`) },
    payload: new URLSearchParams({ event: 'NOTIFY_RECORD', pbx_call_id: 'in_vault_001', call_id_with_rec: 'rec_vault_001' }).toString(),
  })
  liveBus.off(`pbx:${scope}:${fareedId}`, onFareedSse)
  liveBus.off(`pbx:${scope}:${haseebId}`, onHaseebSse)

  const leadsCountAfter = q.val<number>(`SELECT COUNT(*) FROM leads`) ?? 0
  check('NOTIFY_END for Vault Lead NEVER auto-creates a public CRM lead row', leadsCountAfter === leadsCountBefore)
  check('SSE events for Vault Lead delivered to assigned agent Fareed and NOT broadcast to Manager Haseeb', capturedFareedSse.length >= 2 && capturedHaseebSse.length === 0)
  assertZeroSecrets('Live SSE events received by Fareed', capturedFareedSse, VAULT_SECRETS)

  // Check GET /api/pbx/calls + Anti-Oracle Search + Recording 403
  const fareedPbxCalls = await app.inject({ method: 'GET', url: '/api/pbx/calls', headers: staffH })
  assert.equal(fareedPbxCalls.statusCode, 200)
  const vCallRow = ((fareedPbxCalls.json() as any).rows || []).find((r: any) => r.pbx_call_id === 'in_vault_001')
  check('GET /api/pbx/calls masks Vault Lead call and sets has_recording=false for agent', Boolean(vCallRow) && vCallRow.is_vault_masked === true && vCallRow.has_recording === false && vCallRow.caller_id === '•••••••••• (Vault Masked)')
  assertZeroSecrets('GET /api/pbx/calls (Fareed)', fareedPbxCalls.body, VAULT_SECRETS)

  const oraclePhone = await app.inject({ method: 'GET', url: '/api/pbx/calls?q=8899', headers: staffH })
  const oracleName = await app.inject({ method: 'GET', url: '/api/pbx/calls?q=Mansoor', headers: staffH })
  const safeRefSearch = await app.inject({ method: 'GET', url: '/api/pbx/calls?q=VL-0001', headers: staffH })
  check('Anti-oracle search: querying digits or real name returns 0 hits for agent, VL-0001 works', ((oraclePhone.json() as any).rows || []).length === 0 && ((oracleName.json() as any).rows || []).length === 0 && ((safeRefSearch.json() as any).rows || []).length === 1)

  check('Vault call recording blocked (403) for assigned agent Fareed', (await app.inject({ method: 'GET', url: `/api/pbx/calls/${vCallRow.id}/recording`, headers: staffH })).statusCode === 403)
  check('Vault call recording blocked (403) for Manager Haseeb', (await app.inject({ method: 'GET', url: `/api/pbx/calls/${vCallRow.id}/recording`, headers: managerH })).statusCode === 403)
  check('Vault call recording allowed (200) for Owner Shabib', (await app.inject({ method: 'GET', url: `/api/pbx/calls/${vCallRow.id}/recording`, headers: ownerH })).statusCode === 200)

  // 9. Two-Way Blind SMS + Anti-Probe + Inbound Body Scrubbing
  const vaultSmsSend = await app.inject({
    method: 'POST',
    url: `/api/inside/vault/my/${vaultLead.id}/sms`,
    headers: { ...staffH, 'content-type': 'application/json' },
    payload: { message: 'Good afternoon! Confirming Downtown penthouse viewing tomorrow.' },
  })
  assert.equal(vaultSmsSend.statusCode, 200, vaultSmsSend.body)
  check('Blind SMS sends to real number in memory and stores opaque vault:VL-0001', mockState.smsReceived?.number === '971507778899' && (vaultSmsSend.json() as any).sms.phone === 'vault:VL-0001')
  assertZeroSecrets('POST /api/inside/vault/my/:id/sms response', vaultSmsSend.body, VAULT_SECRETS)

  // Inbound SMS where client writes their OWN phone, email, and name inside the text!
  const leakyInboundSms = JSON.stringify({
    caller_id: '971507778899',
    caller_did: '97145001122',
    text: 'This is Sheikh Mansoor Al-Falasi, call me on +971 50 777 8899 or email mansoor.alfalasi@privateoffice.ae regarding Burj Khalifa Penthouse 108B',
  })
  await app.inject({
    method: 'POST',
    url: webhookPath,
    headers: { 'content-type': 'application/x-www-form-urlencoded', signature: signWebhook(leakyInboundSms) },
    payload: new URLSearchParams({ event: 'SMS', result: leakyInboundSms }).toString(),
  })

  const fareedSmsThread = await app.inject({ method: 'GET', url: '/api/pbx/sms?phone=vault:VL-0001', headers: staffH })
  assert.equal(fareedSmsThread.statusCode, 200, fareedSmsThread.body)
  check('Inbound Vault SMS stored under vault:VL-0001 and readable by assigned agent', ((fareedSmsThread.json() as any).messages || []).length === 2)
  assertZeroSecrets('GET /api/pbx/sms?phone=vault:VL-0001 (inbound body scrubbed!)', fareedSmsThread.body, VAULT_SECRETS)

  check('Anti-probe: GET /api/pbx/sms?phone=971507778899 returns 403 for Fareed', (await app.inject({ method: 'GET', url: '/api/pbx/sms?phone=971507778899', headers: staffH })).statusCode === 403)
  check('Anti-probe: GET /api/pbx/sms?phone=971507778899 returns 403 for Manager Haseeb', (await app.inject({ method: 'GET', url: '/api/pbx/sms?phone=971507778899', headers: managerH })).statusCode === 403)
  check('Anti-probe: POST /api/pbx/sms/send with raw Vault phone returns 403 for Fareed', (await app.inject({ method: 'POST', url: '/api/pbx/sms/send', headers: { ...staffH, 'content-type': 'application/json' }, payload: { number: '+971507778899', message: 'probe' } })).statusCode === 403)

  // 10. Blind WhatsApp Business + Inbound WhatsApp Webhook + Generic CRUD /api/e/whatsapp_messages Zero-Leak
  const vaultWaSend = await app.inject({
    method: 'POST',
    url: `/api/inside/vault/my/${vaultLead.id}/whatsapp`,
    headers: { ...staffH, 'content-type': 'application/json' },
    payload: { message: 'Hello, sharing the Downtown penthouse floorplan.' },
  })
  assert.equal(vaultWaSend.statusCode, 200, vaultWaSend.body)
  check('Blind WhatsApp sends to real phone via Graph API and stores opaque vault:VL-0001', mockState.waReceived?.to === '971507778899' && (vaultWaSend.json() as any).wa_id === 'vault:VL-0001')
  assertZeroSecrets('POST /api/inside/vault/my/:id/whatsapp response', vaultWaSend.body, VAULT_SECRETS)

  // Simulate inbound Meta WhatsApp webhook from Vault Lead
  const waLeadsBefore = q.val<number>(`SELECT COUNT(*) FROM leads`) ?? 0
  await handleWaWebhook({
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ wa_id: '971507778899', profile: { name: 'Sheikh Mansoor Al-Falasi' } }],
              messages: [{ id: 'wamid.in_vault_1', from: '971507778899', type: 'text', text: { body: 'Yes, contact mansoor.alfalasi@privateoffice.ae or 971507778899' } }],
            },
          },
        ],
      },
    ],
  })
  const waLeadsAfter = q.val<number>(`SELECT COUNT(*) FROM leads`) ?? 0
  check('Inbound WhatsApp from Vault Lead NEVER auto-creates public CRM lead', waLeadsAfter === waLeadsBefore)

  // Manager (Haseeb) has crm:view, NOT assigned VL-0001 -> must NOT see thread or raw phone anywhere!
  const mgrWaThreads = await app.inject({ method: 'GET', url: '/api/whatsapp/threads', headers: managerH })
  assert.equal(mgrWaThreads.statusCode, 200)
  check('Unassigned Manager (Haseeb) sees ZERO Vault Lead WhatsApp threads', !((mgrWaThreads.json() as any).threads || []).some((t: any) => String(t.wa_id).includes('VL-0001') || String(t.wa_id).includes('7778899')))
  assertZeroSecrets('GET /api/whatsapp/threads (Manager Haseeb)', mgrWaThreads.body, VAULT_SECRETS)

  check('Anti-probe: GET /api/whatsapp/thread/971507778899 returns 403 for Manager Haseeb', (await app.inject({ method: 'GET', url: '/api/whatsapp/thread/971507778899', headers: managerH })).statusCode === 403)
  check('Anti-probe: GET /api/whatsapp/thread/vault:VL-0001 returns 403 for unassigned Manager Haseeb', (await app.inject({ method: 'GET', url: '/api/whatsapp/thread/vault:VL-0001', headers: managerH })).statusCode === 403)

  const mgrCrudWa = await app.inject({ method: 'GET', url: '/api/e/whatsapp_messages', headers: managerH })
  assert.equal(mgrCrudWa.statusCode, 200)
  assertZeroSecrets('GET /api/e/whatsapp_messages (Manager Haseeb CRUD bypass test)', mgrCrudWa.body, VAULT_SECRETS)

  // Assigned agent Fareed reads blind SMS + WhatsApp history via /api/inside/vault/my/:id/history
  const histVault = await app.inject({ method: 'GET', url: `/api/inside/vault/my/${vaultLead.id}/history`, headers: staffH })
  assert.equal(histVault.statusCode, 200, histVault.body)
  check('Assigned agent sees blind SMS & WhatsApp history via Vault history endpoint', ((histVault.json() as any).sms || []).length === 2 && ((histVault.json() as any).whatsapp || []).length === 2)
  assertZeroSecrets('GET /api/inside/vault/my/:id/history (Fareed)', histVault.body, VAULT_SECRETS)

  // 11. Even Manager (Haseeb) gets hardcoded masking when Owner shares a Vault Lead with Haseeb!
  const shareToMgr = await app.inject({
    method: 'POST',
    url: `/api/inside/vault/admin/leads/${vaultLead.id}/share`,
    headers: { ...ownerH, 'content-type': 'application/json' },
    payload: { user_id: haseebId, send_chat_dm: false },
  })
  assert.equal(shareToMgr.statusCode, 200)
  const haseebVaultView = await app.inject({ method: 'GET', url: '/api/inside/vault/my', headers: managerH })
  assert.equal(haseebVaultView.statusCode, 200)
  check('Even Operations Manager (Haseeb) sees hardcoded masked view when shared a Vault Lead', ((haseebVaultView.json() as any).rows || []).length === 1 && (haseebVaultView.json() as any).rows[0].phone_display === '•••••••••• (Vault Masked)')
  assertZeroSecrets('GET /api/inside/vault/my (Manager Haseeb)', haseebVaultView.body, VAULT_SECRETS)

  // 12. Retroactive pre-vault comms sweeper check
  const retroStart = '2026-12-08 09:00:00'
  await app.inject({
    method: 'POST',
    url: webhookPath,
    headers: { 'content-type': 'application/x-www-form-urlencoded', signature: signWebhook(`97150919191997145001122${retroStart}`) },
    payload: new URLSearchParams({ event: 'NOTIFY_END', caller_id: '971509191919', called_did: '97145001122', internal: '101', call_start: retroStart, duration: '40', disposition: 'answered', pbx_call_id: 'in_retro_001' }).toString(),
  })
  const retroLeadRes = await app.inject({
    method: 'POST',
    url: '/api/inside/vault/admin/leads',
    headers: { ...ownerH, 'content-type': 'application/json' },
    payload: { client_name: 'Retroactive VIP', phone: '+971 50 919 1919', community_area: 'Palm Jumeirah' },
  })
  assert.equal(retroLeadRes.statusCode, 200)
  const retroCallsFareed = await app.inject({ method: 'GET', url: '/api/pbx/calls', headers: staffH })
  assertZeroSecrets('Retroactive pre-vault pbx_calls swept & masked', retroCallsFareed.body, ['971509191919', '9191919', 'Retroactive VIP'])

  // 13. Audit ALL log/notification tables for ZERO raw Vault PII and ZERO vendor mentions
  const intLogs = q.all<any>(`SELECT provider, action, summary, detail FROM integration_logs`)
  assertZeroSecrets('integration_logs table zero-leak & white-label', intLogs, VAULT_SECRETS)
  const auditLogs = q.all<any>(`SELECT entity, action, record_label, changes FROM audit_log`)
  assertZeroSecrets('audit_log table zero-leak & white-label', auditLogs, VAULT_SECRETS)
  const notifs = q.all<any>(`SELECT title, body, link FROM notifications`)
  assertZeroSecrets('notifications table zero-leak & white-label', notifs, VAULT_SECRETS)
  const vaultLogs = q.all<any>(`SELECT channel, status, summary FROM inside_vault_lead_logs`)
  assertZeroSecrets('inside_vault_lead_logs table zero-leak & white-label', vaultLogs, VAULT_SECRETS)

  // 14. Recall immediately revokes agent & manager access everywhere
  const recallRes = await app.inject({
    method: 'POST',
    url: `/api/inside/vault/admin/leads/${vaultLead.id}/recall`,
    headers: { ...ownerH, 'content-type': 'application/json' },
    payload: { reason: 'Reassigning back to Owner desk' },
  })
  assert.equal(recallRes.statusCode, 200)
  check('After Recall, Manager sees 0 leads in /api/inside/vault/my', ((await app.inject({ method: 'GET', url: '/api/inside/vault/my', headers: managerH })).json() as any).rows.length === 0)
  check('After Recall, Manager gets 403 on masked call', (await app.inject({ method: 'POST', url: `/api/inside/vault/my/${vaultLead.id}/call`, headers: { ...managerH, 'content-type': 'application/json' }, payload: {} })).statusCode === 403)
  check('After Recall, Fareed gets 403 on vault:VL-0001 SMS thread', (await app.inject({ method: 'GET', url: '/api/pbx/sms?phone=vault:VL-0001', headers: staffH })).statusCode === 403)

  // 15. Unified Inside Summary white-label, CSP header white-label & WebRTC asset proxy security
  const sumOwner = await app.inject({ method: 'GET', url: '/api/inside/summary', headers: ownerH })
  assert.equal(sumOwner.statusCode, 200)
  const sumOwnerJson = sumOwner.json() as any
  check('Owner /api/inside/summary includes pbx_configured, can_manage_vault, and vault_total_count', sumOwnerJson.pbx_configured === true && sumOwnerJson.permissions.can_manage_vault === true && sumOwnerJson.vault_total_count === 2)
  assertZeroSecrets('GET /api/inside/summary white-label', sumOwner.body, ['zadarma'])
  assertZeroSecrets('HTTP Response Headers (CSP) white-label', sumOwner.headers, ['zadarma'])
  check('WebRTC asset proxy rejects path traversal (400)', (await app.inject({ method: 'GET', url: '/api/pbx/webrtc-assets/..%2F..%2Fetc%2Fpasswd', headers: staffH })).statusCode === 400)
  check('WebRTC asset proxy blocks portal user (403)', (await app.inject({ method: 'GET', url: '/api/pbx/webrtc-assets/v8/js/loader-phone-lib.js', headers: portalH })).statusCode === 403)

  // 16. Caller lookup for a known customer (party) resolves the name and its salesperson instead of failing on a missing column
  const { lookupCrmContactByPhone } = await import('../src/server/integrations/pbx')
  const salespersonId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'haseeb@swk.properties'`)!
  const knownParty = createRecord(getDef('parties'), { name: 'Known Caller LLC', is_customer: true, status: 'Active', phone: '+971 50 765 4321', salesperson_id: salespersonId }, SYSTEM_CTX)
  const callerHit = lookupCrmContactByPhone('+971507654321')
  check('PBX caller lookup matches a customer by phone and returns its salesperson', callerHit.party_id === knownParty.id && callerHit.contact_name === 'Known Caller LLC' && callerHit.owner_user_id === salespersonId)

  console.log(`\nWhite-Label Cloud PBX & Hardcoded Zero-Leak Leads Vault suite passed (${passed} checks).`)
} finally {
  await app.close()
  await new Promise<void>(resolve => mockUpstream.close(() => resolve()))
  try { db.close() } catch { /* ignore */ }
  fs.rmSync(tmpDir, { recursive: true, force: true })
}
