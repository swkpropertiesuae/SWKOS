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
