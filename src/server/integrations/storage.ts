import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand,ListObjectsV2Command,type S3ClientConfig } from '@aws-sdk/client-s3'
import { getSetting } from '../settings'
import { config, dirs } from '../config'
import { bad, HttpError } from '../util'

const R2_ACCOUNT_ID_RE = /^[a-f0-9]{16,64}$/i
const AWS_REGION_RE = /^[a-z]{2}(-[a-z]+)+-\d$/
const MAX_STREAM_BUFFER_BYTES = Math.max(50, config.maxUploadMb * 2) * 1024 * 1024

/** Places for files outside the server. A stored name starts with its place ("s3:<key>", "r2:<key>"), so a file stays readable after the setting changes. */
export const CLOUDS = { s3: 'the AWS bucket', r2: 'Cloudflare R2' } as const
export type Cloud = keyof typeof CLOUDS
const setting = (c: Cloud, name: string) => String(getSetting(`${c}_${name}`) ?? '').trim()
export const cloudReady = (c: Cloud) => [c === 's3' ? 'region' : 'account_id', 'bucket', 'access_key_id', 'secret_access_key'].every(k => setting(c, k))
const chosen = (): Cloud | null => { const p = getSetting('storage_provider'); return p === 's3' || p === 'r2' ? p : null }
/** Where new uploads go; null is the disk of the server. */
export const uploadCloud = (): Cloud | null => { const c = chosen(); return c && cloudReady(c) ? c : null }
/** Where backups are copied to: the place chosen for uploads, or else the one that has its keys. */
export const backupCloud = (): Cloud | null => uploadCloud() ?? (cloudReady('s3') ? 's3' : cloudReady('r2') ? 'r2' : null)

const clients: Partial<Record<Cloud, { sig: string; client: S3Client }>> = {}
function connect(c: Cloud): S3Client {
  const credentials = { accessKeyId: setting(c, 'access_key_id'), secretAccessKey: setting(c, 'secret_access_key') }
  let where: S3ClientConfig
  if (c === 's3') {
    const region = setting(c, 'region')
    if (!AWS_REGION_RE.test(region)) throw bad('This is not an AWS region. Stockholm is eu-north-1')
    where = { region, followRegionRedirects: true }
  } else {
    const acctId = setting(c, 'account_id'), ep = process.env.R2_ENDPOINT
    if (!ep && !R2_ACCOUNT_ID_RE.test(acctId)) throw bad('Invalid Cloudflare R2 Account ID format (expected 16–64 hex characters)')
    where = { region: 'auto', endpoint: ep || `https://${acctId}.r2.cloudflarestorage.com`, forcePathStyle: !!ep }
  }
  const sig = JSON.stringify([where, credentials])
  if (clients[c]?.sig !== sig) clients[c] = { sig, client: new S3Client({ ...where, credentials }) }
  return clients[c]!.client
}

