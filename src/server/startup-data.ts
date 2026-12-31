import { ensureTeamGroup } from './routes/chat'
import { seedWebsiteContent, unpublishOldBuyRentListings } from './website'
import fs from 'node:fs'
import path from 'node:path'
import { config,dirs } from './config'
import { isPg,PgDatabase,q } from './db'
import { SYSTEM_CTX } from './engine'
import { nowIso } from './util'
import { businessDataSummary,clearStarterDeclined,loadSwkStarterData,resetBusinessData,starterDeclined,starterLoaded } from './domain/business-data'
import { ensureHardcodedSwkStaffAccounts,applyConfiguredPasswords,applyPasswordReset,recoverFromRetiredPatternPasswords,retirePublishedPasswords,syncSwkStaffRoster } from './seed'
import { runUaeCatalogMigrationAndSeed } from './domain/uae-catalog-sync'

/** Fictional demo databases left from an earlier start are deleted when the demo workspace is switched off. */
function removeDisabledDemo() {
  if (config.demo.enabled) return
  try {
    if (isPg) { for (const s of [`${config.pgSchema}_demo`, `${config.pgSchema}_demo_next`]) new PgDatabase(s).dropSchema() }
    else if (fs.existsSync(dirs.demo)) for (const f of fs.readdirSync(dirs.demo)) if (/^(demo|template)\.db(\.next)?(-wal|-shm)?$/.test(f)) fs.rmSync(path.join(dirs.demo, f), { force: true })
  } catch (e) { console.error('Could not remove the old demo workspace:', e) }
}

/**
 * Start-up data tasks for the production workspace:
 *  1. RESET_BUSINESS_DATA_ON_START=<token> clears all business data once per token, after taking a backup
 *     (never runs automatically without an explicit operator token).
 *  2. Ensures official staff roster & configured leadership env secrets are synced without overwriting personal passwords.
 */
export async function runStartupDataTasks() {
  removeDisabledDemo()
  const key = `reset:${config.resetToken}`
  if (config.resetToken && !q.val(`SELECT 1 FROM settings WHERE key = ?`, key)) {
    const r = await resetBusinessData({ user: null, system: true })
    ensureHardcodedSwkStaffAccounts()
    q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, nowIso())
    // a start-up reset is a deliberate fresh start: the starter data may be loaded again afterwards (set STARTER_DATA=false to keep it empty)
    clearStarterDeclined()
    console.log(`Business data cleared (${r.total} rows). Backup: ${r.backup}`)
  }
  syncSwkStaffRoster()
  try { (await import('./domain/uae')).backfillLeaseDerivedFields() } catch (e) { console.warn('[leases] backfill skipped:', (e as Error).message) }
  try { ensureTeamGroup() } catch (e) { console.warn('[inside] team group skipped:', (e as Error).message) }
  try { seedWebsiteContent() } catch (e) { console.warn('[website] seed skipped:', (e as Error).message) }
  try {
    const hidden = unpublishOldBuyRentListings()
    if (hidden) console.log(`Website: ${hidden} old buy and rent listings unpublished.`)
  } catch (e) { console.warn('[website] unpublish skipped:', (e as Error).message) }
  try {
    const { seedBayutListingsFromWorkbook, syncDubizzleUnits } = await import('./domain/bayut-sync')
    const br = seedBayutListingsFromWorkbook()
    if (br.seeded) console.log(`SWK Bayut listings synced (${br.seeded} imported, ${br.total} total).`)
    const du = syncDubizzleUnits()
    if (du.updated || du.added) console.log(`SWK Dubizzle units synced (${du.updated} updated with real photos, ${du.added} added).`)
  } catch (e) { console.warn('[bayut] seed skipped:', (e as Error).message) }
  try { await (await import('./domain/nocs')).seedPropertyNocs() } catch (e) { console.warn('[nocs] seed skipped:', (e as Error).message) }
  recoverFromRetiredPatternPasswords()
  retirePublishedPasswords()
  applyConfiguredPasswords()
  applyPasswordReset()
  if (config.starterData && !starterLoaded() && !starterDeclined() && businessDataSummary().total === 0) {
    const r = loadSwkStarterData(SYSTEM_CTX) as any
    if (r.loaded) console.log(`SWK OS starter data loaded (${r.invoices?.length} invoices, ${r.jobs?.length} jobs).`)
  }
  // Safe one-time catalog-only reset + full Dubai & Abu Dhabi Developers, Communities & Projects seed.
  // Respects config.offplanLaunches for seeding projects (so test suites with OFFPLAN_LAUNCHES=false stay empty),
  // and NEVER touches website_listings, users, HR/attendance, CRM leads/vault, deals, or accounting.
  try {
    const r = await runUaeCatalogMigrationAndSeed({ seedProjects: config.offplanLaunches })
    if (r.resetRan || r.seeded.developers || r.seeded.communities || r.seeded.projects) {
      console.log(`UAE Master Catalog synced (reset=${r.resetRan}, cleared=${r.cleared.properties} props, archived=${r.archived.properties} props, seeded=${r.seeded.developers} devs / ${r.seeded.communities} comms / ${r.seeded.projects} projects).`)
    }
  } catch (e) {
    console.warn('[uae-catalog] skipped:', (e as Error).message)
  }
  if (config.offplanLaunches) {
    try {
      const t = (await import('./domain/trending')).seedTrendingProjects()
      if (t.added || t.corrected) console.log(`Trending off-plan projects: ${t.added} added, ${t.corrected} corrected.`)
    } catch (e) { console.warn('[trending] skipped:', (e as Error).message) }
    try {
      const { seedShowcaseLaunches } = await import('./domain/showcase-seed')
      const sc = seedShowcaseLaunches()
      if (sc.added) console.log(`SWK flagship showcase launches seeded: ${sc.added} added.`)
    } catch (e) { console.warn('[showcase-seed] skipped:', (e as Error).message) }
    try {
      const { applyLaunchPages, applyOwnerOrder, retireOldOffPlan } = await import('./domain/launch-pages')
      const n = applyLaunchPages(), old = retireOldOffPlan(), out = applyOwnerOrder()
      if (n) console.log(`Off-plan projects linked to their page on projects.swk.properties: ${n}.`)
      if (out) console.log(`Off-plan projects taken out for the Owner: ${out.removed.length} (${out.removed.join(', ')}). Withdrawn because a lead or deal uses them: ${out.withdrawn.length} (${out.withdrawn.join(', ')}).`)
      if (old) console.log(`Old catalogue off-plan projects taken out: ${old.removed}. Kept because somebody changed or uses them: ${old.kept}.`)
    } catch (e) { console.warn('[launch-pages] skipped:', (e as Error).message) }
  }
  // not awaited: drawing takes about a second for each file and the server can start meanwhile
  void import('./domain/ecosystem').then(m => m.redrawOldContact())
    .then(n => { if (n) console.log(`Posters and PDF packs with the old phone number drawn again: ${n}.`) })
    .catch(e => console.warn('[contact] skipped:', (e as Error).message))
}
