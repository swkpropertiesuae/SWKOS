import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const createdTmp = !process.env.DATA_DIR
const tmpDir = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'swk-rex-haseeb-'))
process.env.DATA_DIR = tmpDir
process.env.APP_SECRET = process.env.APP_SECRET || 'test-swk-rex-haseeb-hierarchy-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { mainDb, q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference, ensureHardcodedSwkStaffAccounts } = await import('../src/server/seed')
  const { hashPassword, loadUser } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  const { sendOwner1030AttendanceReport } = await import('../src/server/routes/swk-ops')
  const { leadershipUserIds, liveRoster, dailyPlanSweep, reportSubmittedOrExempt } = await import('../src/server/domain/dailyplan')
  const { buildBoard } = await import('../src/server/routes/home-board')
  const { computeRbacRoleTier, isToolAllowedForUser } = await import('../src/server/ai/policy')
  const { SWK_TEAM_PROFILES } = await import('../src/shared/swk-team-profiles')
  const {
    CANONICAL_ELEVATED_EMAILS,
    SWK_STAFF_ACCOUNTS,
    canAccessCrmVault,
    canAccessDocumentTemplates,
    canAccessFieldLiveMap,
    canAccessMasterLog,
    canAccessShabibsCorner,
    canAccessSwkAdminLogic,
    canPrintReceptionQr,
    canViewEmployeeRecords,
    isFullAccessSwkUser,
    isIndependentExecutiveUser,
    isManagerSwkUser,
    isRestrictedStaffUser,
  } = await import('../src/shared/swk-staff-access')

  syncSchema()
  await seedReference()

  const pw = 'SwkHierarchyTest-2026!'
  const setPw = (email: string) => {
    const uid = q.val<number>(`SELECT id FROM users WHERE lower(email) = ? AND deleted_at IS NULL`, email.toLowerCase())!
    assert.ok(uid, `Missing seeded user ${email}`)
    q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`, hashPassword(pw), uid)
    return uid
  }

  const ownerId = setPw('shabib@swk.properties')
  const adminId = setPw('admin@swk.properties')
  const haseebId = setPw('haseeb@swk.properties')
  const rexId = setPw('rex@swk.properties')
  setPw('talha@swk.properties')
  setPw('saifullah@swk.properties')
  setPw('rahaba@swk.properties')

  // 1. Canonical elevated list: ONLY Shabib, Admin, and sole Manager Haseeb
  assert.deepEqual(
    [...CANONICAL_ELEVATED_EMAILS].sort(),
    ['admin@swk.properties', 'haseeb@swk.properties', 'shabib@swk.properties'],
    'CANONICAL_ELEVATED_EMAILS must include ONLY Shabib, Admin, and Haseeb (NOT Rex)',
  )

  // 2. Hardcoded roles & predicates for Haseeb vs Rex
  const haseeb = loadUser(haseebId)!
  const rex = loadUser(rexId)!
  assert.equal(haseeb.role_name, 'Manager', 'Haseeb must be hardcoded as Manager')
  assert.equal(isManagerSwkUser(haseeb), true, 'isManagerSwkUser(haseeb) must be true')
  assert.equal(isFullAccessSwkUser(haseeb), true, 'Haseeb must have full operational access')
  assert.equal(canPrintReceptionQr(haseeb), true)
  assert.equal(canAccessCrmVault(haseeb), true)
  assert.equal(canAccessFieldLiveMap(haseeb), true)
  assert.equal(canAccessSwkAdminLogic(haseeb), true)
  assert.equal(canViewEmployeeRecords(haseeb), true)

  assert.equal(rex.role_name, 'Independent', 'Rex must be hardcoded as Independent (NOT Manager)')
  assert.equal(isManagerSwkUser(rex), false, 'Rex must NEVER be treated as Manager')
  assert.equal(isIndependentExecutiveUser(rex), true, 'Rex must be identified as Independent')
  assert.equal(isRestrictedStaffUser(rex), false, 'Rex must NOT be clamped to Restricted Staff')
  assert.equal(isFullAccessSwkUser(rex), false, 'Rex must NOT have full company operational/admin access')
  assert.equal(canPrintReceptionQr(rex), false)
  assert.equal(canAccessCrmVault(rex), false)
  assert.equal(canAccessFieldLiveMap(rex), false)
  assert.equal(canAccessSwkAdminLogic(rex), false)
  assert.equal(canViewEmployeeRecords(rex), false)
  assert.equal(canAccessMasterLog(rex), false)
  assert.equal(canAccessShabibsCorner(rex), false)
  assert.equal(canAccessDocumentTemplates(rex), false)

  // 3. ZERO mention of UK / United Kingdom / Overseas on Rex's profile, account, DB user or employee row
  const ukRe = /\b(uk|united kingdom|overseas|british)\b/i
  const rexAcc = SWK_STAFF_ACCOUNTS.find(a => a.email === 'rex@swk.properties')!
  assert.ok(rexAcc)
  assert.equal(rexAcc.roleName, 'Independent')
  assert.equal(rexAcc.controlledBy, undefined, 'Rex must not be controlledBy Manager Haseeb')
  assert.ok(!ukRe.test(rexAcc.designation), `Rex account designation must not mention UK: ${rexAcc.designation}`)
  assert.ok(!/manager/i.test(rexAcc.designation), `Rex account designation must not mention Manager: ${rexAcc.designation}`)

  const rexTeamProfile = SWK_TEAM_PROFILES.find(p => p.slug === 'mohammed-islam-rex')!
  assert.ok(rexTeamProfile)
  assert.equal(rexTeamProfile.email, 'rex@swk.properties')
  const rexProfileBlob = [
    rexTeamProfile.title,
    rexTeamProfile.bio,
    rexTeamProfile.experience,
    ...(rexTeamProfile.specialties || []),
  ].join(' | ')
  assert.ok(!ukRe.test(rexProfileBlob), `Rex team profile must not mention UK/Overseas: ${rexProfileBlob}`)
  assert.ok(!/manager/i.test(rexTeamProfile.title), `Rex team profile title must not say Manager: ${rexTeamProfile.title}`)

  const rexUserRow = q.get<any>(`SELECT designation FROM users WHERE id = ?`, rexId)!
  const rexEmpRow = q.get<any>(`SELECT id, designation, manager_id FROM employees WHERE user_id = ? AND deleted_at IS NULL`, rexId)!
  assert.ok(!ukRe.test(String(rexUserRow.designation || '')), `users.designation must not mention UK: ${rexUserRow.designation}`)
  assert.ok(!ukRe.test(String(rexEmpRow.designation || '')), `employees.designation must not mention UK: ${rexEmpRow.designation}`)
  assert.equal(rexEmpRow.manager_id, null, 'Rex employee record must have manager_id = NULL (independent of Haseeb)')

  // 4. Reporting hierarchy: Haseeb -> Owner Shabib; All Operational Staff -> Haseeb; Rex -> NULL
  const shabibEmpId = q.val<number>(`SELECT id FROM employees WHERE emp_no = 'EMP-OWNER' AND deleted_at IS NULL`)!
  const haseebEmp = q.get<any>(`SELECT id, manager_id FROM employees WHERE emp_no = 'EMP-HASEEB' AND deleted_at IS NULL`)!
  assert.equal(haseebEmp.manager_id, shabibEmpId, 'Haseeb must report directly to Owner Shabib')

  for (const staffEmpNo of ['EMP-TALHA', 'EMP-FAREED', 'EMP-SHAHID', 'EMP-UMAR', 'EMP-SAIFULLAH', 'EMP-SANKETH', 'EMP-RAHABA']) {
    const emp = q.get<any>(`SELECT emp_no, manager_id FROM employees WHERE emp_no = ? AND deleted_at IS NULL`, staffEmpNo)!
    assert.ok(emp, `Missing operational staff employee ${staffEmpNo}`)
    assert.equal(emp.manager_id, haseebEmp.id, `${staffEmpNo} must report to Operations Manager Mohammad Haseeb`)
  }

  // 5. Leadership alerts & operational supervision exclude Rex completely
  const leaders = leadershipUserIds()
  assert.ok(leaders.includes(ownerId), 'Owner must be in leadershipUserIds')
  assert.ok(leaders.includes(adminId), 'Admin must be in leadershipUserIds')
  assert.ok(leaders.includes(haseebId), 'Manager Haseeb must be in leadershipUserIds')
  assert.ok(!leaders.includes(rexId), 'Independent profile Rex must NEVER be in leadershipUserIds')

  // 10:30 AM Attendance report must exclude Rex completely
  const report1030 = await sendOwner1030AttendanceReport()
  const all1030Names = [
    ...report1030.summary.onTime,
    ...report1030.summary.fieldCheckIn,
    ...report1030.summary.lateAfter1005,
    ...report1030.summary.absentOrUnaccounted,
    ...report1030.summary.onLeave,
  ].join(' | ')
  assert.ok(!/rex|mohammed islam/i.test(all1030Names), `10:30 AM attendance report must exclude Rex, got: ${all1030Names}`)
  assert.ok(!/rex|mohammed islam/i.test(report1030.text), '10:30 AM attendance message text must exclude Rex')

  // Live roster & daily report tracking must exclude Rex completely
  const roster = liveRoster(undefined, haseeb)
  assert.ok(!roster.some(r => r.user_id === rexId || r.emp_no === 'EMP-REX'), 'liveRoster must exclude Independent profile Rex')
  assert.equal(reportSubmittedOrExempt(rexId), true, 'Rex must be exempt from mandatory staff daily report checks')

  // Simulate post-closing dailyPlanSweep on a weekday (Wednesday) and verify Rex gets NO reminder and NO escalation
  const beforeNotifs = q.val<number>(`SELECT COUNT(*) FROM notifications WHERE user_id = ?`, rexId) ?? 0
  dailyPlanSweep('2026-12-09T18:45:00')
  dailyPlanSweep('2026-12-09T19:45:00')
  const afterNotifs = q.val<number>(`SELECT COUNT(*) FROM notifications WHERE user_id = ?`, rexId) ?? 0
  assert.equal(afterNotifs, beforeNotifs, 'Rex must not receive staff daily-report reminders')
  const overdueLeaderBody = q.val<string>(`SELECT body FROM notifications WHERE user_id = ? AND dedupe_key LIKE 'dr-overdue-2026-12-09%' LIMIT 1`, haseebId) || ''
  assert.ok(!/rex|EMP-REX/i.test(overdueLeaderBody), `Daily-report overdue escalation to Haseeb must exclude Rex: ${overdueLeaderBody}`)

  // Home Board departments & management supervision must exclude Rex
  const board = buildBoard(haseeb)
  const boardUserIds = [
    ...board.management.map(m => m.user_id),
    ...board.departments.flatMap(d => d.staff.map(s => s.user_id)),
  ]
  assert.ok(!boardUserIds.includes(rexId), 'Home Board departments and management must exclude Rex')
  assert.ok(board.management.some(m => m.user_id === haseebId), 'Haseeb must appear in Home Board management')

  // 6. AI policy check for Independent role
  assert.equal(computeRbacRoleTier(rex), 'Independent')
  assert.equal(isToolAllowedForUser(rex, 'search_deals'), true)
  assert.equal(isToolAllowedForUser(rex, 'list_leads'), true)
  assert.equal(isToolAllowedForUser(rex, 'pipeline_summary'), true)
  assert.equal(isToolAllowedForUser(rex, 'overdue_invoices'), false, 'Rex AI must not read company invoices')
  assert.equal(isToolAllowedForUser(rex, 'bills_due'), false, 'Rex AI must not read supplier bills')
  assert.equal(isToolAllowedForUser(rex, 'my_attendance_status'), false, 'Rex AI must not track staff attendance')

  // 7. Live HTTP API verification (Web + Mobile v1)
  const app = await buildApp()
  let ipSeq = 120
  const loginWeb = async (email: string) => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: `10.10.20.${ipSeq++}`,
      payload: { email, password: pw },
    })
    assert.equal(r.statusCode, 200, `Web login failed for ${email}: ${r.body}`)
    const setCookie = r.headers['set-cookie']
    const cookieStr = Array.isArray(setCookie) ? setCookie.map(c => c.split(';')[0]).join('; ') : String(setCookie).split(';')[0]
    assert.ok(cookieStr, `Missing cookie for ${email}`)
    return cookieStr
  }

  const loginMobile = async (email: string) => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: `10.10.30.${ipSeq++}`,
      payload: { email, password: pw },
    })
    assert.equal(r.statusCode, 200, `Mobile login failed for ${email}: ${r.body}`)
    return r.json() as any
  }

  const haseebCookie = await loginWeb('haseeb@swk.properties')
  const rexCookie = await loginWeb('rex@swk.properties')

  // Verify Haseeb has full Operations Manager API access
  for (const url of [
    '/api/swk-ops/reception-token',
    '/api/swk-ops/recycle-bin',
    '/api/swk-ops/attendance-control',
    '/api/command-center/overview',
    '/api/e/employees',
  ]) {
    const r = await app.inject({ method: 'GET', url, headers: { cookie: haseebCookie } })
    assert.equal(r.statusCode, 200, `Operations Manager Haseeb must access ${url}, got ${r.statusCode}: ${r.body}`)
  }
  const cmdCenter = (await app.inject({ method: 'GET', url: '/api/command-center/overview', headers: { cookie: haseebCookie } })).json() as any
  assert.ok(
    !cmdCenter.attendance.board.some((b: any) => /rex|mohammed islam/i.test(String(b.name))),
    'Command Center attendance board must exclude Rex',
  )

  // Verify Rex is BLOCKED (403) on ALL company operational/admin/HR/finance routes
  for (const url of [
    '/api/swk-ops/reception-token',
    '/api/swk-ops/recycle-bin',
    '/api/swk-ops/attendance-control',
    '/api/command-center/overview',
    '/api/crm-vault/properties',
    '/api/field-gps/live',
    '/api/e/employees',
    '/api/e/payslips',
    '/api/e/expenses',
    '/api/e/invoices',
    '/api/e/bills',
    '/api/admin/settings',
  ]) {
    const r = await app.inject({ method: 'GET', url, headers: { cookie: rexCookie } })
    assert.equal(r.statusCode, 403, `Independent profile Rex MUST be blocked (403) on ${url}, got ${r.statusCode}`)
  }

  // Verify Rex is ALLOWED (200) on ALL major brokerage & advisory routes
  const rexDash = await app.inject({ method: 'GET', url: '/api/dashboard', headers: { cookie: rexCookie } })
  assert.equal(rexDash.statusCode, 200)
  assert.equal(rexDash.json().role_profile, 'independent', 'Dashboard role_profile for Rex must be independent')

  for (const url of [
    '/api/e/leads',
    '/api/e/parties',
    '/api/e/jobs',
    '/api/e/properties',
    '/api/e/units',
    '/api/e/mandates',
    '/api/e/viewings',
    '/api/e/offers',
    '/api/e/sales_contracts',
    '/api/e/leases',
    '/api/e/kyc_checks',
    '/api/e/tasks',
    '/api/e/communities',
    '/api/e/developers',
    '/api/pipeline/12-stage',
    '/api/client-vault',
    '/api/ai/status',
    '/api/chat/threads',
  ]) {
    const r = await app.inject({ method: 'GET', url, headers: { cookie: rexCookie } })
    assert.equal(r.statusCode, 200, `Independent profile Rex MUST have access (200) to ${url}, got ${r.statusCode}: ${r.body}`)
  }

  // 8. Mobile v1 verification for Haseeb vs Rex
  const haseebMob = await loginMobile('haseeb@swk.properties')
  const rexMob = await loginMobile('rex@swk.properties')

  assert.equal(haseebMob.user.role, 'OPERATIONS_MANAGER')
  assert.equal(haseebMob.capabilities.pipelineScope, 'ALL')
  assert.equal(haseebMob.capabilities.canApprove, true)
  assert.equal(haseebMob.capabilities.canViewFieldGpsAll, true)

  assert.equal(rexMob.user.role, 'INDEPENDENT')
  assert.equal(rexMob.user.isIndependent, true)
  assert.equal(rexMob.capabilities.pipelineScope, 'ALL', 'Rex mobile must have ALL major brokerage pipeline scope')
  assert.equal(rexMob.capabilities.canApprove, false, 'Rex mobile must NOT have operational approval rights')
  assert.equal(rexMob.capabilities.canViewFieldGpsAll, false, 'Rex mobile must NOT view all-staff field GPS')
  assert.ok(!ukRe.test(String(rexMob.user.designation || '')), 'Rex mobile designation must not mention UK')

  const haseebMobHeaders = { authorization: `Bearer ${haseebMob.token}`, 'x-swk-client': 'native' }
  const rexMobHeaders = { authorization: `Bearer ${rexMob.token}`, 'x-swk-client': 'native' }

  const rexMobOv = await app.inject({
    method: 'GET',
    url: '/api/v1/dashboard/overview',
    headers: rexMobHeaders,
  })
  assert.equal(rexMobOv.statusCode, 200, rexMobOv.body)
  const rexOvJson = rexMobOv.json() as any
  assert.deepEqual(rexOvJson.pendingApprovals, [], 'Rex mobile overview must not return operational approvals')
  assert.equal(rexOvJson.kpis.activeFieldVisitsCount, 0, 'Rex mobile overview must not expose operational field visits count')
  const rexSummaryEntry = rexOvJson.teamTaskSummary.find((m: any) => m.userId === String(rexId))
  assert.equal(rexSummaryEntry?.isIndependent, true, 'Rex entry in teamTaskSummary must be flagged isIndependent=true')
  const nonIndCount = rexOvJson.teamTaskSummary.filter((m: any) => !m.isIndependent).length
  assert.equal(rexOvJson.kpis.totalStaffCount, nonIndCount, 'totalStaffCount must exclude Independent profile Rex')

  // Rex mobile allowed on brokerage endpoints, blocked on operational admin/export/settings endpoints
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/pipeline/cases', headers: rexMobHeaders })).statusCode, 200)
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/crm/leads', headers: rexMobHeaders })).statusCode, 200)
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/settings/livekit', headers: rexMobHeaders })).statusCode, 403)
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/utilities/master-backup-excel', headers: rexMobHeaders })).statusCode, 403)
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/settings/livekit', headers: haseebMobHeaders })).statusCode, 200)

  // 9. Idempotent migration test: simulate legacy DB where Rex was Manager + UK title + under Shabib, and operational staff were under Shabib
  const managerRoleId = q.val<number>(`SELECT id FROM roles WHERE name = 'Manager'`)!
  q.run(`UPDATE users SET role_id = ?, designation = 'Assistant Director · UK & Dubai Advisory' WHERE id = ?`, managerRoleId, rexId)
  q.run(`UPDATE employees SET designation = 'Assistant Director · UK & Dubai Advisory', manager_id = ? WHERE user_id = ?`, shabibEmpId, rexId)
  q.run(`UPDATE employees SET manager_id = ? WHERE emp_no = 'EMP-TALHA'`, shabibEmpId)
  q.run(`DELETE FROM settings WHERE key = 'seed:swk_rex_independent_haseeb_mgr_v1'`)

  ensureHardcodedSwkStaffAccounts()

  const migratedRexUser = q.get<any>(`SELECT u.designation, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`, rexId)!
  const migratedRexEmp = q.get<any>(`SELECT designation, manager_id FROM employees WHERE user_id = ? AND deleted_at IS NULL`, rexId)!
  const migratedTalhaEmp = q.get<any>(`SELECT manager_id FROM employees WHERE emp_no = 'EMP-TALHA' AND deleted_at IS NULL`)!
  assert.equal(migratedRexUser.role_name, 'Independent', 'Migration must move Rex from Manager to Independent')
  assert.equal(migratedRexUser.designation, 'Independent Advisor', 'Migration must strip old UK title from users')
  assert.equal(migratedRexEmp.designation, 'Independent Advisor', 'Migration must strip old UK title from employees')
  assert.equal(migratedRexEmp.manager_id, null, 'Migration must detach Rex manager_id to NULL')
  assert.equal(migratedTalhaEmp.manager_id, haseebEmp.id, 'Migration must point operational staff manager_id to Haseeb')

  await app.close()
  mainDb.close()
  if (createdTmp) fs.rmSync(tmpDir, { recursive: true, force: true })
  console.log('✅ rex-haseeb-hierarchy: ALL assertions passed (Haseeb sole hardcoded Manager → Owner; Rex Independent major brokerage access, zero company ops, zero UK references)')
}

main().catch((err) => {
  console.error('❌ rex-haseeb-hierarchy failed:', err)
  process.exit(1)
})
