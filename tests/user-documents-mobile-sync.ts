/**
 * End-to-End Verification: Web OS <-> Mobile App Document Visibility, Per-User Uploads & Zero-IDOR Security.
 *
 * Tests:
 * 1. Documents uploaded in Web OS (users, employees, leads, jobs, tasks, company library) are immediately
 *    visible & downloadable in Mobile App for the target user, and deal docs populate case_documents.
 * 2. Strict privacy & Zero-IDOR: another staff member cannot list, download (Web or Mobile), upload to,
 *    or delete another user's private/HR/deal/lead/task docs or Owner-only Shabib Corner docs.
 * 3. Mobile user uploads (including file-before-field multipart ordering) save cleanly and download in Web OS.
 * 4. Security validation rejects blocked extensions (.html/.exe) and spoofed PDF magic bytes.
 * 5. Delete authorization allows self/leadership only, never cross-user or deleting HR-uploaded docs.
 * 6. Chat DM attachments allow both DM participants to download while blocking non-participants (403).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const VALID_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n',
  'utf8',
)

function buildMultipart(parts: Array<{ name: string; value?: string; filename?: string; contentType?: string; data?: Buffer }>) {
  const boundary = `----SWKTestBoundary${Date.now()}${Math.random().toString(16).slice(2)}`
  const chunks: Buffer[] = []
  for (const p of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`, 'utf8'))
    if (p.data !== undefined) {
      chunks.push(
        Buffer.from(
          `Content-Disposition: form-data; name="${p.name}"; filename="${p.filename || 'file.pdf'}"\r\nContent-Type: ${p.contentType || 'application/pdf'}\r\n\r\n`,
          'utf8',
        ),
      )
      chunks.push(p.data)
      chunks.push(Buffer.from('\r\n', 'utf8'))
    } else {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${p.name}"\r\n\r\n${p.value ?? ''}\r\n`, 'utf8'))
    }
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'))
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  }
}

async function run() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-docs-test-'))
  const port = String(4310 + Math.floor(Math.random() * 400))
  const base = `http://127.0.0.1:${port}`

  const server = spawn(process.execPath, ['dist/server/index.mjs'], {
    env: {
      ...process.env,
      PORT: port,
      HOST: '127.0.0.1',
      NODE_ENV: 'production',
      DATA_DIR: dataDir,
      DATABASE_URL: '',
      REQUIRE_DATABASE_URL: 'false',
      DEMO_ENABLED: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let logs = ''
  server.stdout.on('data', (b) => { logs += b })
  server.stderr.on('data', (b) => { logs += b })

  try {
    let online = false
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch(`${base}/api/health`)).ok) { online = true; break }
      } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 250))
    }
    assert.ok(online, `Server failed to boot:\n${logs}`)

    // Seed direct staff credentials + linked employee/lead/job/task in SQLite for deterministic multi-user testing
    const Database = (await import('better-sqlite3')).default
    const db = new Database(path.join(dataDir, 'swk.db'))
    const { hashPassword } = await import('../src/server/auth')
    const pwHash = hashPassword('SwkTestPass!2026')
    const now = new Date().toISOString()

    const owner = db.prepare(`SELECT id, email, name FROM users WHERE lower(email) LIKE 'shabib@%' AND deleted_at IS NULL LIMIT 1`).get() as any
    const fareed = db.prepare(`SELECT id, email, name FROM users WHERE lower(email) LIKE 'fareed@%' AND deleted_at IS NULL LIMIT 1`).get() as any
    const sreedevi = db.prepare(`SELECT id, email, name FROM users WHERE lower(email) LIKE 'shahid@%' AND deleted_at IS NULL LIMIT 1`).get() as any
    const third = db.prepare(`SELECT id, email, name FROM users WHERE lower(email) LIKE 'umar@%' AND deleted_at IS NULL LIMIT 1`).get() as any
    assert.ok(owner && fareed && sreedevi && third, 'Expected core SWK staff users seeded')

    for (const u of [owner, fareed, sreedevi, third]) {
      db.prepare(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?`).run(pwHash, u.id)
    }

    // Ensure Fareed has an employee record, a private lead, a deal (job), and a task
    let fareedEmp = db.prepare(`SELECT id FROM employees WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`).get(fareed.id) as any
    if (!fareedEmp) {
      const r = db.prepare(`INSERT INTO employees (emp_no, name, email, user_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`).run(
        'EMP9001', fareed.name, fareed.email, fareed.id, 'Active', now, now,
      )
      fareedEmp = { id: Number(r.lastInsertRowid) }
    }
    const leadRes = db.prepare(`INSERT INTO leads (lead_no, company, contact_name, phone, status, owner_id, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(
      'L26-TEST01', 'Al Noor Family', 'Tariq Al Noor', '+971501112233', 'Qualified', fareed.id, fareed.id, now, now,
    )
    const fareedLeadId = Number(leadRes.lastInsertRowid)

    const jobRes = db.prepare(`INSERT INTO jobs (job_no, deal_name, deal_type, department_division, job_status, owner_id, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(
      'DL-26TEST01', 'Marina Gate 2BR Resale', 'Secondary Sale', 'Secondary Projects', 'Open', fareed.id, fareed.id, now, now,
    )
    const fareedJobId = Number(jobRes.lastInsertRowid)

    const taskRes = db.prepare(`INSERT INTO tasks (title, status, priority, assignee_id, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`).run(
      'Verify Buyer Passport & Form F', 'To do', 'High', fareed.id, owner.id, now, now,
    )
    const fareedTaskId = Number(taskRes.lastInsertRowid)

    const pftRes = db.prepare(`INSERT INTO privacy_fast_track_docs (job_id, title, doc_type, content_text, created_by, created_at) VALUES (?,?,?,?,?,?)`).run(
      null, 'Owner Audit Memo', 'Confidential', 'Internal', owner.id, now,
    )
    const ownerPrivateRecordId = Number(pftRes.lastInsertRowid)
    db.close()

    async function webLogin(email: string) {
      const r = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'SwkTestPass!2026' }),
      })
      const txt = await r.text()
      assert.equal(r.status, 200, `Web login failed for ${email}: ${txt}`)
      const cookies = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''])
        .map((c) => c.split(';')[0])
        .filter(Boolean)
        .join('; ')
      return cookies
    }

    async function mobileLogin(email: string) {
      const r = await fetch(`${base}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-SWK-Client': 'native' },
        body: JSON.stringify({ email, password: 'SwkTestPass!2026' }),
      })
      const txt = await r.text()
      assert.equal(r.status, 200, `Mobile login failed for ${email}: ${txt}`)
      const j = JSON.parse(txt) as { token: string }
      return { Authorization: `Bearer ${j.token}`, 'X-SWK-Client': 'native' }
    }

    const ownerCookie = await webLogin(owner.email)
    const sreedeviCookie = await webLogin(sreedevi.email)
    const fareedMob = await mobileLogin(fareed.email)
    const sreedeviMob = await mobileLogin(sreedevi.email)
    const thirdMob = await mobileLogin(third.email)

    async function webUpload(cookie: string, filename: string, fields: Record<string, string>) {
      const mp = buildMultipart([
        ...Object.entries(fields).map(([name, value]) => ({ name, value })),
        { name: 'file', filename, contentType: 'application/pdf', data: VALID_PDF },
      ])
      const r = await fetch(`${base}/api/files`, {
        method: 'POST',
        headers: { Cookie: cookie, 'X-SWK-Client': 'web', 'Content-Type': mp.contentType },
        body: mp.body,
      })
      const txt = await r.text()
      assert.equal(r.status, 200, `Web upload failed (${filename}): ${txt}`)
      const arr = JSON.parse(txt) as any[]
      return Number(arr[0].id)
    }

    // 1. Owner uploads 7 documents in Web OS across every target type
    const userDocId = await webUpload(ownerCookie, 'Fareed-Offer-Letter.pdf', { link_entity: 'users', link_id: String(fareed.id), category: 'HR & Visa', note: 'Signed offer' })
    const empDocId = await webUpload(ownerCookie, 'Fareed-Emirates-ID.pdf', { link_entity: 'employees', link_id: String(fareedEmp.id), category: 'Personal / ID', expiry_date: '2027-06-30' })
    const leadDocId = await webUpload(ownerCookie, 'Tariq-Passport-KYC.pdf', { link_entity: 'leads', link_id: String(fareedLeadId), category: 'KYC' })
    const jobDocId = await webUpload(ownerCookie, 'Marina-Form-F-MOU.pdf', { link_entity: 'jobs', link_id: String(fareedJobId), category: 'Sale Agreement' })
    const taskDocId = await webUpload(ownerCookie, 'Task-Checklist-Brief.pdf', { link_entity: 'tasks', link_id: String(fareedTaskId), category: 'General' })
    const companyDocId = await webUpload(ownerCookie, 'SWK-2026-Company-SOP.pdf', { category: 'General', note: 'All staff SOP' })
    const ownerPrivateDocId = await webUpload(ownerCookie, 'Shabib-Private-Audit.pdf', { link_entity: 'privacy_fast_track_docs', link_id: String(ownerPrivateRecordId), category: 'Invoice / Bill' })

    // Verify Fareed sees ALL 6 documents in Mobile App /api/v1/documents and NEVER Owner private doc
    const fDocsRes = await fetch(`${base}/api/v1/documents`, { headers: fareedMob })
    assert.equal(fDocsRes.status, 200)
    const fDocs = (await fDocsRes.json()) as any
    const fDocIds = new Set((fDocs.documents || []).map((d: any) => Number(d.id)))
    for (const expectedId of [userDocId, empDocId, leadDocId, jobDocId, taskDocId, companyDocId]) {
      assert.ok(fDocIds.has(expectedId), `Fareed missing OS-uploaded document #${expectedId} in mobile /api/v1/documents`)
      const dl = await fetch(`${base}/api/v1/attachments/${expectedId}/download`, { headers: fareedMob })
      assert.equal(dl.status, 200, `Fareed could not download OS document #${expectedId}`)
      const bytes = Buffer.from(await dl.arrayBuffer())
      assert.ok(bytes.toString('utf8').startsWith('%PDF-'), `Document #${expectedId} returned non-PDF body`)
    }
    assert.ok(!fDocIds.has(ownerPrivateDocId), 'Owner-only document leaked to Fareed!')

    // Verify Deal Case Detail populates case_documents with Web OS upload
    const caseRes = await fetch(`${base}/api/v1/pipeline/cases/${fareedJobId}`, { headers: fareedMob })
    assert.equal(caseRes.status, 200)
    const caseJson = (await caseRes.json()) as any
    assert.ok(
      (caseJson.case?.case_documents || []).some((d: any) => Number(d.id) === jobDocId && d.download_url),
      'Web OS deal attachment missing from mobile case_documents',
    )
    console.log('✓ 1. All 6 Web OS document types (users, employees, leads, jobs, tasks, company) visible & downloadable in Mobile App')

    // 2. Strict privacy & Zero-IDOR check for Sreedevi
    const sDocs = (await (await fetch(`${base}/api/v1/documents`, { headers: sreedeviMob })).json()) as any
    const sDocIds = new Set((sDocs.documents || []).map((d: any) => Number(d.id)))
    assert.ok(sDocIds.has(companyDocId), 'Sreedevi should see shared Company Library document')
    for (const forbiddenId of [userDocId, empDocId, leadDocId, jobDocId, taskDocId, ownerPrivateDocId]) {
      assert.ok(!sDocIds.has(forbiddenId), `PRIVACY LEAK: Sreedevi saw document #${forbiddenId}`)
      const mobDl = await fetch(`${base}/api/v1/attachments/${forbiddenId}/download`, { headers: sreedeviMob })
      assert.equal(mobDl.status, 403, `IDOR LEAK: Sreedevi mobile download #${forbiddenId} returned ${mobDl.status}`)
    }
    // Web OS direct download IDOR check for Sreedevi on Fareed's user & employee docs
    for (const hrId of [userDocId, empDocId, ownerPrivateDocId]) {
      const webDl = await fetch(`${base}/api/files/${hrId}/download`, { headers: { Cookie: sreedeviCookie } })
      assert.equal(webDl.status, 403, `WEB IDOR LEAK: Sreedevi /api/files/${hrId}/download returned ${webDl.status}`)
    }
    // IDOR upload attempts by Sreedevi targeting Fareed's personal/HR/lead/deal & Owner private scope
    for (const [scope, eid] of [
      ['users', String(fareed.id)],
      ['employees', String(fareedEmp.id)],
      ['leads', String(fareedLeadId)],
      ['jobs', String(fareedJobId)],
      ['shabib_commission_expenses', '1'],
    ]) {
      const mp = buildMultipart([
        { name: 'scope', value: scope },
        { name: 'entityId', value: eid },
        { name: 'file', filename: 'idor.pdf', contentType: 'application/pdf', data: VALID_PDF },
      ])
      const r = await fetch(`${base}/api/v1/attachments`, {
        method: 'POST',
        headers: { ...sreedeviMob, 'Content-Type': mp.contentType },
        body: mp.body,
      })
      assert.equal(r.status, 403, `UPLOAD IDOR LEAK: Sreedevi uploaded to ${scope}/${eid} (HTTP ${r.status})`)
    }
    console.log('✓ 2. Zero-IDOR cross-user privacy enforced across list, mobile download, web download, and upload targets')

    // 3. Mobile user upload (with file part BEFORE metadata fields!) -> instant Web OS + Mobile sync
    const outOfOrderMp = buildMultipart([
      { name: 'file', filename: 'Fareed-Mobile-Upload-EID.pdf', contentType: 'application/pdf', data: VALID_PDF },
      { name: 'scope', value: 'personal' },
      { name: 'category', value: 'KYC' },
      { name: 'expiryDate', value: '2028-05-01' },
      { name: 'note', value: 'Uploaded directly from mobile phone' },
    ])
    const mobUpRes = await fetch(`${base}/api/v1/attachments`, {
      method: 'POST',
      headers: { ...fareedMob, 'Content-Type': outOfOrderMp.contentType },
      body: outOfOrderMp.body,
    })
    const mobUpTxt = await mobUpRes.text()
    assert.equal(mobUpRes.status, 200, `Mobile personal upload failed: ${mobUpTxt}`)
    const mobUpJson = JSON.parse(mobUpTxt) as any
    const fareedMobDocId = Number(mobUpJson.attachments[0].id)
    assert.equal(mobUpJson.attachments[0].linkEntity, 'users')
    assert.equal(mobUpJson.attachments[0].linkId, fareed.id)
    assert.equal(mobUpJson.attachments[0].category, 'KYC')

    // Verify Owner/Admin sees & downloads Fareed's mobile upload cleanly in Web OS!
    const webDownloadMob = await fetch(`${base}/api/files/${fareedMobDocId}/download`, { headers: { Cookie: ownerCookie } })
    assert.equal(webDownloadMob.status, 200, 'Web OS failed to download mobile-uploaded personal file')
    assert.ok(Buffer.from(await webDownloadMob.arrayBuffer()).toString('utf8').startsWith('%PDF-'))

    // Mobile upload to Deal -> immediately appears in case_documents and Web OS /api/files
    const dealMp = buildMultipart([
      { name: 'scope', value: 'jobs' },
      { name: 'entityId', value: String(fareedJobId) },
      { name: 'category', value: 'Contract' },
      { name: 'file', filename: 'Buyer-Signed-Addendum.pdf', contentType: 'application/pdf', data: VALID_PDF },
    ])
    const dealUpRes = await fetch(`${base}/api/v1/attachments`, {
      method: 'POST',
      headers: { ...fareedMob, 'Content-Type': dealMp.contentType },
      body: dealMp.body,
    })
    const dealUpTxt = await dealUpRes.text()
    assert.equal(dealUpRes.status, 200, `Mobile deal upload failed: ${dealUpTxt}`)
    const dealMobDocId = Number((JSON.parse(dealUpTxt) as any).attachments[0].id)
    const webDealList = (await (await fetch(`${base}/api/files?link_entity=jobs&link_id=${fareedJobId}`, { headers: { Cookie: ownerCookie } })).json()) as any
    assert.ok((webDealList.rows || []).some((r: any) => Number(r.id) === dealMobDocId), 'Mobile deal upload missing in Web OS /api/files')
    console.log('✓ 3. Mobile uploads (out-of-order multipart & deal docs) persist cleanly and download in Web OS')

    // 4. Security validation: blocked extension & spoofed PDF magic bytes
    const badExtMp = buildMultipart([
      { name: 'scope', value: 'personal' },
      { name: 'file', filename: 'payload.html', contentType: 'text/html', data: Buffer.from('<script>alert(1)</script>') },
    ])
    assert.equal(
      (await fetch(`${base}/api/v1/attachments`, { method: 'POST', headers: { ...fareedMob, 'Content-Type': badExtMp.contentType }, body: badExtMp.body })).status,
      400,
      'Blocked .html extension was not rejected',
    )
    const spoofPdfMp = buildMultipart([
      { name: 'scope', value: 'personal' },
      { name: 'file', filename: 'fake.pdf', contentType: 'application/pdf', data: Buffer.from('NOT A REAL PDF FILE') },
    ])
    assert.equal(
      (await fetch(`${base}/api/v1/attachments`, { method: 'POST', headers: { ...fareedMob, 'Content-Type': spoofPdfMp.contentType }, body: spoofPdfMp.body })).status,
      400,
      'Spoofed PDF magic bytes were not rejected',
    )
    console.log('✓ 4. Blocked extensions (.html) and spoofed magic bytes (.pdf) rejected with 400')

    // 5. Delete authorization
    assert.equal((await fetch(`${base}/api/v1/attachments/${empDocId}`, { method: 'DELETE', headers: fareedMob })).status, 403, 'Fareed should not delete HR-uploaded doc')
    assert.equal((await fetch(`${base}/api/v1/attachments/${fareedMobDocId}`, { method: 'DELETE', headers: sreedeviMob })).status, 403, 'Sreedevi should not delete Fareed doc')
    assert.equal((await fetch(`${base}/api/v1/attachments/${fareedMobDocId}`, { method: 'DELETE', headers: fareedMob })).status, 200, 'Fareed should be able to delete own upload')
    console.log('✓ 5. Delete authorization strictly enforces uploader/leadership ownership')

    // 6. Chat DM attachment recipient access
    const [a, b] = [Number(fareed.id), Number(sreedevi.id)].sort((x, y) => x - y)
    const dmMp = buildMultipart([
      { name: 'scope', value: 'inside-chat' },
      { name: 'entityId', value: `dm_${a}_${b}-${Date.now()}` },
      { name: 'file', filename: 'DM-Brochure.pdf', contentType: 'application/pdf', data: VALID_PDF },
    ])
    const dmUp = await fetch(`${base}/api/v1/attachments`, { method: 'POST', headers: { ...fareedMob, 'Content-Type': dmMp.contentType }, body: dmMp.body })
    assert.equal(dmUp.status, 200)
    const dmAttId = Number(((await dmUp.json()) as any).attachments[0].id)
    assert.equal((await fetch(`${base}/api/v1/attachments/${dmAttId}/download`, { headers: sreedeviMob })).status, 200, 'DM recipient Sreedevi must be able to download chat attachment')
    assert.equal((await fetch(`${base}/api/v1/attachments/${dmAttId}/download`, { headers: thirdMob })).status, 403, 'Non-participant must be blocked from downloading private DM attachment')
    console.log('✓ 6. DM chat attachment allows recipient (200) and blocks non-participants (403)')

    console.log('\nALL USER DOCUMENTS & MOBILE UPLOAD SECURITY TESTS PASSED (6/6)!')
  } finally {
    server.kill('SIGTERM')
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
