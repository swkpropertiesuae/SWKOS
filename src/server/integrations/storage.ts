import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand,HeadBucketCommand } from '@aws-sdk/client-s3'
import { getSetting } from '../settings'
import { config, dirs } from '../config'
import { bad } from '../util'

const R2_ACCOUNT_ID_RE = /^[a-f0-9]{16,64}$/i
const MAX_STREAM_BUFFER_BYTES = Math.max(50, config.maxUploadMb * 2) * 1024 * 1024

const awsS3Bucket = () => String(process.env.AWS_S3_BUCKET || '').trim()
const awsS3Region = () => String(process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'me-central-1').trim()
export const awsS3Configured = () => Boolean(awsS3Bucket())

export const r2Configured = () => !!(getSetting('r2_account_id') && getSetting('r2_access_key_id') && getSetting('r2_secret_access_key') && getSetting('r2_bucket'))
export const useR2 = () => awsS3Configured() || (getSetting('storage_provider') === 'r2' && r2Configured())

let client: S3Client | null = null, sig = ''
function s3(): S3Client {
  if (awsS3Configured()) {
    const region = awsS3Region()
    const keyId = String(process.env.AWS_ACCESS_KEY_ID || '').trim()
    const secret = String(process.env.AWS_SECRET_ACCESS_KEY || '').trim()
    const ep = String(process.env.AWS_S3_ENDPOINT || '').trim()
    const s = `aws|${region}|${ep}|${keyId}|${secret ? 'set' : 'iam'}`
    if (!client || s !== sig) {
      client = new S3Client({
        region,
        ...(ep ? { endpoint: ep, forcePathStyle: true } : {}),
        // When running on EC2 with an attached IAM Role, omit static credentials so SDK uses IMDSv2 automatically.
        ...(keyId && secret ? { credentials: { accessKeyId: keyId, secretAccessKey: secret } } : {}),
      })
      sig = s
    }
    return client
  }
  const acctId = String(getSetting('r2_account_id') || '').trim()
  const ep = process.env.R2_ENDPOINT
  if (!ep && !R2_ACCOUNT_ID_RE.test(acctId)) {
    throw bad('Invalid Cloudflare R2 Account ID format (expected 16–64 hex characters)')
  }
  const s = `${ep || ''}|${acctId}|${getSetting('r2_access_key_id')}|${getSetting('r2_secret_access_key')}`
  if (!client || s !== sig) {
    client = new S3Client({ region: 'auto', endpoint: ep || `https://${acctId}.r2.cloudflarestorage.com`, forcePathStyle: !!ep, credentials: { accessKeyId: getSetting('r2_access_key_id'), secretAccessKey: getSetting('r2_secret_access_key') } })
    sig = s
  }
  return client
}
const bucket = () => (awsS3Configured() ? awsS3Bucket() : String(getSetting('r2_bucket')))

export async function r2Put(key: string, body: Buffer | fs.ReadStream, contentType = 'application/octet-stream') {
  const buf = Buffer.isBuffer(body) ? body : await streamToBuffer(body)
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: buf, ContentType: contentType }))
}
export async function r2Get(key: string): Promise<Readable> {
  const r = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }))
  return r.Body as Readable
}
export async function r2Delete(key: string) { await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key })) }
export async function r2Test(): Promise<{ ok: boolean; error?: string }> {
  if (!awsS3Configured() && !r2Configured()) return { ok: false, error: 'Account id, access key, secret and bucket are required' }
  try { await s3().send(new HeadBucketCommand({ Bucket: bucket() })); return { ok: true } } catch (e: any) { return { ok: false, error: String(e?.message ?? e) } }
}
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

/** stored_name convention: "r2:<key>" lives in R2, anything else is a path under data/uploads. */
export const isR2Name = (n: string) => n.startsWith('r2:')
export async function openStored(stored: string): Promise<Readable | null> {
  if (isR2Name(stored)) return r2Get(stored.slice(3))
  const full = resolveContainedUpload(stored)
  if (!full) return null
  return fs.createReadStream(full)
}
/** Move a freshly saved local upload into R2 when R2 is the active store; returns the stored name to persist. */
export async function persistUpload(stored: string, mime: string): Promise<string> {
  if (!useR2()) return stored
  const full = resolveContainedUpload(stored)
  if (!full) throw bad('Stored upload file not found')
  const rel = path.relative(fs.realpathSync(path.resolve(dirs.uploads)), full).replace(/\\/g, '/')
  const key = `uploads/${rel}`
  const st = fs.statSync(full)
  if (st.size > MAX_STREAM_BUFFER_BYTES) throw bad('Upload exceeds maximum size')
  await r2Put(key, fs.readFileSync(full), mime)
  fs.unlinkSync(full)
  return 'r2:' + key
}
export async function removeStored(stored: string) {
  try {
    if (isR2Name(stored)) {
      await r2Delete(stored.slice(3))
    } else {
      const f = resolveContainedUpload(stored)
      if (f) fs.rmSync(f, { force: true })
    }
  } catch { /* ignore */ }
}
