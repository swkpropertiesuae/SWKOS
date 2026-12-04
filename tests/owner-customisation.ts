// Owner-only customisation, home board, sticky notes, commission payments, warnings, portal listings, custom invoices.
import { signInReady } from './login-ready'
const BASE = process.env.BASE_URL ?? 'http://localhost:8080'
const H = { 'content-type': 'application/json', 'x-swk-client': 'web' }
async function login(email: string, password: string) {
  await signInReady(BASE, { email, password })
  const r = await signInReady(BASE, { email, password })
  const cookie = r.headers.get('set-cookie')?.split(';')[0]
  if (!r.ok) throw new Error('login ' + email + ' ' + await r.text())
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; d: any }> => { const res = await fetch(BASE + path, { method, headers: { ...H, cookie: cookie ?? '' }, body: body === undefined ? undefined : JSON.stringify(body) }); let d: any; try { d = await res.json() } catch { d = null } return { status: res.status, d } }
}
let fails = 0; const ok = (n: string, c: unknown, x?: unknown) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x).slice(0, 300))); if (!c) fails++ }
const owner = await login('shabib@swk.properties', process.env.OWNER_PASSWORD || 'Shabib@swk.properties')
const admin = await login('admin@swk.properties', process.env.ADMIN_PASSWORD || 'Admin@swk.properties')

