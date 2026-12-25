/**
 * Data.Dubai, the official open-data gateway: https://apis.data.dubai/open/<organisation>/<set>, with a free key in the
 * header x-gateway-apikey. The gateway does not document its row limit or sorting for every set, so both are tried and
 * the answer is checked: rows that do not match what was asked are never used.
 */
import { q, tx } from '../db'
import { SYSTEM_CTX, type Ctx } from '../engine'
import { readBoundedText, safeFetch } from '../lib/net-guard'
import { getSetting } from '../settings'
import { addDays, bad, HttpError, nowIso, safeJson, sleep, todayStr } from '../util'
import { DLD_RENTS, DLD_TRANSACTIONS, OPEN_DATA_SETS, type OpenDataUse } from '../../shared/open-data'
import { analyseDld, commitDldImport, DLD_COLUMNS, parseDldDate } from './dld-import'

const HOST = 'https://apis.data.dubai/open/'
/** shortcut: a copied set stops at this many rows, raise it when a set outgrows it (the page says so when it happens). */
const KEEP_MAX = 60_000
const MARKET_MAX = 20_000
type Row = Record<string, unknown>
type Fetcher = (url: string, headers: Record<string, string>) => Promise<{ status: number; text: string }>
const gateway: Fetcher = async (url, headers) => { const r = await safeFetch(url, { headers, timeoutMs: 60_000, allowedHostSuffixes: ['data.dubai'], label: 'Data.Dubai' }); return { status: r.status, text: await readBoundedText(r, 40 * 1024 * 1024) } }
let fetcher = gateway, pause = 250
export function setOpenDataFetcherForTests(fn: Fetcher | null) { fetcher = fn ?? gateway; pause = fn ? 0 : 250 }

export const openDataKey = () => String(getSetting('data_dubai_api_key') || process.env.DATA_DUBAI_API_KEY || '').trim()
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '')

/** One page of a set. Problems come back as a sentence a person can act on. */
async function page(path: string, params: Record<string, string | number>, key = openDataKey()): Promise<Row[]> {
  if (!key) throw bad('No Data.Dubai key is saved')
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
  for (let attempt = 0; ; attempt++) {
    let r: { status: number; text: string }
    try { r = await fetcher(`${HOST}${path}?${qs}`, { 'x-gateway-apikey': key, accept: 'application/json' }) } catch (e) {
      if (attempt < 2) { await sleep(pause * 8 * (attempt + 1)); continue }
      throw new HttpError(502, `Data.Dubai did not answer (${String((e as Error)?.message ?? e).slice(0, 120)})`)
    }
    if ((r.status === 429 || r.status >= 500) && attempt < 2) { await sleep(pause * 20 * (attempt + 1)); continue }
    if (r.status === 401 || r.status === 403) throw new HttpError(r.status, /^\s*</.test(r.text) ? 'Data.Dubai refused this server (its firewall answered)' : 'Data.Dubai refused the key. Check it, and that the key is allowed to use this data set')
    if (r.status === 404) throw new HttpError(404, 'Data.Dubai does not know this data set')
    if (r.status >= 400) throw new HttpError(r.status, `Data.Dubai answered with error ${r.status}`)
    if (/^\s*</.test(r.text)) throw new HttpError(502, 'Data.Dubai answered with a web page instead of data')
    const j = safeJson<any>(r.text, null)
    const rows = Array.isArray(j) ? j : j && typeof j === 'object' ? Object.values(j).find(Array.isArray) as unknown[] | undefined : undefined
    if (!rows) throw new HttpError(502, 'The answer of Data.Dubai could not be read')
    return rows.filter((x): x is Row => !!x && typeof x === 'object' && !Array.isArray(x))
  }
}
const refusedAsk = (e: unknown) => e instanceof HttpError && [400, 413, 414, 422].includes(e.status)

