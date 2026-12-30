import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-v4-restructure-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.APP_SECRET = 'test-swk-v4-restructure-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function run() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
  const { hashPassword, signRoleGrant } = await import('../src/server/auth')
  const { SWK_OS_TEAM_PROFILES, SWK_WEBSITE_TEAM_PROFILES } = await import('../src/server/team-profiles')
  const { buildApp } = await import('../src/server/app')

  syncSchema()
  await seedReference()
  syncSwkStaffRoster()

  const pw = 'SwkV4Test#2026!'
  const setPw = (email: string) => {
    const id = q.val<number>(`SELECT id FROM users WHERE lower(email) = ? AND deleted_at IS NULL`, email.toLowerCase())
    if (id) q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), id)
    return id
  }
  const ownerId = setPw('shabib@swk.properties')
  const adminId = setPw('admin@swk.properties')
  const haseebId = setPw('haseeb@swk.properties')
  const saifullahId = setPw('saifullah@swk.properties')
  // Create a synthetic Office Admin role test fixture (Meenakshi account has been permanently deleted)
  const officeAdminRoleId = q.val<number>(`SELECT id FROM roles WHERE name = 'Office Admin'`)!
  const dxbBranchId = q.val<number>(`SELECT id FROM branches WHERE code = 'DXB'`) ?? 1
  const nowStr = new Date().toISOString()
  const officeAdminId = q.insert(
    `INSERT INTO users (name, email, password_hash, role_id, branch_id, active, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,1,0,?,?)`,
    'Office Admin Fixture',
    'office-admin-test@swk.properties',
    hashPassword(pw),
    officeAdminRoleId,
    dxbBranchId,
    nowStr,
    nowStr,
  )
  q.run(`UPDATE users SET role_grant_sig = ? WHERE id = ?`, signRoleGrant(officeAdminId, 'office-admin-test@swk.properties', 'Office Admin'), officeAdminId)
  assert.ok(ownerId && adminId && haseebId && officeAdminId && saifullahId)

  const app = await buildApp()
  let ipSeq = 10
  const login = async (email: string) => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: `127.0.50.${ipSeq++}`,
      headers: { 'content-type': 'application/json', 'x-swk-client': 'web' },
      payload: { email, password: pw },
    })
    assert.equal(r.statusCode, 200, `Login failed for ${email}: ${r.body}`)
    return 'swk_sid=' + r.cookies.find((c: any) => c.name === 'swk_sid')!.value
  }
  const hdr = (cookie: string) => ({ cookie, 'x-swk-client': 'web', 'content-type': 'application/json' })

  try {
    // 1. Staff roster: people who left are closed on every start, also in a database where they still work
    const staffRole = q.val<number>(`SELECT id FROM roles WHERE name = 'Staff (Attendance & General)'`)!
    for (const [email, name, empNo] of [['umar@swk.rent', 'Umar', 'EMP-UMAR'], ['sanketh@swk.rent', 'Sanket Katariya', 'EMP-SANKETH']]) {
      const uid = q.insert(`INSERT INTO users (name, email, password_hash, role_id, branch_id, active, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,1,0,?,?)`, name, email, hashPassword(pw), staffRole, dxbBranchId, nowStr, nowStr)
      const empId = q.insert(`INSERT INTO employees (emp_no, name, email, user_id, status, created_at, updated_at) VALUES (?,?,?,?,'Active',?,?)`, empNo, name, email, uid, nowStr, nowStr)
      q.insert(`INSERT INTO agents (agent_no, name, employee_id, dld_broker_id, status, created_at, updated_at) VALUES (?,?,?,?,'Active',?,?)`, `T-${empNo}`, name, empId, `T-${empNo}`, nowStr, nowStr)
      q.insert(`INSERT INTO leads (company, owner_id, created_at, updated_at) VALUES (?,?,?,?)`, `Client of ${name}`, uid, nowStr, nowStr)
      await login(email)
    }
    syncSwkStaffRoster()
    for (const removedPrefix of ['samarth@%', 'meenakshi@%', 'hamza@%', 'areeba@%', 'umar@%', 'sanketh@%', '%chahrazed%', '%issaadi%']) {
      const removedUser = q.get(`SELECT id FROM users WHERE lower(email) LIKE ? AND deleted_at IS NULL`, removedPrefix)
      assert.equal(removedUser, undefined, `${removedPrefix} user must not exist in OS`)
    }
    assert.equal(q.val(`SELECT COUNT(*) FROM employees WHERE emp_no IN ('EMP-SAMARTH', 'EMP-MEENAKSHI', 'EMP-HAMZA', 'EMP-AREEBA', 'EMP-UMAR', 'EMP-SANKETH') AND deleted_at IS NULL`), 0, 'people who left have no open employee file')
    assert.equal(q.val(`SELECT COUNT(*) FROM agents WHERE agent_no IN ('T-EMP-UMAR', 'T-EMP-SANKETH') AND deleted_at IS NULL`), 0, 'nor an agent record')
    assert.equal(q.val(`SELECT COUNT(*) FROM sessions WHERE user_id IN (SELECT id FROM users WHERE lower(email) IN ('umar@swk.rent', 'sanketh@swk.rent'))`), 0, 'they are signed out')
    assert.equal(q.val(`SELECT COUNT(*) FROM leads WHERE company IN ('Client of Umar', 'Client of Sanket Katariya') AND deleted_at IS NULL`), 2, 'their clients stay')
    assert.deepEqual(
      q.all<{ name: string }>(`SELECT name FROM users WHERE deleted_at IS NULL AND party_id IS NULL AND id <> ? ORDER BY name`, officeAdminId).map(u => u.name),
      ['Asif Khan', 'Fareed', 'Mohammad Haseeb', 'Mohammed Islam (Rex)', 'Rahaba Azeez', 'SWK Admin', 'Saifullah', 'Shabib Siraj', 'Shahid', 'Talha Shabbir'],
    )
    assert.deepEqual(SWK_WEBSITE_TEAM_PROFILES.map(p => p.slug).sort(), ['asif-khan', 'fareed-choudhary', 'issaadi-chahrazed', 'mohammad-haseeb', 'mohammed-islam-rex', 'mohd-shahid-khan', 'saifullah', 'talha-shabbir'], 'the same people as the live website')
    assert.ok(!SWK_OS_TEAM_PROFILES.some(p => p.slug === 'issaadi-chahrazed'), 'on the website, not in the OS')

    const cOwner = await login('shabib@swk.properties')
    const cAdmin = await login('admin@swk.properties')
    const cHaseeb = await login('haseeb@swk.properties')
    const cMeenakshi = await login('office-admin-test@swk.properties')
    const cAgent = await login('saifullah@swk.properties')

    // 2. Reception QR access: Manager Haseeb allowed (200); Office Admin & regular agent blocked (403)
    const qrHaseeb = await app.inject({ method: 'GET', url: '/api/swk-ops/reception-token', headers: hdr(cHaseeb) })
    assert.equal(qrHaseeb.statusCode, 200, `Manager Haseeb must generate Reception QR: ${qrHaseeb.body}`)
    assert.ok(qrHaseeb.json().token, 'Reception QR token returned to Manager Haseeb')
    const qrMeenakshi = await app.inject({ method: 'GET', url: '/api/swk-ops/reception-token', headers: hdr(cMeenakshi) })
    assert.equal(qrMeenakshi.statusCode, 403, 'Generic Office Admin cannot generate Reception QR')
    const qrAgent = await app.inject({ method: 'GET', url: '/api/swk-ops/reception-token', headers: hdr(cAgent) })
    assert.equal(qrAgent.statusCode, 403, 'Regular agent cannot generate Reception QR')
    const ctrlMeenakshi = await app.inject({ method: 'GET', url: '/api/swk-ops/attendance-control', headers: hdr(cMeenakshi) })
    assert.equal(ctrlMeenakshi.statusCode, 403, 'Office Admin cannot access elevated attendance-control device approvals')

    // 3. Shabib's Corner & Privacy Fast Track: STRICT Owner-only isolation
    for (const [who, ck] of [['Admin', cAdmin], ['Haseeb', cHaseeb], ['Meenakshi', cMeenakshi], ['Agent', cAgent]] as const) {
      const r1 = await app.inject({ method: 'GET', url: '/api/owner-corner/overview', headers: hdr(ck) })
      assert.equal(r1.statusCode, 403, `${who} must be 403 blocked from Shabib's Corner`)
      const r2 = await app.inject({ method: 'POST', url: '/api/privacy-fast-track/jobs', headers: hdr(ck), payload: { client_name: 'X', property_label: 'Y' } })
      assert.equal(r2.statusCode, 403, `${who} must be 403 blocked from Privacy Fast Track`)
    }
    const ftCreate = await app.inject({
      method: 'POST',
      url: '/api/privacy-fast-track/jobs',
      headers: hdr(cOwner),
      payload: { client_name: 'VIP Cash Investor', property_label: 'Marina Gate 2 · 3201', community: 'Dubai Marina', deal_value_aed: 3200000, expected_cash_aed: 64000, urgency: 'CASH_IMMEDIATE', stage_12: '06_form_f' },
    })
    assert.equal(ftCreate.statusCode, 201, ftCreate.body)
    const ftJob = ftCreate.json()
    assert.ok(String(ftJob.ref_code).startsWith('FT-'))

    const ftInvCreate = await app.inject({
      method: 'POST',
      url: '/api/privacy-fast-track/invoices',
      headers: hdr(cOwner),
      payload: { job_id: ftJob.id, client_name: 'VIP Cash Investor', description: 'Private Advisory Fee', subtotal_aed: 50000, vat_rate: 5 },
    })
    assert.equal(ftInvCreate.statusCode, 201, ftInvCreate.body)
    assert.equal(ftInvCreate.json().total_aed, 52500)

    const ownerOv = await app.inject({ method: 'GET', url: '/api/owner-corner/overview', headers: hdr(cOwner) })
    assert.equal(ownerOv.statusCode, 200)
    assert.equal(ownerOv.json().fast_track.jobs.length, 1)
    assert.equal(ownerOv.json().consolidated_ledger.fast_track_total_aed, 52500)

    // 4. Master Log (CORE) 20 Registries + Office Admin Approval Gate
    const mlSummary = await app.inject({ method: 'GET', url: '/api/core-masters/summary', headers: hdr(cMeenakshi) })
    assert.equal(mlSummary.statusCode, 200)
    assert.equal(mlSummary.json().items.length, 20, 'CORE Master Log must expose all 20 registries')
    assert.equal(mlSummary.json().requires_owner_approval, true)
    assert.ok(String(mlSummary.json().head_office.address).includes('Al Saqr'), 'Head office must be Al Saqr Building SZR')

    // Meenakshi blocked from direct create on communities
    const directMut = await app.inject({
      method: 'POST',
      url: '/api/e/communities',
      headers: hdr(cMeenakshi),
      payload: { code: 'TESTDIRECT', name: 'Should Fail', emirate: 'Dubai', area: 'Dubai' },
    })
    assert.equal(directMut.statusCode, 403, 'Office Admin must NOT directly edit Master Log')

    // Meenakshi submits proposal -> Owner Shabib approves -> record commits!
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/core-masters/change-requests',
      headers: hdr(cMeenakshi),
      payload: { entity: 'communities', action: 'create', payload: { code: 'TILALTEST', name: 'Tilal Al Ghaf Test Phase', emirate: 'Dubai', area: 'Dubai', avg_price_sqft: 2150 }, reason: 'New luxury villa launch' },
    })
    assert.equal(propRes.statusCode, 201, propRes.body)
    const reqId = propRes.json().id

    // Admin cannot approve Master Log requests (Owner only)
    const badDecide = await app.inject({ method: 'POST', url: `/api/core-masters/change-requests/${reqId}/decide`, headers: hdr(cAdmin), payload: { decision: 'approve' } })
    assert.equal(badDecide.statusCode, 403)

    const goodDecide = await app.inject({ method: 'POST', url: `/api/core-masters/change-requests/${reqId}/decide`, headers: hdr(cOwner), payload: { decision: 'approve', note: 'Approved' } })
    assert.equal(goodDecide.statusCode, 200, goodDecide.body)
    assert.ok(q.val(`SELECT id FROM communities WHERE code = 'TILALTEST' AND deleted_at IS NULL`), 'Approved Master Log request must commit to DB')

    // 5. 12-Stage Pipeline + Command Center + Client Vault + Mortgage Desk + AI Case Studies
    const p12 = await app.inject({ method: 'GET', url: '/api/pipeline/12-stage', headers: hdr(cOwner) })
    assert.equal(p12.statusCode, 200)
    assert.equal(p12.json().stages.length, 12, 'Pipeline must have 12 stages')

    const cc = await app.inject({ method: 'GET', url: '/api/command-center/overview', headers: hdr(cOwner) })
    assert.equal(cc.statusCode, 200, cc.body)
    assert.ok(cc.json().attendance.total >= 9, `only ${cc.json().attendance.total} staff`)

    const partyRes = await app.inject({ method: 'POST', url: '/api/e/parties', headers: hdr(cOwner), payload: { name: 'Vault Test Client', is_customer: true } })
    assert.equal(partyRes.statusCode, 201)
    const partyId = partyRes.json().id
    const vDet = await app.inject({ method: 'GET', url: `/api/client-vault/${partyId}`, headers: hdr(cOwner) })
    assert.equal(vDet.statusCode, 200)
    assert.equal(vDet.json().checklist.length, 13, 'Client Document Vault must enforce all 13 core documents')
    const vUpd = await app.inject({ method: 'POST', url: `/api/client-vault/${partyId}/item`, headers: hdr(cOwner), payload: { doc_key: 'passport', status: 'Verified', file_name: 'passport.pdf' } })
    assert.equal(vUpd.statusCode, 200)
    assert.equal(vUpd.json().status, 'Verified')

    const mBook = await app.inject({
      method: 'POST',
      url: '/api/mortgage-desk/events',
      headers: hdr(cOwner),
      payload: { client_name: 'Vault Test Client', bank_name: 'Emirates NBD', event_type: 'Valuation Booking', due_date: '2026-12-01', loan_amount_aed: 1600000 },
    })
    assert.equal(mBook.statusCode, 201)

    const csList = await app.inject({ method: 'GET', url: '/api/ai-case-studies', headers: hdr(cOwner) })
    assert.equal(csList.statusCode, 200)
    assert.ok(csList.json().rows.length >= 10, 'AI Case-Study Lab must pre-seed >= 10 UAE scenarios')
    const csMatch = await app.inject({ method: 'POST', url: '/api/ai-case-studies/query', headers: hdr(cOwner), payload: { scenario: 'bank valuation shortfall gap Creek Harbour' } })
    assert.equal(csMatch.statusCode, 200)
    assert.ok(csMatch.json().matches.length >= 1)

    // 6. Website Studio & Public CMS: any other number typed by staff becomes the company's
    const otherNumber = await app.inject({
      method: 'PUT',
      url: '/api/website/site-updates',
      headers: hdr(cOwner),
      payload: { announcement: 'Call Shabib Siraj on 050 123 4567' },
    })
    assert.equal(otherNumber.statusCode, 200, otherNumber.body)
    const cmsText = (await app.inject({ method: 'GET', url: '/api/public/website/cms' })).body
    assert.ok(cmsText.includes('Call Shabib Siraj on +971 55 155 4680') && !cmsText.includes('050 123 4567'), 'the website shows the one number')

    const cleanUpdate = await app.inject({
      method: 'PUT',
      url: '/api/website/site-updates',
      headers: hdr(cOwner),
      payload: { announcement: 'Direct Dubai Off-Plan Access · RERA ORN 51517 · 0% Buyer Fee' },
    })
    assert.equal(cleanUpdate.statusCode, 200, cleanUpdate.body)

    const pubCms = await app.inject({ method: 'GET', url: '/api/public/website/cms' })
    assert.equal(pubCms.statusCode, 200)
    assert.doesNotMatch(pubCms.body, /447704|7704 ?302/, 'no personal number of staff on the website')

    // 7. Universal Empty / Custom Dropdown Editing & Empty-Search Quick-Create
    const customLead = await app.inject({
      method: 'POST',
      url: '/api/e/leads',
      headers: hdr(cOwner),
      payload: {
        company: 'Custom Dropdown Client LLC',
        department_division: 'Private Ultra-Prime Desk',
        source: 'Monaco Yacht Show VIP Intro',
        status: 'VIP Fast Evaluation',
      },
    })
    assert.equal(customLead.statusCode, 201, `Custom select values on leads must succeed: ${customLead.body}`)
    assert.equal(customLead.json().source, 'Monaco Yacht Show VIP Intro')
    assert.equal(customLead.json().department_division, 'Private Ultra-Prime Desk')

    // Clearing optional select to empty succeeds
    const clearedLead = await app.inject({
      method: 'PUT',
      url: `/api/e/leads/${customLead.json().id}`,
      headers: hdr(cOwner),
      payload: { source: null, version: customLead.json().version, _audit_reason: 'Test empty select' },
    })
    assert.equal(clearedLead.statusCode, 200, clearedLead.body)
    assert.equal(clearedLead.json().source, null)

    // Strict ledger/system selects remain protected
    const badAcc = await app.inject({
      method: 'POST',
      url: '/api/e/accounts',
      headers: hdr(cOwner),
      payload: { code: '9999', name: 'Invalid Ledger Type Test', type: 'BogusType', subtype: 'Other' },
    })
    assert.equal(badAcc.statusCode, 400, 'Strict accounting enum accounts.type must still reject invalid values')

    // Quick-create from empty search on RefSelect (parties, communities, developers)
    const qcParty = await app.inject({
      method: 'POST',
      url: '/api/e/parties/quick-create',
      headers: hdr(cOwner),
      payload: { label: 'Empty Search Quick Client LLC', filter: { is_customer: 1 } },
    })
    assert.equal(qcParty.statusCode, 201, qcParty.body)
    assert.equal(qcParty.json().created, true)
    assert.ok(qcParty.json().id > 0)

    // Deduplicates cleanly on repeated quick-create
    const qcPartyDup = await app.inject({
      method: 'POST',
      url: '/api/e/parties/quick-create',
      headers: hdr(cOwner),
      payload: { label: 'Empty Search Quick Client LLC', filter: { is_customer: 1 } },
    })
    assert.equal(qcPartyDup.statusCode, 200, qcPartyDup.body)
    assert.equal(qcPartyDup.json().id, qcParty.json().id)
    assert.equal(qcPartyDup.json().created, false)

    // Quick-create custom Community auto-generates unique code
    const qcComm = await app.inject({
      method: 'POST',
      url: '/api/e/communities/quick-create',
      headers: hdr(cOwner),
      payload: { label: 'Palm Jebel Ali Reserve' },
    })
    assert.equal(qcComm.statusCode, 201, qcComm.body)
    assert.ok(qcComm.json().id > 0)

    // Office Admin Meenakshi is STILL blocked from quick-creating on gated CORE Master entities
    const qcMeenBlock = await app.inject({
      method: 'POST',
      url: '/api/e/communities/quick-create',
      headers: hdr(cMeenakshi),
      payload: { label: 'Unauthorized Community' },
    })
    assert.equal(qcMeenBlock.statusCode, 403, 'Office Admin must NOT bypass Master Log approval via quick-create')

    // Blocked system entity refuses quick-create
    const qcUserBlock = await app.inject({
      method: 'POST',
      url: '/api/e/users/quick-create',
      headers: hdr(cOwner),
      payload: { label: 'Nope' },
    })
    assert.equal(qcUserBlock.statusCode, 400, 'users must refuse bare quick-create')

    // Executive OS v4 endpoints accept custom dropdown labels
    const customFt = await app.inject({
      method: 'POST',
      url: '/api/privacy-fast-track/jobs',
      headers: hdr(cOwner),
      payload: { client_name: 'Custom VIP', property_label: 'Bulgari Sky Villa', urgency: 'SAME_DAY_ESCROW', stage_12: 'Custom Closing Lane' },
    })
    assert.equal(customFt.statusCode, 201, customFt.body)
    assert.equal(customFt.json().urgency, 'SAME_DAY_ESCROW')

    // Live editable UAE Bank Rates persistence check
    const rateUpd = await app.inject({
      method: 'PUT',
      url: '/api/mortgage-desk/bank-rates',
      headers: hdr(cOwner),
      payload: {
        eibor_1m: '4.25%',
        eibor_3m: '4.18%',
        eibor_6m: '4.10%',
        banks: [
          { bank: 'Emirates NBD', type: 'Conventional / Islamic', fixed_2y: '3.79%', fixed_3y: '3.89%', fixed_5y: '4.19%', follow_on: '3M EIBOR + 1.45%', max_ltv_res: '80%', max_ltv_nonres: '60%', valuation_fee: 'AED 2,625 + VAT', sla_days: 6 },
        ],
      },
    })
    assert.equal(rateUpd.statusCode, 200, rateUpd.body)
    const rateCheck = await app.inject({ method: 'GET', url: '/api/mortgage-desk/overview', headers: hdr(cOwner) })
    assert.equal(rateCheck.statusCode, 200, rateCheck.body)
    assert.equal(rateCheck.json().bank_rates_meta.eibor_3m, '4.18%')
    assert.equal(rateCheck.json().uae_banks[0].fixed_3y, '3.89%')
    assert.equal(customFt.json().stage_12, 'Custom Closing Lane')

    console.log('ALL SWK OS v4 RESTRUCTURE E2E TESTS PASSED!')
  } finally {
    await app.close()
    try { mainDb.close() } catch { /* ignore */ }
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

run().catch(err => {
  console.error('EXECUTIVE OS RESTRUCTURE TEST FAILED:', err)
  process.exit(1)
})
