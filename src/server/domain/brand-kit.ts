/**
 * The company's digital look in one place: business cards, email signature, profile cover, meeting background and
 * listing posts. One style for all of them: white paper, sky blue, the logo untouched with free space around it,
 * and the emblem cropped large as a quiet tone-on-tone pattern. Pictures are drawn on the server, so the website
 * and the phone app show exactly the same files.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createCanvas, GlobalFonts, loadImage, PDFDocument as DrawnPdf, type Image, type SKRSContext2D } from '@napi-rs/canvas'
import { PDFDocument } from 'pdf-lib'
import QRCode from 'qrcode'
import { SWK_RERA_ORN, SWK_TRADE_LICENSE } from '../../shared/corporate-footer'

const SKY = '#BFE4F9', DEEP = '#0A74B0', INK = '#0E2738', MUTED = '#52697A', MIST = '#EDF7FD', LINE = '#C9DEEA'

const file = (rel: string) => ['public', 'dist/web'].map(b => path.resolve(b, rel)).find(p => fs.existsSync(p)) ?? null
const cache = new Map<string, Promise<Image | null>>()
export function brandImage(rel: string): Promise<Image | null> {
  if (!cache.has(rel)) {
    const p = file(rel)
    cache.set(rel, p ? loadImage(fs.readFileSync(p)).catch(() => null) : Promise.resolve(null))
  }
  return cache.get(rel)!
}
let fontsReady = false
function fonts() {
  if (fontsReady) return
  fontsReady = true
  for (const [rel, name] of [['fonts/marcellus.woff2', 'SWK Serif'], ['fonts/manrope-var.woff2', 'SWK Sans'], ['fonts/plex-sans-arabic-600.woff2', 'SWK Arabic']]) { const p = file(rel); if (p) GlobalFonts.registerFromPath(p, name) }
}
const serif = (px: number) => `400 ${px}px "SWK Serif", "SWK Arabic", "DejaVu Serif", serif`
const sans = (px: number, w = 500) => `${w} ${px}px "SWK Sans", "SWK Arabic", "DejaVu Sans", sans-serif`

function sheet(w: number, h: number, bg: string) {
  fonts()
  const canvas = createCanvas(w, h), ctx = canvas.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  ctx.textBaseline = 'alphabetic'
  return { canvas, ctx }
}
function box(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number | number[], fill: string) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill()
}
function cover(ctx: SKRSContext2D, img: Image, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); ctx.restore()
}
/** Draws one line of text and makes it smaller when it would not fit. */
function line(ctx: SKRSContext2D, text: string, x: number, y: number, max: number, px: number, font: (px: number) => string, color: string) {
  let size = px
  ctx.font = font(size)
  while (ctx.measureText(text).width > max && size > px * 0.5) ctx.font = font(--size)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
  return size
}
function wrap(ctx: SKRSContext2D, text: string, max: number, lines: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (cur && ctx.measureText(`${cur} ${w}`).width > max) { out.push(cur); cur = w } else cur = cur ? `${cur} ${w}` : w
  }
  if (cur) out.push(cur)
  if (out.length > lines) { out.length = lines; out[lines - 1] = `${out[lines - 1].replace(/[\s.,;:–-]+$/, '')}…` }
  return out
}
/** The logo keeps its own proportions; returns the height used. */
async function logo(ctx: SKRSContext2D, kind: 'colour' | 'white', x: number, y: number, w: number) {
  const img = await brandImage(kind === 'white' ? 'brand/swk-logo-white.png' : 'brand/swk-full-logo-light.png')
  if (!img) return 0
  const h = (w * img.height) / img.width
  ctx.drawImage(img, x, y, w, h)
  return h
}
/** The emblem, cropped and very quiet, behind everything else. */
async function pattern(ctx: SKRSContext2D, kind: 'white' | 'navy', x: number, y: number, h: number, alpha: number) {
  const img = await brandImage(`brand/mono/swk-icon-mono-${kind}.svg`)
  if (!img) return
  ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(img, x, y, (h * img.width) / img.height, h); ctx.restore()
}

