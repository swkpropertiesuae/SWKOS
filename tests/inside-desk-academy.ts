/**
 * SWK Inside app API, Sales Desk and SWK Academy.
 * - masked vs unmasked lead assignment (Owner/Admin/Manager), remarks timeline, scoped WhatsApp, one live stream
 * - Sales Desk: agents see only their own entries, management sees all, day summary and board
 * - Academy: quiz answers never sent before submit, grading, progress, PPTX deck, team view
 * - Cloud PBX balance never appears in responses
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-inside-desk-'))
process.env.DATA_DIR = tmpDir
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = ''
  process.env.REQUIRE_DATABASE_URL = 'false'
}
process.env.DEMO_ENABLED = 'false'
process.env.STARTER_DATA = 'false'
process.env.OFFPLAN_LAUNCHES = 'false'
process.env.NODE_ENV = 'test'

const { ensureDirs, config } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { hashPassword, signRoleGrant } = await import('../src/server/auth')
const { q } = await import('../src/server/db')
const { buildApp } = await import('../src/server/app')
const { liveBus, liveScope } = await import('../src/server/notify')
const { isAllowedPathForRestrictedStaff, isSalesDeskAgent } = await import('../src/server/staff-access')
const { ACADEMY_COURSES } = await import('../src/shared/academy')

ensureDirs()
syncSchema()
await seedReference()
syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)
// Every named staff member is on the Sales Desk, so "a colleague who is not" is a fixture.
const OFF_DESK = 'off-desk-test@swk.properties'
const offTs = new Date().toISOString()
const offUid = q.insert(
  `INSERT INTO users (name, email, password_hash, role_id, branch_id, active, must_change_password, created_at, updated_at) VALUES (?,?,?,(SELECT id FROM roles WHERE name = 'Staff (Attendance & General)'),1,1,0,?,?)`,
  'Off Desk Fixture', OFF_DESK, hashPassword(config.accounts.bdmPassword), offTs, offTs,
)
q.run(`UPDATE users SET role_grant_sig = ? WHERE id = ?`, signRoleGrant(offUid, OFF_DESK, 'Staff (Attendance & General)'), offUid)

let passed = 0
const check = (name: string, cond: unknown) => {
  assert.ok(cond, `FAILED: ${name}`)
  passed++
  console.log(`  [PASS] ${name}`)
}

const app = await buildApp()

async function loginAs(email: string, password: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { 'content-type': 'application/json', 'x-swk-client': 'web' },
    payload: { email, password },
  })
  assert.equal(res.statusCode, 200, `Login failed for ${email}: ${res.body}`)
  return { cookie: String(res.headers['set-cookie'] || '').split(';')[0], 'x-swk-client': 'web' }
}
const json = (h: Record<string, string>) => ({ ...h, 'content-type': 'application/json' })
const uidOf = (email: string) => q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, email)!

try {
  const ownerH = await loginAs('shabib@swk.properties', config.accounts.ownerPassword)
  const managerH = await loginAs('haseeb@swk.properties', config.accounts.managerPassword)
  const fareedH = await loginAs('fareed@swk.rent', config.accounts.bdmPassword)
  const talhaH = await loginAs('talha@swk.properties', config.accounts.bdmPassword)
  const offDeskH = await loginAs(OFF_DESK, config.accounts.bdmPassword)
  const fareedId = uidOf('fareed@swk.rent')
  const talhaId = uidOf('talha@swk.properties')

  // ---------------------------------------------------------------- access rules
  check('Restricted staff may open /sales-desk and /academy', isAllowedPathForRestrictedStaff('/sales-desk') && isAllowedPathForRestrictedStaff('/academy/compliance'))
  for (const e of ['fareed@swk.rent', 'shahid@swk.rent', 'talha@swk.properties', 'saifullah@swk.properties', 'shahid@swk.properties', 'asif@swk.properties']) {
    check(`${e} is a Sales Desk agent`, isSalesDeskAgent({ email: e }))
  }
  check('The fixture is not on the Sales Desk', !isSalesDeskAgent({ email: OFF_DESK }))

  // ---------------------------------------------------------------- bootstrap
  const boot = await app.inject({ method: 'GET', url: '/api/inside/bootstrap', headers: fareedH })
  check('Agent bootstrap OK', boot.statusCode === 200)
  const bootJ = boot.json() as any
  check('Agent cannot assign leads but has the Sales Desk', bootJ.permissions.can_assign_leads === false && bootJ.permissions.sales_desk === true)
  check('Bootstrap never mentions a balance', !/balance/i.test(boot.body))
  const mgrBoot = (await app.inject({ method: 'GET', url: '/api/inside/bootstrap', headers: managerH })).json() as any
  check('Manager can assign but not create Vault leads', mgrBoot.permissions.can_assign_leads === true && mgrBoot.permissions.can_create_leads === false)

  // ---------------------------------------------------------------- leads: create + masked share
  const SECRET_PHONE = '+971 50 444 7788'
  const SECRET_NAME = 'Yasmin Haddad'
  const created = await app.inject({
    method: 'POST', url: '/api/inside/assign/leads', headers: json(ownerH),
    payload: { client_name: SECRET_NAME, phone: SECRET_PHONE, email: 'yasmin@example.com', community_area: 'Dubai Marina', property_interest: '2BR sea view', budget_band: 'AED 2-2.5M', assign_to: fareedId, share_mode: 'masked' },
  })
  check('Owner creates and assigns a masked lead', created.statusCode === 200)
  const leadId = (created.json() as any).row.id as number

  const myLeads = await app.inject({ method: 'GET', url: '/api/inside/leads', headers: fareedH })
  const mine = (myLeads.json() as any).rows.find((r: any) => r.id === leadId)
  check('Agent sees the masked lead', mine && mine.share_mode === 'masked' && mine.is_hardcoded_masked === true)
  check('Masked lead never leaks the name or number', !myLeads.body.includes('4447788') && !myLeads.body.includes(SECRET_NAME))

  check('Manager cannot create Vault leads', (await app.inject({ method: 'POST', url: '/api/inside/assign/leads', headers: json(managerH), payload: { client_name: 'X', phone: '+971500000001' } })).statusCode === 403)
  const mgrList = await app.inject({ method: 'GET', url: '/api/inside/assign/leads', headers: managerH })
  check('Manager lists leads to assign without contact details', mgrList.statusCode === 200 && (mgrList.json() as any).sees_contacts === false && !mgrList.body.includes('4447788') && !mgrList.body.includes(SECRET_NAME))
  check('Agent cannot open the assign list', (await app.inject({ method: 'GET', url: '/api/inside/assign/leads', headers: fareedH })).statusCode === 403)

  // ---------------------------------------------------------------- unmasked share by the Manager
  const insideEvents: any[] = []
  const onInside = (e: any) => insideEvents.push(e)
  liveBus.on(`inside:${liveScope()}:${talhaId}`, onInside)
  const reassign = await app.inject({ method: 'POST', url: `/api/inside/assign/leads/${leadId}`, headers: json(managerH), payload: { user_id: talhaId, share_mode: 'unmasked', send_chat_dm: false } })
  check('Manager reassigns the lead unmasked to Talha', reassign.statusCode === 200 && (reassign.json() as any).share_mode === 'unmasked')
  check('Manager response still hides the contact details', !reassign.body.includes('4447788') && !reassign.body.includes(SECRET_NAME))
  check('Talha gets a live lead_assigned event', insideEvents.some(e => e.type === 'lead_assigned' && e.lead_id === leadId))
  liveBus.off(`inside:${liveScope()}:${talhaId}`, onInside)

  const talhaLeads = await app.inject({ method: 'GET', url: '/api/inside/leads', headers: talhaH })
  const talhaLead = (talhaLeads.json() as any).rows.find((r: any) => r.id === leadId)
  check('Unmasked lead shows the real name and number to the assigned agent', talhaLead?.share_mode === 'unmasked' && talhaLead.client_name === SECRET_NAME && talhaLead.phone_display === SECRET_PHONE)
  const fareedAfter = (await app.inject({ method: 'GET', url: '/api/inside/leads', headers: fareedH })).json() as any
  check('Previous agent no longer has the lead', !fareedAfter.rows.some((r: any) => r.id === leadId))

  // ---------------------------------------------------------------- remarks
  const rem = await app.inject({ method: 'POST', url: `/api/inside/leads/${leadId}/remarks`, headers: json(talhaH), payload: { outcome: 'Interested', body: 'Wants a viewing on Saturday', next_follow_up_at: '2026-12-20T11:00:00+04:00', status: 'Contacted' } })
  check('Agent adds a remark with outcome, follow-up and status', rem.statusCode === 200)
  check('Invalid outcome rejected', (await app.inject({ method: 'POST', url: `/api/inside/leads/${leadId}/remarks`, headers: json(talhaH), payload: { outcome: 'Bogus' } })).statusCode === 400)
  check('Another agent cannot add remarks', (await app.inject({ method: 'POST', url: `/api/inside/leads/${leadId}/remarks`, headers: json(fareedH), payload: { body: 'x' } })).statusCode === 403)
  const tl = (await app.inject({ method: 'GET', url: `/api/inside/leads/${leadId}/timeline`, headers: talhaH })).json() as any
  check('Timeline lists the remark and the activity log', tl.remarks.some((r: any) => r.outcome === 'Interested') && tl.activity.length > 0)
  check('Follow-up is stored as UTC ISO', q.val<string>(`SELECT next_follow_up_at FROM inside_vault_lead_remarks WHERE vault_lead_id = ? AND outcome = 'Interested'`, leadId) === '2026-12-20T07:00:00.000Z')
  // The first SWK Inside build sends 'Called' after a call: it must save, and count as a contact attempt.
  q.run(`UPDATE inside_vault_leads SET last_contacted_at = NULL WHERE id = ?`, leadId)
  const called = await app.inject({ method: 'POST', url: `/api/inside/leads/${leadId}/remarks`, headers: json(talhaH), payload: { outcome: 'Called', body: '' } })
  check("'Called' remark from the shipped app is accepted", called.statusCode === 200 && Number((called.json() as any).id) > 0)
  check("'Called' updates last contacted", Boolean(q.val(`SELECT last_contacted_at FROM inside_vault_leads WHERE id = ?`, leadId)))
  const remarksBefore = Number(q.val(`SELECT COUNT(*) FROM inside_vault_lead_remarks WHERE vault_lead_id = ?`, leadId))
  const mgrStatus = await app.inject({ method: 'POST', url: `/api/inside/leads/${leadId}/remarks`, headers: json(managerH), payload: { outcome: 'Note', body: 'Chase this', status: 'Qualified' } })
  check('Manager cannot change the status of an agent\'s lead', mgrStatus.statusCode === 403)
  check('A refused status leaves no half-saved remark', Number(q.val(`SELECT COUNT(*) FROM inside_vault_lead_remarks WHERE vault_lead_id = ?`, leadId)) === remarksBefore)
  check('Manager can still add a plain remark', (await app.inject({ method: 'POST', url: `/api/inside/leads/${leadId}/remarks`, headers: json(managerH), payload: { outcome: 'Note', body: 'Chase this' } })).statusCode === 200)

  // recall resets to masked
  const rc = await app.inject({ method: 'POST', url: `/api/inside/assign/leads/${leadId}/recall`, headers: json(managerH), payload: { reason: 'Rebalancing' } })
  check('Manager recalls the lead', rc.statusCode === 200)
  check('Recall resets the share mode to masked', q.val<string>(`SELECT share_mode FROM inside_vault_leads WHERE id = ?`, leadId) === 'masked')

  // ---------------------------------------------------------------- WhatsApp scope
  const waAgent = await app.inject({ method: 'GET', url: '/api/inside/whatsapp/threads', headers: fareedH })
  check('Agent WhatsApp list works without CRM access', waAgent.statusCode === 200)
  check('Agent cannot message arbitrary numbers', (await app.inject({ method: 'POST', url: '/api/inside/whatsapp/send', headers: json(fareedH), payload: { to: '+971501231234', text: 'hi' } })).statusCode === 403)
  check('Agent cannot open arbitrary number threads', (await app.inject({ method: 'GET', url: '/api/inside/whatsapp/thread/971501231234', headers: fareedH })).statusCode === 403)

  // ---------------------------------------------------------------- Sales Desk
  check('Someone not on the desk is blocked', (await app.inject({ method: 'GET', url: '/api/sales-desk/today', headers: offDeskH })).statusCode === 403)
  const add = async (h: Record<string, string>, payload: any) => app.inject({ method: 'POST', url: '/api/sales-desk/entries', headers: json(h), payload })
  const inv = await add(fareedH, { kind: 'inventory', property_type: 'Apartment', bedrooms: '2', community: 'JVC', project: 'Binghatti Hills', price_aed: 1250000, purpose: 'Secondary sale' })
  check('Agent adds inventory', inv.statusCode === 200 && (inv.json() as any).row.status === 'Available')
  const viewing = await add(fareedH, { kind: 'viewing', contact_name: 'Mr Rahman', scheduled_at: new Date().toISOString(), community: 'JVC' })
  check('Agent logs a viewing', viewing.statusCode === 200)
  const offsetViewing = await add(fareedH, { kind: 'viewing', contact_name: 'Ms Noor', scheduled_at: '2026-12-31T15:30:00+04:00', next_step_at: '2026-12-31 18:00' })
  check('Viewing times are stored as UTC ISO', offsetViewing.statusCode === 200 && (offsetViewing.json() as any).row.scheduled_at === '2026-12-31T11:30:00.000Z' && /Z$/.test((offsetViewing.json() as any).row.next_step_at))
  q.run(`DELETE FROM sales_desk_entries WHERE id = ?`, (offsetViewing.json() as any).row.id)
  check('Management cannot file entries for someone off the Sales Desk', (await add(managerH, { kind: 'contact', contact_name: 'Y', for_user_id: uidOf(OFF_DESK) })).statusCode === 400)
  const forFareed = await add(managerH, { kind: 'contact', contact_name: 'Walk-in', for_user_id: fareedId })
  check('Management files an entry for a desk agent', forFareed.statusCode === 200 && (forFareed.json() as any).row.user_id === fareedId)
  q.run(`DELETE FROM sales_desk_entries WHERE id = ?`, (forFareed.json() as any).row.id)
  check('Viewing without a time is rejected', (await add(fareedH, { kind: 'viewing', contact_name: 'X' })).statusCode === 400)
  check('Agent logs a NOC application', (await add(fareedH, { kind: 'noc', noc_type: 'Developer NOC (transfer)', project: 'Binghatti Hills', status: 'Applied' })).statusCode === 200)
  check('Agent adds a new contact', (await add(fareedH, { kind: 'contact', contact_name: 'Ali Khan', contact_phone: '+971 55 123 4567', context: 'Met at Expo, wants 1BR off-plan' })).statusCode === 200)
  const deal = await add(fareedH, { kind: 'deal', contact_name: 'Mr Rahman', community: 'JVC', price_aed: 1250000, stage: '05_offer' })
  check('Agent adds a deal on the board', deal.statusCode === 200 && (deal.json() as any).row.stage === '05_offer')
  check('Bad status is rejected', (await add(fareedH, { kind: 'deal', title: 'x', status: 'Maybe' })).statusCode === 400)
  check('Bad stage is rejected', (await add(fareedH, { kind: 'deal', title: 'x', stage: '99_nowhere' })).statusCode === 400)
  await add(talhaH, { kind: 'contact', contact_name: 'Talha contact', contact_phone: '+971501110000' })

  const fToday = (await app.inject({ method: 'GET', url: '/api/sales-desk/today', headers: fareedH })).json() as any
  check('Day summary counts Fareed\'s entries', fToday.counts.inventory === 1 && fToday.counts.viewing === 1 && fToday.counts.noc === 1 && fToday.counts.contact === 1 && fToday.counts.deal === 1)
  check('Deal board puts the deal in Offer', fToday.board.find((s: any) => s.code === '05_offer').deals.length === 1 && fToday.pipeline_value_aed === 1250000)
  const fList = (await app.inject({ method: 'GET', url: '/api/sales-desk/entries?kind=contact', headers: fareedH })).json() as any
  check('Agent sees only own contacts', fList.rows.length === 1 && fList.rows[0].contact_name === 'Ali Khan')
  const talhaEntryId = q.val<number>(`SELECT id FROM sales_desk_entries WHERE user_id = ? LIMIT 1`, talhaId)!
  check('Agent cannot edit another agent\'s entry', (await app.inject({ method: 'PATCH', url: `/api/sales-desk/entries/${talhaEntryId}`, headers: json(fareedH), payload: { status: 'Contacted' } })).statusCode === 404)
  const dealId = (deal.json() as any).row.id
  const moved = await app.inject({ method: 'PATCH', url: `/api/sales-desk/entries/${dealId}`, headers: json(fareedH), payload: { stage: '06_form_f', next_step: 'Collect deposit cheque', next_step_at: new Date(Date.now() - 3600_000).toISOString() } })
  check('Agent moves the deal to Form F', moved.statusCode === 200 && (moved.json() as any).row.stage === '06_form_f')
  const mToday = (await app.inject({ method: 'GET', url: '/api/sales-desk/today', headers: managerH })).json() as any
  check('Manager sees every agent in the day summary', mToday.supervisor === true && mToday.by_agent.length >= 2)
  check('Overdue next step shows as due', mToday.due.some((d: any) => d.id === dealId))
  check('Agent deletes own entry', (await app.inject({ method: 'DELETE', url: `/api/sales-desk/entries/${dealId}`, headers: fareedH })).statusCode === 200)

  // ---------------------------------------------------------------- Per-line pipeline (inventory -> deal -> NOCs -> commission / lost)
  check('Shared inventory file is identical in the app', fs.readFileSync('src/shared/inventory.ts', 'utf8') === fs.readFileSync('mobile-native/src/lib/shared/inventory.ts', 'utf8'))
  check('Shared business-line file is identical in the app', fs.readFileSync('src/shared/business-lines.ts', 'utf8') === fs.readFileSync('mobile-native/src/lib/shared/business-lines.ts', 'utf8'))
  const lease = await add(fareedH, { kind: 'inventory', purpose: 'Leasing', property_type: 'Apartment', bedrooms: '1', community: 'Dubai Marina', project: 'Marina Gate', price_aed: 95000, contact_name: 'Landlord Saeed', contact_phone: '+971501234000' })
  check('Agent adds leasing inventory', lease.statusCode === 200)
  const invFeed = (await app.inject({ method: 'GET', url: '/api/sales-desk/inventory?line=Leasing', headers: talhaH })).json() as any
  const seen = invFeed.rows.find((r: any) => r.ref === `desk:${(lease.json() as any).row.id}`)
  check('Inventory feed shows every agent\'s leasing units', !!seen && seen.line === 'Leasing')
  check('Another agent\'s landlord contact is hidden in the feed', seen && seen.contact_phone === '' && seen.contact_name === '')
  check('Legacy purpose maps to its line', (await app.inject({ method: 'GET', url: '/api/sales-desk/inventory?line=Secondary', headers: fareedH })).json().rows.some((r: any) => r.project === 'Binghatti Hills'))
  const ldeal = await add(fareedH, { kind: 'deal', purpose: 'Leasing', contact_name: 'Tenant Priya', contact_phone: '+971502220000', inventory_ref: `desk:${(lease.json() as any).row.id}`, project: 'Marina Gate', price_aed: 95000, stage: '04_viewing', options_shown: 'Marina Gate 1BR, Sparkle Tower 1BR' })
  check('Agent starts a leasing deal from inventory', ldeal.statusCode === 200 && (ldeal.json() as any).row.inventory_ref.startsWith('desk:'))
  const ldealId = (ldeal.json() as any).row.id
  const lBoard = (await app.inject({ method: 'GET', url: '/api/sales-desk/today?line=Leasing', headers: fareedH })).json() as any
  check('Leasing board uses leasing words', lBoard.board.find((c: any) => c.code === '09_dld_transfer').label === 'Ejari registered' && lBoard.board.find((c: any) => c.code === '04_viewing').deals.some((d: any) => d.id === ldealId))
  check('Leasing board leaves out other lines', !lBoard.board.some((c: any) => c.deals.some((d: any) => d.purpose !== 'Leasing' && d.purpose !== 'Rent')))
  const offDeskId = uidOf(OFF_DESK)
  const permit = await add(fareedH, { kind: 'noc', purpose: 'Leasing', parent_id: ldealId, noc_type: 'Ejari registration', authority: 'Ejari (DLD)', status: 'To apply', assigned_to: offDeskId })
  check('Agent applies for an Ejari permit on the deal, handed to a colleague', permit.statusCode === 200 && (permit.json() as any).row.assigned_name)
  const permitId = (permit.json() as any).row.id
  check('NOC cannot hang off someone else\'s deal', (await add(talhaH, { kind: 'noc', noc_type: 'Ejari registration', parent_id: ldealId })).statusCode === 400)
  const handed = (await app.inject({ method: 'GET', url: '/api/sales-desk/entries', headers: offDeskH })).json() as any
  check('The concerned person (not on the desk) sees only what is handed to them', handed.rows.length === 1 && handed.rows[0].id === permitId)
  const approve = await app.inject({ method: 'PATCH', url: `/api/sales-desk/entries/${permitId}`, headers: json(offDeskH), payload: { status: 'Approved', noc_ref: 'EJ-2026-889', title: 'hijack', assigned_to: offDeskId } })
  check('Concerned person approves the permit; only permit fields change', approve.statusCode === 200 && (approve.json() as any).row.status === 'Approved' && (approve.json() as any).row.noc_ref === 'EJ-2026-889' && (approve.json() as any).row.title !== 'hijack')
  check('Concerned person gets meta in handler mode', (await app.inject({ method: 'GET', url: '/api/sales-desk/meta', headers: offDeskH })).json().handler_only === true)
  check('Concerned person still cannot open the board', (await app.inject({ method: 'GET', url: '/api/sales-desk/today', headers: offDeskH })).statusCode === 403)
  const permits = (await app.inject({ method: 'GET', url: `/api/sales-desk/entries?parent_id=${ldealId}`, headers: fareedH })).json() as any
  check('Deal lists its permits', permits.rows.length === 1 && permits.rows[0].status === 'Approved')
  check('Lost without a reason is refused', (await app.inject({ method: 'PATCH', url: `/api/sales-desk/entries/${ldealId}`, headers: json(fareedH), payload: { status: 'Lost' } })).statusCode === 400)
  const won = await app.inject({ method: 'PATCH', url: `/api/sales-desk/entries/${ldealId}`, headers: json(fareedH), payload: { stage: '11_commission', status: 'Won', commission_aed: 4750, commission_from: 'Tenant', commission_status: 'Received' } })
  check('Deal closes with commission recorded', won.statusCode === 200 && (won.json() as any).row.commission_aed === 4750)
  check('Bad commission status is refused', (await app.inject({ method: 'PATCH', url: `/api/sales-desk/entries/${ldealId}`, headers: json(fareedH), payload: { commission_status: 'Maybe' } })).statusCode === 400)
  const lost = await add(fareedH, { kind: 'deal', purpose: 'Commercial', contact_name: 'Cafe owner', project: 'Business Bay retail', status: 'Lost', lost_reason: 'Budget mismatch' })
  check('Dropped deal saved with its reason', lost.statusCode === 200 && (lost.json() as any).row.lost_reason === 'Budget mismatch')
  const cBoard = (await app.inject({ method: 'GET', url: '/api/sales-desk/today?line=Commercial', headers: fareedH })).json() as any
  check('Line summary counts lost deals', cBoard.lost_deals === 1)
  // ---------------------------------------------------------------- Deal Closed sheet + advisor account statement
  const closedDeal = await add(fareedH, { kind: 'deal', purpose: 'Off-Plan', contact_name: 'Buyer Amal', project: 'Sky Canal', unit_ref: '1601', developer: 'Danube', price_aed: 2_000_000, commission_aed: 80_000, commission_status: 'Received', extra: { client_nationality: 'Indian', client_id_type: 'Passport', client_id_no: 'Z1234567', payment_plan: '60/40', client_paid_pct: 20, spa_signed: true, commission_pct: 5, cashback_pct: 1, advisor_pct: 40, closed_at: '2026-12-01' } })
  check('Deal saves the Deal Closed sheet details', closedDeal.statusCode === 200 && (closedDeal.json() as any).row.extra.payment_plan === '60/40')
  const cdId = (closedDeal.json() as any).row.id
  check('Unknown sheet fields are refused', (await app.inject({ method: 'PATCH', url: `/api/sales-desk/entries/${cdId}`, headers: json(fareedH), payload: { extra: { salary: 1 } } })).statusCode === 400)
  await app.inject({ method: 'PATCH', url: `/api/sales-desk/entries/${cdId}`, headers: json(fareedH), payload: { extra: { spa_signed: false } } })
  const merged = (await app.inject({ method: 'GET', url: `/api/sales-desk/entries/${cdId}`, headers: fareedH })).json() as any
  check('Sheet details merge on edit', merged.row.extra.spa_signed === false && merged.row.extra.advisor_pct === 40)
  let stmt = (await app.inject({ method: 'GET', url: '/api/sales-desk/statement', headers: fareedH })).json() as any
  const sd = stmt.deals.find((d: any) => d.id === cdId)
  check('Statement splits commission: advisor 40%, SWK the rest, cashback 1%', sd.advisor_aed === 32_000 && sd.swk_aed === 48_000 && sd.cashback_aed === 20_000)
  check('Received commission is credited to the advisor', stmt.lines.some((l: any) => l.deal_id === cdId && l.credit === 32_000))
  await app.inject({ method: 'PATCH', url: `/api/sales-desk/entries/${cdId}`, headers: json(fareedH), payload: { commission_status: 'Paid to agent' } })
  stmt = (await app.inject({ method: 'GET', url: '/api/sales-desk/statement', headers: fareedH })).json() as any
  check('Paying the advisor is debited and clears the balance', stmt.lines.some((l: any) => l.deal_id === cdId && l.debit === 32_000) && stmt.lines.filter((l: any) => l.deal_id === cdId).at(-1).balance === stmt.balance)
  const talhaStmt = (await app.inject({ method: 'GET', url: `/api/sales-desk/statement?user_id=${uidOf('fareed@swk.rent')}`, headers: talhaH })).json() as any
  check('An agent cannot read another agent\'s statement', talhaStmt.user_id === uidOf('talha@swk.properties'))
  const mgrStmt = (await app.inject({ method: 'GET', url: `/api/sales-desk/statement?user_id=${uidOf('fareed@swk.rent')}`, headers: managerH })).json() as any
  check('A supervisor can read an agent\'s statement', mgrStmt.deals.some((d: any) => d.id === cdId))

  const meta = (await app.inject({ method: 'GET', url: '/api/sales-desk/meta', headers: fareedH })).json() as any
  check('Meta carries per-line stages and permits', meta.line_stages.Commercial.length === 12 && meta.line_permits['Off-Plan'].some((p: any) => p.type === 'Oqood registration'))

  // ---------------------------------------------------------------- Academy
  const ac = await app.inject({ method: 'GET', url: '/api/academy', headers: offDeskH })
  check('Every staff member opens the Academy', ac.statusCode === 200 && (ac.json() as any).courses.length === ACADEMY_COURSES.length)
  const first = ACADEMY_COURSES[0]!.lessons[0]!
  const lessonRes = await app.inject({ method: 'GET', url: `/api/academy/lessons/${first.id}`, headers: offDeskH })
  const lessonJ = lessonRes.json() as any
  check('Lesson loads without quiz answers', lessonRes.statusCode === 200 && lessonJ.lesson.quiz.every((qq: any) => !('answer' in qq) && !('why' in qq)))
  const wrong = await app.inject({ method: 'POST', url: `/api/academy/lessons/${first.id}/submit`, headers: json(offDeskH), payload: { answers: first.quiz.map(qq => (qq.answer + 1) % qq.options.length) } })
  check('All-wrong quiz fails and records nothing', (wrong.json() as any).passed === false && !q.val(`SELECT 1 FROM academy_progress WHERE lesson_id = ?`, first.id))
  const right = await app.inject({ method: 'POST', url: `/api/academy/lessons/${first.id}/submit`, headers: json(offDeskH), payload: { answers: first.quiz.map(qq => qq.answer) } })
  check('Correct quiz passes with 100%', (right.json() as any).passed === true && (right.json() as any).score === 100)
  check('Short answer list rejected', (await app.inject({ method: 'POST', url: `/api/academy/lessons/${first.id}/submit`, headers: json(offDeskH), payload: { answers: [0] } })).statusCode === 400)
  const after = (await app.inject({ method: 'GET', url: '/api/academy', headers: offDeskH })).json() as any
  check('Progress shows one lesson done', after.me.lessons_done === 1)
  const ppt = await app.inject({ method: 'GET', url: `/api/academy/courses/${ACADEMY_COURSES[0]!.id}/slides.pptx`, headers: offDeskH })
  check('Course deck downloads as PPTX', ppt.statusCode === 200 && ppt.rawPayload.subarray(0, 2).toString() === 'PK' && /presentationml/.test(String(ppt.headers['content-type'])))
  const enc = (await app.inject({ method: 'GET', url: '/api/academy/encyclopedia?q=ejari', headers: offDeskH })).json() as any
  check('Encyclopedia search finds Ejari', enc.rows.some((t: any) => t.term === 'Ejari'))
  const hb = (await app.inject({ method: 'GET', url: '/api/academy/handbook', headers: offDeskH })).json() as any
  check('Handbook has a chapter per course and the glossary', hb.chapters.length === ACADEMY_COURSES.length && hb.glossary.length > 30)
  check('Team progress is for management only', (await app.inject({ method: 'GET', url: '/api/academy/team', headers: offDeskH })).statusCode === 403)
  const team = (await app.inject({ method: 'GET', url: '/api/academy/team', headers: ownerH })).json() as any
  check('Owner sees team progress', team.rows.some((r: any) => r.lessons_done === 1))
  // Progress on a lesson that was removed from the course content no longer counts.
  q.run(`INSERT INTO academy_progress (user_id, course_id, lesson_id, quiz_score, completed_at) VALUES (?,?,?,?,?)`, uidOf(OFF_DESK), 'retired', 'retired-lesson', 100, new Date().toISOString())
  const afterStale = (await app.inject({ method: 'GET', url: '/api/academy', headers: offDeskH })).json() as any
  const teamStale = (await app.inject({ method: 'GET', url: '/api/academy/team', headers: ownerH })).json() as any
  check('Removed lessons are ignored in progress', afterStale.me.lessons_done === 1 && teamStale.rows.find((r: any) => r.user_id === uidOf(OFF_DESK)).lessons_done === 1)
  for (const c of ACADEMY_COURSES) for (const l of c.lessons) {
    assert.ok(l.quiz.length >= 3 && l.quiz.every(qq => qq.answer >= 0 && qq.answer < qq.options.length), `Quiz broken in ${l.id}`)
  }
  check('Every lesson has at least 3 valid quiz questions', true)

  console.log(`\nInside app, Sales Desk & Academy: ${passed} passed`)
} finally {
  await app.close()
  fs.rmSync(tmpDir, { recursive: true, force: true })
}
