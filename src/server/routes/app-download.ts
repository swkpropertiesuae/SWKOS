import type { FastifyInstance } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { config } from '../config'
import { HttpError } from '../util'
import { buildFromReleaseTitle, latestReleaseTimestamp, shaFromRelease, versionFromRelease } from '../../shared/app-builds'

/**
 * Android app downloads served directly by SWK OS.
 * Prefers the native React Native (Expo 58) "mobile-latest" release (Android APK and Google Play AAB),
 * falling back to "android-latest" if mobile-latest is still building.
 * iPhone has no app file: staff open the web app in Safari and use Share → Add to Home Screen (IPHONE_INSTALL).
 */
const REPO = process.env.SWK_APP_REPO || 'swkpropertiesuae/SWKOS'
const PRIMARY_TAG = 'mobile-latest'
const FALLBACK_TAG = 'android-latest'
const META_TTL_MS = 2 * 60_000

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
  version: string | null
  buildNumber: number | null
  notes: string
  publishedAt: string
  releaseUrl: string
  sha: string
  androidApk: AssetMeta | null
  androidAab: AssetMeta | null
}

/** iPhone installs the web app from Safari; the same steps are shown on every download page. */
export const IPHONE_INSTALL = {
  method: 'home-screen',
  browser: 'Safari',
  steps: [
    'Open the link in Safari (not Chrome or the Instagram/WhatsApp browser).',
    'Tap the Share button (the square with an arrow) at the bottom of the screen.',
    'Scroll down and tap "Add to Home Screen", then tap "Add".',
    'Open SWK from your Home Screen and sign in. Allow notifications when asked.',
  ],
  minIos: '16.4',
} as const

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
  if (!androidApk && !androidAab) return null
  const title = String(rel.name || 'SWK Properties OS Mobile App')
  const notes = String(rel.body || '')
  return {
    tag,
    title,
    version: versionFromRelease(title, androidApk?.name || androidAab?.name),
    buildNumber: buildFromReleaseTitle(title),
    notes,
    publishedAt: latestReleaseTimestamp(rel.published_at, androidApk?.updatedAt, androidAab?.updatedAt),
    releaseUrl: String(rel.html_url || `https://github.com/${REPO}/releases/tag/${tag}`),
    sha: shaFromRelease(title, notes, rel.target_commitish),
    androidApk,
    androidAab,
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

let publishedBuildsForTests: { os: number | null; inside: number | null } | null = null
/** Tests set the published builds instead of asking GitHub; pass null to go back to GitHub. */
export function setPublishedBuildsForTests(v: { os: number | null; inside: number | null } | null): void {
  publishedBuildsForTests = v
}

/**
 * The newest Android build staff can actually download (os = SWK OS, inside = SWK Inside), read from the published
 * release title ("... build 49 ..."). Null while it is unknown (no release yet, GitHub unreachable, or an older
 * release title without a build number): then nobody is asked to update, so no one is sent to download a build that
 * is not there yet.
 */
export async function publishedAndroidBuild(kind: 'os' | 'inside'): Promise<number | null> {
  if (publishedBuildsForTests) return publishedBuildsForTests[kind]
  const lookup = (kind === 'os' ? latestRelease() : latestInsideRelease()).catch(() => null)
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000).unref())
  const rel = await Promise.race([lookup, timeout])
  return buildFromReleaseTitle(rel?.title)
}

export default async function appDownloadRoutes(app: FastifyInstance) {
  app.get('/api/public/app/mobile-release.json', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (_req, reply) => {
    reply.header('cache-control', 'no-store')
    const rel = await latestRelease()
    const iphone = { ...IPHONE_INSTALL, launchPath: '/home' }
    if (!rel) return { available: false, iphone }
    return {
      available: true,
      iphone,
      tag: rel.tag,
      title: rel.title,
      version: rel.version,
      buildNumber: rel.buildNumber,
      published_at: rel.publishedAt,
      build: rel.sha,
      assets: {
        androidApk: publicAssetMeta(rel.androidApk, '/api/public/app/android.apk'),
        androidAab: publicAssetMeta(rel.androidAab, '/api/public/app/android.aab'),
      },
    }
  })

  app.get('/api/public/app/inside-release.json', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (_req, reply) => {
    reply.header('cache-control', 'no-store')
    const rel = await latestInsideRelease()
    if (!rel) {
      return {
        available: false,
        pwaAvailable: true,
        launchPath: '/inside',
        manifestPath: '/inside-manifest.webmanifest?v=swk-inside-v3',
        iphone: { ...IPHONE_INSTALL, launchPath: '/inside' },
      }
    }
    return {
      available: true,
      pwaAvailable: true,
      launchPath: '/inside',
      manifestPath: '/inside-manifest.webmanifest?v=swk-inside-v3',
      iphone: { ...IPHONE_INSTALL, launchPath: '/inside' },
      tag: rel.tag,
      title: rel.title || 'SWK Inside Standalone App',
      version: rel.version,
      buildNumber: rel.buildNumber,
      published_at: rel.publishedAt,
      build: rel.sha,
      assets: {
        androidApk: publicAssetMeta(rel.androidApk, '/api/public/app/inside-android.apk'),
        androidAab: publicAssetMeta(rel.androidAab, '/api/public/app/inside-android.aab'),
      },
    }
  })

  app.get('/api/public/app/inside-android.apk', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const rel = await latestInsideRelease()
    const apk = rel?.androidApk
    if (!apk) throw new HttpError(404, 'The standalone SWK Inside Android APK is being prepared. On iPhone, open /inside in Safari and tap Share, Add to Home Screen.')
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


  app.get('/api/public/app/android.json', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (_req, reply) => {
    reply.header('cache-control', 'no-store')
    const rel = await latestRelease()
    const apk = rel?.androidApk
    return apk
      ? {
          available: true,
          size: apk.size,
          updated_at: apk.updatedAt,
          version: rel?.version ?? null,
          buildNumber: rel?.buildNumber ?? null,
          build: rel?.sha || '',
          tag: rel?.tag || PRIMARY_TAG,
        }
      : { available: false }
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


}
