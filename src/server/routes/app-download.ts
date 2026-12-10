import type { FastifyInstance } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { config } from '../config'
import { HttpError } from '../util'

/**
 * Native Mobile App Downloads served directly by SWK OS.
 * Prefers the native React Native (Expo 58) "mobile-latest" release (Android APK, Google Play AAB,
 * iOS IPA, and iOS Simulator .app.zip), falling back to "android-latest" if mobile-latest is still building.
 */
const REPO = process.env.SWK_APP_REPO || 'swkpropertiesuae/SWKOS'
const PRIMARY_TAG = 'mobile-latest'
const FALLBACK_TAG = 'android-latest'
const META_TTL_MS = 10 * 60_000

function githubHeaders(): Record<string, string> {
  const h: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': 'swk-os-app-download',
  }
  const tok = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim()
  if (tok) h.authorization = `Bearer ${tok}`
  return h
}

type AssetMeta = { assetId: number; name: string; url: string; size: number; updatedAt: string }
type ReleaseMeta = {
  tag: string
  title: string
  notes: string
  publishedAt: string
  releaseUrl: string
  sha: string
  androidApk: AssetMeta | null
  androidAab: AssetMeta | null
  iosIpa: AssetMeta | null
  iosSim: AssetMeta | null
}

let cached: { at: number; value: ReleaseMeta | null } | null = null
const inflight = new Map<string, Promise<string>>()

const appDir = () => path.join(config.dataDir, 'app')
const fileFor = (a: AssetMeta, ext: string) => path.join(appDir(), `swk-os-${a.assetId}${ext}`)

function pickAsset(assets: any[], re: RegExp): AssetMeta | null {
  const found = (assets || []).find((a: any) => re.test(String(a?.name || '')))
  if (!found) return null
  return {
    assetId: Number(found.id),
    name: String(found.name),
    url: String(found.browser_download_url),
    size: Number(found.size || 0),
    updatedAt: String(found.updated_at || ''),
  }
}

async function fetchReleaseTag(tag: string): Promise<ReleaseMeta | null> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${tag}`, {
    headers: githubHeaders(),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null)
  if (!res || !res.ok) return null
  const rel: any = await res.json()
  const assets = Array.isArray(rel.assets) ? rel.assets : []
  const androidApk = pickAsset(assets, /\.apk$/i)
  const androidAab = pickAsset(assets, /\.aab$/i)
  const iosIpa = pickAsset(assets, /\.ipa$/i)
  const iosSim = pickAsset(assets, /simulator.*\.zip$|\.app\.zip$/i)
  if (!androidApk && !androidAab && !iosIpa && !iosSim) return null
  return {
    tag,
    title: String(rel.name || 'SWK Properties OS Mobile App'),
    notes: String(rel.body || ''),
    publishedAt: String(rel.published_at || androidApk?.updatedAt || ''),
    releaseUrl: String(rel.html_url || `https://github.com/${REPO}/releases/tag/${tag}`),
    sha: String(rel.target_commitish || '').slice(0, 7),
    androidApk,
    androidAab,
    iosIpa,
    iosSim,
  }
}

async function latestRelease(): Promise<ReleaseMeta | null> {
  if (cached && Date.now() - cached.at < META_TTL_MS) return cached.value
  const primary = await fetchReleaseTag(PRIMARY_TAG)
  const value = primary ?? (await fetchReleaseTag(FALLBACK_TAG))
  if (!value && cached?.value) return cached.value
  cached = { at: Date.now(), value }
  return value
}

async function ensureAssetFile(a: AssetMeta, ext: string): Promise<string> {
  const file = fileFor(a, ext)
  if (fs.existsSync(file) && fs.statSync(file).size === a.size) return file
  const existing = inflight.get(file)
  if (existing) return existing
  const promise = (async () => {
    fs.mkdirSync(appDir(), { recursive: true })
    const res = await fetch(a.url, {
      headers: { 'user-agent': 'swk-os-app-download' },
      redirect: 'follow',
      signal: AbortSignal.timeout(240_000),
    })
    if (!res.ok || !res.body) throw new HttpError(502, 'Could not fetch the app file. Try again in a minute.')
    const tmp = `${file}.part`
    try {
      await pipeline(Readable.fromWeb(res.body as any), fs.createWriteStream(tmp))
      const written = fs.statSync(tmp).size
      if (a.size > 0 && written !== a.size) {
        fs.rmSync(tmp, { force: true })
        throw new HttpError(502, 'The app file was incomplete. Try again.')
      }
      fs.renameSync(tmp, file)
    } catch (e) {
      try { fs.rmSync(tmp, { force: true }) } catch { /* ignore */ }
      throw e
    }
    for (const f of fs.readdirSync(appDir())) {
      if (f.startsWith('swk-os-') && f.endsWith(ext) && path.join(appDir(), f) !== file) fs.rmSync(path.join(appDir(), f), { force: true })
    }
    return file
  })().finally(() => { inflight.delete(file) })
  inflight.set(file, promise)
  return promise
}

