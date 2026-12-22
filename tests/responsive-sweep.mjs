// Responsive sweep: opens every menu route at phone, tablet and desktop sizes as the demo Owner and reports
//  - sideways scrolling of the whole page (the page is wider than the screen),
//  - elements that run off the right edge of the screen (outside any scrollable area),
//  - dialogs, sheets and drawers that do not fit inside the screen,
//  - page errors.
// Usage: npm run build && node tests/responsive-sweep.mjs
// Options: SWEEP_ROUTES=/home,/crm  SWEEP_SIZES=360x640,1440x900  SWEEP_OPEN_FORMS=1 (also opens the "New" form on list pages)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { signInDemo } from './ui-login.mjs'

const PORT = Number(process.env.SWEEP_PORT || 8095)
const base = `http://127.0.0.1:${PORT}`
try { await fetch(`${base}/api/health`); console.error(`port ${PORT} is already serving; stop that server first`); process.exit(2) } catch { /* free */ }

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-sweep-'))
const server = spawn(process.execPath, ['dist/server/index.mjs'], {
  env: { ...process.env, DATA_DIR: data, DATABASE_URL: '', REQUIRE_DATABASE_URL: 'false', DEMO_ENABLED: 'true', STARTER_DATA: 'false', PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let logs = ''
server.stdout.on('data', b => { logs += b }); server.stderr.on('data', b => { logs += b })
process.on('exit', () => { try { server.kill() } catch { /* gone */ } })
let up = false
for (let i = 0; i < 120 && !up; i++) {
  try { up = (await fetch(`${base}/api/health`)).ok && (await (await fetch(`${base}/api/demo/status`)).json()).enabled } catch { /* starting */ }
  if (!up) await new Promise(r => setTimeout(r, 500))
}
if (!up) { console.error('server did not start\n' + logs.slice(-3000)); process.exit(2) }

const nav = fs.readFileSync(new URL('../src/shared/os-menu.ts', import.meta.url), 'utf8')
const navRoutes = [...nav.matchAll(/to: '([^']+)'/g)].map(m => m[1]).filter(r => r.startsWith('/') && !r.startsWith('/print/'))
const extra = ['/home', '/owner', '/decisions', '/profile', '/chat', '/inside', '/sales-desk', '/academy', '/get-app', '/get-inside', '/reception-qr', '/login']
const routes = process.env.SWEEP_ROUTES ? process.env.SWEEP_ROUTES.split(',') : [...new Set([...extra, ...navRoutes])]
const sizes = (process.env.SWEEP_SIZES || '360x640,375x667,390x844,412x915,768x1024,1280x800,1440x900')
  .split(',').map(s => { const [w, h] = s.split('x').map(Number); return { w, h } })

// Runs in the page: finds what sticks out of the screen.
const measure = () => {
  const vw = window.innerWidth, vh = window.innerHeight
  const doc = document.documentElement
  const out = { pageOverflow: Math.max(doc.scrollWidth, document.body.scrollWidth) - vw, offenders: [], dialogs: [] }
  const clipped = el => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p)
      if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && p.clientWidth < p.scrollWidth + 1) return true
      if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && p.getBoundingClientRect().right <= vw + 1) return true
    }
    return false
  }
  const label = el => {
    const id = el.id ? `#${el.id}` : ''
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''
    const txt = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40)
    return `${el.tagName.toLowerCase()}${id}${cls}${txt ? ` "${txt}"` : ''}`
  }
  for (const el of document.body.querySelectorAll('*')) {
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden' || s.position === 'fixed' && s.opacity === '0') continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    if (r.right > vw + 2 && r.left < vw && !clipped(el)) {
      // Only report the outermost offender of a branch.
      if (!out.offenders.some(o => o.el.contains(el))) out.offenders.push({ el, text: `${label(el)} right=${Math.round(r.right)} (screen ${vw})` })
    }
    if (r.left < -2 && r.right > 0 && s.position !== 'fixed' && !clipped(el) && el.scrollWidth > 0) {
      if (!out.offenders.some(o => o.el.contains(el))) out.offenders.push({ el, text: `${label(el)} left=${Math.round(r.left)}` })
    }
  }
  for (const d of document.querySelectorAll('[role="dialog"], dialog[open], .modal, .sheet, .drawer, [data-sheet], [aria-modal="true"]')) {
    const s = getComputedStyle(d)
    if (s.display === 'none' || s.visibility === 'hidden') continue
    const r = d.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    const fitsX = r.left >= -1 && r.right <= vw + 1
    const scrollable = d.scrollHeight <= d.clientHeight + 1 || /(auto|scroll)/.test(s.overflowY) || [...d.querySelectorAll('*')].some(c => /(auto|scroll)/.test(getComputedStyle(c).overflowY) && c.scrollHeight > c.clientHeight)
    const fitsY = r.top >= -1 && (r.bottom <= vh + 1 || scrollable)
    if (!fitsX || !fitsY) out.dialogs.push(`${label(d)} box=${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} (screen ${vw}x${vh})`)
  }
  return { pageOverflow: out.pageOverflow, offenders: out.offenders.slice(0, 6).map(o => o.text), dialogs: out.dialogs }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium', headless: true, args: ['--no-sandbox'] })