export interface CardPerson { name: string; title: string; phone: string; email: string }
export interface CardCompany { name: string; address: string; website: string }

export function vcard(p: CardPerson, c: CardCompany): string {
  const esc = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, ' ')
  const parts = p.name.trim().split(/\s+/), last = parts.length > 1 ? parts.pop()! : ''
  return ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(last)};${esc(parts.join(' '))};;;`, `FN:${esc(p.name)}`, `ORG:${esc(c.name)}`, `TITLE:${esc(p.title)}`, `TEL;TYPE=CELL,VOICE:${p.phone.replace(/[^\d+]/g, '')}`, `EMAIL;TYPE=WORK:${p.email}`, `URL:https://${c.website.replace(/^https?:\/\//, '')}`, `ADR;TYPE=WORK:;;${esc(c.address)};;;;`, 'END:VCARD'].join('\r\n')
}
async function qr(ctx: SKRSContext2D, text: string, x: number, y: number, size: number) {
  const img = await loadImage(await QRCode.toBuffer(text, { width: size * 2, margin: 0, errorCorrectionLevel: 'M', color: { dark: INK, light: '#FFFFFF' } }))
  ctx.imageSmoothingEnabled = false; ctx.drawImage(img, x, y, size, size); ctx.imageSmoothingEnabled = true
}
const licence = `RERA ORN ${SWK_RERA_ORN}    Trade licence ${SWK_TRADE_LICENSE}`

