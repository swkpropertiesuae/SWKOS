// Verifies:
// 1. /api/public/app/mobile-release.json never exposes GitHub links.
// 2. /get-app works publicly without login, shows clean SWK OS loading state & direct APK download with zero GitHub text.
// 3. /reception-display renders the 2-sided A4 duplex reception poster (Side 1 Fixed QR + Do's/Don'ts; Side 2 OS Guide + /get-app Mobile App QR) and prints to exactly 2 A4 pages.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-poster-test-'))
const port = '8095'
const base = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['dist/server/index.mjs'], {
  env: {
    ...process.env,
    DATA_DIR: data,
    DATABASE_URL: '',
    REQUIRE_DATABASE_URL: 'false',
    DEMO_ENABLED: 'false',
    PORT: port,
    HOST: '127.0.0.1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})

let logs = ''
server.stdout.on('data', (b) => { logs += b })
server.stderr.on('data', (b) => { logs += b })

try {
  let online = false
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) { online = true; break }
    } catch {}
    await new Promise((r) => setTimeout(r, 400))
  }
  assert.ok(online, logs)

  const executablePath = process.env.CHROME_PATH || execFileSync('bash', ['-c', 'command -v google-chrome || command -v chromium'], { encoding: 'utf8' }).trim()
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })

  try {
    // 1. Public release JSON must never expose GitHub URLs
    const relRes = await fetch(`${base}/api/public/app/mobile-release.json`)
    assert.equal(relRes.status, 200)
    const relRaw = await relRes.text()
    assert.ok(!/github\.com|githubusercontent/i.test(relRaw), `mobile-release.json leaked GitHub URL: ${relRaw}`)
    console.log('  ✓ /api/public/app/mobile-release.json omits GitHub URLs')

    // 2. Public /get-app works unauthenticated on Android with loading screen & zero GitHub mentions
    const mobCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    })
    const mobPage = await mobCtx.newPage()
    await mobPage.route('**/api/public/app/mobile-release.json', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          available: true,
          tag: 'mobile-latest',
          title: 'SWK Properties OS Mobile App',
          build: 'test',
          assets: {
            androidApk: { name: 'SWK-Properties-Android.apk', size: 42 * 1024 * 1024, downloadPath: '/api/public/app/android.apk' },
            iosIpa: null,
          },
        }),
      })
    })
    await mobPage.route('**/api/public/app/android.apk', async (route) => {
      await new Promise((r) => setTimeout(r, 350))
      await route.fulfill({
        status: 200,
        contentType: 'application/vnd.android.package-archive',
        headers: { 'content-length': '512' },
        body: Buffer.alloc(512, 0x50),
      })
    })
    await mobPage.goto(`${base}/get-app`, { waitUntil: 'domcontentloaded' })
    await mobPage.getByText(/Installer Ready/i).waitFor({ timeout: 15000 })
    const mobText = await mobPage.locator('body').innerText()
    assert.ok(!/github/i.test(mobText), `/get-app must never show github text: ${mobText}`)
    console.log('  ✓ /get-app public mobile download shows branded loading state & completes without GitHub links')
    await mobCtx.close()

    // 3. /reception-display renders 2-sided duplex poster in Fixed mode and prints to exactly 2 A4 pages
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, permissions: ['camera', 'geolocation'], geolocation: { latitude: 25.2131, longitude: 55.2768 } })
    const api = adminCtx.request
    const H = { 'x-swk-client': 'web' }
    assert.ok((await api.post(`${base}/api/auth/login`, { headers: H, data: { email: 'admin@swk.properties', password: 'Admin@swk.properties' } })).ok())
    assert.ok((await api.post(`${base}/api/swk-ops/attendance-setup`, { headers: H, data: { lock_current_ip: true, office_wifi_ssid: 'XAVIER BUSINESS' } })).ok())
    const modeJson = await (await api.post(`${base}/api/swk-ops/reception-token/mode`, { headers: H, data: { mode: 'fixed' } })).json()
    assert.ok(String(modeJson.token).startsWith('SWK2.'), 'Fixed mode issues SWK2 token')

    const page = await adminCtx.newPage()
    await page.goto(`${base}/reception-display`, { waitUntil: 'networkidle' })
    await page.locator('[data-poster-side="front"] img[alt="Fixed Reception Attendance QR Code"]').waitFor({ timeout: 15000 })
    await page.locator('[data-poster-side="back"] img[alt="Scan to Download SWK Properties Mobile App"]').waitFor({ timeout: 15000 })
    const posterText = await page.locator('.swk-poster-root').innerText()
    assert.ok(!/github/i.test(posterText), 'Poster must never mention GitHub')
    assert.ok(/One Phone, One Person/i.test(posterText) && /new phone needs approval/i.test(posterText) && /hand sign/i.test(posterText), 'Poster says the check-in rules: own phone, photo')
    assert.ok(/HD Voice & Video Calls/i.test(posterText), 'Poster highlights HD Voice & Video Calls')
    assert.ok(/XAVIER BUSINESS/i.test(posterText), 'Poster shows configured office Wi-Fi SSID')
    assert.ok(/os\.swk\.properties\/get-app/i.test(posterText), 'Poster shows clean /get-app link')

    const pdfBytes = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    })
    const doc = await PDFDocument.load(pdfBytes)
    assert.equal(doc.getPageCount(), 2, `Expected exactly 2 pages for A4 duplex poster, got ${doc.getPageCount()}`)
    console.log('  ✓ /reception-display renders 2-sided A4 duplex poster (check-in rules) and prints to exactly 2 pages')

    // 4. Web Home (/home) renders the SWK Inside app card + MobileAppHomeCard cleanly with zero GitHub links
    await page.goto(`${base}/home`, { waitUntil: 'networkidle' })
    await page.getByRole('region', { name: 'SWK Inside app' }).waitFor({ timeout: 15000 })
    await page.getByRole('region', { name: 'SWK Properties Mobile App Download' }).waitFor({ timeout: 15000 })
    const homeText = await page.locator('body').innerText()
    assert.ok(!/github\.com/i.test(homeText), 'Web Home must never expose GitHub URLs')
    console.log('  ✓ /home renders the SWK Inside app card & MobileAppHomeCard cleanly')

    // 5. /reception-qr checks in on the office Wi-Fi with one tap; only a field sign-in shows the camera
    await page.goto(`${base}/reception-qr`, { waitUntil: 'networkidle' })
    const wifiBtn = page.getByTestId('wifi-checkin-btn')
    await wifiBtn.waitFor({ timeout: 15000 })
    assert.equal(await page.getByTestId('take-photo').count(), 0, 'no photo at the office')
    await page.getByRole('button', { name: 'Outside the office' }).click()
    await page.getByTestId('take-photo').waitFor({ timeout: 15000 })
    assert.ok(await page.getByTestId('field-checkin-btn').isDisabled(), 'no field sign-in without the photo')
    await page.getByRole('button', { name: 'At the office', exact: true }).click()
    await wifiBtn.click()
    await page.getByText(/Attendance Confirmed/i).waitFor({ timeout: 15000 })
    console.log('  ✓ /reception-qr office Wi-Fi check-in without a photo confirmed')

    await adminCtx.close()

    // 6. Standalone SWK Inside download API & public /get-inside page (zero GitHub URLs, Inside 3D manifest & icon)
    const insideRelRes = await fetch(`${base}/api/public/app/inside-release.json`)
    assert.equal(insideRelRes.status, 200)
    const insideRelRaw = await insideRelRes.text()
    assert.ok(!/github\.com|githubusercontent/i.test(insideRelRaw), `inside-release.json leaked GitHub URL: ${insideRelRaw}`)
    const insideHtml = await (await fetch(`${base}/get-inside`)).text()
    assert.ok(insideHtml.includes('/inside-manifest.webmanifest'), '/get-inside must serve inside-manifest.webmanifest')
    assert.ok(insideHtml.includes('/brand/apps/inside-apple-touch-icon.png'), '/get-inside must serve SWK Inside 3D apple-touch-icon')

    const insideCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    const insidePage = await insideCtx.newPage()
    await insidePage.goto(`${base}/get-inside`, { waitUntil: 'networkidle' })
    await insidePage.locator('img[alt="SWK Inside Standalone App Icon"]').waitFor({ timeout: 15000 })
    const insideText = await insidePage.locator('body').innerText()
    assert.ok(/SWK Inside/i.test(insideText), '/get-inside must render SWK Inside title')
    assert.ok(!/github/i.test(insideText), '/get-inside must never expose GitHub text or URLs')
    await insideCtx.close()
    console.log('  ✓ /get-inside & /api/public/app/inside-release.json verified (3D icon, Inside manifest, zero GitHub links)')
  } finally {
    await browser.close()
  }
  console.log('PASS: Reception duplex poster, clean /get-app & /get-inside downloads, Home widgets & 1-tap Wi-Fi check-in verified')
} finally {
  server.kill('SIGTERM')
  try { fs.rmSync(data, { recursive: true, force: true }) } catch {}
}
