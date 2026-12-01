/**
 * Unified Forensic Dossier & Document Exporters (PDF, Word .docx, and Multi-Page JPEG)
 * Used by:
 *  - Shabib's Workspace Forensic Site Visit / Viewing Dossiers
 *  - Pin-to-Pin Closing Forensic Reports (Off-Plan, Secondary, Handover, Leasing, Property Mgmt)
 *  - Agent Commissions & Agent Expenses Statements
 *  - Word Studio / Legal Templates JPEG export (/api/utilities/word/export-jpeg)
 */
import { createCanvas, loadImage } from '@napi-rs/canvas'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import {
  SWK_COMPANY_ADDRESS,
  SWK_COMPANY_EMAIL,
  SWK_COMPANY_NAME,
  SWK_COMPANY_PHONE,
  SWK_OFFICIAL_WEBSITES_TEXT,
  SWK_RERA_ORN,
  SWK_TRADE_LICENSE,
  corporateFooterDetails,
} from '../../shared/corporate-footer'
import { getSetting, publicSettings } from '../settings'
import {
  buildLetterheadDocxChrome,
  drawLetterheadCanvasChrome,
  drawLetterheadPdfChrome,
  embedPdfLetterheadImages,
  getLetterheadCanvasImages,
} from '../lib/letterhead-assets'
import type { DocumentCustomization } from '../../shared/document-customization'
import { htmlToText } from '../studio/sanitize'
import { forbidden } from '../util'
import type { Ctx } from '../engine'
import { canUseCompanySealDirectly } from '../../shared/swk-staff-access'
import { toPdfSafeText } from './catalog-kit'

const MAX_CONCURRENT_CANVAS = 4
let activeCanvasJobs = 0
const canvasWaiters: Array<() => void> = []

async function withCanvasPermit<T>(fn: () => Promise<T>): Promise<T> {
  if (activeCanvasJobs >= MAX_CONCURRENT_CANVAS) {
    await new Promise<void>(resolve => canvasWaiters.push(resolve))
  }
  activeCanvasJobs++
  try {
    return await fn()
  } finally {
    activeCanvasJobs--
    const next = canvasWaiters.shift()
    if (next) next()
  }
}