/** All rows page by page. The page size steps down until the gateway takes it; a page that repeats ends the walk. */
async function* walk(path: string, extra: Record<string, string>, max: number): AsyncGenerator<Row[]> {
  const sizes = [1000, 500, 200, 100]
  let size = sizes.shift()!, before = ''
  for (let offset = 0; offset < max;) {
    let rows: Row[]
    try { rows = await page(path, { ...extra, limit: size, offset }) } catch (e) { if (refusedAsk(e) && sizes.length) { size = sizes.shift()!; continue } throw e }
    const mark = JSON.stringify([rows[0], rows.at(-1)])
    if (!rows.length || mark === before) return
    before = mark
    yield rows
    offset += rows.length
    await sleep(pause)
  }
}
/** Rows where one column has one of these values. Tries the ways the gateway may read a filter, and trusts only answers that fit. */
export async function rowsWhere(path: string, column: string, values: string[]): Promise<Row[]> {
  if (!/^[A-Za-z0-9_]{1,60}$/.test(column)) throw bad('This column cannot be searched')
  const want = new Set(values.map(norm)), clean = values.map(v => v.replace(/['"\\;=]/g, ' ').trim()).filter(Boolean)
  const asks = [clean.map(v => `${column}='${v}'`).join(' OR '), ...(clean.every(v => /^\d+$/.test(v)) ? [clean.map(v => `${column}=${v}`).join(' OR ')] : [])]
  let answered = false
  for (const filter of asks) {
    let rows: Row[]
    try { rows = await page(path, { filter, limit: 100, offset: 0 }) } catch (e) { if (refusedAsk(e)) continue; throw e }
    if (rows.length && rows.every(r => want.has(norm(r[column])))) return rows
    if (!rows.length) answered = true
  }
  if (answered) return []
  throw new HttpError(502, 'Data.Dubai did not search by this column')
}

// ------------------------------------------------------------------ the sets
export interface SetRow { path: string; label: string; what: string; use: OpenDataUse; added: boolean; rows_kept: number; columns: string[]; tried_at: string | null; fetched_at: string | null; note: string }
export function openDataSets(): SetRow[] {
  const state = new Map(q.all<any>(`SELECT * FROM open_data_sets`).map(s => [String(s.path), s]))
  const own = [...state.values()].filter(s => Number(s.added)).map(s => ({ path: s.path, label: s.label, what: 'Added by SWK', use: 'keep' as const }))
  return [...OPEN_DATA_SETS, ...own].map(d => { const s = state.get(d.path); return { ...d, added: !!Number(s?.added ?? 0), rows_kept: Number(s?.rows_kept ?? 0), columns: safeJson<string[]>(s?.columns_json, []), tried_at: s?.tried_at ?? null, fetched_at: s?.fetched_at ?? null, note: s?.note ?? '' } })
}
function mark(path: string, patch: { rows_kept?: number; columns?: string[]; fetched?: boolean; note: string }) {
  const now = nowIso()
  q.run(`INSERT INTO open_data_sets(path, tried_at, note) VALUES (?, ?, ?) ON CONFLICT(path) DO UPDATE SET tried_at = excluded.tried_at, note = excluded.note`, path, now, patch.note)
  if (patch.fetched) q.run(`UPDATE open_data_sets SET fetched_at = ? WHERE path = ?`, now, path)
  if (patch.rows_kept !== undefined) q.run(`UPDATE open_data_sets SET rows_kept = ? WHERE path = ?`, patch.rows_kept, path)
  if (patch.columns?.length) q.run(`UPDATE open_data_sets SET columns_json = ? WHERE path = ?`, JSON.stringify(patch.columns), path)
}
export async function addOpenDataSet(raw: string, label: string) {
  const m = /([a-z0-9_-]+)\/([a-z0-9_-]+)\/?$/i.exec(raw.trim().replace(/[?#].*$/, ''))
  if (!m) throw bad('Enter the code as Data.Dubai shows it, for example dm/dm_building_permits-open-api')
  const path = `${m[1]}/${m[2]}`.toLowerCase()
  if (openDataSets().some(s => s.path === path)) throw bad('This data set is already connected')
  const rows = await page(path, { limit: 1, offset: 0 })
  mark(path, { columns: Object.keys(rows[0] ?? {}), note: '' })
  q.run(`UPDATE open_data_sets SET added = 1, label = ? WHERE path = ?`, label.trim().slice(0, 120) || m[2]!.replace(/-open-api$/, '').replace(/_/g, ' '), path)
  return path
}
export function removeOpenDataSet(path: string) {
  tx(() => { if (!q.run(`DELETE FROM open_data_sets WHERE path = ? AND added = 1`, path).changes) throw bad('Only data sets you added can be removed'); q.run(`DELETE FROM open_data_rows WHERE path = ?`, path) })
}

/** Copies a small set. The old copy stays until the new one is complete. */
async function keepSet(path: string): Promise<string> {
  const stamp = nowIso(), columns = new Set<string>(), next = `${path}#next`
  let n = 0
  q.run(`DELETE FROM open_data_rows WHERE path = ?`, next)
  for await (const rows of walk(path, {}, KEEP_MAX)) {
    tx(() => {
      for (const r of rows) {
        for (const k of Object.keys(r)) columns.add(k)
        n++
        const text = Object.values(r).filter(v => v !== null && v !== '').map(String).join(' ').toLowerCase().slice(0, 1500)
        q.run(`INSERT INTO open_data_rows(path, row_key, search_text, data, fetched_at) VALUES (?, ?, ?, ?, ?)`, next, String(n), text, JSON.stringify(r), stamp)
      }
    })
  }
  if (!n) { mark(path, { note: 'Data.Dubai sent no rows. The last copy stays.' }); return 'no rows' }
  tx(() => { q.run(`DELETE FROM open_data_rows WHERE path = ?`, path); q.run(`UPDATE open_data_rows SET path = ? WHERE path = ?`, path, next) })
  mark(path, { rows_kept: n, columns: [...columns], fetched: true, note: n >= KEEP_MAX ? `Only the first ${KEEP_MAX.toLocaleString('en-US')} rows are copied` : '' })
  return `${n.toLocaleString('en-US')} rows`
}

/** Adds the newest sales or leases to the DLD transactions. Stops when it reaches days that were already fetched. */
async function marketSet(path: string, ctx: Ctx): Promise<string> {
  const keys = new Set(DLD_COLUMNS.date.map(norm)), kind = path === DLD_RENTS ? `= 'Leasing'` : `<> 'Leasing'`
  const sample = (await page(path, { limit: 1, offset: 0 }))[0]
  const col = sample && Object.keys(sample).find(k => keys.has(norm(k)))
  if (!col) throw new HttpError(502, 'Data.Dubai sent no date column')
  const today = todayStr(), last = q.val<string>(`SELECT MAX(txn_date) FROM dld_market_transactions WHERE deleted_at IS NULL AND department_division ${kind} AND source_repo LIKE 'DLD open data%'`)
  const since = last && last > addDays(today, -90) ? addDays(last.slice(0, 10), -7) : addDays(today, -90)
  const dateOf = (r: Row) => parseDldDate(String(r[col] ?? '')) ?? ''
  const newestFirst = (rows: Row[]) => rows.length > 1 && rows.every((r, i) => !i || dateOf(rows[i - 1]!) >= dateOf(r)) && dateOf(rows[0]!) > addDays(today, -120)
  // Which wording gives the newest first is not documented: the first one whose answer is really sorted that way is used.
  const ways: Record<string, string>[] = [{ order_by: col, order_dir: 'desc' }, { order_by: `${col} desc` }, { order_by: `-${col}` }]
  let way: Record<string, string> | null = null
  for (const w of ways) { try { if (newestFirst(await page(path, { ...w, limit: 50, offset: 0 }))) { way = w; break } } catch (e) { if (!refusedAsk(e)) throw e } }
  if (!way) throw new HttpError(502, 'Data.Dubai did not send the newest rows first, so nothing was added. Download the file from DLD and use DLD import')
  const rows: Row[] = []
  for await (const p of walk(path, way, MARKET_MAX)) { rows.push(...p.filter(r => dateOf(r) >= since)); if (dateOf(p.at(-1)!) < since) break }
  mark(path, { columns: Object.keys(sample!), fetched: true, note: rows.length >= MARKET_MAX ? `Only the newest ${MARKET_MAX.toLocaleString('en-US')} rows of one night are added` : '' })
  if (!rows.length) return 'nothing new'
  const headers = [...new Set(rows.flatMap(r => Object.keys(r)))]
  const a = analyseDld([headers, ...rows.map(r => headers.map(h => String(r[h] ?? '')))])
  if (a.valid.length === a.already_imported) return 'nothing new'
  const batch = commitDldImport(a, `Data.Dubai ${path === DLD_RENTS ? 'rent contracts' : 'transactions'} ${today}`, ctx)
  return `${Number(batch.rows_added).toLocaleString('en-US')} new, ${a.issues.length} not usable`
}

const busy = new Set<string>()
export const openDataBusy = () => [...busy]
export async function fetchSet(path: string, ctx: Ctx = SYSTEM_CTX): Promise<string> {
  const s = openDataSets().find(x => x.path === path)
  if (!s) throw bad('This data set is not connected')
  if (busy.has(path)) throw bad('This data set is being fetched already')
  busy.add(path)
  try {
    if (s.use === 'market') return await marketSet(path, ctx)
    if (s.use === 'keep') return await keepSet(path)
    const rows = await page(path, { limit: 1, offset: 0 })
    mark(path, { columns: Object.keys(rows[0] ?? {}), fetched: true, note: '' })
    return 'answers'
  } catch (e) { mark(path, { note: e instanceof HttpError ? e.message : `Could not be fetched: ${String((e as Error)?.message ?? e).slice(0, 200)}` }); throw e } finally { busy.delete(path) }
}
/** Every connected set, one after the other. One that fails does not stop the others. */
export async function fetchAllSets(): Promise<{ ok: string[]; failed: string[] }> {
  const out = { ok: [] as string[], failed: [] as string[] }
  for (const s of openDataSets()) {
    try { out.ok.push(`${s.label}: ${await fetchSet(s.path)}`) } catch (e) {
      out.failed.push(`${s.label}: ${(e as Error).message}`)
      // A wrong key fails everywhere: no need to ask eighteen times.
      if (e instanceof HttpError && e.status === 401) break
    }
  }
  return out
}
export async function testOpenDataKey(key: string) { await page(DLD_TRANSACTIONS, { limit: 1, offset: 0 }, key) }

export function searchKept(text: string, path?: string) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6)
  if (!words.length) return []
  const args: any[] = words.map(w => `%${w.replace(/[\\%_]/g, '\\$&')}%`)
  const label = new Map(openDataSets().map(s => [s.path, s.label]))
  return q.all<any>(`SELECT path, data FROM open_data_rows WHERE ${words.map(() => `search_text LIKE ? ESCAPE '\\'`).join(' AND ')}${path ? ' AND path = ?' : ` AND path NOT LIKE '%#next'`} ORDER BY path LIMIT 60`, ...args, ...(path ? [path] : [])).map(r => ({ path: r.path, set: label.get(r.path) ?? r.path, row: safeJson<Row>(r.data, {}) }))
}
