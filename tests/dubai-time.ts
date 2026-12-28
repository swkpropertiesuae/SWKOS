// Every time in the OS is Dubai time (UTC+4), whatever the clock of the server or of the device says.
// The clock of this process is New York, and "now" is 01:30 on 01/01/2027 in Dubai, which is still 31/12/2026 in UTC and in New York.
process.env.TZ = 'America/New_York'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { mock } from 'node:test'

const tmp = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-dubai-time-'))
Object.assign(process.env, { DATA_DIR: tmp, DEMO_ENABLED: 'false', TRUST_PROXY: 'true', APP_SECRET: process.env.APP_SECRET || 'test-dubai-time-secret-0123456789-abcdef' })
const NOW = '2026-12-31T21:30:00.000Z'
const clock = (iso: string) => mock.timers.setTime(Date.parse(iso))
mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) })

async function main() {
  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { createSession, attemptLogin, hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { createRecord, patchRecord, getDef, SYSTEM_CTX } = await import('../src/server/engine')
  const { addDays, dayStartIso, nowLocal, todayStr } = await import('../src/server/util')
  const { liveRoster } = await import('../src/server/domain/dailyplan')
  const { loadUser } = await import('../src/server/auth')
  const shared = await import('../src/shared/dates'), native = await import('../mobile-native/src/lib/dates'), web = await import('../src/web/lib/format')

  // ------------------------------------------------ the one rule, for the server, the website and the app
  assert.equal(new Date().getDate(), 31, 'the device clock says another day')
  for (const lib of [shared, native]) {
    assert.equal(lib.dubaiDay(), '2027-01-01'); assert.equal(lib.dubaiDay(-1), '2026-12-31'); assert.equal(lib.dubaiTime(), '2027-01-01T01:30')
    assert.equal(lib.momentOf('2027-01-01T01:30').toISOString(), NOW, 'a time without a zone is Dubai time')
    assert.equal(lib.momentOf('2027-01-01 01:30:00').toISOString(), NOW)
    assert.equal(lib.momentOf(NOW).toISOString(), NOW, 'a time with a zone is exact')
    assert.equal(lib.momentOf('2027-01-01').toISOString(), '2026-12-31T20:00:00.000Z', 'a day begins at midnight in Dubai')
    assert.equal(lib.dubaiTime('not a time'), 'not a time')
  }
  assert.deepEqual([web.todayIso(), web.nowIsoLocal(), web.fmtDate(NOW), web.fmtDateTime(NOW), web.fmtIsoStamp(NOW)], ['2027-01-01', '2027-01-01T01:30', '01/01/2027', '01/01/2027 01:30 AM', '01/01/2027 01:30'])
  assert.deepEqual([web.fmtDate('2027-01-01'), web.fmtDateTime('2027-01-01T01:30'), web.fmtIsoStamp('2027-01-01T01:30'), web.fmtIsoStamp(null), web.fmtDateTime('')], ['01/01/2027', '01/01/2027 01:30 AM', '01/01/2027 01:30', '', ''])
  assert.deepEqual([todayStr(), nowLocal(), dayStartIso('2027-01-01')], ['2027-01-01', '2027-01-01T01:30', '2026-12-31T20:00:00.000Z'])

  syncSchema(); await seedReference()
  const day = (v: string | null) => q.val<string | null>(`SELECT dubai_day(CAST(? AS TEXT))`, v) ?? null
  assert.deepEqual([NOW, '2026-12-31T19:59:59.999Z', '2027-01-01T01:30', '2027-01-01', '', null].map(day), ['2027-01-01', '2026-12-31', '2027-01-01', '2027-01-01', null, null], 'the database counts by the Dubai day')

  const id = (mail: string) => q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, mail)!
  const owner = id('shabib@swk.properties'), talha = id('talha@swk.properties'), pw = 'SwkDubaiTime-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id IN (?, ?)`, hashPassword(pw), owner, talha)
  const cookie = 'swk_sid=' + createSession(owner).token
  const app = await buildApp()
  const get = async (url: string) => { const r = await app.inject({ url, headers: { cookie, 'x-swk-client': 'web' } }); assert.equal(r.statusCode, 200, `${url}: ${r.body.slice(0, 300)}`); return r }

  try {
    // ------------------------------------------------ what a form sends and shows
    const lead = createRecord(getDef('leads'), { company: 'Dubai Time LLC', contact_name: 'Night Client', phone: '+971501112233', source: 'Website' }, SYSTEM_CTX)
    const start = async (start_at: string) => { const r = await app.inject({ method: 'POST', url: '/api/e/activities', headers: { cookie, 'x-swk-client': 'web', 'content-type': 'application/json' }, payload: { type: 'Call', subject: 'Night call', start_at, owner_id: owner } }); assert.equal(r.statusCode, 201, r.body); return r.json().start_at }
    assert.equal(await start('2027-01-01T11:00'), '2027-01-01T11:00', 'a time typed in a form is kept')
    assert.equal(await start('2027-01-01T07:00:00.000Z'), '2027-01-01T11:00', 'a stamp keeps its moment and becomes Dubai time')

    assert.ok(!('needsTotp' in attemptLogin('talha@swk.properties', pw, undefined)))
    assert.equal(q.val(`SELECT last_login_at FROM users WHERE id = ?`, talha), NOW, 'the server keeps the exact moment')
    assert.equal((await get(`/api/e/users/${talha}`)).json().last_login_at, '2027-01-01T01:30', 'a record shows Dubai time')
    assert.equal((await get('/api/e/users?pageSize=200')).json().rows.find((u: any) => u.id === talha).last_login_at, '2027-01-01T01:30', 'a list shows Dubai time')
    assert.match((await get('/api/e/users/export.csv')).body, /2027-01-01T01:30/, 'an export holds Dubai time')

    // ------------------------------------------------ "today" and "this month"
    const report = (await get(`/api/reports/lead_funnel?from=2027-01-01&to=2027-01-01`)).json()
    assert.equal(report.rows.find((r: any) => r.source === 'Website')?.total, 1, 'a lead of 01:30 belongs to the new day')
    assert.equal(q.val(`SELECT COUNT(*) FROM leads WHERE id = ? AND substr(created_at, 1, 10) = '2026-12-31'`, lead.id), 1, 'although it is still yesterday in UTC')

    const found = async (op: string, value: string) => (await get('/api/e/users?pageSize=200&filters=' + encodeURIComponent(JSON.stringify([{ field: 'last_login_at', op, value }])))).json().rows.some((u: any) => u.id === talha)
    assert.deepEqual([await found('eq', '2027-01-01'), await found('lte', '2027-01-01'), await found('gte', '2027-01-01'), await found('between', '2027-01-01..2027-01-01'), await found('eq', '2026-12-31'), await found('lte', '2026-12-31')], [true, true, true, true, false, false], 'a list filtered by a day uses the Dubai day')
    const login = async (from: string, to: string) => (await get(`/api/calendar?from=${from}&to=${to}`)).json().find((e: any) => e.uid === `users:${talha}:last_login_at`)?.start
    assert.deepEqual([await login('2027-01-01', '2027-01-01'), await login('2026-12-31', '2026-12-31')], ['2027-01-01T01:30', undefined], 'the calendar shows it on the Dubai day at the Dubai time')
    const link = await app.inject({ method: 'POST', url: '/api/calendar/feed-link', headers: { cookie, 'x-swk-client': 'web', 'content-type': 'application/json' }, payload: {} })
    const feed = (await app.inject({ url: new URL(link.json().url).pathname })).body
    assert.match(feed, new RegExp(`UID:users:${talha}:last_login_at@swk-os\\r\\nDTSTAMP:20261231T213000Z\\r\\nDTSTART:20261231T213000Z`), 'the calendar feed gives the exact moment to a phone in any time zone')

    // ------------------------------------------------ live location: until 21:00 in Dubai, not until 17:00
    const employee = q.val<number>(`SELECT id FROM employees WHERE user_id = ?`, talha)!
    const at = '2027-01-04T10:00:00.000Z' // 14:00
    clock(at)
    const session = createRecord(getDef('field_sessions'), { employee_id: employee, duty_date: todayStr(), scheduled_start: at, scheduled_end: '2027-01-04T17:00:00.000Z', started_at: at, status: 'Active (On Duty)', assigned_location: 'Dubai Marina', last_lat: '25.08', last_lng: '55.14', last_location_at: at }, SYSTEM_CTX)
    const row = q.get<any>(`SELECT * FROM field_sessions WHERE id = ?`, session.id)
    assert.deepEqual([row.scheduled_start, row.scheduled_end, row.started_at, row.last_location_at], ['2027-01-04T14:00', '2027-01-04T21:00', '2027-01-04T14:00', at])
    const seen = () => liveRoster(todayStr(), loadUser(owner)!).find((r: any) => r.employee_id === employee)?.field?.last_lat ?? null
    for (const [moment, lat] of [['2027-01-04T10:05:00.000Z', '25.08'], ['2027-01-04T13:30:00.000Z', '25.08'], ['2027-01-04T16:55:00.000Z', '25.08'], ['2027-01-04T17:05:00.000Z', null]] as const) {
      clock(moment); assert.equal(seen(), lat, `the Owner at ${nowLocal()}`)
    }

    // ------------------------------------------------ times that were saved with the zone cut off
    clock('2027-01-05T08:00:00.000Z')
    const mk = (extra: any) => createRecord(getDef('field_sessions'), { employee_id: employee, duty_date: '2026-12-20', scheduled_start: '2026-12-20T09:00', scheduled_end: '2026-12-20T18:00', status: 'Completed (Off Duty)', assigned_location: 'JVC', ...extra }, SYSTEM_CTX).id
    const byPhone = mk({ scheduled_start: '2026-12-20T06:10', scheduled_end: '2026-12-20T17:00', started_at: '2026-12-20T06:10', ended_at: '2026-12-20T09:20' })
    const byHand = mk({ started_at: '2026-12-20T09:05', ended_at: '2026-12-20T17:55' })
    q.run(`UPDATE users SET last_login_at = '2026-12-20T06:10' WHERE id = ?`, talha)
    const again = () => { q.run(`DELETE FROM schema_migrations WHERE id LIKE '037%'`); syncSchema() }
    const times = (n: number) => { const s = q.get<any>(`SELECT scheduled_start a, scheduled_end b, started_at c, ended_at d FROM field_sessions WHERE id = ?`, n)!; return [s.a, s.b, s.c, s.d].map((v: string) => shared.dubaiTime(v)) }
    again()
    const repaired = [['2026-12-20T10:10', '2026-12-20T21:00', '2026-12-20T10:10', '2026-12-20T13:20'], ['2026-12-20T09:00', '2026-12-20T18:00', '2026-12-20T09:05', '2026-12-20T17:55']]
    assert.deepEqual([times(byPhone), times(byHand)], repaired, 'a start by phone moves 4 hours, a duty planned by hand stays')
    assert.equal(q.val(`SELECT last_login_at FROM users WHERE id = ?`, talha), '2026-12-20T06:10:00.000Z')
    q.run(`UPDATE field_sessions SET started_at = '2026-12-20T10:15' WHERE id = ?`, byPhone)
    syncSchema()
    assert.equal(times(byPhone)[2], '2026-12-20T10:15', 'the repair runs once, at the next start nothing moves')
    patchRecord(getDef('field_sessions'), byPhone, { notes: 'checked' }, SYSTEM_CTX)
    assert.deepEqual(times(byPhone).slice(0, 2), repaired[0]!.slice(0, 2), 'saving a record again does not move its times')
    assert.equal(addDays(todayStr(), 1), '2027-01-06')
  } finally { await app.close() }

  // ------------------------------------------------ nothing new may use the clock of the device or of the server
  const root = path.join(import.meta.dirname, '..'), files: string[] = []
  const walk = (dir: string) => { for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) { const f = `${dir}/${e.name}`; if (e.isDirectory()) walk(f); else if (/\.tsx?$/.test(f) && !/\.test\.ts$|\/dates\.ts$/.test(f)) files.push(f) } }
  for (const dir of ['src/server', 'src/web', 'src/shared', 'mobile-native/src', 'mobile-inside/src']) walk(dir)
  const BAD: [RegExp, string][] = [
    [/(new Date\(\)|new Date\(Date\.now\(\)\)|nowIso\(\))(\.toISOString\(\))?\.slice\(0, ?(10|16|7)\)/, 'today or now in UTC'],
    [/new Date\(\)\.(get(FullYear|Month|Date|Day|Hours|Minutes)|toDateString|toLocale\w*String)\((?!.*timeZone)/, 'the clock of the device'],
    [/toLocale(Date|Time)String\((?!.*timeZone)(?!.*month: 'short', year)/, 'a date in the time zone of the device'],
    [/\.toLocaleString\('sv-SE'\)/, 'a time in the time zone of the device'],
    [/substr\([a-z.]*(created_at|updated_at), ?1, ?(7|10)\)/, 'a day in UTC: use dubai_day()'],
  ]
  // The quota of an AI provider starts again at midnight UTC. "T00:00:00" is a plain date: any clock shows the same day.
  const fine = (f: string, line: string) => (f.endsWith('ai/omni-router.ts') && line.includes('utcToday')) || line.includes('T00:00:00`)') || line.includes("'T00:00:00')") || /^\s*(\/\/|\*)/.test(line)
  const found = files.flatMap(f => fs.readFileSync(path.join(root, f), 'utf8').split('\n').flatMap((line, i) => (fine(f, line) ? [] : BAD.filter(([re]) => re.test(line)).map(([, why]) => `${f}:${i + 1} ${why}`))))
  assert.deepEqual(found, [])
  assert.ok(files.length > 300, 'the scan reads the sources')
  console.log(`dubai-time: OK (${files.length} source files read)`)
}
main().then(() => process.exit(0), e => { console.error(e); process.exit(1) })
