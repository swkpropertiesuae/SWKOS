import { signInDemo } from './ui-login.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'

const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc000000301010018dd8db00000000049454e44ae426082',
  'hex',
)

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-launch-ui-'))
const sampleImgPath = path.join(data, 'shahrukhz-facade.png')
fs.writeFileSync(sampleImgPath, TINY_PNG)

const server = spawn(process.execPath, ['dist/server/index.mjs'], {
  env: {
    ...process.env,
    DATA_DIR: data,
    DATABASE_URL: '',
    REQUIRE_DATABASE_URL: 'false',
    DEMO_ENABLED: 'true',
    PORT: '8094',
    HOST: '127.0.0.1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let logs = ''
server.stdout.on('data', b => { logs += b })
server.stderr.on('data', b => { logs += b })
const base = 'http://127.0.0.1:8094'
let browser

try {
  let online = false
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(base + '/api/health')).ok && (await (await fetch(base + '/api/demo/status')).json()).enabled) {
        online = true
        break
      }
    } catch {}
    await new Promise(r => setTimeout(r, 500))
  }
  assert.ok(online, logs)

  const executablePath =
    process.env.CHROME_PATH ||
    execFileSync('bash', ['-c', 'command -v google-chrome || command -v chromium'], { encoding: 'utf8' }).trim()
  browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))

  const demo = await (await context.request.get(base + '/api/demo/status')).json()
  await signInDemo(page, base, demo)
  await page.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }).waitFor()

  // 1. Launch a project from Off-Plan Launches on the one-screen form
  const name = 'Harbour Test by Danube' // not in the demo data, so finding it below proves the launch
  await page.goto(base + '/offplan')
  await page.getByRole('button', { name: /Launch Developer Project/i }).first().click()
  const form = page.getByRole('dialog', { name: 'Launch off-plan project' })
  const submit = form.locator('button[type=submit]')
  await form.getByLabel('Project name *').fill(name)
  await form.getByLabel(/Price from, in AED/).fill('1850000')
  await form.getByLabel(/Bedrooms from/).fill('1')
  // The button asks for the photo once the server has said that this person may publish.
  await form.getByRole('button', { name: 'Add a photo' }).waitFor()
  assert.ok(await submit.isDisabled())
  await form.locator('input[type="file"][accept="image/*"]').first().setInputFiles(sampleImgPath)
  await form.getByText(/Brochure, floor plans, video and more details/).click()
  await form.getByLabel('Video link').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  await form.getByLabel('360° tour link').fill('https://my.matterport.com/show/?m=SxQL3iGyoDo')
  await submit.click()
  const saved = page.getByRole('dialog', { name: 'Project saved' })
  await saved.getByText(`${name} is in Off-Plan and Listing Studio.`).waitFor({ timeout: 20000 })
  assert.equal(await saved.getByText(/not uploaded/).count(), 0, 'the photo was uploaded')

  // 2. The project page has the cover photo on its Media tab
  await saved.getByRole('link', { name: 'Open the project' }).click()
  await page.waitForURL('**/e/properties/**')
  await page.getByText(/Upload Pictures, Videos, 3D/i).waitFor()
  await page.getByText(/Cover/i).first().waitFor()

  // 3. Off-Plan Launches shows its card
  await page.goto(base + '/offplan')
  await page.getByText(name).first().waitFor()

  assert.equal(errors.length, 0, `Unexpected page errors: ${errors.join('; ')}`)
  console.log('project-launch-ui: PASS (one-screen form, photo upload, video and tour links, Media tab, Off-Plan Launches card)')
} finally {
  if (browser) await browser.close().catch(() => {})
  server.kill('SIGTERM')
  await new Promise(r => setTimeout(r, 300))
  try { fs.rmSync(data, { recursive: true, force: true }) } catch {}
}
