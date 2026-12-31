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
import { SYSTEM_CTX, deleteRecord, getDef } from '../engine'
import { hideWebsiteListing } from '../website'
import { findLinkedWebsiteListing } from './website-sync'
import { bad, fromCents, nowIso, safeJson, toCents } from '../util'
import { SWK_CONTACT_NAME } from '../../shared/corporate-footer'
import { clientContact, ourContactOnly } from '../../shared/client-contact'
import { offPlanMessages, type OffPlanFacts } from '../../shared/offplan-message'
import { normalizeMediaList, satelliteViewUrl, type ProjectMediaItem } from '../../shared/media'
import { UAE_PROJECTS } from '../../shared/uae-catalog'
import { LAUNCH_BY_URL, LAUNCH_CHECKED, LAUNCH_PAGES, launchUrl, projectPageUrl, type LaunchPage } from '../../shared/uae-catalog/launch-pages'
import { TRENDING, trendingTitle, quarterOf } from '../../shared/uae-catalog/trending'
import { findShowcaseProfile, type FlagshipShowcaseProfile } from './showcase-profiles'

type Row = Record<string, any>
// the catalogue has this one under a longer name
const AS_IN_OS: Record<string, string> = { 'orla-infinity': 'ORLA Infinity Dorchester Collection by Omniyat' }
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

/** What a record takes over from its page; a new value here brings the new pictures and papers into a record that is linked already. */
const contentOf = (p: LaunchPage) => [p.pics, p.homes.length, p.plan.length, p.note].join('|')

