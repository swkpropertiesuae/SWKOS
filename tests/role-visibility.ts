import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// HARD RULE (Owner's instruction, runs before every deployment): staff see only their own leads, enquiries and deals;
// the Operations Manager sees his departments'; the Owner and Admin see everything.
const dir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-role-visibility-'))
process.env.DATA_DIR = dir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-role-visibility-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { recordVisibility, SWK_STAFF_ACCOUNTS } = await import('../src/server/staff-access')
  const want: Record<string, string> = { Owner: 'all', Admin: 'all', Manager: 'team' }
  for (const a of SWK_STAFF_ACCOUNTS) assert.equal(recordVisibility({ email: a.email, role_name: a.roleName }), want[a.roleName] ?? 'own', a.email)
  assert.equal(recordVisibility({ email: 'new@example.com', role_name: 'Advisor', permissions: { crm: ['view'], sales: ['view'] } }), 'own')
  assert.equal(recordVisibility(null), 'own')

  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { scopeSql } = await import('../src/server/domain/deal-scope')
  syncSchema()
  await seedReference()
  const pw = 'SwkRoleVisibility-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
  const app = await buildApp()
  await app.ready()

  const PEOPLE = { owner: 'shabib@swk.properties', admin: 'admin@swk.properties', manager: 'haseeb@swk.properties', rex: 'rex@swk.properties', talha: 'talha@swk.properties', fareed: 'fareed@swk.rent', hr: 'rahaba@swk.properties' }
  type Who = keyof typeof PEOPLE
  const id = Object.fromEntries(Object.entries(PEOPLE).map(([k, e]) => [k, q.val<number>(`SELECT id FROM users WHERE lower(email) = ?`, e)!])) as Record<Who, number>
  const now = new Date().toISOString()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())
  const insert = (t: string, r: Record<string, unknown>) => q.insert(`INSERT INTO ${t} (${Object.keys(r).join(',')}) VALUES (${Object.keys(r).map(() => '?').join(',')})`, ...Object.values(r))

  // One client, lead, opportunity, deal and viewing for each person, plus an unassigned lead the Admin brought in.
  const holders: Who[] = ['owner', 'rex', 'talha', 'fareed']
  const deal = {} as Record<string, number>, lead = {} as Record<string, number>, party = {} as Record<string, number>, viewing = {} as Record<string, number>
  const tower = insert('properties', { property_no: 'P-1', title: 'Marina Tower', status: 'Available', created_at: now, updated_at: now })
  const formA = insert('mandates', { mandate_no: 'M-1', status: 'Active', created_at: now, updated_at: now })
  for (const w of holders) {
    const agent = q.val<number>(`SELECT id FROM agents WHERE lower(email) = ?`, PEOPLE[w]) ?? insert('agents', { agent_no: `T-${w}`, name: w, email: PEOPLE[w], status: 'Active', created_at: now, updated_at: now })
    party[w] = insert('parties', { code: `C-${w}`, name: `Client-${w}`, is_customer: 1, status: 'Active', created_by: id.admin, created_at: now, updated_at: now })
    lead[w] = insert('leads', { lead_no: `L-${w}`, contact_name: `Client-${w}`, company: `Client-${w}`, phone: '+971500000000', status: 'New', owner_id: id[w], created_by: id.admin, next_follow_up: today, created_at: now, updated_at: now })
    insert('opportunities', { opp_no: `O-${w}`, title: `Client-${w}`, stage: 'Qualified', value: 100, owner_id: id[w], created_by: id.admin, created_at: now, updated_at: now })
    deal[w] = insert('jobs', { job_no: `D-${w}`, deal_name: `Client-${w}`, deal_type: 'Sale', job_status: 'Active Mandate', deal_date: today, client_id: party[w], agent_id: agent, created_by: id.admin, created_at: now, updated_at: now })
    viewing[w] = insert('viewings', { viewing_no: `V-${w}`, property_title: `Client-${w}`, meeting_point: 'Dubai Marina', mandate_id: formA, property_id: tower, lead_id: lead[w], agent_id: agent, status: 'Scheduled', scheduled_at: `${today}T23:00`, created_by: id.admin, created_at: now, updated_at: now })
  }
  // Site visit reports, one of them deleted: the map shows a person the same ones as the field reports list.
  for (const [w, gone] of [['owner', null], ['rex', null], ['talha', null], ['talha', now]] as [Who, string | null][])
    insert('forensic_field_reports', { report_no: `R-${w}-${gone ? 'deleted' : 'open'}`, report_type: 'Viewing', visit_date: today, community: 'Dubai Marina', submitted_by_user_id: id[w], submitted_by_name: w, deleted_at: gone, created_at: now, updated_at: now })
  // A secondary home of each person: the owner of the home is a client, and only the stock list without him is for everybody.
  for (const w of holders) insert('secondary_listings', { listing_no: `S-${w}`, project_name: 'Marina Tower', owner_name: `Client-${w}`, comments: `Client-${w}`, status: 'Available', advisor_id: id[w], created_by: id.admin, created_at: now, updated_at: now })
  insert('leads', { lead_no: 'L-new', contact_name: 'Client-new', company: 'Client-new', status: 'New', created_by: id.admin, created_at: now, updated_at: now })
  // A deal's owner_id is the property owner (a client). It must never open the deal to the staff member with the same number.
  q.run(`UPDATE jobs SET owner_id = ? WHERE id = ?`, id.talha, deal.fareed)

  const sees: Record<Who, string[]> = {
    owner: [...holders, 'new'], admin: [...holders, 'new'], manager: ['talha', 'fareed', 'new'],
    rex: ['rex'], talha: ['talha'], fareed: ['fareed'], hr: [],
  }
  const everyone = [...holders, 'new']
  for (const who of Object.keys(PEOPLE) as Who[]) {
    const native = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email: PEOPLE[who], password: pw } })
    assert.equal(native.statusCode, 200, `${who} signs in: ${native.body.slice(0, 200)}`)
    const headers = { authorization: `Bearer ${native.json().token}`, 'x-swk-client': 'native' }
    const check = async (url: string, opts: { method?: 'GET' | 'POST'; payload?: any; mustSee?: boolean } = {}) => {
      const res = await app.inject({ method: opts.method ?? 'GET', url, headers, ...(opts.payload ? { payload: opts.payload } : {}) })
      assert.ok(res.statusCode < 500, `${who} ${url} answered ${res.statusCode}: ${res.body.slice(0, 300)}`)
      if (res.statusCode >= 400) return
      for (const c of everyone) {
        const shown = new RegExp(`Client-${c}\\b`).test(res.body)
        if (!sees[who].includes(c)) assert.ok(!shown, `${who} must not see ${c}'s records at ${url}`)
        else if (opts.mustSee) assert.ok(shown, `${who} must see ${c}'s records at ${url}`)
      }
    }
    for (const url of ['/api/v1/crm/leads', '/api/v1/my-cases', '/api/v1/utilities/search?q=Client', '/api/v1/utilities/excel-export?scope=leads']) await check(url, { mustSee: true })
    for (const url of [
      '/api/v1/dashboard/overview', ...['enquiries', 'deals', 'follow-ups', 'cold-calls', 'viewings', 'commissions', 'tasks'].map(k => `/api/v1/sheets/${k}?from=2000-01-01&to=2099-12-31`), '/api/v1/follow-ups', '/api/v1/follow-ups?scope=team', '/api/v1/utilities/excel-export?scope=deals', '/api/v1/daily-report/sheet', '/api/v1/my-team', '/api/v1/team-day', '/api/v1/pipeline',
      '/api/e/secondary_listings', '/api/e/secondary_listings/lookup?q=Client', '/api/secondary', '/api/e/leads', '/api/e/jobs', '/api/e/opportunities', '/api/e/viewings', '/api/e/parties', `/api/e/leads/lookup?q=Client`, '/api/dashboard', '/api/dashboard/pulse', '/api/search/global?q=Client', '/api/pipeline/12-stage',
      '/api/v1/enquiries?view=all', '/api/v1/enquiries?view=open', '/api/v1/team/people', '/api/v1/team/reports', ...holders.map(c => `/api/v1/team/activity/${id[c]}?days=30`),
      '/api/agency-hub/overview', '/api/client-vault', '/api/mortgage-desk/overview', '/api/command-center/overview', `/api/reports/job_register?from=2020-01-01&to=2099-01-01`, '/api/reports/customer_profitability?from=2020-01-01&to=2099-01-01',
      '/api/calendar?from=2020-01-01&to=2099-01-01', '/api/v1/documents', '/api/home/insights', '/api/maps/overview', '/api/maps/overview?include_team=1', ...holders.map(c => `/api/finance/statement/${party[c]}`),
    ]) await check(url)
    await check('/api/search/unified', { method: 'POST', payload: { q: 'Client', scope: 'all' } })
    for (const c of holders) {
      for (const url of [`/api/e/leads/${lead[c]}`, `/api/e/jobs/${deal[c]}`]) {
        const code = (await app.inject({ method: 'GET', url, headers })).statusCode
        if (!sees[who].includes(c)) assert.ok(code >= 400 && code < 500, `${who} must not open ${url} (${code})`)
        else if (!['talha', 'fareed'].includes(who)) assert.equal(code, 200, `${who} opens ${url}`)
      }
      const log = await app.inject({ method: 'POST', url: '/api/v1/followups/log', headers, payload: { entity: 'lead', recordId: lead[c], outcomeNote: 'Called' } })
      assert.equal(log.statusCode, sees[who].includes(c) ? 200 : 403, `${who} logs a follow-up on ${c}'s lead`)
    }
    // The live map: the same viewings and site visit reports as their lists, and no check-in on a viewing the person may not open.
    const map = (await app.inject({ method: 'GET', url: '/api/maps/overview', headers })).json()
    const reports = (await app.inject({ method: 'GET', url: '/api/field-reports', headers })).json()
    const numbers = (rows: any[]) => rows.map(r => r.report_no).sort()
    assert.deepEqual(numbers(map.forensic_reports), numbers(reports.rows), `${who}'s site visit reports on the map`)
    if (['owner', 'admin', 'manager', 'rex'].includes(who)) {
      assert.deepEqual(map.viewings.map((v: any) => v.lead_name).sort(), holders.filter(c => sees[who].includes(c)).map(c => `Client-${c}`).sort(), `${who}'s viewings on the map`)
    }
    for (const c of holders) {
      const before = q.val(`SELECT checkin_lat FROM viewings WHERE id = ?`, viewing[c])
      const lat = 25 + Object.keys(PEOPLE).indexOf(who) / 100
      const pin = await app.inject({ method: 'POST', url: '/api/maps/pin', headers, payload: { entity: 'viewings', id: viewing[c], lat, lng: 55.2 } })
      const may = ['owner', 'admin', 'manager', 'rex'].includes(who) && sees[who].includes(c)
      assert.equal(pin.statusCode, may ? 200 : who === 'rex' || who === 'manager' ? 404 : 403, `${who} pins ${c}'s viewing: ${pin.body.slice(0, 200)}`)
      if (!may) assert.equal(q.val(`SELECT checkin_lat FROM viewings WHERE id = ?`, viewing[c]), before, `${who} must not change ${c}'s viewing`)
    }
  }
  assert.match(scopeSql({ id: 5, email: PEOPLE.talha }, 'SELECT l.id FROM leads l LEFT JOIN users u ON u.id = l.owner_id'), /FROM \(SELECT \* FROM leads WHERE .+\) l LEFT JOIN users u/)
  await app.close()
  console.log('role-visibility: every account sees only what its role allows')
  process.exit(0)
}
main().catch(e => { console.error(e); process.exit(1) })
