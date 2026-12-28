// Morning check-in: one phone per person, the office Wi-Fi without a photo, or an approved field sign-in with a live photo. And the Owner or Admin choose which Wi-Fi is the office.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { photo, phoneKey, proof } from './_checkin'

const tmp = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-check-in-'))
Object.assign(process.env, { DATA_DIR: tmp, DEMO_ENABLED: 'false', TRUST_PROXY: 'true', APP_SECRET: process.env.APP_SECRET || 'test-check-in-secret-0123456789-abcdef' })

const OFFICE = '94.200.1.10', NEW_WIFI = '94.200.9.9', HOME = '5.31.0.7', OFFICE_SPOT = { gps_lat: 25.2131, gps_lng: 55.2768, gps_accuracy_m: 20 }

async function main() {
  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { todayStr, addDays } = await import('../src/server/util')
  const { setSettings, getSetting } = await import('../src/server/settings')
  const { liveRoster } = await import('../src/server/domain/dailyplan')
  const { purgeOldCheckinPhotos } = await import('../src/server/domain/check-in')
  const { sendOwner1030AttendanceReport } = await import('../src/server/routes/swk-ops')
  syncSchema(); await seedReference()
  const mail = (name: string) => `${name}@swk.${name === 'fareed' ? 'rent' : 'properties'}`
  const pw = 'SwkCheckIn-2026!', ids: Record<string, number> = {}
  for (const name of ['shabib', 'admin', 'haseeb', 'talha', 'saifullah', 'asif', 'fareed']) {
    ids[name] = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, mail(name))!
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), ids[name])
  }
  const app = await buildApp()
  let peer = 10
  /** Every call comes through the proxy; `ip` is the address the proxy saw. */
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, auth: Record<string, string>, payload?: any, ip = OFFICE) => {
    const r = await app.inject({ method, url, remoteAddress: `10.0.${peer >> 8}.${peer++ & 255}`, headers: { 'x-swk-client': 'web', 'x-forwarded-for': ip, ...(payload ? { 'content-type': 'application/json' } : {}), ...auth }, ...(payload ? { payload } : {}) })
    return { status: r.statusCode, data: (r.headers['content-type'] || '').toString().includes('json') ? r.json() : r.rawPayload } as { status: number; data: any }
  }
  const web = async (name: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', remoteAddress: `10.1.0.${peer++}`, headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email: mail(name), password: pw } })
    assert.equal(r.statusCode, 200, r.body)
    return { cookie: 'swk_sid=' + r.cookies.find((c: any) => c.name === 'swk_sid')!.value }
  }
  const phoneApp = async (name: string, device_id?: string) => {
    const r = await call('POST', '/api/v1/auth/login', { 'x-swk-client': 'native' }, { email: mail(name), password: pw, device_id, device_name: `${name} phone` })
    assert.equal(r.status, 200, JSON.stringify(r.data))
    return { authorization: `Bearer ${r.data.token}`, 'x-swk-client': 'native' }
  }
  const task = async () => (await call('GET', '/api/v1/attendance/photo-task', who.talha)).data
  const who: Record<string, Record<string, string>> = {}
  for (const n of ['shabib', 'admin', 'haseeb', 'talha', 'saifullah', 'asif', 'fareed']) who[n] = await web(n)
  /** Web check-in with this phone's key. */
  const webIn = async (name: string, key: ReturnType<typeof phoneKey>, extra: any = {}, ip = OFFICE, kind = 'wifi') => {
    const challenge = (await call('GET', '/api/public/reception-qr/challenge', {}, undefined, ip)).data.challenge
    return call('POST', `/api/attendance/${kind}-checkin`, who[name], { challenge, device_pub: key.pub, device_sig: key.sign(challenge, `${kind.toUpperCase()}_CHECKIN`), device_name: `${name} browser`, ...(await proof(task)), ...extra }, ip)
  }
  const att = (name: string) => q.get<any>(`SELECT a.* FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE e.user_id = ? AND a.att_date = ? AND a.deleted_at IS NULL`, ids[name], todayStr())
  const board = async (name = 'haseeb') => (await call('GET', '/api/swk-ops/attendance-control', who[name])).data
  const inbox = (name: string, title: RegExp) => q.all<any>(`SELECT title, body, link FROM notifications WHERE user_id = ?`, ids[name]).filter(n => title.test(n.title))
  const key = { talha: phoneKey(), saifullah: phoneKey(), asif: phoneKey(), fareed: phoneKey(), shabib: phoneKey() }

  try {
    // ------------------------------------------------ the office Wi-Fi
    let r = await webIn('talha', key.talha)
    assert.equal(r.status, 403); assert.match(r.data.error, /not chosen/)
    assert.equal(inbox('shabib', /Choose the office Wi-Fi/).length, 1, 'Owner hears at once that nobody can check in')
    for (const n of ['haseeb', 'talha']) assert.equal((await call('POST', '/api/swk-ops/attendance-setup', who[n], { lock_current_ip: true })).status, 403, `${n} cannot choose the office Wi-Fi`)
    r = await call('POST', '/api/swk-ops/attendance-setup', who.shabib, { lock_current_ip: true, name: 'XAVIER BUSINESS' })
    assert.equal(r.status, 200, 'the Owner makes the connected Wi-Fi the check-in point')
    assert.deepEqual(r.data.networks.map((n: any) => [n.network, n.name]), [[OFFICE, 'XAVIER BUSINESS']])
    assert.equal(inbox('admin', /Office Wi-Fi changed/).length, 1, 'the Admin hears that the Owner changed it')
    console.log('  ✓ only the Owner or the Admin make the connected Wi-Fi the check-in point')

    // ------------------------------------------------ the photo
    for (const [why, extra] of [['a made-up token', { photo_token: 'x'.repeat(24) }], ['a dark picture', { photo: photo('#050505') }], ['an empty picture', { photo: photo('#dddddd') }], ['not a photo', { photo: Buffer.from('<svg/>').toString('base64') }]] as const) {
      r = await webIn('talha', key.talha, extra)
      assert.equal(r.status, 400, `${why} is refused: ${JSON.stringify(r.data)}`)
      assert.equal(r.data.details.reason, 'photo')
    }
    assert.equal(att('talha'), undefined, 'nothing is written for a refused check-in')
    const shot = await proof(task)
    r = await webIn('talha', key.talha, shot)
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.waiting, false)
    assert.ok(att('talha').check_in, 'the day is in Attendance')
    assert.equal((await webIn('saifullah', key.saifullah, { photo: shot.photo })).data.error, 'This photo was used before. Take a new one.')
    assert.equal((await webIn('saifullah', key.saifullah, { photo_token: shot.photo_token })).status, 400, 'a photo task works once')
    const mine = (await board()).checked.find((c: any) => c.user_id === ids.talha)
    assert.ok(mine.photo && /finger|hand|thumb/.test(mine.pose), 'the board shows the photo and the hand sign it must show')
    assert.equal((await call('GET', `/api/attendance/checkin-photo/${mine.id}`, who.haseeb)).data.subarray(0, 2).toString('hex'), 'ffd8')
    assert.equal((await call('GET', `/api/attendance/checkin-photo/${mine.id}`, who.saifullah)).status, 404, 'staff do not see photos of others')
    console.log('  ✓ a photo that is sent must be new; old, empty and reused ones are refused; only the managers see it')

    // ------------------------------------------------ one phone per person
    r = await webIn('saifullah', key.talha)
    assert.equal(r.status, 403); assert.match(r.data.error, /registered to another person/)
    r = await webIn('talha', phoneKey())
    assert.equal(r.status, 403); assert.equal(r.data.details.reason, 'phone_waiting')
    assert.equal(inbox('haseeb', /talha.*new phone/i).length, 1)
    const wants = (await board()).phones[0]
    assert.equal((await call('POST', `/api/swk-ops/attendance-control/device/${wants.id}`, who.talha, { approve: true })).status, 403, 'staff cannot approve phones')
    assert.equal((await call('POST', `/api/swk-ops/attendance-control/device/${wants.id}`, who.haseeb, { approve: true })).status, 200)
    assert.equal((await board()).phones.length, 0)
    assert.match((await webIn('talha', key.talha)).data.error, /another phone/, 'the old phone no longer works')
    const sid = await phoneApp('fareed')
    r = await call('POST', '/api/v1/attendance/checkin', sid, { action: 'wifi_checkin', ...(await proof(task)) })
    assert.equal(r.status, 403, 'an app session without a phone cannot check in')
    console.log('  ✓ one phone per person: a colleague\'s phone is refused, a new phone waits for approval and replaces the old one')

    // ------------------------------------------------ outside networks, invented headers, fake GPS
    r = await webIn('saifullah', key.saifullah, { gps_lat: 25.11, gps_lng: 55.2 }, HOME)
    assert.equal(r.status, 403); assert.equal(r.data.details.reason, 'office_network')
    const fared = await phoneApp('fareed', 'fareed-android-0001')
    for (const headers of [{ 'cloudfront-viewer-address': `${OFFICE}:443` }, { 'x-forwarded-for': `${OFFICE}, ${HOME}` }]) {
      const x = await app.inject({ method: 'POST', url: '/api/v1/attendance/checkin', remoteAddress: `10.2.0.${peer++}`, headers: { 'x-forwarded-for': HOME, ...headers, ...fared, 'content-type': 'application/json' } as any, payload: { action: 'wifi_checkin', localIp: '192.168.0.9', wifiSsid: 'XAVIER BUSINESS', ...(await proof(task)), gps_lat: 25.11, gps_lng: 55.2 } })
      assert.equal(x.statusCode, 403, `made-up address header ${Object.keys(headers)[0]} does not count: ${x.body}`)
    }
    r = await call('POST', '/api/v1/attendance/checkin', fared, { action: 'wifi_checkin', mocked: true, ...(await proof(task)) })
    assert.equal(r.status, 403); assert.equal(r.data.details.reason, 'fake_gps')
    assert.equal(inbox('haseeb', /Fake location app/).length, 1)
    r = await call('POST', '/api/v1/attendance/checkin', fared, { action: 'checkout' })
    assert.equal(r.status, 400, 'no check-out without a report')
    q.run(`INSERT INTO daily_reports(employee_id, user_id, report_date, status, created_at, updated_at) VALUES ((SELECT id FROM employees WHERE user_id = ?), ?, ?, 'Submitted (Frozen)', ?, ?)`, ids.fareed, ids.fareed, todayStr(), todayStr(), todayStr())
    r = await call('POST', '/api/v1/attendance/checkin', fared, { action: 'checkout' })
    assert.match(r.data.error, /did not check in today/, 'a check-out no longer creates a present day')
    assert.equal(att('fareed'), undefined)
    r = await call('POST', '/api/v1/attendance/checkin', fared, { action: 'wifi_checkin', gps_lat: 25.05, gps_lng: 55.12 })
    assert.equal(r.data.waiting, true, 'office network but the phone is far away: waits for the Manager')
    assert.equal(att('fareed'), undefined, 'and does not count yet')
    console.log('  ✓ home Wi-Fi, made-up addresses and fake GPS are refused; a phone far from the office waits for approval')

    // ------------------------------------------------ starting in the field
    const marina = { gps_lat: 25.0805, gps_lng: 55.1403, gps_accuracy_m: 18, reason: 'Property viewing', place: 'Marina Gate 1, Dubai Marina' }
    r = await webIn('asif', key.asif, { ...marina, reason: 'Sleeping' }, HOME, 'field'); assert.equal(r.status, 400)
    r = await webIn('asif', key.asif, { ...marina, place: '' }, HOME, 'field'); assert.equal(r.status, 400)
    r = await webIn('asif', key.asif, { ...marina, gps_lat: undefined }, HOME, 'field'); assert.match(r.data.error, /Turn on location/)
    r = await webIn('asif', key.asif, { ...marina, gps_accuracy_m: 900 }, HOME, 'field'); assert.match(r.data.error, /not exact enough/)
    r = await webIn('asif', key.asif, { ...marina, photo: '' }, HOME, 'field'); assert.equal(r.data.details.reason, 'photo')
    r = await webIn('asif', key.asif, marina, HOME, 'field')
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.waiting, true)
    assert.equal(att('asif'), undefined, 'a field sign-in counts only after approval')
    assert.equal((liveRoster().find((x: any) => x.user_id === ids.asif) as any).state, 'Waiting for approval')
    assert.match((await sendOwner1030AttendanceReport()).text, /Waiting for approval.*Asif/)
    let card = (await board()).waiting.find((c: any) => c.user_id === ids.asif)
    assert.match(card.near, /Dubai Marina|Marina/); assert.deepEqual(card.viewings, []); assert.ok(card.map_url && card.photo)
    assert.equal((await call('POST', `/api/swk-ops/attendance-control/field/${card.id}`, who.asif, { approve: true })).status, 403, 'staff cannot approve themselves')
    q.run(`UPDATE attendance_events SET late_minutes = 45, duty_status = 'Late Arrival' WHERE id = ?`, card.id)
    assert.equal((await call('POST', `/api/swk-ops/attendance-control/field/${card.id}`, who.haseeb, { approve: true })).status, 200)
    assert.equal(att('asif').status, 'Late', 'approved but late stays late')
    assert.equal((await call('POST', `/api/swk-ops/attendance-control/field/${card.id}`, who.haseeb, { approve: false, reason: 'No client there.' })).status, 200)
    assert.equal(att('asif'), undefined, 'refused later: the day is empty again')
    assert.match(inbox('asif', /not accepted/)[0].body, /No client there/)
    q.run(`UPDATE attendance_events SET late_minutes = 45 WHERE id = ?`, card.id)
    await call('POST', `/api/swk-ops/attendance-control/field/${card.id}`, who.haseeb, { approve: true, time_agreed: true })
    assert.equal(att('asif').status, 'Field Site Visit', 'the time was agreed: not late')
    console.log('  ✓ a field sign-in needs a reason, a place, live GPS and a photo, and counts only after approval')

    // same spot again, wrong area named
    q.run(`UPDATE attendance_events SET work_date = ? WHERE id = ?`, addDays(todayStr(), -1), card.id)
    q.run(`UPDATE attendance_events SET created_at = ? WHERE id = ?`, new Date(Date.now() - 20 * 3_600_000).toISOString(), card.id)
    r = await webIn('asif', key.asif, { ...marina, place: 'Tower A, Dubai Silicon Oasis' }, HOME, 'field')
    card = (await board()).waiting.find((c: any) => c.user_id === ids.asif)
    assert.ok(card.flags.some((f: string) => /Same spot as on \d{2}\/\d{2}\/\d{4}/.test(f)), card.flags.join('|'))
    assert.ok(card.flags.some((f: string) => /Silicon Oasis is .* km from this GPS place/.test(f)), card.flags.join('|'))
    // the Manager's own field sign-in goes to the Owner and the Admin
    r = await webIn('haseeb', phoneKey(), marina, HOME, 'field')
    card = (await board()).waiting.find((c: any) => c.user_id === ids.haseeb)
    assert.equal(card.mine, true)
    assert.equal((await call('POST', `/api/swk-ops/attendance-control/field/${card.id}`, who.haseeb, { approve: true })).status, 403)
    assert.equal((await call('POST', `/api/swk-ops/attendance-control/field/${card.id}`, who.shabib, { approve: true })).status, 200)
    console.log('  ✓ warnings show the same spot and a wrong area; nobody approves their own sign-in')

    // ------------------------------------------------ the office Wi-Fi changed
    r = await webIn('saifullah', key.saifullah, { ...OFFICE_SPOT }, NEW_WIFI); assert.equal(r.status, 403)
    assert.equal(inbox('shabib', /may have changed/).length, 0, 'one person elsewhere is not a new office Wi-Fi')
    q.run(`UPDATE office_network_tries SET tried_at = ? WHERE network = ? AND user_id = ?`, '2020-01-01T05:58:00.000Z', NEW_WIFI, ids.saifullah)
    assert.equal((await call('POST', '/api/attendance/report-wifi', who.fareed, { ...OFFICE_SPOT }, NEW_WIFI)).status, 200)
    assert.equal(inbox('shabib', /may have changed/).length, 1)
    assert.equal((await call('POST', '/api/attendance/report-wifi', who.fareed, { connection: 'cellular' }, '94.59.0.1')).status, 403, 'mobile data is never suggested')
    assert.deepEqual((await call('GET', '/api/swk-ops/attendance-setup', who.haseeb)).data.suggestions, [], 'the Manager does not see suggestions')
    const setup = (await call('GET', '/api/swk-ops/attendance-setup', who.admin)).data
    assert.equal(setup.suggestions[0].network, NEW_WIFI, 'the network next to the office comes first')
    assert.equal(setup.suggestions[0].staff.length, 2)
    assert.equal((await call('POST', '/api/swk-ops/attendance-setup', who.admin, { accept_network: '1.2.3.4' })).status, 404, 'only a network that staff really tried')
    r = await call('POST', '/api/swk-ops/attendance-setup', who.admin, { accept_network: NEW_WIFI, name: 'XAVIER 5G', keep: true })
    assert.deepEqual(r.data.networks.map((n: any) => n.name), ['XAVIER BUSINESS', 'XAVIER 5G'], 'a second office Wi-Fi next to the first')
    assert.equal(inbox('saifullah', /accepted: check in now/).length, 1)
    r = await webIn('saifullah', key.saifullah, { photo: undefined, photo_token: undefined }, NEW_WIFI)
    assert.equal(r.status, 200, `the office Wi-Fi needs no photo: ${JSON.stringify(r.data)}`)
    assert.equal(r.data.waiting, false); assert.ok(att('saifullah').check_in, 'and it counts at once')
    assert.equal((await board()).checked.find((c: any) => c.user_id === ids.saifullah).photo, false)
    assert.equal(r.data.verification_summary.timestamp_gst.slice(11, 16), '09:58', 'the time of the first try counts')
    await call('PUT', '/api/admin/settings', who.admin, { office_wifi_public_ips: '', company_name: String(getSetting('company_name') || 'SWK') })
    assert.equal((await call('GET', '/api/swk-ops/attendance-setup', who.admin)).data.networks.length, 2, 'the general settings form cannot undo it')
    r = await call('POST', '/api/swk-ops/attendance-setup', who.shabib, { remove_network: OFFICE })
    assert.deepEqual(r.data.networks.map((n: any) => n.network), [NEW_WIFI])
    r = await call('POST', '/api/v1/attendance/office-wifi', await phoneApp('shabib', 'owner-iphone-00001'), { lock_current_ip: true, name: 'Office' }, '2001:8f8:1:2:aaaa::1')
    assert.deepEqual(r.data.networks.map((n: any) => n.network), ['2001:08f8:0001:0002:'], 'from the app too; IPv6 keeps the network part')
    console.log('  ✓ a changed Wi-Fi is suggested by staff, accepted in one tap by the Owner or Admin, and nobody is late because of it')

    // ------------------------------------------------ side doors
    for (const entity of ['attendance', 'attendance_events']) for (const whose of ['fareed', 'asif']) {
      const e = await call('POST', `/api/e/${entity}`, who.fareed, { employee_id: q.val(`SELECT id FROM employees WHERE user_id = ?`, ids[whose]), att_date: todayStr(), work_date: todayStr(), check_in: `${todayStr()}T09:55`, check_in_at: `${todayStr()}T09:55`, status: 'Present' })
      assert.equal(e.status, 403, `staff cannot write ${entity} of ${whose} by hand: ${JSON.stringify(e.data)}`)
    }
    assert.equal((await call('POST', '/api/v1/attendance/month/mark', who.haseeb, { date: todayStr(), employeeId: q.val(`SELECT id FROM employees WHERE user_id = ?`, ids.haseeb), status: 'Present' })).status, 403, 'the Manager cannot mark their own day')
    const own = q.val<number>(`SELECT id FROM attendance_events WHERE user_id = ?`, ids.fareed)
    assert.ok([403, 404].includes((await call('PUT', `/api/e/attendance_events/${own}`, who.fareed, { field_review: 'Approved' })).status))
    assert.ok([400, 403, 404].includes((await call('POST', '/api/v1/field-gps', fared, { action: 'start', purpose: 'Viewing' })).status), 'a field visit without GPS does not start')
    // photos go after the retention time
    setSettings({ gps_retention_days: 90 })
    const files = q.all<any>(`SELECT event_id, stored_name FROM checkin_photos ORDER BY event_id`)
    q.run(`UPDATE checkin_photos SET taken_at = '2020-01-01T00:00:00.000Z' WHERE event_id = ?`, files[0].event_id)
    assert.equal(await purgeOldCheckinPhotos(), 1)
    assert.equal(fs.existsSync(path.join(tmp, 'uploads', files[0].stored_name)), false)
    assert.equal(fs.existsSync(path.join(tmp, 'uploads', files[1].stored_name)), true)
    console.log('  ✓ no side door by the record API; old photos are deleted')
    console.log('PASS: check-in')
  } finally { await app.close() }
}
main().then(() => process.exit(0), e => { console.error('❌ check-in test failed:', e); process.exit(1) })