export async function cloudPut(c: Cloud, key: string, body: Buffer | fs.ReadStream, contentType = 'application/octet-stream') {
  const buf = Buffer.isBuffer(body) ? body : await streamToBuffer(body)
  await connect(c).send(new PutObjectCommand({ Bucket: setting(c, 'bucket'), Key: key, Body: buf, ContentType: contentType }))
}
export async function cloudGet(c: Cloud, key: string): Promise<Readable> {
  const r = await connect(c).send(new GetObjectCommand({ Bucket: setting(c, 'bucket'), Key: key }))
  return r.Body as Readable
}
export async function cloudDelete(c: Cloud, key: string) { await connect(c).send(new DeleteObjectCommand({ Bucket: setting(c, 'bucket'), Key: key })) }
export async function cloudList(c: Cloud, prefix: string): Promise<string[]> {
  const keys: string[] = []
  let next: string | undefined
  do {
    const r = await connect(c).send(new ListObjectsV2Command({ Bucket: setting(c, 'bucket'), Prefix: prefix, ContinuationToken: next }))
    for (const o of r.Contents ?? []) if (o.Key) keys.push(o.Key)
    next = r.NextContinuationToken
  } while (next)
  return keys
}
/** Writes and removes a small file: only that proves that uploads will work. */
export async function cloudTest(): Promise<{ ok: boolean; provider?: string; error?: string }> {
  const c = chosen() ?? backupCloud()
  if (!c) return { ok: false, error: 'Fill in the fields of the AWS bucket or of Cloudflare R2 first' }
  if (!cloudReady(c)) return { ok: false, error: `${c === 's3' ? 'Region' : 'Account ID'}, bucket name, access key ID and secret access key are required for ${CLOUDS[c]}` }
  try {
    const key = `connection-test-${Date.now()}.txt`
    await cloudPut(c, key, Buffer.from('SWK OS connection test'), 'text/plain')
    await cloudDelete(c, key)
    return { ok: true, provider: CLOUDS[c] }
  } catch (e: any) { return { ok: false, error: `${CLOUDS[c]}: ${e?.name ?? 'Error'}: ${e?.message ?? e}` } }
}
/** Tells the person which place refused the file and why, instead of a general error. */
export const refusedBy = (c: Cloud, what: string, e: any) => e instanceof HttpError ? e : new HttpError(500, `${what} could not be stored: ${CLOUDS[c]} did not take it (${e?.name ?? 'no answer'}). Tell the Admin.`)
async function streamToBuffer(s: NodeJS.ReadableStream): Promise<Buffer> {
  const c: Buffer[] = []
  let total = 0
  for await (const x of s) {
    const chunk = Buffer.from(x as any)
    total += chunk.byteLength
    if (total > MAX_STREAM_BUFFER_BYTES) {
      throw bad('File exceeds maximum allowed upload buffer size')
    }
    c.push(chunk)
  }
  return Buffer.concat(c, total)
}

/** Strict upload root containment preventing prefix traversal (`../uploads_other`) and symlink escape. */
function resolveContainedUpload(stored: string): string | null {
  if (!stored || typeof stored !== 'string' || stored.includes('\0')) return null
  const root = path.resolve(dirs.uploads)
  const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep
  const candidate = path.resolve(root, stored)
  if (!candidate.startsWith(rootPrefix)) return null
  if (!fs.existsSync(candidate)) return null
  try {
    const realRoot = fs.realpathSync(root)
    const realRootPrefix = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep
    const realCandidate = fs.realpathSync(candidate)
    if (!realCandidate.startsWith(realRootPrefix)) return null
    const st = fs.statSync(realCandidate)
    if (!st.isFile()) return null
    return realCandidate
  } catch {
    return null
  }
}

/** The place of a stored file; null for a path under data/uploads. */
export const cloudOf = (stored: string): Cloud | null => stored.startsWith('s3:') ? 's3' : stored.startsWith('r2:') ? 'r2' : null
export async function openStored(stored: string): Promise<Readable | null> {
  const c = cloudOf(stored)
  if (c) return cloudGet(c, stored.slice(3))
  const full = resolveContainedUpload(stored)
  if (!full) return null
  return fs.createReadStream(full)
}
/** Move a freshly saved local upload into the cloud chosen for uploads; returns the stored name to persist. */
export async function persistUpload(stored: string, mime: string): Promise<string> {
  const c = uploadCloud()
  if (!c) return stored
  const full = resolveContainedUpload(stored)
  if (!full) throw bad('Stored upload file not found')
  const rel = path.relative(fs.realpathSync(path.resolve(dirs.uploads)), full).replace(/\\/g, '/')
  const key = `uploads/${rel}`
  const st = fs.statSync(full)
  if (st.size > MAX_STREAM_BUFFER_BYTES) throw bad('Upload exceeds maximum size')
  try { await cloudPut(c, key, fs.readFileSync(full), mime) } catch (e) { console.error(`upload to ${CLOUDS[c]} failed:`, e); throw refusedBy(c, 'The file', e) }
  fs.unlinkSync(full)
  return `${c}:${key}`
}
export async function removeStored(stored: string) {
  try {
    const c = cloudOf(stored)
    if (c) {
      await cloudDelete(c, stored.slice(3))
    } else {
      const f = resolveContainedUpload(stored)
      if (f) fs.rmSync(f, { force: true })
    }
  } catch { /* ignore */ }
}
