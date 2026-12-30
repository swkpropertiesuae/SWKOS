import fs from 'node:fs'
import path from 'node:path'
import { loadImage, type Image } from '@napi-rs/canvas'
import {
  AlignmentType,
  BorderStyle,
  Footer,
  Header,
  ImageRun,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx'
import { rgb, type PDFDocument, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import { corporateFooterDetails } from '../../shared/corporate-footer'
import type { DocumentCustomization } from '../../shared/document-customization'
import { publicSettings } from '../settings'

export interface LetterheadImageBuffers {
  topBar: Buffer | null
  bottomBar: Buffer | null
  headerDivider: Buffer | null
  footerDivider: Buffer | null
  logo: Buffer | null
  logoDark: Buffer | null
  watermark: Buffer | null
}

/** Read pixel width/height from a PNG buffer's IHDR header (returns null if invalid). */
export function pngDimensions(buf: Buffer | null | undefined): { width: number; height: number } | null {
  if (!buf || buf.length < 24) return null
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  return width > 0 && height > 0 ? { width, height } : null
}

let cachedBufs: LetterheadImageBuffers | null = null
let cachedCanvasImgs: Promise<{
  topBar: Image | null
  bottomBar: Image | null
  headerDivider: Image | null
  footerDivider: Image | null
  logo: Image | null
  watermark: Image | null
}> | null = null

function readPublicAsset(rel: string): Buffer | null {
  for (const dir of [path.resolve('public'), path.resolve('dist/web')]) {
    const abs = path.join(dir, rel)
    try {
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        return fs.readFileSync(abs)
      }
    } catch {
      /* try next */
    }
  }
  return null
}

export function getLetterheadBuffers(): LetterheadImageBuffers {
  if (!cachedBufs) {
    cachedBufs = {
      topBar: readPublicAsset('brand/letterhead/top-bar.png'),
      bottomBar: readPublicAsset('brand/letterhead/bottom-bar.png'),
      headerDivider: readPublicAsset('brand/letterhead/header-divider.png'),
      footerDivider: readPublicAsset('brand/letterhead/footer-divider.png'),
      logo: readPublicAsset('brand/letterhead/logo-cropped.png') || readPublicAsset('brand/logo-primary.png'),
      logoDark: readPublicAsset('brand/web/swk-logo-desktop-dark.png') || readPublicAsset('brand/swk-logo-dark.png'),
      watermark: readPublicAsset('brand/letterhead/watermark.png'),
    }
  }
  return cachedBufs
}

export async function getLetterheadCanvasImages() {
  if (!cachedCanvasImgs) {
    const bufs = getLetterheadBuffers()
    cachedCanvasImgs = (async () => {
      const load = async (b: Buffer | null) => (b ? loadImage(b).catch(() => null) : null)
      const [topBar, bottomBar, headerDivider, footerDivider, logo, watermark] = await Promise.all([
        load(bufs.topBar),
        load(bufs.bottomBar),
        load(bufs.headerDivider),
        load(bufs.footerDivider),
        load(bufs.logo),
        load(bufs.watermark),
      ])
      return { topBar, bottomBar, headerDivider, footerDivider, logo, watermark }
    })()
  }
  return cachedCanvasImgs
}

export function resolveLetterheadMeta(customization?: DocumentCustomization | null) {
  const base = corporateFooterDetails(publicSettings())
  const ov = customization?.letterhead ?? {}
  return {
    name: (ov.companyName ?? '').trim() || base.name,
    addressLine1: (ov.addressLine1 ?? '').trim() || base.addressLine1,
    addressLine2: ov.addressLine2 !== undefined ? ov.addressLine2.trim() : base.addressLine2,
    contact: base.contact.toUpperCase(),
    phone: base.phone,
    email: (ov.email ?? '').trim() || base.email,
    website: (ov.website ?? '').trim() || base.primaryWebsite,
    tradeLicense: (ov.tradeLicense ?? '').trim() || base.tradeLicense,
    orn: (ov.orn ?? '').trim() || base.orn,
    footerNote: (ov.footerNote ?? '').trim(),
  }
}

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'auto' },
} as const

