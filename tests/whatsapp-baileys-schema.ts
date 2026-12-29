import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-wa-schema-'))
process.env.APP_SECRET = 'test-wa-schema-secret-0123456789abcdef'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  assert.ok(pkg.dependencies.baileys, 'baileys dependency installed')

  const { syncSchema } = await import('../src/server/schema')
  const { tableExists, columnsOf } = await import('../src/server/db')
  const { SETTING_DEFAULTS } = await import('../src/server/settings')
  const { schemaSql } = await import('../src/server/integrations/supabase')

  syncSchema()
  assert.equal(tableExists('wa_baileys_sessions'), true, 'wa_baileys_sessions table exists')
  assert.equal(tableExists('wa_baileys_auth_keys'), true, 'wa_baileys_auth_keys table exists')

  const waCols = new Set(columnsOf('whatsapp_messages').map(c => c.name))
  for (const col of ['session_id', 'owner_user_id', 'crm_synced', 'transport']) {
    assert.ok(waCols.has(col), `whatsapp_messages missing ${col}`)
  }

  assert.equal(SETTING_DEFAULTS.wa_baileys_enabled, true)
  assert.equal(SETTING_DEFAULTS.wa_baileys_max_active, 8)
  assert.equal(SETTING_DEFAULTS.wa_baileys_sleep_idle_personal, false)
  assert.equal(SETTING_DEFAULTS.wa_baileys_allow_automations, true)
  assert.equal(SETTING_DEFAULTS.wa_brief_morning_enabled, true)
  assert.equal(SETTING_DEFAULTS.wa_brief_morning_time, '08:30')
  assert.equal(SETTING_DEFAULTS.wa_brief_night_enabled, true)
  assert.equal(SETTING_DEFAULTS.wa_brief_night_time, '20:30')
  assert.equal(SETTING_DEFAULTS.wa_brief_send_to_owner_self, true)
  assert.equal(SETTING_DEFAULTS.wa_brief_include_1030_attendance, true)

  const sbSql = schemaSql()
  assert.ok(!sbSql.includes('wa_baileys_auth_keys'), 'auth keys table must never be mirrored to Supabase')
  assert.ok(!sbSql.includes('value_enc'), 'encrypted columns must never be mirrored')

  console.log('whatsapp-baileys-schema OK')
}
main().catch(e => {
  console.error(e)
  process.exit(1)
})
