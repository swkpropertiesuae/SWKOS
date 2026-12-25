// My team (GET /api/v1/my-team): a leader and the people reporting to them, their day, and the team's updates.
// Teammates see each other's day but not clients' phones; only the leader opens a member's Daily work.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-my-team-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-my-team-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')

  syncSchema()
  await seedReference()

  const pw = 'SwkMyTeam-2026!'
  const setPw = (email: string) => {
    const uid = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email.toLowerCase())!
    assert.ok(uid, `Missing seeded user ${email}`)
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), uid)
    return uid
  }
  const leadId = setPw('saifullah@swk.properties')
  const talhaId = setPw('talha@swk.properties')
  const hamzaId = setPw('asif@swk.properties')
  const fareedId = setPw('fareed@swk.rent')
  const now = new Date().toISOString()
  const emp = (userId: number, code: string) =>
    q.val<number>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL`, userId) ||
    q.insert(`INSERT INTO employees (emp_no, name, user_id, status, created_at, updated_at) VALUES (?, ?, ?, 'Active', ?, ?)`, code, code, userId, now, now)
  const leadEmp = emp(leadId, 'T-L')
  const fareedEmp = emp(fareedId, 'T-U')
  q.run(`UPDATE employees SET manager_id = NULL WHERE id IN (?, ?)`, leadEmp, fareedEmp)
  q.run(`UPDATE employees SET manager_id = NULL WHERE manager_id = ?`, fareedEmp)
  q.run(`UPDATE employees SET manager_id = ? WHERE id IN (?, ?)`, leadEmp, emp(talhaId, 'T-A'), emp(hamzaId, 'T-B'))

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  const yesterday = d.toISOString().slice(0, 10)
  const report = (userId: number, day: string, status: string, sr: object) =>
    q.run(`INSERT INTO daily_reports (user_id, report_date, status, system_snapshot, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`, userId, day, status, JSON.stringify({ staff_report: sr }), now, now)
  report(hamzaId, yesterday, 'Submitted (Frozen)', {
    nextDayPlan: { targetDate: today, metrics: { viewingsConducted: 1 }, summary: 'Show V', plannedActivities: [{ id: 'h1', category: 'Viewing', clientOrProject: 'Client V', phone: '0507776666' }] },
  })
  report(hamzaId, today, 'Draft', { activities: [{ id: 'e1', time: '10:15', category: 'Call', clientOrProject: 'Client H', phone: '0509998888', outcome: 'Interested', details: 'Wants 2BR' }] })

  const app = await buildApp()
  let ip = 60
  const login = async (email: string) => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: `127.0.34.${ip++}`,
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native', 'x-swk-build': '52' },
      payload: { email, password: pw },
    })
    assert.equal(r.statusCode, 200, r.body)
    return { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  }
  const get = (h: Record<string, string>, url: string) => app.inject({ method: 'GET', url, headers: h })

  try {
    const talha = await login('talha@swk.properties')
    const lead = await login('saifullah@swk.properties')
    const fareed = await login('fareed@swk.rent')

    const t = (await get(talha, '/api/v1/my-team')).json()
    assert.equal(t.team.youLead, false)
    assert.equal(t.team.leaderUserId, String(leadId))
    const byId = Object.fromEntries(t.members.map((m: any) => [m.userId, m]))
    assert.ok(byId[leadId]?.isLeader && byId[talhaId]?.isYou && byId[hamzaId], 'leader, me and my peer are in the team')
    assert.equal(t.members[0].userId, String(leadId), 'leader first')
    assert.equal(byId[talhaId].canOpen, true, 'I can open my own work')
    assert.equal(byId[hamzaId].canOpen, false, 'a peer cannot open another member’s work')
    assert.equal(byId[hamzaId].entries, 1)
    assert.deepEqual(byId[hamzaId].plan.open.map((i: any) => [i.id, i.status, i.phone]), [['h1', 'due', '']], 'peer sees the open item without the client phone')
    assert.ok(!JSON.stringify(t).includes('Client H') && !JSON.stringify(t).includes('Client V'), 'a peer never sees whose clients another member works with')
    assert.equal(t.summary.workLogged >= 1, true)
    assert.equal((await get(talha, `/api/v1/daily-work?userId=${hamzaId}`)).statusCode, 403)

    const l = (await get(lead, '/api/v1/my-team')).json()
    assert.equal(l.team.youLead, true)
    assert.ok(l.members.every((m: any) => m.canOpen), 'the leader can open every member')
    assert.equal(l.members.find((m: any) => m.userId === String(hamzaId)).plan.open[0].phone, '0507776666')
    const up = l.updates.find((u: any) => u.userId === String(hamzaId))
    assert.equal(up.client, 'Client H')
    assert.equal(up.outcome, 'Interested')
    assert.ok(!('phone' in up), 'updates carry no client phone')
    const w = await get(lead, `/api/v1/daily-work?userId=${hamzaId}`)
    assert.equal(w.statusCode, 200, w.body)
    assert.equal(w.json().entries.length, 1)
    assert.equal(w.json().canEdit, false)
    assert.equal((await get(lead, `/api/v1/daily-work?userId=${fareedId}`)).statusCode, 403, 'leader cannot open people outside the team')

    const u = (await get(fareed, '/api/v1/my-team')).json()
    assert.equal(u.team, null, 'no manager and no reports: not in a team yet')

    console.log('my-team: all checks passed')
  } finally {
    await app.close()
    mainDb.close()
    if (createdTmp) fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