function cleanDocxText(s: unknown): string {
  return String(s ?? '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
}

export type ForensicExportFormat = 'pdf' | 'docx' | 'jpeg'

export interface ForensicSection {
  title: string
  pairs?: Array<[string, string]>
  table?: { headers: string[]; rows: string[][] }
  bullets?: string[]
  note?: string
}

export interface StructuredForensicDoc {
  eyebrow: string
  refNo: string
  title: string
  subtitle?: string
  badges?: string[]
  generatedAt?: string
  sections: ForensicSection[]
}

const fmtDateNow = () => new Date().toISOString().slice(0, 10)

function wrapPdf(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const paragraphs = String(text ?? '').split(/\r?\n/)
  const out: string[] = []
  for (const para of paragraphs) {
    const safe = toPdfSafeText(para)
    if (!safe) continue
    const words = safe.split(/\s+/).filter(Boolean)
    let line = ''
    for (const w of words) {
      const cand = line ? `${line} ${w}` : w
      if (font.widthOfTextAtSize(cand, size) <= maxWidth) line = cand
      else {
        if (line) out.push(line)
        line = w
      }
    }
    if (line) out.push(line)
  }
  return out.length ? out : ['-']
}

export async function buildStructuredForensicPdf(doc: StructuredForensicDoc): Promise<Buffer> {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const lhImgs = await embedPdfLetterheadImages(pdf)
  const primary = rgb(10 / 255, 25 / 255, 47 / 255)      // #0A192F Midnight Navy
  const accent = rgb(20 / 255, 66 / 255, 114 / 255)      // #144272 Brand Architectural Blue
  const ink = rgb(26 / 255, 32 / 255, 44 / 255)          // #1A202C
  const muted = rgb(74 / 255, 85 / 255, 104 / 255)       // #4A5568
  const soft = rgb(244 / 255, 247 / 255, 250 / 255)      // #F4F7FA

  const W = 595.28
  const H = 841.89
  const M = 42
  let page = pdf.addPage([W, H])
  let y = H - 108

  const drawTitleHeader = () => {
    // REF / DATE row matching SWK_Properties_Corporate_Letterhead.docx
    page.drawText(toPdfSafeText(`REF: ${doc.refNo}`), { x: M, y, size: 8.5, font: bold, color: accent })
    const dateRight = toPdfSafeText(`DATE: ${doc.generatedAt || fmtDateNow()}`)
    const dw = bold.widthOfTextAtSize(dateRight, 8.5)
    page.drawText(dateRight, { x: W - M - dw, y, size: 8.5, font: bold, color: accent })
    y -= 18

    // Eyebrow + left-bordered Subject/Title callout
    page.drawText(toPdfSafeText(doc.eyebrow.toUpperCase()), { x: M, y, size: 7.8, font: bold, color: accent })
    y -= 16
    const titleLines = wrapPdf(doc.title, bold, 14.5, W - M * 2 - 14).slice(0, 2)
    const blockH = titleLines.length * 18 + (doc.subtitle ? 14 : 4)
    page.drawRectangle({ x: M, y: y - blockH + 12, width: 3, height: blockH, color: accent })
    for (const l of titleLines) {
      page.drawText(l, { x: M + 10, y, size: 14.5, font: bold, color: primary })
      y -= 18
    }
    if (doc.subtitle) {
      page.drawText(toPdfSafeText(doc.subtitle).slice(0, 105), { x: M + 10, y: y + 2, size: 8.5, font, color: muted })
      y -= 14
    }
    y -= 8
  }

  const ensureSpace = (needed: number) => {
    if (y - needed < 78) {
      page = pdf.addPage([W, H])
      y = H - 108
    }
  }

  drawTitleHeader()

  if (doc.badges?.length) {
    let bx = M
    for (const b of doc.badges.slice(0, 5)) {
      const txt = toPdfSafeText(b).slice(0, 28)
      const bw = Math.min(160, bold.widthOfTextAtSize(txt, 7.5) + 14)
      if (bx + bw > W - M) break
      page.drawRectangle({ x: bx, y: y - 4, width: bw, height: 16, color: soft, borderColor: accent, borderWidth: 0.7 })
      page.drawText(txt, { x: bx + 7, y: y + 1, size: 7.5, font: bold, color: primary })
      bx += bw + 6
    }
    y -= 24
  }

  for (const sec of doc.sections) {
    ensureSpace(44)
    page.drawRectangle({ x: M, y: y - 4, width: W - M * 2, height: 20, color: primary })
    page.drawRectangle({ x: M, y: y - 4, width: 4, height: 20, color: accent })
    page.drawText(toPdfSafeText(sec.title.toUpperCase()), { x: M + 10, y: y + 2, size: 9, font: bold, color: rgb(1, 1, 1) })
    y -= 24

    if (sec.pairs?.length) {
      const colW = (W - M * 2 - 10) / 2
      for (let i = 0; i < sec.pairs.length; i += 2) {
        const left = sec.pairs[i]!
        const right = sec.pairs[i + 1]
        const lValLines = wrapPdf(left[1] || '—', font, 8.5, colW - 12).slice(0, 3)
        const rValLines = right ? wrapPdf(right[1] || '—', font, 8.5, colW - 12).slice(0, 3) : []
        const rowH = Math.max(26, Math.max(lValLines.length, rValLines.length) * 11 + 15)
        ensureSpace(rowH + 4)

        page.drawRectangle({ x: M, y: y - rowH + 12, width: colW, height: rowH, color: soft })
        page.drawText(toPdfSafeText(left[0]).slice(0, 40), { x: M + 6, y: y + 1, size: 7, font: bold, color: accent })
        let ly = y - 10
        for (const vl of lValLines) {
          page.drawText(vl, { x: M + 6, y: ly, size: 8.5, font, color: ink })
          ly -= 11
        }
        if (right) {
          const rx = M + colW + 10
          page.drawRectangle({ x: rx, y: y - rowH + 12, width: colW, height: rowH, color: soft })
          page.drawText(toPdfSafeText(right[0]).slice(0, 40), { x: rx + 6, y: y + 1, size: 7, font: bold, color: accent })
          let ry = y - 10
          for (const vr of rValLines) {
            page.drawText(vr, { x: rx + 6, y: ry, size: 8.5, font, color: ink })
            ry -= 11
          }
        }
        y -= rowH + 4
      }
    }

    if (sec.table && sec.table.headers.length > 0) {
      const cols = sec.table.headers.length
      const cw = (W - M * 2) / cols
      ensureSpace(26)
      page.drawRectangle({ x: M, y: y - 4, width: W - M * 2, height: 18, color: rgb(232 / 255, 240 / 255, 247 / 255) })
      sec.table.headers.forEach((h, ci) => {
        page.drawText(toPdfSafeText(h).slice(0, Math.max(10, Math.floor(cw / 5.2))), {
          x: M + ci * cw + 4,
          y: y + 1,
          size: 7.5,
          font: bold,
          color: primary,
        })
      })
      y -= 20
      for (let ri = 0; ri < sec.table.rows.length; ri++) {
        const row = sec.table.rows[ri]!
        ensureSpace(20)
        if (ri % 2 === 1) page.drawRectangle({ x: M, y: y - 4, width: W - M * 2, height: 16, color: soft })
        row.forEach((cell, ci) => {
          page.drawText(toPdfSafeText(cell || '—').slice(0, Math.max(12, Math.floor(cw / 4.8))), {
            x: M + ci * cw + 4,
            y: y,
            size: 7.5,
            font,
            color: ink,
          })
        })
        y -= 17
      }
      y -= 6
    }

    if (sec.bullets?.length) {
      for (const b of sec.bullets) {
        const lines = wrapPdf(`* ${b}`, font, 8.5, W - M * 2 - 12).slice(0, 3)
        ensureSpace(lines.length * 12 + 4)
        for (const l of lines) {
          page.drawText(l, { x: M + 6, y, size: 8.5, font, color: ink })
          y -= 12
        }
      }
      y -= 4
    }

    if (sec.note) {
      const lines = wrapPdf(sec.note, font, 8.5, W - M * 2 - 12).slice(0, 12)
      ensureSpace(lines.length * 12 + 8)
      for (const l of lines) {
        page.drawText(l, { x: M + 6, y, size: 8.5, font, color: ink })
        y -= 12
      }
      y -= 6
    }
    y -= 6
  }

  const pages = pdf.getPages()
  pages.forEach((p, idx) =>
    drawLetterheadPdfChrome(p, { regular: font, bold }, lhImgs, {
      pageNo: idx + 1,
      totalPages: pages.length,
      marginX: M,
    }),
  )
  return Buffer.from(await pdf.save())
}

export async function buildStructuredForensicDocx(doc: StructuredForensicDoc): Promise<Buffer> {
  const children: any[] = [
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({ text: cleanDocxText(doc.eyebrow).toUpperCase(), bold: true, size: 18, color: '144272', font: 'Lato' }),
        new TextRun({ text: cleanDocxText(`   |   REF: ${doc.refNo}   |   ${doc.generatedAt || fmtDateNow()}`), size: 18, color: '4A5568', font: 'Lato' }),
      ],
    }),
    new Paragraph({
      spacing: { after: 80 },
      border: { left: { color: '144272', size: 18, style: BorderStyle.SINGLE, space: 8 } },
      children: [new TextRun({ text: cleanDocxText(doc.title), bold: true, size: 30, color: '0A192F', font: 'Lato' })],
    }),
  ]
  if (doc.subtitle) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [new TextRun({ text: cleanDocxText(doc.subtitle), size: 20, color: '4A5568', font: 'Lato' })],
      }),
    )
  }
  if (doc.badges?.length) {
    children.push(
      new Paragraph({
        spacing: { after: 140 },
        children: [new TextRun({ text: cleanDocxText(doc.badges.join('  •  ')), bold: true, size: 18, color: '144272', font: 'Lato' })],
      }),
    )
  }

  for (const sec of doc.sections) {
    children.push(
      new Paragraph({
        spacing: { before: 180, after: 80 },
        border: { bottom: { color: '144272', size: 8, style: BorderStyle.SINGLE, space: 4 } },
        children: [new TextRun({ text: cleanDocxText(sec.title).toUpperCase(), bold: true, size: 22, color: '0A192F', font: 'Lato' })],
      }),
    )

    if (sec.pairs?.length) {
      const rows = sec.pairs.map(
        ([k, v]) =>
          new TableRow({
            children: [
              new TableCell({
                width: { size: 32, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: cleanDocxText(k), bold: true, size: 18, color: '144272', font: 'Lato' })] })],
              }),
              new TableCell({
                width: { size: 68, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: cleanDocxText(v || '—'), size: 18, color: '1A202C', font: 'Lato' })] })],
              }),
            ],
          }),
      )
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }))
    }

    if (sec.table && sec.table.headers.length > 0) {
      const headerRow = new TableRow({
        tableHeader: true,
        children: sec.table.headers.map(
          h =>
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: cleanDocxText(h), bold: true, size: 17, color: '0A192F', font: 'Lato' })] })],
            }),
        ),
      })
      const dataRows = sec.table.rows.map(
        r =>
          new TableRow({
            children: r.map(
              c =>
                new TableCell({
                  children: [new Paragraph({ children: [new TextRun({ text: cleanDocxText(c || '—'), size: 17, font: 'Lato' })] })],
                }),
            ),
          }),
      )
      children.push(
        new Paragraph({ spacing: { before: 80, after: 40 }, children: [] }),
        new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [headerRow, ...dataRows] }),
      )
    }

    if (sec.bullets?.length) {
      for (const b of sec.bullets) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [new TextRun({ text: cleanDocxText(`• ${b}`), size: 18, font: 'Lato' })],
          }),
        )
      }
    }
    if (sec.note) {
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 80 },
          children: [new TextRun({ text: cleanDocxText(sec.note), size: 18, font: 'Lato' })],
        }),
      )
    }
  }

  const { headers, footers } = buildLetterheadDocxChrome({ includeLetterhead: true })
  const document = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1800, right: 1134, bottom: 1600, left: 1134, header: 420, footer: 380 },
          },
        },
        headers,
        footers,
        children,
      },
    ],
  })
  return Buffer.from(await Packer.toBuffer(document))
}