/** 85 × 55 mm at 600 dots per inch. */
const CARD_W = 2008, CARD_H = 1299
async function cardFront(p: CardPerson, c: CardCompany) {
  const { canvas, ctx } = sheet(CARD_W, CARD_H, '#FFFFFF')
  const band = 452
  ctx.fillStyle = SKY
  ctx.fillRect(CARD_W - band, 0, band, CARD_H)
  ctx.save(); ctx.beginPath(); ctx.rect(CARD_W - band, 0, band, CARD_H); ctx.clip()
  await pattern(ctx, 'white', CARD_W - band - 60, -90, 1900, 0.13)
  ctx.restore()
  const x = 132, max = CARD_W - band - x - 96
  await logo(ctx, 'colour', x, 118, 560)
  line(ctx, p.name, x, 706, max, 118, serif, INK)
  line(ctx, p.title, x, 784, max, 50, s => sans(s, 500), MUTED)
  let y = 936
  for (const t of [p.phone, p.email, c.website]) { line(ctx, t, x, y, max, 46, s => sans(s, 600), INK); y += 68 }
  line(ctx, c.address, x, 1180, max, 36, s => sans(s, 500), MUTED)
  return canvas.toBuffer('image/png')
}
async function cardBack(p: CardPerson, c: CardCompany) {
  const { canvas, ctx } = sheet(CARD_W, CARD_H, SKY)
  await pattern(ctx, 'white', -260, -330, 2300, 0.07)
  const size = 420, qx = CARD_W - 132 - size - 48, qy = (CARD_H - size - 48) / 2 - 40
  await logo(ctx, 'colour', 132, (CARD_H - 350) / 2 - 20, 760)
  box(ctx, qx - 48, qy - 48, size + 96, size + 96, 36, '#FFFFFF')
  await qr(ctx, vcard(p, c), qx, qy, size)
  ctx.textAlign = 'center'
  line(ctx, 'Scan to save my number', qx + size / 2, qy + size + 128, size + 160, 40, s => sans(s, 500), INK)
  ctx.textAlign = 'left'
  line(ctx, licence, 132, CARD_H - 112, 1000, 34, s => sans(s, 500), INK)
  return canvas.toBuffer('image/png')
}
/** A tall card to send on WhatsApp or show on the phone. */
async function cardPhone(p: CardPerson, c: CardCompany) {
  const W = 1080, H = 1920, { canvas, ctx } = sheet(W, H, SKY)
  await pattern(ctx, 'white', 420, -180, 1240, 0.1)
  await logo(ctx, 'colour', 88, 150, 470)
  line(ctx, p.name, 88, 590, W - 176, 92, serif, INK)
  line(ctx, p.title, 88, 656, W - 176, 38, s => sans(s, 500), INK)
  box(ctx, 0, 760, W, H - 760, [72, 72, 0, 0], '#FFFFFF')
  const rows: [string, string][] = [['Phone', p.phone], ['Email', p.email], ['Website', c.website], ['Office', c.address]]
  let y = 880
  for (const [k, v] of rows) {
    ctx.font = sans(30, 500); ctx.fillStyle = MUTED; ctx.fillText(k, 88, y)
    ctx.font = sans(36, 600); ctx.fillStyle = INK
    for (const t of wrap(ctx, v, W - 270 - 88, 2)) { line(ctx, t, 270, y, W - 270 - 88, 36, s => sans(s, 600), INK); y += 46 }
    ctx.fillStyle = LINE; ctx.fillRect(88, y - 12, W - 176, 1.5)
    y += 50
  }
  const size = 380, qx = 88, qy = 1340
  box(ctx, qx, qy, size + 64, size + 64, 40, MIST)
  box(ctx, qx + 16, qy + 16, size + 32, size + 32, 28, '#FFFFFF')
  await qr(ctx, vcard(p, c), qx + 32, qy + 32, size)
  ctx.fillStyle = INK; ctx.font = serif(52)
  ;['Scan to save', 'my number'].forEach((t, i) => ctx.fillText(t, 590, qy + 190 + i * 62))
  line(ctx, 'Point your phone camera at it', 590, qy + 310, W - 590 - 60, 28, s => sans(s, 500), MUTED)
  line(ctx, licence, 88, H - 74, W - 176, 26, s => sans(s, 500), MUTED)
  return canvas.toBuffer('image/png')
}
async function signature(p: CardPerson, c: CardCompany) {
  const W = 1400, H = 400, { canvas, ctx } = sheet(W, H, '#FFFFFF')
  await logo(ctx, 'colour', 40, 118, 360)
  ctx.fillStyle = LINE; ctx.fillRect(452, 60, 2, H - 120)
  const x = 506, max = W - x - 40
  line(ctx, p.name, x, 112, max, 54, serif, INK)
  line(ctx, p.title, x, 156, max, 28, s => sans(s, 500), MUTED)
  line(ctx, `${p.phone}    ${p.email}`, x, 230, max, 28, s => sans(s, 600), INK)
  line(ctx, c.website, x, 272, max, 28, s => sans(s, 600), DEEP)
  line(ctx, `${c.address}    RERA ORN ${SWK_RERA_ORN}`, x, 330, max, 23, s => sans(s, 500), MUTED)
  return canvas.toBuffer('image/png')
}
/** LinkedIn cover. The profile photo covers the lower left, so everything sits to the right. */
async function coverBanner(c: CardCompany) {
  const W = 1584, H = 396, { canvas, ctx } = sheet(W * 2, H * 2, SKY)
  ctx.scale(2, 2)
  await pattern(ctx, 'white', 60, -210, 900, 0.08)
  await logo(ctx, 'colour', 1064, 70, 400)
  ctx.textAlign = 'right'
  line(ctx, 'Property sales, leasing and off-plan in Dubai', 1464, 300, 620, 24, s => sans(s, 500), INK)
  line(ctx, `${c.website}    RERA ORN ${SWK_RERA_ORN}`, 1464, 336, 620, 18, s => sans(s, 500), INK)
  return canvas.toBuffer('image/png')
}
/** Behind you in a video call: the middle stays empty. */
async function meeting() {
  const W = 1920, H = 1080, { canvas, ctx } = sheet(W, H, MIST)
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#FAFDFF'); g.addColorStop(1, '#D3EBF9')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  await pattern(ctx, 'navy', -170, -120, 1560, 0.045)
  await logo(ctx, 'colour', W - 380 - 90, 84, 380)
  return canvas.toBuffer('image/png')
}

