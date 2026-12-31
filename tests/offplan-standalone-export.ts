import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-standalone-kyomi-'))
execFileSync(
  process.execPath,
  [
    'tools/offplan-export/build-standalone.mjs',
    '--slug',
    'kyomi-by-anax',
    '--url',
    'https://kyomi-anax.netlify.app',
    '--out',
    tmpOut,
  ],
  { stdio: 'pipe' },
)

for (const reqFile of ['index.html', 'whatsapp-message.txt', '_headers', 'netlify.toml']) {
  assert.ok(fs.existsSync(path.join(tmpOut, reqFile)), `Missing ${reqFile} in standalone bundle`)
}

const html = fs.readFileSync(path.join(tmpOut, 'index.html'), 'utf8')
assert.ok(html.includes('KYOMI Residences by ANAX'), 'HTML must contain KYOMI title')
assert.ok(html.includes('closedby="any"'), 'HTML must use Modern Web Guidance light-dismiss dialogs')
assert.ok(html.includes('./assets/brochure.pdf'), 'HTML must link local brochure PDF')
assert.ok(html.includes('./assets/payment-plan.pdf'), 'HTML must link local payment plan PDF')
assert.ok(html.includes('./assets/presentation.pptx'), 'HTML must link local PPTX deck')
assert.ok(html.includes('./assets/film.mp4'), 'HTML must link local narrated cinema film')
assert.ok(html.includes('./assets/reel.mp4'), 'HTML must link local vertical reel')
assert.ok(html.includes('ORN 51517'), 'HTML must include RERA ORN 51517')
assert.ok(!/800\s*anax|anaxdevelopments\.com/i.test(html), 'Standalone HTML must have zero ANAX direct contact leaks')

const wa = fs.readFileSync(path.join(tmpOut, 'whatsapp-message.txt'), 'utf8')
assert.ok(wa.includes('KYOMI RESIDENCES BY ANAX'))
assert.ok(wa.includes('https://kyomi-anax.netlify.app'))
assert.ok(wa.includes('SWK PROPERTIES'))
assert.ok(wa.includes('+971 55 155 4680'))
assert.ok(wa.includes('info@swkpropertiesuae.com'))
assert.ok(!/800\s*anax|anaxdevelopments\.com/i.test(wa))

for (const asset of ['swk-logo-white.png', 'swk-logo-gold.png', 'brochure.pdf', 'payment-plan.pdf', 'presentation.pptx', 'film.mp4', 'reel.mp4', 'og.jpg']) {
  assert.ok(fs.existsSync(path.join(tmpOut, 'assets', asset)), `Missing exported asset: ${asset}`)
}

console.log('offplan-standalone-export: ALL PASSED')
