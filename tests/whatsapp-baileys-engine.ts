import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-wa-engine-'))
process.env.APP_SECRET = 'test-wa-engine-secret-0123456789abcdef'
process.env.DEMO_ENABLED = 'false'

type EvHandler = (...args: any[]) => any

class FakeBaileysSocket {
  handlers = new Map<string, Set<EvHandler>>()
  sent: { jid: string; content: any }[] = []
  ended = false
  loggedOut = false
  pairingRequests: string[] = []
  lidMap = new Map<string, string>()

  ev = {
    on: (event: string, fn: EvHandler) => {
      if (!this.handlers.has(event)) this.handlers.set(event, new Set())
      this.handlers.get(event)!.add(fn)
    },
    off: (event: string, fn: EvHandler) => {
      this.handlers.get(event)?.delete(fn)
    },
  }

  signalRepository = {
    lidMapping: {
      getPNForLID: async (lid: string) => this.lidMap.get(lid) ?? null,
    },
  }

  user: { id: string; lid?: string; name?: string } | undefined

  emit(event: string, payload: any) {
    for (const fn of this.handlers.get(event) ?? []) {
      void fn(payload)
    }
  }

  async sendMessage(jid: string, content: any) {
    this.sent.push({ jid, content })
    return { key: { id: `mock-msg-${this.sent.length}`, remoteJid: jid, fromMe: true } }
  }

  async requestPairingCode(phone: string) {
    this.pairingRequests.push(phone)
    return 'ABCD1234'
  }

  end() {
    this.ended = true
  }

  async logout() {
    this.loggedOut = true
    this.ended = true
  }
}

