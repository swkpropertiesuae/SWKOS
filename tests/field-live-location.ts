// Live location of a field day: on from the field sign-in to the check-out, a visit in between, one running session per person,
// and the calls the installed app makes (it cannot be updated): start "Field sign-in", start, waypoint, end, sos.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { phoneKey, proof } from './_checkin'
import { quietPhone } from '../src/shared/live-location'

const tmp = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-field-live-'))
Object.assign(process.env, { DATA_DIR: tmp, DEMO_ENABLED: 'false', TRUST_PROXY: 'true', APP_SECRET: process.env.APP_SECRET || 'test-field-live-secret-0123456789-abcdef' })
const OFFICE = '94.200.1.10', MOBILE = '5.31.0.7'
const MARINA = { lat: 25.0805, lng: 55.1403 }, PLACE = 'Marina Gate 1, Dubai Marina'

async function main() {
  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { createSession, hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { todayStr } = await import('../src/server/util')
  const { setSettings } = await import('../src/server/settings')
  const { autoExpireFieldSessions } = await import('../src/server/routes/field-gps')
  syncSchema(); await seedReference()
  setSettings({ field_duty_auto_stop_hour: 24 }) // the test also runs after 21:00
  const pw = 'SwkFieldLive-2026!', ids: Record<string, number> = {}, web: Record<string, any> = {}, phone: Record<string, any> = {}
  const mail = (name: string) => `${name}@swk.${name === 'fareed' ? 'rent' : 'properties'}`
  for (const name of ['shabib', 'admin', 'haseeb', 'talha', 'saifullah', 'fareed']) {
    ids[name] = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, mail(name))!
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), ids[name])
    web[name] = { cookie: 'swk_sid=' + createSession(ids[name]!).token }
  }
  const app = await buildApp()
  let peer = 10
  const call = async (method: 'GET' | 'POST', url: string, auth: Record<string, string>, payload?: any, ip = MOBILE) => {
    const r = await app.inject({ method, url, remoteAddress: `10.0.0.${peer++ & 255}`, headers: { 'x-swk-client': 'web', 'x-forwarded-for': ip, ...(payload ? { 'content-type': 'application/json' } : {}), ...auth }, ...(payload ? { payload } : {}) })
    return { status: r.statusCode, data: r.json() as any }
  }
  for (const name of ['talha', 'fareed']) {
    const r = await call('POST', '/api/v1/auth/login', { 'x-swk-client': 'native' }, { email: mail(name), password: pw, device_id: `${name}-android-0001`, device_name: `${name} phone` })
    phone[name] = { authorization: `Bearer ${r.data.token}`, 'x-swk-client': 'native' }
  }
  const task = async () => (await call('GET', '/api/v1/attendance/photo-task', web.talha)).data
  const gps = (lat: number, lng: number) => ({ gps_lat: lat, gps_lng: lng, gps_accuracy_m: 18 })
  const fromField = async () => ({ ...(await proof(task)), ...gps(MARINA.lat, MARINA.lng), reason: 'Property viewing', place: PLACE })
  const webSignIn = async (name: string, kind: 'field' | 'wifi', extra: any, ip: string) => {
    const key = keys[name]!, challenge = (await call('GET', '/api/public/reception-qr/challenge', {}, undefined, ip)).data.challenge
    return call('POST', `/api/attendance/${kind}-checkin`, web[name], { challenge, device_pub: key.pub, device_sig: key.sign(challenge, `${kind.toUpperCase()}_CHECKIN`), device_name: `${name} browser`, ...extra }, ip)
  }
  const keys: Record<string, ReturnType<typeof phoneKey>> = { saifullah: phoneKey() }
  /** What the installed app does. */
  const act = (name: string, body: any) => call('POST', '/api/v1/field-gps', phone[name], body)
  const list = async (auth: any) => (await call('GET', '/api/v1/field-gps', auth)).data.visits as any[]
  /** The app's own rule for "On visit" and for keeping the tracker on. */
  const onScreen = async (name: string) => (await list(phone[name])).find(v => v.user_id === String(ids[name]) && ['ACTIVE', 'SOS'].includes(v.status))
  const running = (name: string) => q.all<any>(`SELECT f.* FROM field_sessions f JOIN employees e ON e.id = f.employee_id WHERE e.user_id = ? AND f.status IN ('Active (On Duty)', 'SOS Emergency Active')`, ids[name])
  const onMap = async (name: string, who = 'shabib') => (await call('GET', '/api/field-gps/live', web[who])).data.agents.find((a: any) => a.user_id === ids[name])
  const inbox = (name: string, title: RegExp) => q.all<any>(`SELECT title, body, link FROM notifications WHERE user_id = ?`, ids[name]).filter(n => title.test(n.title))

  try {
    // ------------------------------------------------ on from the sign-in
    let r = await call('POST', '/api/v1/attendance/field-checkin', phone.talha, await fromField())
    assert.equal(r.status, 200, JSON.stringify(r.data))
    for (const who of ['shabib', 'admin']) {
      const pin = await onMap('talha', who)
      assert.deepEqual([pin?.lat, pin?.lng, pin?.purpose, pin?.community], [MARINA.lat, MARINA.lng, 'Field duty', PLACE], `${who} sees the place at once, before any approval`)
      assert.equal(inbox(who, /Talha.*is on field duty/i).length, 1, `${who} is told once`)
      assert.equal(inbox(who, /is on field duty/)[0].link, '/field-live')
    }
    const duty = String(running('talha')[0].id)
    r = await act('talha', { action: 'start', purpose: 'Field sign-in', destinationLabel: PLACE, ...MARINA, accuracyM: 18 })
    assert.equal(r.data.id, duty, 'the app joins the session of the sign-in')
    assert.equal(running('talha').length, 1); assert.equal(inbox('shabib', /field duty|started a visit/).length, 1, 'and nobody is told twice')
    let mine = await onScreen('talha')
    assert.equal(mine.id, duty, 'the app keeps its tracker on'); assert.match(mine.purpose, /live location is on.*End visit first/i); assert.equal(mine.destination_label, PLACE)
    assert.ok(Math.abs(Date.now() - Date.parse(mine.started_at)) < 120_000 && /Z$/.test(mine.started_at), 'the start is an instant, not a Dubai or UTC wall clock')
    assert.equal((await list(phone.fareed)).some(v => v.user_id === String(ids.talha)), false, 'colleagues do not see it')
    assert.equal((await list(web.shabib))[0].purpose, 'Field duty', 'the Owner sees it first in the app')
    console.log('  ✓ live location is on from the field sign-in; the Owner and the Admin see it and are told once')

    // ------------------------------------------------ a visit
    assert.equal((await act('talha', { action: 'waypoint', visitId: duty, lat: 25.09, lng: 55.15, accuracyM: 9 })).data.running, true)
    assert.equal((await onMap('talha')).lat, 25.09)
    assert.equal((await act('talha', { action: 'end', visitId: duty, outcomeNotes: 'Visit completed' })).status, 200)
    assert.equal(await onScreen('talha'), undefined, 'the app offers "Start a field visit"')
    assert.equal((await onMap('talha')).lat, 25.09, 'but the person stays on the map')
    r = await act('talha', { purpose: 'Property Viewing', destinationLabel: 'Burj Vista, Downtown Dubai', lat: 25.1972, lng: 55.2744, accuracyM: 12 })
    const visit = r.data.id
    assert.notEqual(visit, duty); assert.deepEqual(running('talha').map(s => String(s.id)), [visit], 'one running session')
    let pin = await onMap('talha', 'admin')
    assert.deepEqual([pin.lat, pin.purpose, pin.community], [25.1972, 'Property Viewing', 'Burj Vista, Downtown Dubai'])
    for (const who of ['shabib', 'admin']) assert.match(inbox(who, /Talha.*started a visit/i)[0]?.body ?? '', /Property Viewing · Burj Vista, Downtown Dubai\. Live location is on\./, `${who} hears of the visit`)
    assert.equal(inbox('haseeb', /started a visit|on field duty/).length, 0)
    assert.equal((await act('talha', { purpose: 'Property Viewing', destinationLabel: 'x', lat: 25.1972, lng: 55.2744 })).data.id, visit, 'a second tap is the same visit')
    assert.deepEqual((await list(phone.talha)).map(v => [v.id, v.status]), [[visit, 'ACTIVE']], 'the paused duty is not listed as a visit')
    await act('talha', { action: 'end', visitId: visit, outcomeNotes: 'Client liked it' })
    mine = await onScreen('talha')
    assert.equal(mine.id, duty, 'after the visit live location goes on, so the app does not stop its tracker')
    assert.equal((await list(phone.talha)).find(v => v.id === visit).outcome_notes, 'Client liked it')
    await act('talha', { action: 'waypoint', visitId: visit, lat: 25.2, lng: 55.28, accuracyM: 9 })
    pin = await onMap('talha')
    assert.deepEqual([pin.lat, pin.purpose, String(pin.field_session_id)], [25.2, 'Field duty', duty], 'a point sent for the old visit belongs to what runs now')
    console.log('  ✓ a visit shows on the map and is told to the Owner and the Admin; after it live location goes on')

    // ------------------------------------------------ a phone that went quiet
    assert.equal((await onMap('talha')).app_build, null, 'no build seen yet')
    phone.talha['x-swk-build'] = '59'
    await act('talha', { action: 'waypoint', visitId: duty, lat: 25.2, lng: 55.28, accuracyM: 9 })
    assert.equal((await onMap('talha')).app_build, 59, 'the map says which app build the phone runs')
    phone.talha['x-swk-build'] = '62'
    await act('talha', { action: 'waypoint', visitId: duty, lat: 25.2, lng: 55.28, accuracyM: 9 })
    await call('GET', '/api/field-gps/my-session', web.talha)
    pin = await onMap('talha'); assert.equal(pin.app_build, 62, 'an update shows at once, and a browser does not hide it')
    phone.talha['x-swk-build'] = 'x'; await list(phone.talha); assert.equal((await onMap('talha')).app_build, 62, 'nonsense is not kept')
    const now = Date.parse(pin.updated_at), later = (min: number, build: number | null) => quietPhone(pin.updated_at, build, now + min * 60_000)
    assert.equal(later(0, 62), null); assert.equal(later(14, 59), null, 'a short stop is normal')
    assert.equal(later(15, 62)?.since, '15 min'); assert.equal(later(95, 62)?.since, '1 h 35 min'); assert.equal(later(120, 62)?.since, '2 h')
    assert.match(later(95, 59)!.why, /build 59.*only while.*Site visits/); assert.match(later(95, 64)!.why, /not moved/); assert.doesNotMatch(later(95, 65)!.why, /not moved/); assert.match(later(95, null)!.why, /browser or an iPhone/)
    console.log('  ✓ the map knows the app build and when a phone went quiet')

    // ------------------------------------------------ the website
    r = await call('POST', '/api/field-gps/sessions/start', web.talha, { purpose: 'Snagging', community: 'Al Barsha' })
    assert.equal(r.data.already_active, false); assert.equal(running('talha').length, 1)
    pin = await onMap('talha'); assert.deepEqual([pin.lat, pin.purpose], [25.2, 'Snagging'], 'without a new GPS place the last one stays on the map')
    assert.equal((await call('GET', '/api/field-gps/my-session', web.talha)).data.on_duty, false)
    assert.equal((await call('POST', '/api/field-gps/sessions/stop', web.talha, {})).data.stopped, true)
    r = await call('GET', '/api/field-gps/my-session', web.talha)
    assert.equal(String(r.data.session.id), duty); assert.equal(r.data.on_duty, true)
    r = await call('POST', '/api/field-gps/sessions/stop', web.talha, {})
    assert.equal(r.status, 400); assert.match(r.data.error, /until you check out/)
    console.log('  ✓ the website starts and ends visits on top of the same field day')

    // ------------------------------------------------ SOS from the app
    r = await act('talha', { action: 'sos', visitId: duty, reason: 'Help' })
    assert.equal(r.status, 200, JSON.stringify(r.data))
    assert.match(inbox('shabib', /^SOS EMERGENCY/)[0]?.body ?? '', /Help · Dubai GPS: 25\.20000, 55\.28000/, 'the Owner is told, with the place')
    assert.equal((await onScreen('talha')).status, 'SOS'); assert.equal((await onMap('talha')).is_flagged, 1)
    await act('talha', { action: 'end', visitId: duty })
    assert.equal((await onScreen('talha')).status, 'ACTIVE', 'the SOS is over, the field day is not'); assert.equal((await onMap('talha')).is_flagged, 0)
    console.log('  ✓ an SOS from the app reaches the Owner')

    // ------------------------------------------------ nobody else moves a pin
    assert.equal((await act('fareed', { action: 'waypoint', visitId: duty, lat: 25, lng: 55 })).status, 403)
    assert.equal((await call('POST', '/api/v1/field-gps', web.shabib, { action: 'waypoint', visitId: duty, lat: 25, lng: 55 })).status, 403, 'not even the Owner')

    // ------------------------------------------------ the check-out ends it
    r = await act('talha', { purpose: 'Property Viewing', destinationLabel: 'JVC', lat: 25.06, lng: 55.21 })
    assert.notEqual(r.data.id, duty, 'a visit starts also from a phone that still shows the start form'); assert.equal(running('talha').length, 1)
    const emp = q.val<number>(`SELECT id FROM employees WHERE user_id = ?`, ids.talha)
    q.run(`INSERT INTO daily_reports(employee_id, user_id, report_date, status, created_at, updated_at) VALUES (?, ?, ?, 'Submitted (Frozen)', ?, ?)`, emp, ids.talha, todayStr(), todayStr(), todayStr())
    r = await call('POST', '/api/v1/attendance/checkin', phone.talha, { action: 'checkout' })
    assert.equal(r.status, 200, JSON.stringify(r.data))
    assert.equal(running('talha').length, 0); assert.equal(await onMap('talha'), undefined); assert.equal(await onScreen('talha'), undefined)
    const points = () => q.val<number>(`SELECT COUNT(*) FROM duty_location_batches WHERE user_id = ?`, ids.talha)
    const before = points()
    r = await act('talha', { action: 'waypoint', visitId: duty, lat: 25.3, lng: 55.4 })
    assert.deepEqual([r.status, r.data.running], [200, false], 'the phone is told to stop sending')
    assert.equal(points(), before, 'the phone may still send after the check-out: nothing is kept'); assert.equal(await onMap('talha'), undefined)
    console.log('  ✓ the check-out ends live location, also an open visit; later points are not kept')

    // ------------------------------------------------ refused sign-in, office check-in, 21:00
    r = await webSignIn('saifullah', 'field', await fromField(), MOBILE)
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.ok(await onMap('saifullah'), 'a sign-in on the website puts the person on the map, too')
    const event = q.val<number>(`SELECT id FROM attendance_events WHERE user_id = ? ORDER BY id DESC LIMIT 1`, ids.saifullah)
    assert.equal((await call('POST', `/api/swk-ops/attendance-control/field/${event}`, web.haseeb, { approve: false, reason: 'No client there.' })).status, 200)
    assert.equal(await onMap('saifullah'), undefined, 'a refused sign-in ends it')
    assert.equal((await webSignIn('saifullah', 'field', await fromField(), MOBILE)).status, 200); assert.ok(await onMap('saifullah'))
    assert.equal((await call('POST', '/api/swk-ops/attendance-setup', web.shabib, { lock_current_ip: true, name: 'Office' }, OFFICE)).status, 200)
    q.run(`UPDATE attendance_events SET created_at = ? WHERE user_id = ?`, new Date(Date.now() - 2 * 3_600_000).toISOString(), ids.saifullah) // the way back took time
    assert.equal((await webSignIn('saifullah', 'wifi', gps(25.2131, 55.2768), OFFICE)).data.waiting, false)
    assert.equal(await onMap('saifullah'), undefined, 'back in the office: the field day is over')

    await act('fareed', { purpose: 'Property Viewing', destinationLabel: 'JVC', lat: 25.06, lng: 55.21 })
    assert.equal((await call('POST', '/api/v1/attendance/field-checkin', phone.fareed, await fromField())).status, 200)
    assert.equal(running('fareed').length, 1); assert.equal((await onMap('fareed')).purpose, 'Property Viewing', 'signed in during a visit: the visit goes on')
    await act('fareed', { action: 'end', visitId: String(running('fareed')[0].id) })
    assert.equal((await onMap('fareed')).purpose, 'Field duty', 'and the field day follows')
    setSettings({ field_duty_auto_stop_hour: 0 })
    assert.equal(autoExpireFieldSessions().expired, 1)
    await act('fareed', { action: 'waypoint', visitId: '1', lat: 25.06, lng: 55.21 })
    assert.equal(running('fareed').length, 0); assert.equal(await onMap('fareed'), undefined, 'after the evening limit nothing starts again')
    console.log('  ✓ a refused sign-in, an office check-in and the evening limit end it')
    console.log('PASS: field live location')
  } finally { await app.close() }
}
main().then(() => process.exit(0), e => { console.error('❌ field live location test failed:', e); process.exit(1) })
