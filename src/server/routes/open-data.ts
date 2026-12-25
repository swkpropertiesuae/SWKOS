import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q } from '../db'
import { audit, getDef } from '../engine'
import { setSettings } from '../settings'
import { isAdminSwkUser, isOwnerSwkUser } from '../staff-access'
import { bad, forbidden, HttpError } from '../util'
import { addOpenDataSet, fetchAllSets, fetchSet, openDataBusy, openDataKey, openDataSets, removeOpenDataSet, rowsWhere, searchKept, testOpenDataKey } from '../domain/open-data'
import { lastNight, nightCheck, nightRunning } from '../domain/permit-night'
import { body } from './helpers'
import { bossOf, isBoss, staffOf } from './inventory-lists'

/** DLD and other Dubai open data (Data.Dubai): connect with the key, fetch, search, and look up live. */
export default async function (app: FastifyInstance) {
  const chief = (u: any) => isOwnerSwkUser(u) || isAdminSwkUser(u)
  app.get('/api/open-data', async (req) => {
    const u = staffOf(req)
    return { can_fetch: isBoss(u), can_connect: chief(u), connected: !!openDataKey(), busy: openDataBusy(), sets: openDataSets(), market: q.get(`SELECT COUNT(*) AS rows_total, MAX(txn_date) AS newest FROM dld_market_transactions WHERE deleted_at IS NULL`) }
  })
  app.post('/api/open-data/key', async (req) => {
    const u = staffOf(req)
    if (!chief(u)) throw forbidden('Only the Owner and Admin can change the key')
    const { key } = z.object({ key: z.string().trim().max(400) }).parse(body(req))
    if (key) await testOpenDataKey(key)
    setSettings({ data_dubai_api_key: key })
    audit(req.ctx, getDef('dld_import_batches'), 0, 'update', { data_dubai_key: key ? 'saved' : 'removed' }, 'Data.Dubai key')
    return { connected: !!openDataKey() }
  })
  app.post('/api/open-data/fetch', async (req) => {
    bossOf(req)
    if (!openDataKey()) throw bad('Save the Data.Dubai key first')
    const { path } = z.object({ path: z.string().max(200).optional() }).parse(body(req))
    if (!path && openDataBusy().length) throw bad('The data sets are being fetched already')
    // Large sets take minutes: the page follows the progress.
    void (path ? fetchSet(path, req.ctx) : fetchAllSets()).catch(e => { if (!(e instanceof HttpError)) req.log.error({ err: e }, 'open data') })
    return { started: true }
  })
  app.post('/api/open-data/sets', async (req) => { bossOf(req); const b = z.object({ code: z.string().trim().min(3).max(300), label: z.string().trim().max(120).default('') }).parse(body(req)); return { path: await addOpenDataSet(b.code, b.label) } })
  app.post('/api/open-data/sets/remove', async (req) => { bossOf(req); removeOpenDataSet(z.object({ path: z.string().max(200) }).parse(body(req)).path); return { ok: true } })
  app.get('/api/open-data/search', async (req) => { staffOf(req); const s = z.object({ q: z.string().max(200).default(''), path: z.string().max(200).optional() }).parse(req.query); return { rows: searchKept(s.q, s.path) } })
  app.get('/api/open-data/lookup', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    staffOf(req)
    const s = z.object({ path: z.string().max(200), column: z.string().max(60), value: z.string().trim().min(1, 'Enter what to look for').max(120) }).parse(req.query)
    if (!openDataSets().some(x => x.path === s.path)) throw bad('This data set is not connected')
    return { rows: await rowsWhere(s.path, s.column, [s.value]) }
  })

  app.get('/api/permits/night', async (req) => { staffOf(req); return { running: nightRunning(), last: lastNight() } })
  app.post('/api/permits/night', { config: { rateLimit: { max: 3, timeWindow: '10 minutes' } } }, async (req) => { bossOf(req); void nightCheck().catch(e => req.log.error({ err: e }, 'night check')); return { started: true } })
}
