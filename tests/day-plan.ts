// Next-day plan (/api/v1/day-plan): tomorrow's items go into today's report draft; past plans show done / missed,
// missed items take a reason, and managers can open a staff member's plan read-only.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-day-plan-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-day-plan-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')

  syncSchema()
  await seedReference()

  const pw = 'SwkDayPlan-2026!'
  const setPw = (email: string) => {
    const uid = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email.toLowerCase())!
    assert.ok(uid, `Missing seeded user ${email}`)
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), uid)
    return uid
  }
  const ownerId = setPw('shabib@swk.properties')
  const agentId = setPw('saifullah@swk.properties')

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())
  const shift = (n: number) => {
    const d = new Date(`${today}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + n)
    return d.toISOString().slice(0, 10)
  }
  const yesterday = shift(-1)
  const tomorrow = shift(1)
  const now = new Date().toISOString()
  const report = (day: string, sr: object) =>
    q.run(`INSERT INTO daily_reports (user_id, report_date, status, system_snapshot, created_at, updated_at) VALUES (?, ?, 'Submitted (Frozen)', ?, ?, ?)`, agentId, day, JSON.stringify({ staff_report: sr }), now, now)
  // Two days ago: planned a call and a viewing for yesterday. Yesterday: only the call happened.
  report(shift(-2), {
    nextDayPlan: {
      targetDate: yesterday,
      metrics: { callsMade: 1, viewingsConducted: 1 },
      summary: 'Call M, show N',
      plannedActivities: [
        { id: 'pa', category: 'Call', clientOrProject: 'Client M', phone: '0501112222' },
        { id: 'pb', category: 'Viewing', clientOrProject: 'Client N', details: 'JVC 2BR' },
      ],
    },
  })
  report(yesterday, { metrics: { callsMade: 1 }, activities: [{ id: 'x1', category: 'Call', clientOrProject: 'Mr M', phone: '+971 50 111 2222', details: 'Spoke' }] })

  const app = await buildApp()
  let ip = 40
  const login = async (email: string) => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: `127.0.33.${ip++}`,
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native', 'x-swk-build': '52' },
      payload: { email, password: pw },
    })
    assert.equal(r.statusCode, 200, r.body)
    return { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  }
  const agent = await login('saifullah@swk.properties')
  const owner = await login('shabib@swk.properties')
  const call = (h: Record<string, string>, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) =>
    app.inject({ method, url, headers: payload ? { ...h, 'content-type': 'application/json' } : h, payload })

  try {
    let g = (await call(agent, 'GET', '/api/v1/day-plan')).json()
    assert.equal(g.date, tomorrow, 'opens on tomorrow')
    assert.equal(g.canEdit, true)
    assert.equal(g.items.length, 0)
    assert.deepEqual(g.missed.items.map((i: any) => i.id), ['pb'], "yesterday's undone viewing needs a reason")

    const add = await call(agent, 'POST', '/api/v1/day-plan', { category: 'Call', clientOrProject: 'Client R', phone: '0503334444', details: 'Send payment plan' })
    assert.equal(add.statusCode, 200, add.body)
    assert.equal(add.json().targetDate, tomorrow)
    const itemId = add.json().item.id
    g = (await call(agent, 'GET', '/api/v1/day-plan')).json()
    assert.equal(g.items.length, 1)
    let rep = (await call(agent, 'GET', '/api/v1/daily-report')).json().report
    assert.equal(rep.nextDayPlan.targetDate, tomorrow)
    assert.equal(rep.nextDayPlan.plannedActivities.length, 1, "plan lives in today's report draft")
    assert.equal(rep.nextDayPlan.metrics.callsMade, 1, 'plan item moves the planned call count')

    // Daily work still writes to the same draft without touching the plan.
    assert.equal((await call(agent, 'POST', '/api/v1/daily-work', { category: 'Viewing', clientOrProject: 'Client S' })).statusCode, 200)
    rep = (await call(agent, 'GET', '/api/v1/daily-report')).json().report
    assert.equal(rep.activities.length, 1)
    assert.equal(rep.nextDayPlan.plannedActivities.length, 1)

    assert.equal((await call(agent, 'DELETE', `/api/v1/day-plan/${itemId}`)).statusCode, 200)
    rep = (await call(agent, 'GET', '/api/v1/daily-report')).json().report
    assert.equal(rep.nextDayPlan.plannedActivities.length, 0)
    assert.equal(rep.nextDayPlan.metrics.callsMade, 0)
    assert.equal((await call(agent, 'DELETE', '/api/v1/day-plan/nope')).statusCode, 404)
    assert.equal((await call(agent, 'POST', '/api/v1/day-plan', { category: 'Call' })).statusCode, 400, 'empty item refused')

    const why = await call(agent, 'POST', '/api/v1/day-plan/pb/reason', { date: yesterday, reason: 'Client postponed to next week' })
    assert.equal(why.statusCode, 200, why.body)
    assert.equal((await call(agent, 'POST', '/api/v1/day-plan/pb/reason', { date: today, reason: 'too early' })).statusCode, 400)
    assert.equal((await call(agent, 'POST', '/api/v1/day-plan/zz/reason', { date: yesterday, reason: 'not in plan' })).statusCode, 404)

    const past = (await call(agent, 'GET', `/api/v1/day-plan?date=${yesterday}`)).json()
    assert.equal(past.canEdit, false, 'a started day is fixed')
    const byId = Object.fromEntries(past.items.map((i: any) => [i.id, i]))
    assert.equal(byId.pa.status, 'done', 'call matched by phone')
    assert.equal(byId.pb.status, 'missed')
    assert.equal(byId.pb.reason, 'Client postponed to next week')

    const mgr = await call(owner, 'GET', `/api/v1/day-plan?userId=${agentId}&date=${yesterday}`)
    assert.equal(mgr.statusCode, 200, mgr.body)
    assert.equal(mgr.json().own, false)
    assert.equal(mgr.json().canEdit, false)
    assert.ok(mgr.json().items.some((i: any) => i.reason === 'Client postponed to next week'), 'manager sees the reason')
    assert.equal((await call(agent, 'GET', `/api/v1/day-plan?userId=${ownerId}`)).statusCode, 403, 'staff cannot open others’ plans')

    // Team day (GET /api/v1/team-day) for managers, and a manager opening someone's Daily work.
    let empId = q.val<number>(`SELECT id FROM employees WHERE user_id = ?`, agentId)
    if (!empId) empId = q.insert(`INSERT INTO employees (emp_no, name, user_id, status, created_at, updated_at) VALUES ('SWK-T1', 'Saif', ?, 'Active', ?, ?)`, agentId, now, now)
    q.run(`INSERT INTO attendance (employee_id, att_date, check_in, status, created_at, updated_at) VALUES (?, ?, ?, 'Late', ?, ?)`, empId, yesterday, `${yesterday}T06:40:00.000Z`, now, now)
    const td = await call(owner, 'GET', `/api/v1/team-day?date=${yesterday}`)
    assert.equal(td.statusCode, 200, td.body)
    const tj = td.json()
    const me = tj.rows.find((r: any) => r.userId === String(agentId))
    assert.ok(me, 'advisor listed on team day')
    assert.equal(me.checkedIn, true)
    assert.equal(me.late, true)
    assert.equal(me.entries, 1)
    assert.equal(me.plan.total, 2)
    assert.equal(me.plan.done, 1)
    assert.deepEqual(me.plan.open.map((i: any) => [i.id, i.reason]), [['pb', 'Client postponed to next week']])
    assert.equal(me.gap, true)
    assert.equal(tj.rows[0].gap, true, 'gaps listed first')
    assert.ok(tj.summary.planOpen >= 1 && tj.summary.checkedIn >= 1)
    assert.equal((await call(agent, 'GET', '/api/v1/team-day')).statusCode, 403, 'team day is for managers')

    const work = (await call(owner, 'GET', `/api/v1/daily-work?userId=${agentId}&date=${yesterday}`)).json()
    assert.equal(work.own, false)
    assert.equal(work.canEdit, false)
    assert.equal(work.entries.length, 1)
    assert.equal((await call(agent, 'GET', `/api/v1/daily-work?userId=${ownerId}`)).statusCode, 403)

    console.log('day-plan: all checks passed')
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
