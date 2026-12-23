/** Business cards and company files, the same on the website and in the app, and the public page behind a card (docs/FEATURES.md). */
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q } from '../db'
import { cardPdf, drawPoster, KIT_FILES, vcard, type CardCompany, type CardPerson, type KitFile, type PosterAspect } from '../domain/brand-kit'
import { fmtAedGuide, loadSource, posterContact, sourceImages, titleOf } from '../domain/ecosystem'
import { canBuildTeams } from '../domain/team'
import { can, getDef, getRecord, listRecords } from '../engine'
import { companyDetails, hmacWithAppSecret } from '../settings'
import { same } from './integrations'
import { idOf, need } from './helpers'
import { bad, forbidden, HttpError, notFound } from '../util'
import { isRestrictedPublicProfile } from '../../shared/zero-shabib-guard'

const LOGOS = [
  { id: 'logo', title: 'Logo, colour', use: 'On white or light paper', png: '/brand/site/swk-logo-horizontal-charcoal-4096.png', svg: '/brand/master/swk-logo-light.svg', dark: false },
  { id: 'logo-white', title: 'Logo, white', use: 'On photos and dark colours', png: '/brand/swk-logo-white.png', svg: null, dark: true },
  { id: 'emblem', title: 'Emblem only', use: 'Small spaces and profile pictures', png: '/brand/site/swk-emblem-charcoal-1024.png', svg: '/brand/master/swk-icon-light.svg', dark: false },
]
const POSTS: Record<string, { title: string; aspect: PosterAspect }> = {
  portrait: { title: 'Instagram post', aspect: '4:5' }, square: { title: 'Square post', aspect: '1:1' }, story: { title: 'Story or status', aspect: '9:16' }, wide: { title: 'Wide picture', aspect: '16:9' },
}
const LABELS = ['For sale', 'For rent', 'Off-plan', 'New listing', 'Sold', 'Rented'] as const
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export default async function (app: FastifyInstance) {
  const staff = (req: any) => {
    const u = req.user
    if (!u) throw new HttpError(401, 'Please sign in')
    if (u.party_id || u.apiKey) throw forbidden('Company staff access required')
    return u
  }
  const company = (): CardCompany => { const c = companyDetails(); return { name: c.name, address: c.address, website: c.primaryWebsite.replace(/^www\./, '') } }
  const person = (id: number): (CardPerson & { id: number }) | null => {
    const u = q.get<any>(`SELECT u.id, u.name, u.email, u.phone, u.designation, e.phone AS emp_phone, e.designation AS emp_title FROM users u LEFT JOIN employees e ON e.user_id = u.id AND e.deleted_at IS NULL WHERE u.id = ? AND u.active = 1 AND u.deleted_at IS NULL AND u.party_id IS NULL ORDER BY e.id LIMIT 1`, id)
    return u ? { id: Number(u.id), name: String(u.name || u.email), title: String(u.emp_title || u.designation || 'Property advisor'), phone: String(u.emp_phone || u.phone || companyDetails().phone), email: String(u.email) } : null
  }
  /** Everybody draws their own card; the Owner, Admin and HR also those of the staff. */
  const whose = (req: any) => {
    const me = staff(req), id = req.query?.user ? idOf(req.query.user) : Number(me.id)
    if (id !== Number(me.id) && !canBuildTeams(me)) throw forbidden('You can open only your own card.')
    const p = person(id)
    if (!p) throw notFound('Person not found')
    return p
  }
  const sign = (id: number) => hmacWithAppSecret(`card:${id}`).slice(0, 20)
  const cardPath = (p: CardPerson & { id: number }) => (isRestrictedPublicProfile({ email: p.email, name: p.name }) ? null : `/c/${p.id}-${sign(p.id)}`)
  const canList = (u: any) => can(u, 'properties', 'view')

  app.get('/api/v1/brand-kit', async req => {
    const me = staff(req), p = whose(req), suffix = p.id === Number(me.id) ? '' : `?user=${p.id}`
    const f = (id: KitFile) => ({ id, title: KIT_FILES[id].title, use: KIT_FILES[id].use, width: KIT_FILES[id].w, height: KIT_FILES[id].h, url: `/api/v1/brand-kit/files/${id}.png${suffix}` })
    return {
      person: p, company: company(), publicPath: cardPath(p), print: `/api/v1/brand-kit/files/card.pdf${suffix}`,
      cards: (['card-front', 'card-back', 'card-phone'] as KitFile[]).map(f), profile: (['signature', 'banner', 'meeting'] as KitFile[]).map(f), logos: LOGOS,
      posts: canList(me) ? { sizes: Object.entries(POSTS).map(([id, s]) => ({ id, ...s })), labels: LABELS } : null,
      people: canBuildTeams(me) ? q.all<any>(`SELECT id, name, email FROM users WHERE active = 1 AND deleted_at IS NULL AND party_id IS NULL ORDER BY name`).map(u => ({ id: Number(u.id), name: String(u.name || u.email) })) : [],
    }
  })

  const drawLimit = { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }
  app.get('/api/v1/brand-kit/files/:file', drawLimit, async (req, reply) => {
    const p = whose(req), name = String((req.params as any).file)
    if (name === 'card.pdf') return reply.type('application/pdf').header('content-disposition', 'inline; filename="business-card.pdf"').header('cache-control', 'private, max-age=60').send(await cardPdf(p, company()))
    const id = name.replace(/\.png$/, '') as KitFile
    if (!name.endsWith('.png') || !Object.hasOwn(KIT_FILES, id)) throw notFound('File not found')
    return reply.type('image/png').header('cache-control', 'private, max-age=60').send(await KIT_FILES[id].draw(p, company()))
  })

  app.get('/api/v1/brand-kit/properties', async req => {
    staff(req); need(req, 'properties', 'view')
    const { q: text } = z.object({ q: z.string().trim().max(80).default('') }).parse(req.query)
    return { rows: listRecords(getDef('properties'), { q: text || undefined, pageSize: 20 }, req.ctx).rows.map((r: any) => ({ id: Number(r.id), title: titleOf('properties', r), place: String(r._labels?.community_ref || r.community || '') })) }
  })
  app.get('/api/v1/brand-kit/post', drawLimit, async (req, reply) => {
    const me = staff(req); need(req, 'properties', 'view')
    const b = z.object({ property: z.coerce.number().int().positive(), size: z.string().default('portrait'), label: z.enum(LABELS).default('New listing') }).parse(req.query)
    if (!Object.hasOwn(POSTS, b.size)) throw bad('Choose a size.')
    const rec: any = getRecord(getDef('properties'), b.property, req.ctx, { children: false }), src: any = loadSource('properties', b.property) ?? rec, me1 = person(Number(me.id))!
    const [hero] = await sourceImages('properties', src, undefined, 1)
    const png = await drawPoster({
      title: titleOf('properties', src), community: String(src._labels?.community_ref || src.community || 'Dubai'), developer: String(src._labels?.developer_ref || src.developer || ''), kind: b.label,
      priceLabel: b.label === 'Sold' || b.label === 'Rented' ? '' : fmtAedGuide(src.starting_price || src.price), paymentPlan: String(src.payment_plan_summary || '').trim(), handover: String(src.handover_quarter || src.handover || '').trim(),
      specs: [src.bedrooms ? `${src.bedrooms} BR` : '', src.area_sqft ? `${Math.round(Number(src.area_sqft)).toLocaleString('en-US')} sq ft` : ''].filter(Boolean).join(', '),
      aspectRatio: POSTS[b.size].aspect, heroImageBuffer: hero?.buf ?? null, contact: isRestrictedPublicProfile({ email: me1.email, name: me1.name }) ? undefined : { name: me1.name, phone: me1.phone },
    }, posterContact())
    return reply.type('image/png').header('cache-control', 'private, max-age=60').send(png)
  })

  // ================================================================ the page a client opens from a card
  const limit = { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }
  const open = (token: string) => {
    const m = /^(\d{1,9})-([0-9a-f]{20})$/.exec(token), p = m && same(sign(Number(m[1])), m[2]) ? person(Number(m[1])) : null
    return p && cardPath(p) ? p : null
  }
  app.get('/c/:token', limit, async (req, reply) => {
    const token = String((req.params as any).token), p = open(token), c = company()
    reply.type('text/html; charset=utf-8').header('x-robots-tag', 'noindex')
    if (!p) return reply.status(404).send(page('Card not found', '<main><h1>This card is not available</h1><p>Call the office: <a href="tel:' + esc(companyDetails().phone.replace(/[^\d+]/g, '')) + '">' + esc(companyDetails().phone) + '</a></p></main>'))
    const tel = p.phone.replace(/[^\d+]/g, ''), wa = tel.replace(/\D/g, '')
    return reply.send(page(`${p.name}, ${c.name}`, `<header><img src="/brand/swk-logo-white.png" alt="${esc(c.name)}" width="190"><h1>${esc(p.name)}</h1><p>${esc(p.title)}</p></header>
<main><a class="cta" href="/c/${esc(token)}/contact.vcf">Save my number</a><div class="two"><a href="tel:${esc(tel)}">Call</a><a href="https://wa.me/${esc(wa)}">WhatsApp</a></div>
<dl><dt>Phone</dt><dd><a href="tel:${esc(tel)}">${esc(p.phone)}</a></dd><dt>Email</dt><dd><a href="mailto:${esc(p.email)}">${esc(p.email)}</a></dd><dt>Website</dt><dd><a href="https://${esc(c.website)}">${esc(c.website)}</a></dd><dt>Office</dt><dd>${esc(c.address)}</dd></dl>
<footer>${esc(c.name)}. RERA ORN ${esc(companyDetails().orn)}. Trade licence ${esc(companyDetails().tradeLicense)}.</footer></main>`))
  })
  app.get('/c/:token/contact.vcf', limit, async (req, reply) => {
    const p = open(String((req.params as any).token))
    if (!p) throw notFound('Card not found')
    return reply.type('text/vcard; charset=utf-8').header('content-disposition', 'attachment; filename="contact.vcf"').send(vcard(p, company()))
  })
}