export const KIT_FILES = {
  'card-front': { title: 'Business card, front', use: '85 × 55 mm, ready to print', draw: cardFront, w: CARD_W, h: CARD_H },
  'card-back': { title: 'Business card, back', use: 'People scan it to save your number', draw: cardBack, w: CARD_W, h: CARD_H },
  'card-phone': { title: 'Card for WhatsApp', use: 'Send it to a client or show it on your phone', draw: cardPhone, w: 1080, h: 1920 },
  signature: { title: 'Email signature', use: 'Put it at the end of your emails', draw: signature, w: 1400, h: 400 },
  banner: { title: 'LinkedIn cover', use: 'The wide picture on top of your profile', draw: (_p: CardPerson, c: CardCompany) => coverBanner(c), w: 3168, h: 792 },
  meeting: { title: 'Meeting background', use: 'Behind you in Zoom, Meet and Teams calls', draw: () => meeting(), w: 1920, h: 1080 },
} as const
export type KitFile = keyof typeof KIT_FILES

/** Both sides at real size, one per page, for the printing company. */
export async function cardPdf(p: CardPerson, c: CardCompany): Promise<Buffer> {
  const pdf = await PDFDocument.create(), mm = 72 / 25.4
  pdf.setTitle(`Business card ${p.name}`)
  for (const side of [await cardFront(p, c), await cardBack(p, c)]) {
    const page = pdf.addPage([85 * mm, 55 * mm])
    page.drawImage(await pdf.embedPng(side), { x: 0, y: 0, width: 85 * mm, height: 55 * mm })
  }
  return Buffer.from(await pdf.save())
}

// ---------------------------------------------------------------- listing posts
export type PosterAspect = '1:1' | '4:5' | '9:16' | '16:9'
export interface PosterOptions {
  title: string
  subtitle?: string
  community?: string
  developer?: string
  kind?: string
  priceLabel?: string
  paymentPlan?: string
  handover?: string
  specs?: string
  tagline?: string
  aspectRatio?: PosterAspect
  heroImageBuffer?: Buffer | null
  contact?: { name: string; phone: string }
  /** Used in place of price, payment plan, handover and size. */
  facts?: [string, string][]
  /** Small print above the contact bar, for example where the prices come from. */
  note?: string
  /** Small print on the photo when it does not show the project itself. */
  photoNote?: string
  /** A JPEG is about a tenth of the PNG; posters kept on the server use it. */
  jpeg?: boolean
}
const SIZES: Record<PosterAspect, [number, number]> = { '1:1': [1080, 1080], '4:5': [1080, 1350], '9:16': [1080, 1920], '16:9': [1920, 1080] }

