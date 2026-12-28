import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { proof } from './_checkin'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-mobile-v1-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'

const { syncSchema } = await import('../src/server/schema')
const { seedReference } = await import('../src/server/seed')
const { buildApp } = await import('../src/server/app')
const { config } = await import('../src/server/config')
const { db } = await import('../src/server/db')

async function main() {
  let app: any
  try {
    syncSchema()
    await seedReference()
    app = await buildApp()

    // 1. Native Owner Login (Bearer token)
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native' },
      payload: { email: config.accounts.ownerEmail, password: config.accounts.ownerPassword, device_id: 'test-phone-of-the-owner' },
    })
    assert.equal(loginRes.statusCode, 200, `login failed: ${loginRes.body}`)
    const loginJson = loginRes.json() as any
    assert.ok(loginJson.token && loginJson.token.length > 20, 'login must return session token')
    assert.equal(loginJson.user.isOwner, true)
    assert.equal(loginJson.user.role, 'OWNER')

    const authHeaders = {
      authorization: `Bearer ${loginJson.token}`,
      'x-swk-client': 'native',
      'content-type': 'application/json',
    }

    // 2. /auth/me
    const meRes = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: authHeaders })
    assert.equal(meRes.statusCode, 200)
    assert.equal(meRes.json().authenticated, true)

    // 3. /dashboard/overview
    const dashRes = await app.inject({ method: 'GET', url: '/api/v1/dashboard/overview', headers: authHeaders })
    assert.equal(dashRes.statusCode, 200, dashRes.body)
    const dash = dashRes.json() as any
    assert.equal(dash.stageCounts.length, 12, 'must return all 12 real estate stages')
    assert.equal(dash.stageCounts[0].code, '01_inventory')

    // 4. Create Lead -> List Leads
    const leadCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/crm/leads',
      headers: authHeaders,
      payload: { contactName: 'Rashid Al Maktoum Test', contactPhone: '+971501112233', sourceChannel: 'Property Finder', propertyPriceAed: 3500000 },
    })
    assert.equal(leadCreate.statusCode, 200, leadCreate.body)
    assert.match(leadCreate.json().lead.reference_code, /^SWK-/)
    const leadsRes = await app.inject({ method: 'GET', url: '/api/v1/crm/leads', headers: authHeaders })
    assert.equal(leadsRes.statusCode, 200)
    const createdLead = leadsRes.json().leads.find((l: any) => l.contact_name === 'Rashid Al Maktoum Test')
    assert.ok(createdLead, 'created lead must appear in GET /api/v1/crm/leads')
    assert.equal(createdLead.property_price_aed, 3500000, 'lead budget must scale cleanly between fils and AED (no 100x bug)')

    // Segment-based enquiry: business line + requirement, no salary / income
    const segLead = await app.inject({
      method: 'POST',
      url: '/api/v1/crm/leads',
      headers: authHeaders,
      payload: {
        contactName: 'Leasing Segment Test', contactPhone: '+971502223344', sourceChannel: 'Bayut', segment: 'Leasing',
        area: 'JVC', bedrooms: 2, requirements: { unitType: 'Apartment', rentBudget: '60–100K', cheques: '4' }, nextFollowUp: '2030-01-02',
      },
    })
    assert.equal(segLead.statusCode, 200, segLead.body)
    const segRow = db.prepare('SELECT department_division, destination, bedrooms_wanted, next_follow_up, notes FROM leads WHERE id = ?').get(Number(segLead.json().lead.id)) as any
    assert.equal(segRow.department_division, 'Leasing')
    assert.equal(segRow.destination, 'JVC')
    assert.equal(Number(segRow.bedrooms_wanted), 2)
    assert.equal(segRow.next_follow_up, '2030-01-02')
    assert.match(segRow.notes, /Segment: Leasing/)
    assert.match(segRow.notes, /cheques: 4/)

    // 5. Create Task -> Toggle Done
    const taskCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: authHeaders,
      payload: { title: 'Confirm Form F cheque', priority: 'High' },
    })
    assert.equal(taskCreate.statusCode, 200, taskCreate.body)
    const tid = taskCreate.json().task.id
    const taskPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${tid}`,
      headers: authHeaders,
      payload: { status: 'Done' },
    })
    assert.equal(taskPatch.statusCode, 200)
    assert.equal(taskPatch.json().task.status, 'Done')

    // 6. Inside Chat + Summary + Calls + Office Notes Persistence + Attachments + Attendance QR + Field GPS + Live Rates + Handovers
    const chatPost = await app.inject({
      method: 'POST',
      url: '/api/v1/chat',
      headers: authHeaders,
      payload: { channel: 'general', body: 'Al Saqr Tower morning standup at 10:00' },
    })
    assert.equal(chatPost.statusCode, 200, chatPost.body)
    const chatSum = await app.inject({ method: 'GET', url: '/api/v1/chat?summary=1', headers: authHeaders })
    assert.equal(chatSum.statusCode, 200)
    assert.ok(chatSum.json().channels.general)
    assert.equal(typeof chatSum.json().totalUnread, 'number')

    // Durable writeJsonStore persistence check (previously silently dropped!)
    const noteSave = await app.inject({
      method: 'POST',
      url: '/api/v1/office/notes',
      headers: authHeaders,
      payload: { record: { id: 'note_test_1', kind: 'note', title: 'Dubai Marina NOC', body: 'Collect before 4pm', color: 'yellow', audience: 'all' } },
    })
    assert.equal(noteSave.statusCode, 200, noteSave.body)
    const noteList = await app.inject({ method: 'GET', url: '/api/v1/office/notes', headers: authHeaders })
    assert.equal(noteList.statusCode, 200)
    assert.ok(noteList.json().rows.some((r: any) => r.id === 'note_test_1' && r.title === 'Dubai Marina NOC'), 'office note must persist in settings table')

    // Attachment upload + download verification
    const boundary = '----SWKTestBoundary7MA4YWxkTrZu0gW'
    const filePayload = 'SWK Properties Dubai Form F attachment test'
    const multipartBody = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="scope"',
      '',
      'inside-chat',
      `--${boundary}`,
      'Content-Disposition: form-data; name="entityId"',
      '',
      'general-test-1',
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="form-f-note.txt"',
      'Content-Type: text/plain',
      '',
      filePayload,
      `--${boundary}--`,
      '',
    ].join('\r\n')
    const upRes = await app.inject({
      method: 'POST',
      url: '/api/v1/attachments',
      headers: {
        authorization: authHeaders.authorization,
        'x-swk-client': 'native',
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipartBody,
    })
    assert.equal(upRes.statusCode, 200, upRes.body)
    const upItem = upRes.json().attachments?.[0]
    assert.ok(upItem?.id && upItem?.downloadUrl, 'attachment upload must return id and downloadUrl')
    const dlRes = await app.inject({ method: 'GET', url: upItem.downloadUrl, headers: { authorization: authHeaders.authorization, 'x-swk-client': 'native' } })
    assert.equal(dlRes.statusCode, 200, `attachment download failed: ${dlRes.body}`)
    assert.equal(dlRes.body, filePayload)

    // Cross-app Inside chat attachment parity: mobile-v1 -> Inside chat file object & enriched mime/size
    const chatWithAtt = await app.inject({
      method: 'POST',
      url: '/api/v1/chat',
      headers: authHeaders,
      payload: {
        channel: 'general',
        body: 'form-f-note.txt',
        metadata: { attachments: [{ id: upItem.id, name: upItem.name, scope: 'inside-chat', entityId: 'general-test-1' }] },
      },
    })
    assert.equal(chatWithAtt.statusCode, 200, chatWithAtt.body)
    const v1ChatRes = await app.inject({ method: 'GET', url: '/api/v1/chat?channel=general', headers: authHeaders })
    assert.equal(v1ChatRes.statusCode, 200, v1ChatRes.body)
    const attMsg = (v1ChatRes.json().messages as any[]).find((m) => m.metadata?.attachments?.some((a: any) => String(a.id) === String(upItem.id)))
    assert.ok(attMsg, 'mobile-v1 chat message must include attachment')
    assert.ok(String(attMsg.metadata.attachments[0].mimeType).startsWith('text/plain'), 'GET /api/v1/chat must enrich mimeType')
    assert.ok(attMsg.metadata.attachments[0].sizeBytes > 0, 'GET /api/v1/chat must enrich sizeBytes')

    // Inside mobile (/api/chat/threads) must decode mobile-v1 attachments as structured file objects (not raw JSON)
    const insideThreads = await app.inject({ method: 'GET', url: '/api/chat/threads', headers: authHeaders })
    assert.equal(insideThreads.statusCode, 200, insideThreads.body)
    const genThread = (insideThreads.json() as any[]).find((th) => th.title === 'general')
    if (genThread) {
      const insideMsgs = await app.inject({ method: 'GET', url: `/api/chat/threads/${genThread.id}/messages`, headers: authHeaders })
      assert.equal(insideMsgs.statusCode, 200, insideMsgs.body)
      const decodedAtt = (insideMsgs.json().messages as any[]).find((m) => m.file?.name === 'form-f-note.txt')
      assert.ok(decodedAtt, 'Inside chat messages must expose mobile-v1 attachment as structured file object')
      assert.ok(String(decodedAtt.file.mime).startsWith('text/plain'))
      assert.ok(!String(decodedAtt.body).startsWith('__SWK_V1__:'), 'Inside chat must not leak raw __SWK_V1__ JSON')
    }

    const callStart = await app.inject({
      method: 'POST',
      url: '/api/v1/calls',
      headers: authHeaders,
      payload: { action: 'start', channel: 'general', video: false },
    })
    assert.equal(callStart.statusCode, 200)
    assert.equal(callStart.json().call.status, 'ringing')

    // Check-in from the app: the Owner makes the connected Wi-Fi the check-in point, then own phone and place, without a photo
    const photoTask = async () => (await app.inject({ method: 'GET', url: '/api/v1/attendance/photo-task', headers: authHeaders })).json()
    const checkIn = async () => app.inject({ method: 'POST', url: '/api/v1/attendance/checkin', headers: authHeaders, payload: { action: 'wifi_checkin', ...(await proof(photoTask)) } })
    assert.equal((await checkIn()).statusCode, 403, 'no office Wi-Fi chosen yet')
    const wifi = await app.inject({ method: 'POST', url: '/api/v1/attendance/office-wifi', headers: authHeaders, payload: { lock_current_ip: true, name: 'XAVIER BUSINESS' } })
    assert.equal(wifi.statusCode, 200, wifi.body)
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/attendance/checkin', headers: authHeaders })).json().officePhoto, false, 'the app learns that the office needs no photo')
    const attPost = await app.inject({ method: 'POST', url: '/api/v1/attendance/checkin', headers: authHeaders, payload: { action: 'wifi_checkin', gps_lat: 25.2131, gps_lng: 55.2768, gps_accuracy_m: 20 } })
    assert.equal(attPost.statusCode, 200, attPost.body)
    assert.equal(attPost.json().waiting, false)

    // Detailed Daily Activity Report & mandatory check-out gate:
    // 1. Cannot check out before submitting today's Detailed Daily Report.
    // 2. Saving a draft does NOT unlock check-out.
    // 3. Submitting the full Detailed Daily Report freezes it, keeps you checked in, and unlocks check-out.
    // 4. Explicit check-out marks checkedOutToday, and coming back re-opens the day.
    const myDay = async () => {
      const d = (await app.inject({ method: 'GET', url: '/api/v1/dashboard/overview', headers: authHeaders })).json() as any
      return d.teamTaskSummary.find((m: any) => String(m.userId) === String(loginJson.user.id))
    }
    const att = (payload: any) => app.inject({ method: 'POST', url: '/api/v1/attendance/checkin', headers: authHeaders, payload })
    assert.equal((await myDay()).checkedInToday, true, 'checked in after CHECK_IN')
    assert.equal((await myDay()).dailyReportSubmittedToday, false, 'daily report not yet submitted')

    // Checkout MUST be blocked before daily report submission
    const blockedOut = await att({ action: 'checkout' })
    assert.equal(blockedOut.statusCode, 400, 'checkout before daily report must be rejected')

    // Initial daily report status
    const drInitial = await app.inject({ method: 'GET', url: '/api/v1/daily-report', headers: authHeaders })
    assert.equal(drInitial.statusCode, 200, drInitial.body)
    assert.equal(drInitial.json().reportSubmitted, false)
    assert.equal(drInitial.json().canCheckout, false)

    // Saving a draft must NOT unlock check-out
    const drDraft = await app.inject({
      method: 'POST',
      url: '/api/v1/daily-report',
      headers: authHeaders,
      payload: {
        saveAsDraft: true,
        workMode: 'Office & Field Split',
        metrics: { callsMade: 12, whatsappChats: 18, newLeadsLogged: 3, followUpsDone: 7, viewingsConducted: 2 },
        workSummary: 'Draft in progress for Marina viewings',
      },
    })
    assert.equal(drDraft.statusCode, 200, drDraft.body)
    assert.equal(drDraft.json().reportSubmitted, false)
    assert.equal(drDraft.json().canCheckout, false)
    assert.equal((await att({ action: 'checkout' })).statusCode, 400, 'draft must not unlock checkout')

    // Incomplete final submission must be rejected
    const drTooShort = await app.inject({
      method: 'POST',
      url: '/api/v1/daily-report',
      headers: authHeaders,
      payload: { saveAsDraft: false, workSummary: 'short', planTomorrow: 'short' },
    })
    assert.equal(drTooShort.statusCode, 400, 'incomplete final daily report must be rejected')

    // Full Detailed Daily Report submission unlocks check-out without checking out yet
    const drSubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/daily-report',
      headers: authHeaders,
      payload: {
        saveAsDraft: false,
        workMode: 'Office & Field Split',
        metrics: {
          callsMade: 15,
          whatsappChats: 22,
          newLeadsLogged: 4,
          followUpsDone: 9,
          viewingsConducted: 2,
          clientMeetings: 1,
          listingsAdded: 1,
          offersSubmitted: 1,
          dealsProgressed: 2,
          tasksCompleted: 5,
        },
        activities: [
          {
            time: '11:00 AM',
            category: 'Viewing',
            clientOrProject: 'Marina Gate Tower 2 · Unit 1804',
            details: 'Conducted 2BR viewing with cash buyer; buyer requested service charge breakdown.',
            outcome: 'Follow-up Needed',
            phone: '+971503334455',
            email: 'buyer@example.com',
            segment: 'Secondary',
            requirement: 'Apartment · 2 · Cash',
            area: 'Dubai Marina',
            stage: 'Viewing done',
            nextFollowUp: '2030-01-03',
            nextAction: 'Send service charge statement',
          },
          {
            time: '03:30 PM',
            category: 'Offer / Deal',
            clientOrProject: 'Downtown Views · AED 3.2M',
            details: 'Prepared Form B and submitted formal offer to listing broker.',
            outcome: 'Completed',
          },
        ],
        workSummary: 'Completed two Marina Gate viewings, followed up on 9 active leads, added one new landlord listing, and submitted a formal AED 3.2M offer.',
        leadsAndDealsUpdate: 'Buyer for Marina Gate 2BR is ready for second viewing tomorrow; Downtown Views seller reviewing AED 3.2M cash offer.',
        fieldAndMeetingsNotes: 'Met landlord at Marina Gate lobby to collect signed Form A and Emirates ID copy.',
        pendingAndFollowUps: 'Send service charge statement to Marina Gate buyer by 10:30 AM.',
        blockersAndSupport: 'Need Trakheesi permit approval from compliance desk for new Marina listing.',
        evidenceReferences: 'Form A #FA-2026-441, Viewing Sheet #VS-882',
        planTomorrow: 'Follow up on Downtown Views offer acceptance, close second viewing at Marina Gate, and call 15 new Bayut leads.',
      },
    })
    assert.equal(drSubmit.statusCode, 200, drSubmit.body)
    assert.equal(drSubmit.json().reportSubmitted, true)
    assert.equal(drSubmit.json().canCheckout, true)
    assert.equal(drSubmit.json().report.activities.length, 2)
    assert.equal(drSubmit.json().report.metrics.callsMade, 15)
    const savedAct = drSubmit.json().report.activities[0]
    assert.equal(savedAct.segment, 'Secondary')
    assert.equal(savedAct.phone, '+971503334455')
    assert.equal(savedAct.nextFollowUp, '2030-01-03')
    const sheet = await app.inject({ method: 'GET', url: '/api/v1/daily-report/sheet', headers: authHeaders })
    assert.equal(sheet.statusCode, 200, sheet.body)
    assert.ok(sheet.json().activities.some((r: any) => r.stage === 'Viewing done' && r.date), 'sheet lists logged activities with their date')
    assert.ok(sheet.json().leads.some((l: any) => l.name === 'Leasing Segment Test' && l.segment === 'Leasing'), 'sheet lists own leads by business line')
    assert.equal((await myDay()).dailyReportSubmittedToday, true, 'overview reflects submitted daily report')
    assert.equal((await myDay()).checkedOutToday, false, 'Submitting daily report alone must not check the person out')

    // Now explicit check-out MUST succeed
    const out = await att({ action: 'checkout' })
    assert.equal(out.statusCode, 200, out.body)
    assert.equal((await myDay()).checkedOutToday, true, 'home screen must see the check-out')
    const todayAfterOut = (await app.inject({ method: 'GET', url: '/api/v1/attendance/checkin', headers: authHeaders })).json() as any
    assert.ok(todayAfterOut.events.some((e: any) => e.event_kind === 'CHECK_OUT'), 'today shows the check-out event')
    assert.equal(todayAfterOut.dailyReportSubmitted, true)
    assert.equal((await att({ action: 'wifi_checkin' })).statusCode, 200)
    assert.equal((await myDay()).checkedOutToday, false, 'checking in again re-opens the day')

    const gpsStart = await app.inject({
      method: 'POST',
      url: '/api/v1/field-gps',
      headers: authHeaders,
      payload: { action: 'start', purpose: 'Property Viewing', destinationLabel: 'Downtown Dubai', lat: 25.1972, lng: 55.2744 },
    })
    assert.equal(gpsStart.statusCode, 200, gpsStart.body)
    const visitId = gpsStart.json().visit.id
    const gpsWp = await app.inject({
      method: 'POST',
      url: '/api/v1/field-gps',
      headers: authHeaders,
      payload: { action: 'waypoint', visitId, lat: 25.2048, lng: 55.2708, note: 'Arrived at Burj Vista' },
    })
    assert.equal(gpsWp.statusCode, 200, gpsWp.body)
    const gpsList = await app.inject({ method: 'GET', url: '/api/v1/field-gps', headers: authHeaders })
    const tracked = gpsList.json().visits.find((v: any) => v.id === visitId)
    assert.ok(tracked && Math.abs(tracked.start_lat - 25.1972) < 0.001 && Math.abs(tracked.last_lat - 25.2048) < 0.001, 'field visit must preserve distinct start_lat and last_lat')

    // A visit nobody ends is closed by the server, also one from before the app sent the duty hours.
    const { q } = await import('../src/server/db')
    const { autoExpireFieldSessions } = await import('../src/server/routes/field-gps')
    const visitRow = () => q.get<any>(`SELECT status, scheduled_start, scheduled_end FROM field_sessions WHERE id = ?`, Number(visitId))!
    assert.ok(visitRow().scheduled_start && visitRow().scheduled_end > visitRow().scheduled_start, 'a visit from the app has its duty hours')
    q.run(`UPDATE field_sessions SET scheduled_start = NULL, scheduled_end = NULL WHERE id = ?`, Number(visitId))
    autoExpireFieldSessions(new Date(Date.now() + 13 * 3_600_000))
    assert.equal(visitRow().status, 'Auto-Expired', 'an old visit without duty hours is closed too')
    assert.equal(q.get(`SELECT 1 FROM staff_live_locations WHERE field_session_id = ?`, Number(visitId)), undefined, 'and its person is off the live map')

    const liveRatesAlias = await app.inject({ method: 'GET', url: '/api/v1/utilities/live-rates', headers: authHeaders })
    assert.equal(liveRatesAlias.statusCode, 200)
    assert.ok(Array.isArray(liveRatesAlias.json().banks))

    // Shift handover web API endpoints
    const recipRes = await app.inject({ method: 'GET', url: '/api/work/recipients', headers: authHeaders })
    assert.equal(recipRes.statusCode, 200, recipRes.body)
    const recipients = recipRes.json() as any[]
    assert.ok(Array.isArray(recipients) && recipients.length >= 1, 'recipients must return non-empty array')
    const handoverPost = await app.inject({
      method: 'POST',
      url: '/api/work/handovers',
      headers: authHeaders,
      payload: { to_user_id: recipients[0].id, note: 'All Marina viewings logged; waiting on buyer passport copy' },
    })
    assert.equal(handoverPost.statusCode, 200, handoverPost.body)
    const handoverId = handoverPost.json().id
    assert.ok(handoverId, 'handover create must return id')
    const handoverList = await app.inject({ method: 'GET', url: '/api/work/handovers', headers: authHeaders })
    assert.equal(handoverList.statusCode, 200)
    assert.ok(handoverList.json().rows.some((h: any) => h.id === handoverId))

    const uiRes = await app.inject({ method: 'GET', url: '/api/v1/office/ui-config', headers: authHeaders })
    assert.equal(uiRes.statusCode, 200)
    assert.equal(uiRes.json().config.heroBgColor, '#bfe4f9')

    const lhRes = await app.inject({ method: 'GET', url: '/api/v1/office/letterhead', headers: authHeaders })
    assert.equal(lhRes.statusCode, 200)
    assert.match(lhRes.json().letterhead.licence, /51517/)

    // 7. RBAC Zero-Leak: Restricted advisor cannot approve items, read another user's private DM, or hijack another user's GPS visit
    const advisorLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json', 'x-swk-client': 'native' },
      payload: { email: 'shahid@swk.rent', password: config.accounts.bdmPassword },
    })
    assert.equal(advisorLogin.statusCode, 200, advisorLogin.body)
    const advHeaders = {
      authorization: `Bearer ${advisorLogin.json().token}`,
      'x-swk-client': 'native',
      'content-type': 'application/json',
    }
    const advApprove = await app.inject({
      method: 'POST',
      url: '/api/v1/approvals/exp:1/decide',
      headers: advHeaders,
      payload: { decision: 'APPROVE' },
    })
    assert.equal(advApprove.statusCode, 403, 'restricted advisor must be blocked from approving')
    const advDm = await app.inject({
      method: 'GET',
      url: '/api/v1/chat?channel=dm:1:2',
      headers: advHeaders,
    })
    assert.equal(advDm.statusCode, 403, 'advisor must be blocked from reading non-participant DM')
    const advGpsHijack = await app.inject({
      method: 'POST',
      url: '/api/v1/field-gps',
      headers: advHeaders,
      payload: { action: 'end', visitId, outcomeNotes: 'IDOR attempt' },
    })
    assert.equal(advGpsHijack.statusCode, 403, 'advisor must be blocked from ending another user field visit')

    // 7b. Regression security checks: owners-private chat/call isolation, blocked uploads, field-report spoofing, header injection, office tampering
    const ownerPrivPost = await app.inject({
      method: 'POST',
      url: '/api/v1/chat',
      headers: authHeaders,
      payload: { channel: 'owners-private', body: 'Confidential owner board note' },
    })
    assert.equal(ownerPrivPost.statusCode, 200)
    const advPrivRead = await app.inject({ method: 'GET', url: '/api/v1/chat?channel=owners-private', headers: advHeaders })
    assert.equal(advPrivRead.statusCode, 403, 'non-owner must be blocked from reading owners-private')
    const advPrivWrite = await app.inject({ method: 'POST', url: '/api/v1/chat', headers: advHeaders, payload: { channel: 'owners-private', body: 'intrusion' } })
    assert.equal(advPrivWrite.statusCode, 403, 'non-owner must be blocked from posting to owners-private')
    const ownerPrivCall = await app.inject({ method: 'POST', url: '/api/v1/calls', headers: authHeaders, payload: { action: 'start', channel: 'owners-private', video: false } })
    assert.equal(ownerPrivCall.statusCode, 200)
    const ownerPrivCallId = ownerPrivCall.json().call.id
    const advJoinPrivCall = await app.inject({ method: 'POST', url: '/api/v1/calls', headers: advHeaders, payload: { action: 'start', channel: 'owners-private', video: false } })
    assert.equal(advJoinPrivCall.statusCode, 403, 'non-owner must be blocked from joining owners-private call')
    const advReadPrivCall = await app.inject({ method: 'GET', url: `/api/v1/calls?id=${encodeURIComponent(ownerPrivCallId)}`, headers: advHeaders })
    assert.equal(advReadPrivCall.statusCode, 403, 'non-owner must be blocked from fetching LiveKit token for owners-private call')

    const badUploadBody = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="scope"',
      '',
      'mobile',
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="xss.html"',
      'Content-Type: text/html',
      '',
      '<script>alert(1)</script>',
      `--${boundary}--`,
      '',
    ].join('\r\n')
    const badUpRes = await app.inject({
      method: 'POST',
      url: '/api/v1/attachments',
      headers: { authorization: advHeaders.authorization, 'x-swk-client': 'native', 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: badUploadBody,
    })
    assert.equal(badUpRes.statusCode, 400, 'blocked .html upload must be rejected')

    const advOwnerScopeAtt = await app.inject({ method: 'GET', url: '/api/v1/attachments?scope=closing_forensic_dossiers', headers: advHeaders })
    assert.equal(advOwnerScopeAtt.statusCode, 403, 'non-owner must be blocked from listing Owner-only attachments')

    const spoofReport = await app.inject({
      method: 'POST',
      url: '/api/v1/field-reports',
      headers: advHeaders,
      payload: { user_id: '1', user_name: 'Shabib Siraj', summary: 'Spoof test' },
    })
    assert.equal(spoofReport.statusCode, 200)
    assert.notEqual(spoofReport.json().report.user_id, '1', 'field-reports must not allow client-supplied user_id overwrite')

    const hdrInj = await app.inject({
      method: 'GET',
      url: '/api/v1/utilities/excel-export?scope=deals%22;evil=1',
      headers: authHeaders,
    })
    assert.equal(hdrInj.statusCode, 200)
    assert.match(String(hdrInj.headers['content-disposition']), /^attachment; filename="swk-deals-\d{4}-\d{2}-\d{2}\.csv"$/, 'Content-Disposition filename must strictly allow only deals|leads')

    const advIdCollision = await app.inject({
      method: 'POST',
      url: '/api/v1/office/notes',
      headers: advHeaders,
      payload: { record: { id: 'note_test_1', kind: 'note', title: 'Hijacked', body: 'x', audience: 'me' } },
    })
    assert.equal(advIdCollision.statusCode, 403, 'advisor must not overwrite another user office record ID')

    const advComm = await app.inject({
      method: 'POST',
      url: '/api/v1/office/commissions',
      headers: advHeaders,
      payload: { record: { clientName: 'Test Client', status: 'Paid', agentUserId: '1', payments: [{ amount: 99999 }] } },
    })
    assert.equal(advComm.statusCode, 200)
    assert.equal(advComm.json().record.status, 'Pending', 'non-privileged staff must not self-approve commissions as Paid')
    assert.deepEqual(advComm.json().record.payments, [], 'non-privileged staff must not forge commission payments')

    // 8. Logout invalidates token
    const logoutRes = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: authHeaders })
    assert.equal(logoutRes.statusCode, 200)
    const afterLogout = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: authHeaders })
    assert.equal(afterLogout.statusCode, 401, 'token must be rejected after logout')

    console.log('✅ ALL MOBILE-NATIVE /api/v1/* & RBAC ZERO-LEAK TESTS PASSED!')
  } finally {
    if (app) try { await app.close() } catch {}
    try { db.close() } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
