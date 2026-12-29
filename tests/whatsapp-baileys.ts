import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-wa-api-'))
process.env.APP_SECRET = 'test-wa-api-secret-0123456789abcdef'
process.env.DEMO_ENABLED = 'false'

type EvHandler = (...args: any[]) => any
class FakeSocket {
  handlers = new Map<string, Set<EvHandler>>()
  sent: { jid: string; text: string }[] = []
  user: { id: string; name?: string } | undefined
  ev = {
    on: (e: string, fn: EvHandler) => { if (!this.handlers.has(e)) this.handlers.set(e, new Set()); this.handlers.get(e)!.add(fn) },
    off: (e: string, fn: EvHandler) => { this.handlers.get(e)?.delete(fn) },
  }
  emit(e: string, payload: any) { for (const fn of this.handlers.get(e) ?? []) void fn(payload) }
  async sendMessage(jid: string, content: any) {
    this.sent.push({ jid, text: String(content?.text ?? '') })
    return { key: { id: `api-msg-${this.sent.length}`, remoteJid: jid, fromMe: true } }
  }
  async requestPairingCode() { return '88776655' }
  end() {}
  async logout() {}
}

async function main() {
  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { createVaultLead } = await import('../src/server/domain/lead-vault')
  const baileys = await import('../src/server/integrations/whatsapp-baileys')

  syncSchema()
  await seedReference()
  const pw = 'SwkWaApiTest-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))

  // Create a client portal user
  const now = new Date().toISOString()
  const portalParty = q.insert(`INSERT INTO parties (code, name, is_customer, status, created_at, updated_at) VALUES (?,?,?,?,?,?)`, 'C-PORT-1', 'Portal Client', 1, 'Active', now, now)
  const portalRole = q.val<number>(`SELECT id FROM roles WHERE lower(name) LIKE '%portal%' OR lower(name) LIKE '%client%' LIMIT 1`) ?? q.val<number>(`SELECT MIN(id) FROM roles`)!
  q.insert(`INSERT INTO users (email, name, password_hash, role_id, party_id, active, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,1,0,?,?)`,
    'client@example.com', 'Portal Client', hashPassword(pw), portalRole, portalParty, now, now)

  const sockets = new Map<number, FakeSocket>()
  baileys.setBaileysFactoryForTest((_cfg, meta) => {
    const s = new FakeSocket()
    sockets.set(meta.sessionId, s)
    return s as any
  })

  const app = await buildApp()
  await app.ready()

  const login = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email, password: pw } })
    assert.equal(r.statusCode, 200, `login ${email}: ${r.body}`)
    return { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  }
  const loginWeb = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'x-swk-client': 'web' }, payload: { email, password: pw } })
    assert.equal(r.statusCode, 200, `loginWeb ${email}: ${r.body}`)
    const cookie = String(r.headers['set-cookie'] ?? '').split(';')[0]
    return { cookie, 'x-swk-client': 'web' }
  }

  const ownerH = await login('shabib@swk.properties')
  const adminH = await login('admin@swk.properties')
  const mgrH = await login('haseeb@swk.properties')
  const rexH = await login('rex@swk.properties')
  const fareedH = await login('fareed@swk.rent')
  const talhaH = await login('talha@swk.properties')
  const portalH = await loginWeb('client@example.com')

  const owner = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'shabib@swk.properties'`)!
  const fareed = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'fareed@swk.rent'`)!
  const talha = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'talha@swk.properties'`)!

  // 1. Client Portal blocked from all Baileys & Briefings endpoints
  assert.equal((await app.inject({ method: 'GET', url: '/api/whatsapp/baileys/status', headers: portalH })).statusCode, 403)
  assert.equal((await app.inject({ method: 'POST', url: '/api/whatsapp/baileys/connect', headers: portalH, payload: {} })).statusCode, 403)
  assert.equal((await app.inject({ method: 'GET', url: '/api/whatsapp/briefings/config', headers: portalH })).statusCode, 403)

  // 2. Restricted Staff (Fareed) links own phone via QR & sends without crm:edit
  const fConn = await app.inject({ method: 'POST', url: '/api/whatsapp/baileys/connect', headers: fareedH, payload: { slot: 'mine' } })
  assert.equal(fConn.statusCode, 200, fConn.body)
  const fareedSessId = fConn.json().session.id
  const fSock = sockets.get(fareedSessId)!
  fSock.emit('connection.update', { qr: 'fareed-qr-123' })
  for (let i = 0; i < 40 && baileys.getSessionView(fareedSessId)?.status !== 'qr'; i++) await new Promise(r => setTimeout(r, 25))
  const fStat = await app.inject({ method: 'GET', url: '/api/whatsapp/baileys/status', headers: fareedH })
  assert.equal(fStat.statusCode, 200)
  assert.ok(fStat.json().mySession.qrDataUrl?.startsWith('data:image/png;base64,'), 'QR returned in status')

  fSock.user = { id: '971501000004:1@s.whatsapp.net', name: 'Fareed' }
  fSock.emit('connection.update', { connection: 'open' })
  await new Promise(r => setTimeout(r, 30))

  // Seed CRM lead + inbound private & CRM messages on Fareed's personal_crm phone
  q.insert(`INSERT INTO leads (lead_no, company, contact_name, phone, status, owner_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    'L-F-1', 'Downtown Investor', 'Zaid', '+971505551111', 'New', fareed.id, now, now)
  fSock.emit('messages.upsert', {
    type: 'notify',
    messages: [
      { key: { id: 'f-priv-1', remoteJid: '971559990001@s.whatsapp.net', fromMe: false }, pushName: 'Brother', message: { conversation: 'PRIVATE_FAMILY_HELLO' } },
      { key: { id: 'f-crm-1', remoteJid: '971505551111@s.whatsapp.net', fromMe: false }, pushName: 'Zaid', message: { conversation: 'CRM_DOWNTOWN_ENQUIRY' } },
    ],
  })
  await new Promise(r => setTimeout(r, 60))

  // Fareed sees both in scope=mine and can send on scope=mine without crm:edit
  const fMine = await app.inject({ method: 'GET', url: '/api/whatsapp/threads?scope=mine', headers: fareedH })
  assert.equal(fMine.statusCode, 200, fMine.body)
  assert.equal(fMine.json().threads.length, 2)
  const fSend = await app.inject({ method: 'POST', url: '/api/whatsapp/send', headers: fareedH, payload: { to: '971505551111', text: 'Hi Zaid, sending floor plan', scope: 'mine' } })
  assert.equal(fSend.statusCode, 200, fSend.body)
  assert.equal(fSend.json().ok, true)

  // Even when Owner disables crm.whatsapp for Staff role in RBAC Matrix, Fareed's personal linking & scope=mine still work while scope=company is 403
  const { saveRoleOverrides } = await import('../src/server/lib/rbac-enforce')
  saveRoleOverrides({ 'Staff (Attendance & General)': { 'crm.whatsapp': false } })
  assert.equal((await app.inject({ method: 'GET', url: '/api/whatsapp/baileys/status', headers: fareedH })).statusCode, 200)
  assert.equal((await app.inject({ method: 'GET', url: '/api/whatsapp/threads?scope=mine', headers: fareedH })).statusCode, 200)
  assert.equal((await app.inject({ method: 'GET', url: '/api/whatsapp/threads?scope=company', headers: fareedH })).statusCode, 403)
  saveRoleOverrides({})

  // 3. Owner, Admin & Manager see Fareed's CRM chat on scope=company (with line badge) and NEVER see PRIVATE_FAMILY_HELLO
  for (const [label, h] of [['owner', ownerH], ['admin', adminH], ['manager', mgrH]] as const) {
    const r = await app.inject({ method: 'GET', url: '/api/whatsapp/threads?scope=company', headers: h })
    assert.equal(r.statusCode, 200, `${label} scope=company`)
    const ids = (r.json().threads ?? []).map((t: any) => t.wa_id)
    assert.ok(ids.includes('971505551111'), `${label} sees Fareed CRM chat`)
    assert.ok(!ids.includes('971559990001'), `${label} NEVER sees Fareed private chat`)
    const crmThread = r.json().threads.find((t: any) => t.wa_id === '971505551111')
    assert.ok(crmThread.line_label, `${label} sees source line label badge`)
  }

  // 4. Late CRM lead opt-in sync-thread
  q.insert(`INSERT INTO leads (lead_no, company, contact_name, phone, status, owner_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    'L-F-2', 'Late Lead', 'Brother Referral', '+971559990001', 'New', fareed.id, now, now)
  const syncRes = await app.inject({ method: 'POST', url: '/api/whatsapp/baileys/sync-thread', headers: fareedH, payload: { waId: '971559990001' } })
  assert.equal(syncRes.statusCode, 200, syncRes.body)
  assert.ok(syncRes.json().updated >= 1)
  const afterSync = await app.inject({ method: 'GET', url: '/api/whatsapp/threads?scope=company', headers: ownerH })
  assert.ok((afterSync.json().threads ?? []).some((t: any) => t.wa_id === '971559990001'), 'opted-in thread now appears in CRM')

  // 5. Owner locks Talha's line to company_full -> Talha cannot downgrade; Owner/Admin CAN view & reply; Manager is view-only; Manager blocked from Owner & Rex lines
  const tConn = await app.inject({ method: 'POST', url: '/api/whatsapp/baileys/connect', headers: talhaH, payload: { slot: 'mine' } })
  const talhaSessId = tConn.json().session.id
  sockets.get(talhaSessId)!.user = { id: '971501000003:1@s.whatsapp.net', name: 'Talha' }
  sockets.get(talhaSessId)!.emit('connection.update', { connection: 'open' })

  const lockRes = await app.inject({ method: 'PATCH', url: `/api/whatsapp/baileys/session/${talhaSessId}`, headers: ownerH, payload: { privacy_mode: 'company_full', mode_locked: true } })
  assert.equal(lockRes.statusCode, 200, lockRes.body)
  assert.equal(lockRes.json().session.mode_locked, 1)
  assert.equal(lockRes.json().session.privacy_mode, 'company_full')

  const tDowngrade = await app.inject({ method: 'PATCH', url: `/api/whatsapp/baileys/session/${talhaSessId}`, headers: talhaH, payload: { privacy_mode: 'personal_crm' } })
  assert.equal(tDowngrade.statusCode, 403, 'staff cannot downgrade locked Company SIM')

  sockets.get(talhaSessId)!.emit('messages.upsert', {
    type: 'notify',
    messages: [{ key: { id: 't-comp-1', remoteJid: '971521112233@s.whatsapp.net', fromMe: false }, pushName: 'Marina Client', message: { conversation: 'Can we view today?' } }],
  })
  await new Promise(r => setTimeout(r, 60))

  // Owner views & replies directly from Talha's Company SIM (User Decision #1)
  const oTalha = await app.inject({ method: 'GET', url: `/api/whatsapp/threads?scope=session:${talhaSessId}`, headers: ownerH })
  assert.equal(oTalha.statusCode, 200)
  assert.equal(oTalha.json().can_reply, true)
  assert.ok(oTalha.json().threads.some((t: any) => t.wa_id === '971521112233'))
  const oReply = await app.inject({ method: 'POST', url: '/api/whatsapp/send', headers: ownerH, payload: { to: '971521112233', text: 'Owner replying via Company SIM', session_id: talhaSessId } })
  assert.equal(oReply.statusCode, 200, oReply.body)
  assert.equal(oReply.json().ok, true)
  assert.ok(sockets.get(talhaSessId)!.sent.some(m => m.text.includes('Owner replying via Company SIM')), 'sent through Talha Company SIM')

  // Manager Haseeb can VIEW Talha's Company SIM (managed staff) with can_reply=false, and gets 403 trying to send from it
  const mTalha = await app.inject({ method: 'GET', url: `/api/whatsapp/threads?scope=session:${talhaSessId}`, headers: mgrH })
  assert.equal(mTalha.statusCode, 200)
  assert.equal(mTalha.json().can_reply, false, 'Manager is view-only on staff Company SIM')
  const mReply = await app.inject({ method: 'POST', url: '/api/whatsapp/send', headers: mgrH, payload: { to: '971521112233', text: 'Manager trying to send', session_id: talhaSessId } })
  assert.equal(mReply.statusCode, 403, 'Manager cannot send from staff Company SIM')

  // Connect Owner & Rex lines -> Manager Haseeb MUST get 403 trying to view Owner's or Rex's session
  const oConn = await app.inject({ method: 'POST', url: '/api/whatsapp/baileys/connect', headers: ownerH, payload: { slot: 'mine' } })
  const ownerSessId = oConn.json().session.id
  sockets.get(ownerSessId)!.user = { id: '971501000001:1@s.whatsapp.net', name: 'Shabib' }
  sockets.get(ownerSessId)!.emit('connection.update', { connection: 'open' })
  const rConn = await app.inject({ method: 'POST', url: '/api/whatsapp/baileys/connect', headers: rexH, payload: { slot: 'mine' } })
  const rexSessId = rConn.json().session.id
  sockets.get(rexSessId)!.user = { id: '447704302019:1@s.whatsapp.net', name: 'Rex' }
  sockets.get(rexSessId)!.emit('connection.update', { connection: 'open' })

  assert.equal((await app.inject({ method: 'GET', url: `/api/whatsapp/threads?scope=session:${ownerSessId}`, headers: mgrH })).statusCode, 403, 'Manager blocked from Owner session')
  assert.equal((await app.inject({ method: 'GET', url: `/api/whatsapp/threads?scope=session:${rexSessId}`, headers: mgrH })).statusCode, 403, 'Manager blocked from Rex session')

  // 6. Briefings config validation (Review Focus #5) & send-now
  assert.equal((await app.inject({ method: 'GET', url: '/api/whatsapp/briefings/config', headers: mgrH })).statusCode, 403, 'Manager cannot open Owner briefings config')
  assert.equal((await app.inject({ method: 'PUT', url: '/api/whatsapp/briefings/config', headers: ownerH, payload: { morning_time: '25:99' } })).statusCode, 400, 'invalid HH:MM rejected')
  assert.equal((await app.inject({ method: 'PUT', url: '/api/whatsapp/briefings/config', headers: ownerH, payload: { morning_time: '18:00' } })).statusCode, 400, 'out-of-window morning time rejected')
  const cfgOk = await app.inject({ method: 'PUT', url: '/api/whatsapp/briefings/config', headers: ownerH, payload: { morning_time: '08:15', night_time: '20:45', send_to_owner_self: true } })
  assert.equal(cfgOk.statusCode, 200, cfgOk.body)
  assert.equal(cfgOk.json().morning_time, '08:15')
  assert.equal(cfgOk.json().night_time, '20:45')

  const sendMorning = await app.inject({ method: 'POST', url: '/api/whatsapp/briefings/send-now', headers: ownerH, payload: { kind: 'morning' } })
  assert.equal(sendMorning.statusCode, 200, sendMorning.body)
  assert.equal(sendMorning.json().ok, true)
  const sendNight = await app.inject({ method: 'POST', url: '/api/whatsapp/briefings/send-now', headers: ownerH, payload: { kind: 'night' } })
  assert.equal(sendNight.statusCode, 200, sendNight.body)
  assert.equal(sendNight.json().ok, true)
  assert.equal((await app.inject({ method: 'POST', url: '/api/whatsapp/briefings/send-now', headers: fareedH, payload: { kind: 'morning' } })).statusCode, 403)

  // 7. Unscoped /api/inside/whatsapp/* backwards compatibility for shipped mobile-inside APKs
  const cConn = await app.inject({ method: 'POST', url: '/api/whatsapp/baileys/connect', headers: ownerH, payload: { slot: 'company' } })
  assert.equal(cConn.statusCode, 200, cConn.body)
  const compSessId = cConn.json().session.id
  sockets.get(compSessId)!.user = { id: '971509999999:1@s.whatsapp.net', name: 'SWK Desk' }
  sockets.get(compSessId)!.emit('connection.update', { connection: 'open' })

  const vl = createVaultLead(owner as any, { client_name: 'Inside Vault Client', phone: '+971561112233', assigned_user_id: fareed.id, send_chat_dm: false })
  const insideSend = await app.inject({ method: 'POST', url: '/api/inside/whatsapp/send', headers: fareedH, payload: { to: `vault:${vl.vault_ref}`, text: 'Hello from mobile-inside APK' } })
  assert.equal(insideSend.statusCode, 200, insideSend.body)
  const insideThreads = await app.inject({ method: 'GET', url: '/api/inside/whatsapp/threads', headers: fareedH })
  assert.equal(insideThreads.statusCode, 200)
  assert.ok(insideThreads.json().threads.some((t: any) => t.wa_id === `vault:${vl.vault_ref}`), 'unscoped mobile-inside sees assigned Vault Lead')

  // 8. Independent Review Security Regressions:
  // 8a. C2: Query ?scope=mine cannot bypass body scope=company on POST /send, and /api/inside/whatsapp respects crm.whatsapp
  saveRoleOverrides({ 'Manager': { 'crm.whatsapp': false }, 'Staff (Attendance & General)': { 'crm.whatsapp': false } })
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/whatsapp/send?scope=mine', headers: mgrH, payload: { to: '971505551111', text: 'bypass', scope: 'company' } })).statusCode,
    403,
    'query ?scope=mine must NOT bypass crm.whatsapp for company send body',
  )
  assert.equal(
    (await app.inject({ method: 'GET', url: '/api/inside/whatsapp/threads?scope=company', headers: mgrH })).statusCode,
    403,
    '/api/inside/whatsapp/threads?scope=company blocked when crm.whatsapp is off',
  )
  assert.equal(
    (await app.inject({ method: 'GET', url: '/api/inside/whatsapp/threads?scope=mine', headers: fareedH })).statusCode,
    200,
    '/api/inside/whatsapp/threads?scope=mine stays open when crm.whatsapp is off',
  )
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/inside/whatsapp/send', headers: fareedH, payload: { to: `vault:${vl.vault_ref}`, text: 'Vault still works' } })).statusCode,
    200,
    'blind Vault dispatch over /api/inside/whatsapp/send remains available when crm.whatsapp is off',
  )
  saveRoleOverrides({})

  // 8b. C4: Owner proxy-sending to a Vault Lead raw phone via Talha's staff Company SIM MUST be 403 (never leak Vault phone to staff phone)
  const proxyVaultRes = await app.inject({
    method: 'POST',
    url: '/api/whatsapp/send',
    headers: ownerH,
    payload: { to: '971561112233', text: 'Do not leak to staff phone', session_id: talhaSessId },
  })
  assert.equal(proxyVaultRes.statusCode, 403, 'Owner cannot route Vault Lead real phone through a staff physical SIM')

  // 8c. C3: Manager Haseeb NEVER receives in-app notification for Owner Complete Morning/Night Briefs
  const mgrUser = q.get<any>(`SELECT id FROM users WHERE lower(email) = 'haseeb@swk.properties'`)!
  const mgrBriefNotifs = q.val<number>(
    `SELECT COUNT(*) FROM notifications WHERE user_id = ? AND (title LIKE '%Complete Morning Brief%' OR title LIKE '%Complete Night Brief%')`,
    mgrUser.id,
  ) ?? 0
  assert.equal(mgrBriefNotifs, 0, 'Manager Haseeb must NEVER receive Owner Complete Brief notifications')

  // 8d. C3: Manager Haseeb NEVER sees Admin's company_full chats via scope=company or /api/e/whatsapp_messages
  const aConn = await app.inject({ method: 'POST', url: '/api/whatsapp/baileys/connect', headers: adminH, payload: { slot: 'mine' } })
  const adminSessId = aConn.json().session.id
  sockets.get(adminSessId)!.user = { id: '971501000000:1@s.whatsapp.net', name: 'SWK Admin' }
  sockets.get(adminSessId)!.emit('connection.update', { connection: 'open' })
  await app.inject({ method: 'PATCH', url: `/api/whatsapp/baileys/session/${adminSessId}`, headers: ownerH, payload: { privacy_mode: 'company_full' } })
  sockets.get(adminSessId)!.emit('messages.upsert', {
    type: 'notify',
    messages: [{ key: { id: 'adm-sec-1', remoteJid: '971588887777@s.whatsapp.net', fromMe: false }, pushName: 'Executive VIP', message: { conversation: 'ADMIN_CONFIDENTIAL_LINE' } }],
  })
  await new Promise(r => setTimeout(r, 60))
  const mgrComp = await app.inject({ method: 'GET', url: '/api/whatsapp/threads?scope=company', headers: mgrH })
  assert.ok(!(mgrComp.json().threads ?? []).some((t: any) => t.wa_id === '971588887777'), 'Manager Haseeb cannot see Admin chats in scope=company')
  const mgrCrud = await app.inject({ method: 'GET', url: '/api/e/whatsapp_messages', headers: mgrH })
  assert.ok(!mgrCrud.body.includes('ADMIN_CONFIDENTIAL_LINE'), 'Manager Haseeb cannot see Admin chats in /api/e/whatsapp_messages')

  // 8e. I4 + I8: Staff's own self_note is visible to themselves in scope=mine AND local UAE lead format matches sync-thread
  fSock.emit('messages.upsert', {
    type: 'notify',
    messages: [
      { key: { id: 'f-self-1', remoteJid: '971501000004@s.whatsapp.net', fromMe: true }, message: { conversation: 'MY_PERSONAL_REMINDER_NOTE' } },
      { key: { id: 'f-uae-1', remoteJid: '971509876543@s.whatsapp.net', fromMe: false }, pushName: 'Local Format Buyer', message: { conversation: 'Looking for Creek Harbour' } },
    ],
  })
  await new Promise(r => setTimeout(r, 60))
  const fSelfMsgs = await app.inject({ method: 'GET', url: '/api/whatsapp/thread/971501000004?scope=mine', headers: fareedH })
  assert.equal(fSelfMsgs.statusCode, 200)
  assert.ok((fSelfMsgs.json() as any[]).some((m: any) => m.body === 'MY_PERSONAL_REMINDER_NOTE'), 'Staff sees own self_note in scope=mine')

  q.insert(`INSERT INTO leads (lead_no, company, contact_name, phone, status, owner_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    'L-UAE-LOCAL', 'Creek Buyer', 'Saeed', '050 987 6543', 'New', fareed.id, now, now)
  const syncLocal = await app.inject({ method: 'POST', url: '/api/whatsapp/baileys/sync-thread', headers: fareedH, payload: { waId: '971509876543' } })
  assert.equal(syncLocal.statusCode, 200, `sync-thread local UAE phone failed: ${syncLocal.body}`)
  assert.ok(syncLocal.json().updated >= 1)

  await baileys.shutdownBaileysSessions()
  await app.close()
  console.log('whatsapp-baileys API OK')
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
