// Quick daily work and plan entry, the staff report, the monthly attendance sheet with its salary deduction,
// posts sent to chosen staff, the app's menu, and opening an OS page from the app.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'swk-staff-desk-'))
process.env.APP_SECRET ||= 'test-swk-staff-desk-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { attendanceMonth } = await import('../src/server/domain/attendance-month')
  const { setSettings } = await import('../src/server/settings')
  syncSchema()
  await seedReference()
  const pw = 'SwkStaffDesk-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
  const idOf = (email: string) => q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email)!
  const talhaId = idOf('talha@swk.properties'), fareedId = idOf('fareed@swk.rent')
  const app = await buildApp()
  await app.ready()
  let ip = 10
  const login = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', remoteAddress: `127.0.40.${ip++}`, headers: { 'x-swk-client': 'native' }, payload: { email, password: pw } })
    assert.equal(r.statusCode, 200, r.body)
    const headers = { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
    return async (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: any, code = 200) => {
      const x = await app.inject({ method, url, headers, ...(payload ? { payload } : {}) })
      assert.equal(x.statusCode, code, `${email} ${method} ${url}: ${x.body.slice(0, 300)}`)
      return String(x.headers['content-type']).includes('json') ? x.json() : x.body
    }
  }
  const owner = await login('shabib@swk.properties'), manager = await login('haseeb@swk.properties'), hr = await login('rahaba@swk.properties')
  const talha = await login('talha@swk.properties'), fareed = await login('fareed@swk.rent')
  const now = new Date().toISOString()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())

  // ── Quick entry
  assert.equal((await fareed('POST', '/api/v1/daily-work/quick', { target: 'work', category: 'Call', delta: 5 })).qty, 5)
  assert.equal((await fareed('POST', '/api/v1/daily-work/quick', { target: 'work', category: 'Call', delta: 10 })).qty, 15)
  assert.equal((await fareed('POST', '/api/v1/daily-work/quick', { target: 'work', category: 'Call', delta: -1 })).qty, 14)
  assert.equal((await fareed('POST', '/api/v1/daily-work/lines', { target: 'work', category: 'Call', text: 'Ahmed Ali 050 123 4567 interested, 2BR in JVC\n\nSara, no answer' })).added, 2)
  const work = await fareed('GET', '/api/v1/daily-work')
  assert.equal(work.counts.Call, 16)
  const ahmed = work.entries.find((e: any) => e.clientOrProject === 'Ahmed Ali')
  assert.deepEqual([ahmed.phone, ahmed.outcome, ahmed.details], ['050 123 4567', 'Interested', 'interested, 2BR in JVC'])
  assert.equal(work.entries.find((e: any) => e.clientOrProject === 'Sara').outcome, 'No answer')
  await fareed('POST', '/api/v1/daily-work/quick', { target: 'work', category: 'Call', delta: -500 })
  assert.equal((await fareed('GET', '/api/v1/daily-work')).counts.Call, 2, 'a count never goes below zero and leaves the entries alone')
  await fareed('POST', '/api/v1/daily-work/quick', { target: 'work', category: 'Call', delta: 20 })
  q.insert(`INSERT INTO leads (lead_no, contact_name, phone, status, owner_id, created_by, next_follow_up, created_at, updated_at) VALUES ('L-1', 'Due Client', '0501112222', 'New', ?, ?, ?, ?, ?)`, fareedId, fareedId, today, now, now)
  await fareed('POST', '/api/v1/daily-work/quick', { target: 'plan', category: 'Call', delta: 30 })
  assert.equal((await fareed('POST', '/api/v1/day-plan/fill', {})).added, 1)
  assert.equal((await fareed('POST', '/api/v1/day-plan/fill', {})).added, 0, 'filling twice adds nothing twice')

  // ── The Owner sees what was entered; staff do not see each other
  const row = (await owner('GET', '/api/v1/team/workflow?range=today')).rows.find((r: any) => r.userId === String(fareedId))
  assert.equal(row.calls, 22)
  assert.equal(row.tomorrowPlanned, 2)
  const detail = await owner('GET', `/api/v1/team/workflow/${fareedId}?range=month`)
  assert.equal(detail.work[0].entries.length, 3)
  assert.deepEqual(detail.planTomorrow.map((p: any) => [p.category, p.qty]).sort(), [['Call', 30], ['Follow-up', 1]])
  assert.equal(detail.followUps[0].client, 'Due Client')
  await manager('GET', `/api/v1/team/workflow/${fareedId}`)
  await manager('GET', `/api/v1/team/workflow/${idOf('shabib@swk.properties')}`, undefined, 404)
  await talha('GET', `/api/v1/team/workflow/${fareedId}`, undefined, 403)
  assert.deepEqual((await talha('GET', '/api/v1/team/workflow?range=month')).rows.map((r: any) => r.userId), [String(talhaId)])

  // ── Monthly attendance: November 2026 has 30 days and 5 Sundays, so 25 working days
  const emp = q.val<number>(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL`, fareedId)!
  q.run(`UPDATE employees SET basic_salary = 200000, housing_allowance = 50000, transport_allowance = 0, other_allowance = 0, join_date = '2026-01-01', compensation_model = NULL WHERE id = ?`, emp)
  const day = (d: string, inAt: string | null, status: string) => q.insert(`INSERT INTO attendance (employee_id, att_date, check_in, check_out, hours, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`, emp, d, inAt && `${d}T${inAt}`, inAt && `${d}T19:00`, 9, status, now, now)
  const working = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`).filter(d => new Date(`${d}T00:00:00Z`).getUTCDay() !== 0)
  assert.equal(working.length, 25)
  // 2 absent, 1 half day, 1 unpaid leave, 3 late, the rest on time.
  working.forEach((d, i) => { if (i === 5 || i === 6 || i === 8) return; day(d, i < 3 ? '10:20' : '09:55', i === 7 ? 'Half day' : 'Present') })
  q.insert(`INSERT INTO leave_requests (employee_id, type, from_date, to_date, status, created_at, updated_at) VALUES (?, 'Unpaid', ?, ?, 'Approved', ?, ?)`, emp, working[8], working[8], now, now)
  const mine = () => attendanceMonth('2026-11', '2026-12-05').find(r => r.employeeId === emp)!
  let m = mine()
  assert.deepEqual([m.absent, m.half, m.unpaidLeave, m.late, m.lateMinutes, m.gross, m.dayPay, m.deductionDays, m.deduction], [2, 1, 1, 3, 60, 2500, 100, 3.5, 350])
  setSettings({ attendance_policy: { latesPerDay: 3, holidays: [working[5]] } })
  m = mine()
  assert.deepEqual([m.absent, m.deductionDays, m.deduction], [1, 3.5, 350], 'the holiday removes one absence; three lates cost one day under this rule')
  setSettings({ attendance_policy: { latesPerDay: 0, holidays: [] } })
  assert.ok(attendanceMonth('2026-11', '2026-12-05').filter(r => r.employeeId !== emp).every(r => r.noRecord && r.deduction === 0), 'nobody loses pay in a month without any check-in of theirs')
  assert.ok(!attendanceMonth('2026-11').some(r => /shabib|rex/i.test(r.name)), 'Owner and Independent are not on the sheet')

  const sheet = await hr('GET', '/api/v1/attendance/month?month=2026-11')
  assert.equal(sheet.scope, 'team')
  assert.equal(sheet.rows.find((r: any) => r.employeeId === emp).deduction, 350)
  assert.equal((await manager('GET', '/api/v1/attendance/month?month=2026-11')).scope, 'team')
  assert.deepEqual((await fareed('GET', '/api/v1/attendance/month?month=2026-11')).rows.map((r: any) => r.employeeId), [emp], 'staff see their own month only')
  assert.match(await owner('GET', '/api/v1/attendance/month?month=2026-11&format=csv'), /Deduction \(AED\)/)
  await fareed('POST', '/api/v1/attendance/month/mark', { date: working[6], employeeId: emp, status: 'Present' }, 403)
  await owner('POST', '/api/v1/attendance/month/mark', { date: working[6], employeeId: emp, status: 'Present' })
  assert.equal(mine().deduction, 250)
  await owner('POST', '/api/v1/attendance/month/mark', { date: working[5], status: 'Public holiday' })
  assert.equal(mine().deduction, 150)
  await hr('PUT', '/api/v1/attendance/policy', { latesPerDay: 1 }, 403)
  await owner('POST', '/api/hr/payroll/generate', { period: '2026-11' })
  assert.deepEqual(q.get(`SELECT deductions, net_pay FROM payslips WHERE employee_id = ? AND period = '2026-11'`, emp), { deductions: 15000, net_pay: 235000 }, 'the payslip matches the sheet')

  // ── Social Media Studio
  const post = (await talha('POST', '/api/social-media/daily-updates', { title: 'Marina launch', caption: 'New', seoTitle: 'Dubai Marina homes', assignTo: [fareedId] })).dailyUpdate
  await fareed('POST', '/api/social-media/daily-updates', { title: 'Mine' }, 403)
  const seen = (await fareed('GET', '/api/social-media/overview')).dailyUpdates.find((d: any) => d.id === post.id)
  assert.equal(seen.seoTitle, 'Dubai Marina homes')
  assert.ok(seen.mine && !seen.targets.length)
  const saif = await login('saifullah@swk.properties')
  assert.ok(!(await saif('GET', '/api/social-media/overview')).dailyUpdates.some((d: any) => d.id === post.id), 'a post goes to the chosen staff only')
  await saif('PATCH', `/api/social-media/daily-updates/${post.id}/my-post`, { platform: 'instagram', posted: true }, 404)
  await fareed('PATCH', `/api/social-media/daily-updates/${post.id}/my-post`, { platform: 'instagram', posted: true, postUrl: 'javascript:alert(1)' }, 400)
  await fareed('PATCH', `/api/social-media/daily-updates/${post.id}/my-post`, { platform: 'instagram', posted: true, postUrl: 'https://instagram.com/p/1' })
  assert.equal((await owner('GET', '/api/social-media/overview')).dailyUpdates.find((d: any) => d.id === post.id).targets[0].posted.instagram.url, 'https://instagram.com/p/1')
  const raw = (await fareed('POST', '/api/social-media/submissions', { title: 'My walkthrough', caption: 'raw' })).submission
  await talha('PATCH', `/api/social-media/submissions/${raw.id}/edit`, { status: 'Edited & Returned', editedCaption: 'Final', seoTitle: 'JVC tour', seoDescription: 'Two bedrooms' })
  const back = (await fareed('GET', '/api/social-media/overview')).submissions.find((s: any) => s.id === raw.id)
  assert.deepEqual([back.editedCaption, back.seoTitle, back.seoDescription], ['Final', 'JVC tour', 'Two bedrooms'])
  assert.equal((await saif('GET', '/api/social-media/overview')).submissions.length, 0, 'edited content goes back to its sender only')

  // ── The app's menu follows the OS menu and its permissions
  const paths = async (who: typeof owner) => (await who('GET', '/api/v1/launcher')).apps.flatMap((a: any) => a.items.map((i: any) => i.to))
  const ownerMenu = await paths(owner), staffMenu = await paths(fareed)
  assert.ok(['/owner', '/staff-report', '/attendance-sheet', '/e/jobs', '/admin/settings'].every(p => ownerMenu.includes(p)))
  assert.ok(['/daily-work', '/attendance-sheet', '/social-media'].every(p => staffMenu.includes(p)))
  assert.ok(!['/owner', '/staff-report', '/admin/settings', '/e/payslips'].some(p => staffMenu.includes(p)))
  assert.ok((await owner('GET', '/api/v1/entity/jobs')).fields.some((f: any) => f.list))
  await fareed('GET', '/api/v1/entity/employees', undefined, 403)

  // ── OS page from the app: one use, own account, own site only
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/api/meta']) await fareed('POST', '/api/v1/os-link', { path: bad }, 400)
  const { url } = await fareed('POST', '/api/v1/os-link', { path: '/daily-work' })
  const open = await app.inject({ method: 'GET', url })
  assert.equal(open.headers.location, '/daily-work')
  const cookie = open.cookies[0]!
  assert.ok(cookie.httpOnly)
  assert.equal((await app.inject({ method: 'GET', url: '/api/meta', cookies: { [cookie.name]: cookie.value } })).statusCode, 200)
  const again = await app.inject({ method: 'GET', url })
  assert.equal(again.headers.location, '/login')
  assert.equal(again.cookies.length, 0)

  await app.close()
  console.log('staff-desk: all checks passed')
  process.exit(0)
}
main().catch(e => { console.error(e); process.exit(1) })
