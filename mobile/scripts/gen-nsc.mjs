// Generates android/app/src/main/res/xml/network_security_config.xml:
// HTTPS only, system CAs only (user-installed CAs are NOT trusted),
// plus SHA-256 SPKI pin-set for the API host from android/pins.json.
// Override via env: SWK_SPKI_PINS="a=,b=" SWK_PIN_DOMAIN=host SWK_PIN_EXPIRY=YYYY-MM-DD
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const mobileDir = path.resolve(__dirname, '..')

export function buildNsc({ domain, expiration, pins }) {
  const cleanDomain = String(domain || '').trim().toLowerCase()
  const cleanExpiration = String(expiration || '').trim()
  if (pins.length) {
    if (!cleanDomain || cleanDomain.length > 253 || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(cleanDomain)) {
      throw new Error('Bad pin domain (expect valid DNS hostname): ' + domain)
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanExpiration)) {
      throw new Error('Bad pin-set expiration format (expect YYYY-MM-DD): ' + expiration)
    }
  }
  for (const p of pins) {
    if (!/^[A-Za-z0-9+/]{43}=$/.test(p)) {
      throw new Error('Bad pin (expect base64 SHA-256 SPKI): ' + p)
    }
  }
  if (pins.length && pins.length < 2) {
    throw new Error('Provide at least two pins (primary + backup).')
  }
  if (pins.length && !(Date.parse(cleanExpiration) > Date.now())) {
    throw new Error('Pin-set expiration must be in the future: ' + cleanExpiration)
  }
  return `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="system" /></trust-anchors></base-config>
${pins.length ? `    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="false">${cleanDomain}</domain>
        <pin-set expiration="${cleanExpiration}">
${pins.map(p => `            <pin digest="SHA-256">${p}</pin>`).join('\n')}
        </pin-set>
    </domain-config>
` : ''}</network-security-config>
`
}

export function updateIosInfoPlistPins(plistXml, { domain, pins }) {
  const cleanDomain = String(domain || '').trim().toLowerCase()
  const blockRe = /(<key>NSPinnedDomains<\/key>\s*<dict>)[\s\S]*?(<\/dict>\s*<\/dict>\s*<key>NSCameraUsageDescription<\/key>)/
  if (!blockRe.test(plistXml)) return plistXml
  const identities = pins.map(p => `\t\t\t\t\t<dict>\n\t\t\t\t\t\t<key>SPKI-SHA256-BASE64</key>\n\t\t\t\t\t\t<string>${p}</string>\n\t\t\t\t\t</dict>`).join('\n')
  const inner = pins.length
    ? `\n\t\t\t<key>${cleanDomain}</key>\n\t\t\t<dict>\n\t\t\t\t<key>NSIncludesSubdomains</key>\n\t\t\t\t<false/>\n\t\t\t\t<key>NSPinnedCAIdentities</key>\n\t\t\t\t<array>\n${identities}\n\t\t\t\t</array>\n\t\t\t</dict>\n\t\t`
    : '\n\t\t'
  return plistXml.replace(blockRe, `$1${inner}$2`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const pinsPath = path.join(mobileDir, 'android', 'pins.json')
  const outPath = path.join(mobileDir, 'android', 'app', 'src', 'main', 'res', 'xml', 'network_security_config.xml')
  const iosPlistPath = path.join(mobileDir, 'ios', 'App', 'App', 'Info.plist')
  const f = JSON.parse(readFileSync(pinsPath, 'utf8'))
  const env = process.env.SWK_SPKI_PINS
  const cfg = {
    domain: process.env.SWK_PIN_DOMAIN || f.domain,
    expiration: process.env.SWK_PIN_EXPIRY || f.expiration,
    pins: env !== undefined ? env.split(',').map(s => s.trim()).filter(Boolean) : f.pins.map(p => p.pin),
  }
  mkdirSync(path.dirname(outPath), { recursive: true })
  writeFileSync(outPath, buildNsc(cfg), 'utf8')
  try {
    const plist = readFileSync(iosPlistPath, 'utf8')
    const updated = updateIosInfoPlistPins(plist, cfg)
    if (updated !== plist) writeFileSync(iosPlistPath, updated, 'utf8')
  } catch { /* iOS directory absent in Android-only contexts */ }
  console.log(cfg.pins.length ? `pinned ${cfg.domain} with ${cfg.pins.length} pins (expires ${cfg.expiration})` : 'no pins (system CA trust only)')
}
