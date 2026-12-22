import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Nothing about the staff list, passwords, source code or suppliers may reach a browser, a phone or a signed-out visitor,
// and the native sign-in keeps the same device and two-step checks as the web. Needs `npm run build` first.
process.env.DATA_DIR = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-client-leak-'))
process.env.APP_SECRET = process.env.APP_SECRET || 'test-client-leak-secret-0123456789abcdef'
process.env.DEMO_ENABLED = 'false'
process.env.GITHUB_TOKEN = 'read-only-test-token'

const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))

async function main() {
  const { SWK_STAFF_ACCOUNTS } = await import('../src/server/staff-access')
  const { SWK_TEAM_PROFILES } = await import('../src/server/team-profiles')

  // 1. The files anyone can download without signing in.
  const web = path.resolve('dist/web')
  assert.ok(fs.existsSync(path.join(web, 'index.html')), 'run npm run build first')
  const files = walk(web)
  assert.equal(files.filter(f => f.endsWith('.map')).length, 0, 'no source maps')
  const text = files.filter(f => /\.(js|css|html|json|webmanifest|txt)$/.test(f)).map(f => [path.relative(web, f), fs.readFileSync(f, 'utf8')] as const)
  const digits = (s: string) => s.replace(/\D/g, '')
  const company = '971564330448'
  const secret = [
    ...SWK_STAFF_ACCOUNTS.map(a => a.email.toLowerCase()),
    ...SWK_TEAM_PROFILES.map((p: any) => digits(String(p.phone ?? ''))).filter(d => d.length > 8 && d !== company),
  ]
  for (const [name, body] of text) {
    const low = body.toLowerCase()
    for (const s of secret) assert.ok(!low.includes(s), `${name} contains a staff e-mail or phone (${s.slice(0, 4)}…)`)
    for (const re of [/@swk20\d\d/i, /demo@swk/i, /swkpropertiesuae\/swk/i, /raw\.githubusercontent/i, /github_pat_|\bghp_/i, /GitHub Repo|Commit SHA/i]) assert.ok(!re.test(body), `${name} contains ${re}`)
  }

  // 2. App downloads from the private repository: the server uses its token, visitors never see where the file comes from.
  const calls: { url: string; auth: string; accept: string }[] = []
  const file = Buffer.from('signed-app-file')
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: any, init: any) => {
    const url = String(input)
    if (!url.startsWith('https://api.github.com/')) return realFetch(input, init)
    const h = init.headers as Record<string, string>
    calls.push({ url, auth: h.authorization ?? '', accept: h.accept })
    if (h.authorization !== 'Bearer read-only-test-token') return new Response('{}', { status: 404 })
    if (url.includes('/releases/assets/')) return h.accept === 'application/octet-stream' ? new Response(file) : new Response('{}', { status: 415 })
    if (!/mobile-latest|inside-latest/.test(url)) return new Response('{}', { status: 404 })
    return Response.json({
      name: 'SWK Properties OS app v4.3.1 build 56 (Android · 1a2b3c4)', body: 'Built from 1a2b3c4d5e', html_url: 'https://github.com/x/y', target_commitish: 'main', published_at: '2026-12-22T00:00:00Z',
      assets: [{ id: 77, name: 'SWK-Properties-Android-v4.3.1.apk', size: file.length, updated_at: '2026-12-22T00:00:00Z', browser_download_url: 'https://github.com/x/y/releases/download/a.apk' }],
    })
  }) as typeof fetch

  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  syncSchema()
  await seedReference()
  const app = await buildApp()
  await app.ready()
  for (const u of ['/api/public/app/mobile-release.json', '/api/public/app/inside-release.json', '/api/public/app/android.json']) {
    const r = await app.inject({ url: u })
    assert.equal(r.json().available, true, u)
    assert.equal(r.json().buildNumber, 56, u)
    assert.doesNotMatch(r.body, /github|1a2b3c4|latest"|"tag"|"title"|"build":/i, u)
  }
  for (const u of ['/api/public/app/android.apk', '/api/public/app/inside-android.apk']) {
    const r = await app.inject({ url: u })
    assert.equal(r.statusCode, 200, u)
    assert.deepEqual(r.rawPayload, file, u)
    assert.doesNotMatch(JSON.stringify(r.headers), /github/i, u)
  }
  assert.ok(calls.some(c => c.url.endsWith('/releases/assets/77') && c.accept === 'application/octet-stream'))
  globalThis.fetch = realFetch

  // 3. Signed-out pages.
  for (const u of ['/release.json', '/_headers']) assert.doesNotMatch((await app.inject({ url: u, headers: { host: 'os.swk.properties' } })).body, /"sha"|Applied by/, u)
  assert.match((await app.inject({ url: '/robots.txt' })).body, /Disallow: \//)
  const cms = (await app.inject({ url: '/api/public/website/cms' })).body
  assert.doesNotMatch(cms, /github|"repo"/i)
  for (const a of SWK_STAFF_ACCOUNTS) assert.ok(!cms.toLowerCase().includes(a.email.toLowerCase()), 'website feed carries no staff e-mail')

  // 4. Native sign-in: the phone is registered, a blocked phone is refused, and two-step verification is asked for.
  const email = 'fareed@swk.rent', password = 'Own-Password#2026'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE lower(email) = ?`, hashPassword(password), email)
  const uid = q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email)!
  const login = (extra: object = {}) => app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email, password, ...extra } })
  const phone = { device_id: 'android-0f8b2c1e-1111-4222-8333-444455556666', device_name: 'Test phone', platform: 'android', app_version: '4.3.1' }
  const first = await login(phone)
  assert.equal(first.statusCode, 200, first.body)
  assert.equal(q.val(`SELECT device_id FROM staff_devices WHERE user_id = ?`, uid), phone.device_id)
  q.run(`UPDATE staff_devices SET status = 'Blocked', revoked_at = ? WHERE user_id = ?`, new Date().toISOString(), uid)
  assert.equal((await login(phone)).statusCode, 403, 'a blocked phone is refused')
  assert.equal((await login()).statusCode, 403, 'leaving the device id out does not get around the block')
  q.run(`DELETE FROM staff_devices WHERE user_id = ?`, uid)
  q.run(`UPDATE users SET totp_secret = 'JBSWY3DPEHPK3PXP' WHERE id = ?`, uid)
  const two = await login(phone)
  assert.equal(two.statusCode, 400)
  assert.match(two.json().error, /two-step verification/i, 'the apps look for these words to show the code field')
  q.run(`UPDATE users SET totp_secret = NULL WHERE id = ?`, uid)

  // 5. A session ends after 30 days even when it is used every day.
  const token = (await login(phone)).json().token as string
  const me = () => app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${token}`, 'x-swk-client': 'native' } })
  assert.equal((await me()).statusCode, 200)
  const legal = (doc: string, signedIn = true) => app.inject({ url: `/api/legal/${doc}`, headers: signedIn ? { authorization: `Bearer ${token}`, 'x-swk-client': 'native' } : {} })
  assert.match((await legal('licence')).body, /Software Licence/)
  assert.match((await legal('notices')).body, /MIT License[\s\S]*SIL OPEN FONT LICENSE/i)
  assert.equal((await legal('licence', false)).statusCode, 401, 'software information is for signed-in users only')
  assert.equal((await legal('..%2F..%2Fpackage.json')).statusCode, 404)
  q.run(`UPDATE sessions SET created_at = ? WHERE user_id = ?`, new Date(Date.now() - 31 * 86400_000).toISOString(), uid)
  assert.equal((await me()).statusCode, 401, 'a 31-day-old session is over')

  await app.close()
  console.log('client-leak: public files, app downloads, signed-out pages, legal documents and native sign-in give nothing away')
  process.exit(0)
}
main().catch(e => { console.error(e); process.exit(1) })
