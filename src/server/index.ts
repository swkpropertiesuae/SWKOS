import { config } from './config'
import { syncSchema } from './schema'
import { validateMeta } from '../shared/entities'
import { seedReference } from './seed'
import { buildApp } from './app'
import { markScheduledDone, startScheduler } from './scheduler'
import { db } from './db'

// Last line of defence: a background promise that rejects without a handler must be logged, not take the whole
// server down (Node exits on unhandled rejections by default).
process.on('unhandledRejection', reason => {
  console.error('Unhandled promise rejection (server kept running):', reason)
})

async function main() {
  const t0 = Date.now()
  const errs = validateMeta()
  if (errs.length) { console.error('Entity metadata errors:\n' + errs.join('\n')); process.exit(1) }
  syncSchema()
  await seedReference()
  ;(await import('./ai/agents')).ensureAgents()
  await (await import('./startup-data')).runStartupDataTasks()
  const vault = await import('./domain/crm-vault')
  vault.clearVaultNumbers()
  await (await import('./domain/handover')).deleteCallingBooklets()
  ;(await import('./domain/permits')).permitsFromAdverts()
  if (config.demo.enabled) { try { const td = Date.now(); await (await import('./demo/workspace')).rebuildDemoWorkspace(); markScheduledDone('demo-rebuild'); console.log(`Demo workspace ready (${Date.now() - td} ms)`) } catch (e) { console.error('Demo workspace could not be built – continuing without it', e) } }
  const app = await buildApp()
  await app.listen({ port: config.port, host: config.host })
  startScheduler()
  void (await import('./integrations/whatsapp-baileys')).bootBaileysSessions().catch(e => console.error('baileys boot', e))
  void vault.cleanVaultNumbersInBackups()
  // Draws the NOC pages that are not on disk yet, so the first person at a building does not wait for them.
  void (await import('./domain/nocs')).listNocs(true)
  const shutdown = async (sig: string) => { app.log.info(`${sig} received, shutting down`); try { await (await import('./integrations/whatsapp-baileys')).shutdownBaileysSessions() } catch { /* ignore */ } await app.close(); db.close(); process.exit(0) }
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
  console.log(`SWK OS listening on http://${config.host}:${config.port} (${config.env}) in ${Date.now() - t0} ms`)
}
main().catch(e => { console.error(e); process.exit(1) })
