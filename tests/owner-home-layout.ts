import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dataDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-owner-home-'))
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

ensureDirs(); syncSchema(); await seedReference(); syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)
const app = await buildApp()

async function loginAs(email: string, password: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email, password } })
  assert.equal(res.statusCode, 200, `Login failed for ${email}: ${res.body}`)
  return { cookie: String(res.headers['set-cookie'] || '').split(';')[0], 'x-swk-client': 'web' }
}
const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, headers: Record<string, string>, payload?: unknown) =>
  app.inject({ method, url, headers: payload === undefined ? headers : { ...headers, 'content-type': 'application/json' }, payload: payload === undefined ? undefined : JSON.stringify(payload) })

try {
  const ownerH = await loginAs(config.accounts.ownerEmail, config.accounts.ownerPassword)
  const adminH = await loginAs(config.accounts.adminSwkEmail, config.accounts.adminSwkPassword)
  const managerH = await loginAs('haseeb@swk.properties', config.accounts.managerPassword)
  const staffH = await loginAs('talha@swk.properties', config.accounts.bdmPassword) // restricted staff account
  const now = new Date().toISOString()

  // ---- Owner Home: one list of everything waiting, only for the Owner
  q.run(`INSERT INTO recycle_bin_requests(bin_no, entity_key, record_id, record_label, reason, requested_by, requested_by_name, status, created_at, updated_at) VALUES ('BIN-1', 'leads', 1, 'Lead Ahmed', 'duplicate', 2, 'SWK Admin', 'Pending Owner Approval', ?, ?)`, now, now)
  q.run(`INSERT INTO approval_requests(entity, record_id, requested_by, requested_at, status, reason) VALUES ('admin_decision', 1, 2, ?, 'Pending', '[Budget] Portal spend — Increase Bayut budget')`, now)
  const home = await call('GET', '/api/owner/home', ownerH)
  assert.equal(home.statusCode, 200, home.body)
  const h = home.json()
  assert.equal(h.counts.total, 2)
  assert.deepEqual(h.decisions.map((d: any) => d.kind).sort(), ['admin_decision', 'delete'])
  assert.equal(h.decisions.find((d: any) => d.kind === 'admin_decision').title, '[Budget] Portal spend')
  assert.ok('staff_checked_in' in h.today && 'collected_month_aed' in h.today)
  assert.equal((await call('GET', '/api/owner/home', adminH)).statusCode, 403, 'Owner Home is for the Owner only')
  console.log('owner-home [1/5] Owner Home lists every waiting decision: OK')

  // ---- withdrawals: Manager first, then Owner; rejecting needs a reason
  const partyId = Number(q.insert(`INSERT INTO parties(name, version, created_at, updated_at) VALUES ('Test Buyer', 1, ?, ?)`, now, now))
  const propId = Number(q.insert(`INSERT INTO properties(title, version, created_at, updated_at) VALUES ('Test Unit', 1, ?, ?)`, now, now))
  const wid = Number(q.insert(`INSERT INTO deal_withdrawals(withdrawing_party, withdrawal_stage, refund_settlement_channel, original_payment_mode, withdrawal_no, department_division, property_id, client_id, agreed_terms_at_payment, situation_and_reason, status, amount_paid_by_client, refundable_amount_to_client, version, created_at, updated_at) VALUES ('Client / Buyer', 'EOI / Booking Form Stage', 'SWK Company Bank Account (AED/FX)', 'SWK Company Bank Account (AED/FX)', 'WD-T1', 'Secondary Projects', ?, ?, '10% deposit non-refundable', 'Buyer changed mind', 'Pending Manager Review', 1000000, 900000, 1, ?, ?)`, propId, partyId, now, now))
  const early = await call('POST', `/api/swk-ops/withdrawals/${wid}/owner-approve`, ownerH, { decision: 'approve' })
  assert.equal(early.statusCode, 400, 'Owner cannot skip the Manager review')
  assert.match(early.json().error, /Operations Manager must review/)
  q.run(`UPDATE deal_withdrawals SET status = 'Pending Owner (Shabib Siraj) Approval' WHERE id = ?`, wid)
  assert.equal((await call('GET', '/api/owner/home', ownerH)).json().counts.withdrawals, 1)
  assert.equal((await call('POST', `/api/swk-ops/withdrawals/${wid}/owner-approve`, ownerH, { decision: 'reject' })).statusCode, 400, 'rejecting needs a reason')
  const rej = await call('POST', `/api/swk-ops/withdrawals/${wid}/owner-approve`, ownerH, { decision: 'reject', notes: 'Outside the cancellation window' })
  assert.equal(rej.statusCode, 200, rej.body)
  assert.equal(q.get<any>(`SELECT status FROM deal_withdrawals WHERE id = ?`, wid).status, 'Rejected')
  console.log('owner-home [2/5] Withdrawal stage order and reject reason: OK')

  // ---- company sections
  const lay = await call('GET', '/api/layout', staffH)
  assert.equal(lay.statusCode, 200)
  assert.equal(lay.json().can_edit_layout, false)
  const body = { hidden_sections: ['ai_lab', 'admin'], hidden_items: ['/e/opportunities', '/owner'], renamed: { clients: 'Buyers & tenants' }, custom_sections: [{ key: 'custom_handover', label: 'Handover team', items: [{ label: 'Deal files', to: '/e/jobs' }] }] }
  assert.equal((await call('PUT', '/api/layout', staffH, body)).statusCode, 403, 'staff cannot change sections')
  assert.equal((await call('PUT', '/api/layout', managerH, body)).statusCode, 403, 'manager cannot change company sections')
  const saved = await call('PUT', '/api/layout', ownerH, body)
  assert.equal(saved.statusCode, 200, saved.body)
  assert.deepEqual(saved.json().layout.hidden_sections, ['ai_lab'], 'Settings section can never be hidden')
  assert.deepEqual(saved.json().layout.hidden_items, ['/e/opportunities'], 'Owner Home can never be hidden')
  assert.equal((await call('PUT', '/api/layout', ownerH, { custom_sections: [{ key: 'custom_x', label: 'X', items: [{ label: 'Evil', to: 'https://example.com' }] }] })).statusCode, 400, 'custom links stay inside SWK OS')
  assert.equal((await call('GET', '/api/layout', staffH)).json().layout.renamed.clients, 'Buyers & tenants', 'everyone gets the company layout')
  console.log('owner-home [3/5] Company sections: permissions, locked items, safe links: OK')

  // ---- custom lists
  const listBody = { name: 'Key handovers', section_key: 'sales', fields: [
    { key: 'unit', label: 'Unit', type: 'text', required: true },
    { key: 'keys', label: 'Keys handed', type: 'number' },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'status', label: 'Status', type: 'choice', options: ['Pending', 'Done'] },
  ] }
  assert.equal((await call('POST', '/api/lists', staffH, listBody)).statusCode, 403, 'staff cannot create lists')
  assert.equal((await call('POST', '/api/lists', managerH, listBody)).statusCode, 403, 'only the Owner defines lists')
  assert.equal((await call('POST', '/api/lists', ownerH, { ...listBody, fields: [{ key: 'a', label: 'A', type: 'choice', options: [] }] })).statusCode, 400, 'choice needs options')
  const created = await call('POST', '/api/lists', ownerH, listBody)
  assert.equal(created.statusCode, 201, created.body)
  const key = created.json().key
  assert.equal(key, 'key-handovers')
  assert.equal((await call('POST', `/api/lists/${key}/rows`, staffH, { data: { keys: 2 } })).statusCode, 400, 'required column enforced')
  assert.equal((await call('POST', `/api/lists/${key}/rows`, staffH, { data: { unit: 'A-1203', status: 'Maybe' } })).statusCode, 400, 'choice must be an option')
  const row = await call('POST', `/api/lists/${key}/rows`, staffH, { data: { unit: 'A-1203', keys: '2', date: '2026-11-29', status: 'Done', junk: 'dropped' } })
  assert.equal(row.statusCode, 201, row.body)
  assert.deepEqual(row.json().data, { unit: 'A-1203', keys: 2, date: '2026-11-29', status: 'Done' })
  const otherRow = (await call('POST', `/api/lists/${key}/rows`, managerH, { data: { unit: 'B-7' } })).json().id
  assert.equal((await call('DELETE', `/api/lists/${key}/rows/${otherRow}`, staffH)).statusCode, 403, 'staff delete only their own rows')
  assert.equal((await call('DELETE', `/api/lists/${key}/rows/${row.json().id}`, staffH)).statusCode, 200)
  const csv = await call('GET', `/api/lists/${key}/export.csv`, staffH)
  assert.match(csv.body, /Unit,Keys handed,Date,Status,Added by,Added on/)
  assert.match(csv.body, /B-7/)
  console.log('owner-home [4/5] Custom lists: create, validate, rows, export: OK')

  const mgmt = (await call('POST', '/api/lists', ownerH, { ...listBody, name: 'Salary reviews', visible_to: 'management' })).json().key
  assert.equal((await call('GET', `/api/lists/${mgmt}`, staffH)).statusCode, 403, 'management lists stay private')
  assert.ok(!(await call('GET', '/api/layout', staffH)).json().lists.some((l: any) => l.key === mgmt))
  assert.equal((await call('DELETE', `/api/lists/${key}`, managerH)).statusCode, 403, 'only the Owner deletes a list')
  assert.equal((await call('DELETE', `/api/lists/${key}`, adminH)).statusCode, 403, 'only the Owner deletes a list')
  assert.equal((await call('DELETE', `/api/lists/${key}`, ownerH)).statusCode, 200)
  assert.equal((await call('GET', `/api/lists/${key}`, ownerH)).statusCode, 404)
  assert.equal((await call('POST', '/api/lists', ownerH, listBody)).json().key, 'key-handovers', 'the name can be reused after deleting')
  console.log('owner-home [5/5] Deleting a list: OK')
  console.log('ALL OWNER HOME & LAYOUT TESTS PASSED')
} finally {
  await app.close()
}
process.exit(0)
