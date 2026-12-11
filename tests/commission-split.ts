// 50/50 net commission split after the 3rd-party (A2A) share, on deals, leases and sale transactions.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dataDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-commission-'))
process.env.DATA_DIR = dataDir
if (!process.env.DATABASE_URL) { process.env.DATABASE_URL = ''; process.env.REQUIRE_DATABASE_URL = 'false' }
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.OFFPLAN_LAUNCHES = 'false'
process.env.NODE_ENV = 'test'

const { ensureDirs } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { createRecord, updateRecord, getDef } = await import('../src/server/engine')
const { loadUser } = await import('../src/server/auth')

ensureDirs(); syncSchema(); await seedReference(); syncSwkStaffRoster()

let passed = 0
const ok = (name: string, cond: unknown, detail?: unknown) => {
  assert.ok(cond, `${name}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`)
  passed++
  console.log(`  ✓ ${name}`)
}

const ownerId = q.val<number>(`SELECT id FROM users WHERE lower(email) = 'shabib@swk.properties'`)!
const ctx = { user: loadUser(ownerId)!, ip: '127.0.0.1' }
const branchId = q.val<number>(`SELECT id FROM branches WHERE deleted_at IS NULL ORDER BY id LIMIT 1`)!
const party = (name: string) => createRecord(getDef('parties'), { name, is_customer: true, status: 'Active' }, ctx).id as number
const client = party('Split Buyer')
const landlord = party('Split Landlord')
const tenant = party('Split Tenant')

console.log('Deals (jobs)')
let job = createRecord(getDef('jobs'), { deal_name: 'Split deal', deal_type: 'Sale', branch_id: branchId, client_id: client, deal_value: 1_000_000, commission_pct: 2 }, ctx)
ok('commission is deal value × %', job.commission_amount === 20000, job.commission_amount)
ok('no A2A: halves of the full commission', job.company_50_share === 10000 && job.advisor_50_share === 10000, [job.company_50_share, job.advisor_50_share])
job = updateRecord(getDef('jobs'), job.id, { deal_value: 1_500_000 }, ctx)
ok('commission follows a change of deal value', job.commission_amount === 30000, job.commission_amount)
ok('shares follow the new commission', job.company_50_share === 15000 && job.advisor_50_share === 15000, [job.company_50_share, job.advisor_50_share])
job = updateRecord(getDef('jobs'), job.id, { is_third_party_agent: true, a2a_commission_split_pct: 40 }, ctx)
ok('A2A amount derived from its %', job.a2a_commission_amount === 12000, job.a2a_commission_amount)
ok('50/50 of the net pool after A2A', job.company_50_share === 9000 && job.advisor_50_share === 9000, [job.company_50_share, job.advisor_50_share])
job = updateRecord(getDef('jobs'), job.id, { deal_value: 2_000_000 }, ctx)
ok('A2A amount follows the commission when not typed by hand', job.a2a_commission_amount === 16000 && job.company_50_share === 12000, [job.a2a_commission_amount, job.company_50_share])
job = updateRecord(getDef('jobs'), job.id, { a2a_commission_amount: 5000 }, ctx)
ok('a typed A2A amount is kept', job.a2a_commission_amount === 5000 && job.company_50_share === 17500 && job.advisor_50_share === 17500, [job.a2a_commission_amount, job.company_50_share, job.advisor_50_share])
let odd = createRecord(getDef('jobs'), { deal_name: 'Odd fils', deal_type: 'Sale', branch_id: branchId, client_id: client, deal_value: 1000.01, commission_pct: 10 }, ctx)
ok('odd fils: halves add up to the pool exactly', Math.round((odd.company_50_share + odd.advisor_50_share) * 100) === Math.round(odd.commission_amount * 100), [odd.commission_amount, odd.company_50_share, odd.advisor_50_share])
odd = updateRecord(getDef('jobs'), odd.id, { commission_pct: null }, ctx)
ok('clearing the % clears the commission and shares', odd.commission_amount === 0 && odd.company_50_share === 0 && odd.advisor_50_share === 0, [odd.commission_amount, odd.company_50_share])

console.log('Leases')
const prop = createRecord(getDef('properties'), { title: 'Split Tower', property_type: 'Apartment', status: 'Available' }, ctx)
const unit = createRecord(getDef('units'), { unit_no: 'ST-1204', property_id: prop.id, unit_type: 'Residential', status: 'Available' }, ctx)
let lease = createRecord(getDef('leases'), { unit_id: unit.id, property_id: prop.id, landlord_id: landlord, tenant_id: tenant, lease_type: 'Residential', status: 'Draft', start_date: '2027-01-01', end_date: '2027-12-31', annual_rent: 100000, agency_fee: 5000 }, ctx)
ok('unit title is filled from the unit', lease.unit_title === 'ST-1204', lease.unit_title)
ok('term is 12 months', lease.term_months === 12, lease.term_months)
ok('no A2A: fee split 50/50', lease.company_50_share === 2500 && lease.advisor_50_share === 2500, [lease.company_50_share, lease.advisor_50_share])
lease = updateRecord(getDef('leases'), lease.id, { is_third_party_agent: true, a2a_commission_split_pct: 50 }, ctx)
ok('A2A share is deducted before the lease split', lease.a2a_commission_amount === 2500 && lease.company_50_share === 1250 && lease.advisor_50_share === 1250, [lease.a2a_commission_amount, lease.company_50_share, lease.advisor_50_share])
lease = updateRecord(getDef('leases'), lease.id, { end_date: '2028-12-31' }, ctx)
ok('term follows the end date', lease.term_months === 24, lease.term_months)
assert.throws(() => updateRecord(getDef('leases'), lease.id, { end_date: '2026-06-01' }, ctx), /before the start date/)
ok('an end date before the start date is refused', true)

console.log(`\n${passed} passed, 0 failed`)
fs.rmSync(dataDir, { recursive: true, force: true })
process.exit(0)