const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#103D43"><title>${esc(title)}</title><style>
@font-face{font-family:Serif;src:url(/fonts/marcellus.woff2)}@font-face{font-family:Sans;src:url(/fonts/manrope-var.woff2);font-weight:400 700}
*{box-sizing:border-box}body{margin:0;background:#EDF3F3;color:#10292D;font:500 17px/1.5 Sans,system-ui,sans-serif}header{background:#103D43;color:#fff;padding:40px 28px 84px}header,main{max-width:520px;margin:0 auto}h1{font:400 38px/1.15 Serif,serif;margin:44px 0 6px}header p{margin:0;color:#BFD6D8}
main{background:#fff;border-radius:28px;margin-top:-44px;padding:28px;position:relative;box-shadow:0 20px 50px -30px #103D4366}a{color:#103D43}.cta,.two a{display:block;text-align:center;border-radius:16px;padding:15px;font-weight:700;text-decoration:none}.cta{background:#103D43;color:#fff}.two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0 24px}.two a{background:#EDF3F3}
dl{margin:0;display:grid;grid-template-columns:84px 1fr;row-gap:14px}dt{color:#5A7175}dd{margin:0;overflow-wrap:anywhere}dd a{text-decoration:none;font-weight:600}footer{margin-top:28px;color:#5A7175;font-size:14px}@media(min-width:560px){header{border-radius:28px 28px 0 0;margin-top:40px}main{margin-bottom:40px}}</style></head><body>${body}</body></html>`