function wrapCanvasLines(ctx: any, text: string, maxW: number): string[] {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  if (!words.length) return ['']
  const out: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width <= maxW) line = test
    else {
      if (line) out.push(line)
      line = w
    }
  }
  if (line) out.push(line)
  return out
}

export async function buildStructuredForensicJpeg(doc: StructuredForensicDoc): Promise<Buffer> {
  return withCanvasPermit(async () => buildStructuredForensicJpegInner(doc))
}

async function buildStructuredForensicJpegInner(doc: StructuredForensicDoc): Promise<Buffer> {
  const lines: Array<{ kind: 'sec' | 'pair' | 'row' | 'text'; text: string; sub?: string }> = []
  for (const sec of doc.sections) {
    lines.push({ kind: 'sec', text: sec.title.toUpperCase() })
    for (const [k, v] of sec.pairs || []) {
      lines.push({ kind: 'pair', text: k, sub: v || '—' })
    }
    if (sec.table && sec.table.headers.length) {
      lines.push({ kind: 'row', text: sec.table.headers.join('  |  ') })
      for (const r of sec.table.rows) lines.push({ kind: 'text', text: r.map(c => c || '—').join('  |  ') })
    }
    for (const b of sec.bullets || []) lines.push({ kind: 'text', text: `• ${b}` })
    if (sec.note) lines.push({ kind: 'text', text: sec.note })
  }

  const W = 1240
  const PAD = 60
  const lineH = 30

  // Measure true height before creating final canvas so no lines or long notes get clipped
  const measureCanvas = createCanvas(W, 120)
  const mctx = measureCanvas.getContext('2d')
  let measuredH = 262 + (doc.badges?.length ? 40 : 0)
  const prewrapped: Array<
    | { kind: 'sec'; text: string }
    | { kind: 'pair'; label: string; valLines: string[] }
    | { kind: 'row'; text: string }
    | { kind: 'text'; textLines: string[] }
  > = []

  for (const item of lines) {
    if (item.kind === 'sec') {
      prewrapped.push({ kind: 'sec', text: item.text })
      measuredH += 44
    } else if (item.kind === 'pair') {
      mctx.font = '18px sans-serif'
      const valLines = wrapCanvasLines(mctx, String(item.sub || '—'), W - PAD * 2 - 345)
      prewrapped.push({ kind: 'pair', label: item.text, valLines })
      measuredH += Math.max(38, valLines.length * 26 + 14)
    } else if (item.kind === 'row') {
      prewrapped.push({ kind: 'row', text: item.text })
      measuredH += 36
    } else {
      mctx.font = '18px sans-serif'
      const textLines: string[] = []
      for (const para of String(item.text || '').split(/\r?\n/)) {
        const t = para.trim()
        if (!t) continue
        textLines.push(...wrapCanvasLines(mctx, t, W - PAD * 2 - 20))
      }
      prewrapped.push({ kind: 'text', textLines: textLines.length ? textLines : ['—'] })
      measuredH += Math.max(1, textLines.length) * lineH + 10
    }
  }

  const estH = Math.min(1754 * 8, Math.max(1754, measuredH + 260))
  const canvas = createCanvas(W, estH)
  const ctx = canvas.getContext('2d')
  const lhImgs = await getLetterheadCanvasImages()

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, W, estH)

  const { contentTopY, contentBottomY } = drawLetterheadCanvasChrome(ctx, lhImgs, {
    topY: 0,
    pageW: W,
    pageH: estH,
    padX: PAD,
    pageNo: 1,
    totalPages: 1,
  })

  // REF / DATE row
  let y = contentTopY + 12
  ctx.fillStyle = '#144272'
  ctx.font = 'bold 18px sans-serif'
  ctx.fillText(`REF: ${doc.refNo}`, PAD, y)
  const refDateTxt = `DATE: ${doc.generatedAt || fmtDateNow()}`
  ctx.fillText(refDateTxt, W - PAD - ctx.measureText(refDateTxt).width, y)
  y += 34

  // Eyebrow + left-bordered Title callout
  ctx.fillStyle = '#144272'
  ctx.font = 'bold 16px sans-serif'
  ctx.fillText(doc.eyebrow.toUpperCase(), PAD, y)
  y += 34

  ctx.fillStyle = '#0A192F'
  ctx.font = 'bold 34px sans-serif'
  const titleLines = wrapCanvasLines(ctx, doc.title, W - PAD * 2 - 22).slice(0, 2)
  const titleBlockH = titleLines.length * 42 + (doc.subtitle ? 26 : 6)
  ctx.fillStyle = '#144272'
  ctx.fillRect(PAD, y - 30, 6, titleBlockH)
  ctx.fillStyle = '#0A192F'
  for (const tl of titleLines) {
    ctx.fillText(tl, PAD + 20, y)
    y += 42
  }
  if (doc.subtitle) {
    ctx.fillStyle = '#4A5568'
    ctx.font = '19px sans-serif'
    ctx.fillText(doc.subtitle.slice(0, 105), PAD + 20, y - 4)
    y += 28
  }
  y += 14

  if (doc.badges?.length) {
    ctx.font = 'bold 17px sans-serif'
    ctx.fillStyle = '#144272'
    ctx.fillText(doc.badges.join('   •   ').slice(0, 110), PAD, y)
    y += 38
  }

  for (const item of prewrapped) {
    if (y > contentBottomY - 20) break
    if (item.kind === 'sec') {
      y += 10
      ctx.fillStyle = '#0A192F'
      ctx.fillRect(PAD, y - 26, W - PAD * 2, 38)
      ctx.fillStyle = '#144272'
      ctx.fillRect(PAD, y - 26, 8, 38)
      ctx.fillStyle = '#FFFFFF'
      ctx.font = 'bold 19px sans-serif'
      ctx.fillText(item.text, PAD + 18, y)
      y += 30
    } else if (item.kind === 'pair') {
      const boxH = Math.max(34, item.valLines.length * 26 + 10)
      ctx.fillStyle = '#F4F7FA'
      ctx.fillRect(PAD, y - 22, W - PAD * 2, boxH)
      ctx.fillStyle = '#144272'
      ctx.font = 'bold 17px sans-serif'
      ctx.fillText(`${item.label}:`, PAD + 12, y)
      ctx.fillStyle = '#1A202C'
      ctx.font = '18px sans-serif'
      item.valLines.forEach((vl, vi) => {
        if (y + vi * 26 <= contentBottomY - 20) ctx.fillText(vl, PAD + 330, y + vi * 26)
      })
      y += boxH + 4
    } else if (item.kind === 'row') {
      ctx.fillStyle = '#E8F0F7'
      ctx.fillRect(PAD, y - 22, W - PAD * 2, 32)
      ctx.fillStyle = '#0A192F'
      ctx.font = 'bold 16px sans-serif'
      ctx.fillText(item.text.slice(0, 115), PAD + 10, y)
      y += 34
    } else {
      ctx.fillStyle = '#1A202C'
      ctx.font = '18px sans-serif'
      for (const wl of item.textLines) {
        if (y > contentBottomY - 20) break
        ctx.fillText(wl, PAD + 10, y)
        y += lineH
      }
      y += 6
    }
  }

  return canvas.toBuffer('image/jpeg', 90)
}

