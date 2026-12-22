import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Every place the app uploads a file, for every role: the file arrives, can be opened again, and the form after it submits.
process.env.DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'swk-uploads-'))
process.env.APP_SECRET ||= 'test-swk-uploads-secret-0123456789'
process.env.DEMO_ENABLED = 'false'

async function main() {
  // Expo's fetch refuses { uri } file parts, so the app must send every form through sendForm() (XMLHttpRequest).
  const src = 'mobile-native/src'
  for (const f of fs.readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f) && !f.includes('workspace'))) {
    const s = fs.readFileSync(path.join(src, f), 'utf8')
    if (/new FormData\(/.test(s)) assert.ok(f === path.join('lib', 'api.ts') && /xhr\.send\(form\)/.test(s) && !/body: form\b/.test(s), `${f}: send files with uploadForm()`)
  }

  // The website's JSON helper must send a FormData untouched, or the files are lost.
  assert.match(fs.readFileSync('src/web/lib/api.ts', 'utf8'), /isForm \? body : JSON\.stringify\(body\)/)

  const { q } = await import('../src/server/db')
  const { syncSchema } = await import('../src/server/schema')
  const { seedReference } = await import('../src/server/seed')
  const { hashPassword } = await import('../src/server/auth')
  const { buildApp } = await import('../src/server/app')
  syncSchema()
  await seedReference()
  const pw = 'SwkUploads-2026!'
  q.run(`UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE party_id IS NULL`, hashPassword(pw))
  const app = await buildApp()
  await app.ready()

  const webp = Buffer.concat([Buffer.from('RIFF\x10\0\0\0WEBPVP8 ', 'latin1'), Buffer.alloc(40)])
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)])
  const mp4 = Buffer.concat([Buffer.from('\0\0\0\x18ftypisom', 'latin1'), Buffer.alloc(30 * 1024 * 1024)]) // over the old 25 MB limit
  /** The form exactly as React Native writes it: the file name is percent-encoded. */
  const form = (fields: Record<string, string>, files: [name: string, type: string, body: Buffer][]) => {
    const b = 'swkBoundary', parts: Buffer[] = []
    for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${b}\r\ncontent-disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`))
    for (const [n, t, body] of files) parts.push(Buffer.from(`--${b}\r\ncontent-disposition: form-data; name="file"; filename="${encodeURIComponent(n)}"\r\ncontent-type: ${t}\r\n\r\n`), body, Buffer.from('\r\n'))
    return { payload: Buffer.concat([...parts, Buffer.from(`--${b}--\r\n`)]), type: `multipart/form-data; boundary=${b}` }
  }
  for (const email of ['shabib@swk.properties', 'admin@swk.properties', 'haseeb@swk.properties', 'rex@swk.properties', 'talha@swk.properties', 'fareed@swk.rent']) {
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-swk-client': 'native' }, payload: { email, password: pw } })
    assert.equal(login.statusCode, 200, login.body)
    const headers = { authorization: `Bearer ${login.json().token}`, 'x-swk-client': 'native' }
    const send = (url: string, f: ReturnType<typeof form>) => app.inject({ method: 'POST', url, headers: { ...headers, 'content-type': f.type }, payload: f.payload })
    const call = async (method: 'GET' | 'POST', url: string, payload?: object) => { const r = await app.inject({ method, url, headers, ...(payload ? { payload } : {}) }); assert.equal(r.statusCode, 200, `${email} ${url}: ${r.body.slice(0, 300)}`); return r.json() }

    // My documents
    let r = await send('/api/v1/attachments', form({ scope: 'users', entityId: '0', category: 'General', expiryDate: '2027-03-31' }, [['Emirates ID ملف 1.jpg', 'image/jpeg', webp], ['scan.pdf', 'application/pdf', Buffer.from('\n%PDF-1.7 test')]]))
    assert.equal(r.statusCode, 200, `${email} document: ${r.body}`)
    const doc = r.json().attachments[0]
    assert.equal(doc.name, 'Emirates ID ملف 1.jpg')
    const file = await app.inject({ url: doc.downloadUrl, headers })
    assert.equal(file.statusCode, 200)
    assert.deepEqual(file.rawPayload, webp)

    // A task with a file
    const task = await call('POST', '/api/v1/tasks', { title: 'With a file', description: '', priority: 'Medium', dueDate: '2027-01-01' })
    r = await send('/api/v1/attachments', form({ scope: 'tasks', entityId: String(task.task.id), category: 'General' }, [['photo.jpg', 'image/jpeg', jpg]]))
    assert.equal(r.statusCode, 200, `${email} task file: ${r.body}`)

    // Chat file
    r = await send('/api/v1/attachments', form({ scope: 'inside-chat', entityId: `general-${Date.now()}` }, [['voice.m4a', 'audio/mp4', Buffer.concat([Buffer.from('\0\0\0\x18ftypM4A ', 'latin1'), Buffer.alloc(50)])]]))
    assert.equal(r.statusCode, 200, `${email} chat file: ${r.body}`)

    // Social media: a long phone video, then the submit
    r = await send('/api/social-media/upload', form({}, [['My tower video.mp4', 'video/mp4', mp4]]))
    assert.equal(r.statusCode, 200, `${email} video: ${r.body.slice(0, 200)}`)
    const files = r.json().files
    assert.equal(files[0].name, 'My tower video.mp4')
    const sub = await call('POST', '/api/social-media/submissions', { title: 'My tower video', contentType: 'Video / Reel', caption: '', briefNotes: '', targetPlatforms: ['facebook', 'instagram', 'x', 'reddit', 'youtube', 'whatsapp'], rawFiles: files })
    assert.equal(sub.submission.rawFiles.length, 1)
    assert.equal((await app.inject({ url: files[0].url, headers: { ...headers, range: 'bytes=0-9' } })).statusCode, 206)

    // Still refused: a program, and a page dressed up as a photo
    for (const bad of [['x.exe', Buffer.from('MZ')], ['x.jpg', Buffer.from('<html><script>')]] as [string, Buffer][]) {
      r = await send('/api/v1/attachments', form({ scope: 'users', entityId: '0' }, [[bad[0], 'image/jpeg', bad[1]]]))
      assert.equal(r.statusCode, 400, `${bad[0]} must be refused`)
    }
  }
  await app.close()
  console.log('uploads: all checks passed')
}
main().then(() => process.exit(0), e => { console.error(e); process.exit(1) })
