// Phone-app behaviour (src/web/lib/nativeShell.ts + styles/native-app.css), run against the real server.
// A Capacitor Android bridge stub records the native calls the web layer makes; os.swk.properties is
// proxied to the local test server so the app talks to real data.
//   npm run build && node tests/mobile-app-ui.mjs
import { signInDemo } from './ui-login.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'

const PORT = 8091
// A server left over from an aborted run would answer instead of this build's server.
try { await fetch(`http://127.0.0.1:${PORT}/api/health`); console.error(`port ${PORT} is already serving; stop that server first`); process.exit(2) } catch { /* free */ }
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-mobile-'))
const server = spawn(process.execPath, ['dist/server/index.mjs'], { env: { ...process.env, DATA_DIR: data, DATABASE_URL: '', REQUIRE_DATABASE_URL: 'false', DEMO_ENABLED: 'true', PORT: String(PORT), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] })
process.on('exit', () => { try { server.kill() } catch { /* already gone */ } })
let logs = ''; server.stdout.on('data', b => { logs += b }); server.stderr.on('data', b => { logs += b })
const base = `http://127.0.0.1:${PORT}`, out = process.env.MOBILE_SHOTS || '.impeccable/review/mobile'
fs.mkdirSync(out, { recursive: true })
const results = []
const ok = (name, cond, detail) => { results.push([name, !!cond]); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : `  ${JSON.stringify(detail ?? '')}`}`) }

const SAFE_TOP = 32, SAFE_BOTTOM = 24
const REMOTE = '/media/launches/the-arts-district-by-binghatti-film.mp4'

// Runs in the page before any app script: a minimal Capacitor 8 Android bridge.
const bridgeStub = ({ SAFE_TOP, SAFE_BOTTOM, REMOTE }) => {
  const calls = (window.__calls = [])
  const listeners = (window.__listeners = {})
  const rec = (plugin, method) => async (arg) => { calls.push({ plugin, method, arg }); return plugin === 'SwkSecure' && method === 'saveFile' ? { saved: true, location: 'Downloads/SWK OS', fileName: arg?.fileName, opened: true } : {} }
  const addListener = plugin => async (event, cb) => { (listeners[`${plugin}.${event}`] ||= []).push(cb); return { remove: async () => {} } }
  const store = new Map()
  window.__SWK_CONFIG__ = Object.freeze({ MOBILE_SHELL: true, REMOTE_ASSETS: [REMOTE] })
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    Plugins: {
      App: { addListener: addListener('App'), minimizeApp: rec('App', 'minimizeApp'), exitApp: rec('App', 'exitApp') },
      SplashScreen: { hide: rec('SplashScreen', 'hide') },
      Browser: { open: rec('Browser', 'open') },
      Network: { addListener: addListener('Network'), getStatus: async () => ({ connected: true, connectionType: 'wifi' }) },
      Keyboard: { addListener: addListener('Keyboard'), setAccessoryBarVisible: rec('Keyboard', 'setAccessoryBarVisible') },
      Haptics: { impact: rec('Haptics', 'impact') },
      SwkSecure: {
        addListener: addListener('SwkSecure'),
        saveFile: rec('SwkSecure', 'saveFile'),
        printPage: rec('SwkSecure', 'printPage'),
        secureSet: async ({ key, value }) => { store.set(key, value) },
        secureGet: async ({ key }) => ({ value: store.get(key) ?? null }),
        secureRemove: async ({ key }) => { store.delete(key) },
        biometricAvailable: async () => ({ available: false }),
        isPushConfigured: async () => ({ configured: false }),
        ensureNotificationChannels: async () => {},
        consumeLaunchRoute: async () => ({ route: null }),
      },
    },
  }
  window.__fire = async (key, payload) => { for (const cb of listeners[key] || []) await cb(payload) }
  // What Capacitor's SystemBars plugin injects on Android 15/16.
  const setInsets = () => {
    document.documentElement.style.setProperty('--safe-area-inset-top', `${SAFE_TOP}px`)
    document.documentElement.style.setProperty('--safe-area-inset-bottom', `${SAFE_BOTTOM}px`)
  }
  if (document.documentElement) setInsets()
  else document.addEventListener('DOMContentLoaded', setInsets)
}

let browser
try {
  let online = false
  for (let i = 0; i < 120; i++) { try { if ((await fetch(base + '/api/health')).ok && (await (await fetch(base + '/api/demo/status')).json()).enabled) { online = true; break } } catch {} await new Promise(r => setTimeout(r, 500)) }
  assert.ok(online, logs)
  const executablePath = process.env.CHROME_PATH || execFileSync('bash', ['-c', 'command -v google-chrome || command -v chromium || echo /opt/pw-browsers/chromium'], { encoding: 'utf8' }).trim()
  browser = await chromium.launch({ ...(fs.existsSync(executablePath) && !executablePath.endsWith('pw-browsers/chromium') ? { executablePath } : {}), headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  const page = await context.newPage(), errors = []
  const diag = [] // shown only if sign-in fails
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') diag.push('console: ' + m.text()) })
  page.on('response', r => { if (/\.m?js(\?|$)/.test(r.url()) && (r.headers()['content-type'] || '').includes('html')) diag.push('html-for-js: ' + r.url()) })

  // 1. Sign in through the normal web path, then become "the phone app".
  const demo = await (await context.request.get(base + '/api/demo/status')).json()
  try {
    await signInDemo(page, base, demo)
  } catch (err) {
    await page.screenshot({ path: `${out}/signin-failure.png` }).catch(() => {})
    console.log('sign-in page:', page.url(), errors, diag, (await page.locator('body').innerText().catch(() => '')).slice(0, 400))
    throw err
  }
  const cookies = (await context.cookies(base)).map(c => `${c.name}=${c.value}`).join('; ')
  await context.route('https://os.swk.properties/**', async route => {
    const req = route.request(), origin = base
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'access-control-expose-headers': '*' }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    // Live event streams cannot be proxied by route.fetch; the app reconnects quietly without them.
    if (/\/stream(\?|$)/.test(req.url()) || (req.headers().accept || '').includes('text/event-stream')) return route.fulfill({ status: 204, headers: cors }).catch(() => {})
    try {
      const url = req.url().replace('https://os.swk.properties', base)
      const res = await route.fetch({ url, headers: { ...req.headers(), cookie: cookies, 'x-swk-client': 'web' } })
      return await route.fulfill({ response: res, headers: { ...res.headers(), ...cors } })
    } catch {
      return route.abort().catch(() => {})
    }
  })
  await context.addInitScript(bridgeStub, { SAFE_TOP, SAFE_BOTTOM, REMOTE })
  await page.goto(base + '/home', { waitUntil: 'networkidle' })
  await page.locator('.swk-top').first().waitFor({ timeout: 20000 })
  const calls = () => page.evaluate(() => window.__calls.map(c => `${c.plugin}.${c.method}`))
  const lastCall = (m) => page.evaluate(m => [...window.__calls].reverse().find(c => `${c.plugin}.${c.method}` === m) || null, m)

  ok('native classes applied', await page.evaluate(() => document.documentElement.classList.contains('swk-native-app') && document.documentElement.classList.contains('swk-native-android')))
  await page.waitForFunction(() => window.__calls.some(c => c.plugin === 'SplashScreen'), null, { timeout: 5000 }).catch(() => {})
  ok('splash hidden once the first screen painted', (await calls()).includes('SplashScreen.hide'))
  ok('back button listener registered', await page.evaluate(() => (window.__listeners['App.backButton'] || []).length === 1))

  // 2. Safe areas: brand navy strip behind the status bar, header below it, dock above the gesture bar.
  const geo = await page.evaluate(() => {
    const strip = getComputedStyle(document.body, '::before')
    const top = document.querySelector('.swk-top').getBoundingClientRect()
    const topPad = parseFloat(getComputedStyle(document.querySelector('.swk-top')).paddingTop)
    const dock = document.querySelector('.swk-tabbar')
    return { stripH: parseFloat(strip.height), stripBg: strip.backgroundColor, headerTop: top.top, topPad, dockGap: dock ? Math.round(window.innerHeight - dock.getBoundingClientRect().bottom) : null, dockPad: dock ? parseFloat(getComputedStyle(dock).paddingBottom) : null, iconsAbove: dock ? Math.round(window.innerHeight - dock.querySelector('.swk-tabbar-inner').getBoundingClientRect().bottom) : null }
  })
  ok('status-bar strip is brand navy and as tall as the inset', geo.stripH === SAFE_TOP && geo.stripBg === 'rgb(10, 25, 47)', geo)
  ok('header content starts below the status bar', geo.topPad === SAFE_TOP, geo)
  ok('tab bar is locked to the bottom edge and its buttons clear the gesture bar', geo.dockGap === 0 && geo.dockPad === SAFE_BOTTOM && geo.iconsAbove === SAFE_BOTTOM, geo)
  await page.screenshot({ path: `${out}/home.png` })

  // 3. Back button: previous screen, then overlays, then home behaviour.
  const back = () => page.evaluate(() => window.__fire('App.backButton', { canGoBack: true }))
  await page.goto(base + '/home', { waitUntil: 'networkidle' })
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('swk:navigate', { detail: { url: '/e/leases' } })))
  await page.waitForURL('**/e/leases')
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${out}/list.png` })
  // Tapping a record card opens the phone record page: hero, Edit first, grouped details.
  const card = page.locator('.swk-rcard').first()
  ok('lists show tappable cards on phones', await card.isVisible().catch(() => false))
  await card.click()
  await page.waitForURL(/\/e\/leases\/\d+/, { timeout: 5000 }).catch(() => {})
  await page.locator('.swk-rphone-hero').waitFor({ timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(700)
  ok('record page shows the phone hero with Edit as the first action', await page.evaluate(() => {
    const hero = document.querySelector('.swk-rphone-hero'); const acts = [...document.querySelectorAll('.swk-rphone-actions > *')]
    const first = acts.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left)[0]
    return !!hero && (!first || first.hasAttribute('data-primary'))
  }))
  ok('record page fits the phone width', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await page.screenshot({ path: `${out}/record.png`, fullPage: true })
  await back()
  await page.waitForURL('**/e/leases', { timeout: 5000 }).catch(() => {})
  await back()
  await page.waitForURL('**/home', { timeout: 5000 }).catch(() => {})
  ok('back returns to the previous screen', new URL(page.url()).pathname === '/home', page.url())

  const menuBtn = page.locator('.swk-menu-btn').first()
  if (await menuBtn.isVisible().catch(() => false)) {
    await menuBtn.click()
    await page.waitForTimeout(250)
    const opened = await page.locator('.swk-body.sb-open').count()
    await page.screenshot({ path: `${out}/menu.png` })
    await back()
    await page.waitForTimeout(250)
    ok('back closes the side menu first', opened === 1 && (await page.locator('.swk-body.sb-open').count()) === 0 && new URL(page.url()).pathname === '/home')
  }

  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })))
  const dialog = page.locator('[role="dialog"][aria-modal="true"]').first()
  if (await dialog.isVisible({ timeout: 2000 }).catch(() => false)) {
    await back()
    await page.waitForTimeout(300)
    ok('back closes an open dialog without leaving the screen', !(await dialog.isVisible().catch(() => false)) && new URL(page.url()).pathname === '/home')
  }

  // Apps tab opens the bottom sheet; back closes it.
  const appsTab = page.locator('.swk-tabbar-item', { hasText: 'Apps' })
  if (await appsTab.isVisible().catch(() => false)) {
    await appsTab.click()
    const sheet = page.locator('.swk-ops-sheet')
    await sheet.waitFor({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${out}/apps-sheet.png` })
    const shown = await sheet.isVisible().catch(() => false)
    await back()
    await page.waitForTimeout(600)
    ok('Apps tab opens the sheet and back closes it', shown && !(await sheet.isVisible().catch(() => false)))
  }

  // Fresh entry on a deep screen (opened from a notification): back goes to the home screen.
  await page.goto(base + '/e/leases', { waitUntil: 'networkidle' })
  await back()
  await page.waitForURL(u => ['/home', '/owner'].includes(new URL(u).pathname), { timeout: 5000 }).catch(() => {})
  ok('back from a deep link lands on home', ['/home', '/owner'].includes(new URL(page.url()).pathname), page.url())

  await back()
  await page.locator('.swk-native-notice.show').waitFor({ timeout: 2000 }).catch(() => {})
  const notice = await page.locator('.swk-native-notice').textContent().catch(() => '')
  await back()
  await page.waitForTimeout(100)
  ok('back on home asks once, then sends the app to the background', /Press back again/.test(notice || '') && (await calls()).includes('App.minimizeApp'), notice)

  // 4. Files: exports, printing, links.
  await page.evaluate(() => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['ref,amount\nL-1,1000\n'], { type: 'text/csv' }))
    a.download = 'Leases.csv'
    a.click()
  })
  await page.waitForFunction(() => window.__calls.some(c => c.method === 'saveFile'), null, { timeout: 5000 }).catch(() => {})
  const save = await lastCall('SwkSecure.saveFile')
  ok('blob download is handed to the phone with its file name', save && save.arg.fileName === 'Leases.csv' && atob(save.arg.base64).startsWith('ref,amount'), save?.arg?.fileName)
  await page.locator('.swk-native-notice.show').waitFor({ timeout: 2000 }).catch(() => {})
  ok('user is told where the file was saved', /Saved to Downloads\/SWK OS/.test(await page.locator('.swk-native-notice').textContent() || ''))

  await page.evaluate(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['%PDF-1.4'], { type: 'application/pdf' })); a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove() })
  await page.waitForTimeout(300)
  const pdf = await lastCall('SwkSecure.saveFile')
  ok('opening a generated PDF saves it with a sensible name', pdf && /^SWK-\d+\.pdf$/.test(pdf.arg.fileName), pdf?.arg?.fileName)

  const win = await page.evaluate(() => { const w = window.open('https://www.dubailand.gov.ae/en/', '_blank', 'noopener'); return Boolean(w) })
  const browserOpen = await lastCall('Browser.open')
  ok('external links open in the in-app browser and callers still get a window', win && browserOpen?.arg?.url === 'https://www.dubailand.gov.ae/en/', browserOpen)

  await page.evaluate(() => window.open('/e/leases', '_blank'))
  await page.waitForURL('**/e/leases', { timeout: 5000 }).catch(() => {})
  ok('a new-window link to an app screen opens in place', new URL(page.url()).pathname === '/e/leases', page.url())

  await page.evaluate(() => window.print())
  ok('print buttons open the system print dialog', (await calls()).includes('SwkSecure.printPage'))

  // 5. Large media are streamed from the server, not packed into the app.
  const src = await page.evaluate(async remote => {
    const v = document.createElement('video'); v.setAttribute('src', remote); document.body.appendChild(v)
    await new Promise(r => setTimeout(r, 50)); const s = v.getAttribute('src'); v.remove(); return s
  }, REMOTE)
  ok('launch film streams from the live server', src === `https://os.swk.properties${REMOTE}`, src)

  // 6. Connectivity.
  await context.setOffline(true)
  await page.locator('.swk-native-notice.show').waitFor({ timeout: 3000 }).catch(() => {})
  ok('offline notice appears', /offline/i.test(await page.locator('.swk-native-notice').textContent() || ''))
  await page.screenshot({ path: `${out}/offline.png` })
  await context.setOffline(false)
  await page.waitForFunction(() => /Back online/.test(document.querySelector('.swk-native-notice')?.textContent || ''), null, { timeout: 3000 }).catch(() => {})
  ok('back-online notice appears', /Back online/.test(await page.locator('.swk-native-notice').textContent() || ''))

  // 7. Keyboard: the dock steps aside while typing.
  await page.evaluate(() => window.__fire('Keyboard.keyboardWillShow', { keyboardHeight: 300 }))
  ok('dock hides while the keyboard is open', await page.evaluate(() => { const d = document.querySelector('.swk-tabbar'); return !d || getComputedStyle(d).display === 'none' }))
  await page.evaluate(() => window.__fire('Keyboard.keyboardWillHide', {}))

  // 8. Same build in a normal browser: nothing native is switched on.
  const plain = await context.browser().newContext({ viewport: { width: 412, height: 915 } })
  const web = await plain.newPage()
  await web.goto(base + '/login', { waitUntil: 'networkidle' })
  ok('website is unaffected (no native classes)', !(await web.evaluate(() => document.documentElement.classList.contains('swk-native-app'))))
  await plain.close()

  ok('no uncaught page errors', errors.length === 0, errors)
} finally {
  await browser?.contexts()[0]?.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
  await browser?.close().catch(() => {})
  server.kill()
}
const failed = results.filter(r => !r[1])
console.log(`\n${results.length - failed.length}/${results.length} mobile app checks passed`)
process.exit(failed.length ? 1 : 0)