export async function exportStructuredDossier(
  doc: StructuredForensicDoc,
  format: ForensicExportFormat,
): Promise<{ buffer: Buffer; mime: string; ext: string }> {
  if (format === 'docx') {
    return {
      buffer: await buildStructuredForensicDocx(doc),
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ext: 'docx',
    }
  }
  if (format === 'jpeg') {
    return {
      buffer: await buildStructuredForensicJpeg(doc),
      mime: 'image/jpeg',
      ext: 'jpg',
    }
  }
  return {
    buffer: await buildStructuredForensicPdf(doc),
    mime: 'application/pdf',
    ext: 'pdf',
  }
}

function decodeHtmlEntities(s: string): string {
  const safeCodePoint = (code: number) =>
    Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code)
      : ''
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d{1,7});/g, (_m, n) => safeCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]{1,6});/gi, (_m, hex) => safeCodePoint(parseInt(hex, 16)))
}

type WordBlock =
  | { kind: 'h1' | 'h2' | 'h3'; text: string }
  | { kind: 'table_row'; cells: string[]; header: boolean }
  | { kind: 'bullet'; text: string }
  | { kind: 'para'; text: string }
  | { kind: 'rule' }

const MAX_WORD_HTML_CHARS = 512 * 1024
const MAX_WORD_HTML_DEPTH = 20

