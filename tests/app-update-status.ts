// Staff phones learn when a newer Android app is ready, and are never sent to download a build that is not there yet.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-app-update-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'

const { SWK_OS_ANDROID_BUILD, SWK_INSIDE_ANDROID_BUILD, buildFromReleaseTitle, versionFromRelease, shaFromRelease, latestReleaseTimestamp } = await import('../src/shared/app-builds')
const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { buildApp } = await import('../src/server/app')
const { config } = await import('../src/server/config')
const { q } = await import('../src/server/db')
const { createSession } = await import('../src/server/auth')
const push = await import('../src/server/integrations/push')
const { setPublishedBuildsForTests } = await import('../src/server/routes/app-download')

const read = (p: string) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// 1. Build numbers agree everywhere: app.json, the workflows that name the release, and the server.
assert.equal(JSON.parse(read('../mobile-native/app.json')).expo.android.versionCode, SWK_OS_ANDROID_BUILD)
assert.equal(JSON.parse(read('../mobile-inside/app.json')).expo.android.versionCode, SWK_INSIDE_ANDROID_BUILD)
assert.match(read('../.github/workflows/mobile-android.yml'), new RegExp(`APP_BUILD: '${SWK_OS_ANDROID_BUILD}'`))
assert.match(read('../.github/workflows/mobile-android.yml'), /TITLE="[^"]*build \$\{APP_BUILD\}/)
assert.match(read('../.github/workflows/inside-native-build.yml'), new RegExp(`APP_BUILD: '${SWK_INSIDE_ANDROID_BUILD}'`))
assert.match(read('../.github/workflows/inside-native-build.yml'), /--title "[^"]*build \$\{APP_BUILD\}/)
// The app files must not pass between jobs as artifacts: the private repository's storage quota is small, and a full one stops releases.
for (const f of ['mobile-android', 'inside-native-build', 'mobile-builds']) assert.doesNotMatch(read(`../.github/workflows/${f}.yml`), /download-artifact/)
assert.equal(buildFromReleaseTitle('SWK Properties OS app v4.1.0 build 49 (Android APK/AAB · abc1234)'), 49)
assert.equal(buildFromReleaseTitle('SWK Inside v1.2.0 build 3 (native app, latest main build)'), 3)
assert.equal(buildFromReleaseTitle('SWK Inside (native app, latest main build)'), null)
assert.equal(versionFromRelease('SWK Properties OS app v4.1.1 build 50 (Android APK/AAB · 105f32e)'), '4.1.1')
assert.equal(versionFromRelease('SWK Inside', 'SWK-Inside-Android-v1.2.2.apk'), '1.2.2')
assert.equal(shaFromRelease('SWK Properties OS app v4.1.1 build 50 (Android APK/AAB · 105f32e)', '', 'cb4324e4c728e6a'), '105f32e')
assert.equal(shaFromRelease('SWK Inside v1.2.2 build 5', 'Native SWK Inside for Android from d32f5a7a834d.', 'old0000'), 'd32f5a7')
assert.equal(latestReleaseTimestamp('2026-12-07T06:34:39Z', '2026-12-15T18:27:17Z', '2026-12-15T18:27:14Z'), '2026-12-15T18:27:17Z')

