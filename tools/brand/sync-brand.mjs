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

// Current asset set published by swkpropertiesuae.com (see that repo's public/brand/ and src/lib/swk.ts).
// The favicons (public/favicon.ico, public/favicon/*) are owner-supplied and deliberately NOT synced.
const LOGOS = ['swk-icon.png', 'swk-icon-192.webp', 'swk-logo-light.webp', 'swk-logo-dark.webp']
const COMMUNITIES = ['business-bay', 'downtown-dubai', 'dubai-creek-harbour', 'dubai-hills-estate', 'dubai-marina', 'jvc', 'palm-jumeirah', 'sheikh-zayed-road']

/** [path on the website, path inside this repo's public/] */
const MAP = [
  // swk-logo-light = gold wordmark with dark "PROPERTIES" for light surfaces; swk-logo-dark = for dark surfaces.
  ...LOGOS.map(f => [`brand/${f}`, `brand/web/${f}`]),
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
