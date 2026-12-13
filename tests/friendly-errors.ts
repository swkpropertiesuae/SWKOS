// Validation errors reach people as plain sentences, not "field: Too small: expected string to have >=1 characters".
import assert from 'node:assert/strict'
import { z } from 'zod'

const { fieldLabel, friendlyValidation } = await import('../src/server/lib/friendly-errors')

const schema = z.object({
  full_name: z.string().min(1),
  email: z.string().email(),
  unitPriceAed: z.number().min(1000),
  status: z.enum(['Open', 'Closed']),
  tags: z.array(z.string()).min(1),
  note: z.string().max(5),
  site: z.string().url(),
  agree: z.boolean(),
  code: z.string().refine((v) => v === 'ok', 'Use the code from the reception screen'),
})

const r = schema.safeParse({ full_name: '', email: 'nope', unitPriceAed: 5, status: 'Lost', tags: [], note: 'too long', site: 'x', code: 'bad' })
assert.equal(r.success, false)
const v = friendlyValidation(r.error!.issues as any)

assert.equal(v.fields.full_name, 'Full name is required')
assert.equal(v.fields.email, 'Email must be a valid email address')
assert.equal(v.fields.unitPriceAed, 'Unit price AED must be at least 1000')
assert.equal(v.fields.status, 'Status must be one of: Open, Closed')
assert.equal(v.fields.tags, 'Tags needs at least one entry')
assert.equal(v.fields.note, 'Note must be 5 characters or fewer')
assert.equal(v.fields.site, 'Site must be a full web address (https://…)')
assert.equal(v.fields.agree, 'Agree is required')
assert.equal(v.fields.code, 'Use the code from the reception screen')
assert.equal(v.error, 'Full name is required. Email must be a valid email address. Unit price AED must be at least 1000 (and 6 more)')
assert.ok(!/Too small|expected string|>=/.test(JSON.stringify(v)), 'no technical wording left')

assert.equal(fieldLabel(['items', 0, 'lead_id']), 'Lead ID')
assert.equal(fieldLabel([]), '')
const top = friendlyValidation(z.string().min(3).safeParse('a').error!.issues as any)
assert.equal(top.error, 'This value must be at least 3 characters')

// The web app's request errors: the server's sentence is kept, technical placeholders become plain sentences.
const { errorMessageFor, friendlyStatusMessage, OFFLINE_MESSAGE } = await import('../src/shared/http-messages')
assert.equal(errorMessageFor(400, { error: 'Email must be a valid email address' }), 'Email must be a valid email address')
assert.equal(errorMessageFor(500, { error: 'Unexpected server error' }), friendlyStatusMessage(500))
assert.equal(errorMessageFor(404, { error: 'Not found' }), friendlyStatusMessage(404))
assert.equal(errorMessageFor(429, { error: 'Rate limit exceeded, retry in 1 minute' }), friendlyStatusMessage(429))
assert.equal(errorMessageFor(502, '<html><body>502 Bad Gateway</body></html>'), friendlyStatusMessage(502))
assert.equal(errorMessageFor(503, null), friendlyStatusMessage(503))
assert.equal(errorMessageFor(403, { error: '   ' }), friendlyStatusMessage(403))
for (const status of [400, 401, 403, 404, 409, 413, 429, 500, 502, 503, 504, 418]) {
  const m = friendlyStatusMessage(status)
  assert.ok(m.length > 10 && !/\b(HTTP|\d{3}|gateway|fetch)\b/i.test(m), `plain sentence for ${status}: ${m}`)
}
assert.ok(!/fetch|network error/i.test(OFFLINE_MESSAGE))

// A file over the upload limit gets a sentence with the limit, not the upload library's "request file too large".
{
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-friendly-errors-'))
  process.env.DATABASE_URL = ''
  process.env.REQUIRE_DATABASE_URL = 'false'
  process.env.DEMO_ENABLED = 'false'
  process.env.MAX_UPLOAD_MB = '1'
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { buildApp } = await import('../src/server/app')
  const { config } = await import('../src/server/config')
  syncSchema()
  await seedReference()
  const app = await buildApp()
  try {
    const login = await app.inject({
      method: 'POST', url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native' },
      payload: { email: config.accounts.ownerEmail, password: config.accounts.ownerPassword },
    })
    assert.equal(login.statusCode, 200, login.body)
    const boundary = 'swkboundary'
    const big = Buffer.alloc(1024 * 1024 + 2048, 0x41)
    const payload = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="big.txt"\r\nContent-Type: text/plain\r\n\r\n`),
      big,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    const headers = { authorization: `Bearer ${login.json().token}`, 'x-swk-client': 'native', 'content-type': `multipart/form-data; boundary=${boundary}` }
    const phone = await app.inject({ method: 'POST', url: '/api/v1/attachments', payload, headers })
    assert.equal(phone.statusCode, 413, phone.body)
    assert.equal(phone.json().error, 'This file is too large. The limit is 1 MB per file.')
    const web = await app.inject({ method: 'POST', url: '/api/files', payload, headers })
    assert.ok(web.statusCode >= 400 && /1 MB limit/.test(web.json().error), web.body)
  } finally {
    await app.close()
  }
}

console.log('Friendly validation messages: passed')
