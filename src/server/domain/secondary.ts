/**
 * Secondary (resale) homes: what the whole team and projects.swk.properties may see of them.
 * The record itself holds the owner's name and number, the lowest price and the title deed, and only the advisor,
 * his Manager, the Owner and Admin open it. Everything that leaves it for anybody else is built here, field by field.
 */
import { q } from '../db'
import { bad, fromCents } from '../util'
import type { Hooks } from '../hooks'
import { recordScopeSql } from './deal-scope'
import { labelsFor } from '../engine'
import { SWK_CONTACT_NAME } from '../../shared/corporate-footer'
import { clientContact, ourContactOnly } from '../../shared/client-contact'
import { showDates } from '../../shared/dates'
import { offPlanMessages, type OffPlanFacts } from '../../shared/offplan-message'
import { normalizeMediaList, type ProjectMediaItem } from '../../shared/media'
import { secondaryPageUrl } from '../../shared/uae-catalog/launch-pages'

type Row = Record<string, any>
type User = Parameters<typeof recordScopeSql>[0]
const ENTITY = 'secondary_listings'
const SQFT = 10.7639
const yes = (v: unknown) => /^(yes|signed)$/i.test(String(v ?? '').trim())
const text = (v: unknown) => String(v ?? '').trim()
const n = (v: unknown) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })
const aed = (cents: unknown) => Math.round(Number(fromCents(cents as number))) || 0

export const secondaryHooks: Hooks = {
  beforeSave({ rec, old }) {
    const changed = (f: string) => !old || rec[f] !== old[f]
    const round = (v: number) => Math.round(v * 100) / 100
    if (rec.area_sqft && (!rec.area_sqm || (changed('area_sqft') && !changed('area_sqm')))) rec.area_sqm = round(rec.area_sqft / SQFT)
    else if (rec.area_sqm && (!rec.area_sqft || (changed('area_sqm') && !changed('area_sqft')))) rec.area_sqft = round(rec.area_sqm * SQFT)
    // a new advisor brings his own number
    if (rec.advisor_id && (!rec.advisor_phone || (old && changed('advisor_id') && !changed('advisor_phone')))) rec.advisor_phone = q.val(`SELECT phone FROM users WHERE id = ?`, rec.advisor_id) || null
  },
}

/** Why a home is not on projects.swk.properties; null when it is. */
function offlineReason(r: Row): string | null {
  if (!/^(available|under offer)$/i.test(text(r.status))) return `The status is ${text(r.status) || 'empty'}`
  if (!yes(r.on_site)) return 'Show on projects.swk.properties is not set to Yes'
  if (!yes(r.form_a)) return 'The owner has not signed Form A yet'
  return null
}
/** Leaves only pictures, films and floor plans in the gallery, and of the stored files only the ones that were added as such and are still attached to this very home: never a title deed. */
function withGallery(list: Row[]): Row[] {
  const one = list.length === 1 ? Number(list[0]!.id) : null
  const live = new Set(q.all<Row>(`SELECT id, link_id FROM attachments WHERE link_entity = '${ENTITY}' AND category IN ('Project Photo', 'Project Video', 'Floor Plan') AND deleted_at IS NULL${one ? ' AND link_id = ?' : ''}`, ...(one ? [one] : [])).map(a => `${a.link_id}:${a.id}`))
  for (const r of list) r.media = normalizeMediaList(r.media).filter(m => {
    const file = /^\/api\/files\/(\d+)\b/.exec(m.url)?.[1] ?? m.attachment_id
    return ['photo', 'video', 'floorplan'].includes(m.kind) && (!file || live.has(`${r.id}:${file}`))
  })
  return list
}
export const secondaryRow = (id: number): Row | undefined => withGallery(q.all<Row>(`SELECT * FROM ${ENTITY} WHERE id = ? AND deleted_at IS NULL`, id))[0]
export const openSecondary = (id: number) => { const r = secondaryRow(id); return r && !offlineReason(r) ? r : undefined }

