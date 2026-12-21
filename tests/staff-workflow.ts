// Staff workflow table (GET /api/v1/team/workflow): calls → enquiries → closings per staff member.
// Owners see every staff row; an advisor sees only their own row.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-staff-workflow-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-staff-workflow-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')

  syncSchema()
  await seedReference()

  const pw = 'SwkWorkflowTest-2026!'
  const setPw = (email: string) => {
    const uid = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email.toLowerCase())!
    assert.ok(uid, `Missing seeded user ${email}`)
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), uid)
    return uid
  }
  const ownerId = setPw('shabib@swk.properties')
  const agentId = setPw('saifullah@swk.properties')

  // Today (Dubai): two enquiries for the advisor, one converted, one lost, one overdue follow-up, two PBX calls (one answered).
  const now = new Date().toISOString()
  const ins = (sql: string, ...p: any[]) => q.run(sql, ...p)
  ins(`INSERT INTO leads (lead_no, company, status, owner_id, created_by, created_at, updated_at) VALUES ('LT-1', 'Client A', 'Converted', ?, ?, ?, ?)`, agentId, agentId, now, now)
  ins(`INSERT INTO leads (lead_no, company, status, owner_id, created_by, created_at, updated_at) VALUES ('LT-2', 'Client B', 'Lost', ?, ?, ?, ?)`, agentId, agentId, now, now)
  ins(
    `INSERT INTO leads (lead_no, company, status, owner_id, created_by, next_follow_up, created_at, updated_at) VALUES ('LT-3', 'Client C', 'Contacted', ?, ?, '2020-01-01', '2020-01-01T08:00:00.000Z', '2020-01-01T08:00:00.000Z')`,
    agentId,
    agentId,
  )
  ins(`INSERT INTO pbx_calls (pbx_call_id, direction, user_id, started_at, answered_at, duration_sec, created_at, updated_at) VALUES ('wf-1', 'out', ?, ?, ?, 40, ?, ?)`, agentId, now, now, now, now)
  ins(`INSERT INTO pbx_calls (pbx_call_id, direction, user_id, started_at, created_at, updated_at) VALUES ('wf-2', 'out', ?, ?, ?, ?)`, agentId, now, now, now)

  const app = await buildApp()
  let ip = 20
  const login = async (email: string) => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: `127.0.31.${ip++}`,
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native', 'x-swk-build': '52' },
      payload: { email, password: pw },
    })
    assert.equal(r.statusCode, 200, `Mobile login failed for ${email}: ${r.body}`)
    return r.json().token as string
  }
  const get = (tok: string, range: string) =>
    app.inject({ method: 'GET', url: `/api/v1/team/workflow?range=${range}`, headers: { authorization: `Bearer ${tok}`, 'x-swk-client': 'native' } })

  try {
    const tokAgent = await login('saifullah@swk.properties')
    const tokOwner = await login('shabib@swk.properties')

    const mine = await get(tokAgent, 'today')
    assert.equal(mine.statusCode, 200, mine.body)
    const m = mine.json()
    assert.equal(m.scope, 'self', 'advisor sees only their own row')
    assert.equal(m.rows.length, 1)
    const row = m.rows[0]
    assert.equal(row.userId, String(agentId))
    assert.equal(row.calls, 2, 'both PBX calls counted')
    assert.equal(row.connected, 1, 'only the answered call is connected')
    assert.equal(row.enquiries, 2, 'two enquiries filed today')
    assert.equal(row.closed, 1, 'converted enquiry counts as closed')
    assert.equal(row.lost, 1)
    assert.equal(row.conversionPct, 50)
    assert.equal(row.overdueFollowUps, 1, 'open enquiry past its follow-up date is overdue')

    const team = await get(tokOwner, 'month')
    assert.equal(team.statusCode, 200, team.body)
    const t = team.json()
    assert.equal(t.scope, 'team', 'owner sees the whole team')
    assert.equal(t.range, 'month')
    assert.ok(t.rows.length > 1, 'owner sees more than one staff row')
    assert.ok(t.rows.some((r: any) => r.userId === String(ownerId)))
    assert.ok(t.totals.closed >= 1 && t.totals.calls >= 2)

    const bad = await app.inject({ method: 'GET', url: '/api/v1/team/workflow' })
    assert.equal(bad.statusCode, 401, 'needs a signed-in staff member')

    // Follow-ups screen (GET /api/v1/follow-ups): open enquiries bucketed by next follow-up date.
    const fu = (tok: string, scope = '') =>
      app.inject({ method: 'GET', url: `/api/v1/follow-ups${scope ? `?scope=${scope}` : ''}`, headers: { authorization: `Bearer ${tok}`, 'x-swk-client': 'native' } })
    ins(`INSERT INTO leads (lead_no, company, phone, status, owner_id, created_by, notes, created_at, updated_at) VALUES ('LT-4', 'Client D', '+971501234567', 'New', ?, ?, ?, ?, ?)`, agentId, agentId, '[2026-01-02 · Saif] Called, no answer\nplain note\n[2026-01-05 · Saif] Sent brochure', now, now)
    ins(`INSERT INTO leads (lead_no, company, status, owner_id, created_by, created_at, updated_at) VALUES ('LT-5', 'Client E', 'Qualified', ?, ?, ?, ?)`, ownerId, ownerId, now, now)

    const fuMine = await fu(tokAgent, 'team')
    assert.equal(fuMine.statusCode, 200, fuMine.body)
    const fm = fuMine.json()
    assert.equal(fm.scope, 'mine', 'advisor asking for team still gets only their own enquiries')
    assert.equal(fm.canSeeTeam, false)
    assert.deepEqual(fm.items.map((i: any) => i.ref).sort(), ['LT-3', 'LT-4'], 'closed enquiries are left out')
    assert.equal(fm.counts.overdue, 1)
    assert.equal(fm.counts.noDate, 1)
    const d = fm.items.find((i: any) => i.ref === 'LT-4')
    assert.equal(d.bucket, 'noDate')
    assert.equal(d.canLog, true, 'owner of the enquiry can log on it')
    assert.equal(d.phone, '+971501234567', 'own enquiry shows the full number, so Call and WhatsApp work')
    assert.deepEqual(d.history.map((h: any) => h.text), ['Sent brochure', 'Called, no answer'], 'history newest first, plain lines skipped')

    const fuTeam = await fu(tokOwner, 'team')
    const ft = fuTeam.json()
    assert.equal(ft.scope, 'team')
    assert.ok(['LT-3', 'LT-4', 'LT-5'].every(r => ft.items.some((i: any) => i.ref === r)), 'owner sees every open enquiry')
    assert.ok(ft.items.every((i: any) => i.canLog), 'full access can log on any enquiry')

    // My cases (GET /api/v1/my-cases): own case files and every own enquiry, open or closed.
    ins(`INSERT INTO jobs (job_no, deal_name, job_status, owner_id, created_by, deal_value, created_at, updated_at) VALUES ('JOB-T1', 'Villa sale', 'Cancelled', ?, ?, 250000000, ?, ?)`, agentId, agentId, now, now)
    const mc = (tok: string) => app.inject({ method: 'GET', url: '/api/v1/my-cases', headers: { authorization: `Bearer ${tok}`, 'x-swk-client': 'native' } })
    const mineCases = (await mc(tokAgent)).json()
    assert.equal(mineCases.scope, 'mine')
    assert.deepEqual(mineCases.enquiries.map((e: any) => e.ref).sort(), ['LT-1', 'LT-2', 'LT-3', 'LT-4'], 'own enquiries, closed ones included')
    const job = mineCases.cases.find((c: any) => c.ref === 'JOB-T1')
    assert.ok(job, 'own case file listed')
    assert.equal(mineCases.enquiries.find((e: any) => e.ref === 'LT-4').phone, '+971501234567')
    assert.equal(job.state, 'lost')
    assert.equal(job.valueAed, 2500000)
    const allCases = (await mc(tokOwner)).json()
    assert.equal(allCases.scope, 'all')
    assert.ok(allCases.enquiries.some((e: any) => e.ref === 'LT-5') && allCases.cases.some((c: any) => c.ref === 'JOB-T1'))

    // Today columns: a logged entry shows in the table and in the Home card's recent list.
    const H = { authorization: `Bearer ${tokAgent}`, 'x-swk-client': 'native' }
    assert.equal(row.logged, 0)
    assert.equal(row.planTotal, 0)
    assert.equal(row.tomorrowPlanned, 0)
    assert.equal(row.dueToday, 0)
    const logged = await app.inject({ method: 'POST', url: '/api/v1/daily-work', headers: H, payload: { category: 'Meeting', clientOrProject: 'Client M', outcome: 'Wants 2BR' } })
    assert.equal(logged.statusCode, 200, logged.body)
    const after = (await get(tokAgent, 'week')).json()
    assert.equal(after.rows[0].logged, 1, 'logged entry counted in the Today columns')
    assert.equal(after.totals.logged, 1)
    const dash = (await app.inject({ method: 'GET', url: '/api/v1/dashboard/overview', headers: H })).json()
    assert.equal(dash.todayDailyWork.recent[0].clientOrProject, 'Client M', 'Home card lists the latest entry')

    console.log('staff-workflow: all checks passed')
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