/**
 * Builds official DOCX Header & Footer matching SWK_Properties_Corporate_Letterhead.docx:
 *  - Header: Top architectural bar, 2-col table (cropped logo left, right-aligned Lato HQ block), blue/silver divider
 *  - Footer: Diamond-centered divider, 3-col table (HEADQUARTERS | DIRECT CONTACT | REGULATORY), bottom architectural bar
 */
export function buildLetterheadDocxChrome(opts: {
  includeLetterhead?: boolean
  customization?: DocumentCustomization | null
}): { headers?: { default: Header }; footers?: { default: Footer } } {
  if (opts.includeLetterhead === false) return {}
  const bufs = getLetterheadBuffers()
  const c = resolveLetterheadMeta(opts.customization)
  const show = opts.customization?.show

  const headerChildren: any[] = []
  if (show?.topBar !== false && bufs.topBar) {
    headerChildren.push(
      new Paragraph({
        spacing: { before: 0, after: 100 },
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            type: 'png',
            data: bufs.topBar,
            transformation: { width: 642, height: 18 },
          }),
        ],
      }),
    )
  }

  const showLogo = show?.logo !== false
  const showDetails = show?.headerDetails !== false
  if (showLogo || showDetails) {
    headerChildren.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                borders: NO_BORDERS,
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 0 },
                    alignment: AlignmentType.LEFT,
                    children:
                      showLogo && bufs.logo
                        ? [
                            (() => {
                              const dims = pngDimensions(bufs.logo)
                              const ratio = dims ? dims.height / dims.width : 1204 / 2624
                              const maxW = 152
                              const maxH = 68
                              const h = Math.round(Math.min(maxH, maxW * ratio))
                              const w = Math.round(h / Math.max(0.01, ratio))
                              return new ImageRun({
                                type: 'png',
                                data: bufs.logo,
                                transformation: { width: w, height: h },
                              })
                            })(),
                          ]
                        : showLogo
                          ? [new TextRun({ text: 'SWK | PROPERTIES', bold: true, size: 28, color: '0A192F', font: 'Lato' })]
                          : [],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                borders: NO_BORDERS,
                children: showDetails
                  ? [
                      new Paragraph({
                        spacing: { before: 0, after: 20 },
                        alignment: AlignmentType.RIGHT,
                        children: [
                          new TextRun({ text: c.name.toUpperCase(), bold: true, size: 19, color: '0A192F', font: 'Lato' }),
                          new TextRun({ text: c.addressLine1, size: 16, color: '4A5568', font: 'Lato', break: 1 }),
                          ...(c.addressLine2
                            ? [new TextRun({ text: c.addressLine2, size: 16, color: '4A5568', font: 'Lato', break: 1 })]
                            : []),
                          new TextRun({ text: c.website, bold: true, size: 16, color: '144272', font: 'Lato', break: 1 }),
                        ],
                      }),
                    ]
                  : [new Paragraph({ children: [] })],
              }),
            ],
          }),
        ],
      }),
    )
  }

  if (show?.headerDivider !== false && bufs.headerDivider) {
    headerChildren.push(
      new Paragraph({
        spacing: { before: 80, after: 60 },
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            type: 'png',
            data: bufs.headerDivider,
            transformation: { width: 642, height: 4 },
          }),
        ],
      }),
    )
  }

  const footerChildren: any[] = []
  const showFooter = show?.footer !== false
  if (showFooter && show?.footerDivider !== false && bufs.footerDivider) {
    footerChildren.push(
      new Paragraph({
        spacing: { before: 0, after: 60 },
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            type: 'png',
            data: bufs.footerDivider,
            transformation: { width: 642, height: 9 },
          }),
        ],
      }),
    )
  }

  if (showFooter) {
    footerChildren.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 32, type: WidthType.PERCENTAGE },
                borders: NO_BORDERS,
                children:
                  show?.footerHq !== false
                    ? [
                        new Paragraph({
                          spacing: { before: 0, after: 0 },
                          alignment: AlignmentType.LEFT,
                          children: [
                            new TextRun({ text: 'HEADQUARTERS', bold: true, size: 13, color: '0A192F', font: 'Lato' }),
                            new TextRun({ text: c.addressLine1, size: 14, color: '4A5568', font: 'Lato', break: 1 }),
                            ...(c.addressLine2
                              ? [new TextRun({ text: c.addressLine2, size: 14, color: '4A5568', font: 'Lato', break: 1 })]
                              : []),
                          ],
                        }),
                      ]
                    : [new Paragraph({ children: [] })],
              }),
              new TableCell({
                width: { size: 38, type: WidthType.PERCENTAGE },
                borders: NO_BORDERS,
                children:
                  show?.footerContact !== false
                    ? [
                        new Paragraph({
                          spacing: { before: 0, after: 0 },
                          alignment: AlignmentType.CENTER,
                          children: [
                            new TextRun({ text: `DIRECT CONTACT: ${c.contact}`, bold: true, size: 13, color: '0A192F', font: 'Lato' }),
                            new TextRun({ text: `${c.phone}  |  ${c.email}`, size: 14, color: '4A5568', font: 'Lato', break: 1 }),
                            new TextRun({ text: c.website, bold: true, size: 14, color: '144272', font: 'Lato', break: 1 }),
                          ],
                        }),
                      ]
                    : [new Paragraph({ children: [] })],
              }),
              new TableCell({
                width: { size: 30, type: WidthType.PERCENTAGE },
                borders: NO_BORDERS,
                children:
                  show?.footerRegulatory !== false
                    ? [
                        new Paragraph({
                          spacing: { before: 0, after: 0 },
                          alignment: AlignmentType.RIGHT,
                          children: [
                            new TextRun({ text: 'REGULATORY', bold: true, size: 13, color: '0A192F', font: 'Lato' }),
                            new TextRun({ text: `DED License: ${c.tradeLicense}`, size: 14, color: '4A5568', font: 'Lato', break: 1 }),
                            new TextRun({ text: `RERA ORN: ${c.orn}  |  Dubai, UAE`, size: 14, color: '4A5568', font: 'Lato', break: 1 }),
                          ],
                        }),
                      ]
                    : [new Paragraph({ children: [] })],
              }),
            ],
          }),
        ],
      }),
    )
  }

  if (show?.footerNote !== false && c.footerNote) {
    footerChildren.push(
      new Paragraph({
        spacing: { before: 40, after: 20 },
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: c.footerNote, size: 13, color: '64748B', font: 'Lato' })],
      }),
    )
  }

  if (show?.bottomBar !== false && bufs.bottomBar) {
    footerChildren.push(
      new Paragraph({
        spacing: { before: 60, after: 0 },
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            type: 'png',
            data: bufs.bottomBar,
            transformation: { width: 642, height: 15 },
          }),
        ],
      }),
    )
  }

  return {
    headers: headerChildren.length ? { default: new Header({ children: headerChildren }) } : undefined,
    footers: footerChildren.length ? { default: new Footer({ children: footerChildren }) } : undefined,
  }
}

