// Builds the third-party licence list from npm lock files.
//   node tools/legal/licence-report.mjs <label>=<path/to/package-lock.json> [...] > docs/legal/THIRD-PARTY-LICENCES.md
// Each package's licence comes from its lock-file entry (npm records it at install time).
// Packages are split into "shipped" (used by the running software) and "development only" (build, test and lint tools,
// which never reach users and carry no obligations for in-house use).
import fs from 'node:fs'

const args = process.argv.slice(2)
if (!args.length) {
  console.error('usage: node tools/legal/licence-report.mjs <label>=<package-lock.json> ...')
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
const today = new Date().toISOString().slice(0, 10)
out.push('# Third-party licences')
out.push('')
out.push(`Generated ${today} by \`tools/legal/licence-report.mjs\` from the npm lock files. Re-run it after changing dependencies.`)
out.push('')
out.push('**Shipped** = part of the running software. **Development only** = build, test and lint tools that never reach users. For in-house use, no licence below requires you to publish your own code or pay anything; the obligations that matter only start if the software is given or sold to another company (see the summary table).')
out.push('')

const all = []
for (const arg of args) {
  const [label, file] = arg.split('=')
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'))
  const rows = []
  for (const [key, v] of Object.entries(lock.packages || {})) {
    if (!key.includes('node_modules/')) continue
    const name = key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length)
    rows.push({ name, version: v.version || '', license: v.license || 'UNKNOWN', dev: Boolean(v.dev), cls: classify(v.license) })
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

process.stdout.write(out.join('\n'))
