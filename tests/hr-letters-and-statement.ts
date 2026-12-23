// Letter requests (staff ask, HR answers, nobody else reads them), the fixed-rate reminder, and the bank statement reader.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const own = !process.env.DATA_DIR
const dir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-letters-'))
process.env.DATA_DIR = dir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-letters-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { createRecord, getDef, SYSTEM_CTX } = await import('../src/server/engine')
  const { daily } = await import('../src/server/scheduler')
  const { addDays, todayStr } = await import('../src/server/util')
  const { buildApp } = await import('../src/server/app')
  syncSchema()
  await seedReference()
  const pw = 'SwkLetters-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
  const app = await buildApp()
  await app.ready()
  const idOf = (email: string) => q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email)!
  let ip = 1
  const login = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', remoteAddress: `127.0.8.${ip++}`, headers: { 'x-swk-client': 'native' }, payload: { email, password: pw } })
    assert.equal(r.statusCode, 200, r.body)
    return { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  }
  const call = (method: 'GET' | 'POST' | 'PUT', url: string, headers: Record<string, string> = {}, payload?: any) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) })
  const told = (userId: number, like: string) => Number(q.val(`SELECT COUNT(*) FROM notifications WHERE user_id = ? AND title LIKE ?`, userId, like))
  const send = (headers: Record<string, string>, name: string, type: string, body: Buffer) => {
    const b = 'swkstatement'
    return app.inject({
      method: 'POST', url: '/api/mortgage-desk/read-statement', headers: { ...headers, 'content-type': `multipart/form-data; boundary=${b}` },
      payload: Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`), body, Buffer.from(`\r\n--${b}--\r\n`)]),
    })
  }

  try {
    const [hr, asif, other, owner] = [await login('rahaba@swk.properties'), await login('asif@swk.properties'), await login('sanketh@swk.properties'), await login('shabib@swk.properties')]
    const asifId = idOf('asif@swk.properties'), hrId = idOf('rahaba@swk.properties')

    // staff ask for themselves only, and cannot mark their own letter ready
    const asked = await call('POST', '/api/e/hr_letters', asif, { letter_type: 'Salary certificate', addressed_to: 'Emirates NBD', status: 'Ready', hr_note: 'mine' })
    assert.ok([200, 201].includes(asked.statusCode), asked.body)
    const letter = asked.json()
    assert.equal(letter.status, 'Requested')
    assert.ok(!letter.hr_note)
    assert.ok(told(hrId, '%asked for a letter%') === 1, 'HR is told')
    assert.equal((await call('POST', `/api/hr/letters/${letter.id}/ready`, asif, { note: 'x' })).statusCode, 403)
    await call('PUT', `/api/e/hr_letters/${letter.id}`, asif, { status: 'Ready', version: letter.version })
    assert.equal(q.val(`SELECT status FROM hr_letters WHERE id = ?`, letter.id), 'Requested')
    const elsewhere = q.val<number>(`SELECT id FROM employees WHERE id <> ? AND deleted_at IS NULL ORDER BY id LIMIT 1`, letter.employee_id)
    assert.ok(elsewhere)
    assert.equal((await call('POST', '/api/e/hr_letters', asif, { letter_type: 'Salary certificate', employee_id: elsewhere })).statusCode, 403)
    // a colleague cannot open it, or find it in the list
    assert.ok([403, 404].includes((await call('GET', `/api/e/hr_letters/${letter.id}`, other)).statusCode))
    assert.equal((await call('GET', '/api/e/hr_letters', other)).json().rows.length, 0)

    // HR answers once, and the person is told
    assert.equal((await call('POST', `/api/hr/letters/${letter.id}/decline`, hr, {})).statusCode, 400)
    const ready = await call('POST', `/api/hr/letters/${letter.id}/ready`, hr, { note: 'Collect it from reception' })
    assert.equal(ready.statusCode, 200, ready.body)
    assert.equal(told(asifId, 'Your letter is ready%'), 1)
    assert.equal((await call('POST', `/api/hr/letters/${letter.id}/ready`, hr, {})).statusCode, 400)
    assert.equal((await call('GET', `/api/e/hr_letters/${letter.id}`, asif)).json().hr_note, 'Collect it from reception')

    // the advisor hears when a client's fixed rate is about to end, once
    const loan = (over: any) => createRecord(getDef('mortgage_cases'), { client_name: 'Rate Client', bank: 'Mashreq', property_value: 2_000_000, loan_amount: 1_500_000, owner_id: asifId, status: 'Disbursed', ...over }, SYSTEM_CTX)
    loan({ fixed_rate_ends: addDays(todayStr(), 60) })
    loan({ client_name: 'Far Client', fixed_rate_ends: addDays(todayStr(), 200) })
    daily()
    daily()
    assert.equal(told(asifId, 'Fixed rate ends soon: Rate Client'), 1)
    assert.equal(told(asifId, 'Fixed rate ends soon: Far Client'), 0)

    // a bank statement gives the monthly figures, to the fils, and leaves nothing behind
    const before = [q.val(`SELECT COUNT(*) FROM attachments`), fs.readdirSync(os.tmpdir()).filter(f => f.startsWith('statement-')).length]
    const csv = ['Date,Description,Debit,Credit,Balance', '01/04/2026,Opening balance,,,10000.00', '02/04/2026,SALARY ACME LLC WPS,,25000.00,35000.00', '20/04/2026,PERSONAL LOAN EMI,3000.00,,32000.00', '02/05/2026,SALARY ACME LLC WPS,,25000.00,57000.00', '20/05/2026,CHQ RETURNED UNPAID,2000.00,,55000.00', '02/06/2026,SALARY ACME LLC WPS,,25000.00,80000.00', '20/06/2026,PERSONAL LOAN EMI,3000.00,,77000.00'].join('\n')
    const read = await send(owner, 'statement.csv', 'text/csv', Buffer.from(csv))
    assert.equal(read.statusCode, 200, read.body)
    const s = read.json()
    assert.deepEqual(s.months.map((m: any) => m.credits), [25000, 25000, 25000])
    assert.equal(s.months[1].minBalance, 55000)
    assert.equal(s.salary.average, 25000)
    assert.equal(s.returnedCheques, 1)
    assert.deepEqual([q.val(`SELECT COUNT(*) FROM attachments`), fs.readdirSync(os.tmpdir()).filter(f => f.startsWith('statement-')).length], before)
    assert.equal((await send(owner, 'note.csv', 'text/csv', Buffer.from('hello,there\n1,2\n'))).statusCode, 400)
    assert.equal((await send(asif, 'statement.csv', 'text/csv', Buffer.from(csv))).statusCode, 403)
    console.log('hr-letters-and-statement: all checks passed')
  } finally {
    await app.close()
    mainDb.close()
    if (own) fs.rmSync(dir, { recursive: true, force: true })
  }
}
main().catch(e => { console.error(e); process.exit(1) })
