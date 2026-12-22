import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// UAE marketing-call rules: only 9:00 to 18:00, never to a person who asked not to be contacted, and a recorded call says so.
process.env.DATA_DIR = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-telemarketing-'))
process.env.APP_SECRET = process.env.APP_SECRET || 'test-telemarketing-secret-0123456789abcdef'
process.env.PUBLIC_URL = 'https://os.swk.properties'

async function main() {
  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { setSettings } = await import('../src/server/settings')
  const { assertMayCall, assertMayContact, phoneKey } = await import('../src/server/domain/telemarketing')
  const { importCallList } = await import('../src/server/routes/call-lists')
  const { activeBridgeTokens } = await import('../src/server/domain/crm-vault')
  const { buildApp } = await import('../src/server/app')
  syncSchema()
  await seedReference()

  const dubai = (time: string) => new Date(`2026-12-22T${time}:00+04:00`)
  assert.equal(phoneKey('050 123 4567'), phoneKey('+971501234567'), 'the same number in two forms')
  assert.throws(() => assertMayCall('+971501234567', dubai('08:59')), /09:00 to 18:00/)
  assert.doesNotThrow(() => assertMayCall('+971501234567', dubai('09:00')))
  assert.doesNotThrow(() => assertMayCall('+971501234567', dubai('17:59')))
  assert.throws(() => assertMayCall('+971501234567', dubai('18:00')), /09:00 to 18:00/)

  const now = new Date().toISOString()
  q.run(`INSERT INTO cold_calls (phone, contact_name, status, created_at, updated_at) VALUES ('050 123 4567', 'A', 'Not Interested / DNC', ?, ?)`, now, now)
  q.run(`INSERT INTO leads (lead_no, company, phone, status, marketing_consent, created_at, updated_at) VALUES ('L1', 'B', '+971 55 765 4321', 'New', 'Opted out', ?, ?)`, now, now)
  for (const p of ['+971501234567', '0557654321']) assert.throws(() => assertMayContact(p), /asked not to be contacted/)
  assert.throws(() => assertMayCall('+971501234567', dubai('10:00')), /asked not to be contacted/)
  assert.doesNotThrow(() => assertMayContact('+971509999999'))

  // a new list never hands out a number of somebody who refused
  const list = Number(q.insert(`INSERT INTO call_lists (name, file_name, uploaded_by, created_at, updated_at) VALUES ('L','l.csv',1,?,?)`, now, now))
  const file = path.join(process.env.DATA_DIR!, 'l.csv')
  fs.writeFileSync(file, 'Name,Phone\nA,0501234567\nC,0509999999\nB,0557654321\n')
  await importCallList(list, file)
  assert.deepEqual(q.all<any>(`SELECT phone, status FROM call_numbers WHERE list_id = ? ORDER BY id`, list).map(r => [r.phone, r.status]), [['+971501234567', 'Do not contact'], ['+971509999999', 'New'], ['+971557654321', 'Do not contact']])

  // the masked call bridge: signed by the phone company, connects once, and tells the person called that it is recorded
  setSettings({ masked_call_provider: 'twilio', masked_call_twilio_token: 'twilio-test-token', masked_call_caller_id: '+97143300000' })
  const app = await buildApp()
  await app.ready()
  const base = 'https://os.swk.properties/api/public/crm-bridge'
  const post = (url: string, signed = true) => {
    const sig = crypto.createHmac('sha1', 'twilio-test-token').update(`https://os.swk.properties${url}CallSidCA1`).digest('base64')
    return app.inject({ method: 'POST', url, headers: { 'content-type': 'application/x-www-form-urlencoded', ...(signed ? { 'x-twilio-signature': sig } : {}) }, payload: 'CallSid=CA1' })
  }
  activeBridgeTokens.set('tok', { ownerPhone: '+971509999999', callerId: '+97143300000', record: true, logId: 1, twimlUrl: `${base}/twiml/tok`, expiresAt: Date.now() + 60_000 })
  assert.equal((await post('/api/public/crm-bridge/twiml/tok', false)).statusCode, 403)
  const twiml = (await post('/api/public/crm-bridge/twiml/tok')).body
  assert.match(twiml, /record="record-from-answer-dual"/)
  assert.ok(twiml.includes(`<Number url="${base}/recording-notice">+971509999999</Number>`), twiml)
  assert.match((await post('/api/public/crm-bridge/twiml/tok')).body, /expired/, 'one use only')
  assert.match((await post('/api/public/crm-bridge/recording-notice')).body, /This call is recorded/)
  await app.close()
  console.log('telemarketing: hours, refusals, calling lists and recorded-call notice OK')
}
main().then(() => process.exit(0), e => { console.error(e); process.exit(1) })
