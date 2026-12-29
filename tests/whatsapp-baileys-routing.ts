import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-wa-routing-'))
process.env.APP_SECRET = 'test-wa-routing-secret-0123456789abcdef'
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
    return { key: { id: `rt-msg-${this.sent.length}`, remoteJid: jid, fromMe: true } }
  }
  end() {}
  async logout() {}
}

async function main() {
  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { setSettings } = await import('../src/server/settings')
  const { createVaultLead } = await import('../src/server/domain/lead-vault')
  const { getDef, insertRow } = await import('../src/server/engine')
  const wa = await import('../src/server/integrations/whatsapp')
  const baileys = await import('../src/server/integrations/whatsapp-baileys')

  syncSchema()
  await seedReference()
  const pw = 'SwkRoutingTest-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))

  const owner = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'shabib@swk.properties'`)!
  const fareed = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'fareed@swk.rent'`)!
  const talha = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'talha@swk.properties'`)!
  const rex = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'rex@swk.properties'`)!

  const sockets = new Map<number, FakeSocket>()
  baileys.setBaileysFactoryForTest((_cfg, meta) => {
    const s = new FakeSocket()
    sockets.set(meta.sessionId, s)
    return s as any
  })

  // Connect Owner personal line AND Talha company_full SIM (NO dedicated 'company' slot yet!)
  const ownerSess = baileys.getOrCreateUserSession(owner.id, 'Owner Phone')
  await baileys.connectSession(ownerSess.id)
  sockets.get(ownerSess.id)!.user = { id: '971501000001:1@s.whatsapp.net' }
  sockets.get(ownerSess.id)!.emit('connection.update', { connection: 'open' })

  const talhaSess = baileys.getOrCreateUserSession(talha.id, 'Talha Company SIM')
  baileys.updateSessionConfig(talhaSess.id, { privacy_mode: 'company_full', mode_locked: 1 })
  await baileys.connectSession(talhaSess.id)
  sockets.get(talhaSess.id)!.user = { id: '971501000003:1@s.whatsapp.net' }
  sockets.get(talhaSess.id)!.emit('connection.update', { connection: 'open' })

  // 1. company_only MUST fail when only Owner personal or employee company_full SIM is connected
  assert.equal(wa.waConfigured(), false, 'Cloud API is not configured')
  assert.equal(wa.waCompanyRelayConfigured(), false, 'No dedicated Company SIM connected yet')
  assert.equal(wa.waAnyConfigured(owner.id), true, 'Owner has linked Baileys line')

  const blocked = await wa.sendWhatsApp('971501234567', 'Blind Vault hello', { transportScope: 'company_only' })
  assert.equal(blocked.ok, false, 'company_only refuses to fall back to Owner or staff SIM')
  assert.equal(sockets.get(ownerSess.id)!.sent.length, 0, 'Owner phone untouched')
  assert.equal(sockets.get(talhaSess.id)!.sent.length, 0, 'Staff SIM untouched')

  // 2. Connect dedicated Company Desk slot -> company_only, blind Vault, and overdueReminders succeed!
  const compSess = baileys.getOrCreateCompanySession('SWK Main Company SIM')
  await baileys.connectSession(compSess.id)
  sockets.get(compSess.id)!.user = { id: '971509999999:1@s.whatsapp.net' }
  sockets.get(compSess.id)!.emit('connection.update', { connection: 'open' })

  assert.equal(wa.waConfigured(), false, 'waConfigured remains Cloud API only')
  assert.equal(wa.waCompanyRelayConfigured(), true, 'Dedicated Company SIM enables company relay')

  const okComp = await wa.sendWhatsApp('971501234567', 'Company official message', { transportScope: 'company_only' })
  assert.equal(okComp.ok, true)
  assert.equal(okComp.transport, 'baileys')
  assert.equal(sockets.get(compSess.id)!.sent.length, 1, 'sent through dedicated Company SIM')

  // Automated overdueReminders over dedicated Company SIM when wa_baileys_allow_automations=true
  setSettings({ wa_auto_overdue: true, wa_baileys_allow_automations: true })
  const now = new Date().toISOString()
  const partyId = q.insert(`INSERT INTO parties (code, name, is_customer, status, phone, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`, 'C-OVR-1', 'Overdue Client', 1, 'Active', '+971508887766', now, now)
  q.insert(`INSERT INTO contacts (party_id, name, mobile, created_at, updated_at) VALUES (?,?,?,?,?)`, partyId, 'Overdue Client', '+971508887766', now, now)
  q.insert(`INSERT INTO invoices (invoice_no, doc_type, party_id, invoice_date, due_date, currency, ex_rate, status, subtotal, vat_total, total, paid_amount, balance, base_total, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    'INV-OVR-1', 'Tax Invoice', partyId, '2026-01-01', '2026-01-15', 'AED', 1, 'Posted', 100000, 5000, 105000, 0, 105000, 105000, now, now)
  await wa.overdueReminders()
  assert.ok(sockets.get(compSess.id)!.sent.some(m => m.jid.startsWith('971508887766')), 'overdueReminders sent via dedicated Company SIM')

  // 3. stampExistingCommsForVaultLead MUST skip personal_crm rows and stamp Cloud API + company_full rows
  const fareedSess = baileys.getOrCreateUserSession(fareed.id, 'Fareed Personal')
  const stampPhone = '971547776655'
  const personalRowId = insertRow(getDef('whatsapp_messages'), {
    at: now, direction: 'in', wa_id: stampPhone, contact_name: 'Private Friend', body: 'Personal chat before vault',
    status: 'received', origin: 'unknown', session_id: fareedSess.id, owner_user_id: fareed.id, crm_synced: 0, transport: 'baileys',
  })
  const ownerPersonalRowId = insertRow(getDef('whatsapp_messages'), {
    at: now, direction: 'in', wa_id: stampPhone, contact_name: 'VIP Friend', body: 'Owner private chat before vault',
    status: 'received', origin: 'unknown', session_id: ownerSess.id, owner_user_id: owner.id, crm_synced: 0, transport: 'baileys',
  })
  const compRowId = insertRow(getDef('whatsapp_messages'), {
    at: now, direction: 'in', wa_id: stampPhone, contact_name: 'Client on Desk', body: 'Company inquiry before vault',
    status: 'received', origin: 'unknown', session_id: compSess.id, owner_user_id: null, crm_synced: 1, transport: 'baileys',
  })
  const cloudRowId = insertRow(getDef('whatsapp_messages'), {
    at: now, direction: 'in', wa_id: stampPhone, contact_name: 'Client on Cloud', body: 'Cloud inquiry before vault',
    status: 'received', origin: 'unknown', session_id: null, owner_user_id: null, crm_synced: 1, transport: 'cloud_api',
  })
  const vaultLead = createVaultLead(owner as any, { client_name: 'Vaulted VIP', phone: '+' + stampPhone, assigned_user_id: talha.id, send_chat_dm: false })
  assert.equal(q.val<string>(`SELECT wa_id FROM whatsapp_messages WHERE id = ?`, personalRowId), stampPhone, 'Fareed personal_crm row NOT stamped')
  assert.equal(q.val<string>(`SELECT wa_id FROM whatsapp_messages WHERE id = ?`, ownerPersonalRowId), stampPhone, 'Owner personal_crm row NOT stamped')
  assert.equal(q.val<string>(`SELECT wa_id FROM whatsapp_messages WHERE id = ?`, compRowId), `vault:${vaultLead.vault_ref}`, 'Company SIM row stamped')
  assert.equal(q.val<string>(`SELECT wa_id FROM whatsapp_messages WHERE id = ?`, cloudRowId), `vault:${vaultLead.vault_ref}`, 'Cloud API row stamped')

  // 4. /api/e/whatsapp_messages SQL privacy + confidential Owner briefings + role visibility
  insertRow(getDef('whatsapp_messages'), {
    at: now, direction: 'out', wa_id: '971501000001', contact_name: 'Shabib Siraj', body: 'SECRET_OWNER_BRIEF_CASH_99M',
    status: 'sent', origin: 'morning_briefing', session_id: ownerSess.id, owner_user_id: owner.id, crm_synced: 1, transport: 'baileys',
  })
  insertRow(getDef('whatsapp_messages'), {
    at: now, direction: 'in', wa_id: '971550001111', contact_name: 'Fareed Mom', body: 'FAREED_PRIVATE_FAMILY_MSG',
    status: 'received', origin: 'unknown', session_id: fareedSess.id, owner_user_id: fareed.id, crm_synced: 0, transport: 'baileys',
  })
  const rexSess = baileys.getOrCreateUserSession(rex.id, 'Rex Line')
  insertRow(getDef('whatsapp_messages'), {
    at: now, direction: 'in', wa_id: '971550002222', contact_name: 'Rex Client', body: 'REX_CLIENT_CRM_MSG',
    status: 'received', origin: 'customer', session_id: rexSess.id, owner_user_id: rex.id, crm_synced: 1, transport: 'baileys',
  })

  const app = await buildApp()
  await app.ready()
  const login = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email, password: pw } })
    assert.equal(r.statusCode, 200, `login ${email}`)
    return { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  }
  const ownerH = await login('shabib@swk.properties')
  const adminH = await login('admin@swk.properties')
  const mgrH = await login('haseeb@swk.properties')
  const rexH = await login('rex@swk.properties')

  const listBodies = async (h: Record<string, string>) => {
    const r = await app.inject({ method: 'GET', url: '/api/e/whatsapp_messages?pageSize=200', headers: h })
    assert.equal(r.statusCode, 200)
    return (r.json().rows ?? []).map((x: any) => String(x.body))
  }

  const ownerBodies = await listBodies(ownerH)
  const adminBodies = await listBodies(adminH)
  const mgrBodies = await listBodies(mgrH)
  const rexBodies = await listBodies(rexH)

  assert.ok(ownerBodies.includes('SECRET_OWNER_BRIEF_CASH_99M'), 'Owner sees Owner briefings')
  assert.ok(adminBodies.includes('SECRET_OWNER_BRIEF_CASH_99M'), 'Admin sees Owner briefings')
  assert.ok(!mgrBodies.includes('SECRET_OWNER_BRIEF_CASH_99M'), 'Manager NEVER sees Owner briefings')
  assert.ok(!rexBodies.includes('SECRET_OWNER_BRIEF_CASH_99M'), 'Independent Rex NEVER sees Owner briefings')

  assert.ok(!ownerBodies.includes('FAREED_PRIVATE_FAMILY_MSG'), 'Owner NEVER sees Fareed private personal_crm chat')
  assert.ok(!adminBodies.includes('FAREED_PRIVATE_FAMILY_MSG'), 'Admin NEVER sees Fareed private personal_crm chat')
  assert.ok(!mgrBodies.includes('FAREED_PRIVATE_FAMILY_MSG'), 'Manager NEVER sees Fareed private personal_crm chat')
  assert.ok(!rexBodies.includes('FAREED_PRIVATE_FAMILY_MSG'), 'Rex NEVER sees Fareed private personal_crm chat')

  assert.ok(!mgrBodies.includes('REX_CLIENT_CRM_MSG'), 'Manager NEVER sees Independent Rex WhatsApp rows')
  assert.ok(rexBodies.includes('REX_CLIENT_CRM_MSG'), 'Rex sees his own WhatsApp rows')

  await baileys.shutdownBaileysSessions()
  await app.close()
  console.log('whatsapp-baileys-routing OK')
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
