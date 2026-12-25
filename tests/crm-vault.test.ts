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
    clearVaultNumbers,
    cleanVaultNumbersInBackups,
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
  const shahid = userByEmail('shahid@swk.rent')

  // 1. Load self-contained synthetic encrypted seed bundle
  const seedFile = path.join(tmpDir, 'synthetic-crm-vault.enc.bin')
  buildSyntheticEncryptedSeed(seedFile, process.env.SWK_CRM_VAULT_KEY!)
  const seeded = loadEncryptedVaultSeedIfConfigured(seedFile)
  assert.equal(seeded.loaded, true, 'Encrypted CRM Vault seed should load')
  assert.equal(seeded.properties, 12, `Expected 12 synthetic properties, got ${seeded.properties}`)
  assert.equal(seeded.routes, 3, `Expected 3 synthetic route tracker rows, got ${seeded.routes}`)

  // 2. Leadership (Admin, Shabib, Haseeb) opens the vault; no phone number from the file is kept
  for (const leader of [shabib, admin, haseeb]) {
    const sum = getVaultSummary(leader)
    assert.equal(sum.totals.total_properties, 12)
    assert.equal(sum.route_tracker_count, 3)
  }

  const page1 = listVaultPropertiesForLeadership(shabib, { dataset: 'cluster_1920', suggested_agent: 'Saifullah', pageSize: 5 })
  assert.equal(page1.total, 6)
  const firstProp = page1.rows[0]
  assert.ok(firstProp.owner_name, 'The owner name stays')
  assert.ok(!/97150770/.test(JSON.stringify(q.all(`SELECT * FROM crm_vault_properties`))), 'No number from the file is stored')
  assert.equal(q.val(`SELECT COUNT(*) FROM crm_vault_properties WHERE direct_mobile_enc IS NOT NULL OR direct_mobile_hash IS NOT NULL OR secondary_phone_enc IS NOT NULL`), 0)
  // Numbers left from before (or from an old backup) go at the next start, also when written inside a text
  q.run(`UPDATE crm_vault_properties SET direct_mobile_enc = 'x', direct_mobile_masked = 'MASKED 1000', direct_mobile_hash = 'h', secondary_phone_enc = 'y', secondary_phone_masked = 'z', closing_strategy_playbook = 'Call +971 50 770 1000 or 0507701001 about permit 7119571234', extra_json = '{"contact":"971507701002","doors_held":3}' WHERE id = ?`, firstProp.id)
  assert.equal(clearVaultNumbers(), 1)
  const cleared = q.get<any>(`SELECT * FROM crm_vault_properties WHERE id = ?`, firstProp.id)
  assert.ok(!cleared.direct_mobile_enc && !cleared.direct_mobile_masked && !cleared.direct_mobile_hash && !cleared.secondary_phone_enc && !cleared.secondary_phone_masked)
  assert.equal(cleared.closing_strategy_playbook, 'Call (number removed) or (number removed) about permit 7119571234')
  assert.deepEqual(JSON.parse(cleared.extra_json), { contact: '(number removed)', doors_held: 3 })
  assert.equal(clearVaultNumbers(), 0)

  // The numbers also go out of the backups on the server, SQLite copies and PostgreSQL snapshots; the rest of a backup stays
  const { dirs } = await import('../src/server/config')
  const { default: Database } = await import('better-sqlite3')
  const zlib = await import('node:zlib')
  const oldDb = path.join(dirs.backups, 'swk-daily-old.db'), oldGz = path.join(dirs.backups, 'swk-daily-old.json.gz'), before = new Date('2026-11-01T00:00:00Z')
  fs.mkdirSync(dirs.backups, { recursive: true })
  const d = new Database(oldDb)
  d.exec(`CREATE TABLE crm_vault_properties(id INTEGER PRIMARY KEY, owner_name TEXT, direct_mobile_enc TEXT, direct_mobile_masked TEXT, direct_mobile_hash TEXT, secondary_phone_enc TEXT, secondary_phone_masked TEXT, closing_strategy_playbook TEXT, extra_json TEXT);
    CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT); INSERT INTO users(name) VALUES ('Kept');
    INSERT INTO crm_vault_properties VALUES (1, 'Owner Kept', 'SECRETNUMBER', 'x', 'y', NULL, NULL, 'Call 0507701001', NULL)`)
  d.close()
  fs.writeFileSync(oldGz, zlib.gzipSync(`${JSON.stringify({ t: 'crm_vault_properties', r: { id: 1, owner_name: 'Owner Kept', direct_mobile_enc: 'SECRETNUMBER', closing_strategy_playbook: 'Call 0507701001', extra_json: null } })}\n${JSON.stringify({ t: 'users', r: { id: 1, name: 'Kept', phone: '0507701001' } })}\n`))
  for (const f of [oldDb, oldGz]) fs.utimesSync(f, before, before)
  assert.equal(await cleanVaultNumbersInBackups(), 2)
  assert.equal(await cleanVaultNumbersInBackups(), 0, 'One clean-up is enough: later backups are made without numbers')
  assert.ok(!/SECRETNUMBER|0507701001/.test(fs.readFileSync(oldDb, 'latin1')), 'Nothing readable is left in the file')
  const od = new Database(oldDb, { readonly: true })
  assert.deepEqual(od.prepare('SELECT owner_name, direct_mobile_enc, closing_strategy_playbook FROM crm_vault_properties').get(), { owner_name: 'Owner Kept', direct_mobile_enc: null, closing_strategy_playbook: 'Call (number removed)' })
  assert.equal((od.prepare('SELECT name FROM users').get() as any).name, 'Kept')
  od.close()
  const lines = zlib.gunzipSync(fs.readFileSync(oldGz)).toString().trim().split('\n').map(l => JSON.parse(l))
  assert.deepEqual(lines[0].r, { id: 1, owner_name: 'Owner Kept', direct_mobile_enc: null, closing_strategy_playbook: 'Call (number removed)', extra_json: null })
  assert.equal(lines[1].r.phone, '0507701001', 'Only the vault is changed')
  assert.equal(fs.statSync(oldDb).mtimeMs, before.getTime(), 'The age of a backup stays, so the oldest still goes first')

  // Calling booklets hold client numbers: stored ones go with their files, new ones are refused
  const { addDoc, deleteCallingBooklets } = await import('../src/server/domain/handover')
  fs.writeFileSync(path.join(dirs.uploads, 'booklet.pdf'), '%PDF-old')
  q.run(`INSERT INTO custody_documents(name, title, kind, contains_contacts, mime, size, stored_name, page_names, stage, created_at, updated_at, bundle_offset, sha256) VALUES ('01_Fareed_Ejari_Calling_Booklet.pdf','Calling Booklet – Fareed','Calling Booklet',1,'application/pdf',8,'booklet.pdf','[]','Admin Custody','2026-11-01','2026-11-01',0,'x')`)
  assert.equal(await deleteCallingBooklets(), 1)
  assert.ok(!fs.existsSync(path.join(dirs.uploads, 'booklet.pdf')))
  assert.equal(q.val(`SELECT COUNT(*) FROM custody_documents`), 0)
  fs.writeFileSync(path.join(dirs.uploads, 'new.pdf'), '%PDF-new')
  await assert.rejects(addDoc(admin, { name: '01_Fareed_Ejari_60D_Calling_Booklet.pdf', stored: 'new.pdf', mime: 'application/pdf' }, {}), /no longer keeps/)
  assert.ok(!fs.existsSync(path.join(dirs.uploads, 'new.pdf')))

  // 3. Verify Agents (Saifullah, Fareed, Shahid) CANNOT access Leadership Vault endpoints
  for (const agent of [saifullah, fareed, shahid]) {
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
  assert.ok(!serialized.includes(firstProp.owner_name), 'Hidden owner name must NEVER appear in agent payload')
  assert.equal(saifView.rows[0].owner_name, 'Protected Owner')
  assert.equal(saifView.rows[0].est_agency_commission_aed, null)
  assert.equal(saifView.rows[0].can_call_masked, false, 'No number, so no call button')

  // Fareed sees 0 deals (strict isolation between agents)
  const fareedView = listAgentAssignedProperties(fareed, {})
  assert.equal(fareedView.total, 0)

  // 6. A call to an owner says that the vault has no number
  await assert.rejects(
    () => initiateMaskedBridgeCall(saifullah, firstProp.id, 'https://os.swk.properties'),
    (err: any) => /No phone number/.test(String(err?.message || '')),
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
