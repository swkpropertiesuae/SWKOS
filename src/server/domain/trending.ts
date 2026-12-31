/**
 * The trending off-plan list inside SWK OS: puts every listed project into Projects, and makes its presentation
 * (storyboard, posters, 3D, PDF pack, a message to send and a checklist) from register facts, one project at a time.
 */
import fs from 'node:fs'
import { q, tx } from '../db'
import { dirs } from '../config'
import { nowIso, safeJson } from '../util'
import { removeStored } from '../integrations/storage'
import { showDates as dmy } from '../../shared/dates'
import { normalizeMediaList } from '../../shared/media'
import { offPlanShare } from './launch-pages'
import { UAE_COMMUNITIES_BY_CODE, UAE_PROJECTS } from '../../shared/uae-catalog'
import {
  TRENDING, TRENDING_TO, plannedHandover, quarterOf, solidPrices, trendingDescription, trendingDeveloper, trendingPhoto,
  trendingScript, trendingStillNeeded, trendingTitle, type TrendingProject,
} from '../../shared/uae-catalog/trending'
import {
  assetsOf, buildPdfPack, ensureEcosystem, generateCorporatePoster, generateProceduralModel3d, getAsset, getEcoFor, ILLUSTRATION, isOwnPhoto,
  kindOf, loadSource, newAsset, patchAsset, pdfPackFor, posterFor,
} from './ecosystem'

type Row = Record<string, any>
const keyOf = (p: TrendingProject) => `trending:${p.slug}`
const recordOf = (p: TrendingProject) => Number(q.val<string>(`SELECT value FROM settings WHERE key = ?`, keyOf(p)) || 0)

/** The register fields of a project. Nothing that the register does not say. */
function registerFields(p: TrendingProject): Row {
  const next = plannedHandover(p)
  return {
    total_units: p.homes,
    available_units: null,
    description: trendingDescription(p),
    promo_headline: null,
    features: null,
    ...(next ? { available_date: next, handover_quarter: quarterOf(next), completion_year: Number(next.slice(0, 4)) } : {}),
  }
}
const noteOf = (p: TrendingProject) =>
  `Trending off-plan list, data to ${dmy(TRENDING_TO)}. Sales: ${p.src} Register: ${p.reg} The register has no starting price, payment plan or available units: ask the developer before you quote.`

/**
 * Runs once for each project on the list. A project that is already in SWK OS keeps everything staff changed: only the
 * figures the catalogue had guessed are replaced, and only while they are still the guessed ones.
 */