async function main() {
  const { q, runInDb, openDatabase, isPg, openPg } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { setSettings } = await import('../src/server/settings')
  const { createVaultLead } = await import('../src/server/domain/lead-vault')

  syncSchema()
  await seedReference()

  const owner = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'shabib@swk.properties'`)!
  const fareed = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'fareed@swk.rent'`)!
  const talha = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'talha@swk.properties'`)!

  const mod = await import('../src/server/integrations/whatsapp-baileys')

  // 1. Encrypted DB auth state round-trip + zero plaintext storage
  const testSess = mod.getOrCreateUserSession(owner.id, 'Shabib Personal')
  {
    const auth = await mod.useEncryptedDbAuthState(testSess.id)
    auth.state.creds.me = { id: '971501000001:1@s.whatsapp.net', name: 'Shabib' }
    auth.state.creds.registered = true
    await auth.saveCreds()
    await auth.state.keys.set({
      'pre-key': {
        '1': { public: new Uint8Array([1, 2, 3, 4]), private: new Uint8Array([9, 8, 7, 6]) },
      },
    })
    const rawRows = q.all<{ key_type: string; value_enc: string }>(
      `SELECT key_type, value_enc FROM wa_baileys_auth_keys WHERE session_id = ?`,
      testSess.id,
    )
    assert.ok(rawRows.length >= 2, 'saved creds + pre-key rows')
    for (const r of rawRows) {
      assert.ok(r.value_enc.startsWith('enc:v1:'), `row ${r.key_type} must be AES-256-GCM encrypted`)
      assert.ok(!r.value_enc.includes('971501000001'), 'no plaintext phone number in encrypted auth row')
    }
    const reloaded = await mod.useEncryptedDbAuthState(testSess.id)
    assert.equal(reloaded.state.creds.me?.id, '971501000001:1@s.whatsapp.net')
    const keys = await reloaded.state.keys.get('pre-key', ['1'])
    assert.deepEqual(Array.from(keys['1']!.public), [1, 2, 3, 4])
  }

  // 2. Corrupted/rotated APP_SECRET handling (Review Focus #2)
  {
    const badSess = mod.getOrCreateUserSession(talha.id, 'Talha Corrupt')
    q.run(
      `INSERT INTO wa_baileys_auth_keys (session_id, key_type, key_id, value_enc, updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(session_id, key_type, key_id) DO UPDATE SET value_enc = excluded.value_enc`,
      badSess.id, 'creds', 'main', 'enc:v1:CORRUPTED_CIPHERTEXT', new Date().toISOString(),
    )
    const sockets: FakeBaileysSocket[] = []
    mod.setBaileysFactoryForTest(() => {
      const s = new FakeBaileysSocket()
      sockets.push(s)
      return s as any
    })
    const view = await mod.connectSession(badSess.id)
    assert.equal(view.status, 'error', 'corrupt creds marks session error cleanly')
    assert.ok(view.last_error && /decrypt|corrupt|re-link/i.test(view.last_error), `readable error: ${view.last_error}`)
    assert.equal(sockets.length, 0, 'does not open socket on corrupt creds')
    await mod.disconnectSession(badSess.id, { logout: true })
  }

  // 3. QR generation, Pairing Code, and concurrent connect coalescing (Review Focus #5)
  const socketsBySession = new Map<number, FakeBaileysSocket[]>()
  mod.setBaileysFactoryForTest((_opts, meta) => {
    const s = new FakeBaileysSocket()
    const arr = socketsBySession.get(meta.sessionId) ?? []
    arr.push(s)
    socketsBySession.set(meta.sessionId, arr)
    return s as any
  })

  await mod.disconnectSession(testSess.id, { logout: true })
  const [c1, c2] = await Promise.all([
    mod.connectSession(testSess.id),
    mod.connectSession(testSess.id),
  ])
  assert.equal(c1.id, c2.id)
  assert.equal((socketsBySession.get(testSess.id) ?? []).length, 1, 'concurrent connects coalesce to 1 socket')
  const ownerSock = socketsBySession.get(testSess.id)![0]!
  ownerSock.emit('connection.update', { qr: 'mock-qr-payload-12345' })
  for (let i = 0; i < 40 && mod.getSessionView(testSess.id)?.status !== 'qr'; i++) {
    await new Promise(r => setTimeout(r, 25))
  }
  const qrView = mod.getSessionView(testSess.id)!
  assert.equal(qrView.status, 'qr')
  assert.ok(qrView.qrDataUrl?.startsWith('data:image/png;base64,'), 'QR PNG data URL generated')

  // Connect open transitions to connected + stores phone_digits
  ownerSock.user = { id: '971501000001:4@s.whatsapp.net', name: 'Shabib' }
  ownerSock.emit('connection.update', { connection: 'open' })
  await new Promise(r => setTimeout(r, 40))
  const openView = mod.getSessionView(testSess.id)!
  assert.equal(openView.status, 'connected')
  assert.equal(openView.phone_digits, '971501000001')

  // Pairing code flow on Fareed's line
  const fareedSess = mod.getOrCreateUserSession(fareed.id, 'Fareed Mobile')
  const pairingView = await mod.connectSession(fareedSess.id, { pairingPhone: '+971 50 100 0004' })
  assert.equal(pairingView.pairingCode, 'ABCD1234')
  const fareedSock = socketsBySession.get(fareedSess.id)!.at(-1)!
  assert.deepEqual(fareedSock.pairingRequests, ['971501000004'])
  fareedSock.user = { id: '971501000004:2@s.whatsapp.net', name: 'Fareed' }
  fareedSock.emit('connection.update', { connection: 'open' })
  await new Promise(r => setTimeout(r, 40))

  // 4. Demo workspace guard
  {
    const demoPath = path.join(os.tmpdir(), `swk-demo-wa-${Date.now()}.db`)
    const demoDb = isPg ? openPg(`swk_demo_wa_${Date.now()}`) : openDatabase(demoPath)
    let demoBlocked = false
    try {
      await runInDb(demoDb, async () => {
        syncSchema()
        try {
          await mod.connectSession(testSess.id)
        } catch (e: any) {
          demoBlocked = /demo/i.test(String(e?.message ?? e))
        }
      })
    } finally {
      if (isPg) {
        try { (demoDb as any).dropSchema?.() } catch { /* ignore */ }
      } else {
        demoDb.close()
        for (const p of [demoPath, `${demoPath}-wal`, `${demoPath}-shm`]) {
          try { fs.rmSync(p, { force: true }) } catch { /* ignore */ }
        }
      }
    }
    assert.equal(demoBlocked, true, 'Baileys connect blocked in demo workspace')
  }

  // 5. Runtime LRU standby eviction at wa_baileys_max_active = 2 + wake-on-send
  setSettings({ wa_baileys_max_active: 2, wa_auto_leads: true, wa_staff_bot: true })
  const talhaSess = mod.getOrCreateUserSession(talha.id, 'Talha Personal')
  await mod.connectSession(talhaSess.id)
  const talhaSock = socketsBySession.get(talhaSess.id)!.at(-1)!
  talhaSock.user = { id: '971501000003:1@s.whatsapp.net', name: 'Talha' }
  talhaSock.emit('connection.update', { connection: 'open' })
  await new Promise(r => setTimeout(r, 40))
  // Owner is pinned -> Fareed (oldest personal_crm) must be evicted to 'sleeping', NOT Owner!
  assert.equal(mod.getSessionView(testSess.id)!.status, 'connected', 'Owner session stays pinned')
  assert.equal(mod.getSessionView(fareedSess.id)!.status, 'sleeping', 'oldest personal_crm evicted to sleeping')
  assert.equal(mod.getSessionView(talhaSess.id)!.status, 'connected', 'new staff session connected')

  // Pinned-cap rejection when ALL slots are pinned (company + Owner = 2)
  const compSess = mod.getOrCreateCompanySession('SWK Main Desk')
  await mod.connectSession(compSess.id)
  const compSock = socketsBySession.get(compSess.id)!.at(-1)!
  compSock.user = { id: '971509999999:1@s.whatsapp.net', name: 'SWK Desk' }
  compSock.emit('connection.update', { connection: 'open' })
  await new Promise(r => setTimeout(r, 40))
  assert.equal(mod.getSessionView(talhaSess.id)!.status, 'sleeping', 'Talha evicted so Company Desk connects')

  // Trying to connect a 3rd pinned line fails with 429
  mod.updateSessionConfig(talhaSess.id, { privacy_mode: 'company_full', mode_locked: 1 })
  let capErrStatus = 0
  try {
    await mod.connectSession(talhaSess.id)
  } catch (e: any) {
    capErrStatus = e?.status || e?.statusCode || 0
  }
  assert.equal(capErrStatus, 429, 'all pinned slots full returns 429')

  // Raise cap to 8 so all sessions can run for inbound/privacy tests
  setSettings({ wa_baileys_max_active: 8 })
  mod.updateSessionConfig(talhaSess.id, { privacy_mode: 'personal_crm', mode_locked: 0 })
  await mod.connectSession(fareedSess.id)
  const fareedSock2 = socketsBySession.get(fareedSess.id)!.at(-1)!
  fareedSock2.user = { id: '971501000004:2@s.whatsapp.net', name: 'Fareed' }
  fareedSock2.emit('connection.update', { connection: 'open' })
  await new Promise(r => setTimeout(r, 40))

  // 6. Inbound filtering (groups/broadcasts/newsletters ignored) + LID normalization (Review Focus #1)
  const now = new Date().toISOString()
  const leadId = q.insert(
    `INSERT INTO leads (lead_no, company, contact_name, phone, status, owner_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    'L-LID-1', 'Marina Buyer', 'Ali Buyer', '050 123 4567', 'New', fareed.id, now, now,
  )
  fareedSock2.emit('messages.upsert', {
    type: 'notify',
    messages: [
      { key: { id: 'grp-1', remoteJid: '120363000000@g.us', fromMe: false }, message: { conversation: 'Group noise' } },
      { key: { id: 'st-1', remoteJid: 'status@broadcast', fromMe: false }, message: { conversation: 'Status noise' } },
      { key: { id: 'nl-1', remoteJid: '12345@newsletter', fromMe: false }, message: { conversation: 'Channel noise' } },
      { key: { id: 'fam-1', remoteJid: '971551112222@s.whatsapp.net', fromMe: false }, pushName: 'Mom', message: { conversation: 'Dinner at 8' } },
      { key: { id: 'lid-1', remoteJid: '999888777@lid', remoteJidAlt: '971501234567@s.whatsapp.net', fromMe: false }, pushName: 'Ali Buyer', message: { conversation: 'Interested in Marina 2BR' } },
    ],
  })
  await new Promise(r => setTimeout(r, 60))

  const fareedMsgs = q.all<any>(`SELECT wa_id, body, crm_synced, lead_id FROM whatsapp_messages WHERE session_id = ? ORDER BY id`, fareedSess.id)
  assert.equal(fareedMsgs.length, 2, 'only the 2 1-to-1 chats stored (groups/broadcasts/newsletters ignored)')
  assert.equal(fareedMsgs[0].wa_id, '971551112222')
  assert.equal(Number(fareedMsgs[0].crm_synced), 0, 'unknown personal sender is crm_synced=0')
  assert.equal(Number(q.val<number>(`SELECT COUNT(*) FROM leads WHERE phone LIKE '%551112222%'`) ?? 0), 0, 'personal_crm NEVER auto-creates junk leads')
  assert.equal(fareedMsgs[1].wa_id, '971501234567', 'LID resolved via remoteJidAlt')
  assert.equal(Number(fareedMsgs[1].crm_synced), 1, 'CRM-matched lead (050 123 4567) is crm_synced=1')
  assert.equal(Number(fareedMsgs[1].lead_id), leadId)

  // 7. Immutability on mode switch: switching Fareed to company_full keeps old fam-1 row crm_synced=0, new msgs get crm_synced=1
  mod.updateSessionConfig(fareedSess.id, { privacy_mode: 'company_full' })
  fareedSock2.emit('messages.upsert', {
    type: 'notify',
    messages: [
      { key: { id: 'after-mode-1', remoteJid: '971553334444@s.whatsapp.net', fromMe: false }, pushName: 'New Client', message: { conversation: 'Looking for villa' } },
    ],
  })
  await new Promise(r => setTimeout(r, 60))
  const oldFam = q.get<any>(`SELECT crm_synced FROM whatsapp_messages WHERE wa_message_id = 'fam-1'`)
  const newCli = q.get<any>(`SELECT crm_synced FROM whatsapp_messages WHERE wa_message_id = 'after-mode-1'`)
  assert.equal(Number(oldFam.crm_synced), 0, 'old personal chat stays permanently crm_synced=0 after mode flip')
  assert.equal(Number(newCli.crm_synced), 1, 'new message after company_full switch gets crm_synced=1')
  mod.updateSessionConfig(fareedSess.id, { privacy_mode: 'personal_crm' })

  // 8. Leads Vault interception applies ONLY on company / company_full lines, NOT Owner's personal_crm phone
  const vault = createVaultLead(owner as any, {
    client_name: 'VIP Vault Investor',
    phone: '+971529998877',
    assigned_user_id: talha.id,
    send_chat_dm: false,
  })
  // Owner chats with VIP on Owner's personal_crm line -> must NOT become vault:VL-... and must NOT notify Talha
  const talhaNotifsBefore = Number(q.val<number>(`SELECT COUNT(*) FROM notifications WHERE user_id = ?`, talha.id) ?? 0)
  ownerSock.emit('messages.upsert', {
    type: 'notify',
    messages: [
      { key: { id: 'owner-vip-1', remoteJid: '971529998877@s.whatsapp.net', fromMe: false }, pushName: 'VIP', message: { conversation: 'Private hello Shabib' } },
    ],
  })
  await new Promise(r => setTimeout(r, 60))
  const ownerVipRow = q.get<any>(`SELECT wa_id, crm_synced FROM whatsapp_messages WHERE wa_message_id = 'owner-vip-1'`)
  assert.equal(ownerVipRow.wa_id, '971529998877', 'Owner personal line does NOT vault-intercept VIP')
  assert.equal(Number(ownerVipRow.crm_synced), 0, 'Owner personal VIP chat stays private')
  assert.equal(Number(q.val<number>(`SELECT COUNT(*) FROM notifications WHERE user_id = ?`, talha.id) ?? 0), talhaNotifsBefore, 'assigned agent NOT notified of Owner private chat')

  // Same VIP texts Company Desk SIM -> MUST be vault-intercepted and notify Talha
  compSock.emit('messages.upsert', {
    type: 'notify',
    messages: [
      { key: { id: 'comp-vip-1', remoteJid: '971529998877@s.whatsapp.net', fromMe: false }, pushName: 'VIP', message: { conversation: 'Please send brochure' } },
    ],
  })
  await new Promise(r => setTimeout(r, 60))
  const compVipRow = q.get<any>(`SELECT wa_id, crm_synced FROM whatsapp_messages WHERE wa_message_id = 'comp-vip-1'`)
  assert.equal(compVipRow.wa_id, `vault:${vault.vault_ref}`, 'Company line intercepts Vault Lead as masked token')
  assert.equal(Number(compVipRow.crm_synced), 1)
  assert.equal(Number(q.val<number>(`SELECT COUNT(*) FROM notifications WHERE user_id = ?`, talha.id) ?? 0) > talhaNotifsBefore, true, 'assigned agent notified on Company line')

  // 9. Owner self-chat: plain personal notes ignored; explicit command triggers 1 reply; echoed bot msg ID does NOT loop (Review Focus #3)
  const sentBefore = ownerSock.sent.length
  ownerSock.emit('messages.upsert', {
    type: 'notify',
    messages: [{ key: { id: 'self-note-1', remoteJid: '971501000001@s.whatsapp.net', fromMe: true }, message: { conversation: 'Remember to buy coffee' } }],
  })
  await new Promise(r => setTimeout(r, 60))
  assert.equal(ownerSock.sent.length, sentBefore, 'personal self-note does not trigger bot')

  ownerSock.emit('messages.upsert', {
    type: 'notify',
    messages: [{ key: { id: 'self-cmd-1', remoteJid: '971501000001@s.whatsapp.net', fromMe: true }, message: { conversation: 'leads' } }],
  })
  await new Promise(r => setTimeout(r, 80))
  assert.equal(ownerSock.sent.length, sentBefore + 1, 'explicit "leads" self-chat command triggers 1 reply')
  const botEchoId = `mock-msg-${ownerSock.sent.length}`
  ownerSock.emit('messages.upsert', {
    type: 'notify',
    messages: [{ key: { id: botEchoId, remoteJid: '971501000001@s.whatsapp.net', fromMe: true }, message: { conversation: 'leads' } }],
  })
  await new Promise(r => setTimeout(r, 60))
  assert.equal(ownerSock.sent.length, sentBefore + 1, 'bot own echoed message ID never triggers recursive loop')

  // 10. Anti-ban outbound rate throttle (20/min)
  let throttled = false
  for (let i = 0; i < 25; i++) {
    const res = await mod.sendViaBaileys(compSess.id, '971500000123', `Ping ${i}`)
    if (!res.ok && /rate limit/i.test(res.error || '')) {
      throttled = true
      break
    }
  }
  assert.equal(throttled, true, 'outbound rate throttle enforces 20/min cap')

  await mod.shutdownBaileysSessions()
  assert.equal(ownerSock.ended, true, 'shutdown closes socket cleanly')
  assert.equal(ownerSock.loggedOut, false, 'shutdown does NOT log out device')

  console.log('whatsapp-baileys-engine OK')
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
