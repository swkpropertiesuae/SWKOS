// iPhone / iPad launch images for the Home Screen web app (apple-touch-startup-image).
// Renders the SWK app icon and name on the light app background for each device size, writes
// public/splash/*.png and the matching <link> tags into index.html between the SPLASH markers.
//   node tools/brand/generate-ios-splash.mjs
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

// [css width, css height, pixel ratio] in portrait.
const DEVICES = [
  [440, 956, 3], // iPhone 16 Pro Max
  [402, 874, 3], // iPhone 16 Pro
  [430, 932, 3], // iPhone 14/15 Pro Max, 15/16 Plus
  [393, 852, 3], // iPhone 14/15 Pro, 15/16
  [428, 926, 3], // iPhone 12/13 Pro Max, 14 Plus
  [390, 844, 3], // iPhone 12/13/14, 12/13 Pro
  [375, 812, 3], // iPhone X/XS/11 Pro, 12/13 mini
  [414, 896, 3], // iPhone XS Max, 11 Pro Max
  [414, 896, 2], // iPhone XR, 11
  [414, 736, 3], // iPhone 6/7/8 Plus
  [375, 667, 2], // iPhone SE (2nd/3rd), 6/7/8
  [1024, 1366, 2], // iPad Pro 12.9
  [834, 1194, 2], // iPad Pro 11
  [820, 1180, 2], // iPad Air 10.9
  [810, 1080, 2], // iPad 10.2
  [768, 1024, 2], // iPad mini / 9.7
]

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
const outDir = path.join(root, 'public/splash')
fs.mkdirSync(outDir, { recursive: true })
const icon = fs.readFileSync(path.join(root, 'public/brand/swk-app-icon-rounded.png')).toString('base64')

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const links = []
for (const [w, h, r] of DEVICES) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: r })
  const size = Math.round(Math.min(w, h) * 0.26)
  await page.setContent(`<!doctype html><html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:#F5F7FA;font-family:system-ui,-apple-system,'Segoe UI',sans-serif">
    <img src="data:image/png;base64,${icon}" style="width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.22)}px;box-shadow:0 18px 40px -18px rgba(6,20,40,.35)">
    <div style="font-size:${Math.round(size * 0.2)}px;font-weight:800;letter-spacing:-0.02em;color:#0A192F">SWK Properties</div>
  </body></html>`)
  const name = `iphone-${w}x${h}@${r}x.png`.replace(/^iphone-(\d{3,4})x(1[0-3]\d\d)/, (m, a, b) => (Number(a) >= 768 ? `ipad-${a}x${b}` : m))
  await page.screenshot({ path: path.join(outDir, name), type: 'png' })
  await page.close()
  links.push(`    <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)" href="/splash/${name}" />`)
}
await browser.close()

const indexPath = path.join(root, 'index.html')
let html = fs.readFileSync(indexPath, 'utf8')
const block = `    <!-- SPLASH:START (tools/brand/generate-ios-splash.mjs) -->\n${links.join('\n')}\n    <!-- SPLASH:END -->`
html = /<!-- SPLASH:START[\s\S]*?SPLASH:END -->/.test(html)
  ? html.replace(/    <!-- SPLASH:START[\s\S]*?SPLASH:END -->/, block)
  : html.replace('    <link rel="mask-icon"', `${block}\n    <link rel="mask-icon"`)
fs.writeFileSync(indexPath, html)
console.log(`wrote ${links.length} launch images to public/splash and their links to index.html`)
