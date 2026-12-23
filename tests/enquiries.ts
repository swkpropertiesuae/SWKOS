// Enquiries from outside: who sees them, how a chat reaches the team and comes back, and the reminder after one hour.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const own = !process.env.DATA_DIR
const dir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-enquiries-'))
process.env.DATA_DIR = dir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-enquiries-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { setSettings } = await import('../src/server/settings')
  const { enquiryReminderTick } = await import('../src/server/domain/enquiries')
  const { buildApp } = await import('../src/server/app')
  syncSchema()
  await seedReference()
  const pw = 'SwkEnquiries-2026!', secret = 'website-secret-for-tests'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
  setSettings({ lead_webhook_secret: secret })
  const app = await buildApp()
  await app.ready()
  const idOf = (email: string) => q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email)!
  let ip = 1
  const login = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', remoteAddress: `127.0.9.${ip++}`, headers: { 'x-swk-client': 'native' }, payload: { email, password: pw } })
    assert.equal(r.statusCode, 200, r.body)
    return { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  }
  const call = (method: 'GET' | 'POST', url: string, headers: Record<string, string> = {}, payload?: any) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) })
  const told = (userId: number, like: string) => Number(q.val(`SELECT COUNT(*) FROM notifications WHERE user_id = ? AND title LIKE ?`, userId, like))

  try {
    const admin = await login('admin@swk.properties')
    const adminId = idOf('admin@swk.properties'), ownerId = idOf('shabib@swk.properties')

    // a website form becomes a lead and an enquiry, and the team is told at once
    const form = await call('POST', `/api/public/lead/${secret}`, {}, { name: 'Form Visitor', phone: '+971501112233', message: 'Is the 2BR available?', source: 'Website' })
    assert.equal(form.statusCode, 201, form.body)
    let list = (await call('GET', '/api/v1/enquiries?view=waiting', admin)).json()
    assert.equal(list.counts.waiting, 1)
    const formRow = list.rows[0]
    assert.equal(formRow.name, 'Form Visitor')
    assert.ok(formRow.leadId, 'the enquiry carries its lead')
    assert.equal(told(adminId, 'New enquiry: Form Visitor'), 1)
    assert.equal(told(ownerId, 'New enquiry: Form Visitor'), 1)
    // new leads are shared out automatically, so take an advisor who did not get this one
    const email = ['fareed@swk.rent', 'asif@swk.properties'].find(e => idOf(e) !== formRow.assignedTo)!
    const agentId = idOf(email), agent = await login(email)
    if (formRow.assignedTo) assert.equal(told(formRow.assignedTo, 'New enquiry: Form Visitor'), 1, 'the advisor who got the lead is told')
    assert.equal(told(agentId, 'New enquiry%'), 0, 'an advisor is not told about an enquiry that is not theirs')

    // an advisor sees nothing until it is given to them, then the enquiry and its lead
    assert.equal((await call('GET', '/api/v1/enquiries?view=all', agent)).json().rows.length, 0)
    assert.equal((await call('GET', `/api/v1/enquiries/${formRow.id}`, agent)).statusCode, 404)
    assert.equal((await call('POST', `/api/v1/enquiries/${formRow.id}/assign`, admin, { userId: agentId })).statusCode, 200)
    assert.equal((await call('GET', '/api/v1/enquiries?view=all', agent)).json().rows.length, 1)
    assert.equal(Number(q.val(`SELECT owner_id FROM leads WHERE id = ?`, formRow.leadId)), agentId)
    assert.equal((await call('POST', `/api/v1/enquiries/${formRow.id}/assign`, agent, { userId: adminId })).statusCode, 403)

    // not answered for one hour: raised again, once per hour; answered: quiet
    assert.equal(enquiryReminderTick(new Date()), 0, 'nothing is late yet')
    const noon = new Date(`${new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}T08:00:00Z`)
    assert.equal(enquiryReminderTick(noon), 1)
    assert.equal(told(agentId, 'Not answered for%Form Visitor'), 1)
    assert.equal(told(adminId, 'Not answered for%Form Visitor'), 1)
    assert.equal(enquiryReminderTick(new Date(noon.getTime() + 60_000)), 0, 'not raised again a minute later')
    assert.equal(enquiryReminderTick(new Date(noon.getTime() + 3601_000)), 1, 'raised again an hour later')
    assert.equal((await call('POST', `/api/v1/enquiries/${formRow.id}/answered`, agent, { how: 'WhatsApp', note: 'Sent the floor plan' })).statusCode, 200)
    assert.equal(enquiryReminderTick(new Date(noon.getTime() + 9 * 3600_000)), 0, 'an answered enquiry is quiet')
    assert.equal(q.val(`SELECT status FROM leads WHERE id = ?`, formRow.leadId), 'Contacted')

    // live chat: the website holds the secret, the visitor holds a token, and the reply comes back to that visitor only
    assert.equal((await call('POST', '/api/public/chat/wrong/start', {}, { name: 'X Y', phone: '+971500000001', message: 'Hi' })).statusCode, 404)
    assert.equal((await call('POST', `/api/public/chat/${secret}/start`, {}, { name: 'No Contact', message: 'Hi' })).statusCode, 400)
    const start = await call('POST', `/api/public/chat/${secret}/start`, {}, { name: 'Chat Visitor', phone: '+971509998877', message: 'Hello from the website', page: 'https://example.com/listing' })
    assert.equal(start.statusCode, 201, start.body)
    const token = start.json().token
    list = (await call('GET', '/api/v1/enquiries?source=Website%20chat&view=waiting', admin)).json()
    assert.equal(list.rows.length, 1)
    const chatId = list.rows[0].id
    assert.equal((await call('POST', `/api/v1/enquiries/${chatId}/reply`, admin, { body: 'Good morning, how can I help?' })).statusCode, 200)
    const seen = (await call('GET', `/api/public/chat/${secret}/messages`, { 'x-visitor-token': token })).json()
    assert.deepEqual(seen.messages.map((m: any) => [m.mine, m.body]), [[true, 'Hello from the website'], [false, 'Good morning, how can I help?']])
    assert.ok(!JSON.stringify(seen).includes('@'), 'no staff email reaches the visitor')
    q.run(`UPDATE enquiry_messages SET user_id = ? WHERE enquiry_id = ? AND from_side = 'staff'`, ownerId, chatId)
    assert.equal((await call('GET', `/api/public/chat/${secret}/messages`, { 'x-visitor-token': token })).json().messages[1].by, 'SWK Properties', 'the Owner is never named on the website')
    assert.equal((await call('GET', `/api/public/chat/${secret}/messages`, { 'x-visitor-token': 'x'.repeat(43) })).statusCode, 404)
    assert.equal((await call('POST', `/api/v1/enquiries/${chatId}/close`, admin, {})).statusCode, 200)
    assert.equal((await call('POST', `/api/public/chat/${secret}/messages`, { 'x-visitor-token': token }, { body: 'One more question' })).statusCode, 200)
    const reopened = (await call('GET', `/api/v1/enquiries/${chatId}`, admin)).json()
    assert.equal(reopened.status, 'In progress')
    assert.ok(reopened.waitingSince, 'writing again puts the chat back in the waiting list')

    console.log('enquiries: all checks passed')
  } finally {
    await app.close()
    mainDb.close()
    if (own) fs.rmSync(dir, { recursive: true, force: true })
  }
}
main().catch(err => { console.error(err); process.exit(1) })
