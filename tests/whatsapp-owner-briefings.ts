import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-wa-briefings-'))
process.env.APP_SECRET = 'test-wa-briefings-secret-0123456789abcdef'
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
    return { key: { id: `br-msg-${this.sent.length}`, remoteJid: jid, fromMe: true } }
  }
  end() {}
  async logout() {}
}

async function main() {
  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { setSettings } = await import('../src/server/settings')
  const { todayStr, addDays } = await import('../src/server/util')
  const { oncePerDayPersistent } = await import('../src/server/scheduler')
  const baileys = await import('../src/server/integrations/whatsapp-baileys')
  const briefings = await import('../src/server/integrations/owner-briefings')
  const { sendOwner1030AttendanceReport, sendOwnerMorningBriefing } = await import('../src/server/routes/swk-ops')
  const { handleStaffCommand } = await import('../src/server/integrations/whatsapp')

  syncSchema()
  await seedReference()

  const today = todayStr()
  const tomorrow = addDays(today, 1)

  // 1. Empty Day-1 production DB (Review Focus #4)
  const emptyMorning = briefings.buildOwnerMorningBrief(today)
  assert.ok(emptyMorning.text.includes('COMPLETE MORNING BRIEF'), 'morning header present')
  assert.ok(!/NaN|undefined/.test(emptyMorning.text), `empty morning has no NaN/undefined:\n${emptyMorning.text}`)

  const emptyNight = briefings.buildOwnerNightBrief(today)
  assert.ok(emptyNight.text.includes('COMPLETE NIGHT BRIEF'), 'night header present')
  assert.ok(!/NaN|undefined/.test(emptyNight.text), `empty night has no NaN/undefined:\n${emptyNight.text}`)

  // 2. Seed rich company data across pipelines, leads, enquiries, attendance, daily_reports, viewings, invoices, receipts
  const now = new Date().toISOString()
  const owner = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'shabib@swk.properties'`)!
  const fareed = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'fareed@swk.rent'`)!
  const fareedEmp = q.get<any>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL`, fareed.id)!
  const talha = q.get<any>(`SELECT * FROM users WHERE lower(email) = 'talha@swk.properties'`)!
  const talhaEmp = q.get<any>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL`, talha.id)!

  const partyId = q.insert(`INSERT INTO parties (code, name, is_customer, status, created_at, updated_at) VALUES (?,?,?,?,?,?)`, 'C-BR-1', 'Palm Investor LLC', 1, 'Active', now, now)
  const propId = q.insert(`INSERT INTO properties (property_no, title, status, created_at, updated_at) VALUES (?,?,?,?,?)`, 'P-BR-1', 'Palm Jumeirah Villa', 'Available', now, now)
  const mandId = q.insert(`INSERT INTO mandates (mandate_no, status, created_at, updated_at) VALUES (?,?,?,?)`, 'M-BR-1', 'Active', now, now)
  const agentId = q.insert(`INSERT INTO agents (agent_no, name, email, status, created_at, updated_at) VALUES (?,?,?,?,?,?)`, 'AG-BR-1', 'Fareed', 'fareed@swk.rent', 'Active', now, now)

  q.insert(`INSERT INTO jobs (job_no, deal_name, deal_type, department_division, job_status, deal_date, client_id, agent_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    'JOB-BR-1', 'Emaar Beachfront 2BR', 'Sale', 'Sales of Off-Plan Projects', 'Active Mandate', today, partyId, agentId, now, now)
  q.insert(`INSERT INTO jobs (job_no, deal_name, deal_type, department_division, job_status, deal_date, client_id, agent_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    'JOB-BR-2', 'Marina Secondary 3BR', 'Sale', 'Secondary Projects', 'Active Mandate', today, partyId, agentId, now, now)
  const leadId = q.insert(`INSERT INTO leads (lead_no, company, contact_name, phone, status, owner_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    'L-BR-1', 'Marina Buyer', 'Omar', '+971501112233', 'New', fareed.id, now, now)
  const oldHour = new Date(Date.now() - 2 * 3600_000).toISOString()
  q.insert(`INSERT INTO enquiries (source, name, phone, status, waiting_since, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`,
    'Website form', 'Late Enquiry', '+971504445566', 'New', oldHour, now, now)
  q.insert(`INSERT INTO viewings (viewing_no, property_title, meeting_point, mandate_id, property_id, lead_id, agent_id, status, scheduled_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    'VW-BR-1', 'Palm Jumeirah Villa', 'Palm Lobby', mandId, propId, leadId, agentId, 'Completed', `${today}T14:00`, now, now)
  q.insert(`INSERT INTO viewings (viewing_no, property_title, meeting_point, mandate_id, property_id, lead_id, agent_id, status, scheduled_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    'VW-BR-2', 'Palm Jumeirah Villa', 'Palm Lobby', mandId, propId, leadId, agentId, 'Scheduled', `${tomorrow}T11:00`, now, now)
  q.insert(`INSERT INTO attendance (employee_id, att_date, check_in, status, created_at, updated_at) VALUES (?,?,?,?,?,?)`,
    fareedEmp.id, today, '09:55', 'Present', now, now)
  q.insert(`INSERT INTO attendance (employee_id, att_date, check_in, status, created_at, updated_at) VALUES (?,?,?,?,?,?)`,
    talhaEmp.id, today, '10:22', 'Late', now, now)
  q.insert(`INSERT INTO daily_reports (report_no, employee_id, user_id, report_date, status, sys_calls_count, sys_leads_contacted, sys_viewings_completed, sys_tasks_completed, sys_offers_logged, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    'DAR-BR-1', fareedEmp.id, fareed.id, today, 'Submitted (Frozen)', 12, 4, 1, 3, 1, now, now)
  q.insert(`INSERT INTO invoices (invoice_no, doc_type, party_id, invoice_date, due_date, currency, ex_rate, status, subtotal, vat_total, total, paid_amount, balance, base_total, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    'INV-BR-1', 'Tax Invoice', partyId, today, addDays(today, 14), 'AED', 1, 'Posted', 5000000, 250000, 5250000, 0, 5250000, 5250000, now, now)
  const bankAcc = q.get<any>(`SELECT id FROM bank_accounts LIMIT 1`)
  if (bankAcc) {
    q.insert(`INSERT INTO receipts (receipt_no, party_id, receipt_date, method, bank_account_id, currency, ex_rate, amount, allocated, unallocated, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      'RCT-BR-1', partyId, today, 'Bank transfer', bankAcc.id, 'AED', 1, 2500000, 0, 2500000, 'Posted', now, now)
  }

  const morning = briefings.buildOwnerMorningBrief(today)
  assert.ok(morning.text.includes('Off-Plan') && morning.text.includes('1'), 'Morning includes Off-Plan count')
  assert.ok(morning.text.includes('Secondary') && morning.text.includes('1'), 'Morning includes Secondary count')
  assert.ok(morning.text.includes('Finance') || morning.text.includes('AED'), 'Morning includes Finance snapshot')
  assert.ok(morning.text.includes('Awaiting Your Decision'), 'Morning includes Owner decisions')
  assert.ok(morning.text.length < 3800, 'Morning stays under single WhatsApp message limit')

  const night = briefings.buildOwnerNightBrief(today)
  assert.ok(night.text.includes('Attendance'), 'Night includes Attendance')
  assert.ok(night.text.includes('Fareed'), 'Night includes on-time/report staff')
  assert.ok(night.text.includes('Talha'), 'Night includes late/missing-report staff')
  assert.ok(night.text.includes('Daily Work Reports'), 'Night includes Daily Work Reports section')
  assert.ok(night.text.includes('12'), 'Night includes aggregated call count')
  assert.ok(night.text.includes('Tomorrow'), 'Night includes Tomorrow preview')
  assert.ok(night.text.length < 3800, 'Night stays under single WhatsApp message limit')

  // 3. Owner "Message Yourself" delivery when wa_owner_numbers is blank and ONLY Owner phone is linked
  setSettings({ wa_owner_numbers: '', wa_brief_send_to_owner_self: true })
  const sockets = new Map<number, FakeSocket>()
  baileys.setBaileysFactoryForTest((_cfg, meta) => {
    const s = new FakeSocket()
    sockets.set(meta.sessionId, s)
    return s as any
  })
  const ownerSess = baileys.getOrCreateUserSession(owner.id, 'Shabib Phone')
  await baileys.connectSession(ownerSess.id)
  const ownerSock = sockets.get(ownerSess.id)!
  ownerSock.user = { id: '971501000001:1@s.whatsapp.net', name: 'Shabib' }
  ownerSock.emit('connection.update', { connection: 'open' })

  const mRes = await briefings.sendOwnerCompleteBrief('morning', { day: today })
  assert.equal(mRes.ok, true, `morning send ok: ${JSON.stringify(mRes)}`)
  assert.deepEqual(mRes.sentTo, ['971501000001'])
  assert.equal(mRes.transport, 'baileys')
  assert.ok(ownerSock.sent.some(m => m.jid === '971501000001@s.whatsapp.net' && m.text.includes('COMPLETE MORNING BRIEF')))

  const nRes = await briefings.sendOwnerCompleteBrief('night', { day: today })
  assert.equal(nRes.ok, true)
  assert.deepEqual(nRes.sentTo, ['971501000001'])
  assert.ok(ownerSock.sent.some(m => m.jid === '971501000001@s.whatsapp.net' && m.text.includes('COMPLETE NIGHT BRIEF')))

  // Legacy sendOwnerMorningBriefing & 10:30 Attendance also deliver to Owner self-chat!
  const sentCountBeforeLegacy = ownerSock.sent.length
  const legacyM = await sendOwnerMorningBriefing()
  assert.equal(legacyM.ok, true)
  assert.equal(ownerSock.sent.length, sentCountBeforeLegacy + 1, 'sendOwnerMorningBriefing delegates to complete morning brief')

  await sendOwner1030AttendanceReport()
  assert.equal(ownerSock.sent.length, sentCountBeforeLegacy + 2, '10:30 attendance delivers via deliverToOwners self-chat')

  // 4. Staff Bot "morning" & "night" commands
  const cmdM = await handleStaffCommand('morning')
  const cmdN = await handleStaffCommand('night')
  assert.ok(cmdM.includes('COMPLETE MORNING BRIEF'))
  assert.ok(cmdN.includes('COMPLETE NIGHT BRIEF'))

  // 5. Persistent once-per-day scheduler dedupe
  assert.equal(oncePerDayPersistent('wa-complete-morning', today), true)
  assert.equal(oncePerDayPersistent('wa-complete-morning', today), false)
  assert.equal(oncePerDayPersistent('wa-complete-night', today), true)
  assert.equal(oncePerDayPersistent('wa-complete-night', today), false)

  await baileys.shutdownBaileysSessions()
  console.log('whatsapp-owner-briefings OK')
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
