/**
 * Corporate-Grade SWK Properties Marketing Poster & Branded Asset Compositor (@napi-rs/canvas).
 *
 * Zero API key required (100% free, deterministic, instant). Produces institutional boardroom-ready
 * marketing posters (1:1 Square, 4:5 Portrait, 9:16 Story/Reel, 16:9 Presentation) with pixel-perfect
 * official SWK Properties LLC logo lockup, safe-zone spacing, RERA ORN 51517, DET #1511391, and
 * Al Saqr Business Tower corporate footer.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createCanvas, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas'
import { SWK_COMPANY_PHONE, SWK_RERA_ORN, SWK_TRADE_LICENSE } from '../../shared/corporate-footer'

export type PosterAspect = '1:1' | '4:5' | '9:16' | '16:9'

export interface CorporatePosterOptions {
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
  theme?: 'midnight' | 'sapphire' | 'editorial'
}

const DIMENSIONS: Record<PosterAspect, [number, number]> = {
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
  '9:16': [1080, 1920],
  '16:9': [1600, 900],
}

function findStaticFile(relPaths: string[]): string | null {
  for (const rel of relPaths) {
    for (const base of ['public', 'dist/web']) {
      const full = path.resolve(base, rel.replace(/^\/+/, ''))
      if (fs.existsSync(full)) return full
    }
  }
  return null
}

async function tryLoadImage(src: string | Buffer | null | undefined): Promise<Image | null> {
  if (!src) return null
  try {
    return await loadImage(src as any)
  } catch {
    return null
  }
}

function drawRoundedRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

function drawCoverImage(ctx: SKRSContext2D, img: Image, x: number, y: number, w: number, h: number) {
  const iw = img.width || 1
  const ih = img.height || 1
  const scale = Math.max(w / iw, h / ih)
  const dw = iw * scale
  const dh = ih * scale
  const dx = x + (w - dw) / 2
  const dy = y + (h - dh) / 2
  ctx.drawImage(img, dx, dy, dw, dh)
}

function wrapText(ctx: SKRSContext2D, text: string, maxWidth: number, maxLines = 3): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test
    } else {
      if (cur) lines.push(cur)
      cur = w
      if (lines.length >= maxLines - 1) break
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur)
  // Ellipsis if truncated
  const consumed = lines.join(' ').split(/\s+/).length
  if (consumed < words.length && lines.length) {
    lines[lines.length - 1] = `${lines[lines.length - 1].replace(/[.,;:\-–]+$/, '')}…`
  }
  return lines
}

function drawFallbackBackdrop(ctx: SKRSContext2D, W: number, H: number) {
  const grad = ctx.createLinearGradient(0, 0, W, H)
  grad.addColorStop(0, '#040e1f')
  grad.addColorStop(0.45, '#0b2242')
  grad.addColorStop(1, '#144272')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // Subtle architectural geometric skyline grid lines
  ctx.save()
  ctx.strokeStyle = 'rgba(184, 216, 244, 0.08)'
  ctx.lineWidth = 1.5
  for (let x = 0; x < W; x += Math.round(W / 10)) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, H)
    ctx.stroke()
  }
  for (let y = 0; y < H; y += Math.round(H / 10)) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(W, y)
    ctx.stroke()
  }
  // Ambient glacial sapphire glow
  const rad = ctx.createRadialGradient(W * 0.72, H * 0.34, 20, W * 0.72, H * 0.34, W * 0.6)
  rad.addColorStop(0, 'rgba(94, 158, 210, 0.28)')
  rad.addColorStop(1, 'rgba(6, 20, 40, 0)')
  ctx.fillStyle = rad
  ctx.fillRect(0, 0, W, H)
  ctx.restore()
}

/**
 * Renders a corporate-level SWK Properties marketing poster PNG with pixel-perfect official logo lockup,
 * executive Midnight Navy & Glacial Chrome safe zones, project specs pills, and RERA/DET institutional footer.
 */