export interface EmbeddedPdfLetterhead {
  topBar: PDFImage | null
  bottomBar: PDFImage | null
  headerDivider: PDFImage | null
  footerDivider: PDFImage | null
  logo: PDFImage | null
  watermark: PDFImage | null
}

export async function embedPdfLetterheadImages(pdfDoc: PDFDocument): Promise<EmbeddedPdfLetterhead> {
  const bufs = getLetterheadBuffers()
  const emb = async (b: Buffer | null) => (b ? pdfDoc.embedPng(b).catch(() => null) : null)
  const [topBar, bottomBar, headerDivider, footerDivider, logo, watermark] = await Promise.all([
    emb(bufs.topBar),
    emb(bufs.bottomBar),
    emb(bufs.headerDivider),
    emb(bufs.footerDivider),
    emb(bufs.logo),
    emb(bufs.watermark),
  ])
  return { topBar, bottomBar, headerDivider, footerDivider, logo, watermark }
}

const pdfSafe = (s: string) =>
  String(s ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, ' | ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()

/** Draws exact SWK Corporate Letterhead chrome onto a pdf-lib A4 page (header, watermark, 3-col footer, top/bottom bars). */
export function drawLetterheadPdfChrome(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  imgs: EmbeddedPdfLetterhead,
  opts: {
    customization?: DocumentCustomization | null
    pageNo?: number
    totalPages?: number
    marginX?: number
  } = {},
): { topContentY: number; bottomLimitY: number } {
  const { width: W, height: H } = page.getSize()
  const M = opts.marginX ?? 42
  const c = resolveLetterheadMeta(opts.customization)
  const show = opts.customization?.show

  const NAVY = rgb(10 / 255, 25 / 255, 47 / 255)
  const BLUE = rgb(20 / 255, 66 / 255, 114 / 255)
  const SLATE = rgb(74 / 255, 85 / 255, 104 / 255)
  const RULE = rgb(214 / 255, 222 / 255, 230 / 255)

  // 1. Centered brand watermark behind body
  if (show?.watermark !== false && imgs.watermark) {
    const wmW = 240
    const wmH = wmW * (imgs.watermark.height / Math.max(1, imgs.watermark.width))
    page.drawImage(imgs.watermark, {
      x: (W - wmW) / 2,
      y: (H - wmH) / 2,
      width: wmW,
      height: wmH,
    })
  }

  // 2. Top architectural bar
  if (show?.topBar !== false) {
    if (imgs.topBar) {
      const barH = W * (imgs.topBar.height / Math.max(1, imgs.topBar.width))
      page.drawImage(imgs.topBar, { x: 0, y: H - barH, width: W, height: barH })
    } else {
      page.drawRectangle({ x: 0, y: H - 12, width: W * 0.695, height: 12, color: NAVY })
      page.drawRectangle({ x: W * 0.702, y: H - 12, width: W * 0.298, height: 12, color: BLUE })
      page.drawRectangle({ x: 0, y: H - 15, width: W, height: 1, color: BLUE, opacity: 0.55 })
    }
  }

  // 3. Header logo (left) + address block (right)
  if (show?.logo !== false && imgs.logo) {
    const ratio = imgs.logo.height / Math.max(1, imgs.logo.width)
    const maxW = 172
    const maxH = 56
    const logoH = Math.min(maxH, maxW * ratio)
    const logoW = logoH / Math.max(0.01, ratio)
    page.drawImage(imgs.logo, { x: M, y: H - 24 - logoH, width: logoW, height: logoH })
  }

  if (show?.headerDetails !== false) {
    const drawRight = (txt: string, y: number, size: number, font: PDFFont, color: any) => {
      const safe = pdfSafe(txt)
      if (!safe) return
      const tw = font.widthOfTextAtSize(safe, size)
      page.drawText(safe, { x: W - M - tw, y, size, font, color })
    }
    drawRight(c.name.toUpperCase(), H - 38, 9.2, fonts.bold, NAVY)
    drawRight(c.addressLine1, H - 50, 7.6, fonts.regular, SLATE)
    if (c.addressLine2) drawRight(c.addressLine2, H - 61, 7.6, fonts.regular, SLATE)
    drawRight(c.website, H - 72, 7.6, fonts.bold, BLUE)
  }

  // 4. Header divider
  if (show?.headerDivider !== false) {
    if (imgs.headerDivider) {
      page.drawImage(imgs.headerDivider, { x: M, y: H - 86, width: W - M * 2, height: 3.5 })
    } else {
      page.drawRectangle({ x: M, y: H - 85, width: (W - M * 2) * 0.17, height: 2.2, color: BLUE })
      page.drawRectangle({ x: M + (W - M * 2) * 0.17, y: H - 84.5, width: (W - M * 2) * 0.83, height: 0.8, color: RULE })
    }
  }

  // 5. Footer divider + 3-column structured footer
  const showFooter = show?.footer !== false
  if (showFooter && show?.footerDivider !== false) {
    if (imgs.footerDivider) {
      page.drawImage(imgs.footerDivider, { x: M, y: 54, width: W - M * 2, height: 7.5 })
    } else {
      page.drawRectangle({ x: M, y: 57, width: W - M * 2, height: 0.8, color: RULE })
    }
  }

  if (showFooter) {
    if (show?.footerHq !== false) {
      page.drawText('HEADQUARTERS', { x: M, y: 44, size: 6.4, font: fonts.bold, color: NAVY })
      page.drawText(pdfSafe(c.addressLine1), { x: M, y: 34, size: 6.8, font: fonts.regular, color: SLATE })
      if (c.addressLine2) page.drawText(pdfSafe(c.addressLine2), { x: M, y: 25, size: 6.8, font: fonts.regular, color: SLATE })
    }
    if (show?.footerContact !== false) {
      const drawCenter = (txt: string, y: number, size: number, font: PDFFont, color: any) => {
        const safe = pdfSafe(txt)
        if (!safe) return
        const tw = font.widthOfTextAtSize(safe, size)
        page.drawText(safe, { x: (W - tw) / 2, y, size, font, color })
      }
      drawCenter(`DIRECT CONTACT: ${c.contact}`, 44, 6.4, fonts.bold, NAVY)
      drawCenter(`${c.phone}  |  ${c.email}`, 34, 6.8, fonts.regular, SLATE)
      drawCenter(c.website, 25, 6.8, fonts.bold, BLUE)
    }
    if (show?.footerRegulatory !== false) {
      const drawRight = (txt: string, y: number, size: number, font: PDFFont, color: any) => {
        const safe = pdfSafe(txt)
        if (!safe) return
        const tw = font.widthOfTextAtSize(safe, size)
        page.drawText(safe, { x: W - M - tw, y, size, font, color })
      }
      drawRight('REGULATORY', 44, 6.4, fonts.bold, NAVY)
      drawRight(`DED License: ${c.tradeLicense}`, 34, 6.8, fonts.regular, SLATE)
      const regLine2 = opts.pageNo && opts.totalPages && show?.pageNumbers !== false
        ? `RERA ORN: ${c.orn}  |  Page ${opts.pageNo} of ${opts.totalPages}`
        : `RERA ORN: ${c.orn}  |  Dubai, UAE`
      drawRight(regLine2, 25, 6.8, fonts.regular, SLATE)
    }
  }

  // 6. Reversed bottom architectural bar
  if (show?.bottomBar !== false) {
    if (imgs.bottomBar) {
      const barH = W * (imgs.bottomBar.height / Math.max(1, imgs.bottomBar.width))
      page.drawImage(imgs.bottomBar, { x: 0, y: 0, width: W, height: barH })
    } else {
      page.drawRectangle({ x: 0, y: 0, width: W * 0.33, height: 10, color: BLUE })
      page.drawRectangle({ x: W * 0.337, y: 0, width: W * 0.663, height: 10, color: NAVY })
    }
  }

  return { topContentY: H - 106, bottomLimitY: 74 }
}

/** Draws exact SWK Corporate Letterhead chrome onto an A4 @napi-rs/canvas page (1240x1754 or variable height). */
export function drawLetterheadCanvasChrome(
  ctx: any,
  imgs: Awaited<ReturnType<typeof getLetterheadCanvasImages>>,
  opts: {
    topY: number
    pageW: number
    pageH: number
    padX?: number
    pageNo?: number
    totalPages?: number
    customization?: DocumentCustomization | null
  },
): { contentTopY: number; contentBottomY: number } {
  const { topY, pageW: W, pageH: H } = opts
  const PAD = opts.padX ?? 74
  const c = resolveLetterheadMeta(opts.customization)
  const show = opts.customization?.show

  // 1. Centered brand watermark
  if (show?.watermark !== false && imgs.watermark) {
    const wmW = Math.round(W * 0.42)
    const wmH = Math.round(wmW * (imgs.watermark.height / Math.max(1, imgs.watermark.width)))
    ctx.drawImage(imgs.watermark, Math.round((W - wmW) / 2), topY + Math.round((H - wmH) / 2), wmW, wmH)
  }

  // 2. Top architectural bar
  if (show?.topBar !== false) {
    if (imgs.topBar) {
      const barH = Math.round(W * (imgs.topBar.height / Math.max(1, imgs.topBar.width)))
      ctx.drawImage(imgs.topBar, 0, topY, W, barH)
    } else {
      ctx.fillStyle = '#0A192F'
      ctx.fillRect(0, topY, W * 0.695, 24)
      ctx.fillStyle = '#144272'
      ctx.fillRect(W * 0.702, topY, W * 0.298, 24)
    }
  }

  // 3. Logo (left) + HQ details (right)
  if (show?.logo !== false && imgs.logo) {
    const ratio = imgs.logo.height / Math.max(1, imgs.logo.width)
    const maxW = 340
    const maxH = 112
    const logoH = Math.round(Math.min(maxH, maxW * ratio))
    const logoW = Math.round(logoH / Math.max(0.01, ratio))
    ctx.drawImage(imgs.logo, PAD, topY + 50, logoW, logoH)
  }

  if (show?.headerDetails !== false) {
    ctx.save()
    ctx.textAlign = 'right'
    ctx.fillStyle = '#0A192F'
    ctx.font = 'bold 20px sans-serif'
    ctx.fillText(c.name.toUpperCase(), W - PAD, topY + 80)
    ctx.fillStyle = '#4A5568'
    ctx.font = '16px sans-serif'
    ctx.fillText(c.addressLine1, W - PAD, topY + 106)
    if (c.addressLine2) ctx.fillText(c.addressLine2, W - PAD, topY + 128)
    ctx.fillStyle = '#144272'
    ctx.font = 'bold 16px sans-serif'
    ctx.fillText(c.website, W - PAD, topY + 152)
    ctx.restore()
  }

  // 4. Header divider
  if (show?.headerDivider !== false) {
    if (imgs.headerDivider) {
      ctx.drawImage(imgs.headerDivider, PAD, topY + 174, W - PAD * 2, 8)
    } else {
      ctx.fillStyle = '#144272'
      ctx.fillRect(PAD, topY + 175, (W - PAD * 2) * 0.17, 5)
      ctx.fillStyle = '#D5E3EE'
      ctx.fillRect(PAD + (W - PAD * 2) * 0.17, topY + 177, (W - PAD * 2) * 0.83, 2)
    }
  }

  // 5. Footer divider + 3-column structured footer
  const showFooter = show?.footer !== false
  if (showFooter && show?.footerDivider !== false) {
    if (imgs.footerDivider) {
      ctx.drawImage(imgs.footerDivider, PAD, topY + H - 146, W - PAD * 2, 16)
    } else {
      ctx.fillStyle = '#D5E3EE'
      ctx.fillRect(PAD, topY + H - 138, W - PAD * 2, 2)
    }
  }

  if (showFooter) {
    ctx.save()
    const fy = topY + H - 108
    if (show?.footerHq !== false) {
      ctx.textAlign = 'left'
      ctx.fillStyle = '#0A192F'
      ctx.font = 'bold 14px sans-serif'
      ctx.fillText('HEADQUARTERS', PAD, fy)
      ctx.fillStyle = '#4A5568'
      ctx.font = '14px sans-serif'
      ctx.fillText(c.addressLine1, PAD, fy + 21)
      if (c.addressLine2) ctx.fillText(c.addressLine2, PAD, fy + 40)
    }
    if (show?.footerContact !== false) {
      ctx.textAlign = 'center'
      ctx.fillStyle = '#0A192F'
      ctx.font = 'bold 14px sans-serif'
      ctx.fillText(`DIRECT CONTACT: ${c.contact}`, W / 2, fy)
      ctx.fillStyle = '#4A5568'
      ctx.font = '14px sans-serif'
      ctx.fillText(`${c.phone}  |  ${c.email}`, W / 2, fy + 21)
      ctx.fillStyle = '#144272'
      ctx.font = 'bold 14px sans-serif'
      ctx.fillText(c.website, W / 2, fy + 40)
    }
    if (show?.footerRegulatory !== false) {
      ctx.textAlign = 'right'
      ctx.fillStyle = '#0A192F'
      ctx.font = 'bold 14px sans-serif'
      ctx.fillText('REGULATORY', W - PAD, fy)
      ctx.fillStyle = '#4A5568'
      ctx.font = '14px sans-serif'
      ctx.fillText(`DED License: ${c.tradeLicense}`, W - PAD, fy + 21)
      const reg2 = opts.pageNo && opts.totalPages && show?.pageNumbers !== false
        ? `RERA ORN: ${c.orn}  |  Page ${opts.pageNo} of ${opts.totalPages}`
        : `RERA ORN: ${c.orn}  |  Dubai, UAE`
      ctx.fillText(reg2, W - PAD, fy + 40)
    }
    ctx.restore()
  }

  // 6. Reversed bottom architectural bar
  if (show?.bottomBar !== false) {
    if (imgs.bottomBar) {
      const barH = Math.round(W * (imgs.bottomBar.height / Math.max(1, imgs.bottomBar.width)))
      ctx.drawImage(imgs.bottomBar, 0, topY + H - barH, W, barH)
    } else {
      ctx.fillStyle = '#144272'
      ctx.fillRect(0, topY + H - 22, W * 0.33, 22)
      ctx.fillStyle = '#0A192F'
      ctx.fillRect(W * 0.337, topY + H - 22, W * 0.663, 22)
    }
  }

  return { contentTopY: topY + 214, contentBottomY: topY + H - 160 }
}
