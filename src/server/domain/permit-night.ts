/**
 * The night check of every permit and advert: what DLD says about the permit, whether DLD registered a sale, lease or
 * mortgage that fits one of our units, whether the advert is still online, and which permits end.
 * What could not be checked is written down by name, never passed over.
 */
import { emitChange } from '../changefeed'
import { q } from '../db'
import { getDef, patchRecord, SYSTEM_CTX } from '../engine'
import { readBoundedText, safeFetch } from '../lib/net-guard'
import { notify } from '../notify'
import { getSetting, setSettings } from '../settings'
import { isManagerSwkUser } from '../staff-access'
import { fromCents, nowIso, sleep } from '../util'
import { DLD_PERMITS } from '../../shared/open-data'
import { bedroomsOf } from './inventory-read'
import { parseDldDate } from './dld-import'
import { fetchAllSets, openDataKey, rowsWhere } from './open-data'
import { people, permitExpiry, permitsFromAdverts, raiseAlert, unitName } from './permits'
import { dubaiTime } from '../../shared/dates'

export interface NightStep { name: string; ok: boolean; text: string; list?: string[] }
export interface NightRun { at: string; steps: NightStep[]; tell: string[]; told?: boolean }

// ------------------------------------------------------------------ DLD permits
export async function checkPermitsAtDld(): Promise<NightStep> {
  const name = 'Permits at DLD', ours = q.all<any>(`SELECT * FROM trakheesi_permits WHERE deleted_at IS NULL AND status = 'Active' ORDER BY id`)
  if (!ours.length) return { name, ok: true, text: 'No active permits' }
  const digits = (s: unknown) => String(s ?? '').replace(/\D/g, ''), missing: string[] = []
  let found = 0
  for (let i = 0; i < ours.length; i += 20) {
    const part = ours.slice(i, i + 20), rows = await rowsWhere(DLD_PERMITS, 'permit_id', part.map(p => digits(p.permit_no)).filter(Boolean))
    for (const p of part) {
      const r = rows.filter(x => digits(x.permit_id) === digits(p.permit_no)).at(-1)
      if (!r) { missing.push(p.permit_no); patchRecord(getDef('trakheesi_permits'), Number(p.id), { dld_status: 'Not in the DLD open data', dld_checked_at: nowIso() }, SYSTEM_CTX); continue }
      found++
      const status = String(r.permit_status_en ?? r.permit_status ?? '').trim(), end = parseDldDate(String(r.end_date ?? ''), true), start = parseDldDate(String(r.start_date ?? ''), true)
      patchRecord(getDef('trakheesi_permits'), Number(p.id), { dld_status: status, dld_checked_at: nowIso(), ...(end ? { expiry_date: end } : {}), ...(start && !p.issue_date ? { issue_date: start } : {}) }, SYSTEM_CTX)
      if (/cancel|expir|reject|suspend|stopp|closed/i.test(status)) raiseAlert({ key: `dld-permit:${p.id}:${status.toLowerCase()}`, kind: 'Permit ended', permit_id: Number(p.id), unit_id: p.unit_id, night: true, title: `DLD shows the permit as ${status}: ${p.unit_id ? unitName(Number(p.unit_id)) : p.unit_label || p.permit_no}`, details: `Permit ${p.permit_no}. Renew the permit or remove the adverts.` })
    }
  }
  return { name, ok: true, text: `${found} of ${ours.length} found${missing.length ? '. The others are not in the DLD open data' : ''}`, list: missing.map(m => `Permit ${m}: not in the DLD open data`) }
}

// ------------------------------------------------------------------ DLD transactions
const words = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim()
const sameName = (a: string, b: string) => a.length > 3 && b.length > 3 && (a === b || ` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `))
/**
 * Compares DLD rows that are new since the last time with the units behind our permits. DLD publishes no unit numbers, so
 * the same project, size (within 1.5%), bedrooms and a date after the permit make a possible match, never a certain one.
 */