export async function composeCorporatePoster(opts: CorporatePosterOptions): Promise<Buffer> {
  const aspect: PosterAspect = opts.aspectRatio && DIMENSIONS[opts.aspectRatio] ? opts.aspectRatio : '4:5'
  const [W, H] = DIMENSIONS[aspect]
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')

  // 1. Hero Architectural Image (or luxury bundled Dubai skyline fallback)
  let heroImg = await tryLoadImage(opts.heroImageBuffer)
  if (!heroImg) {
    const fallbackPath = findStaticFile([
      'brand/hq/dubai-skyline-twilight.webp',
      'media/communities/downtown-dubai.webp',
      'media/communities/business-bay.webp',
      'media/communities/sheikh-zayed-road.webp',
    ])
    if (fallbackPath) heroImg = await tryLoadImage(fs.readFileSync(fallbackPath))
  }

  if (heroImg) {
    drawCoverImage(ctx, heroImg, 0, 0, W, H)
  } else {
    drawFallbackBackdrop(ctx, W, H)
  }

  // 2. Editorial Depth Scrim (preserves bright clean architectural center while ensuring 100% WCAG AAA contrast on header/footer)
  const topScrim = ctx.createLinearGradient(0, 0, 0, Math.round(H * 0.24))
  topScrim.addColorStop(0, 'rgba(6, 20, 40, 0.88)')
  topScrim.addColorStop(0.65, 'rgba(6, 20, 40, 0.45)')
  topScrim.addColorStop(1, 'rgba(6, 20, 40, 0)')
  ctx.fillStyle = topScrim
  ctx.fillRect(0, 0, W, Math.round(H * 0.25))

  const bottomPlateRatio = aspect === '16:9' ? 0.46 : aspect === '9:16' ? 0.37 : 0.42
  const plateTop = Math.round(H * (1 - bottomPlateRatio))
  const botScrim = ctx.createLinearGradient(0, plateTop - Math.round(H * 0.14), 0, H)
  botScrim.addColorStop(0, 'rgba(6, 20, 40, 0)')
  botScrim.addColorStop(0.32, 'rgba(6, 20, 40, 0.86)')
  botScrim.addColorStop(0.62, 'rgba(6, 20, 40, 0.96)')
  botScrim.addColorStop(1, '#061428')
  ctx.fillStyle = botScrim
  ctx.fillRect(0, plateTop - Math.round(H * 0.14), W, H - (plateTop - Math.round(H * 0.14)))

  // Subtle architectural outer frame border (inset 18px)
  const pad = Math.round(Math.min(W, H) * 0.048)
  ctx.save()
  ctx.strokeStyle = 'rgba(184, 216, 244, 0.24)'
  ctx.lineWidth = 1.5
  drawRoundedRect(ctx, Math.round(pad * 0.45), Math.round(pad * 0.45), W - Math.round(pad * 0.9), H - Math.round(pad * 0.9), 20)
  ctx.stroke()
  ctx.restore()

  // 3. Top Executive Brand Header Bar — Pixel-Perfect Official SWK Properties Logo Placement
  const headerH = Math.round(Math.min(W, H) * 0.105)
  const headerY = Math.round(pad * 0.85)
  ctx.save()
  drawRoundedRect(ctx, pad, headerY, W - pad * 2, headerH, 16)
  ctx.fillStyle = 'rgba(6, 20, 40, 0.86)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(94, 158, 210, 0.40)'
  ctx.lineWidth = 1.25
  ctx.stroke()
  ctx.restore()

  // Load Official SWK Properties Icon + Crisp Lockup (aspect-ratio locked, safe-zone centered)
  const iconPath = findStaticFile([
    'brand/swk-app-icon-rounded.png',
    'app-icon-512.png',
    'brand/swk-logo-white.png',
  ])
  const iconImg = iconPath ? await tryLoadImage(fs.readFileSync(iconPath)) : null
  const logoSize = Math.round(headerH * 0.68)
  const logoX = pad + Math.round(headerH * 0.22)
  const logoY = headerY + Math.round((headerH - logoSize) / 2)

  if (iconImg) {
    ctx.save()
    drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, Math.round(logoSize * 0.22))
    ctx.clip()
    drawCoverImage(ctx, iconImg, logoX, logoY, logoSize, logoSize)
    ctx.restore()
    ctx.save()
    drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, Math.round(logoSize * 0.22))
    ctx.strokeStyle = 'rgba(184, 216, 244, 0.45)'
    ctx.lineWidth = 1.25
    ctx.stroke()
    ctx.restore()
  }

  // Corporate Wordmark beside icon
  const textX = logoX + (iconImg ? logoSize + Math.round(headerH * 0.20) : 0)
  const brandTitleSz = Math.round(headerH * 0.30)
  const brandSubSz = Math.round(headerH * 0.15)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `700 ${brandTitleSz}px "DejaVu Sans", "Liberation Sans", sans-serif`
  ctx.textBaseline = 'middle'
  ctx.fillText('SWK PROPERTIES', textX, headerY + headerH * 0.38)
  ctx.fillStyle = '#B8D8F4'
  ctx.font = `600 ${brandSubSz}px "DejaVu Sans", "Liberation Sans", sans-serif`
  ctx.fillText('DUBAI REAL ESTATE ADVISORY · LLC', textX, headerY + headerH * 0.70)

  // Top-Right Institutional RERA Badge
  const badgeText = `RERA ORN ${SWK_RERA_ORN}`
  ctx.font = `700 ${Math.round(headerH * 0.19)}px "DejaVu Sans", "Liberation Sans", sans-serif`
  const badgeW = Math.round(ctx.measureText(badgeText).width + 36)
  const badgeH = Math.round(headerH * 0.46)
  const badgeX = W - pad - Math.round(headerH * 0.22) - badgeW
  const badgeY = headerY + Math.round((headerH - badgeH) / 2)
  ctx.save()
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, Math.round(badgeH / 2))
  ctx.fillStyle = 'rgba(42, 109, 176, 0.34)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(184, 216, 244, 0.55)'
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.fillStyle = '#EAF4FD'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1)
  ctx.restore()

  // 4. Bottom Executive Property Presentation Block
  const footerH = Math.round(Math.min(W, H) * 0.068)
  const contentBottom = H - footerH - Math.round(pad * 0.55)
  const innerW = W - pad * 2
  const baseScale = Math.min(W, H) / 1080

  // Eyebrow Pill (Kind + Community + Developer)
  const eyebrowParts = [
    opts.kind ? opts.kind.toUpperCase() : 'EXCLUSIVE LISTING',
    opts.community ? opts.community.toUpperCase() : 'DUBAI, UAE',
    opts.developer ? opts.developer.toUpperCase() : '',
  ].filter(Boolean)
  const eyebrowText = eyebrowParts.join('  ·  ')

  // Compute Pills first so we stack cleanly upward from footer with zero overlap
  const pills: Array<{ label: string; value: string; accent?: boolean }> = []
  if (opts.priceLabel) pills.push({ label: 'STARTING / GUIDE', value: opts.priceLabel, accent: true })
  if (opts.paymentPlan) pills.push({ label: 'PAYMENT PLAN', value: opts.paymentPlan })
  if (opts.handover) pills.push({ label: 'HANDOVER', value: opts.handover })
  if (opts.specs) pills.push({ label: 'CONFIGURATION', value: opts.specs })

  const pillH = pills.length ? Math.round(78 * baseScale) : 0
  const pillY = contentBottom - pillH

  if (pills.length) {
    const gap = Math.round(14 * baseScale)
    const count = Math.min(pills.length, 4)
    const cardW = Math.floor((innerW - gap * (count - 1)) / count)
    for (let i = 0; i < count; i++) {
      const p = pills[i]!
      const cx = pad + i * (cardW + gap)
      ctx.save()
      drawRoundedRect(ctx, cx, pillY, cardW, pillH, 14)
      ctx.fillStyle = p.accent ? 'rgba(42, 109, 176, 0.92)' : 'rgba(255, 255, 255, 0.09)'
      ctx.fill()
      ctx.strokeStyle = p.accent ? 'rgba(184, 216, 244, 0.7)' : 'rgba(184, 216, 244, 0.28)'
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillStyle = p.accent ? '#DCEEFF' : '#8DC0EA'
      ctx.font = `700 ${Math.round(13 * baseScale)}px "DejaVu Sans", "Liberation Sans", sans-serif`
      ctx.fillText(p.label, cx + Math.round(16 * baseScale), pillY + Math.round(14 * baseScale))
      ctx.fillStyle = '#FFFFFF'
      ctx.font = `700 ${Math.round(22 * baseScale)}px "DejaVu Sans", "Liberation Sans", sans-serif`
      const valLines = wrapText(ctx, p.value, cardW - Math.round(32 * baseScale), 1)
      ctx.fillText(valLines[0] || p.value, cx + Math.round(16 * baseScale), pillY + Math.round(38 * baseScale))
      ctx.restore()
    }
  }

  // Subtitle / Tagline above pills
  const subFontSz = Math.round(23 * baseScale)
  ctx.font = `400 ${subFontSz}px "DejaVu Sans", "Liberation Sans", sans-serif`
  const subText = opts.tagline || opts.subtitle || 'Curated Institutional Advisory · Direct Developer & Prime Resale Access'
  const subLines = wrapText(ctx, subText, innerW, 2)
  const subLineH = Math.round(subFontSz * 1.35)
  const subBlockH = subLines.length * subLineH
  const subStartY = (pills.length ? pillY - Math.round(22 * baseScale) : contentBottom) - subBlockH

  ctx.save()
  ctx.fillStyle = '#D5E7F7'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  subLines.forEach((line, idx) => {
    ctx.fillText(line, pad, subStartY + idx * subLineH)
  })
  ctx.restore()

  // Hero Headline Title above subtitle
  const titleFontSz = Math.round((aspect === '16:9' ? 50 : 56) * baseScale)
  ctx.font = `700 ${titleFontSz}px "DejaVu Serif", "Liberation Serif", Georgia, serif`
  const titleLines = wrapText(ctx, opts.title, innerW, 2)
  const titleLineH = Math.round(titleFontSz * 1.15)
  const titleBlockH = titleLines.length * titleLineH
  const titleStartY = subStartY - Math.round(16 * baseScale) - titleBlockH

  ctx.save()
  ctx.fillStyle = '#FFFFFF'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, pad, titleStartY + idx * titleLineH)
  })
  ctx.restore()

  // Eyebrow Accent Rule + Text above Title
  const eyeFontSz = Math.round(16 * baseScale)
  const eyeY = titleStartY - Math.round(34 * baseScale)
  ctx.save()
  ctx.fillStyle = '#5E9ED2'
  ctx.fillRect(pad, eyeY + Math.round(5 * baseScale), Math.round(34 * baseScale), Math.round(3.5 * baseScale))
  ctx.fillStyle = '#8DC0EA'
  ctx.font = `700 ${eyeFontSz}px "DejaVu Sans", "Liberation Sans", sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(eyebrowText, pad + Math.round(46 * baseScale), eyeY)
  ctx.restore()

  // 5. Institutional Corporate Footer Bar (Solid Midnight Navy + Chrome Hairline)
  const footerY = H - footerH
  ctx.fillStyle = '#040E1D'
  ctx.fillRect(0, footerY, W, footerH)
  ctx.fillStyle = '#2A6DB0'
  ctx.fillRect(0, footerY, W, 2.5)

  const footFontSz = Math.round(14 * baseScale)
  ctx.fillStyle = '#B8D8F4'
  ctx.font = `600 ${footFontSz}px "DejaVu Sans", "Liberation Sans", sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    `SWK PROPERTIES LLC  ·  RERA ORN ${SWK_RERA_ORN}  ·  DET #${SWK_TRADE_LICENSE}  ·  25F Al Saqr Business Tower, SZR, Dubai`,
    pad,
    footerY + footerH / 2,
  )
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `700 ${footFontSz}px "DejaVu Sans", "Liberation Sans", sans-serif`
  ctx.textAlign = 'right'
  ctx.fillText(`${SWK_COMPANY_PHONE}  ·  swkpropertiesuae.com`, W - pad, footerY + footerH / 2)

  return canvas.toBuffer('image/png')
}

