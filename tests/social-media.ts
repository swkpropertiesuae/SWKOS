import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-social-test-'))
process.env.DATA_DIR = tmpDir
process.env.DATABASE_URL = ''
process.env.REQUIRE_DATABASE_URL = 'false'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { buildApp } = await import('../src/server/app')
  const { createSession } = await import('../src/server/auth')
  const { q } = await import('../src/server/db')

  syncSchema()
  await seedReference()
  const app = await buildApp()

  try {
    const authFor = (email: string) => {
      const uid = q.val<number>(`SELECT id FROM users WHERE lower(email) = lower(?) AND deleted_at IS NULL LIMIT 1`, email)
      assert.ok(uid, `Expected seeded user for ${email}`)
      q.run(`UPDATE users SET must_change_password = 0 WHERE id = ?`, uid)
      const { token } = createSession(uid, '127.0.0.1', 'social-media-test')
      return { authorization: `Bearer ${token}`, 'x-swk-client': 'native' }
    }

    const adminHeaders = authFor('admin@swk.properties')
    const staffHeaders = authFor('fareed@swk.rent')
    const itHeaders = authFor('talha@swk.properties')

    // 1. Staff uploads raw content file via /api/social-media/upload
    const boundary = '----SWKSocialBoundary9911'
    const rawBodyText = 'RAW-VIDEO-SCRIPT-MARINA-GATE-2BR'
    const multipart = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="marina-tour-brief.txt"',
      'Content-Type: text/plain',
      '',
      rawBodyText,
      `--${boundary}--`,
      '',
    ].join('\r\n')
    const rawUp = await app.inject({
      method: 'POST',
      url: '/api/social-media/upload',
      headers: {
        authorization: staffHeaders.authorization,
        'x-swk-client': 'native',
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipart,
    })
    assert.equal(rawUp.statusCode, 200, rawUp.body)
    const rawFile = rawUp.json().files?.[0]
    assert.ok(rawFile?.id && rawFile?.url.startsWith('/api/social-media/files/'))

    // 2. Staff submits raw video/content for Admin / IT editing
    const subRes = await app.inject({
      method: 'POST',
      url: '/api/social-media/submissions',
      headers: staffHeaders,
      payload: {
        title: 'Marina Gate 2BR Waterfront Tour',
        contentType: 'Video / Reel',
        caption: 'Luxury 2BR in Dubai Marina with full sea view.',
        briefNotes: 'Add SWK intro, subtitles, and upbeat background track.',
        targetPlatforms: ['facebook', 'instagram', 'x', 'reddit', 'youtube', 'whatsapp'],
        rawFiles: [rawFile],
      },
    })
    assert.equal(subRes.statusCode, 200, subRes.body)
    const subId = subRes.json().submission.id
    assert.equal(subRes.json().submission.status, 'Submitted for Editing')

    // 3. Regular non-editor staff CANNOT send back edited content (403)
    const forbiddenEdit = await app.inject({
      method: 'PATCH',
      url: `/api/social-media/submissions/${subId}/edit`,
      headers: staffHeaders,
      payload: { status: 'Edited & Returned', editedCaption: 'Unauthorized edit' },
    })
    assert.equal(forbiddenEdit.statusCode, 403, 'Non-editor staff must be blocked from returning edited content')

    // 4. IT (Talha) and Admin both have Editor access; IT uploads edited file and returns it + publishes to Daily Feed
    const itOverview = await app.inject({ method: 'GET', url: '/api/social-media/overview', headers: itHeaders })
    assert.equal(itOverview.statusCode, 200, itOverview.body)
    assert.equal(itOverview.json().isEditor, true, 'IT / Digital Operations staff must have Social Media Editor access')

    const editedText = 'FINAL-EDITED-REEL-WITH-SWK-BRANDING'
    const editedMultipart = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="marina-tour-edited.txt"',
      'Content-Type: text/plain',
      '',
      editedText,
      `--${boundary}--`,
      '',
    ].join('\r\n')
    const editUp = await app.inject({
      method: 'POST',
      url: '/api/social-media/upload',
      headers: {
        authorization: itHeaders.authorization,
        'x-swk-client': 'native',
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: editedMultipart,
    })
    assert.equal(editUp.statusCode, 200, editUp.body)
    const editedFile = editUp.json().files?.[0]
    assert.ok(editedFile?.url)

    const editRes = await app.inject({
      method: 'PATCH',
      url: `/api/social-media/submissions/${subId}/edit`,
      headers: itHeaders,
      payload: {
        status: 'Edited & Returned',
        editedFiles: [editedFile],
        editedCaption: 'Marina Gate 2BR Full Sea View — Ready to Move! Contact SWK Properties.',
        editedHashtags: '#SWKProperties #DubaiMarina #DubaiRealEstate',
        editorNotes: 'Color-graded, added SWK watermark & bilingual captions.',
        publishToDailyFeed: true,
        shareLink: 'https://www.swkpropertiesuae.com',
      },
    })
    assert.equal(editRes.statusCode, 200, editRes.body)
    assert.equal(editRes.json().submission.status, 'Shared to Daily Feed')
    assert.equal(editRes.json().submission.editedFiles.length, 1)
    const dailyUpdateId = editRes.json().dailyUpdate?.id
    assert.ok(dailyUpdateId, 'publishToDailyFeed must create a Daily Social Update item')

    // Staff can download the edited original file returned by Admin/IT
    const dlEdited = await app.inject({ method: 'GET', url: editedFile.url, headers: staffHeaders })
    assert.equal(dlEdited.statusCode, 200, dlEdited.body)
    assert.equal(dlEdited.body, editedText)

    // 5. Mark daily update status across Facebook, X, Reddit, YouTube, and WhatsApp
    for (const platform of ['facebook', 'x', 'reddit', 'youtube', 'whatsapp'] as const) {
      const pRes = await app.inject({
        method: 'PATCH',
        url: `/api/social-media/daily-updates/${dailyUpdateId}/platform`,
        headers: adminHeaders,
        payload: { platform, status: 'posted', postUrl: `https://${platform}.example.com/swk-post` },
      })
      assert.equal(pRes.statusCode, 200, pRes.body)
    }

    const overviewAfter = await app.inject({ method: 'GET', url: '/api/social-media/overview', headers: staffHeaders })
    assert.equal(overviewAfter.statusCode, 200, overviewAfter.body)
    const ov = overviewAfter.json()
    assert.equal(ov.counts.platformsPostedToday, 5, 'Five social platforms must be marked posted today')
    const upd = ov.dailyUpdates.find((d: any) => d.id === dailyUpdateId)
    assert.ok(upd && upd.postedCount === 5)
    assert.equal(upd.platforms.facebook.status, 'posted')
    assert.equal(upd.platforms.x.status, 'posted')
    assert.equal(upd.platforms.reddit.status, 'posted')
    assert.equal(upd.platforms.youtube.status, 'posted')
    assert.equal(upd.platforms.whatsapp.status, 'posted')

    console.log('✅ Social Media Studio (Raw Upload → Admin/IT Edited Return → Daily Multi-Platform Status) PASSED!')
  } finally {
    await app.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
