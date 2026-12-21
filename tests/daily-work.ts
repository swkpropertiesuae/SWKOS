// Daily work (GET/POST/DELETE /api/v1/daily-work): one entry at a time into today's daily-report draft,
// moving the section counters and ticking off yesterday's planned items.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-daily-work-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-daily-work-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')

  syncSchema()
  await seedReference()

  const pw = 'SwkDailyWork-2026!'
  const setPw = (email: string) => {
    const uid = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email.toLowerCase())!
    assert.ok(uid, `Missing seeded user ${email}`)
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), uid)
    return uid
  }
  const agentId = setPw('saifullah@swk.properties')

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  const yesterday = d.toISOString().slice(0, 10)
  const now = new Date().toISOString()
  // Yesterday's submitted report planned one call for today.
  q.run(
    `INSERT INTO daily_reports (user_id, report_date, status, system_snapshot, created_at, updated_at) VALUES (?, ?, 'Submitted (Frozen)', ?, ?, ?)`,
    agentId,
    yesterday,
    JSON.stringify({ staff_report: { nextDayPlan: { targetDate: today, metrics: { callsMade: 1 }, summary: 'Call Client P', plannedActivities: [{ id: 'pl1', category: 'Call', clientOrProject: 'Client P', phone: '+971 50 123 4567', details: 'Discuss offer' }] } } }),
    now,
    now,
  )

  const app = await buildApp()
  const r = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    remoteAddress: '127.0.32.9',
    headers: { 'content-type': 'application/json', 'x-swk-client': 'native', 'x-swk-build': '52' },
    payload: { email: 'saifullah@swk.properties', password: pw },
  })
  assert.equal(r.statusCode, 200, r.body)
  const headers = { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  const call = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) =>
    app.inject({ method, url, headers: payload ? { ...headers, 'content-type': 'application/json' } : headers, payload })

  try {
    let g = (await call('GET', '/api/v1/daily-work')).json()
    assert.equal(g.date, today)
    assert.equal(g.canEdit, true)
    assert.equal(g.entries.length, 0)
    assert.equal(g.plan.length, 1, "yesterday's planned call shows on today")
    assert.equal(g.plan[0].done, false)

    const a = await call('POST', '/api/v1/daily-work', { category: 'Call', phone: '050 123 4567', clientOrProject: 'Client P', outcome: 'Answered', details: 'Agreed to view Saturday' })
    assert.equal(a.statusCode, 200, a.body)
    assert.equal(a.json().matchedPlan, 'Client P', 'same type and phone matches the plan item')
    const v = await call('POST', '/api/v1/daily-work', { category: 'Viewing', clientOrProject: 'Client Q', details: 'Showed 2BR in JVC' })
    assert.equal(v.statusCode, 200, v.body)
    const viewingId = v.json().entry.id

    g = (await call('GET', '/api/v1/daily-work')).json()
    assert.equal(g.entries.length, 2)
    assert.equal(g.entries[0].category, 'Viewing', 'newest first')
    assert.equal(g.planDone, 1)
    assert.equal(g.counts.Call, 1)

    let rep = (await call('GET', '/api/v1/daily-report')).json().report
    assert.equal(rep.activities.length, 2, 'entries live in the daily report draft')
    assert.equal(rep.metrics.callsMade, 1)
    assert.equal(rep.metrics.viewingsConducted, 1)
    assert.equal(rep.submitted, false)

    assert.equal((await call('DELETE', `/api/v1/daily-work/${viewingId}`)).statusCode, 200)
    rep = (await call('GET', '/api/v1/daily-report')).json().report
    assert.equal(rep.activities.length, 1)
    assert.equal(rep.metrics.viewingsConducted, 0, 'removing an entry moves its counter back')

    assert.equal((await call('DELETE', '/api/v1/daily-work/nope')).statusCode, 404)
    assert.equal((await call('POST', '/api/v1/daily-work', { category: 'Call' })).statusCode, 400, 'empty entry refused')

    const past = (await call('GET', `/api/v1/daily-work?date=${yesterday}`)).json()
    assert.equal(past.canEdit, false, 'past days are read-only')
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/daily-work' })).statusCode, 401)

    console.log('daily-work: all checks passed')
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