export function matchMarket(): number {
  const from = Number(getSetting('permit_match_after') ?? 0), top = Number(q.val(`SELECT MAX(id) FROM dld_market_transactions`) ?? 0)
  const units = q.all<any>(`SELECT p.id AS permit_id, p.permit_no, p.issue_date, p.created_at, u.id AS unit_id, u.area_sqft, u.bedrooms, pr.title, pr.project_name, pr.building_name FROM trakheesi_permits p JOIN units u ON u.id = p.unit_id JOIN properties pr ON pr.id = u.property_id WHERE p.deleted_at IS NULL AND p.status = 'Active' AND u.deleted_at IS NULL AND u.area_sqft > 0`)
  let n = 0
  for (const u of units) {
    const size = Number(u.area_sqft), since = dubaiTime(String(u.issue_date || u.created_at)).slice(0, 10), names = [u.title, u.project_name, u.building_name].map(words)
    for (const t of q.all<any>(`SELECT id, dld_ref, txn_date, building_or_project, procedure_type, bedrooms, area_sqft, transacted_value_aed FROM dld_market_transactions WHERE deleted_at IS NULL AND id > ? AND txn_date >= ? AND area_sqft BETWEEN ? AND ? ORDER BY txn_date DESC LIMIT 500`, from, since, size * 0.985, size * 1.015)) {
      if (!names.some(x => sameName(x, words(t.building_or_project)))) continue
      const beds = bedroomsOf(String(t.bedrooms ?? '')).v
      if (typeof beds === 'number' && u.bedrooms !== null && beds !== Number(u.bedrooms)) continue
      if (raiseAlert({
        key: `dld:${u.unit_id}:${t.dld_ref}`, kind: 'DLD record', sure: false, night: true, permit_id: Number(u.permit_id), unit_id: Number(u.unit_id), title: `Possibly closed by others: ${unitName(Number(u.unit_id))}`,
        details: `DLD registered on ${t.txn_date}: ${t.procedure_type}, ${t.building_or_project}, ${Math.round(Number(t.area_sqft)).toLocaleString('en-US')} sq ft${t.bedrooms ? `, ${t.bedrooms}` : ''}, AED ${Math.round(fromCents(t.transacted_value_aed)).toLocaleString('en-US')}. Same project, size and bedrooms as our unit with permit ${u.permit_no}. DLD does not publish unit numbers: ask the developer or owner if it is this unit.`,
      })) n++
    }
  }
  if (top > from) setSettings({ permit_match_after: top })
  return n
}

// ------------------------------------------------------------------ adverts
type Look = (url: string) => Promise<{ status: number; url: string; text: string }>
const lookNow: Look = async url => { const r = await safeFetch(url, { timeoutMs: 20_000, maxRedirects: 4, label: 'Advert', headers: { 'user-agent': 'Mozilla/5.0 (compatible; SWK-OS advert check)', accept: 'text/html' } }); return { status: r.status, url: r.url, text: await readBoundedText(r, 3 * 1024 * 1024).catch(() => '') } }
let look = lookNow, gap = 3000
export function setAdvertLookForTests(fn: Look | null) { look = fn ?? lookNow; gap = fn ? 0 : 3000 }
export const ONLINE = 'Online', GONE = 'Not online any more'