/** Photo above, white panel below: logo on a white tab at the top corner, then name, place, price and facts. */
export async function drawPoster(o: PosterOptions, contactDefault: { phone: string; website: string }): Promise<Buffer> {
  const aspect: PosterAspect = o.aspectRatio && SIZES[o.aspectRatio] ? o.aspectRatio : '4:5'
  const [W, H] = SIZES[aspect], { canvas, ctx } = sheet(W, H, '#FFFFFF')
  const wide = aspect === '16:9'
  // wide: photo left, panel right. Others: photo on top.
  const photo = wide ? { x: 0, y: 0, w: 1180, h: H } : { x: 0, y: 0, w: W, h: Math.round(H * (aspect === '9:16' ? 0.6 : aspect === '4:5' ? (o.note ? 0.51 : 0.56) : 0.5)) }
  const hero = (o.heroImageBuffer ? await loadImage(o.heroImageBuffer).catch(() => null) : null) ?? await brandImage('brand/hq/dubai-skyline-twilight.webp')
  if (hero) cover(ctx, hero, photo.x, photo.y, photo.w, photo.h)
  else { ctx.fillStyle = SKY; ctx.fillRect(photo.x, photo.y, photo.w, photo.h) }

  const pad = 72, x = wide ? photo.w + pad : pad, right = W - pad, max = right - x
  // the logo on its own white tab, flush with the edge, clear space on every side; a story keeps the top free for the app's own bar
  const tabY = aspect === '9:16' ? 220 : 0
  if (!wide) { box(ctx, 0, tabY, 420, 190, tabY ? [0, 36, 36, 0] : [0, 0, 36, 0], '#FFFFFF'); await logo(ctx, 'colour', pad, tabY + 32, 276) }
  else await logo(ctx, 'colour', x, 84, 330)

  if (o.photoNote) {
    ctx.font = sans(20, 500)
    const w = ctx.measureText(o.photoNote).width + 32
    box(ctx, 0, photo.h - 40, w, 40, [0, 14, 0, 0], 'rgba(255,255,255,0.86)')
    ctx.fillStyle = INK; ctx.fillText(o.photoNote, 16, photo.h - 13)
  }
  const label = o.kind?.trim() || 'New listing'
  ctx.font = sans(30, 650)
  const lw = ctx.measureText(label).width + 56
  box(ctx, wide ? pad : right - lw, wide ? pad : photo.h - 32, lw, 64, 32, SKY)
  ctx.fillStyle = INK; ctx.fillText(label, (wide ? pad : right - lw) + 28, (wide ? pad : photo.h - 32) + 43)

  const facts = (o.facts ?? [['Price', o.priceLabel], ['Payment plan', o.paymentPlan], ['Handover', o.handover], ['Size', o.specs]] as [string, string | undefined][]).filter((f): f is [string, string] => Boolean(f[1])).slice(0, wide ? 4 : 3)
  let y = wide ? 370 : photo.h + 112
  // a long name gets smaller before it is cut
  let titlePx = aspect === '9:16' ? 76 : aspect === '1:1' ? 58 : 64
  const room = aspect === '1:1' ? 1 : 2, smallest = titlePx * 0.62
  ctx.font = serif(titlePx)
  while (titlePx > smallest && wrap(ctx, o.title, max, 9).length > room) ctx.font = serif(titlePx -= 2)
  const titleLines = wrap(ctx, o.title, max, room)
  ctx.fillStyle = INK
  for (const t of titleLines) { ctx.fillText(t, x, y); y += titlePx * 1.14 }
  const place = [o.community, o.developer && `by ${o.developer}`].filter(Boolean).join(', ') || o.subtitle || ''
  if (place) { line(ctx, place, x, y - 8, max, 32, s => sans(s, 500), MUTED); y += 48 }
  const text = aspect === '1:1' ? '' : o.tagline || (o.subtitle !== place ? o.subtitle : '') || ''
  if (text && aspect !== '4:5') {
    ctx.font = sans(28, 500); ctx.fillStyle = INK
    for (const t of wrap(ctx, text, max, 2)) { ctx.fillText(t, x, y + 6); y += 42 }
  }
  y += 16
  if (wide) {
    for (const [k, v] of facts) {
      ctx.fillStyle = LINE; ctx.fillRect(x, y, max, 1.5)
      ctx.font = sans(24, 500); ctx.fillStyle = MUTED; ctx.fillText(k, x, y + 50)
      ctx.textAlign = 'right'; line(ctx, v, right, y + 52, max - 190, 32, s => sans(s, 700), INK); ctx.textAlign = 'left'
      y += 78
    }
  } else if (facts.length) {
    const col = max / facts.length
    ctx.fillStyle = LINE; ctx.fillRect(x, y, max, 1.5)
    facts.forEach(([k, v], i) => {
      const cx = x + i * col + (i ? 28 : 0)
      if (i) { ctx.fillStyle = LINE; ctx.fillRect(x + i * col, y + 30, 1.5, 82) }
      ctx.font = sans(24, 500); ctx.fillStyle = MUTED; ctx.fillText(k, cx, y + 58)
      line(ctx, v, cx, y + 102, col - (i ? 44 : 20), 36, s => sans(s, 700), INK)
    })
  }

  const barH = aspect === '9:16' ? 170 : 116
  const bx = wide ? photo.w : 0
  if (o.note) {
    ctx.font = sans(18, 500); ctx.fillStyle = MUTED
    const lines = wrap(ctx, o.note, max, wide ? 4 : 2)
    lines.forEach((t, i) => ctx.fillText(t, x, H - barH - 16 - (lines.length - 1 - i) * 24))
  }
  ctx.fillStyle = SKY; ctx.fillRect(bx, H - barH, W - bx, barH)
  const who = o.contact ? `${o.contact.name}  ${o.contact.phone}` : contactDefault.phone
  const mid = H - barH / 2
  if (wide) {
    line(ctx, who, x, mid - 6, max, 30, s => sans(s, 700), INK)
    line(ctx, `${contactDefault.website}    RERA ORN ${SWK_RERA_ORN}`, x, mid + 32, max, 22, s => sans(s, 500), INK)
  } else {
    line(ctx, who, x, mid + 11, max * 0.56, 32, s => sans(s, 700), INK)
    ctx.textAlign = 'right'
    line(ctx, `${contactDefault.website}   ORN ${SWK_RERA_ORN}`, right, mid + 10, max * 0.42, 24, s => sans(s, 500), INK)
    ctx.textAlign = 'left'
  }
  return o.jpeg ? canvas.toBuffer('image/jpeg', 86) : canvas.toBuffer('image/png')
}

