import type { FastifyInstance } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { config } from '../config'
import { HttpError } from '../util'

/**
 * Android app download served by SWK OS itself. CI publishes the signed APK of every main build as the
 * public "android-latest" release; the server fetches it once, keeps it under DATA_DIR/app and serves it
 * from os.swk.properties, so staff never see GitHub.
 */
const REPO = process.env.SWK_APP_REPO || 'swkpropertiesuae/SWKOS'
const TAG = 'android-latest'
const META_TTL_MS = 10 * 60_000

type Meta = { assetId: number; url: string; size: number; updatedAt: string; sha: string }
let meta: { at: number; value: Meta | null } | null = null
let inflight: Promise<string> | null = null

const appDir = () => path.join(config.dataDir, 'app')
const fileFor = (m: Meta) => path.join(appDir(), `swk-os-android-${m.assetId}.apk`)

async function latestMeta(): Promise<Meta | null> {
  if (meta && Date.now() - meta.at < META_TTL_MS) return meta.value
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${TAG}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'swk-os-app-download' },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null)
  if (!res || !res.ok) {
    // Keep serving the last known build if GitHub is unreachable.
    if (meta?.value) return meta.value
    meta = { at: Date.now(), value: null }
    return null
  }
  const rel: any = await res.json()
  const asset = (rel.assets || []).find((a: any) => /\.apk$/i.test(a.name))
  const value: Meta | null = asset
    ? { assetId: asset.id, url: asset.browser_download_url, size: asset.size, updatedAt: asset.updated_at, sha: String(rel.target_commitish || '').slice(0, 7) }
    : null
  meta = { at: Date.now(), value }
  return value
}

async function ensureFile(m: Meta): Promise<string> {
  const file = fileFor(m)
  if (fs.existsSync(file) && fs.statSync(file).size === m.size) return file
  inflight ??= (async () => {
    fs.mkdirSync(appDir(), { recursive: true })
    const res = await fetch(m.url, { redirect: 'follow', signal: AbortSignal.timeout(180_000) })
    if (!res.ok || !res.body) throw new HttpError(502, 'Could not fetch the app file. Try again in a minute.')
    const tmp = `${file}.part`
    await pipeline(Readable.fromWeb(res.body as any), fs.createWriteStream(tmp))
    if (fs.statSync(tmp).size !== m.size) { fs.rmSync(tmp, { force: true }); throw new HttpError(502, 'The app file was incomplete. Try again.') }
    fs.renameSync(tmp, file)
    // Remove older builds.
    for (const f of fs.readdirSync(appDir())) if (f.endsWith('.apk') && path.join(appDir(), f) !== file) fs.rmSync(path.join(appDir(), f), { force: true })
    return file
  })().finally(() => { inflight = null })
  return inflight
}

export default async function appDownloadRoutes(app: FastifyInstance) {
  app.get('/api/public/app/android.json', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async () => {
    const m = await latestMeta()
    return m ? { available: true, size: m.size, updated_at: m.updatedAt, build: m.sha } : { available: false }
  })

  app.get('/api/public/app/android.apk', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const m = await latestMeta()
    if (!m) throw new HttpError(404, 'The Android app is not available yet.')
    const file = await ensureFile(m)
    reply
      .header('content-type', 'application/vnd.android.package-archive')
      .header('content-length', String(fs.statSync(file).size))
      .header('content-disposition', 'attachment; filename="SWK-OS.apk"')
      .header('cache-control', 'no-cache')
    return reply.send(fs.createReadStream(file))
  })
}
