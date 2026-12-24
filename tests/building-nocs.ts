import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Building NOCs: every staff member can open every NOC paper; only Owner, Admin and Manager change them;
// a renewed NOC replaces the paper staff see, keeps the old one, and tells everyone.
const dir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-nocs-'))
process.env.DATA_DIR = dir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-building-nocs-secret-0123456789'
process.env.DEMO_ENABLED = 'false'
process.env.OFFPLAN_LAUNCHES = 'false'

async function main() {
  const { findNocs, nocsForPlace, nocStatus } = await import('../src/shared/nocs')
  const body = (f: string) => fs.readFileSync(f, 'utf8').split('\n').filter(l => !l.startsWith('/** Building NOCs')).join('\n')
  assert.equal(body('mobile-native/src/lib/nocs.ts'), body('src/shared/nocs.ts'), 'the app and the website search and date NOCs the same way')

  const at = new Date('2026-12-24T21:00:00Z') // 25/12/2026 in Dubai
  assert.deepEqual(nocStatus(null, at), { state: 'open', label: 'No end date' })
  assert.deepEqual(nocStatus('2026-12-24', at), { state: 'expired', label: 'Expired on 24/12/2026' })
  assert.deepEqual(nocStatus('2026-12-25', at), { state: 'soon', label: 'Last day today' })
  assert.deepEqual(nocStatus('2026-12-31', at), { state: 'soon', label: 'Valid until 31/12/2026, 6 days left' })
  assert.deepEqual(nocStatus('2027-02-13', at), { state: 'valid', label: 'Valid until 13/02/2027' })

  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { remindNocExpiries, seedPropertyNocs } = await import('../src/server/domain/nocs')
  syncSchema()
  await seedReference()
  await seedPropertyNocs()
  await seedPropertyNocs() // a second start adds nothing
  const catalogue: any[] = JSON.parse(fs.readFileSync('src/server/seed/nocs/catalogue.json', 'utf8'))
  assert.equal(q.val<number>(`SELECT COUNT(*) FROM property_nocs`), catalogue.length)

  const pw = 'SwkBuildingNocs-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
  const app = await buildApp()
  await app.ready()
  const login = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email, password: pw, device: { id: `noc-${email}`, name: 'Test phone', platform: 'android' } } })
    const token = r.json().token ?? r.json().accessToken
    assert.ok(token, `${email} signs in: ${r.body.slice(0, 200)}`)
    return { authorization: `Bearer ${token}`, 'x-swk-client': 'native' }
  }

  // Every active staff account sees every NOC, with at least one paper that opens as a picture.
  const people = q.all<{ id: number; email: string }>(`SELECT id, email FROM users WHERE active = 1 AND deleted_at IS NULL AND party_id IS NULL`)
  assert.ok(people.length >= 8)
  let list: any
  for (const p of people) {
    const h = await login(p.email)
    const r = await app.inject({ url: '/api/nocs', headers: h })
    assert.equal(r.statusCode, 200, `${p.email}: ${r.body.slice(0, 200)}`)
    list = r.json()
    assert.equal(list.nocs.length, catalogue.length, p.email)
    assert.equal(list.can_edit, /^(shabib|admin|haseeb)@/.test(p.email), p.email)
    const f = list.nocs[0].files[0]
    const page = await app.inject({ url: `/api/nocs/files/${f.id}/page/1`, headers: h })
    assert.equal(page.statusCode, 200, p.email)
    assert.match(String(page.headers['content-type']), /^image\//)
  }
  for (const n of list.nocs) for (const f of n.files) assert.ok(f.pages > 0, `${n.name}: ${f.name} has a page picture`)
  assert.equal((await app.inject({ url: '/api/nocs' })).statusCode, 401)

  // Staff find a NOC by building, by area in short or in full, and by the address of a visit.
  const first = (text: string) => findNocs(list.nocs, text).nocs[0]?.name
  assert.match(first('sandhurst')!, /Sandhurst/)
  assert.match(first('Pixel')!, /Al Rostamani/)
  assert.ok(findNocs(list.nocs, 'JVC').nocs.length >= 6)
  assert.deepEqual(findNocs(list.nocs, 'Jumeirah Village Circle').nocs, findNocs(list.nocs, 'JVC').nocs)
  assert.deepEqual([findNocs(list.nocs, 'zee zee twr').exact, first('zee zee twr')], [false, 'Zee Zee Tower (Asteco / Colliers)'])
  assert.equal(findNocs(list.nocs, 'Burj Khalifa').nocs.length, 0)
  const at2 = (place: string) => nocsForPlace(list.nocs, place).map(n => n.name)
  assert.equal(at2('Unit 402, Zee Zee Tower, Al Barsha 1')[0], 'Zee Zee Tower (Asteco / Colliers)')
  assert.ok(at2('Unit 402, Zee Zee Tower, Al Barsha 1').length > 2, 'the other NOCs of the area follow')
  assert.ok(at2('Jumeirah Village Circle').includes('Sandhurst Building, JVC District 10'))
  assert.ok(at2('Karama').includes('Lubna Building (New Sinclair)'))
  for (const p of ['Palm Jumeirah', 'Business Bay', 'Dubai Hills Estate', 'Block A, Discovery Gardens', '']) assert.deepEqual(at2(p), [], p)

  // Staff cannot change a NOC.
  const staff = await login('talha@swk.properties'), admin = await login('admin@swk.properties')
  const sbk = list.nocs.find((n: any) => /SBK/.test(n.name))
  for (const r of [
    await app.inject({ method: 'PUT', url: `/api/e/property_nocs/${sbk.id}`, headers: staff, payload: { expiry_date: '2030-01-01' } }),
    await app.inject({ method: 'POST', url: `/api/nocs/${sbk.id}/publish`, headers: staff, payload: { file_ids: [sbk.files[0].id] } }),
    await app.inject({ method: 'DELETE', url: `/api/files/${sbk.files[0].id}`, headers: staff }),
  ]) assert.equal(r.statusCode, 403, r.body)

  // The Admin renews it: upload the new paper, then publish it with the new date.
  const pdf = fs.readFileSync('src/server/seed/nocs/hmb-homes.pdf'), b = 'swkboundary'
  const field = (k: string, v: string) => `--${b}\r\ncontent-disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`
  const up = await app.inject({
    method: 'POST', url: '/api/files', headers: { ...admin, 'content-type': `multipart/form-data; boundary=${b}` },
    payload: Buffer.concat([Buffer.from(field('link_entity', 'property_nocs') + field('link_id', String(sbk.id)) + field('category', 'NOC draft') + `--${b}\r\ncontent-disposition: form-data; name="file"; filename="SBK 2027.pdf"\r\ncontent-type: application/pdf\r\n\r\n`), pdf, Buffer.from(`\r\n--${b}--\r\n`)]),
  })
  assert.equal(up.statusCode, 200, up.body)
  const fresh = up.json()[0].id
  const seen = async (h: any) => (await app.inject({ url: '/api/nocs', headers: h })).json().nocs.find((n: any) => n.id === sbk.id)
  assert.deepEqual((await seen(staff)).files.map((f: any) => f.id), [sbk.files[0].id], 'an unpublished paper stays hidden')
  const other = list.nocs.find((n: any) => n.id !== sbk.id).files[0].id
  assert.equal((await app.inject({ method: 'POST', url: `/api/nocs/${sbk.id}/publish`, headers: admin, payload: { file_ids: [other] } })).statusCode, 400)
  const done = await app.inject({ method: 'POST', url: `/api/nocs/${sbk.id}/publish`, headers: admin, payload: { file_ids: [fresh], fields: { issue_date: '2026-12-31', expiry_date: '2027-12-31' } } })
  assert.equal(done.statusCode, 200, done.body)
  const now = await seen(staff)
  assert.deepEqual([now.files.map((f: any) => f.id), now.expiry_date, now.old_files.length], [[fresh], '2027-12-31', 0])
  assert.deepEqual((await seen(admin)).old_files.map((f: any) => f.id), [sbk.files[0].id], 'the replaced paper is kept')
  for (const p of people) assert.equal(q.val<number>(`SELECT COUNT(*) FROM notifications WHERE user_id = ? AND title LIKE 'NOC updated:%' AND link = ?`, p.id, `/nocs?id=${sbk.id}`), /^admin@/.test(p.email) ? 0 : 1, p.email)

  // Reminders go to Owner, Admin and Manager, once per step.
  const talha = people.find(p => p.email.startsWith('talha@'))!.id, owner = people.find(p => p.email.startsWith('shabib@'))!.id
  const told = (uid: number) => q.all<{ title: string }>(`SELECT title FROM notifications WHERE user_id = ? AND dedupe_key LIKE 'noc-exp-%'`, uid).map(n => n.title)
  remindNocExpiries('2026-12-29'); remindNocExpiries('2026-12-29')
  assert.ok(told(owner).includes('NOC ends in 14 days: Central 1 Dubai and Al Abdulla Tower (Bin Hendi)'), told(owner).join('\n'))
  assert.ok(told(owner).some(t => t.startsWith('NOC expired: Citygate')))
  assert.ok(!told(owner).some(t => t.includes('SBK')), 'a renewed NOC no longer reminds')
  assert.equal(new Set(told(owner)).size, told(owner).length)
  assert.equal(told(talha).length, 0)

  await app.close()
  console.log('building-nocs: all checks passed')
  process.exit(0)
}
main().catch(e => { console.error(e); process.exit(1) })