/** Once for each project, and again when its page has other pictures or papers. What staff typed or uploaded stays; only empty fields and what SWK OS had filled in itself change. */
export function applyLaunchPages(): number {
  const done = new Map(q.all<Row>(`SELECT key, value FROM settings WHERE key LIKE 'launch-page:%' OR key LIKE 'launch-content:%'`).map(r => [r.key as string, String(r.value)]))
  const todo = LAUNCH_PAGES.filter(p => done.get(`launch-content:${p.slug}`) !== contentOf(p))
  if (!todo.length) return 0
  const ts = nowIso(), specs = new Map(UAE_PROJECTS.map(p => [p.slug, p])), listed = new Map(TRENDING.map(p => [p.slug, p]))
  let n = 0
  tx(() => {
    for (const p of todo) {
      const t = listed.get(p.slug), spec = specs.get(t ? t.cat ?? '' : p.slug)
      const linked = done.get(`launch-page:${p.slug}`)
      const id = linked != null ? Number(linked) : t ? Number(q.val(`SELECT value FROM settings WHERE key = ?`, `trending:${p.slug}`) || 0) : 0
      const r = linked === '0' ? undefined : q.get<Row>(id ? `SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL` : `SELECT * FROM properties WHERE (lower(title) IN (?, ?) OR notes LIKE ?) AND deleted_at IS NULL ORDER BY id LIMIT 1`, ...(id ? [id] : [p.title.toLowerCase(), String(AS_IN_OS[p.slug] ?? '').toLowerCase(), `%ShowcaseSlug: ${p.slug}.%`]))
      if (r) {
        const set: Row = { project_page_url: launchUrl(p.slug) }
        // the name on the page, unless staff gave their own; the catalogue finds its records by title, so those keep theirs
        if (t && !spec && r.title === trendingTitle(t)) { set.title = p.title; if (r.project_name === t.name) set.project_name = p.title.replace(/ by .*$/, '') }
        // The Arts District came with its own pictures, film and papers, so it only gets the link.
        if (p.slug !== 'the-arts-district-by-binghatti') {
          const cat = spec?.slug ?? /(?:^|[^e])Slug: ([a-z0-9-]+)\./.exec(String(r.notes ?? ''))?.[1], checked = p.checked ?? LAUNCH_CHECKED
          const mine = (m: ProjectMediaItem) => m.id.startsWith(`launch-${p.slug}-`) || STOCK_PHOTO.test(m.url) || m.id === `trending-${p.slug}-area` || m.id.startsWith(`sc-${p.slug}-`) || Boolean(cat && m.id.startsWith(`prj-${cat}-`))
          const now = normalizeMediaList(r.media), staff = now.filter(m => !mine(m)), page = pageMedia(p, ts)
          // the cover somebody chose stays, also when it is one of the page's pictures
          const chosen = now.find(m => m.is_cover)?.id, cover = staff.some(m => m.is_cover) ? '' : page.some(m => m.id === chosen) ? chosen : page[0]!.id
          set.media = JSON.stringify([...page.map(m => ({ ...m, is_cover: m.id === cover })), ...staff].map((m, order) => ({ ...m, order })))
          const fill = (col: string, value: unknown, guess?: unknown) => {
            const now = String(r[col] ?? '')
            if (value != null && value !== '' && (!now || /^\/(api\/catalog-kit|media\/launches)\//.test(now) || (guess != null && now === String(guess)))) set[col] = value
          }
          fill('video_url', launchUrl(p.slug, 'film.mp4'), spec?.videoUrl)
          fill('brochure_url', launchUrl(p.slug, 'brochure.pdf'), spec?.brochureUrl)
          fill('ppt_url', launchUrl(p.slug, 'presentation.pptx'), spec?.pptUrl)
          if (p.plan.length) {
            fill('payment_plan_pdf_url', launchUrl(p.slug, 'payment-plan.pdf'), spec?.paymentPlanPdfUrl)
            fill('payment_plan_summary', `${p.plan.map(([pct, words]) => `${pct}% ${words.toLowerCase()}`).join(', ')} (advertised, checked ${checked})`, spec?.paymentPlan.label)
          }
          if (p.homes[0]) fill('floor_plan_url', launchUrl(p.slug, `home-${p.homes[0][0]}.webp`))
          if (p.geo) { fill('latitude', String(p.geo[0]), spec?.lat); fill('longitude', String(p.geo[1]), spec?.lng) }
          fill('amenities', p.amenities?.join('\n'), spec?.amenities.join('\n'))
          if (p.handover && p.handover > ts.slice(0, 10) && (!r.handover_quarter || r.handover_quarter === spec?.handoverQuarter)) {
            set.handover_quarter = quarterOf(p.handover); set.completion_year = Number(p.handover.slice(0, 4)); set.available_date = p.handover
          }
          if (p.start && r.price == null) { set.price = toCents(p.start); set.notes = `${r.notes ?? ''}\nStarting price AED ${p.start.toLocaleString('en-US')}: advertised by the developer, checked ${checked}. Confirm it before you quote it.`.trim() }
          // a record that the showcase seed made has places and dates that nobody checked; what a person changed stays
          const prof = /ShowcaseSlug: /.test(String(r.notes)) ? findShowcaseProfile(p.slug) : null
          const log = prof || AS_IN_OS[p.slug] ? q.all<Row>(`SELECT action, changes FROM audit_log WHERE entity = 'properties' AND record_id = ? AND user_id IS NOT NULL`, r.id) : []
          if ((prof || AS_IN_OS[p.slug]) && !log.some(l => l.action === 'create')) {
            const typed = new Set(log.flatMap(l => Object.keys(safeJson(l.changes, {}) as Row)))
            const fix: Row = !prof ? { price: p.start && toCents(p.start), payment_plan: p.plan.map(s => s[0]).join('/') } : {
              community_id: prof.community, sub_community: prof.community, community_ref: q.val(`SELECT id FROM communities WHERE code = ? AND deleted_at IS NULL`, prof.communityCode ?? ''),
              handover_quarter: prof.handover, completion_year: Number(prof.handoverDate.slice(0, 4)), available_date: prof.handoverDate, amenities: p.amenities?.join('\n'),
              ...(p.geo ? { latitude: String(p.geo[0]), longitude: String(p.geo[1]), virtual_tour_url: satelliteViewUrl(...p.geo) } : {}), ...(p.facts.line ? { launch_status: 'Ready / Completed' } : {}),
            }
            for (const [col, v] of Object.entries(fix)) if (v != null && v !== '' && !typed.has(col)) set[col] = v
          }
        }
        const cols = Object.keys(set)
        q.run(`UPDATE properties SET ${cols.map(c => `${qi(c)} = ?`).join(', ')}, updated_at = ?, version = COALESCE(version, 1) + 1 WHERE id = ?`, ...cols.map(c => set[c]), ts, r.id)
        n++
      }
      if (linked == null) mark(`launch-page:${p.slug}`, String(r?.id ?? 0), ts)
      mark(`launch-content:${p.slug}`, contentOf(p), ts)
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

/**
 * What the Owner asked for on 31/12/2026: number and name have to match, so nothing else can go.
 * KYOMI (6077) and Izel (6080) were on that list too, but got full pages the same morning, so they stay until the Owner decides.
 */
const TAKEN_OUT: [number, RegExp][] = [[6079, /oasis/i], [6076, /^the ground\b/i], [6075, /^emaar$/i], [6074, /^azizi$/i], [5858, /^binghatti circle\b/i]]
export const OWNER_KEY = 'offplan-owner:2026_12_31'
/**
 * Once: takes those projects out, with their units and website listings, and writes the new message into the presentations.
 * They are only marked as deleted. One that a lead or deal uses cannot go, so it is withdrawn: no list, page or website shows it.
 */
export function applyOwnerOrder(): { removed: string[]; withdrawn: string[] } | null {
  if (q.val(`SELECT 1 FROM settings WHERE key = ?`, OWNER_KEY)) return null
  const ts = nowIso(), out = { removed: [] as string[], withdrawn: [] as string[] }, ctx = { ...SYSTEM_CTX, auditReason: 'Taken out by the Owner on 31/12/2026' }
  for (const [id, name] of TAKEN_OUT) {
    const r = q.get<Row>(`SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL AND is_off_plan = 1`, id)
    if (!r || !name.test(String(r.title))) continue
    const linked = findLinkedWebsiteListing('properties', id)
    for (const l of q.all<Row>(`SELECT id FROM website_listings WHERE deleted_at IS NULL AND (id = ? OR reference = ? OR lower(title) = ?)`, linked?.id ?? 0, r.property_no ?? '', String(r.title).toLowerCase())) {
      // a listing with a required field missing cannot be saved the normal way, and still has to leave the website
      try { hideWebsiteListing(Number(l.id)) } catch { q.run(`UPDATE website_listings SET published = 0, updated_at = ? WHERE id = ?`, ts, l.id) }
    }
    const drop = (entity: string, rid: number) => { try { deleteRecord(getDef(entity), rid, ctx); return true } catch { return false } }
    for (const u of q.all<Row>(`SELECT id FROM units WHERE property_id = ? AND deleted_at IS NULL`, id)) drop('units', Number(u.id))
    if (drop('properties', id)) out.removed.push(String(r.title))
    else { q.run(`UPDATE properties SET status = 'Withdrawn', active = 0, updated_at = ?, version = COALESCE(version, 1) + 1 WHERE id = ?`, ts, id); out.withdrawn.push(String(r.title)) }
  }
  // the handover that the Owner gave for this one; a date that staff typed stays
  q.run(`UPDATE properties SET handover_quarter = 'Q4 2029', completion_year = 2029, available_date = '2029-12-28', updated_at = ? WHERE project_page_url = ? AND handover_quarter = 'Q2 2030'`, ts, launchUrl('shahrukhz-residences-by-danube'))
  if (tableExists('ecosystem_assets')) for (const a of q.all<Row>(`SELECT a.id, e.record_id FROM ecosystem_assets a JOIN project_ecosystems e ON e.id = a.ecosystem_id WHERE a.kind = 'note' AND a.title = 'Message to send' AND e.entity = 'properties'`)) {
    if (offPlanPage('properties', Number(a.record_id))) q.run(`UPDATE ecosystem_assets SET prompt = ? WHERE id = ?`, offPlanShare('properties', [Number(a.record_id)])!.message, a.id)
  }
  mark(OWNER_KEY, ts, ts)
  return out
}

// ------------------------------------------------------------------ the public list that projects.swk.properties reads
const OPEN = `deleted_at IS NULL AND is_off_plan = 1 AND COALESCE(active, 1) = 1 AND COALESCE(status, '') NOT IN ('Sold', 'Rented', 'Withdrawn', 'Blocked', 'Under Maintenance', 'Archived', 'Cancelled')`
const lines = (v: unknown) => String(v ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
const amenitiesOf = (r: Row) => String(r.amenities ?? '').split(/\r?\n|,/).map(x => x.trim()).filter(Boolean).slice(0, 24)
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

type Plan = OffPlanFacts['plan']
/** "50/50 (4-Yr PHP)" and "30/20/50" as parts. The dated steps are used only when they add up to the same plan. */
function planOf(text: unknown, steps: { pct: number; phase: string }[] = []): Plan {
  const parts = (/^\s*(\d{1,3}(?:\s*\/\s*\d{1,3}){1,2})(?![\d%])/.exec(String(text ?? ''))?.[1] ?? '').split('/').map(Number)
  if (parts.length < 2 || parts.reduce((a, b) => a + b, 0) !== 100) return []
  const sum = (...k: string[]) => steps.filter(s => k.includes(s.phase)).reduce((n, s) => n + s.pct, 0)
  const [hand, after] = [sum('hand'), sum('after')], same = parts.length === 3 ? hand === parts[1] && after === parts[2] : hand + after === parts[1]
  return steps.length && same && sum('book', 'mid') === parts[0] ? steps.map(s => [s.pct, s.phase]) : parts.map((p, i) => [p, ['mid', 'hand', 'after'][i]!])
}
const HOMES = [['studio', 'Studio'], ['1', '1 BHK'], ['2', '2 BHK'], ['3+', '3 BHK & above'], ['ph', 'Penthouses'], ['villa', 'Villas & townhouses'], ['retail', 'Retail'], ['office', 'Offices']] as const
const STOCK_PHOTO = /^\/media\/(communities|illustration)\//

/** The message facts of a project that staff or a showcase profile added. Empty fields are left out, nothing is guessed. */
function recordFacts(r: Row, area: string, price: number, profile: FlagshipShowcaseProfile | null): OffPlanFacts {
  const emirate = String(r.emirate || 'Dubai'), amenities = amenitiesOf(r), plan = planOf(profile?.paymentPlan || r.payment_plan, profile?.milestones)
  const kind = /office|commercial|retail/i.test(r.property_type || '') ? 'Office' : /villa|townhouse|mansion/i.test(r.property_type || '') ? 'Villa' : 'Apartment'
  // nobody checked the home types of the old catalogue
  const mix = String(r.notes ?? '').startsWith('SWK Master UAE Catalog') ? [] : String(r.unit_mix ?? '').split(/,|&|\||\band\b/).map(s => s.trim()).filter(Boolean).slice(0, 8)
  const types = HOMES.flatMap(([k, name]) => { const u = profile?.units.filter(x => x.category === k) ?? []; return u.length ? [[name, Math.min(...u.map(x => x.priceAed || Infinity))] as [string, number]] : [] })
  const from = types.filter(t => Number.isFinite(t[1])), hand = profile?.handover || r.handover_quarter
  const has = [publicPhotos(r).some(p => !STOCK_PHOTO.test(p.url)) ? 'photos' : '', plan.length ? 'payment plan' : '',
    staticLaunchAssetExists(profile?.videoUrl) || webUrl(r.video_url, /\.(mp4|webm)$/i) ? 'film' : '', profile || webUrl(r.brochure_url) ? 'brochure' : ''].filter(Boolean)
  return {
    title: String(profile?.title || r.title), place: area.endsWith(emirate) ? area : `${area}, ${emirate}`, kind,
    homes: types.length ? types.map(t => t[0]) : mix.length ? mix : r.bedrooms == null || kind === 'Office' ? [] : [Number(r.bedrooms) ? `${r.bedrooms} BHK` : 'Studio'],
    // a price that staff typed in the record wins over the price list of the profile
    ...(from.length && price === profile?.fromPriceAed ? { from } : { start: price || null }), plan,
    ...(hand ? { hand: String(hand) } : {}), high: amenities.slice(0, 6), more: amenities.length > 6,
    see: `the full listing${has.length ? `, ${has.join(', ')}`.replace(/, ([^,]*)$/, ' & $1') : ''}`,
  }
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
      facts: recordFacts(r, area, price, profile),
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
  const amenities = amenitiesOf(r)
  return {
    slug: `os-${r.id}`, name: String(r.project_name || r.title), title: String(r.title), dev, area, kind: office ? 'Office' : villa ? 'Villa' : 'Apartment', things: office ? 'Offices' : villa ? 'Villas and townhouses' : 'Apartments',
    // a record that is still the old catalogue's has a text nobody checked
    intro: String(r.notes ?? '').startsWith('SWK Master UAE Catalog') ? '' : lines(r.description).join(' ').slice(0, 600),
    total: Number(r.total_units) || null, price, priceText: price ? `From AED ${price.toLocaleString('en-US')}` : 'Price on request', priceKind: price ? 'Starting price' : '', start: price || null,
    hand: hand ? { iso: String(r.available_date || r.completion_year || '9999').slice(0, 10), text: hand, src: 'advertised' } : null, handfact: hand || 'To be confirmed',
    plan: split && before + after === 100 ? [{ l: 'Before handover', p: before, k: 'mid' }, { l: 'On handover', p: after, k: 'hand' }].filter(s => s.p) : [], planLine: split ? `${before} / ${after}` : '',
    amen: amenities.length ? [['Amenities', amenities]] : [], pics: pics.map(u => [u, u]),
    facts: recordFacts(r, area, price, null),
    geo: r.latitude && r.longitude ? [Number(r.latitude), Number(r.longitude)] : null, film: webUrl(r.video_url, /\.(mp4|webm)$/i),
    files: files.map(([name, text, url]) => ({ url, name, text, size: '', thumb })),
  }
}

const labels = () => {
  const names = new Map<string, Map<number, string>>()
  return (table: string, id: unknown) => {
    if (!names.has(table)) names.set(table, new Map(q.all<Row>(`SELECT id, name FROM ${qi(table)}`).map(r => [Number(r.id), String(r.name)])))
    return names.get(table)!.get(Number(id)) ?? ''
  }
}

/** Every open off-plan project without a page of its own, and the listed ones that staff took down. */
export function publicOffPlan() {
  const label = labels(), rows = q.all<Row>(`SELECT * FROM properties WHERE ${OPEN} AND COALESCE(project_page_url, '') = '' ORDER BY created_at DESC, id DESC LIMIT 500`)
  const pages = new Map(q.all<Row>(`SELECT key, value FROM settings WHERE key LIKE 'launch-page:%'`).map(r => [r.key.slice(12), Number(r.value)]))
  const open = new Set(q.all<Row>(`SELECT id FROM properties WHERE ${OPEN}`).map(r => Number(r.id)))
  return { items: ourContactOnly(rows.map(r => publicProject(r, label))), off: [...pages].filter(([, id]) => !open.has(id)).map(([slug]) => slug) }
}

// ------------------------------------------------------------------ the link and the message that staff send
type Pick = { row: Row; unit?: Row }
/** The off-plan project behind a project, a unit or a website listing; null for anything else. */
function offPlanOf(entity: string, id: number): Pick | null {
  if (entity === 'units') {
    const unit = q.get<Row>(`SELECT * FROM units WHERE id = ? AND deleted_at IS NULL`, id), hit = unit && offPlanOf('properties', Number(unit.property_id))
    return hit ? { row: hit.row, unit } : null
  }
  if (entity === 'website_listings') {
    const l = q.get<Row>(`SELECT reference, payload FROM website_listings WHERE id = ? AND deleted_at IS NULL`, id), p = safeJson(l?.payload, {}) as Row
    const old = /^SWK-OP-\d{4}-(\d+)$/.exec(String(l?.reference ?? ''))
    return p.source_entity ? offPlanOf(String(p.source_entity), Number(p.source_id)) : old ? offPlanOf('properties', Number(old[1])) : null
  }
  const row = entity === 'properties' ? q.get<Row>(`SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL AND is_off_plan = 1`, id) : undefined
  return row ? { row } : null
}
/** Every open off-plan project by its name, for lists where staff typed the name. */
export const offPlanNames = () => new Map(q.all<Row>(`SELECT id, title, project_name FROM properties WHERE ${OPEN} ORDER BY id DESC`).flatMap(r => [r.project_name, r.title].filter(Boolean).map(n => [String(n).trim().toLowerCase(), Number(r.id)] as [string, number])))
const isOpen = (id: unknown) => Boolean(openOffPlan(Number(id)))
/** The address of a project's page in the name of whoever shares it. The Owner and shared logins need no name in it. */
const pageFor = (r: Row, staffName?: string | null) => { const name = clientContact(staffName).name; return projectPageUrl(r as { id: number }, name === SWK_CONTACT_NAME ? null : name) }
/** Only for an off-plan project whose page is online. */
export const offPlanPage = (entity: string, id: number, staffName?: string | null) => { const hit = offPlanOf(entity, id); return hit && isOpen(hit.row.id) ? pageFor(hit.row, staffName) : null }

function factsOf(r: Row, label: ReturnType<typeof labels>): OffPlanFacts {
  const page = LAUNCH_BY_URL.get(String(r.project_page_url ?? ''))
  if (!page) return publicProject(r, label).facts
  // a price that staff changed after the page was made is the newest one
  const price = Math.round(Number(fromCents(r.price))) || 0, known = [findShowcaseProfile(page.slug)?.fromPriceAed, page.start, page.facts.start, ...(page.facts.from ?? []).map(f => f[1])]
  return price && !known.includes(price) ? { ...page.facts, from: undefined, start: price } : page.facts
}

/**
 * What staff send for off-plan projects: always the page on projects.swk.properties, with the full message.
 * rest: the chosen records that are not off-plan. null: none of them is.
 */
export function offPlanShare(entity: string, ids: number[], staffName?: string | null, clientName?: string | null): { url: string; message: string; rest: number[] } | null {
  const byProject = new Map<number, { row: Row; units: Row[] }>(), rest: number[] = []
  for (const id of new Set(ids)) {
    const hit = offPlanOf(entity, id)
    if (!hit) { rest.push(id); continue }
    if (!isOpen(hit.row.id)) throw bad(`${hit.row.title} is marked ${hit.row.active === 0 ? 'not active' : hit.row.status}, so its page is not online. Open the project again first, or choose another one.`)
    const p = byProject.get(Number(hit.row.id)) ?? { row: hit.row, units: [] }
    if (hit.unit) p.units.push(hit.unit)
    byProject.set(Number(hit.row.id), p)
  }
  if (!byProject.size) return null
  const label = labels(), aed = (n: unknown) => { const v = Math.round(Number(fromCents(n as number))) || 0; return v ? `AED ${v.toLocaleString('en-US')}` : '' }
  const list = [...byProject.values()].map(({ row, units }) => ({
    facts: factsOf(row, label), url: pageFor(row, staffName),
    extra: units.map(u => `🔑 ${[`Unit ${u.unit_no}`, u.bedrooms == null ? '' : Number(u.bedrooms) ? `${u.bedrooms} BHK` : 'Studio', u.area_sqft ? `${Math.round(Number(u.area_sqft)).toLocaleString('en-US')} sq ft` : '', aed(u.sale_price)].filter(Boolean).join(' | ')}`),
  }))
  const message = ourContactOnly(offPlanMessages(list, clientContact(staffName)))
  return { url: list[0]!.url, message: clientName?.trim() ? `Dear ${clientName.trim()},\n\n${message}` : message, rest }
}
