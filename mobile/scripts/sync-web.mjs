import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const mobileDir = path.resolve(__dirname, '..')
const repoRoot = path.resolve(mobileDir, '..')
const distWebDir = path.join(repoRoot, 'dist', 'web')
const wwwDir = path.join(mobileDir, 'www')

function validateApiBase(raw) {
  const clean = String(raw || 'https://os.swk.properties').trim().replace(/\/+$/, '')
  let parsed
  try {
    parsed = new URL(clean)
  } catch {
    throw new Error(`Invalid SWK_API_BASE URL: "${clean}"`)
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(`SWK_API_BASE must not contain credentials, query params, or fragments: "${clean}"`)
  }
  const host = parsed.hostname.toLowerCase()
  const allowLocalHttp = process.env.SWK_ALLOW_LOCAL_HTTP === '1'
  const allowCustomHost = process.env.SWK_ALLOW_CUSTOM_API_HOST === '1'
  const isLocalHost = ['localhost', '127.0.0.1', '10.0.2.2'].includes(host)
  const isTrustedSwkHost = host === 'os.swk.properties' || host.endsWith('.swk.properties')
  if (parsed.protocol !== 'https:' && !(allowLocalHttp && isLocalHost && parsed.protocol === 'http:')) {
    throw new Error(
      `SWK_API_BASE must use https:// (got "${clean}"). Set SWK_ALLOW_LOCAL_HTTP=1 only for local emulator/dev testing.`,
    )
  }
  if (parsed.protocol === 'https:' && !isTrustedSwkHost && !allowCustomHost) {
    throw new Error(
      `SWK_API_BASE host "${host}" is not a pinned SWK host (os.swk.properties / *.swk.properties). Set SWK_ALLOW_CUSTOM_API_HOST=1 only if intentionally building against a staging mirror.`,
    )
  }
  return clean
}

function textCorpus(dir) {
  const parts = []
  const walk = d => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.(js|mjs|css|html|json|webmanifest|svg|txt)$/i.test(entry.name)) parts.push(readFileSync(full, 'utf8'))
    }
  }
  walk(dir)
  return parts.join('\n')
}

function dirBytes(dir) {
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    total += entry.isDirectory() ? dirBytes(full) : statSync(full).size
  }
  return total
}

export function syncWeb() {
  const distIndex = path.join(distWebDir, 'index.html')
  if (!existsSync(distIndex)) {
    throw new Error(
      `Missing built web bundle at ${distIndex}. Run "npm run build:web" from the repository root first.`,
    )
  }

  const apiBase = validateApiBase(process.env.SWK_API_BASE)
  rmSync(wwwDir, { recursive: true, force: true })
  mkdirSync(wwwDir, { recursive: true })
  // Exclude large desktop/social/print-only assets from mobile APK bundle to cut APK size & startup I/O
  const mobileExclude = [
    /^og\.png$/i,
    /^app-icon-512\.png$/i,
    /^app-icon-1024\.png$/i,
    /^icon-512\.png$/i,
    /^favicon-(256|512)\.png$/i,
    /^pwa-maskable-.*\.png$/i,
    /^brand\/swk-app-icon\.png$/i,
    /^brand\/swk-emblem-8k-transparent\.png$/i,
    /^brand\/swk-wordmark(-light)?-8k-transparent\.png$/i,
    /^brand\/os\/SWK_Emblem_Transparent_1024\.png$/i,
    /^brand\/os\/SWK_OS_Horizontal_Logo_Transparent_2048\.png$/i,
    /^brand\/site\/.*(2048|4096)\.png$/i,
    /^fonts\/(instrument-sans|plus-jakarta-sans)/i,
    // iPhone Home Screen launch images: only Safari uses them, never the Android app.
    /^splash\//i,
  ]
  // Launch films, launch gallery renders, decks, brochures and payment plans are not packed into the APK.
  // They stay on the live server (public, served from the web root) and the app streams or opens them
  // on demand: src/web/lib/nativeShell.ts rewrites these exact paths to API_BASE.
  const REMOTE_EXT = /\.(mp4|m4v|mov|webm|pptx?|key|pdf|zip)$/i
  const REMOTE_MAX_BYTES = 2 * 1024 * 1024
  const remoteAssets = []
  // Brand artwork that the app code never references (print / signage masters) also stays on the server.
  const corpus = textCorpus(distWebDir)
  const isUnusedBrandMaster = (rel, size) => rel.startsWith('brand/') && size > 150 * 1024 && !corpus.includes(rel)
  const isRemoteAsset = (rel, size) =>
    rel.startsWith('media/launches/') ||
    rel.startsWith('media/units/') ||
    (rel.startsWith('media/') && (REMOTE_EXT.test(rel) || size > REMOTE_MAX_BYTES)) ||
    isUnusedBrandMaster(rel, size)

  cpSync(distWebDir, wwwDir, {
    recursive: true,
    filter(src) {
      const rel = path.relative(distWebDir, src).replace(/\\/g, '/')
      if (!rel) return true
      if (mobileExclude.some(rx => rx.test(rel))) return false
      const st = statSync(src)
      if (st.isFile() && isRemoteAsset(rel, st.size)) {
        remoteAssets.push(`/${rel}`)
        return false
      }
      return true
    },
  })
  remoteAssets.sort()

  const isInsideMode = String(process.env.SWK_APP_MODE || '').trim().toLowerCase() === 'inside'
  const runtimeConfig = {
    API_BASE: apiBase,
    MOBILE_SHELL: true,
    APP_MODE: isInsideMode ? 'inside' : 'os',
    START_ROUTE: isInsideMode ? '/inside' : '/home',
    BUILD_AT: new Date().toISOString(),
    REMOTE_ASSETS: remoteAssets,
  }
  writeFileSync(
    path.join(wwwDir, 'swk-runtime-config.js'),
    `window.__SWK_CONFIG__ = Object.freeze(${JSON.stringify(runtimeConfig)});\n`,
    'utf8',
  )

  const wwwIndexPath = path.join(wwwDir, 'index.html')
  let html = readFileSync(wwwIndexPath, 'utf8')
  const configScriptTag = '<script src="/swk-runtime-config.js"></script>'
  if (!html.includes('/swk-runtime-config.js')) {
    if (html.includes('<script')) {
      html = html.replace('<script', `${configScriptTag}\n    <script`)
    } else if (html.includes('</head>')) {
      html = html.replace('</head>', `    ${configScriptTag}\n  </head>`)
    } else {
      html = `${configScriptTag}\n${html}`
    }
    writeFileSync(wwwIndexPath, html, 'utf8')
  }

  const bundleBytes = dirBytes(wwwDir)
  console.log(
    `Synced ${distWebDir} -> ${wwwDir} (API_BASE=${apiBase}); ${(bundleBytes / 1048576).toFixed(1)} MB packaged, ` +
      `${remoteAssets.length} large media files served from the live server`,
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  syncWeb()
}