/** The gallery. Papers such as the title deed are attachments of the record and never in it. */
export const gallery = (r: Row) => r.media as ProjectMediaItem[]
const byKind = (r: Row, kind: ProjectMediaItem['kind']) => gallery(r).filter(m => m.kind === kind)
export const secondaryPhotos = (r: Row) => byKind(r, 'photo').sort((a, b) => Number(!!b.is_cover) - Number(!!a.is_cover) || a.order - b.order).slice(0, 20)
export const secondaryPlans = (r: Row) => byKind(r, 'floorplan').slice(0, 6)
export const secondaryVideo = (r: Row) => byKind(r, 'video').find(m => m.attachment_id)
export const isPdf = (m: ProjectMediaItem) => m.mime === 'application/pdf' || /\.pdf($|\?)/i.test(m.url)
/** The stored file of a gallery item, only when it belongs to this home. */
export const galleryFile = (r: Row, m?: ProjectMediaItem) => (m?.attachment_id ? q.get<Row>(`SELECT * FROM attachments WHERE id = ? AND link_entity = '${ENTITY}' AND link_id = ? AND deleted_at IS NULL`, m.attachment_id, r.id) : undefined)

/** Only what a client may see: no people, no unit number, no address, no floor, no other price than the asking price. */
function publicHome(r: Row) {
  const beds = text(r.bedrooms), type = text(r.unit_type), offPlan = /off-?\s?plan/i.test(text(r.sale_type))
  const what = [beds, type || (beds ? 'home' : 'Property')].filter(Boolean).join(' ')
  const project = text(r.project_name), area = text(r.community) || 'Dubai', price = aed(r.asking_price)
  const size = r.area_sqft ? `${n(r.area_sqft)} sq ft` : ''
  const has = (v: unknown) => text(v) && !/^none$/i.test(text(v)) ? text(v) : ''
  const facts = ([
    ['Resale', text(r.sale_type)], ['Type', what], ['Use', text(r.usage)], ['Developer', text(r.developer_name)], ['Building', text(r.building_name)], ['Community', text(r.community)],
    ['Size', size && r.area_sqm ? `${size} (${n(r.area_sqm)} sq m)` : size], ['Bathrooms', text(r.bathrooms)], ['Balconies', text(r.balconies)], ['Extra rooms', [has(r.maid_study), has(r.store_laundry)].filter(Boolean).join(', ')],
    ['Parking', text(r.parking)], ['Position', text(r.row_position)], ['View', text(r.view)], [offPlan ? 'Handover' : 'Completed', showDates(text(r.completion))],
    ['Service charge', aed(r.service_charge) ? `AED ${n(aed(r.service_charge))} a year` : ''],
    ['Rented', text(r.rented) && !yes(r.rented) ? text(r.rented) : yes(r.rented) ? `Yes${r.rent_expiry ? `, until ${showDates(text(r.rent_expiry))}` : ''}` : ''],
    ['Trakheesi permit', text(r.permit_no)],
  ] as [string, string][]).filter(f => f[1])
  const photos = secondaryPhotos(r), plans = secondaryPlans(r), video = secondaryVideo(r)
  const link = byKind(r, 'video').find(m => /^https:\/\//i.test(m.url))?.url ?? null
  const see = [photos.length ? 'photos' : '', plans.length ? 'floor plan' : '', video || link ? 'video' : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' & $1')
  const message: OffPlanFacts = {
    resale: true, title: project, place: /dubai$/i.test(area) ? area : `${area}, Dubai`, kind: /commercial|retail/i.test(text(r.usage)) ? 'Office' : /villa|townhouse/i.test(type) ? 'Villa' : 'Apartment',
    line: `${text(r.sale_type) || 'Resale'}: ${what} in ${/dubai$/i.test(area) ? area : `${area}, Dubai`}`,
    homes: [beds, size, r.bathrooms ? `${text(r.bathrooms)} bathrooms`.replace(/^1 bathrooms$/, '1 bathroom') : ''].filter(Boolean), start: price || null, plan: [],
    ...(offPlan && text(r.completion) ? { hand: showDates(text(r.completion)) } : {}),
    high: [text(r.view) ? `${text(r.view)} view`.replace(/ view view$/i, ' view') : '', has(r.maid_study), has(r.store_laundry), r.parking ? `${text(r.parking)} parking` : ''].filter(Boolean),
    see: `the full details${see ? `, ${see}` : ''}`.replace(/^the full details, ([^,&]*)$/, 'the full details & $1'), end: 'Ask us today to book a viewing!',
  }
  return ourContactOnly({
    slug: `sec-${r.id}`, title: `${what} in ${project}`, name: project, area, dev: text(r.developer_name), sale: text(r.sale_type), beds, type, usage: text(r.usage), size, sqft: Number(r.area_sqft) || null,
    // these addresses are on projects.swk.properties; its worker gets the files from /api/public/secondary
    price, priceText: price ? `AED ${n(price)}` : 'Price on request', facts, message,
    pics: photos.map((_, i) => `/live/sec/${r.id}/${i}`),
    plans: plans.map((m, i) => ({ url: `/live/sec/${r.id}/plan/${i}`, pdf: isPdf(m) })),
    film: video ? `/live/sec/${r.id}/video` : null, watch: link,
  })
}
export type SecondaryHome = ReturnType<typeof publicHome>

// shortcut: the newest 1000 homes, page the list when the stock grows past that
const rows = () => withGallery(q.all<Row>(`SELECT * FROM ${ENTITY} WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 1000`))
/** The list that projects.swk.properties reads. */
export const publicSecondary = () => ({ items: rows().filter(r => !offlineReason(r)).map(publicHome) })

/** The stock for the whole team. mine: this person may open the record with the owner's contact and the papers. */
export function staffSecondary(user: User) {
  const scope = recordScopeSql(user, ENTITY)
  const mine = scope ? new Set(q.all<Row>(`SELECT id FROM ${ENTITY} WHERE deleted_at IS NULL AND ${scope}`).map(r => Number(r.id))) : null
  const all = rows(), names = labelsFor('users', all.map(r => Number(r.advisor_id)))
  return { items: all.map(r => ({
    ...publicHome(r), id: Number(r.id), no: text(r.listing_no), status: text(r.status), floor: text(r.floor), advisor: names.get(Number(r.advisor_id)) ?? '', advisorPhone: text(r.advisor_phone),
    offline: offlineReason(r), mine: !mine || mine.has(Number(r.id)),
    media: gallery(r).map((m, i) => ({ kind: m.kind, cover: !!m.is_cover, pdf: isPdf(m), url: m.attachment_id ? `/api/secondary/${r.id}/file/${i}` : m.url })),
  })) }
}

/** The link and the message that staff send: always the page on projects.swk.properties, in the name of whoever shares. */
export function secondaryShare(ids: number[], staffName?: string | null, clientName?: string | null): { url: string; message: string; rest: number[] } {
  const who = clientContact(staffName), by = who.name === SWK_CONTACT_NAME ? null : who.name
  const list = [...new Set(ids)].map(id => {
    const r = secondaryRow(id)
    if (!r) throw bad('This home is no longer in SWK OS.')
    const why = offlineReason(r)
    if (why) throw bad(`${text(r.project_name)} is not online, so there is no page to send. ${why}.`)
    return { facts: publicHome(r).message, url: secondaryPageUrl(r.id, by) }
  })
  const message = ourContactOnly(offPlanMessages(list, who))
  return { url: list[0]!.url, message: clientName?.trim() ? `Dear ${clientName.trim()},\n\n${message}` : message, rest: [] }
}
