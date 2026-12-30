// Business cards and company files: everybody gets their own, HR those of the staff, and the page behind a card cannot be guessed.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const own = !process.env.DATA_DIR
const dir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-brand-kit-'))
process.env.DATA_DIR = dir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-brand-kit-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { KIT_FILES } = await import('../src/server/domain/brand-kit')
  const { buildApp } = await import('../src/server/app')
  syncSchema()
  await seedReference()
  const pw = 'SwkBrandKit-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
  const app = await buildApp()
  await app.ready()
  const idOf = (email: string) => Number(q.val(`SELECT id FROM users WHERE lower(email) = ?`, email))
  const login = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email, password: pw } })
    assert.equal(r.statusCode, 200, r.body)
    return { authorization: `Bearer ${r.json().token}`, 'x-swk-client': 'native' }
  }
  const get = (url: string, headers: Record<string, string> = {}) => app.inject({ method: 'GET', url, headers })
  const png = (buf: Buffer) => { assert.equal(buf.subarray(1, 4).toString(), 'PNG'); return [buf.readUInt32BE(16), buf.readUInt32BE(20)] }
  try {
    assert.equal((await get('/api/v1/brand-kit')).statusCode, 401)
    const agent = await login('talha@swk.properties'), hr = await login('rahaba@swk.properties'), owner = await login('shabib@swk.properties')
    const talha = idOf('talha@swk.properties'), rahaba = idOf('rahaba@swk.properties')
    const kit = (await get('/api/v1/brand-kit', agent)).json()
    assert.equal(kit.person.id, talha)
    assert.equal(kit.people.length, 0, 'an advisor gets no list of people')
    for (const f of [...kit.cards, ...kit.profile]) {
      const r = await get(f.url, agent)
      assert.equal(r.statusCode, 200, f.id)
      assert.deepEqual(png(r.rawPayload), [KIT_FILES[f.id as keyof typeof KIT_FILES].w, KIT_FILES[f.id as keyof typeof KIT_FILES].h], `${f.id} has the size it says`)
    }
    assert.equal((await get(kit.print, agent)).rawPayload.subarray(0, 5).toString(), '%PDF-')
    assert.equal((await get('/api/v1/brand-kit/files/constructor.png', agent)).statusCode, 404)
    assert.equal((await get(`/api/v1/brand-kit?user=${rahaba}`, agent)).statusCode, 403)
    assert.equal((await get(`/api/v1/brand-kit/files/card-front.png?user=${rahaba}`, agent)).statusCode, 403)
    assert.equal((await get(`/api/v1/brand-kit?user=${talha}`, hr)).json().person.id, talha)

    // the page behind the card: open for everybody who has the link, and only with the right signature
    const page = await get(kit.publicPath)
    assert.equal(page.statusCode, 200)
    assert.ok(page.body.includes(kit.person.name) && page.body.includes('Save this contact'))
    assert.match((await get(`${kit.publicPath}/contact.vcf`)).body, /BEGIN:VCARD[\s\S]*TEL;TYPE=CELL,VOICE:\+?\d+[\s\S]*END:VCARD/)
    assert.equal((await get(kit.publicPath.replace(`/c/${talha}-`, `/c/${rahaba}-`))).statusCode, 404, 'a signature opens one card only')
    // one number for everybody: the card, the page and the contact file
    const saved = (await get(`${kit.publicPath}/contact.vcf`)).body
    assert.equal(kit.person.phone, '+971 55 155 4680')
    assert.ok(page.body.includes('+971551554680') && saved.includes('+971551554680') && saved.includes(kit.person.name) && !saved.includes('talha@'))
    const mine = (await get('/api/v1/brand-kit', owner)).json()
    assert.deepEqual([mine.person.name, mine.person.phone], ['Shabib Siraj', '+971 55 155 4680'])
    assert.equal((await get(mine.publicPath)).statusCode, 200, 'the Owner has a public page too')
    q.run(`UPDATE users SET active = 0 WHERE id = ?`, talha)
    assert.equal((await get(kit.publicPath)).statusCode, 404, 'the card of someone who left is closed')
    console.log('brand-kit: all checks passed')
  } finally {
    await app.close()
    mainDb.close()
    if (own) fs.rmSync(dir, { recursive: true, force: true })
  }
}
main().catch(err => { console.error(err); process.exit(1) })