function publicAssetMeta(a: AssetMeta | null, downloadPath: string) {
  if (!a) return null
  return {
    name: a.name,
    size: a.size,
    updatedAt: a.updatedAt,
    downloadPath,
  }
}

const INSIDE_TAG = 'inside-latest'
let cachedInside: { at: number; value: ReleaseMeta | null } | null = null

async function latestInsideRelease(): Promise<ReleaseMeta | null> {
  if (cachedInside && Date.now() - cachedInside.at < META_TTL_MS) return cachedInside.value
  const value = await fetchReleaseTag(INSIDE_TAG)
  if (!value && cachedInside?.value) return cachedInside.value
  cachedInside = { at: Date.now(), value }
  return value
}

const insideFileFor = (a: AssetMeta, ext: string) => path.join(appDir(), `swk-inside-${a.assetId}${ext}`)

async function ensureInsideAssetFile(a: AssetMeta, ext: string): Promise<string> {
  const file = insideFileFor(a, ext)
  if (fs.existsSync(file) && fs.statSync(file).size === a.size) return file
  const existing = inflight.get(file)
  if (existing) return existing
  const promise = (async () => {
    fs.mkdirSync(appDir(), { recursive: true })
    const res = await fetch(a.url, {
      headers: { 'user-agent': 'swk-os-app-download' },
      redirect: 'follow',
      signal: AbortSignal.timeout(240_000),
    })
    if (!res.ok || !res.body) throw new HttpError(502, 'Could not fetch the SWK Inside app file. Try again in a minute.')
    const tmp = `${file}.part`
    try {
      await pipeline(Readable.fromWeb(res.body as any), fs.createWriteStream(tmp))
      const written = fs.statSync(tmp).size
      if (a.size > 0 && written !== a.size) {
        fs.rmSync(tmp, { force: true })
        throw new HttpError(502, 'The SWK Inside app file was incomplete. Try again.')
      }
      fs.renameSync(tmp, file)
    } catch (e) {
      try { fs.rmSync(tmp, { force: true }) } catch { /* ignore */ }
      throw e
    }
    for (const f of fs.readdirSync(appDir())) {
      if (f.startsWith('swk-inside-') && f.endsWith(ext) && path.join(appDir(), f) !== file) {
        fs.rmSync(path.join(appDir(), f), { force: true })
      }
    }
    return file
  })().finally(() => { inflight.delete(file) })
  inflight.set(file, promise)
  return promise
}