/**
 * Adds a refined, non-intrusive SWK Properties corner corporate emblem & RERA ORN 51517 frame
 * to any AI-generated render without covering architectural focal areas.
 */
export async function applyCorporateBrandFrame(imgBuf: Buffer, label?: string): Promise<Buffer> {
  const img = await tryLoadImage(imgBuf)
  if (!img) return imgBuf
  const W = img.width || 1280
  const H = img.height || 720
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, W, H)

  const scale = Math.min(W, H) / 1080
  const pad = Math.round(28 * scale)
  const pillH = Math.round(54 * scale)
  const iconSize = Math.round(36 * scale)

  // Subtle top-left glass brand crest pill
  const iconPath = findStaticFile(['brand/swk-app-icon-rounded.png', 'app-icon-512.png'])
  const iconImg = iconPath ? await tryLoadImage(fs.readFileSync(iconPath)) : null

  ctx.font = `700 ${Math.round(16 * scale)}px "DejaVu Sans", "Liberation Sans", sans-serif`
  const titleW = ctx.measureText('SWK PROPERTIES').width
  const pillW = Math.round(iconSize + titleW + 46 * scale)

  ctx.save()
  drawRoundedRect(ctx, pad, pad, pillW, pillH, Math.round(pillH / 2))
  ctx.fillStyle = 'rgba(6, 20, 40, 0.80)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(184, 216, 244, 0.42)'
  ctx.lineWidth = 1.2
  ctx.stroke()
  if (iconImg) {
    const ix = pad + Math.round(10 * scale)
    const iy = pad + Math.round((pillH - iconSize) / 2)
    ctx.save()
    drawRoundedRect(ctx, ix, iy, iconSize, iconSize, Math.round(iconSize * 0.22))
    ctx.clip()
    drawCoverImage(ctx, iconImg, ix, iy, iconSize, iconSize)
    ctx.restore()
  }
  ctx.fillStyle = '#FFFFFF'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('SWK PROPERTIES', pad + iconSize + Math.round(20 * scale), pad + pillH * 0.42)
  ctx.fillStyle = '#B8D8F4'
  ctx.font = `600 ${Math.round(10.5 * scale)}px "DejaVu Sans", "Liberation Sans", sans-serif`
  ctx.fillText(`RERA ORN ${SWK_RERA_ORN}`, pad + iconSize + Math.round(20 * scale), pad + pillH * 0.72)
  ctx.restore()

  // Bottom-right subtle legal line
  const footText = label ? `${label}  ·  swkpropertiesuae.com` : `SWK Properties LLC · ORN ${SWK_RERA_ORN} · swkpropertiesuae.com`
  ctx.font = `600 ${Math.round(13 * scale)}px "DejaVu Sans", "Liberation Sans", sans-serif`
  const fw = Math.round(ctx.measureText(footText).width + 28 * scale)
  const fh = Math.round(32 * scale)
  ctx.save()
  drawRoundedRect(ctx, W - pad - fw, H - pad - fh, fw, fh, Math.round(fh / 2))
  ctx.fillStyle = 'rgba(6, 20, 40, 0.74)'
  ctx.fill()
  ctx.fillStyle = '#DCEEFF'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(footText, W - pad - fw / 2, H - pad - fh / 2)
  ctx.restore()

  return canvas.toBuffer('image/png')
}