function parseWordHtmlBlocks(rawHtml: string, depth = 0): WordBlock[] {
  const bounded = depth === 0 ? String(rawHtml || '').slice(0, MAX_WORD_HTML_CHARS) : String(rawHtml || '')
  const cleaned = bounded
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
  const blocks: WordBlock[] = []

  // First extract block-level elements in document order
  const tokenRe = /<(h[1-3]|tr|li|p|div|hr)\b[^>]*>([\s\S]*?)<\/\1>|<hr\b[^>]*\/?>/gi
  const stripInline = (s: string) =>
    decodeHtmlEntities(s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
      .replace(/[ \t]+/g, ' ')
      .trim()

  let matchedAny = false
  let m: RegExpExecArray | null
  while ((m = tokenRe.exec(cleaned)) !== null) {
    matchedAny = true
    const tag = (m[1] || 'hr').toLowerCase()
    const inner = m[2] || ''
    if (tag === 'hr') {
      blocks.push({ kind: 'rule' })
      continue
    }
    // Skip wrapper <div> elements that contain nested block tags so we don't duplicate child blocks (bounded recursion depth)
    if (tag === 'div' && depth < MAX_WORD_HTML_DEPTH && /<(h[1-3]|tr|li|p|table|ul|ol|div)\b/i.test(inner)) {
      const innerBlocks = parseWordHtmlBlocks(inner, depth + 1)
      blocks.push(...innerBlocks)
      continue
    }
    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const t = stripInline(inner).replace(/\n+/g, ' ')
      if (t) blocks.push({ kind: tag, text: t })
      continue
    }
    if (tag === 'tr') {
      const cells: string[] = []
      let isHeader = false
      const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi
      let cm: RegExpExecArray | null
      while ((cm = cellRe.exec(inner)) !== null) {
        if (cm[1]!.toLowerCase() === 'th') isHeader = true
        cells.push(stripInline(cm[2] || '').replace(/\n+/g, ' '))
      }
      if (cells.some(Boolean)) blocks.push({ kind: 'table_row', cells, header: isHeader })
      continue
    }
    if (tag === 'li') {
      const t = stripInline(inner).replace(/\n+/g, ' ')
      if (t) blocks.push({ kind: 'bullet', text: t })
      continue
    }
    // p or leaf div
    const txt = stripInline(inner)
    for (const ln of txt.split(/\r?\n/)) {
      const s = ln.trim()
      if (s) blocks.push({ kind: 'para', text: s })
    }
  }

  if (!matchedAny) {
    const fallback = htmlToText(rawHtml || '')
    for (const ln of fallback.split(/\r?\n/)) {
      const s = ln.trim()
      if (s) blocks.push({ kind: 'para', text: s })
    }
  }
  return blocks
}

