/**
 * SWK OS and projects.swk.properties show the same off-plan projects:
 * the listed projects get the pictures, plans and papers of their page, the old catalogue projects leave SWK OS once,
 * and every project staff add gets a page by itself through the public list below.
 */
import fs from 'node:fs'
import path from 'node:path'
import { q, tx, qi, tableExists } from '../db'
import { config } from '../config'
import { ENTITIES } from '../../shared/entities'
import { fromCents, nowIso, safeJson, toCents } from '../util'
import { ourContactOnly } from '../../shared/client-contact'
import { normalizeMediaList, type ProjectMediaItem } from '../../shared/media'
import { UAE_PROJECTS } from '../../shared/uae-catalog'
import { LAUNCH_CHECKED, LAUNCH_PAGES, launchUrl, type LaunchPage } from '../../shared/uae-catalog/launch-pages'
import { TRENDING, quarterOf } from '../../shared/uae-catalog/trending'
import { findShowcaseProfile, type FlagshipShowcaseProfile } from './showcase-profiles'

type Row = Record<string, any>
const mark = (key: string, value: string, ts: string) =>
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, value, ts)

function pageMedia(p: LaunchPage, ts: string): ProjectMediaItem[] {
  const out: ProjectMediaItem[] = []
  const add = (kind: ProjectMediaItem['kind'], file: string, title: string, category: string, mime: string) =>
    out.push({ id: `launch-${p.slug}-${file}`, kind, url: launchUrl(p.slug, file), order: out.length, is_cover: !out.length, title, category, mime, created_at: ts })
  for (let i = 1; i <= p.pics; i++) add('photo', `p${String(i).padStart(2, '0')}.jpg`, p.note, i === 1 ? 'Exterior' : '3D Render', 'image/jpeg')
  add('photo', 'map.webp', 'Map and drive times', 'Location & Map', 'image/webp')
  for (const [k, name] of p.homes) add('floorplan', `home-${k}.webp`, `${name}, plan and 3D view (typical layout)`, 'Floor Plan', 'image/webp')
  add('video', 'film.mp4', 'Project film', 'Project Launch Film', 'video/mp4')
  if (p.reel) add('video', 'reel.mp4', 'Film for phones', 'Project Launch Film', 'video/mp4')
  add('brochure', 'brochure.pdf', 'Brochure (PDF)', 'Official Brochure', 'application/pdf')
  if (p.plan.length) add('payment_plan', 'payment-plan.pdf', 'Payment plan (PDF)', 'Payment Plan PDF', 'application/pdf')
  add('ppt', 'presentation.pptx', 'Presentation (PowerPoint)', 'Sales Deck (PPT)', 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
  return out
}

/** Once for each project. What staff typed or uploaded stays; only empty fields and what SWK OS had filled in itself change. */
export function applyLaunchPages(): number {
  const done = new Set(q.all<Row>(`SELECT key FROM settings WHERE key LIKE 'launch-page:%'`).map(r => r.key))
  const todo = LAUNCH_PAGES.filter(p => !done.has(`launch-page:${p.slug}`))
  if (!todo.length) return 0
  const ts = nowIso(), specs = new Map(UAE_PROJECTS.map(p => [p.slug, p])), listed = new Map(TRENDING.map(p => [p.slug, p]))
  let n = 0
  tx(() => {
    for (const p of todo) {
      const t = listed.get(p.slug), spec = specs.get(t ? t.cat ?? '' : p.slug)
      const id = t ? Number(q.val(`SELECT value FROM settings WHERE key = ?`, `trending:${p.slug}`) || 0) : 0
      const r = q.get<Row>(id ? `SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL` : `SELECT * FROM properties WHERE lower(title) = ? AND deleted_at IS NULL ORDER BY id LIMIT 1`, id || p.title.toLowerCase())
      if (r) {
        const set: Row = { project_page_url: launchUrl(p.slug) }
        // The Arts District came with its own pictures, film and papers, so it only gets the link.
        if (t) {
          const mine = (m: ProjectMediaItem) => m.id === `trending-${p.slug}-area` || Boolean(spec && m.id.startsWith(`prj-${spec.slug}-`))
          const staff = normalizeMediaList(r.media).filter(m => !mine(m)), page = pageMedia(p, ts)
          set.media = JSON.stringify([...page.map(m => ({ ...m, is_cover: Boolean(m.is_cover) && !staff.some(s => s.is_cover) })), ...staff].map((m, order) => ({ ...m, order })))
          const fill = (col: string, value: unknown, guess?: unknown) => {
            const now = String(r[col] ?? '')
            if (value != null && value !== '' && (!now || now.startsWith('/api/catalog-kit/') || (guess != null && now === String(guess)))) set[col] = value
          }
          fill('video_url', launchUrl(p.slug, 'film.mp4'), spec?.videoUrl)
          fill('brochure_url', launchUrl(p.slug, 'brochure.pdf'), spec?.brochureUrl)
          fill('ppt_url', launchUrl(p.slug, 'presentation.pptx'), spec?.pptUrl)
          if (p.plan.length) {
            fill('payment_plan_pdf_url', launchUrl(p.slug, 'payment-plan.pdf'), spec?.paymentPlanPdfUrl)
            fill('payment_plan_summary', `${p.plan.map(([pct, words]) => `${pct}% ${words.toLowerCase()}`).join(', ')} (advertised, checked ${LAUNCH_CHECKED})`, spec?.paymentPlan.label)
          }
          if (p.homes[0]) fill('floor_plan_url', launchUrl(p.slug, `home-${p.homes[0][0]}.webp`))
          if (p.geo) { fill('latitude', String(p.geo[0]), spec?.lat); fill('longitude', String(p.geo[1]), spec?.lng) }
          fill('amenities', p.amenities?.join('\n'), spec?.amenities.join('\n'))
          if (p.handover && p.handover > ts.slice(0, 10) && (!r.handover_quarter || r.handover_quarter === spec?.handoverQuarter)) {
            set.handover_quarter = quarterOf(p.handover); set.completion_year = Number(p.handover.slice(0, 4)); set.available_date = p.handover
          }
          if (p.start && r.price == null) { set.price = toCents(p.start); set.notes = `${r.notes ?? ''}\nStarting price AED ${p.start.toLocaleString('en-US')}: advertised by the developer, checked ${LAUNCH_CHECKED}. Confirm it before you quote it.`.trim() }
        }
        const cols = Object.keys(set)
        q.run(`UPDATE properties SET ${cols.map(c => `${qi(c)} = ?`).join(', ')}, updated_at = ?, version = COALESCE(version, 1) + 1 WHERE id = ?`, ...cols.map(c => set[c]), ts, r.id)
        n++
      }
      mark(`launch-page:${p.slug}`, String(r?.id ?? 0), ts)
    }
  })
  return n
}

export const RETIRE_KEY = 'offplan-catalogue:retired_2026_12_30'
/**
 * Takes the old catalogue off-plan projects out of SWK OS, once. They are only marked as deleted, so they can come back:
 * UPDATE properties SET deleted_at = NULL WHERE deleted_at = <the value of RETIRE_KEY in settings>.
 * A project that somebody changed, or that a lead, deal, unit, link or website listing uses, stays.
 */
export function retireOldOffPlan(): { removed: number; kept: number } | null {
  if (q.val(`SELECT 1 FROM settings WHERE key = ?`, RETIRE_KEY)) return null
  const keep = new Set(UAE_PROJECTS.map(p => p.slug)), used = new Set<number>()
  const use = (rows: Row[]) => rows.forEach(r => used.add(Number(r.v)))
  for (const [key, def] of Object.entries(ENTITIES)) {
    if (!tableExists(key)) continue
    for (const f of def.fields) if (f.type === 'ref' && f.ref === 'properties' && !f.virtual) use(q.all(`SELECT DISTINCT ${qi(f.name)} AS v FROM ${qi(key)} WHERE ${qi(f.name)} IS NOT NULL`))
  }
  for (const [table, where] of [['audit_log', `entity = 'properties' AND user_id IS NOT NULL`], ['comments', `entity = 'properties'`], ['record_links', `entity = 'properties'`], ['record_refs', `entity = 'properties'`], ['record_tags', `entity = 'properties'`], ['project_ecosystems', `entity = 'properties'`]])
    if (tableExists(table!)) use(q.all(`SELECT DISTINCT record_id AS v FROM ${table} WHERE ${where}`))
  if (tableExists('record_links')) use(q.all(`SELECT DISTINCT to_id AS v FROM record_links WHERE to_entity = 'properties'`))
  if (tableExists('attachments')) use(q.all(`SELECT DISTINCT link_id AS v FROM attachments WHERE link_entity = 'properties'`))
  if (tableExists('share_links')) for (const r of q.all<Row>(`SELECT ref_ids FROM share_links WHERE entity = 'properties'`)) for (const v of safeJson(r.ref_ids, []) as unknown[]) used.add(Number(v))
  if (tableExists('website_listings')) for (const r of q.all<Row>(`SELECT payload FROM website_listings`)) { const p = safeJson(r.payload, {}) as Row; if (p.source_entity === 'properties') used.add(Number(p.source_id)) }
  use(q.all(`SELECT value AS v FROM settings WHERE key LIKE 'trending:%' OR key LIKE 'launch-page:%'`))
  const old = q.all<Row>(`SELECT id, notes FROM properties WHERE deleted_at IS NULL AND is_off_plan = 1 AND notes LIKE 'SWK Master UAE Catalog%'`)
    .filter(r => !keep.has(/Slug: ([a-z0-9-]+)\./.exec(String(r.notes))?.[1] ?? ''))
  const go = old.filter(r => !used.has(Number(r.id))).map(r => Number(r.id)), ts = nowIso()
  tx(() => {
    for (let i = 0; i < go.length; i += 200) {
      const ids = go.slice(i, i + 200)
      q.run(`UPDATE properties SET deleted_at = ?, updated_at = ? WHERE id IN (${ids.map(() => '?').join(',')})`, ts, ts, ...ids)
    }
    mark(RETIRE_KEY, ts, ts)
  })
  return { removed: go.length, kept: old.length - go.length }
}

// ------------------------------------------------------------------ the public list that projects.swk.properties reads
const OPEN = `deleted_at IS NULL AND is_off_plan = 1 AND COALESCE(active, 1) = 1 AND COALESCE(status, '') NOT IN ('Sold', 'Rented', 'Withdrawn', 'Blocked', 'Under Maintenance', 'Archived', 'Cancelled')`
const lines = (v: unknown) => String(v ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
const webUrl = (v: unknown, type?: RegExp) => { const s = String(v ?? '').trim(); return /^https:\/\//i.test(s) && (!type || type.test(s.split('?')[0]!)) ? s : null }
export const publicPhotos = (r: Row) => normalizeMediaList(r.media).filter(m => m.kind === 'photo').sort((a, b) => Number(!!b.is_cover) - Number(!!a.is_cover) || a.order - b.order).slice(0, 12)
export const openOffPlan = (id: number) => q.get<Row>(`SELECT * FROM properties WHERE id = ? AND ${OPEN}`, id)

function publicOsOrigin(): string {
  const configured = String(config.baseUrl || process.env.APP_PUBLIC_URL || '').trim().replace(/\/+$/, '')
  if (configured && /^https:\/\//i.test(configured)) return configured
  return 'https://os.swk.properties'
}

function staticLaunchAssetExists(relUrl: string | null | undefined): boolean {
  if (!relUrl || !relUrl.startsWith('/media/launches/') || relUrl.includes('..') || relUrl.includes('\\')) return false
  const clean = relUrl.replace(/^\/+/, '')
  for (const base of [path.resolve('dist/web'), path.resolve('public')]) {
    const abs = path.resolve(base, clean)
    const root = path.resolve(base, 'media', 'launches')
    if (abs.startsWith(root + path.sep) && fs.existsSync(abs) && fs.statSync(abs).isFile()) return true
  }
  return false
}

function resolveProfileForRow(r: Row): FlagshipShowcaseProfile | null {
  const noteSlug = /ShowcaseSlug:\s*([a-z0-9-]+)\./i.exec(String(r.notes ?? ''))?.[1]
  if (noteSlug) {
    const byMarker = findShowcaseProfile(noteSlug)
    if (byMarker) return byMarker
  }
  const titleSlug = String(r.title ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return titleSlug ? findShowcaseProfile(titleSlug) : null
}

function toSiteUnitCat(cat: string): string {
  if (cat === 'studio' || cat === '1' || cat === '2' || cat === 'ph') return cat
  if (cat === '3+' || cat === 'villa') return '3'
  return 'studio'
}

/** Only what a client may see: no notes, no people, no commission. The names of the fields are the ones the website uses. */
function publicProject(r: Row, label: (table: string, id: unknown) => string) {
  const profile = resolveProfileForRow(r)
  const osOrigin = publicOsOrigin()
  const dev = profile?.developerName || label('developers', r.developer_ref) || (/\D/.test(String(r.developer_id ?? '')) ? String(r.developer_id) : '')
  const area = profile?.community || label('communities', r.community_ref) || String(r.sub_community || r.emirate || 'Dubai')
  const office = /office|commercial|retail/i.test(r.property_type || ''), villa = /villa|townhouse|mansion/i.test(r.property_type || '')
  const price = Math.round(Number(fromCents(r.price))) || profile?.fromPriceAed || 0
  const split = /^(\d{1,3})\/(\d{1,3})$/.exec(String(profile?.paymentPlan || r.payment_plan || ''))
  const [before, after] = split ? [Number(split[1]), Number(split[2])] : [0, 0]
  const pics = publicPhotos(r).map((_, i) => `/live/${r.id}/${i}`)
  const hand = String(profile?.handover || r.handover_quarter || '')
  const thumb = pics[0] ?? ''

  if (profile) {
    const abs = (u: string | null | undefined) => (u ? (u.startsWith('http') ? u : `${osOrigin}${u}`) : null)
    const film = profile.videoUrl && staticLaunchAssetExists(profile.videoUrl) ? abs(profile.videoUrl) : webUrl(r.video_url, /\.(mp4|webm)$/i)
    const reel = profile.reelUrl && staticLaunchAssetExists(profile.reelUrl) ? abs(profile.reelUrl) : null
    const heroAbs = abs(profile.photos[0]?.url) || thumb
    const files: Array<{ url: string; name: string; text: string; size: string; thumb: string }> = [
      { url: `${osOrigin}/api/public/promo/${profile.slug}/brochure.pdf`, name: 'Brochure', text: 'SWK Executive Brochure (PDF)', size: '', thumb },
      { url: `${osOrigin}/api/public/promo/${profile.slug}/payment-plan.pdf`, name: 'Payment plan', text: 'Official Payment Schedule (PDF)', size: '', thumb },
      { url: `${osOrigin}/api/public/promo/${profile.slug}/presentation.pptx`, name: 'Presentation', text: 'Editable Pitch Deck (PowerPoint)', size: '', thumb },
    ]
    if (film) {
      files.push({ url: film, name: 'Project film', text: 'Narrated Launch Film (MP4)', size: '', thumb })
    }

    // Group representative homes for the interactive 3D/Plan switcher
    const seenCats = new Set<string>()
    const homes = profile.units
      .filter(u => {
        if (seenCats.has(u.category)) return false
        seenCats.add(u.category)
        return true
      })
      .map((u, idx) => {
        const fpAbs = abs(u.floorPlans[0]?.url) || abs(profile.floorPlans[idx]?.url) || heroAbs
        const d3Abs = abs(profile.photos[idx % Math.max(1, profile.photos.length)]?.url) || heroAbs
        const sizeLabel =
          u.areaMinSqft && u.areaMaxSqft && u.areaMaxSqft !== u.areaMinSqft
            ? `${u.areaMinSqft.toLocaleString('en-US')} – ${u.areaMaxSqft.toLocaleString('en-US')} sq ft`
            : undefined
        return {
          k: u.category,
          name: u.title,
          sqft: u.areaMinSqft || null,
          ...(sizeLabel ? { size: sizeLabel } : {}),
          price: u.priceAed || null,
          sales: u.salesCount12m || null,
          plan: fpAbs,
          d3: d3Abs,
          sheet: u.floorPlans[0]?.url ? fpAbs : null,
          ...(u.schedule?.length ? { schedule: u.schedule.map(s => ({ t: s.date, p: s.pct, a: s.amountAed })) } : {}),
        }
      })

    const units = profile.units
      .filter(u => typeof u.priceAed === 'number' && u.priceAed > 0)
      .map(u => {
        const lo = u.areaMinSqft || 450
        const hi = u.areaMaxSqft || lo
        return {
          name: u.title,
          cat: toSiteUnitCat(u.category),
          lvl: u.levels || u.subtitle || '',
          area: [lo, hi] as [number, number],
          views: u.view ? [u.view] : [profile.community],
          feat: u.features.slice(0, 4),
          price: u.priceAed!,
          img: abs(u.floorPlans[0]?.url) || heroAbs,
        }
      })

    const plans = profile.floorPlans.map(fp => ({
      name: fp.title,
      sqft: null,
      img: abs(fp.url) || heroAbs,
    }))

    const plan = profile.milestones.map(m => ({ l: m.label, p: m.pct, k: m.phase }))
    const amen: [string, string[]][] = profile.amenityGroups.map(g => [g.label, g.items])
    const drive = profile.destinations.map(d => ({ n: d.name, m: d.mins, k: 0 }))

    return {
      slug: `os-${r.id}`,
      name: profile.shortName || String(r.project_name || r.title),
      title: profile.title,
      dev,
      area,
      kind: office ? 'Office' : villa ? 'Villa' : 'Apartment',
      things: office ? 'Offices' : villa ? 'Villas and townhouses' : 'Apartments',
      say: profile.tagline,
      tagline: profile.tagline,
      intro: profile.description.slice(0, 600),
      total: profile.totalUnits ?? (Number(r.total_units) || null),
      price,
      priceText: price ? `From AED ${price.toLocaleString('en-US')}` : 'Price on request',
      priceKind: price ? 'Starting price' : '',
      start: price || null,
      hand: hand ? { iso: String(profile.handoverDate || r.available_date || r.completion_year || '9999').slice(0, 10), text: hand, src: 'advertised' } : null,
      handfact: hand || 'To be confirmed',
      plan,
      planLine: profile.paymentPlan,
      amen,
      pics: pics.map(u => [u, u]),
      homes,
      units,
      plans,
      drive,
      geo: profile.mapCoords || (r.latitude && r.longitude ? [Number(r.latitude), Number(r.longitude)] : null),
      film,
      reel,
      files,
      custom: true,
    }
  }

  const files = ([['Brochure', 'PDF from the developer', r.brochure_url], ['Payment plan', 'PDF from the developer', r.payment_plan_pdf_url], ['Presentation', 'PowerPoint', r.ppt_url]] as const).filter(f => webUrl(f[2]))
  const amenities = String(r.amenities ?? '').split(/\r?\n|,/).map(x => x.trim()).filter(Boolean).slice(0, 24)
  return {
    slug: `os-${r.id}`, name: String(r.project_name || r.title), title: String(r.title), dev, area, kind: office ? 'Office' : villa ? 'Villa' : 'Apartment', things: office ? 'Offices' : villa ? 'Villas and townhouses' : 'Apartments',
    // a record that is still the old catalogue's has a text nobody checked
    intro: String(r.notes ?? '').startsWith('SWK Master UAE Catalog') ? '' : lines(r.description).join(' ').slice(0, 600),
    total: Number(r.total_units) || null, price, priceText: price ? `From AED ${price.toLocaleString('en-US')}` : 'Price on request', priceKind: price ? 'Starting price' : '', start: price || null,
    hand: hand ? { iso: String(r.available_date || r.completion_year || '9999').slice(0, 10), text: hand, src: 'advertised' } : null, handfact: hand || 'To be confirmed',
    plan: split && before + after === 100 ? [{ l: 'Before handover', p: before, k: 'mid' }, { l: 'On handover', p: after, k: 'hand' }].filter(s => s.p) : [], planLine: split ? `${before} / ${after}` : '',
    amen: amenities.length ? [['Amenities', amenities]] : [], pics: pics.map(u => [u, u]),
    geo: r.latitude && r.longitude ? [Number(r.latitude), Number(r.longitude)] : null, film: webUrl(r.video_url, /\.(mp4|webm)$/i),
    files: files.map(([name, text, url]) => ({ url, name, text, size: '', thumb })),
  }
}

/** Every open off-plan project without a page of its own, and the listed ones that staff took down. */
export function publicOffPlan() {
  const names = new Map<string, Map<number, string>>()
  const label = (table: string, id: unknown) => {
    if (!names.has(table)) names.set(table, new Map(q.all<Row>(`SELECT id, name FROM ${qi(table)}`).map(r => [Number(r.id), String(r.name)])))
    return names.get(table)!.get(Number(id)) ?? ''
  }
  const rows = q.all<Row>(`SELECT * FROM properties WHERE ${OPEN} AND COALESCE(project_page_url, '') = '' ORDER BY created_at DESC, id DESC LIMIT 500`)
  const pages = new Map(q.all<Row>(`SELECT key, value FROM settings WHERE key LIKE 'launch-page:%'`).map(r => [r.key.slice(12), Number(r.value)]))
  const open = new Set(q.all<Row>(`SELECT id FROM properties WHERE ${OPEN}`).map(r => Number(r.id)))
  return { items: ourContactOnly(rows.map(r => publicProject(r, label))), off: [...pages].filter(([, id]) => !open.has(id)).map(([slug]) => slug) }
}
