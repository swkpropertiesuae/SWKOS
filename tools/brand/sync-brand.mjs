// Pulls the official SWK brand assets from the company website into this app.
//   npm run brand:sync                                    # from https://www.swkpropertiesuae.com
//   BRAND_SOURCE=../swkpropertiesuae.com/public npm run brand:sync   # from a local website checkout
// The website (swkpropertiesuae.com) is the single source of truth; this app keeps committed copies so
// the OS, PDFs and the offline PWA never depend on the website being reachable at runtime.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const SOURCE = (process.env.BRAND_SOURCE || 'https://www.swkpropertiesuae.com').replace(/\/$/, '')
const isRemote = /^[a-z][a-z0-9+.-]*:\/\//i.test(SOURCE)
if (isRemote && !SOURCE.startsWith('https://')) {
  throw new Error(`BRAND_SOURCE must use https:// (got ${SOURCE})`)
}
const MAX_ASSET_BYTES = 10 * 1024 * 1024
const root = path.resolve(import.meta.dirname, '../..')

function sanitizeSvg(buf, label) {
  const raw = buf.toString('utf8')
  if (/<(?:script|iframe|object|embed|foreignObject)\b/i.test(raw)) {
    throw new Error(`Refusing unsafe SVG "${label}": contains forbidden active element`)
  }
  const cleaned = raw
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi, 'blocked:')
  return Buffer.from(cleaned, 'utf8')
}

// Current asset set published by swkpropertiesuae.com (see that repo's public/brand/ and public/favicon*).
const BRAND_ROOT_FILES = [
  'swk-logo-horizontal-light.webp',
  'swk-logo-horizontal-dark.webp',
  'swk-logo-mobile-light.webp',
  'swk-logo-mobile-dark.webp',
  'swk-icon-light.webp',
  'swk-icon-dark.webp',
  'swk-icon-square-1080.png',
]
const BRAND_WEB_SVGS = [
  'swk-logo-desktop-light.svg',
  'swk-logo-desktop-dark.svg',
  'swk-logo-mobile-light.svg',
  'swk-logo-mobile-dark.svg',
  'swk-icon-light.svg',
  'swk-icon-dark.svg',
]
const FAVICONS = [
  'favicon.svg',
  'favicon.ico',
  'safari-pinned-tab.svg',
  'favicon-16x16.png',
  'favicon-32x32.png',
  'favicon-48x48.png',
  'favicon-96x96.png',
  'apple-touch-icon.png',
  'android-chrome-192x192.png',
  'android-chrome-512x512.png',
  'pwa-maskable-192x192.png',
  'pwa-maskable-512x512.png',
  'app-icon-1024.png',
]
const COMMUNITIES = ['business-bay', 'downtown-dubai', 'dubai-creek-harbour', 'dubai-hills-estate', 'dubai-marina', 'jvc', 'palm-jumeirah', 'sheikh-zayed-road']

/** [path on the website, path inside this repo's public/] */
const MAP = [
  ...BRAND_ROOT_FILES.map(f => [`brand/${f}`, `brand/${f}`]),
  ...BRAND_WEB_SVGS.map(f => [`brand/${f}`, `brand/web/${f}`]),
  ['brand/swk-icon-mono-navy.svg', 'brand/mono/swk-icon-mono-navy.svg'],
  ['brand/swk-icon-mono-white.svg', 'brand/mono/swk-icon-mono-white.svg'],
  ...FAVICONS.map(f => [f, f]),
  ['og-default.jpg', 'brand/site/og-default.jpg'],
  ['img/hero/uae-skyline-flagship.webp', 'brand/web/uae-skyline-flagship.webp'],
  ...COMMUNITIES.map(c => [`img/communities/${c}-hd.webp`, `media/communities/${c}.webp`]),
]

const read = async (rel) => {
  if (!isRemote) return fs.readFileSync(path.resolve(SOURCE, rel))
  const r = await fetch(`${SOURCE}/${rel}`, { redirect: 'error', signal: AbortSignal.timeout(15_000) })
  if (!r.ok) throw new Error(`${r.status} ${SOURCE}/${rel}`)
  const cl = Number(r.headers.get('content-length') || 0)
  if (Number.isFinite(cl) && cl > MAX_ASSET_BYTES) throw new Error(`Asset too large: ${rel}`)
  const buf = Buffer.from(await r.arrayBuffer())
  if (buf.byteLength > MAX_ASSET_BYTES) throw new Error(`Asset too large: ${rel}`)
  return buf
}

const manifest = {}
for (const [from, to] of MAP) {
  let buf = await read(from)
  if (to.toLowerCase().endsWith('.svg')) {
    buf = sanitizeSvg(buf, to)
  }
  const dest = path.join(root, 'public', to)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, buf)
  manifest[to] = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16)
}
fs.writeFileSync(path.join(root, 'public/brand/site/SOURCE.json'),
  JSON.stringify({ source: isRemote ? SOURCE : 'local checkout of swkpropertiesuae.com', files: manifest }, null, 2) + '\n')
console.log(`brand:sync ${MAP.length} files from ${SOURCE}`)
console.log(`Now bump BRAND_VERSION in src/web/lib/brand.ts so browsers drop the old images.`)