let m = await owner('GET', '/api/meta'); ok('owner meta canCustomise', m.d.canCustomise === true)
m = await admin('GET', '/api/meta'); ok('admin meta canCustomise false', m.d.canCustomise === false)
// custom fields owner-only
let r = await admin('POST', '/api/e/custom_fields', { entity: 'leads', name: 'x_field', label: 'X', type: 'text' }); ok('admin cannot add custom field', r.status === 403, r)
r = await owner('POST', '/api/e/custom_fields', { entity: 'leads', name: 'Budget Band', label: 'Budget band', type: 'select', options: 'Under 1M, 1-3M, 3M+', section: 'Qualification extras', show_in_list: true })
ok('owner adds custom field to new section', r.status === 200 || r.status === 201, r)
r = await owner('POST', '/api/e/custom_fields', { entity: 'leads', name: 'company', label: 'dup', type: 'text' }); ok('builtin name collision rejected', r.status === 400, r)
m = await owner('GET', '/api/meta'); const leads = m.d.entities.find((e: any) => e.key === 'leads')
ok('custom field in meta with section+list', leads.customFieldDefs.some((f: any) => f.name === 'budget_band' && f.section === 'Qualification extras' && f.list), leads.customFieldDefs)
ok('every entity supports custom fields', m.d.entities.filter((e: any) => !e.child).every((e: any) => e.customFields || e.key === 'custom_fields'))
// layout override
r = await admin('PUT', '/api/owner/entity-layouts/leads', { labels: { name: 'Client' } }); ok('admin cannot change screen layout', r.status === 403, r)
const firstNonReq = leads.fields.find((f: any) => !f.required && !f.hidden && f.list)
r = await owner('PUT', '/api/owner/entity-layouts/leads', { labels: { [leads.fields[0].name]: 'Renamed field' }, hideForm: [], hideList: [firstNonReq.name], showList: [], sections: {} })
ok('owner saves layout', r.status === 200, r)
m = await admin('GET', '/api/meta'); const leads2 = m.d.entities.find((e: any) => e.key === 'leads')
ok('layout applies to everyone', leads2.fields[0].label === 'Renamed field' && leads2.fields.find((f: any) => f.name === firstNonReq.name).list === false)
// lists & sections owner only
r = await admin('POST', '/api/lists', { name: 'Admin list', fields: [{ key: 'a', label: 'A', type: 'text' }] }); ok('admin cannot define a list', r.status === 403, r)
// ui theme owner only
r = await admin('PUT', '/api/auth/ui-preferences', { pinning: { dockPosition: 'left' } }); ok('admin cannot customise UI', r.status === 403, r)
// warnings
r = await admin('POST', '/api/e/employee_warnings', { employee_name: 'Test Person', level: 'First written warning', category: 'Attendance & punctuality', issue_date: '2026-12-01', description: 'Late 3 times' }); ok('admin cannot issue warning', r.status === 403, r)
r = await owner('POST', '/api/e/employee_warnings', { employee_name: 'Test Person', level: 'First written warning', category: 'Attendance & punctuality', issue_date: '2026-12-01', description: 'Late 3 times' })
ok('owner issues warning, numbered', (r.status === 200 || r.status === 201) && /^WRN-/.test(r.d.warning_no) && r.d.issued_by_name, r)
// commissions & payments
let ag = await owner('POST', '/api/e/agents', { name: 'Fareed Test', dld_broker_id: 'BRN-99001', department_division: 'Leasing', email: 'fareed@swk.rent' })
ok('agent created', ag.status === 200 || ag.status === 201, ag)
let c = await owner('POST', '/api/e/agent_commissions', { agent_id: ag.d.id, source_type: 'Lease', gross_commission: 10000, third_party_a2a_share: 2000, transaction_date: '2026-12-01', status: 'Approved' })
ok('commission created 50/50 of net pool', c.d.agent_share === 4000 && c.d.brokerage_share === 4000, c.d)
r = await owner('POST', '/api/e/commission_payments', { commission_id: c.d.id, amount: 5000, payment_date: '2026-12-01', method: 'Bank transfer to agent IBAN' }); ok('overpayment rejected', r.status === 400, r)
r = await owner('POST', '/api/e/commission_payments', { commission_id: c.d.id, amount: 1500, payment_date: '2026-12-01', method: 'Bank transfer to agent IBAN' }); ok('part payment ok', r.d?.payment_no?.startsWith('CPY-') && r.d.agent_id === ag.d.id, r)
r = await owner('POST', '/api/e/commission_payments', { commission_id: c.d.id, amount: 2500, payment_date: '2026-12-02', method: 'Company cheque' })
let c2 = await owner('GET', `/api/e/agent_commissions/${c.d.id}`); ok('full payment marks commission Paid', c2.d.status === 'Paid' && c2.d.paid_date === '2026-12-02', c2.d)
// portal listing with agent name auto-link
r = await owner('POST', '/api/e/portal_listings', { portal: 'Bayut', title: '2BR Marina view', agent_name: 'Fareed Test', price: 1850000, community: 'Dubai Marina', status: 'Live', leads: 4 })
ok('listing links agent by name', r.d?.agent_id === ag.d.id, r)
// custom invoice totals server-side
r = await owner('POST', '/api/e/custom_invoices', { doc_type: 'Tax Invoice', invoice_date: '2026-12-01', currency: 'USD', ex_rate: 3.6725, bill_to_company: 'Acme LLC', subtotal: 1, total: 1, data: { discount: 100, lines: [{ description: 'Commission', qty: 1, rate: 1000, vat_pct: 5 }, { description: 'Admin', qty: 2, rate: 50, vat_pct: 0 }] } })
const usdInv = r.d
ok('invoice totals recomputed (1000+100-100 disc; VAT pro-rata)', r.d?.subtotal === 1000 && Math.abs(r.d.vat_total - 45.45) < 0.01 && Math.abs(r.d.total - 1045.45) < 0.01 && /^SWK-INV-/.test(r.d.invoice_no), r.d)
r = await owner('POST', '/api/e/custom_invoices', { doc_type: 'Tax Invoice', invoice_date: '2026-12-01', currency: 'EUR', ex_rate: 0, bill_to_company: 'X', data: { lines: [] } }); ok('foreign invoice needs AED rate', r.status === 400, r)
// tasks + board + notes
const users = (await owner('GET', '/api/e/users?pageSize=50')).d.rows
const fareed = users.find((u: any) => /fareed/i.test(u.email))
r = await owner('POST', '/api/e/tasks', { title: 'Call landlord', assignee_id: fareed.id, due_date: '2026-12-01', status: 'To do' }); ok('task assigned', r.status < 300, r)
r = await owner('GET', '/api/home/tasks'); ok('task feed has from→to', r.d.tasks.some((t: any) => t.from_name === 'Shabib Siraj' && t.to_id === fareed.id), r.d.tasks?.[0])
r = await owner('GET', '/api/home/board'); const leasing = r.d.departments.find((d: any) => d.key === 'LEASING')
ok('board places Fareed in Leasing via agent record', leasing?.staff.some((s: any) => s.user_id === fareed.id && s.closings_mtd === 1), r.d.departments.map((d: any) => [d.key, d.staff.map((s: any) => s.name)]))
r = await admin('PUT', '/api/home/board/assign', { user_id: fareed.id, dept: 'OFFPLAN' }); ok('admin cannot move departments', r.status === 403)
r = await owner('PUT', '/api/home/board/assign', { user_id: fareed.id, dept: 'OFFPLAN' }); ok('owner moves staff', r.d.departments.find((d: any) => d.key === 'OFFPLAN').staff.some((s: any) => s.user_id === fareed.id))
r = await owner('POST', '/api/home/notes', { title: 'Team meeting', body: '10:30 in the board room', kind: 'alarm', remind_at: '2026-12-01T10:30', repeat: 'weekdays', broadcast: true, color: 'pink' }); ok('owner broadcasts alarm', r.status === 201 && r.d.broadcast, r)
const nid = r.d.id
r = await admin('GET', '/api/home/notes'); ok('admin sees broadcast', r.d.notes.some((n: any) => n.id === nid))
r = await admin('PUT', `/api/home/notes/${nid}`, { title: 'hacked' }); ok('only author edits', r.status === 403)
r = await admin('PUT', `/api/home/notes/${nid}`, { done: true }); ok('recipient ticks done for self', r.d.done === true)
r = await owner('GET', '/api/home/notes'); ok('done is per person', r.d.notes.find((n: any) => n.id === nid).done === false)
r = await owner('POST', '/api/home/notes', { title: 'x', kind: 'alert' }); ok('alert needs a time', r.status === 400)
r = await owner('POST', '/api/home/notes', { title: 'Office closes early today', kind: 'note', broadcast: true, color: 'blue' }); ok('owner sends a note to everyone', r.status === 201, r)
r = await admin('GET', '/api/notifications'); ok('everyone is told about a team note at once', r.d.rows.some((x: any) => /Note for everyone from Shabib Siraj/.test(x.title) && /Office closes early/.test(x.body)), r.d.rows.slice(0, 3))
const adminUser = users.find((u: any) => /^admin@/i.test(u.email))
r = await owner('POST', '/api/home/notes', { title: 'Call the landlord', kind: 'alert', remind_at: '2030-01-15T10:30', for_user_id: adminUser.id, color: 'pink' }); ok('owner sends an urgent alert to one person', r.status === 201 && r.d.for_user_id === adminUser.id, r)
r = await admin('GET', '/api/notifications'); ok('the person is told with the time in plain words', r.d.rows.some((x: any) => x.title === 'Urgent alert from Shabib Siraj' && /Call the landlord · .*at 10:30 AM/.test(x.body)), r.d.rows.slice(0, 3))
// brokerage dashboard (Corbel UI) live figures
r = await owner('GET', '/api/home/insights')
ok('insights live for the Owner', r.status === 200 && r.d.live === true && r.d.revenue.leasing.cur.length === 12 && r.d.kpi.leasing.closed === 1 && Array.isArray(r.d.deals), r.d?.kpi)
ok('closed lease commission counted as leasing revenue', r.d.revenue.leasing.cur.reduce((a: number, b: number) => a + b, 0) === 8)
// Invoice Designer → ledger + VAT
r = await admin('POST', `/api/finance/custom-invoices/${usdInv.id}/post`, {}); ok('posting is refused without a company TRN or rights', r.status === 400 || r.status === 403, r)
await owner('PUT', '/api/admin/settings', { company_trn: '100123456700003' })
r = await owner('POST', `/api/finance/custom-invoices/${usdInv.id}/post`, {})
ok('custom invoice posted to the ledger', r.status === 200 && r.d.invoice_id, r)
const led = await owner('GET', `/api/e/invoices/${r.d.invoice_id}`)
ok('ledger invoice carries the SWK-INV number and is posted', led.d?.custom_no === usdInv.invoice_no && /posted/i.test(String(led.d?.status)), led.d)
r = await owner('POST', `/api/finance/custom-invoices/${usdInv.id}/post`, {}); ok('cannot post twice', r.status === 400 || r.status === 409, r)
r = await owner('GET', `/api/e/custom_invoices/${usdInv.id}`)
const posted = r.d
r = await owner('PUT', `/api/e/custom_invoices/${usdInv.id}`, { bill_to_company: 'Changed LLC', version: posted.version }); ok('posted invoice locked', r.status === 400, r)
r = await owner('POST', '/api/e/custom_invoices', { doc_type: 'Proforma Invoice', invoice_date: '2026-12-01', bill_to_company: 'Pro LLC', data: { lines: [{ description: 'Fee', qty: 1, rate: 100, vat_pct: 5 }] } })
r = await owner('POST', `/api/finance/custom-invoices/${r.d.id}/post`, {}); ok('proforma is not posted', r.status === 400, r)
// staff acknowledge their own warning
const emp = await owner('POST', '/api/e/employees', { name: 'Admin Staff', email: 'admin@swk.properties' })
if (emp.status < 300) {
  const w = await owner('POST', '/api/e/employee_warnings', { employee_id: emp.d.id, employee_name: 'Admin Staff', level: 'First written warning', category: 'Conduct & behaviour', issue_date: '2026-12-01', description: 'Test letter' })
  let mw = await admin('GET', '/api/my/warnings'); ok('staff see their own warning', mw.d?.warnings?.some((x: any) => x.id === w.d.id && x.status === 'Issued'), mw)
  r = await admin('POST', `/api/my/warnings/${w.d.id}/acknowledge`, { response: 'Understood', dispute: false })
  ok('staff acknowledge', r.status === 200 && r.d.warnings.find((x: any) => x.id === w.d.id)?.status === 'Acknowledged by employee', r)
  r = await admin('POST', `/api/my/warnings/${w.d.id}/acknowledge`, { response: 'again', dispute: true }); ok('cannot respond twice', r.status >= 400, r)
  mw = await owner('GET', '/api/my/warnings'); ok('others cannot see the letter', !mw.d?.warnings?.some((x: any) => x.id === w.d.id), mw)
  const n = await owner('GET', '/api/notifications'); ok('owner told of the acknowledgement', n.d.rows.some((x: any) => /acknowledg/i.test(x.title + x.body)), n.d.rows.slice(0, 3))
} else ok('employee created for the warning test', false, emp)
// brokerage targets: Owner setting
r = await admin('PUT', '/api/brokerage/targets', { perAgent: 3, minimum: 1, sales: null, leasing: null }); ok('admin cannot set targets', r.status === 403, r)
r = await owner('PUT', '/api/brokerage/targets', { perAgent: 3, minimum: 1, sales: 25, leasing: null }); ok('owner sets targets', r.status === 200, r)
r = await owner('GET', '/api/home/insights')
ok('targets follow the setting', r.d.closedTarget.sales === 25 && r.d.closedTarget.leasing === Math.max(1, 3 * r.d.activeAgents.leasing) && r.d.closedTarget.all === r.d.closedTarget.sales + r.d.closedTarget.leasing, [r.d.closedTarget, r.d.activeAgents])
await owner('PUT', '/api/brokerage/targets', { perAgent: 2, minimum: 2, sales: null, leasing: null })
// phone push alarms: the server sends a notification for a due alert even with no browser open
const soon = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 16)
r = await owner('POST', '/api/home/notes', { title: 'Push alarm check', body: 'server side', kind: 'alert', remind_at: soon, repeat: 'none', broadcast: true, color: 'blue' })
let pushed = false
for (let i = 0; i < 16 && !pushed; i++) { await new Promise(res => setTimeout(res, 5000)); const n = await admin('GET', '/api/notifications'); pushed = n.d.rows.some((x: any) => x.title.includes('Push alarm check')) }
ok('alert pushed to staff by the server', pushed, 'no notification within 80 s')
console.log(fails ? `${fails} FAILED` : 'ALL OWNER CUSTOMISATION & HOME BOARD TESTS PASSED')
process.exit(fails ? 1 : 0)
