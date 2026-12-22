import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

// Run against an isolated temporary SQLite database
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-crm-vault-test-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.SWK_CRM_VAULT_KEY = process.env.SWK_CRM_VAULT_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

function buildSyntheticEncryptedSeed(destPath: string, keyHex: string) {
  const properties = Array.from({ length: 12 }, (_, idx) => ({
    external_deal_id: `SYN-VAULT-${String(idx + 1).padStart(4, '0')}`,
    source_dataset: idx < 8 ? 'cluster_1920' : 'territory_nov2026',
    source_sheet: 'SyntheticTest',
    suggested_agent: idx < 6 ? 'Saifullah' : 'Fareed',
    agent_cluster_territory: 'Dubai Marina',
    agent_deal_rank: idx + 1,
    deal_division: idx % 2 === 0 ? 'Leasing' : 'Secondary',
    dubai_area_community: 'Dubai Marina',
    building_or_project: `Marina Test Tower ${idx + 1}`,
    exact_unit_door_no: `Unit ${100 + idx}`,
    target_deal_value_aed: 1_500_000 + idx * 50_000,
    est_agency_commission_aed: 30_000 + idx * 1_000,
    owner_name: `Synthetic Owner ${idx + 1}`,
    direct_mobile: idx < 8 ? `+97150770${String(1000 + idx)}` : null,
    email_address: `owner${idx + 1}@example.invalid`,
    closing_strategy_playbook: 'Synthetic test playbook',
  }))
  const routes = Array.from({ length: 3 }, (_, idx) => ({
    route_date: `2026-11-${String(10 + idx).padStart(2, '0')}`,
    cluster_id: `CL-${idx + 1}`,
    territory_captain: idx === 0 ? 'Saifullah' : 'Fareed',
    assigned_corridor: 'Marina Promenade',
    total_cluster_units: 40,
  }))
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify({ properties, routes }), 'utf8'))
  const key = Buffer.from(keyHex, 'hex')
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([cipher.update(gz), cipher.final()])
  const tag = cipher.getAuthTag()
  fs.writeFileSync(destPath, Buffer.concat([iv, tag, ct]))
}

