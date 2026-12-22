// Builds the third-party licence list from npm lock files.
//   node tools/legal/licence-report.mjs [--notices=<file>] <label>=<path/to/package-lock.json> [...] > docs/legal/THIRD-PARTY-LICENCES.md
// --notices also writes the licence texts of every shipped package that is installed (run npm ci in each project first).
// The hand-written part of the report comes from tools/legal/licence-notes.md, the extra credits from extra-notices.txt.
// Each package's licence comes from its lock-file entry (npm records it at install time).
// Packages are split into "shipped" (used by the running software) and "development only" (build, test and lint tools,
// which never reach users and carry no obligations for in-house use).
import fs from 'node:fs'
import path from 'node:path'

const noticesFile = process.argv.find(a => a.startsWith('--notices='))?.slice('--notices='.length)
const args = process.argv.slice(2).filter(a => !a.startsWith('--'))
if (!args.length) {
  console.error('usage: node tools/legal/licence-report.mjs [--notices=<file>] <label>=<package-lock.json> ...')
  process.exit(1)
}

/** Permissive licences: use, change and ship freely; keep the copyright notice. */
const PERMISSIVE = /^(BSD|MIT|MIT-0|ISC|BSD-2-Clause|BSD-3-Clause|0BSD|Apache-2\.0|Unlicense|CC0-1\.0|BlueOak-1\.0\.0|Python-2\.0|Zlib|WTFPL|CC-BY-4\.0|CC-BY-3\.0|OFL-1\.1|Artistic-2\.0)$/i
/** Weak copyleft: fine to use unmodified; if you change the package's own files, share those changes. */
const WEAK = /^(LGPL|MPL|EPL|CDDL)/i
/** Strong copyleft or restrictive: needs a decision before distributing software that includes it. */
const STRONG = /^(GPL|AGPL|SSPL|CC-BY-NC|CC-BY-SA|BUSL|Elastic)/i

function classify(lic) {
  const l = String(lic || '').trim()
  if (!l) return 'unknown'
  // "A OR B": the user may choose; take the most permissive option offered.
  const options = l.replace(/[()]/g, '').split(/\s+OR\s+/i)
  const ranks = options.map(o => {
    const parts = o.split(/\s+AND\s+/i) // "A AND B": both apply; take the strictest
    const r = parts.map(p => (PERMISSIVE.test(p) ? 0 : WEAK.test(p) ? 1 : STRONG.test(p) ? 2 : 3))
    return Math.max(...r)
  })
  return ['permissive', 'weak copyleft', 'strong copyleft', 'check'][Math.min(...ranks)]
}

const out = []
const today = new Date().toISOString().slice(0, 10).split('-').reverse().join('/')
out.push('# Third-party licences')
out.push('')
out.push(`Generated ${today} by \`tools/legal/licence-report.mjs\` from the npm lock files. Re-run it after changing dependencies.`)
out.push('')
out.push('**Shipped** = part of the running software. **Development only** = build, test and lint tools that never reach users. The apps and the web pages are copies given to users, so the notices of the shipped packages go with them.')
out.push('')

const all = [], texts = new Map()
for (const arg of args) {
  const [label, file] = arg.split('=')
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'))
  const rows = []
  for (const [key, v] of Object.entries(lock.packages || {})) {
    if (!key.includes('node_modules/')) continue
    const name = key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length)
    const dir = path.join(path.dirname(file), key)
    const own = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))[f] } catch { return undefined } }
    const lic = v.license || own('license')
    const license = (typeof lic === 'object' ? lic?.type : lic) || 'UNKNOWN'
    rows.push({ name, version: v.version || '', license, dev: Boolean(v.dev), cls: classify(license) })
    if (noticesFile && !v.dev && fs.existsSync(dir)) {
      const files = fs.readdirSync(dir).filter(f => /^(licen[cs]e|copying|notice)/i.test(f) && fs.statSync(path.join(dir, f)).isFile())
      const text = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8').trim()).join('\n\n') || `Licence: ${license}`
      const k = text.replace(/\s+/g, ' ')
      if (!texts.has(k)) texts.set(k, { text, names: new Set() })
      texts.get(k).names.add(name)
    }
  }
  // The same package can appear at several versions; list each name@version once.
  const seen = new Set()
  const uniq = rows.filter(r => { const k = `${r.name}@${r.version}`; if (seen.has(k)) return false; seen.add(k); return true }).sort((a, b) => a.name.localeCompare(b.name))
  all.push({ label, rows: uniq })
}

out.push('## Summary')
out.push('')
out.push('| Project | Packages shipped | Development only | Permissive | Weak copyleft | Strong copyleft | Needs checking |')
out.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |')
for (const { label, rows } of all) {
  const ship = rows.filter(r => !r.dev)
  const c = k => ship.filter(r => r.cls === k).length
  out.push(`| ${label} | ${ship.length} | ${rows.length - ship.length} | ${c('permissive')} | ${c('weak copyleft')} | ${c('strong copyleft')} | ${c('check') + c('unknown')} |`)
}
out.push('')
out.push('Counts in the licence-type columns are for shipped packages.')
out.push('')

out.push('## Packages that are not simply permissive')
out.push('')
let flagged = 0
for (const { label, rows } of all) {
  const f = rows.filter(r => r.cls !== 'permissive')
  if (!f.length) continue
  out.push(`**${label}**`)
  out.push('')
  out.push('| Package | Version | Licence | Type | Used in |')
  out.push('| --- | --- | --- | --- | --- |')
  for (const r of f) { out.push(`| ${r.name} | ${r.version} | ${r.license} | ${r.cls} | ${r.dev ? 'development only' : 'shipped'} |`); flagged++ }
  out.push('')
}
if (!flagged) out.push('None.\n')

out.push(fs.readFileSync(new URL('./licence-notes.md', import.meta.url), 'utf8').trim(), '')

out.push('## Licence counts')
out.push('')
for (const { label, rows } of all) {
  const counts = {}
  for (const r of rows.filter(r => !r.dev)) counts[r.license] = (counts[r.license] || 0) + 1
  out.push(`**${label}** (shipped): ` + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([l, n]) => `${l} ${n}`).join(' · '))
  out.push('')
}

out.push('## Full list')
out.push('')
for (const { label, rows } of all) {
  out.push(`### ${label}`)
  out.push('')
  out.push('| Package | Version | Licence | Used in |')
  out.push('| --- | --- | --- | --- |')
  for (const r of rows) out.push(`| ${r.name} | ${r.version} | ${r.license} | ${r.dev ? 'development only' : 'shipped'} |`)
  out.push('')
}

if (noticesFile) {
  const parts = [...texts.values()].map(t => ({ ...t, names: [...t.names].sort() })).sort((a, b) => a.names[0].localeCompare(b.names[0]))
  fs.writeFileSync(noticesFile, 'Open-source notices\n\nSWK OS and SWK Inside are issued by SWK Properties LLC. They contain the open-source components below, each used under its own licence.\n\n'
    + fs.readFileSync(new URL('./extra-notices.txt', import.meta.url), 'utf8').trim() + '\n\n'
    + parts.map(t => `${'='.repeat(80)}\n${t.names.join(', ')}\n${'-'.repeat(80)}\n${t.text}`).join('\n\n') + '\n')
}
process.stdout.write(out.join('\n'))
