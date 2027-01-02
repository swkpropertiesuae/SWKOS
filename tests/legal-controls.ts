import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dataDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-legal-'))
process.env.DATA_DIR = dataDir
if (!process.env.DATABASE_URL) { process.env.DATABASE_URL = ''; process.env.REQUIRE_DATABASE_URL = 'false' }
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.OFFPLAN_LAUNCHES = 'false'
process.env.NODE_ENV = 'test'

const { ensureDirs, config } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { buildApp } = await import('../src/server/app')
const { setSettings } = await import('../src/server/settings')
const router = await import('../src/server/ai/omni-router')
const { einvoiceReadiness } = await import('../src/server/integrations/einvoice')

ensureDirs(); syncSchema(); await seedReference(); syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)
const app = await buildApp()

async function loginAs(email: string, password: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email, password } })
  assert.equal(res.statusCode, 200, `Login failed for ${email}: ${res.body}`)
  return { cookie: String(res.headers['set-cookie'] || '').split(';')[0], 'x-swk-client': 'web' }
}
const patch = (url: string, headers: Record<string, string>, body: unknown) =>
  app.inject({ method: 'PATCH', url, headers: { ...headers, 'content-type': 'application/json' }, payload: JSON.stringify(body) })

try {
  const now = new Date().toISOString()
  const addRoute = (label: string, provider: string, base: string, zr: number, priority: number) =>
    q.run(`INSERT INTO ai_provider_routes(label, provider_key, base_url, model_id, lanes_json, tier, priority, zero_retention, enabled, created_at, updated_at) VALUES (?,?,?,?,'["general"]','tier1',?,?,1,?,?)`, label, provider, base, 'm', priority, zr, now, now)
  addRoute('DeepSeek direct', 'deepseek', 'https://api.deepseek.com/v1', 1, 1)
  addRoute('DeepSeek via custom', 'custom', 'https://api.deepseek.com/v1', 1, 2)
  addRoute('OpenAI', 'openai', 'https://api.openai.com/v1', 1, 3)

  // ---- AI: DeepSeek is blocked by default and is never treated as zero-retention
  const routes = router.loadPoolRoutes({ includeLegacy: false })
  assert.equal(routes.find(r => r.label === 'DeepSeek direct')!.zero_retention, false, 'DeepSeek keeps data: personal details must be hidden')
  assert.equal(routes.find(r => r.label === 'DeepSeek via custom')!.zero_retention, false, 'a custom route to DeepSeek is treated the same')
  assert.equal(routes.find(r => r.label === 'OpenAI')!.zero_retention, true)
  const { candidates } = router.preflightOmniRequest({ messages: [{ role: 'user', content: 'hi' }], lane: 'general' } as any)
  assert.deepEqual(candidates.map(c => c.label), ['OpenAI'], 'blocked providers are never chosen')
  const dsId = routes.find(r => r.label === 'DeepSeek direct')!.id
  assert.throws(() => router.preflightOmniRequest({ messages: [{ role: 'user', content: 'hi' }], routeIdOverride: dsId } as any), /blocked by the Owner/)
  console.log('legal-controls [1/4] DeepSeek blocked and never zero-retention: OK')

  // ---- only the Owner can change the block list
  const ownerH = await loginAs(config.accounts.ownerEmail, config.accounts.ownerPassword)
  const adminH = await loginAs(config.accounts.adminSwkEmail, config.accounts.adminSwkPassword)
  assert.equal((await patch('/api/omni-ai/settings', adminH, { ai_blocked_providers: [] })).statusCode, 403, 'Admin cannot unblock DeepSeek')
  assert.equal((await patch('/api/omni-ai/settings', adminH, { ai_staff_rpm_limit: 12, ai_blocked_providers: ['deepseek'] })).statusCode, 200, 'Admin can save other settings with the list unchanged')
  const own = await patch('/api/omni-ai/settings', ownerH, { ai_blocked_providers: ['deepseek', 'openai', 'not-a-provider'] })
  assert.equal(own.statusCode, 200, own.body)
  assert.deepEqual(own.json().ai_blocked_providers, ['deepseek', 'openai'], 'unknown provider keys are dropped')
  assert.throws(() => router.preflightOmniRequest({ messages: [{ role: 'user', content: 'hi' }], lane: 'general' } as any), /All configured AI providers are blocked/)
  setSettings({ ai_blocked_providers: ['deepseek'] })
  console.log('legal-controls [2/4] Only the Owner changes the AI block list: OK')

  // ---- e-invoicing readiness and deadlines
  setSettings({ einv_revenue_over_50m: false })
  let r = einvoiceReadiness('2026-11-29')
  assert.equal(r.asp_deadline, '2027-03-31')
  assert.equal(r.go_live, '2027-07-01')
  assert.equal(r.days_to_asp_deadline, 122)
  assert.equal(r.level, 'info', 'more than 120 days before the appointment deadline: no Owner warning yet')
  assert.equal(einvoiceReadiness('2027-01-15').level, 'warn')
  assert.equal(einvoiceReadiness('2027-04-02').level, 'overdue', 'appointment deadline missed')
  setSettings({ einv_revenue_over_50m: true })
  r = einvoiceReadiness('2026-11-29')
  assert.equal(r.asp_deadline, '2026-10-30', 'large-business deadline extended to 30 Oct 2026')
  assert.equal(r.level, 'overdue')
  setSettings({ company_trn: '100123456700003', einv_asp_name: 'Example ASP LLC', einv_asp_appointed_on: '2026-10-20', einv_endpoint: 'https://asp.example.com/submit', einv_api_key: 'x', einv_enabled: true })
  r = einvoiceReadiness('2026-11-29')
  assert.deepEqual(r.steps.filter(s => !s.done).map(s => s.key), ['tested'], 'only the test submission is left')
  assert.equal(r.level, 'warn', 'go-live 1 Jan 2027 is within 90 days')
  console.log('legal-controls [3/4] E-invoicing readiness and deadlines: OK')

  // ---- Owner Home shows the alert only when it matters
  const home = (await app.inject({ method: 'GET', url: '/api/owner/home', headers: ownerH })).json()
  assert.equal(home.einvoicing?.level, 'overdue', 'large companies had to be live on 1 Jan 2027 and the test submission is still missing')
  setSettings({ einv_revenue_over_50m: false, einv_asp_appointed_on: '' })
  // Small company, today well before its deadline window: depends on the real date, so only check the shape.
  const home2 = (await app.inject({ method: 'GET', url: '/api/owner/home', headers: ownerH })).json()
  assert.ok(home2.einvoicing === null || ['warn', 'overdue'].includes(home2.einvoicing.level))
  console.log('legal-controls [4/4] Owner Home e-invoicing alert: OK')
  console.log('ALL LEGAL CONTROL TESTS PASSED')
} finally {
  await app.close()
}
process.exit(0)