async function run() {
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { loadUser } = await import('../src/server/auth')
  const { q } = await import('../src/server/db')
  const {
    loadEncryptedVaultSeedIfConfigured,
    getVaultSummary,
    listVaultPropertiesForLeadership,
    assignVaultProperties,
    listAgentAssignedProperties,
    initiateMaskedBridgeCall,
  } = await import('../src/server/domain/crm-vault')

  try {
  syncSchema()
  await seedReference()
  ;(await import('../src/server/settings')).setSettings({ marketing_call_hours: '00:00-24:00' }) // this suite runs at any hour; the hours have their own suite

  const userByEmail = (email: string) => {
    const row = q.get<{ id: number }>(`SELECT id FROM users WHERE lower(email) = ?`, email.toLowerCase())
    assert.ok(row, `Expected user ${email}`)
    const u = loadUser(row.id)
    assert.ok(u, `Expected loadUser(${email})`)
    return u
  }

  const shabib = userByEmail('shabib@swk.properties')
  const admin = userByEmail('admin@swk.properties')
  const haseeb = userByEmail('haseeb@swk.properties')
  const saifullah = userByEmail('saifullah@swk.properties')
  const fareed = userByEmail('fareed@swk.rent')
  const sanketh = userByEmail('sanketh@swk.rent')

  // 1. Load self-contained synthetic encrypted seed bundle
  const seedFile = path.join(tmpDir, 'synthetic-crm-vault.enc.bin')
  buildSyntheticEncryptedSeed(seedFile, process.env.SWK_CRM_VAULT_KEY!)
  const seeded = loadEncryptedVaultSeedIfConfigured(seedFile)
  assert.equal(seeded.loaded, true, 'Encrypted CRM Vault seed should load')
  assert.equal(seeded.properties, 12, `Expected 12 synthetic properties, got ${seeded.properties}`)
  assert.equal(seeded.routes, 3, `Expected 3 synthetic route tracker rows, got ${seeded.routes}`)

  // 2. Verify Leadership (Admin, Shabib, Haseeb) CAN access summary & unmasked phone numbers
  for (const leader of [shabib, admin, haseeb]) {
    const sum = getVaultSummary(leader)
    assert.equal(sum.totals.total_properties, 12)
    assert.equal(sum.totals.with_direct_phone, 8)
    assert.equal(sum.route_tracker_count, 3)
  }

  const page1 = listVaultPropertiesForLeadership(shabib, { dataset: 'cluster_1920', suggested_agent: 'Saifullah', pageSize: 5 })
  assert.equal(page1.total, 6)
  const firstProp = page1.rows[0]
  assert.ok(firstProp.direct_mobile && firstProp.direct_mobile.includes('+971'), 'Leadership must see unmasked direct_mobile')
  const rawPhoneDigits = firstProp.direct_mobile.replace(/\D+/g, '')

  // 3. Verify Agents (Saifullah, Fareed, Sanketh) CANNOT access Leadership Vault endpoints
  for (const agent of [saifullah, fareed, sanketh]) {
    assert.throws(() => getVaultSummary(agent), /restricted/i, `${agent.name} must be blocked from vault summary`)
    assert.throws(() => listVaultPropertiesForLeadership(agent, {}), /restricted/i, `${agent.name} must be blocked from vault list`)
    assert.throws(() => assignVaultProperties(agent, { property_ids: [firstProp.id], agent_user_id: agent.id }), /only owner shabib/i)
  }

  // 4. Leadership dispatches 2 properties to Saifullah with strict visibility policy (owner name & commission hidden)
  const assignRes = assignVaultProperties(haseeb, {
    property_ids: [page1.rows[0].id, page1.rows[1].id],
    agent_user_id: saifullah.id,
    visible_fields: {
      show_owner_name: false,
      show_exact_unit: true,
      show_deal_value: true,
      show_commission: false,
      show_playbook: true,
      allow_masked_call: true,
      allow_masked_whatsapp: true,
    },
  })
  assert.equal(assignRes.assigned, 2)

  // 5. Saifullah sees ONLY those 2 deals, ONLY allowed fields, and ZERO raw phone digits in JSON
  const saifView = listAgentAssignedProperties(saifullah, {})
  assert.equal(saifView.total, 2)
  const serialized = JSON.stringify(saifView)
  assert.ok(!serialized.includes(firstProp.direct_mobile), 'Raw phone string must NEVER appear in agent payload')
  assert.ok(!serialized.includes(rawPhoneDigits), 'Raw phone digits must NEVER appear in agent payload')
  assert.ok(!serialized.includes(firstProp.owner_name), 'Hidden owner name must NEVER appear in agent payload')
  assert.equal(saifView.rows[0].owner_name, 'Protected Owner')
  assert.equal(saifView.rows[0].est_agency_commission_aed, null)
  assert.ok(saifView.rows[0].phone_masked.startsWith('MASKED ••••'), 'Agent must only see MASKED phone shield')

  // Fareed sees 0 deals (strict isolation between agents)
  const fareedView = listAgentAssignedProperties(fareed, {})
  assert.equal(fareedView.total, 0)

  // 6. Masked Bridge Call fails closed when bridge not configured (never leaks phone number!)
  await assert.rejects(
    () => initiateMaskedBridgeCall(saifullah, firstProp.id, 'https://os.swk.properties'),
    (err: any) => err?.status === 409 && !String(err?.message || '').includes(rawPhoneDigits),
  )

  console.log('ALL CRM VAULT SECURITY & HARD-MASKING TESTS PASSED (12 synthetic properties + 3 routes verified)!')
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

run().catch(err => {
  console.error(err)
  process.exit(1)
})