export default async function appDownloadRoutes(app: FastifyInstance) {
  app.get('/api/public/app/mobile-release.json', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async () => {
    const rel = await latestRelease()
    if (!rel) return { available: false }
    return {
      available: true,
      tag: rel.tag,
      title: rel.title,
      published_at: rel.publishedAt,
      build: rel.sha,
      assets: {
        androidApk: publicAssetMeta(rel.androidApk, '/api/public/app/android.apk'),
        androidAab: publicAssetMeta(rel.androidAab, '/api/public/app/android.aab'),
        iosIpa: publicAssetMeta(rel.iosIpa, '/api/public/app/ios.ipa'),
        iosSim: publicAssetMeta(rel.iosSim, '/api/public/app/ios-simulator.zip'),
      },
    }
  })

  app.get('/api/public/app/inside-release.json', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async () => {
    const rel = await latestInsideRelease()
    if (!rel) {
      return {
        available: false,
        pwaAvailable: true,
        launchPath: '/inside',
        manifestPath: '/inside-manifest.webmanifest?v=swk-inside-v3',
      }
    }
    return {
      available: true,
      pwaAvailable: true,
      launchPath: '/inside',
      manifestPath: '/inside-manifest.webmanifest?v=swk-inside-v3',
      tag: rel.tag,
      title: rel.title || 'SWK Inside Standalone App',
      published_at: rel.publishedAt,
      build: rel.sha,
      assets: {
        androidApk: publicAssetMeta(rel.androidApk, '/api/public/app/inside-android.apk'),
        androidAab: publicAssetMeta(rel.androidAab, '/api/public/app/inside-android.aab'),
        iosIpa: publicAssetMeta(rel.iosIpa, '/api/public/app/inside-ios.ipa'),
      },
    }
  })

  app.get('/api/public/app/inside-android.apk', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const rel = await latestInsideRelease()
    const apk = rel?.androidApk
    if (!apk) throw new HttpError(404, 'The standalone SWK Inside Android APK is being prepared. You can install the instant standalone app now from /get-inside.')
    const file = await ensureInsideAssetFile(apk, '.apk')
    reply
      .header('content-type', 'application/vnd.android.package-archive')
      .header('content-length', String(fs.statSync(file).size))
      .header('content-disposition', 'attachment; filename="SWK-Inside-Android.apk"')
      .header('cache-control', 'no-cache')
    return reply.send(fs.createReadStream(file))
  })

  app.get('/api/public/app/inside-android.aab', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const rel = await latestInsideRelease()
    const aab = rel?.androidAab
    if (!aab) throw new HttpError(404, 'The SWK Inside Play Store bundle is not available yet.')
    const file = await ensureInsideAssetFile(aab, '.aab')
    reply
      .header('content-type', 'application/octet-stream')
      .header('content-length', String(fs.statSync(file).size))
      .header('content-disposition', 'attachment; filename="SWK-Inside-PlayStore.aab"')
      .header('cache-control', 'no-cache')
    return reply.send(fs.createReadStream(file))
  })

  app.get('/api/public/app/inside-ios.ipa', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const rel = await latestInsideRelease()
    const ipa = rel?.iosIpa
    if (!ipa) throw new HttpError(404, 'Use Safari Add to Home Screen at /get-inside for instant standalone SWK Inside on iPhone & iPad.')
    const file = await ensureInsideAssetFile(ipa, '.ipa')
    reply
      .header('content-type', 'application/octet-stream')
      .header('content-length', String(fs.statSync(file).size))
      .header('content-disposition', 'attachment; filename="SWK-Inside-iOS.ipa"')
      .header('cache-control', 'no-cache')
    return reply.send(fs.createReadStream(file))
  })

  app.get('/api/public/app/android.json', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async () => {
    const rel = await latestRelease()
    const apk = rel?.androidApk
    return apk ? { available: true, size: apk.size, updated_at: apk.updatedAt, build: rel?.sha || '', tag: rel?.tag || PRIMARY_TAG } : { available: false }
  })

  app.get('/api/public/app/android.apk', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const rel = await latestRelease()
    const apk = rel?.androidApk
    if (!apk) throw new HttpError(404, 'The Android APK is not available yet.')
    const file = await ensureAssetFile(apk, '.apk')
    reply
      .header('content-type', 'application/vnd.android.package-archive')
      .header('content-length', String(fs.statSync(file).size))
      .header('content-disposition', 'attachment; filename="SWK-Properties-Android.apk"')
      .header('cache-control', 'no-cache')
    return reply.send(fs.createReadStream(file))
  })

  app.get('/api/public/app/android.aab', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const rel = await latestRelease()
    const aab = rel?.androidAab
    if (!aab) throw new HttpError(404, 'The Google Play AAB bundle is not available yet.')
    const file = await ensureAssetFile(aab, '.aab')
    reply
      .header('content-type', 'application/octet-stream')
      .header('content-length', String(fs.statSync(file).size))
      .header('content-disposition', 'attachment; filename="SWK-Properties-Android.aab"')
      .header('cache-control', 'no-cache')
    return reply.send(fs.createReadStream(file))
  })

  app.get('/api/public/app/ios.ipa', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const rel = await latestRelease()
    const ipa = rel?.iosIpa
    if (!ipa) throw new HttpError(404, 'The iOS IPA build is not available yet.')
    const file = await ensureAssetFile(ipa, '.ipa')
    reply
      .header('content-type', 'application/octet-stream')
      .header('content-length', String(fs.statSync(file).size))
      .header('content-disposition', 'attachment; filename="SWK-Properties-iOS.ipa"')
      .header('cache-control', 'no-cache')
    return reply.send(fs.createReadStream(file))
  })

  app.get('/api/public/app/ios-simulator.zip', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const rel = await latestRelease()
    const sim = rel?.iosSim
    if (!sim) throw new HttpError(404, 'The iOS Simulator build is not available yet.')
    const file = await ensureAssetFile(sim, '.sim.zip')
    reply
      .header('content-type', 'application/zip')
      .header('content-length', String(fs.statSync(file).size))
      .header('content-disposition', 'attachment; filename="SWK-Properties-iOS-Simulator.app.zip"')
      .header('cache-control', 'no-cache')
    return reply.send(fs.createReadStream(file))
  })
}
