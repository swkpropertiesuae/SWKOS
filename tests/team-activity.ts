// My team: who opens whose activity record, who builds teams, and a report from a leader to the Owner and back.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const own = !process.env.DATA_DIR
const dir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-team-activity-'))
process.env.DATA_DIR = dir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-team-activity-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  syncSchema()
  await seedReference()
  const pw = 'SwkTeamActivity-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
  const E = { owner: 'shabib@swk.properties', admin: 'admin@swk.properties', manager: 'haseeb@swk.properties', hr: 'rahaba@swk.properties', lead: 'saifullah@swk.properties', a: 'talha@swk.properties', b: 'asif@swk.properties', out: 'fareed@swk.rent' }
  type Who = keyof typeof E
  const id = Object.fromEntries(Object.entries(E).map(([k, e]) => [k, Number(q.val(`SELECT id FROM users WHERE lower(email) = ?`, e))])) as Record<Who, number>
  const now = new Date().toISOString()
  for (const w of Object.keys(E) as Who[]) {
    assert.ok(id[w], `seeded user ${E[w]}`)
    if (!q.val(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL`, id[w])) q.insert(`INSERT INTO employees (emp_no, name, email, user_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'Active', ?, ?)`, `T-${w}`, w, E[w], id[w], now, now)
  }
  const app = await buildApp()
  await app.ready()
  let ip = 1
  const h = {} as Record<Who, Record<string, string>>
  for (const w of Object.keys(E) as Who[]) {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', remoteAddress: `127.0.8.${ip++}`, headers: { 'x-swk-client': 'native' }, payload: { email: E[w], password: pw } })
    assert.equal(r.statusCode, 200, `${w}: ${r.body}`)
    h[w] = { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  }
  const get = (w: Who, url: string) => app.inject({ method: 'GET', url, headers: h[w] })
  const post = (w: Who, url: string, payload: any) => app.inject({ method: 'POST', url, headers: h[w], payload })
  const managerOf = (w: Who) => Number(q.val(`SELECT m.user_id FROM employees e JOIN employees m ON m.id = e.manager_id WHERE e.user_id = ?`, id[w]))

  try {
    // the builder: Owner, Admin and HR only; the leader and everyone chosen in one save
    for (const w of ['manager', 'lead', 'a'] as Who[]) assert.equal((await post(w, '/api/v1/team/build', { leaderId: id.lead, memberIds: [id.a] })).statusCode, 403, `${w} cannot build teams`)
    const built = await post('hr', '/api/v1/team/build', { leaderId: id.lead, memberIds: [id.a, id.b] })
    assert.equal(built.statusCode, 200, built.body)
    assert.equal(managerOf('a'), id.lead)
    assert.equal(managerOf('b'), id.lead)
    // a restart runs the seed again: a team that was set up by hand stays as it is
    await seedReference()
    assert.equal(managerOf('a'), id.lead, 'the team survives a restart')
    // taken out of the team: back to the Operations Manager
    assert.equal((await post('owner', '/api/v1/team/build', { leaderId: id.lead, memberIds: [id.a] })).statusCode, 200)
    assert.equal(managerOf('b'), id.manager)

    // activity: the leader opens their own people, not others; the Owner, Admin, HR and the manager open more
const given = await app.inject({ method: 'POST', url: '/api/e/leads', headers: h.admin, payload: { contact_name: 'Client Secretname', company: 'Client Secretname', phone: '+971500000000', source: 'Website', owner_id: id.a } })
    assert.ok(given.statusCode < 300, given.body)
    const seen = await get('lead', `/api/v1/team/activity/${id.a}`)
    assert.equal(seen.statusCode, 200, seen.body)
    const body = seen.json()
    assert.ok(body.kinds.find((k: any) => k.key === 'login').count >= 1, 'the sign-in is in the record')
    assert.ok(body.events.some((e: any) => e.kind === 'lead'), 'the lead that was given is in the record')
    assert.equal((await get('lead', `/api/v1/team/activity/${id.out}`)).statusCode, 403, 'a leader cannot open someone from another team')
    assert.equal((await get('a', `/api/v1/team/activity/${id.lead}`)).statusCode, 403, 'a member cannot open the leader')
    assert.equal((await get('manager', `/api/v1/team/activity/${id.owner}`)).statusCode, 403)
    for (const w of ['owner', 'admin'] as Who[]) assert.equal((await get(w, `/api/v1/team/activity/${id.a}`)).json().clientsHidden, false, w)
    const hr = await get('hr', `/api/v1/team/activity/${id.a}`)
    assert.equal(hr.statusCode, 200)
    assert.equal(hr.json().clientsHidden, true)
    assert.ok(!hr.body.includes('Secretname'), 'HR reads the activity without client names')

    // report: leader writes, the Owner asks for an explanation, the person answers, the Owner issues a warning
    const cat = (await get('lead', '/api/v1/team/people')).json().categories[0]
    const ev = body.events[0].id
    const rep = await post('lead', '/api/v1/team/reports', { userId: id.a, category: cat, details: 'Did not call the leads given today.', eventIds: [ev, 'made-up'] })
    assert.equal(rep.statusCode, 200, rep.body)
    const rid = rep.json().id
    assert.equal((await post('lead', '/api/v1/team/reports', { userId: id.out, category: cat, details: 'Not my team member.' })).statusCode, 403)
    assert.equal((await get('a', '/api/v1/team/reports')).json().reports.length, 0, 'the person does not see it before the Owner acts')
    const forOwner = (await get('owner', '/api/v1/team/reports')).json().reports.find((r: any) => r.id === rid)
    assert.deepEqual(forOwner.events.map((e: any) => e.id), [ev], 'only events from the real record are attached')
    assert.equal((await post('lead', `/api/v1/team/reports/${rid}/decision`, { action: 'close' })).statusCode, 403)
    assert.equal((await post('owner', `/api/v1/team/reports/${rid}/decision`, { action: 'explain', note: 'Please tell me what happened.' })).statusCode, 200)
    const mine = (await get('a', '/api/v1/team/reports')).json().reports
    assert.equal(mine[0].canReply, true)
    assert.equal(mine[0].by, '', 'the person is not told who reported')
    assert.equal((await post('a', `/api/v1/team/reports/${rid}/reply`, { reply: 'I was at a viewing in Dubai Marina.' })).statusCode, 200)
    assert.equal((await post('admin', `/api/v1/team/reports/${rid}/decision`, { action: 'warn', note: 'First warning.' })).statusCode, 403, 'only the Owner issues warnings')
    const warn = await post('owner', `/api/v1/team/reports/${rid}/decision`, { action: 'warn', note: 'First warning.' })
    assert.equal(warn.statusCode, 200, warn.body)
    assert.equal(Number(q.val(`SELECT COUNT(*) FROM employee_warnings`)), 1)

    console.log('team-activity: all checks passed')
  } finally {
    await app.close()
    mainDb.close()
    if (own) fs.rmSync(dir, { recursive: true, force: true })
  }
}
main().catch(err => { console.error(err); process.exit(1) })