export function readAdvert(asked: string, r: { status: number; url: string; text: string }): string {
  if (r.status === 404 || r.status === 410) return GONE
  const title = (/<title[^>]*>([^<]*)/i.exec(r.text)?.[1] ?? '').trim()
  if ([401, 403, 405, 429, 503].includes(r.status) || /captcha|interruption|access denied|just a moment|are you (a )?human|attention required/i.test(title)) return 'refused'
  if (r.status >= 400) return `The platform answered with error ${r.status}`
  // Portals send a closed advert back to a search page: the number of the advert is then no longer in the address.
  const id = /\d{5,}/.exec(new URL(asked).pathname)?.[0]
  if (id && r.url && !r.url.includes(id)) return GONE
  if (/no longer (available|exists|active)|not found|has been removed/i.test(title)) return GONE
  return ONLINE
}
/** Opens every live advert of an active permit once, slowly. A platform that refuses is left alone and named. */
export async function checkAdverts(): Promise<NightStep & { gone: string[] }> {
  const ads = q.all<any>(`SELECT l.id, l.portal, l.title, l.listing_url, l.link_check FROM portal_listings l WHERE l.deleted_at IS NULL AND l.status = 'Live' AND l.listing_url LIKE 'http%'
    AND EXISTS (SELECT 1 FROM trakheesi_permits p WHERE p.deleted_at IS NULL AND p.status = 'Active' AND (p.permit_no = l.permit_no OR (p.unit_id IS NOT NULL AND p.unit_id = l.unit_id))) ORDER BY l.id LIMIT 400`)
  const no = new Map<string, number>(), list: string[] = [], gone: string[] = []
  let online = 0
  for (const a of ads) {
    let host = '', result = 'The link is not a web address'
    try { host = new URL(a.listing_url).hostname.replace(/^www\./, '') } catch { /* named below */ }
    if (host && no.has(host)) result = 'refused'
    else if (host) { try { result = readAdvert(a.listing_url, await look(a.listing_url)) } catch { result = 'The platform did not answer' } await sleep(gap) }
    if (result === 'refused') { no.set(host, (no.get(host) ?? 0) + 1); result = `${a.portal} does not allow automatic checks. Open the advert by hand` }
    if (result === ONLINE) online++
    else if (result === GONE) { if (a.link_check !== GONE) gone.push(`${a.portal}: ${a.title}`); list.push(`${a.portal}, ${a.title}: ${GONE.toLowerCase()}`) }
    else if (!no.has(host)) list.push(`${a.portal}, ${a.title}: ${result}`)
    patchRecord(getDef('portal_listings'), Number(a.id), { link_check: result, link_checked_at: nowIso() }, SYSTEM_CTX)
  }
  for (const [host, n] of no) list.push(`${host}: refuses automatic checks, ${n} advert${n === 1 ? '' : 's'} to open by hand`)
  return { name: 'Adverts on the platforms', ok: !no.size && list.length === gone.length, text: ads.length ? `${online} of ${ads.length} online` : 'No live adverts with a link', list, gone }
}

// ------------------------------------------------------------------ the whole night
let running: Promise<NightRun> | null = null
export const nightRunning = () => !!running
export function nightCheck(): Promise<NightRun> { return running ??= run().finally(() => { running = null }) }
async function run(): Promise<NightRun> {
  const steps: NightStep[] = [], tell: string[] = []
  const step = async (name: string, fn: () => Promise<NightStep> | NightStep) => { try { steps.push(await fn()) } catch (e) { steps.push({ name, ok: false, text: String((e as Error)?.message ?? e).slice(0, 300) }) } }
  const key = !!openDataKey(), noKey = 'No Data.Dubai key is saved, so DLD was not asked. Only the DLD files you import are compared'
  await step('DLD open data', async () => { if (!key) return { name: 'DLD open data', ok: false, text: noKey }; const r = await fetchAllSets(); return { name: 'DLD open data', ok: !r.failed.length, text: `${r.ok.length} data sets fetched${r.failed.length ? `, ${r.failed.length} failed` : ''}`, list: r.failed } })
  permitsFromAdverts()
  if (key) await step('Permits at DLD', checkPermitsAtDld)
  await step('DLD transactions against our units', () => { const n = matchMarket(); return { name: 'DLD transactions against our units', ok: true, text: n ? `${n} possible match${n === 1 ? '' : 'es'}` : 'No match' } })
  await step('Adverts on the platforms', async () => { const { gone, ...s } = await checkAdverts(); if (gone.length) tell.push(`Not online any more: ${gone.join('; ')}`); return s })
  await step('Permits that end', () => { const n = permitExpiry(); return { name: 'Permits that end', ok: true, text: n ? `${n} ended with adverts still live` : 'None ended with a live advert' } })
  const out: NightRun = { at: nowIso(), steps, tell }
  setSettings({ permit_night: out })
  emitChange('permit_alerts', 'properties', 0, 'update')
  return out
}
export const lastNight = () => getSetting<NightRun | null>('permit_night')
/** In the morning: what the night found besides the alerts. */
export function morningNote() {
  const r = lastNight()
  if (!r?.tell.length || r.told) return
  for (const id of people(isManagerSwkUser)) notify(id, 'Night check of the adverts', r.tell.join('\n').slice(0, 1500), '/permits', 'warning', `permit-night-${r.at}:${id}`)
  setSettings({ permit_night: { ...r, told: true } })
}