// ---------------------------------------------------------------- PDF pack
export interface PackOptions {
  title: string
  place: string
  kind: string
  /** The first photo is the cover, the others get a page each. */
  photos: { buf: Buffer; title?: string }[]
  photoNote?: string
  /** Up to three facts on the cover. */
  lead: [string, string][]
  facts: [string, string][]
  text?: string
  table?: { title: string; head: string[]; rows: string[][]; note?: string }
  points?: string[]
  sources?: string[]
}
export interface PackCompany { name: string; address: string; phone: string; email: string; website: string }

/** The PDF a client gets for one project: A4 on its side, white and sky blue, real text that can be copied. */
export async function drawPack(o: PackOptions, c: PackCompany): Promise<Buffer> {
  fonts()
  const W = 842, H = 595, M = 48
  const pdf = new DrawnPdf({ title: o.title, author: c.name, encodingQuality: 84 })
  let pageNo = 0
  const page = async (draw: (ctx: SKRSContext2D) => Promise<void> | void, bg = '#FFFFFF') => {
    const ctx = pdf.beginPage(W, H) as unknown as SKRSContext2D
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H)
    ctx.textBaseline = 'alphabetic'
    await draw(ctx)
    pdf.endPage()
  }
  const foot = (ctx: SKRSContext2D) => {
    pageNo++
    ctx.fillStyle = LINE; ctx.fillRect(M, H - 42, W - M * 2, 0.8)
    line(ctx, `${c.name}    ${c.phone}    ${c.website}    RERA ORN ${SWK_RERA_ORN}`, M, H - 24, W - M * 2 - 40, 9, s => sans(s, 500), MUTED)
    ctx.textAlign = 'right'; line(ctx, String(pageNo + 1), W - M, H - 24, 30, 9, s => sans(s, 600), MUTED); ctx.textAlign = 'left'
  }
  const heading = async (ctx: SKRSContext2D, text: string) => {
    line(ctx, text, M, 74, W - M * 2 - 170, 26, serif, INK)
    await logo(ctx, 'colour', W - M - 118, 34, 118)
  }
  const imgs: { img: Image; title?: string }[] = []
  for (const p of o.photos) { const img = await loadImage(p.buf).catch(() => null); if (img) imgs.push({ img, title: p.title }) }
  const hero = imgs[0]?.img ?? await brandImage('brand/hq/dubai-skyline-twilight.webp')

  await page(async ctx => {
    const px = 372
    if (hero) cover(ctx, hero, px, 0, W - px, H)
    if (o.photoNote) {
      ctx.font = sans(9, 500)
      const w = ctx.measureText(o.photoNote).width + 20
      box(ctx, W - w, H - 22, w, 22, [8, 0, 0, 0], 'rgba(255,255,255,0.86)'); ctx.fillStyle = INK; ctx.fillText(o.photoNote, W - w + 10, H - 8)
    }
    await logo(ctx, 'colour', M, 44, 178)
    ctx.font = sans(11, 650)
    const lw = ctx.measureText(o.kind).width + 24
    box(ctx, M, 196, lw, 24, 12, SKY); ctx.fillStyle = INK; ctx.fillText(o.kind, M + 12, 212)
    let size = 34
    ctx.font = serif(size)
    while (size > 22 && wrap(ctx, o.title, px - M - 32, 9).length > 3) ctx.font = serif(size -= 1)
    let y = 262
    ctx.fillStyle = INK
    for (const t of wrap(ctx, o.title, px - M - 32, 3)) { ctx.fillText(t, M, y); y += size * 1.16 }
    line(ctx, o.place, M, y + 2, px - M - 32, 13, s => sans(s, 500), MUTED)
    y = Math.max(y + 34, 384)
    for (const [k, v] of o.lead.slice(0, 3)) {
      ctx.fillStyle = LINE; ctx.fillRect(M, y, px - M - 32, 0.8)
      line(ctx, k, M, y + 21, 170, 10, s => sans(s, 500), MUTED)
      ctx.textAlign = 'right'; line(ctx, v, px - 32, y + 22, 150, 13, s => sans(s, 700), INK); ctx.textAlign = 'left'
      y += 34
    }
    box(ctx, 0, H - 56, px, 56, 0, SKY)
    line(ctx, c.phone, M, H - 30, px - M - 32, 13, s => sans(s, 700), INK)
    line(ctx, `${c.website}    RERA ORN ${SWK_RERA_ORN}`, M, H - 14, px - M - 32, 9, s => sans(s, 500), INK)
  })

  await page(async ctx => {
    await heading(ctx, 'The project')
    const lx = M, lw = 344, rx = 440, rw = W - M - rx
    let y = 116
    const gap = o.facts.length > 8 ? 14 : 22
    for (const [k, v] of o.facts.slice(0, 10)) {
      ctx.font = sans(11, 650)
      const lines = wrap(ctx, v, lw - 146, 2)
      line(ctx, k, lx, y, 138, 10.5, s => sans(s, 500), MUTED)
      ctx.font = sans(11, 650); ctx.fillStyle = INK
      lines.forEach((t, i) => ctx.fillText(t, lx + 146, y + i * 15))
      y += 16 + (lines.length - 1) * 15
      ctx.fillStyle = LINE; ctx.fillRect(lx, y - 12 + gap / 2, lw, 0.8)
      y += gap
    }
    let ry = 116
    const sub = (t: string) => { line(ctx, t, rx, ry, rw, 13, s => sans(s, 700), DEEP); ry += 22 }
    if (o.table?.rows.length) {
      sub(o.table.title)
      const n = o.table.head.length, first = rw * 0.33, col = (rw - first) / (n - 1)
      const row = (cells: string[], font: string, color: string) => cells.forEach((t, i) => {
        ctx.font = font; ctx.fillStyle = color
        ctx.textAlign = i ? 'right' : 'left'; ctx.fillText(t, i ? rx + first + col * i : rx, ry); ctx.textAlign = 'left'
      })
      row(o.table.head, sans(9, 500), MUTED); ry += 10
      for (const r of o.table.rows.slice(0, 8)) {
        ctx.fillStyle = LINE; ctx.fillRect(rx, ry - 2, rw, 0.8); ry += 15
        row(r, sans(10.5, 600), INK); ry += 10
      }
      if (o.table.note) {
        ry += 8; ctx.font = sans(9, 500); ctx.fillStyle = MUTED
        for (const t of wrap(ctx, o.table.note, rw, 4)) { ctx.fillText(t, rx, ry); ry += 13 }
      }
      ry += 22
    }
    if (o.text) {
      sub('About')
      ctx.font = sans(10.5, 500); ctx.fillStyle = INK
      for (const t of wrap(ctx, o.text, rw, Math.max(3, Math.floor((H - 90 - ry) / 16)))) { ctx.fillText(t, rx, ry); ry += 16 }
      ry += 18
    }
    if (o.points?.length) {
      if (ry < H - 130) {
        sub('Good to know')
        for (const p of o.points) {
          ctx.font = sans(10.5, 500)
          const lines = wrap(ctx, p, rw - 14, 2)
          if (ry + lines.length * 15 > H - 56) break
          ctx.fillStyle = SKY; ctx.beginPath(); ctx.arc(rx + 3, ry - 4, 3, 0, Math.PI * 2); ctx.fill()
          ctx.fillStyle = INK
          for (const t of lines) { ctx.fillText(t, rx + 14, ry); ry += 15 }
          ry += 4
        }
      }
    }
    foot(ctx)
  })

  for (const g of imgs.slice(1)) {
    await page(async ctx => {
      const maxW = W - M * 2, maxH = H - 158, s = Math.min(maxW / g.img.width, maxH / g.img.height), w = g.img.width * s, h = g.img.height * s
      await heading(ctx, g.title || 'Pictures')
      ctx.drawImage(g.img, (W - w) / 2, 100 + (maxH - h) / 2, w, h)
      foot(ctx)
    })
  }

  await page(async ctx => {
    ctx.save(); await pattern(ctx, 'white', 380, -120, 860, 0.1); ctx.restore()
    await logo(ctx, 'colour', M, 60, 230)
    line(ctx, 'Talk to us about this project', M, 256, 560, 30, serif, INK)
    line(ctx, "We confirm today's price, the payment plan and the available units with the developer.", M, 284, 620, 13, s => sans(s, 500), INK)
    box(ctx, M, 316, W - M * 2, 132, 16, '#FFFFFF')
    let y = 346
    for (const [k, v] of [['Phone', c.phone], ['Email', c.email], ['Website', c.website], ['Office', c.address]]) {
      line(ctx, k, M + 24, y, 80, 11, s => sans(s, 500), MUTED); line(ctx, v, M + 110, y, W - M * 2 - 140, 12, s => sans(s, 650), INK); y += 26
    }
    ctx.font = sans(8.5, 500); ctx.fillStyle = INK
    y = 474
    for (const src of [...(o.sources ?? []), 'This pack is information, not an offer or a valuation. Prices, plans and dates can change until you sign with the developer.', licence]) {
      for (const t of wrap(ctx, src, W - M * 2, 2)) { ctx.fillText(t, M, y); y += 13 }
      y += 3
    }
  }, SKY)
  return pdf.close()
}

/** A small white tab with the logo and licence number on a picture that has no branding yet. */
export async function brandFrame(buf: Buffer, label?: string): Promise<Buffer> {
  const img = await loadImage(buf).catch(() => null)
  if (!img) return buf
  const W = img.width, H = img.height, { canvas, ctx } = sheet(W, H, '#FFFFFF'), s = Math.min(W, H) / 1080
  ctx.drawImage(img, 0, 0, W, H)
  const w = 330 * s
  box(ctx, 0, 0, w, 148 * s, [0, 0, 28 * s, 0], '#FFFFFF')
  await logo(ctx, 'colour', 52 * s, 24 * s, 220 * s)
  const text = [label, `RERA ORN ${SWK_RERA_ORN}`].filter(Boolean).join('   ')
  ctx.font = sans(22 * s, 600)
  const tw = ctx.measureText(text).width + 44 * s
  box(ctx, W - tw, H - 54 * s, tw, 54 * s, [22 * s, 0, 0, 0], SKY)
  ctx.fillStyle = INK; ctx.fillText(text, W - tw + 22 * s, H - 19 * s)
  return canvas.toBuffer('image/png')
}
