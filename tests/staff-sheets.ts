import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Expenses, claims between staff, the sheets of every entry, and bulk calling lists: who may see and do what.
process.env.DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'swk-staff-sheets-'))
process.env.APP_SECRET ||= 'test-swk-staff-sheets-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { buildXlsxBuffer } = await import('../src/server/domain/xlsx-builder')
  const { phoneOf, readBulkRows, sheetShape } = await import('../src/server/domain/bulk-rows')
  syncSchema()
  await seedReference()
  const pw = 'SwkSheets-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
  const app = await buildApp()
  await app.ready()
  const PEOPLE = { owner: 'shabib@swk.properties', admin: 'admin@swk.properties', manager: 'haseeb@swk.properties', rex: 'rex@swk.properties', talha: 'talha@swk.properties', fareed: 'fareed@swk.rent', hr: String(q.val(`SELECT u.email FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'HR' ORDER BY u.id`)) }
  type Who = keyof typeof PEOPLE
  const id = {} as Record<Who, number>, head = {} as Record<Who, Record<string, string>>
  for (const [k, email] of Object.entries(PEOPLE) as [Who, string][]) {
    id[k] = Number(q.val(`SELECT id FROM users WHERE lower(email) = lower(?)`, email))
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email, password: pw } })
    assert.equal(r.statusCode, 200, `${k}: ${r.body}`)
    head[k] = { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  }
  const call = async (who: Who, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: any, want = 200) => {
    const r = await app.inject({ method, url, headers: { ...head[who], ...(Buffer.isBuffer(payload) ? { 'content-type': 'application/octet-stream' } : {}) }, ...(payload ? { payload } : {}) })
    assert.equal(r.statusCode, want, `${who} ${method} ${url}: ${r.body.slice(0, 300)}`)
    return r.headers['content-type']?.toString().includes('json') ? r.json() : r
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())
  const everyone = Object.keys(PEOPLE) as Who[]
  const see = async (url: string, text: string, who: Who[]) => {
    for (const w of everyone) assert.equal(JSON.stringify(await call(w, 'GET', url)).includes(text), who.includes(w), `${w} ${who.includes(w) ? 'must' : 'must not'} see ${text} at ${url}`)
  }

  // ── company expense: add, approve, claim, pay ──
  const spend = (what: string, extra = {}) => ({ date: today, category: 'Fuel', description: what, amount: 120.5, ...extra })
  const ex = await call('talha', 'POST', '/api/v1/expenses', spend('Petrol for JVC visit'))
  const url = `/api/v1/expenses/company/${ex.id}`
  await see('/api/v1/expenses', 'Petrol for JVC visit', ['owner', 'admin', 'manager', 'talha'])
  await see('/api/v1/sheets/expenses', 'Petrol for JVC visit', ['owner', 'admin', 'manager', 'talha'])
  await call('talha', 'POST', `${url}/claim`, {}, 400) // not approved yet
  await call('talha', 'POST', `${url}/approve`, {}, 400) // never his own
  await call('fareed', 'POST', `${url}/approve`, {}, 404)
  await call('manager', 'POST', `${url}/approve`, {})
  assert.ok(q.val(`SELECT journal_id FROM expenses WHERE id = ?`, ex.id), 'the approval writes the accounting entry')
  await call('talha', 'POST', `${url}/claim`, {})
  assert.equal((await call('talha', 'GET', '/api/v1/expenses')).company[0].status, 'Claimed')
  const account = (await call('admin', 'GET', '/api/v1/expenses')).accounts[0]
  if (account) { await call('admin', 'POST', `${url}/pay`, { accountId: account.id }); assert.equal((await call('talha', 'GET', '/api/v1/expenses')).company[0].status, 'Paid') }
  await call('rex', 'POST', '/api/v1/expenses', spend('Rex private lunch')).catch(() => q.insert(`INSERT INTO expenses (expense_no, employee_id, expense_date, category, description, amount, status, created_by, created_at, updated_at) VALUES ('EXP-R', NULL, ?, 'Meals', 'Rex private lunch', 100, 'Submitted', ?, ?, ?)`, today, id.rex, today, today))
  await see('/api/v1/expenses', 'Rex private lunch', ['owner', 'admin', 'rex'])
  // the phone's Approvals screen takes the same step
  const second = await call('fareed', 'POST', '/api/v1/expenses', spend('Site photos'))
  await call('owner', 'POST', `/api/v1/approvals/${encodeURIComponent(`exp:${second.id}`)}/decide`, { decision: 'APPROVE' })
  assert.ok(q.val(`SELECT journal_id FROM expenses WHERE id = ?`, second.id))

  // ── receipt ──
  const wait = await call('talha', 'POST', '/api/v1/expenses', spend('Taxi with receipt'))
  const form = Buffer.concat([Buffer.from('--b\r\ncontent-disposition: form-data; name="file"; filename="bill%201.pdf"\r\ncontent-type: application/pdf\r\n\r\n%PDF-1.4 bill\r\n--b--\r\n')])
  const receipt = `/api/v1/expenses/company/${wait.id}/receipt`
  const sent = await app.inject({ method: 'POST', url: receipt, headers: { ...head.talha, 'content-type': 'multipart/form-data; boundary=b' }, payload: form })
  assert.equal(sent.statusCode, 200, sent.body)
  assert.match((await call('manager', 'GET', receipt)).body, /%PDF-1.4 bill/)
  await call('fareed', 'GET', receipt, undefined, 404)

  // ── one staff member claims from another ──
  const claim = await call('talha', 'POST', '/api/v1/expenses', spend('Shared portal advert', { claimFrom: id.fareed }))
  await see('/api/v1/expenses', 'Shared portal advert', ['owner', 'admin', 'manager', 'talha', 'fareed'])
  await see('/api/v1/sheets/staff-claims', 'Shared portal advert', ['owner', 'admin', 'manager', 'talha', 'fareed'])
  await call('talha', 'POST', `/api/v1/expenses/staff/${claim.id}/accept`, {}, 400)
  await call('fareed', 'POST', `/api/v1/expenses/staff/${claim.id}/accept`, {})
  await call('fareed', 'POST', `/api/v1/expenses/staff/${claim.id}/received`, {}, 400)
  await call('talha', 'POST', `/api/v1/expenses/staff/${claim.id}/received`, {})
  assert.equal((await call('fareed', 'GET', '/api/v1/expenses')).staff[0].status, 'Settled')
  await call('rex', 'POST', '/api/v1/expenses', spend('Rex to owner', { claimFrom: id.owner }))
  await see('/api/v1/expenses', 'Rex to owner', ['owner', 'admin', 'rex'])

  // ── daily work, plan and next-day plan sheets ──
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10)
  const act = (cid: string, client: string) => ({ id: cid, time: '10:00', category: 'Calls', clientOrProject: client, phone: '+971501112233', details: 'x', outcome: 'Interested' })
  const report = (who: Who, date: string, acts: any[], plan: any[]) => q.insert(`INSERT INTO daily_reports (report_no, user_id, report_date, status, system_snapshot, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`, `R-${who}-${date}`, id[who], date, 'Draft', JSON.stringify({ staff_report: { metrics: { callsMade: 7 }, activities: acts, nextDayPlan: { targetDate: date === today ? tomorrow : today, summary: '', plannedActivities: plan } } }), today, today)
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400_000).toISOString().slice(0, 10)
  report('talha', yesterday, [], [act('a1', 'Planned-Talha')])
  report('talha', today, [act('w1', 'Worked-Talha'), act('p-a1', 'Planned-Talha')], [act('a2', 'Next-Talha')])
  report('rex', today, [act('w2', 'Worked-Rex')], [])
  const range = `from=${yesterday}&to=${tomorrow}`
  await see(`/api/v1/sheets/daily-work?${range}`, 'Worked-Talha', ['owner', 'admin', 'manager', 'talha'])
  await see(`/api/v1/sheets/daily-work?${range}`, 'Worked-Rex', ['owner', 'admin', 'rex'])
  await see(`/api/v1/sheets/next-day-plan?${range}`, 'Next-Talha', ['owner', 'admin', 'manager', 'talha'])
  await see(`/api/v1/sheets/daily-numbers?${range}`, 'Talha', ['owner', 'admin', 'manager', 'talha'])
  const plan = (await call('talha', 'GET', `/api/v1/sheets/daily-plan?${range}`)).rows
  assert.deepEqual(plan.map((r: any) => [r.date, r.client, r.state]), [[tomorrow, 'Next-Talha', 'Planned'], [today, 'Planned-Talha', 'Done']])
  for (const w of everyone) for (const s of (await call(w, 'GET', '/api/v1/sheets')).sheets) {
    const d = await call(w, 'GET', `/api/v1/sheets/${s.key}?${range}`)
    assert.equal(d.columns[0].key, 'date')
    if (w === 'owner') { const x = await call(w, 'GET', `/api/v1/sheets/${s.key}?${range}&format=xlsx`); assert.equal(x.rawPayload.subarray(0, 2).toString(), 'PK') }
  }

  // ── reading files ──
  for (const [raw, want] of [['050-123 4567', '+971501234567'], ['971501234567', '+971501234567'], ['00971 50 123 4567', '+971501234567'], ['+44 7700 900123', '+447700900123'], ['0501234567 / 0559999999', '+971501234567'], ['Mob: 501234567', '+971501234567'], ['04 123 4567', '+97141234567'], ['12/12/2026', ''], ['2026-12-31', ''], ['1,250,000', ''], ["'+971 50 123 4567", '+971501234567'], ['n/a', '']]) assert.equal(phoneOf(raw!), want, raw)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-bulk-'))
  const rowsOf = async (body: Buffer) => { const f = path.join(dir, 'x'); fs.writeFileSync(f, body); const out: string[][] = []; for await (const r of readBulkRows(f)) out.push(r.cells); return out }
  assert.deepEqual(await rowsOf(Buffer.from('Name;Mobile\n"Ali; ""Jr"""\n')), [['Name', 'Mobile'], ['Ali; "Jr"']])
  assert.deepEqual(await rowsOf(Buffer.from('\ufeffName\tMobile\nسارة\t0501234567', 'utf16le')), [['Name', 'Mobile'], ['سارة', '0501234567']])
  const old = await rowsOf(fs.readFileSync('tests/fixtures/owners-old-excel.xls'))
  assert.deepEqual(old, [['Owner Name', 'Mobile', 'Bought on'], ['Old File Omar', '971505550001', '2024-05-03'], ['سارة', '050 555 0002', '2024-05-04']])
  assert.deepEqual(sheetShape(old), { headers: old[0], first: 1, phone: [1], name: 0 })
  await assert.rejects(rowsOf(Buffer.from('%PDF-1.7')), /Excel/)

  // ── bulk list: 25,000 rows, 60 columns, in pieces ──
  const N = 25_000, wide = Array.from({ length: 57 }, (_, i) => `Extra ${i + 1}`)
  const xlsx = buildXlsxBuffer([{ name: 'Owners', headers: ['Owner name', 'Mobile', 'Tower', ...wide], rows: [...Array.from({ length: N - 2 }, (_, i) => [`Owner ${i}`, String(971500000000 + i), `Tower ${i % 9}`, ...(i < 50 ? wide : [])]), ['Twice', '+971 50 000 0000', ''], ['Nobody', '', '']] }])
  for (const w of ['manager', 'talha', 'hr', 'rex'] as Who[]) await call(w, 'POST', '/api/v1/call-lists', { name: 'No', fileName: 'x.csv' }, 403)
  const { id: listId } = await call('admin', 'POST', '/api/v1/call-lists', { name: 'Marina owners', fileName: 'owners.xlsx' })
  const L = `/api/v1/call-lists/${listId}`
  for (let at = 0; at < xlsx.length; at += 300_000) {
    await call('admin', 'PUT', `${L}/part?at=${at}`, xlsx.subarray(at, at + 300_000))
    if (!at) await call('admin', 'PUT', `${L}/part?at=0`, xlsx.subarray(0, 300_000)) // the same piece again is not added twice
  }
  await call('admin', 'PUT', `${L}/part?at=5`, Buffer.from('zz'), 409)
  await call('admin', 'POST', `${L}/read`)
  let list: any
  for (let i = 0; i < 300; i++) { list = (await call('admin', 'GET', '/api/v1/call-lists')).lists[0]; if (list.status !== 'Reading') break; await new Promise(r => setTimeout(r, 100)) }
  assert.deepEqual([list.status, list.total, list.duplicates, list.noNumber, list.free], ['Ready', N, 1, 1, N - 2], JSON.stringify(list))
  // hand-out: Owner, Admin and HR only
  for (const w of ['manager', 'talha', 'rex'] as Who[]) { await call(w, 'GET', '/api/v1/call-lists', undefined, 403); await call(w, 'POST', `${L}/assign`, { people: [{ userId: id.talha, count: 1 }] }, 403) }
  await call('hr', 'POST', `${L}/assign`, { people: [{ userId: id.talha, count: 1000 }, { userId: id.fareed, count: 500 }] })
  await call('owner', 'POST', `${L}/assign`, { people: [{ userId: id.rex, count: 10 }] })
  await call('owner', 'POST', `${L}/assign`, { people: [{ userId: id.rex, count: N }] }, 400)
  // each person's own sheet
  let mine = await call('talha', 'GET', '/api/v1/my-calls')
  assert.deepEqual([mine.counts.all, mine.counts.todo, mine.rows.length, mine.people.length], [1000, 1000, 50, 0])
  assert.equal(mine.rows[0].details.length, 60)
  await call('talha', 'GET', `/api/v1/my-calls?user=${id.fareed}`, undefined, 403)
  await call('manager', 'GET', `/api/v1/my-calls?user=${id.rex}`, undefined, 403)
  assert.equal((await call('manager', 'GET', `/api/v1/my-calls?user=${id.fareed}`)).counts.all, 500)
  const other = (await call('fareed', 'GET', '/api/v1/my-calls')).rows[0]
  await call('talha', 'POST', `/api/v1/my-calls/${other.id}`, { status: 'No Answer' }, 404)
  const first = mine.rows[0]
  await call('talha', 'POST', `/api/v1/my-calls/${first.id}`, { status: 'No Answer' })
  await call('talha', 'POST', `/api/v1/my-calls/${first.id}`, { status: 'Callback Later', remark: 'After 5', followUp: today })
  mine = await call('talha', 'GET', '/api/v1/my-calls?view=followups')
  assert.deepEqual([mine.counts.todo, mine.counts.today, mine.counts.followups, mine.rows[0].calls, mine.rows[0].remark], [999, 1, 1, 2, 'After 5'])
  assert.equal(q.val(`SELECT COUNT(*) FROM cold_calls WHERE owner_id = ? AND phone = ?`, id.talha, first.phone), 1, 'one row in the Cold Calling Sheet, not one per call')
  await see('/api/v1/sheets/call-log', 'After 5', ['owner', 'admin', 'manager', 'hr', 'talha'])
  await see('/api/v1/sheets/numbers-given', 'Marina owners', everyone)
  assert.equal((await call('talha', 'GET', '/api/v1/sheets/call-daily')).totals.calls, 2)
  // take back what was not called, with a record
  assert.equal((await call('hr', 'POST', `${L}/take-back`, { userId: id.talha })).count, 999)
  const detail = await call('hr', 'GET', L)
  assert.deepEqual(detail.record.map((r: any) => [r.action, r.quantity]), [['Taken back', 999], ['Given', 10], ['Given', 500], ['Given', 1000]])
  assert.equal(detail.staff.find((s: any) => s.id === id.talha).assigned, 1)
  assert.equal((await call('owner', 'GET', `${L}/export`)).body.trim().split('\n').length, N + 1)
  await call('hr', 'GET', `${L}/export`, undefined, 403)
  // a bad file says why
  const junk = await call('owner', 'POST', '/api/v1/call-lists', { name: 'Bad', fileName: 'x.pdf' })
  await call('owner', 'PUT', `/api/v1/call-lists/${junk.id}/part?at=0`, Buffer.from('%PDF-1.7'))
  await call('owner', 'POST', `/api/v1/call-lists/${junk.id}/read`)
  await new Promise(r => setTimeout(r, 200))
  const j = (await call('owner', 'GET', '/api/v1/call-lists')).lists[0]
  assert.equal(j.status, 'Failed'); assert.match(j.error, /Excel/)
  await app.close()
  console.log('staff-sheets: all checks passed')
}
main().then(() => process.exit(0), e => { console.error(e); process.exit(1) })
