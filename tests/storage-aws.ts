/** Uploads and backups in an AWS bucket, next to the server disk and Cloudflare R2: every file stays readable after the setting changes. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'swk-storage-'))
if (!process.env.DATABASE_URL) { process.env.DATABASE_URL = ''; process.env.REQUIRE_DATABASE_URL = 'false' }
Object.assign(process.env, { DEMO_ENABLED: 'false', STARTER_DATA: 'false', OFFPLAN_LAUNCHES: 'false', NODE_ENV: 'test' })

// ---------------------------------------------------------------- a stand-in for AWS ("/<bucket>/<key>") and for R2 ("/r2/<bucket>/<key>")
const objects = new Map<string, Buffer>(), signedFor: string[] = []
let refuse = '', home = 'eu-north-1'
const server = http.createServer((req, res) => {
  const parts: Buffer[] = []
  req.on('data', c => parts.push(c)).on('end', () => {
    const key = decodeURIComponent(req.url!.split('?')[0]!), region = /Credential=[^/]+\/\d+\/([^/]+)\/s3\//.exec(req.headers.authorization ?? '')?.[1] ?? 'none'
    signedFor.push(region)
    const error = (code: number, name: string) => res.writeHead(code, { 'content-type': 'application/xml', 'x-amz-bucket-region': home }).end(`<?xml version="1.0"?><Error><Code>${name}</Code><Message>${name} message</Message></Error>`)
    if (!key.startsWith('/r2/') && region !== home) return error(301, 'PermanentRedirect')
    if (refuse) return error(403, refuse)
    if (req.method === 'PUT') { objects.set(key, Buffer.concat(parts)); return res.writeHead(200, { etag: '"x"' }).end() }
    if (req.method === 'DELETE') { objects.delete(key); return res.writeHead(204).end() }
    const body = objects.get(key)
    return body ? res.writeHead(200, { 'content-length': body.length }).end(body) : error(404, 'NoSuchKey')
  })
})
await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
const at = `http://127.0.0.1:${(server.address() as any).port}`
process.env.AWS_ENDPOINT_URL_S3 = at; process.env.R2_ENDPOINT = `${at}/r2`

const { ensureDirs, config, dirs } = await import('../src/server/config')
const { syncSchema } = await import('../src/server/schema')
const { seedReference, syncSwkStaffRoster } = await import('../src/server/seed')
const { q } = await import('../src/server/db')
const { buildApp } = await import('../src/server/app')
const { runDailyFullBackup } = await import('../src/server/domain/excel-backup')
const { readStored, localPath } = await import('../src/server/domain/ecosystem')

ensureDirs(); syncSchema(); await seedReference(); syncSwkStaffRoster()
q.run(`UPDATE users SET must_change_password = 0 WHERE deleted_at IS NULL`)
let passed = 0
const check = (name: string, cond: unknown, more?: unknown) => { assert.ok(cond, `FAILED: ${name}${more === undefined ? '' : `\n${JSON.stringify(more).slice(0, 1200)}`}`); passed++; console.log(`  [PASS] ${name}`) }

const app = await buildApp()
const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json', 'x-swk-client': 'web' }, payload: { email: 'shabib@swk.properties', password: config.accounts.ownerPassword } })
const owner = { cookie: String(login.headers['set-cookie']).split(';')[0]!, 'x-swk-client': 'web' }
const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: any) => { const r = await app.inject({ method, url, headers: owner, ...(payload ? { payload } : {}) }); return { code: r.statusCode, body: r.json(), text: r.body } }
const save = (patch: Record<string, any>) => call('PUT', '/api/admin/settings', patch)
const party = await call('POST', '/api/e/parties', { name: 'Storage Test LLC', is_customer: true, status: 'Active' })
async function upload(text: string) {
  const b = '----swkstorage'
  const r = await app.inject({ method: 'POST', url: '/api/files', headers: { ...owner, 'content-type': `multipart/form-data; boundary=${b}` }, payload: `--${b}\r\nContent-Disposition: form-data; name="link_entity"\r\n\r\nparties\r\n--${b}\r\nContent-Disposition: form-data; name="link_id"\r\n\r\n${party.body.id}\r\n--${b}\r\nContent-Disposition: form-data; name="file"; filename="note.txt"\r\nContent-Type: text/plain\r\n\r\n${text}\r\n--${b}--\r\n` })
  const body = r.json(), id = body[0]?.id
  return { code: r.statusCode, body, id, stored: id ? String(q.val(`SELECT stored_name FROM attachments WHERE id = ?`, id)) : '' }
}
const download = async (id: number) => (await app.inject({ url: `/api/files/${id}/download`, headers: owner })).body
const onDisk = () => fs.readdirSync(dirs.uploads, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).length

// ---------------------------------------------------------------- settings
const AWS = { s3_region: 'eu-north-1', s3_bucket: 'swk-files', s3_access_key_id: 'AKIATEST', s3_secret_access_key: ' secret-of-aws\n' }
const disk = await upload('on the disk')
check('Without a bucket, files stay on the server disk', disk.code === 200 && !disk.stored.includes(':') && onDisk() === 1, disk)
check('The test names what is missing', /bucket/i.test((await call('POST', '/api/integrations/storage/test')).body.error))
await save(AWS)
const card = (await call('GET', '/api/integrations')).body
check('The secret key is never sent back, and is not readable in the database', card.sections.find((s: any) => s.key === 'storage').values.s3_secret_access_key === '********' && !JSON.stringify(card).includes('secret-of-aws') && !String(q.val(`SELECT value FROM settings WHERE key = 's3_secret_access_key'`)).includes('secret-of-aws'))
check('The card shows it is connected', card.status.storage === true, card.status)
const test = (await call('POST', '/api/integrations/storage/test')).body
check('The test writes to the AWS bucket and leaves nothing behind', test.ok && /AWS/.test(test.provider) && objects.size === 0 && signedFor.length > 0 && signedFor.every(r => r === 'eu-north-1'), { test, signedFor })

// ---------------------------------------------------------------- uploads
await save({ storage_provider: 's3' })
const aws = await upload('in the bucket')
check('A new upload goes to the AWS bucket and off the disk', aws.code === 200 && aws.stored.startsWith('s3:uploads/') && objects.get(`/swk-files/${aws.stored.slice(3)}`)?.toString() === 'in the bucket' && onDisk() === 1, { aws, keys: [...objects.keys()] })
check('It opens again, and so does the older file on the disk', await download(aws.id) === 'in the bucket' && await download(disk.id) === 'on the disk')
check('Other parts of the OS read it too, and do not look for it on the disk', (await readStored(aws.stored)).toString() === 'in the bucket' && localPath(aws.stored) === null)
await save({ r2_account_id: 'a'.repeat(32), r2_access_key_id: 'x', r2_secret_access_key: 'y', r2_bucket: 'old', storage_provider: 'r2' })
const r2 = await upload('in cloudflare')
await save({ storage_provider: 's3' })
check('Files in Cloudflare R2 still open while new ones go to AWS', r2.stored.startsWith('r2:uploads/') && objects.has(`/r2/old/${r2.stored.slice(3)}`) && await download(r2.id) === 'in cloudflare' && await download(aws.id) === 'in the bucket', r2)

// ---------------------------------------------------------------- the wrong region, and a refusal
await save({ s3_region: 'eu-central-1' })
check('A bucket in another region is found by itself', (await call('POST', '/api/integrations/storage/test')).body.ok === true)
await save({ s3_region: 'http://elsewhere' })
check('A region that is not a region is refused', /region/i.test((await call('POST', '/api/integrations/storage/test')).body.error))
await save({ s3_region: 'eu-north-1' })
refuse = 'InvalidAccessKeyId'
const attachments = Number(q.val(`SELECT COUNT(*) FROM attachments`)), refused = await upload('not taken')
check('A refused upload says who refused it and why, and leaves nothing behind', refused.code === 500 && /AWS/.test(refused.body.error) && /InvalidAccessKeyId/.test(refused.body.error) && Number(q.val(`SELECT COUNT(*) FROM attachments`)) === attachments && onDisk() === 1, refused)
check('The test gives the reason too', /InvalidAccessKeyId/.test((await call('POST', '/api/integrations/storage/test')).body.error))
refuse = ''

// ---------------------------------------------------------------- backups
const backups = (place: string) => [...objects.keys()].filter(k => k.startsWith(`${place}/backups/`)).length
const now = await call('POST', '/api/integrations/backup-r2')
check('"Back up now" copies the database to the AWS bucket, not to R2', now.code === 200 && /AWS/.test(now.body.store) && backups('/swk-files') === 1 && backups('/r2/old') === 0, now)
refuse = 'AccessDenied'
const failed = await call('POST', '/api/integrations/backup-r2')
check('A backup the bucket refuses says so', failed.code === 500 && /AWS/.test(failed.body.error) && /AccessDenied/.test(failed.body.error), failed)
refuse = ''
await save({ r2_backup_nightly: false })
check('Nightly backups stay on the server when the box is not ticked', (await runDailyFullBackup('daily-auto')).uploaded_to === null && backups('/swk-files') === 1)
await save({ r2_backup_nightly: true })
check('A full backup copies the database and the Excel file', /AWS/.test(String((await runDailyFullBackup('manual')).uploaded_to)) && backups('/swk-files') === 3)

await app.close(); server.close()
console.log(`\n${passed} passed`)
process.exit(0)