const sent: { token: string; title: string; tag: string }[] = []
let app: any
try {
  syncSchema()
  await seedReference()
  app = await buildApp()
  push.setPushTransportForTests({
    sendFcm: async (sub, _m, payload) => { sent.push({ token: sub.endpoint_or_token, title: payload.title, tag: payload.tag }) },
  })
  const login = await app.inject({
    method: 'POST', url: '/api/v1/auth/login',
    headers: { 'content-type': 'application/json', 'x-swk-client': 'native' },
    payload: { email: config.accounts.ownerEmail, password: config.accounts.ownerPassword },
  })
  assert.equal(login.statusCode, 200, login.body)
  const ownerId = Number(login.json().user.id)
  const staff = q.get<{ id: number }>(`SELECT id FROM users WHERE id <> ? AND active = 1 AND deleted_at IS NULL AND party_id IS NULL ORDER BY id LIMIT 1`, ownerId)!
  const token = createSession(staff.id, '127.0.0.1', 'test-ua').token
  const base = { authorization: `Bearer ${token}`, 'x-swk-client': 'native' }
  const inside = (build: number) => ({ ...base, 'x-swk-app': 'inside', 'x-swk-app-platform': 'android', 'x-swk-app-build': String(build) })

  // 2. SWK OS: nobody is asked to update; MOBILE_FORCE_UPDATE=true makes older builds update.
  setPublishedBuildsForTests({ os: 49, inside: 3 })
  let r = await app.inject({ method: 'GET', url: '/api/v1/mobile/update-status', headers: { ...base, 'x-swk-build': '48' } })
  assert.equal(r.statusCode, 200, r.body)
  assert.deepEqual([r.json().latestBuild, r.json().myBuild, r.json().needsUpdate], [49, 48, false])
  assert.match(r.json().downloadUrl, /\/get-app$/)
  assert.equal(r.json().forceUpdate, false, 'an older build keeps working')
  process.env.MOBILE_FORCE_UPDATE = 'true'
  r = await app.inject({ method: 'GET', url: '/api/v1/mobile/update-status', headers: { ...base, 'x-swk-build': '48' } })
  assert.deepEqual([r.json().needsUpdate, r.json().forceUpdate], [true, true], 'MOBILE_FORCE_UPDATE=true requires the new build')
  r = await app.inject({ method: 'GET', url: '/api/v1/mobile/update-status', headers: { ...base, 'x-swk-build': '49' } })
  assert.equal(r.json().needsUpdate, false)
  assert.equal(r.json().forceUpdate, false, 'up-to-date build is never blocked')

  // 3. SWK Inside: same, with its own download page.
  r = await app.inject({ method: 'GET', url: '/api/inside/update-status', headers: inside(2) })
  assert.equal(r.statusCode, 200, r.body)
  assert.deepEqual([r.json().latestBuild, r.json().myBuild, r.json().needsUpdate], [3, 2, true])
  assert.match(r.json().downloadUrl, /\/get-inside$/)
  r = await app.inject({ method: 'GET', url: '/api/inside/update-status', headers: inside(3) })
  assert.equal(r.json().needsUpdate, false)

  // 4. Release not known (still building, GitHub unreachable, older title): nobody is asked to update.
  setPublishedBuildsForTests({ os: null, inside: null })
  r = await app.inject({ method: 'GET', url: '/api/v1/mobile/update-status', headers: { ...base, 'x-swk-build': '40' } })
  assert.equal(r.json().needsUpdate, false)
  r = await app.inject({ method: 'GET', url: '/api/inside/update-status', headers: inside(1) })
  assert.equal(r.json().needsUpdate, false)

  // 5. Old SWK Inside builds (no prompt of their own): one reminder notification a day with MOBILE_FORCE_UPDATE=true, else none.
  const fcm = 'fcm-token-update-' + 'z'.repeat(40)
  r = await app.inject({ method: 'POST', url: '/api/push/subscribe', headers: { ...base, 'content-type': 'application/json' }, payload: { channel: 'fcm', token: fcm } })
  assert.equal(r.statusCode, 200, r.body)
  const reminders = () => sent.filter((s) => s.token === fcm && s.tag === 'swk-inside-update')
  await app.inject({ method: 'GET', url: '/api/inside/bootstrap', headers: inside(1) })
  await sleep(150)
  assert.equal(reminders().length, 0, 'no reminder while the new release is not published')
  setPublishedBuildsForTests({ os: 49, inside: 3 })
  delete process.env.MOBILE_FORCE_UPDATE
  await app.inject({ method: 'GET', url: '/api/inside/bootstrap', headers: inside(1) })
  await sleep(150)
  assert.equal(reminders().length, 0, 'nobody is reminded to update')
  r = await app.inject({ method: 'GET', url: '/api/inside/update-status', headers: inside(2) })
  assert.equal(r.json().needsUpdate, false, 'and SWK Inside does not ask')
  process.env.MOBILE_FORCE_UPDATE = 'true'
  await app.inject({ method: 'GET', url: '/api/inside/bootstrap', headers: inside(1) })
  await sleep(150)
  assert.equal(reminders().length, 1, 'build 1 is reminded')
  assert.equal(reminders()[0]!.title, 'Update SWK Inside')
  await app.inject({ method: 'GET', url: '/api/inside/bootstrap', headers: inside(1) })
  await sleep(150)
  assert.equal(reminders().length, 1, 'at most one reminder a day')
  console.log('✅ App update status: build numbers in sync, nobody asked to update unless MOBILE_FORCE_UPDATE=true')
} finally {
  push.setPushTransportForTests(null)
  setPublishedBuildsForTests(null)
  await app?.close()
}