export function seedTrendingProjects(): { added: number; corrected: number } {
  const done = new Set(q.all<Row>(`SELECT key FROM settings WHERE key LIKE 'trending:%'`).map(r => r.key))
  const todo = TRENDING.filter(p => !done.has(keyOf(p)))
  const out = { added: 0, corrected: 0 }
  if (!todo.length) return out
  const ts = nowIso(), specs = new Map(UAE_PROJECTS.map(p => [p.slug, p]))
  tx(() => {
    const ids = (table: string) => new Map(q.all<Row>(`SELECT id, code FROM ${table} WHERE deleted_at IS NULL`).map(r => [String(r.code), Number(r.id)]))
    const devs = ids('developers'), comms = ids('communities')
    const seqKey = `properties|PRJ-${ts.slice(2, 4)}`
    let seq = Number(q.val<number>(`SELECT value FROM sequences WHERE key = ?`, seqKey) ?? 0)
    for (const p of todo) {
      const spec = p.cat ? specs.get(p.cat) : undefined
      const title = spec?.title ?? trendingTitle(p), fresh = registerFields(p)
      const have = q.get<Row>(`SELECT * FROM properties WHERE deleted_at IS NULL AND lower(title) = ? ORDER BY id LIMIT 1`, title.toLowerCase())
        ?? (p.cat ? q.get<Row>(`SELECT * FROM properties WHERE deleted_at IS NULL AND notes LIKE ? ORDER BY id LIMIT 1`, `%Slug: ${p.cat}.%`) : undefined)
      // the catalogue put it in before and staff took it out: it stays out
      const removed = !have && p.cat && q.val(`SELECT 1 FROM settings WHERE key = ?`, `uae-project:${p.cat}`)
      let id = Number(have?.id || 0)
      if (have && spec) {
        const guessed: Row = {
          total_units: spec.totalUnits, available_units: spec.availableUnits, description: spec.description, promo_headline: spec.promoHeadline,
          features: spec.features.join('\n'), available_date: spec.handoverDate, handover_quarter: spec.handoverQuarter, completion_year: spec.completionYear,
        }
        const cols = Object.keys(fresh).filter(k => String(have[k] ?? '').slice(0, k === 'available_date' ? 10 : undefined) === String(guessed[k]))
        if (cols.length) {
          q.run(`UPDATE properties SET ${cols.map(c => `${c} = ?`).join(', ')}, notes = COALESCE(notes, '') || ?, updated_at = ?, version = COALESCE(version, 1) + 1 WHERE id = ?`, ...cols.map(c => fresh[c]), `\n${noteOf(p)}`, ts, id)
          out.corrected++
        }
      } else if (!have && !removed) {
        const comm = p.comm ? UAE_COMMUNITIES_BY_CODE.get(p.comm) : undefined
        const beds = p.prices.map(x => (x.unit === 'Studio' ? 0 : Number.parseInt(x.unit))).filter(n => !Number.isNaN(n))
        const row: Row = {
          property_no: `PRJ-${ts.slice(2, 4)}${String(++seq).padStart(5, '0')}`,
          title, project_name: p.name, emirate: 'Dubai', department_division: 'Sales of Off-Plan Projects', inventory_source_type: 'Direct Developer',
          property_type: p.type, status: 'Off-Plan', launch_status: !p.built ? 'New Launch' : p.built < 80 ? 'Under Construction' : 'Near Handover',
          seller_finance_status: 'Off-Plan Payment Plan (Oqood)',
          developer_id: trendingDeveloper(p), developer_ref: p.dev ? devs.get(p.dev) ?? null : null,
          community_id: comm?.name ?? p.area, community_ref: p.comm ? comms.get(p.comm) ?? null : null, sub_community: p.area, building_name: p.name,
          bedrooms: beds.length ? Math.min(...beds) : null,
          unit_mix: p.type === 'Villa' ? 'Villas and townhouses' : p.prices.map(x => x.unit).join(', ') || null,
          is_off_plan: 1, is_exclusive: 0, syndicate_bayut: 0, syndicate_dubizzle: 0, syndicate_pf: 0, active: 1, listed_date: ts.slice(0, 10),
          ...fresh,
          media: JSON.stringify([{ id: `trending-${p.slug}-area`, kind: 'photo', url: trendingPhoto(p), order: 0, is_cover: true, title: ILLUSTRATION, category: 'Exterior', mime: 'image/webp', created_at: ts }]),
          notes: noteOf(p), created_at: ts, updated_at: ts, version: 1,
        }
        const cols = Object.keys(row)
        id = q.insert(`INSERT INTO properties (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map(c => row[c]))
        out.added++
      }
      q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, keyOf(p), String(id), ts)
    }
    q.run(`INSERT INTO sequences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, seqKey, seq)
  })
  return out
}

// ------------------------------------------------------------------ one project
const POSTERS = [['4:5', 'Poster for a post'], ['1:1', 'Square poster'], ['9:16', 'Poster for a story'], ['16:9', 'Wide poster']] as const
const isMine = (a: Row) => Boolean((safeJson(a.meta_json, {}) as Row).trending)

/** Makes or refreshes everything for one project. Files staff added or made themselves are never touched. */
export async function buildTrendingPack(p: TrendingProject, userId: number | null): Promise<void> {
  const id = recordOf(p), rec = id ? loadSource('properties', id) : null
  if (!rec) throw new Error(`${trendingTitle(p)} is no longer in Projects`)
  let eco = ensureEcosystem('properties', id, userId)
  if (!eco) throw new Error('The presentation could not be opened')
  const script = safeJson(eco.script_json, {}) as Row
  if (!script.scenes?.length || script.provider === 'swk-verified-data') {
    q.run(`UPDATE project_ecosystems SET script_json = ?, updated_at = ? WHERE id = ?`, JSON.stringify(trendingScript(p)), nowIso(), eco.id)
    eco = getEcoFor('properties', id)!
  }
  const mine = assetsOf(eco.id).filter(isMine)
  /** The same entry is filled again on a rebuild, so a link already sent to a client keeps working. */
  const slot = (kind: string, title: string, more: Row = {}) => {
    const old = mine.find(a => a.kind === kind && a.title === title)
    if (old) { patchAsset(old.id, { meta_json: { ...(safeJson(old.meta_json, {}) as Row), ...more.meta }, ...(more.prompt === undefined ? {} : { prompt: more.prompt }) }); return old.id as number }
    return newAsset(eco!.id, { kind, title, ...more, meta: { trending: true, ...more.meta } }, userId)
  }
  const make = async (assetId: number, fn: () => Promise<void>) => {
    const old = getAsset(assetId)?.stored
    patchAsset(assetId, { status: 'running', error: null })
    try { await fn() } catch (e) { patchAsset(assetId, { status: 'failed', error: String((e as Error)?.message || e).slice(0, 400) }); throw e }
    if (old) await removeStored(old).catch(() => {})
    await new Promise(r => setTimeout(r, 50)) // let the people using SWK OS go first
  }
  for (const [aspect, name] of POSTERS) {
    const a = slot('corporate_poster', name, { meta: { aspect_ratio: aspect, model: 'swk_free' } })
    await make(a, () => generateCorporatePoster(eco!, a))
  }
  const model = slot('model_3d', 'Simple 3D shape, not the real design')
  await make(model, () => generateProceduralModel3d(eco!, model))
  const own = normalizeMediaList(rec.media).some(m => m.kind === 'photo' && isOwnPhoto(m))
  slot('note', 'Message to send', { prompt: offPlanShare('properties', [Number(rec.id)])?.message ?? '', status: 'ready' })
  slot('note', 'Still needed before you advertise', { prompt: trendingStillNeeded(p, own), status: 'ready' })
  // last, because a ready PDF is how the list knows that the project is done
  const pdf = slot('pdf_pack', 'Project pack (PDF)', { meta: { data: TRENDING_TO } })
  await make(pdf, () => buildPdfPack(eco!, pdf))
}

// ------------------------------------------------------------------ share: everybody on the team, in their own name
/** The project to draw. It works before the Owner has built the presentation, because everything comes from the register. */
export function trendingEco(slug: string): { p: TrendingProject; eco: Row } | null {
  const p = TRENDING.find(x => x.slug === slug), id = p ? recordOf(p) : 0, rec = id ? loadSource('properties', id) : null
  if (!p || !rec) return null
  return { p, eco: getEcoFor('properties', id) ?? { id: 0, entity: 'properties', record_id: id, title: trendingTitle(p), kind: kindOf('properties', rec), script_json: JSON.stringify(trendingScript(p)) } }
}
export const SHARE_POSTERS = { post: '4:5', square: '1:1', story: '9:16', wide: '16:9' } as const
// shortcut: the last 12 files stay in memory (about 1 MB each) so a client who opens a link twice does not redraw it; store them when many links are opened each hour.
const drawn = new Map<string, Promise<Buffer>>()
export function trendingFile(eco: Row, file: 'pack' | keyof typeof SHARE_POSTERS, staffName: string): Promise<Buffer> {
  const key = [eco.record_id, eco.updated_at, file, staffName].join('|')
  let hit = drawn.get(key)
  if (!hit) {
    hit = file === 'pack' ? pdfPackFor(eco, staffName) : posterFor(eco, SHARE_POSTERS[file], staffName)
    drawn.set(key, hit)
    hit.catch(() => drawn.delete(key))
    if (drawn.size > 12) drawn.delete(drawn.keys().next().value!)
  }
  return hit
}

// ------------------------------------------------------------------ the whole list
// shortcut: the progress lives in memory, so a restart stops the run and the button goes on with what is left; use a job table when there are two servers.
const run = { running: false, total: 0, done: 0, failed: 0, current: '', error: '' }
export const trendingRun = () => ({ ...run })
const MIN_FREE = 1024 ** 3

export function startTrendingBuild(slugs: string[] | undefined, again: boolean, userId: number | null) {
  if (run.running) return trendingRun()
  const ready = new Set(listTrending().filter(p => p.ready).map(p => p.slug))
  const todo = TRENDING.filter(p => (!slugs || slugs.includes(p.slug)) && (again || !ready.has(p.slug)) && recordOf(p))
  Object.assign(run, { running: todo.length > 0, total: todo.length, done: 0, failed: 0, current: '', error: '' })
  void (async () => {
    for (const p of todo) {
      run.current = trendingTitle(p)
      const { bavail, bsize } = fs.statfsSync(dirs.uploads)
      if (bavail * bsize < MIN_FREE) { run.error = 'Stopped: less than 1 GB of free space is left on the server.'; break }
      try { await buildTrendingPack(p, userId); run.done++ } catch (e) { run.failed++; run.error = `${trendingTitle(p)}: ${String((e as Error)?.message || e).slice(0, 200)}` }
    }
  })().catch(e => { run.error = String(e?.message || e).slice(0, 200) }).finally(() => { run.running = false; run.current = '' })
  return trendingRun()
}

export function listTrending() {
  const ids = new Map(q.all<Row>(`SELECT key, value FROM settings WHERE key LIKE 'trending:%'`).map(r => [r.key, Number(r.value)]))
  const live = new Set(q.all<Row>(`SELECT id FROM properties WHERE deleted_at IS NULL AND is_off_plan = 1`).map(r => Number(r.id)))
  const ecos = new Map(q.all<Row>(`SELECT id, record_id FROM project_ecosystems WHERE entity = 'properties' AND deleted_at IS NULL`).map(r => [Number(r.record_id), Number(r.id)]))
  const packs = new Set(q.all<Row>(`SELECT ecosystem_id, meta_json FROM ecosystem_assets WHERE kind = 'pdf_pack' AND status = 'ready' AND deleted_at IS NULL AND meta_json LIKE '%trending%'`)
    .filter(a => (safeJson(a.meta_json, {}) as Row).data === TRENDING_TO).map(a => Number(a.ecosystem_id)))
  return TRENDING.map((p, i) => {
    const recordId = ids.get(keyOf(p)) ?? 0, record_id = live.has(recordId) ? recordId : null, eco = record_id ? ecos.get(record_id) ?? null : null
    const price = solidPrices(p)[0]
    return {
      rank: i + 1, slug: p.slug, title: trendingTitle(p), developer: trendingDeveloper(p), place: p.area, type: p.type, sales: p.sales, homes: p.homes,
      built: p.built == null ? null : Math.round(p.built), handover: p.handover, handover_passed: Boolean(p.handover && !plannedHandover(p)),
      price: price ? { unit: price.unit, aed: price.price } : null, source: p.src, record_id, eco, ready: Boolean(eco && packs.has(eco)),
    }
  })
}