/**
 * Multi-page A4 JPEG renderer for Word Studio & Legal Forms (A2A, LOI, Tenancy, Ejari, NOC, Agreements).
 * Preserves HTML headings, tables, bullet lists, and paragraphs, and paginates dynamically by true pixel height
 * (up to 8 vertical A4 pages @ 1240x1754) with official SWK Corporate Letterhead on every page.
 */
export async function renderWordHtmlToJpegBuffer(opts: {
  title: string
  html_content: string
  rtl?: boolean
  include_letterhead?: boolean
  include_seal?: boolean
  include_signature?: boolean
  customization?: DocumentCustomization
  ctx?: Ctx
  seal_approved?: boolean
}): Promise<Buffer> {
  if ((opts.include_seal || opts.include_signature) && opts.ctx && !opts.ctx.system) {
    const allowed = canUseCompanySealDirectly(opts.ctx.user) || opts.seal_approved === true
    if (!allowed) {
      throw forbidden('Only authorized Owner or approved seal requests may stamp company seal or signature')
    }
  }
  return withCanvasPermit(async () => renderWordHtmlToJpegBufferInner(opts))
}

async function renderWordHtmlToJpegBufferInner(opts: {
  title: string
  html_content: string
  rtl?: boolean
  include_letterhead?: boolean
  include_seal?: boolean
  include_signature?: boolean
  customization?: DocumentCustomization
}): Promise<Buffer> {
  const blocks = parseWordHtmlBlocks(opts.html_content || '')
  if (!blocks.length) blocks.push({ kind: 'para', text: opts.title || 'SWK Document' })

  const W = 1240
  const PAGE_H = 1754
  const PAD = 74
  const CONTENT_W = W - PAD * 2

  const scratch = createCanvas(W, 120)
  const sctx = scratch.getContext('2d')

  type DrawOp =
    | { kind: 'heading'; text: string; font: string; height: number; topGap: number }
    | { kind: 'table_row'; cells: string[]; header: boolean; linesPerCell: string[][]; height: number }
    | { kind: 'line'; text: string; font: string; indent: number; height: number; color: string }
    | { kind: 'rule'; height: number }
    | { kind: 'spacer'; height: number }

  const ops: DrawOp[] = []
  for (const b of blocks) {
    if (b.kind === 'rule') {
      ops.push({ kind: 'rule', height: 22 })
    } else if (b.kind === 'h1' || b.kind === 'h2' || b.kind === 'h3') {
      const font = b.kind === 'h1' ? 'bold 26px sans-serif' : b.kind === 'h2' ? 'bold 23px sans-serif' : 'bold 20px sans-serif'
      const lh = b.kind === 'h1' ? 36 : b.kind === 'h2' ? 32 : 28
      sctx.font = font
      const ls = wrapCanvasLines(sctx, b.text, CONTENT_W)
      ls.forEach((l, i) => ops.push({ kind: 'heading', text: l, font, height: lh, topGap: i === 0 ? 12 : 0 }))
      ops.push({ kind: 'spacer', height: 6 })
    } else if (b.kind === 'table_row') {
      const colCount = Math.max(1, Math.min(6, b.cells.length))
      const colW = Math.floor((CONTENT_W - 16) / colCount) - 14
      sctx.font = b.header ? 'bold 18px sans-serif' : '18px sans-serif'
      const linesPerCell = b.cells.slice(0, colCount).map(c => wrapCanvasLines(sctx, c || '—', Math.max(80, colW)))
      const maxLines = Math.max(1, ...linesPerCell.map(l => l.length))
      ops.push({ kind: 'table_row', cells: b.cells.slice(0, colCount), header: b.header, linesPerCell, height: maxLines * 25 + 16 })
    } else if (b.kind === 'bullet') {
      sctx.font = '20px sans-serif'
      const ls = wrapCanvasLines(sctx, `•  ${b.text}`, CONTENT_W - 18)
      for (const l of ls) ops.push({ kind: 'line', text: l, font: '20px sans-serif', indent: 14, height: 29, color: '#1A202C' })
      ops.push({ kind: 'spacer', height: 4 })
    } else {
      sctx.font = '20px sans-serif'
      const ls = wrapCanvasLines(sctx, b.text, CONTENT_W)
      for (const l of ls) ops.push({ kind: 'line', text: l, font: '20px sans-serif', indent: 0, height: 29, color: '#1A202C' })
      ops.push({ kind: 'spacer', height: 8 })
    }
  }

  // Dynamic cursor-based pagination (zero dropped lines, up to 8 vertical A4 pages)
  sctx.font = 'bold 28px sans-serif'
  const titleLines = wrapCanvasLines(sctx, opts.title || 'SWK Properties Document', CONTENT_W - 22).slice(0, 2)
  const firstPageStart = (opts.include_letterhead !== false ? 236 : 72) + titleLines.length * 38 + 26
  const nextPageStart = opts.include_letterhead !== false ? 230 : 72
  const bottomLimit = (isLastCandidate: boolean) => PAGE_H - (isLastCandidate && (opts.include_seal || opts.include_signature) ? 290 : 175)

  const pages: DrawOp[][] = [[]]
  let curY = firstPageStart
  for (const op of ops) {
    const needH = op.height + (op.kind === 'heading' ? op.topGap : 0)
    if (curY + needH > PAGE_H - 175 && pages[pages.length - 1]!.length > 0) {
      if (pages.length >= 8) break
      pages.push([])
      curY = nextPageStart
    }
    pages[pages.length - 1]!.push(op)
    curY += needH
  }
  if ((opts.include_seal || opts.include_signature) && curY > bottomLimit(true) && pages.length < 8) {
    pages.push([])
  }

  const totalPages = Math.max(1, pages.length)
  const totalH = PAGE_H * totalPages
  const canvas = createCanvas(W, totalH)
  const ctx = canvas.getContext('2d')
  const lhImgs = opts.include_letterhead !== false ? await getLetterheadCanvasImages() : null

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, W, totalH)

  for (let p = 0; p < totalPages; p++) {
    const topY = p * PAGE_H
    if (p > 0) {
      ctx.fillStyle = '#D5E3EE'
      ctx.fillRect(0, topY, W, 2)
    }

    let y = topY + 72
    if (opts.include_letterhead !== false && lhImgs) {
      const chrome = drawLetterheadCanvasChrome(ctx, lhImgs, {
        topY,
        pageW: W,
        pageH: PAGE_H,
        padX: PAD,
        pageNo: p + 1,
        totalPages,
        customization: opts.customization,
      })
      y = chrome.contentTopY + 12
    }

    if (p === 0) {
      ctx.fillStyle = '#144272'
      ctx.fillRect(PAD, y - 24, 5, titleLines.length * 38 + 6)
      ctx.fillStyle = '#0A192F'
      ctx.font = 'bold 28px sans-serif'
      for (const tl of titleLines) {
        ctx.fillText(tl, PAD + 18, y)
        y += 38
      }
      y += 18
    }

    for (const op of pages[p]!) {
      if (op.kind === 'spacer') {
        y += op.height
      } else if (op.kind === 'rule') {
        ctx.fillStyle = '#D5E3EE'
        ctx.fillRect(PAD, y - 8, CONTENT_W, 2)
        y += op.height
      } else if (op.kind === 'heading') {
        y += op.topGap
        ctx.fillStyle = '#0A192F'
        ctx.font = op.font
        if (opts.rtl) {
          const tw = ctx.measureText(op.text).width
          ctx.fillText(op.text, Math.max(PAD, W - PAD - tw), y)
        } else {
          ctx.fillText(op.text, PAD, y)
        }
        y += op.height
      } else if (op.kind === 'table_row') {
        const colCount = op.linesPerCell.length
        const colW = Math.floor(CONTENT_W / colCount)
        ctx.fillStyle = op.header ? '#0A192F' : '#F4F7FA'
        ctx.fillRect(PAD, y - 20, CONTENT_W, op.height)
        ctx.strokeStyle = '#D5E3EE'
        ctx.lineWidth = 1
        ctx.strokeRect(PAD, y - 20, CONTENT_W, op.height)
        ctx.font = op.header ? 'bold 18px sans-serif' : '18px sans-serif'
        ctx.fillStyle = op.header ? '#FFFFFF' : '#1A202C'
        op.linesPerCell.forEach((cellLines, ci) => {
          const cx = PAD + ci * colW + 10
          if (ci > 0) {
            ctx.beginPath()
            ctx.moveTo(PAD + ci * colW, y - 20)
            ctx.lineTo(PAD + ci * colW, y - 20 + op.height)
            ctx.stroke()
          }
          cellLines.forEach((cl, li) => {
            ctx.fillText(cl, cx, y + 2 + li * 25)
          })
        })
        y += op.height + 2
      } else {
        ctx.fillStyle = op.color
        ctx.font = op.font
        if (opts.rtl) {
          const tw = ctx.measureText(op.text).width
          ctx.fillText(op.text, Math.max(PAD, W - PAD - op.indent - tw), y)
        } else {
          ctx.fillText(op.text, PAD + op.indent, y)
        }
        y += op.height
      }
    }

    // Optional authorized seal & signature on final page
    if (p === totalPages - 1 && (opts.include_seal || opts.include_signature) && opts.customization?.show?.issuanceNotice !== false) {
      let sx = PAD
      const sy = topY + PAGE_H - 275
      for (const [enabled, key, w, h] of [
        [opts.include_signature, 'document_signature', 180, 72],
        [opts.include_seal, 'document_seal', 110, 110],
      ] as const) {
        if (!enabled) continue
        const raw = String(getSetting(key) || '')
        const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw)
        if (!m) continue
        try {
          const img = await loadImage(Buffer.from(m[2]!, 'base64'))
          ctx.drawImage(img, sx, sy, w, h)
          sx += w + 28
        } catch {
          /* ignore malformed stamp data */
        }
      }
    }
  }

  return canvas.toBuffer('image/jpeg', 90)
}