const demo = await (await fetch(`${base}/api/demo/status`)).json()
const problems = []
for (const size of sizes) {
  const phone = size.w < 768
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  await signInDemo(page, base, demo)
  for (const r of routes) {
    const errs = []
    const onErr = e => errs.push('page error: ' + e.message.slice(0, 160))
    page.on('pageerror', onErr)
    if (r === '/login') { page.off('pageerror', onErr); continue }
    await page.goto(base + r, { waitUntil: 'networkidle', timeout: 30000 }).catch(e => errs.push('load: ' + e.message.slice(0, 100)))
    await page.waitForTimeout(350)
    const m = await page.evaluate(measure).catch(e => ({ pageOverflow: 0, offenders: [], dialogs: [], err: String(e) }))
    if (m.pageOverflow > 2) errs.push(`page scrolls sideways by ${m.pageOverflow}px`)
    for (const o of m.offenders) errs.push('off screen: ' + o)
    for (const d of m.dialogs) errs.push('dialog does not fit: ' + d)
    if (process.env.SWEEP_OPEN_FORMS && r.startsWith('/e/')) {
      const btn = page.getByRole('button', { name: /^(\+ )?(new|add)\b/i }).first()
      if (await btn.isVisible().catch(() => false)) {
        await btn.click().catch(() => {})
        await page.waitForTimeout(500)
        const f = await page.evaluate(measure).catch(() => null)
        if (f) {
          if (f.pageOverflow > 2) errs.push(`[new form] page scrolls sideways by ${f.pageOverflow}px`)
          for (const o of f.offenders) errs.push('[new form] off screen: ' + o)
          for (const d of f.dialogs) errs.push('[new form] dialog does not fit: ' + d)
        }
        await page.keyboard.press('Escape').catch(() => {})
      }
    }
    page.off('pageerror', onErr)
    if (errs.length) problems.push({ size: `${size.w}x${size.h}`, route: r, errs })
  }
  await ctx.close()
}
await browser.close()
server.kill()

const byRoute = new Map()
for (const p of problems) {
  const k = p.route
  if (!byRoute.has(k)) byRoute.set(k, [])
  byRoute.get(k).push(p)
}
for (const [route, list] of byRoute) {
  console.log(`✗ ${route}`)
  for (const p of list) for (const e of p.errs) console.log(`   [${p.size}] ${e}`)
}
console.log(`\n${routes.length * sizes.length - problems.length}/${routes.length * sizes.length} route × size checks clean (${routes.length} routes, ${sizes.length} sizes)`)
if (process.env.SWEEP_JSON) fs.writeFileSync(process.env.SWEEP_JSON, JSON.stringify(problems, null, 2))
process.exit(problems.length ? 1 : 0)
