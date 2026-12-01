import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createCanvas } from '@napi-rs/canvas'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
} from 'docx'
import { htmlToContent } from 'docx/html'
import mammoth from 'mammoth'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import sanitizeHtml from 'sanitize-html'
import { z } from 'zod'
import { corporateFooterDetails, letterheadAddressLines } from '../../shared/corporate-footer'
import { LETTERHEAD_PAGE, LETTERHEAD_STYLES, embedLetterheadArt, letterheadFooter, letterheadHeader } from '../domain/letterhead-docx'
import { ENTITIES } from '../../shared/entities'
import { looksLikeHtml, markdownToHtml } from '../../shared/studio-html'
import { canAccessCrmVault, canAccessDocumentTemplates, canUseCompanySealDirectly } from '../../shared/swk-staff-access'
import { assertSealOrSignatureAuthorized, computeSealContentHash } from './seal-approvals'
import { getUserQuotaStatus, omniChat, omniConfigured, recordUserUsage } from '../ai/omni-router'
import { scrubSensitivePii } from '../ai/pii-shield'
import { inDemo, q } from '../db'
import { getDef, getRecord, type Ctx, type SessionUser } from '../engine'
import { extractText } from '../ocr'
import { getSetting, publicSettings } from '../settings'
import { htmlToText, STUDIO_CLASSES } from '../studio/sanitize'
import { renderWordHtmlToJpegBuffer } from '../domain/forensic-exports'
import { bad, forbidden, HttpError, notFound, nowIso, todayStr } from '../util'
import { idOf } from './helpers'

const MAX_HTML = 4_000_000
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
const MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024
const MAX_DOCX_ENTRIES = 500
const MAX_PDF_PAGES = 60
const MAX_PDF_LINES = 2500
const MAX_UNICODE_PNG_LINES = 800
const MAX_WATERMARK_PDF_PAGES = 250
const MAX_TRANSLATE_DOC_CHARS = 60_000

const SOURCE_LANGS = ['auto', 'en', 'ar', 'hi', 'ur', 'ru', 'zh', 'fr', 'es', 'fa'] as const
const TARGET_LANGS = ['en', 'ar', 'hi', 'ur', 'ru', 'zh', 'fr', 'es', 'fa'] as const
const TONES = ['legal_rera', 'whatsapp_client', 'executive_email', 'property_listing'] as const
const RTL_LANGS = new Set<string>(['ar', 'ur', 'fa'])

const LANG_NAMES: Record<string, string> = {
  auto: 'Auto-Detect',
  en: 'English',
  ar: 'Arabic',
  hi: 'Hindi',
  ur: 'Urdu',
  ru: 'Russian',
  zh: 'Chinese (Simplified)',
  fr: 'French',
  es: 'Spanish',
  fa: 'Persian (Farsi)',
}

const TONE_INSTRUCTIONS: Record<(typeof TONES)[number], string> = {
  legal_rera: 'Use formal, unambiguous UAE RERA / Dubai Land Department legal & statutory contract register.',
  whatsapp_client: 'Use polite, warm, clear, and concise client-ready WhatsApp messaging style.',
  executive_email: 'Use polished, executive Dubai real estate brokerage business email register.',
  property_listing: 'Use compelling, accurate Dubai luxury real estate portal listing copy without inventing specs.',
}

export const UAE_REAL_ESTATE_GLOSSARY: readonly { term: string; note: string }[] = [
  { term: 'Ejari', note: 'Mandatory RERA tenancy registration system (إيجاري)' },
  { term: 'Oqood', note: 'DLD off-plan interim sale registration portal (عقود)' },
  { term: 'Form A', note: 'RERA Seller-Broker Listing Agreement (نموذج أ)' },
  { term: 'Form B', note: 'RERA Buyer-Broker Representation Agreement (نموذج ب)' },
  { term: 'Form F', note: 'RERA Unified Sale Contract / MOU (نموذج ف / مذكرة تفاهم)' },
  { term: 'Form I', note: 'RERA Agent-to-Agent Co-Brokering Agreement (نموذج آي)' },
  { term: 'RERA', note: 'Real Estate Regulatory Agency (مؤسسة التنظيم العقاري)' },
  { term: 'DLD Trustee', note: 'Dubai Land Department Registration Trustee Office (أمين التسجيل العقاري)' },
  { term: 'Trakheesi', note: 'DLD Advertising Permit System (تراخيصي)' },
  { term: 'Makani', note: 'Dubai 10-digit smart geographic addressing number (مكاني)' },
  { term: 'NOC', note: 'Developer No Objection Certificate (شهادة عدم ممانعة)' },
  { term: 'Escrow', note: 'RERA regulated project Escrow Account (حساب الضمان العقاري)' },
  { term: 'PDC', note: 'Post-Dated Cheque (شيك مؤجل الدفع)' },
  { term: 'Golden Visa', note: 'UAE 10-Year Property Investor Residence Visa (الإقامة الذهبية)' },
]

const WORD_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup',
    'ul', 'ol', 'li',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col',
    'div', 'span', 'blockquote', 'hr', 'a', 'img', 'small', 'section', 'figure', 'figcaption',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height'],
    td: ['colspan', 'rowspan', 'style', 'class', 'dir', 'lang'],
    th: ['colspan', 'rowspan', 'style', 'class', 'dir', 'lang'],
    col: ['span', 'style'],
    table: ['class', 'style', 'dir', 'lang'],
    '*': ['class', 'style', 'dir', 'lang'],
  },
  allowedClasses: { '*': STUDIO_CLASSES },
  allowedStyles: {
    '*': {
      'text-align': [/^(left|right|center|justify|start|end)$/],
      'vertical-align': [/^(top|middle|bottom)$/],
      direction: [/^(ltr|rtl)$/],
      width: [/^\d{1,3}(\.\d{1,2})?%$/],
      'text-decoration': [/^(underline|line-through|none)$/],
      'font-weight': [/^(normal|bold|[1-9]00)$/],
      'font-style': [/^(normal|italic)$/],
    },
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['data'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed', 'svg', 'math'],
  transformTags: {
    a: (_tag, attribs) => ({
      tagName: 'a',
      attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer' },
    }),
    img: (_tag, attribs) => {
      const src = String(attribs.src ?? '')
      const ok =
        /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(src) ||
        (!src.includes('..') && /^\/brand\/[\w-]+(?:\/[\w.-]+)*$/.test(src))
      const out: Record<string, string> = ok ? { ...attribs, src } : { alt: String(attribs.alt ?? '') }
      return { tagName: 'img', attribs: out }
    },
  },
  exclusiveFilter: frame => frame.tag === 'img' && !frame.attribs.src,
}

export function cleanWordHtml(raw: unknown): string {
  const s = String(raw ?? '')
  if (s.length > MAX_HTML) throw bad('Document HTML exceeds maximum allowed size (4 MB)')
  return sanitizeHtml(s, WORD_SANITIZE_OPTIONS).trim()
}

function stripOutOfRangeCodePointEntities(html: string): string {
  return html
    .replace(/&#(\d+);/g, (m, dec) => {
      const code = Number(dec)
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? m : ''
    })
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => {
      const code = parseInt(hex, 16)
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? m : ''
    })
}

function requireStaff(req: FastifyRequest): SessionUser {
  if (!req.user || req.user.party_id) throw forbidden('This area is for company staff')
  return req.user
}

function assertValidWordLink(ctx: Ctx, linkedEntity: string | null | undefined, linkedId: number | null | undefined): void {
  const ent = linkedEntity ? String(linkedEntity).trim() : ''
  if (!ent && linkedId == null) return
  if (!ent && linkedId != null) throw bad('linked_entity is required when linked_id is provided')
  if (!Object.hasOwn(ENTITIES, ent)) throw bad(`Unknown linked entity "${ent}"`)
  if (linkedId == null || !Number.isInteger(linkedId) || linkedId <= 0) {
    throw bad('linked_id must be a positive integer when linked_entity is provided')
  }
  getRecord(getDef(ent), linkedId, ctx, { children: false })
}

function assertSealAllowed(
  user: SessionUser,
  includeSeal: boolean | undefined,
  includeSignature: boolean | undefined,
  sourceId?: number | null,
  contentHash?: string | null,
): void {
  if (!includeSeal && !includeSignature) return
  assertSealOrSignatureAuthorized(user, {
    sourceType: 'word',
    sourceId: sourceId ?? null,
    sourceEntity: 'word_documents',
    contentHash: contentHash ?? null,
    needSeal: Boolean(includeSeal),
    needSignature: Boolean(includeSignature),
  })
}

function safeFilename(title: string, ext: string): string {
  const base = String(title || 'swk-document')
    .replace(/[^\w.\- ]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'swk-document'
  return `${base}.${ext.replace(/^\./, '')}`
}

function parseDataImageSetting(key: 'document_seal' | 'document_signature'): { type: 'png' | 'jpg'; buf: Buffer } | null {
  const raw = String(getSetting(key) || '')
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw)
  if (!m) return null
  try {
    const buf = Buffer.from(m[2]!, 'base64')
    if (!buf.length) return null
    return { type: m[1] === 'png' ? 'png' : 'jpg', buf }
  } catch {
    return null
  }
}

function parseSealImage(): { type: 'png' | 'jpg'; buf: Buffer } | null {
  return parseDataImageSetting('document_seal')
}

function parseSignatureImage(): { type: 'png' | 'jpg'; buf: Buffer } | null {
  return parseDataImageSetting('document_signature')
}

function shapeWordRow(r: any) {
  return {
    id: r.id,
    user_id: r.user_id,
    title: r.title,
    html_content: r.html_content ?? '',
    rtl: Boolean(r.rtl),
    include_letterhead: Boolean(r.include_letterhead),
    include_seal: Boolean(r.include_seal),
    include_signature: Boolean(r.include_signature),
    source_template_id: r.source_template_id ?? null,
    linked_entity: r.linked_entity ?? null,
    linked_id: r.linked_id ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function plainTextToHtml(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return '<p></p>'
  if (looksLikeHtml(trimmed)) return trimmed
  return markdownToHtml(trimmed) || `<p>${escapeHtml(trimmed).replace(/\n/g, '<br>')}</p>`
}

async function buildDocxBuffer(opts: {
  title: string
  html_content: string
  rtl: boolean
  include_letterhead: boolean
  include_seal: boolean
  include_signature?: boolean
}): Promise<Buffer> {
  const sanitized = cleanWordHtml(opts.html_content)
  const normalizedHtml = sanitized
    ? (looksLikeHtml(sanitized) ? sanitized : plainTextToHtml(sanitized))
    : `<p>${escapeHtml(opts.title || 'SWK Document')}</p>`

  const wrappedHtml = opts.rtl ? `<div dir="rtl">${normalizedHtml}</div>` : normalizedHtml
  const parsedChildren = [...htmlToContent(wrappedHtml)]
  const children: any[] = parsedChildren.length
    ? parsedChildren
    : [
        new Paragraph({
          bidirectional: opts.rtl || undefined,
          children: [new TextRun({ text: htmlToText(normalizedHtml) || opts.title || ' ', rightToLeft: opts.rtl || undefined })],
        }),
      ]

  const stampRuns: any[] = []
  if (opts.include_signature) {
    const sig = parseSignatureImage()
    if (sig) {
      stampRuns.push(
        new ImageRun({
          type: sig.type,
          data: sig.buf,
          transformation: { width: 140, height: 56 },
        }),
      )
      stampRuns.push(new TextRun({ text: '    ' }))
    }
  }
  if (opts.include_seal) {
    const seal = parseSealImage()
    if (seal) {
      stampRuns.push(
        new ImageRun({
          type: seal.type,
          data: seal.buf,
          transformation: { width: 92, height: 92 },
        }),
      )
    }
  }
  if (stampRuns.length) {
    children.push(
      new Paragraph({
        spacing: { before: 320 },
        alignment: opts.rtl ? AlignmentType.LEFT : AlignmentType.RIGHT,
        children: stampRuns,
      }),
    )
  }

  const headers = opts.include_letterhead ? { default: letterheadHeader(publicSettings(), { rtl: opts.rtl }) } : undefined
  const footers = opts.include_letterhead ? { default: letterheadFooter(publicSettings()) } : undefined

  const doc = new Document({
    title: opts.title || 'SWK Document',
    styles: opts.include_letterhead ? LETTERHEAD_STYLES : undefined,
    sections: [
      {
        properties: opts.include_letterhead ? { page: LETTERHEAD_PAGE } : {},
        headers,
        footers,
        children,
      },
    ],
  })
  return Buffer.from(await Packer.toBuffer(doc))
}

interface PdfBlock {
  kind: 'h1' | 'h2' | 'h3' | 'li' | 'hr' | 'p'
  text: string
}

function htmlToPdfBlocks(html: string): PdfBlock[] {
  const clean = cleanWordHtml(html)
  if (!clean) return []
  const tokenized = clean
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<(?:th|td)[^>]*>/gi, ' ')
    .replace(/<\/(?:th|td)>/gi, ' | ')
    .replace(/<hr\b[^>]*>/gi, '\n@@HR@@\n')
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, (_m, inner) => `\n@@H1@@${htmlToText(inner)}\n`)
    .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, (_m, inner) => `\n@@H2@@${htmlToText(inner)}\n`)
    .replace(/<h[3-6]\b[^>]*>([\s\S]*?)<\/h[3-6]>/gi, (_m, inner) => `\n@@H3@@${htmlToText(inner)}\n`)
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => `\n@@LI@@• ${htmlToText(inner)}\n`)
    .replace(/<\/(?:p|div|blockquote|ul|ol|table|thead|tbody|tfoot|section|figure|figcaption)>/gi, '\n')

  const plain = htmlToText(tokenized.replace(/\n/g, ' @@NL@@ ')).replace(/\s*@@NL@@\s*/g, '\n')
  const blocks: PdfBlock[] = []
  for (const rawLine of plain.split(/\n+/)) {
    const line = rawLine.trim()
    if (!line) continue
    if (line === '@@HR@@') {
      blocks.push({ kind: 'hr', text: '' })
    } else if (line.startsWith('@@H1@@')) {
      const text = line.slice(6).trim()
      if (text) blocks.push({ kind: 'h1', text })
    } else if (line.startsWith('@@H2@@')) {
      const text = line.slice(6).trim()
      if (text) blocks.push({ kind: 'h2', text })
    } else if (line.startsWith('@@H3@@')) {
      const text = line.slice(6).trim()
      if (text) blocks.push({ kind: 'h3', text })
    } else if (line.startsWith('@@LI@@')) {
      const text = line.slice(6).trim()
      if (text) blocks.push({ kind: 'li', text })
    } else {
      blocks.push({ kind: 'p', text: line.replace(/\|\s*$/, '').trim() })
    }
  }
  return blocks
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    if (!cur) {
      cur = w
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ' ' + w
    } else {
      lines.push(cur)
      cur = w
    }
  }
  if (cur) lines.push(cur)
  return lines
}

function canEncodeWinAnsi(font: any, text: string): boolean {
  try {
    font.encodeText(text)
    return true
  } catch {
    return false
  }
}

function renderUnicodeLinePng(text: string, opts: { fontSize: number; bold: boolean; rtl: boolean; widthPt: number }): Buffer {
  const scale = 2
  const widthPx = Math.max(200, Math.round(opts.widthPt * scale))
  const fontPx = Math.round(opts.fontSize * scale)
  const heightPx = Math.max(28, Math.round(fontPx * 1.65))
  const canvas = createCanvas(widthPx, heightPx)
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, widthPx, heightPx)
  ctx.fillStyle = '#1f2937'
  ctx.font = `${opts.bold ? 'bold ' : ''}${fontPx}px Arial, Tahoma, "Segoe UI", sans-serif`
  ctx.direction = opts.rtl ? 'rtl' : 'ltr'
  ctx.textAlign = opts.rtl ? 'right' : 'left'
  ctx.textBaseline = 'middle'
  const x = opts.rtl ? widthPx - 2 : 2
  ctx.fillText(text, x, Math.round(heightPx / 2))
  return canvas.toBuffer('image/png')
}

async function renderDocumentToPdfBuffer(opts: {
  title: string
  html_content: string
  rtl: boolean
  include_letterhead: boolean
  include_seal: boolean
  include_signature?: boolean
}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create()
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  const company = corporateFooterDetails(publicSettings())

  const pageWidth = 595.28
  const pageHeight = 841.89
  const marginX = 50
  const contentWidth = pageWidth - marginX * 2
  const topStart = opts.include_letterhead ? pageHeight - 128 : pageHeight - 54
  const bottomLimit = opts.include_letterhead ? 96 : 46

  // the corporate letterhead artwork (bands, logo, rules, watermark), embedded once
  const lhArt = opts.include_letterhead ? await embedLetterheadArt(pdfDoc) : null
  const [addr1, addr2] = letterheadAddressLines(company.address)
  const NAVY = rgb(16 / 255, 24 / 255, 35 / 255), BLUE = rgb(35 / 255, 85 / 255, 118 / 255), GREY = rgb(76 / 255, 90 / 255, 101 / 255)
  const txt = (page: any, t: string, x: number, y: number, size: number, font: any, color: any, align: 'left' | 'center' | 'right' = 'left') => {
    if (!t || !canEncodeWinAnsi(font, t)) return
    const w = font.widthOfTextAtSize(t, size)
    page.drawText(t, { x: align === 'left' ? x : align === 'center' ? x - w / 2 : x - w, y, size, font, color })
  }
  const drawChrome = (page: any) => {
    if (!opts.include_letterhead || !lhArt) return
    const { top, bottom, rule, frule, logo, wm } = lhArt
    if (wm) { const w = 230, h = w * wm.height / wm.width; page.drawImage(wm, { x: (pageWidth - w) / 2, y: (pageHeight - h) / 2, width: w, height: h }) }
    if (top) page.drawImage(top, { x: 0, y: pageHeight - 15, width: pageWidth, height: 15 })
    if (logo) { const h = 44, w = h * logo.width / logo.height; page.drawImage(logo, { x: marginX, y: pageHeight - 78, width: w, height: h }) }
    const rx = pageWidth - marginX
    txt(page, company.name.toUpperCase(), rx, pageHeight - 42, 9.5, fontBold, NAVY, 'right')
    txt(page, addr1, rx, pageHeight - 54, 7.5, fontRegular, GREY, 'right')
    txt(page, addr2, rx, pageHeight - 64, 7.5, fontRegular, GREY, 'right')
    txt(page, company.websites[0] ?? company.website, rx, pageHeight - 75, 7.5, fontBold, BLUE, 'right')
    if (rule) page.drawImage(rule, { x: marginX, y: pageHeight - 94, width: contentWidth, height: 3 })
    if (frule) page.drawImage(frule, { x: marginX, y: 74, width: contentWidth, height: 7 })
    txt(page, 'HEADQUARTERS', marginX, 62, 6.2, fontBold, NAVY)
    txt(page, addr1, marginX, 52, 6.6, fontRegular, GREY); txt(page, addr2, marginX, 43, 6.6, fontRegular, GREY)
    txt(page, 'DIRECT CONTACT', pageWidth / 2, 62, 6.2, fontBold, NAVY, 'center')
    txt(page, [company.phone, company.email].filter(Boolean).join('  |  '), pageWidth / 2, 52, 6.6, fontRegular, GREY, 'center')
    txt(page, company.websites[0] ?? company.website, pageWidth / 2, 43, 6.6, fontBold, BLUE, 'center')
    txt(page, 'REGULATORY', rx, 62, 6.2, fontBold, NAVY, 'right')
    txt(page, `DED License: ${company.tradeLicense}`, rx, 52, 6.6, fontRegular, GREY, 'right')
    txt(page, `RERA ORN: ${company.orn}  |  Dubai, UAE`, rx, 43, 6.6, fontRegular, GREY, 'right')
    if (bottom) page.drawImage(bottom, { x: 0, y: 0, width: pageWidth, height: 12 })
  }

  let page = pdfDoc.addPage([pageWidth, pageHeight])
  drawChrome(page)
  let y = topStart
  let pageCount = 1
  let renderedLines = 0
  let unicodePngLines = 0

  const ensureSpace = (needed: number) => {
    if (y - needed < bottomLimit) {
      if (pageCount >= MAX_PDF_PAGES) {
        throw bad(`Document exceeds maximum PDF export length (${MAX_PDF_PAGES} pages)`)
      }
      page = pdfDoc.addPage([pageWidth, pageHeight])
      pageCount++
      drawChrome(page)
      y = topStart
    }
  }

  const blocks = htmlToPdfBlocks(opts.html_content)
  if (!blocks.length && opts.title) blocks.push({ kind: 'h1', text: opts.title })

  for (const b of blocks) {
    if (b.kind === 'hr') {
      ensureSpace(14)
      page.drawLine({
        start: { x: marginX, y: y - 4 },
        end: { x: pageWidth - marginX, y: y - 4 },
        thickness: 0.5,
        color: rgb(0.75, 0.75, 0.75),
      })
      y -= 14
      continue
    }
    const fontSize = b.kind === 'h1' ? 16 : b.kind === 'h2' ? 13 : b.kind === 'h3' ? 11.5 : 10.5
    const bold = b.kind === 'h1' || b.kind === 'h2' || b.kind === 'h3'
    const font = bold ? fontBold : fontRegular
    const lineHeight = fontSize * 1.48
    const maxChars = Math.max(24, Math.floor((contentWidth / (fontSize * 0.52))))
    const hasRtlChars = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(b.text)
    const isRtl = opts.rtl || hasRtlChars
    const lines = wrapText(b.text, hasRtlChars ? Math.floor(maxChars * 0.85) : maxChars)

    for (const line of lines) {
      if (renderedLines >= MAX_PDF_LINES) {
        throw bad(`Document exceeds maximum PDF export size (${MAX_PDF_LINES} lines)`)
      }
      renderedLines++
      ensureSpace(lineHeight + 2)
      if (canEncodeWinAnsi(font, line) && !hasRtlChars) {
        const w = font.widthOfTextAtSize(line, fontSize)
        const x = isRtl ? Math.max(marginX, pageWidth - marginX - w) : marginX + (b.kind === 'li' ? 10 : 0)
        page.drawText(line, { x, y: y - fontSize, size: fontSize, font, color: rgb(0.12, 0.16, 0.22) })
      } else {
        if (unicodePngLines >= MAX_UNICODE_PNG_LINES) {
          throw bad(`Document exceeds maximum complex-script PDF render budget (${MAX_UNICODE_PNG_LINES} lines)`)
        }
        unicodePngLines++
        try {
          const png = renderUnicodeLinePng(line, { fontSize, bold, rtl: isRtl, widthPt: contentWidth })
          const img = await pdfDoc.embedPng(png)
          const hPt = fontSize * 1.65
          page.drawImage(img, { x: marginX, y: y - hPt + 2, width: contentWidth, height: hPt })
        } catch {
          const safe = line.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
          page.drawText(safe, { x: marginX, y: y - fontSize, size: fontSize, font, color: rgb(0.12, 0.16, 0.22) })
        }
      }
      y -= lineHeight
    }
    y -= b.kind === 'h1' ? 8 : b.kind === 'h2' ? 6 : 4
  }

  if (opts.include_seal || opts.include_signature) {
    const seal = opts.include_seal ? parseSealImage() : null
    const sig = opts.include_signature ? parseSignatureImage() : null
    if (seal || sig) {
      ensureSpace(90)
      if (sig) {
        try {
          const embeddedSig = sig.type === 'png' ? await pdfDoc.embedPng(sig.buf) : await pdfDoc.embedJpg(sig.buf)
          const sigX = opts.rtl ? marginX + (seal ? 90 : 0) : pageWidth - marginX - (seal ? 210 : 120)
          page.drawImage(embeddedSig, { x: sigX, y: y - 58, width: 118, height: 48 })
        } catch { /* ignore invalid signature bytes */ }
      }
      if (seal) {
        try {
          const embedded = seal.type === 'png' ? await pdfDoc.embedPng(seal.buf) : await pdfDoc.embedJpg(seal.buf)
          const x = opts.rtl ? marginX : pageWidth - marginX - 78
          page.drawImage(embedded, { x, y: y - 78, width: 78, height: 78 })
        } catch {
          /* ignore invalid seal image bytes */
        }
      }
    }
  }

  return Buffer.from(await pdfDoc.save())
}

async function readPartBounded(stream: AsyncIterable<Buffer> & { truncated?: boolean; resume?: () => void }, maxBytes: number, filename: string): Promise<Buffer> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of stream) {
    total += chunk.length
    if (total > maxBytes) {
      try { stream.resume?.() } catch { /* ignore */ }
      throw new HttpError(413, `File "${filename}" exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit`)
    }
    chunks.push(chunk)
  }
  if (stream.truncated) {
    throw new HttpError(413, `File "${filename}" exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit`)
  }
  return Buffer.concat(chunks, total)
}

/** Verify ZIP/DOCX central directory uncompressed total and entry count to stop zip bombs before mammoth unpacks. */
function assertSafeZipBuffer(buf: Buffer, maxUncompressedBytes = MAX_DOCX_UNCOMPRESSED_BYTES, maxEntries = MAX_DOCX_ENTRIES): void {
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) {
    throw bad('Invalid .docx archive header')
  }
  const searchStart = Math.max(0, buf.length - 65557)
  let eocdOffset = -1
  for (let i = buf.length - 22; i >= searchStart; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) throw bad('Corrupted .docx archive (missing central directory)')
  const totalEntries = buf.readUInt16LE(eocdOffset + 10)
  const cdSize = buf.readUInt32LE(eocdOffset + 12)
  const cdOffset = buf.readUInt32LE(eocdOffset + 16)
  if (totalEntries > maxEntries) {
    throw bad(`Archive contains too many entries (${totalEntries}; max ${maxEntries})`)
  }
  if (cdOffset + cdSize > buf.length) {
    throw bad('Corrupted .docx central directory bounds')
  }
  let pos = cdOffset
  let totalUncompressed = 0
  for (let i = 0; i < totalEntries && pos + 46 <= cdOffset + cdSize; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) throw bad('Invalid .docx central directory entry')
    const uncompressedSize = buf.readUInt32LE(pos + 24)
    const nameLen = buf.readUInt16LE(pos + 28)
    const extraLen = buf.readUInt16LE(pos + 30)
    const commentLen = buf.readUInt16LE(pos + 32)
    if (uncompressedSize === 0xffffffff) {
      throw bad('ZIP64 oversized .docx archives are not supported')
    }
    totalUncompressed += uncompressedSize
    if (totalUncompressed > maxUncompressedBytes) {
      throw bad(`Uncompressed .docx content exceeds the ${Math.round(maxUncompressedBytes / (1024 * 1024))} MB safety limit`)
    }
    pos += 46 + nameLen + extraLen + commentLen
  }
}

async function readSingleMultipartUpload(req: FastifyRequest): Promise<{
  fields: Record<string, string>
  file: { buf: Buffer; name: string; mime: string }
}> {
  if (!req.isMultipart()) throw bad('Expected a multipart file upload')
  const fields: Record<string, string> = {}
  let file: { buf: Buffer; name: string; mime: string } | null = null
  for await (const part of req.parts()) {
    if (part.type === 'field') {
      fields[part.fieldname] = String(part.value ?? '')
      continue
    }
    if (file) {
      part.file.resume()
      continue
    }
    const fname = (part.filename || 'document').slice(0, 180)
    const buf = await readPartBounded(part.file, MAX_UPLOAD_BYTES, fname)
    file = {
      buf,
      name: fname,
      mime: String(part.mimetype || '').split(';')[0]!.trim().toLowerCase(),
    }
  }
  if (!file) throw bad('No file received')
  return { fields, file }
}

function buildTranslatorSystemPrompt(opts: {
  source_lang: string
  target_lang: string
  tone: (typeof TONES)[number]
  glossary_lock: boolean
}): string {
  const srcLabel = LANG_NAMES[opts.source_lang] ?? opts.source_lang
  const tgtLabel = LANG_NAMES[opts.target_lang] ?? opts.target_lang
  const lines = [
    `You are a specialist UAE Real Estate legal & commercial translator for SWK Properties LLC (Dubai, UAE).`,
    `Translate the user's text from ${srcLabel} to ${tgtLabel}.`,
    TONE_INSTRUCTIONS[opts.tone],
    'Preserve all numbers, dates, AED amounts, unit numbers, and placeholders like [PHONE_1], [EID_1], [IBAN_1], [EMAIL_1], [VAULT_REF_1], [PASSPORT_1] verbatim without altering or translating the brackets.',
    'Return ONLY the translated text without commentary or preamble.',
  ]
  if (opts.glossary_lock) {
    const glossaryLines = UAE_REAL_ESTATE_GLOSSARY.map(g => `- ${g.term}: ${g.note}`).join('\n')
    lines.push(
      `MANDATORY UAE REAL ESTATE STATUTORY GLOSSARY LOCK (keep exact statutory terminology accurate and consistent):\n${glossaryLines}`,
    )
  }
  return lines.join('\n\n')
}

async function extractDocxSafe(buf: Buffer): Promise<{ html: string; text: string; warnings: string[] }> {
  assertSafeZipBuffer(buf)
  try {
    const htmlRes = await mammoth.convertToHtml({ buffer: buf })
    const rawRes = await mammoth.extractRawText({ buffer: buf })
    const html = cleanWordHtml(String(htmlRes.value ?? ''))
    const text = String(rawRes.value ?? '').trim() || htmlToText(html)
    const warnings = (htmlRes.messages ?? []).map(m => m.message).filter(Boolean)
    return { html, text, warnings }
  } catch (e: any) {
    if (e instanceof HttpError) throw e
    throw bad(`Could not read .docx file: ${e?.message ?? e}`)
  }
}

async function extractTextSafe(buf: Buffer, name: string, mime: string) {
  try {
    return await extractText(buf, name, mime)
  } catch (e: any) {
    throw bad(`Could not read "${name}": ${e?.message ?? e}`)
  }
}

function chunkTextForTranslation(text: string, maxChunkChars = 3500): string[] {
  const normalized = text.trim()
  if (!normalized) return []
  if (normalized.length > MAX_TRANSLATE_DOC_CHARS) {
    throw bad(
      `Document text exceeds the ${MAX_TRANSLATE_DOC_CHARS.toLocaleString('en-US')}-character limit for single-pass document translation.`,
    )
  }
  if (normalized.length <= maxChunkChars) return [normalized]
  const chunks: string[] = []
  let remaining = normalized
  while (remaining.length > maxChunkChars) {
    let splitAt = remaining.lastIndexOf('\n\n', maxChunkChars)
    if (splitAt < maxChunkChars * 0.4) splitAt = remaining.lastIndexOf('\n', maxChunkChars)
    if (splitAt < maxChunkChars * 0.4) splitAt = remaining.lastIndexOf(' ', maxChunkChars)
    if (splitAt <= 0) splitAt = maxChunkChars
    chunks.push(remaining.slice(0, splitAt).trim())
    remaining = remaining.slice(splitAt).trim()
  }
  if (remaining) chunks.push(remaining)
  return chunks.filter(Boolean)
}

async function runTranslation(opts: {
  text: string
  source_lang: (typeof SOURCE_LANGS)[number]
  target_lang: (typeof TARGET_LANGS)[number]
  tone: (typeof TONES)[number]
  glossary_lock: boolean
  confidential: boolean
  user: SessionUser
  bypassQuota?: boolean
}): Promise<{
  translated_text: string
  tokens: number
  model: string
  provider: string
  zero_retention: boolean
  pii_redacted: number
}> {
  if (inDemo()) {
    const scrubbed = scrubSensitivePii(opts.text)
    const glossaryTag = opts.glossary_lock ? ' [Glossary Lock: Ejari/Oqood/Form F/RERA]' : ''
    return {
      translated_text: `[Demo ${opts.target_lang.toUpperCase()} · ${opts.tone}${glossaryTag}] ${opts.text}`,
      tokens: 0,
      model: 'demo-translator',
      provider: 'demo',
      zero_retention: true,
      pii_redacted: scrubbed.redactedCount,
    }
  }
  if (!omniConfigured()) {
    throw new HttpError(503, 'AI translation is not configured. Ask an Owner or Admin to configure an Omni-Route provider.')
  }

  const sysPrompt = buildTranslatorSystemPrompt(opts)
  const res = await omniChat({
    lane: 'translate',
    user: opts.user,
    confidential: opts.confidential,
    zeroRetentionOnly: opts.confidential,
    bypassQuota: opts.bypassQuota,
    temperature: 0.1,
    maxTokens: 4000,
    messages: [
      { role: 'system', content: sysPrompt },
      { role: 'user', content: opts.text },
    ],
  })
  return {
    translated_text: res.content.trim(),
    tokens: res.tokens,
    model: res.model,
    provider: res.provider,
    zero_retention: res.zeroRetention,
    pii_redacted: res.piiRedacted,
  }
}

export default async function utilitiesRoutes(app: FastifyInstance) {
  // =========================================================================
  // 1. Private Word Documents CRUD (Strictly scoped to req.user.id)
  // =========================================================================

  app.get('/api/utilities/word', async (req) => {
    const user = requireStaff(req)
    const term = String((req.query as any)?.q ?? '').trim().toLowerCase()
    const rows = term
      ? q.all<any>(
          `SELECT id, user_id, title, html_content, rtl, include_letterhead, include_seal, include_signature, source_template_id, linked_entity, linked_id, created_at, updated_at
           FROM word_documents
           WHERE user_id = ? AND deleted_at IS NULL
             AND (lower(title) LIKE ? ESCAPE '\\' OR lower(html_content) LIKE ? ESCAPE '\\')
           ORDER BY updated_at DESC, id DESC
           LIMIT 200`,
          user.id,
          `%${term.replace(/[\\%_]/g, c => '\\' + c)}%`,
          `%${term.replace(/[\\%_]/g, c => '\\' + c)}%`,
        )
      : q.all<any>(
          `SELECT id, user_id, title, html_content, rtl, include_letterhead, include_seal, include_signature, source_template_id, linked_entity, linked_id, created_at, updated_at
           FROM word_documents
           WHERE user_id = ? AND deleted_at IS NULL
           ORDER BY updated_at DESC, id DESC
           LIMIT 200`,
          user.id,
        )
    const docs = rows.map(shapeWordRow)
    return { docs, rows: docs }
  })

  app.get('/api/utilities/word/:id', async (req) => {
    const user = requireStaff(req)
    const id = idOf((req.params as any).id)
    const row = q.get<any>(
      `SELECT id, user_id, title, html_content, rtl, include_letterhead, include_seal, include_signature, source_template_id, linked_entity, linked_id, created_at, updated_at
       FROM word_documents
       WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      id,
      user.id,
    )
    if (!row) throw notFound('Word document not found')
    return shapeWordRow(row)
  })

  const wordCreateSchema = z.object({
    title: z.string().trim().min(1).max(200),
    html_content: z.string().max(MAX_HTML).optional(),
    rtl: z.boolean().optional(),
    include_letterhead: z.boolean().optional(),
    include_seal: z.boolean().optional(),
    include_signature: z.boolean().optional(),
    source_template_id: z.number().int().positive().nullable().optional(),
    linked_entity: z.string().trim().max(64).nullable().optional(),
    linked_id: z.number().int().positive().nullable().optional(),
  })

  app.post('/api/utilities/word', async (req, reply) => {
    const user = requireStaff(req)
    const b = wordCreateSchema.parse(req.body ?? {})
    if (b.source_template_id && !canAccessDocumentTemplates(user)) {
      throw forbidden('Document templates are restricted to Owner, Admin, HR, and Office Admin only.')
    }
    assertValidWordLink(req.ctx, b.linked_entity, b.linked_id)
    assertSealAllowed(user, b.include_seal, b.include_signature, null)

    let rawHtml = b.html_content ?? ''
    if (!rawHtml && b.source_template_id) {
      const tpl = q.get<{ content: string; active: number }>(
        `SELECT content, active FROM doc_templates WHERE id = ? AND deleted_at IS NULL`,
        b.source_template_id,
      )
      if (tpl && tpl.active) rawHtml = tpl.content ?? ''
    }

    const cleanHtml = cleanWordHtml(rawHtml)
    const now = nowIso()
    const id = q.insert(
      `INSERT INTO word_documents (
        user_id, title, html_content, rtl, include_letterhead, include_seal, include_signature,
        source_template_id, linked_entity, linked_id, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      user.id,
      b.title,
      cleanHtml,
      b.rtl ? 1 : 0,
      b.include_letterhead !== false ? 1 : 0,
      b.include_seal ? 1 : 0,
      b.include_signature ? 1 : 0,
      b.source_template_id ?? null,
      b.linked_entity ?? null,
      b.linked_id ?? null,
      now,
      now,
    )
    const created = q.get<any>(`SELECT * FROM word_documents WHERE id = ? AND user_id = ?`, id, user.id)!
    reply.code(201)
    return shapeWordRow(created)
  })

  const wordUpdateSchema = wordCreateSchema.partial()

  const handleWordUpdate = async (req: FastifyRequest) => {
    const user = requireStaff(req)
    const id = idOf((req.params as any).id)
    const existing = q.get<any>(
      `SELECT * FROM word_documents WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      id,
      user.id,
    )
    if (!existing) throw notFound('Word document not found')
    const b = wordUpdateSchema.parse(req.body ?? {})
    if (b.source_template_id && !canAccessDocumentTemplates(user)) {
      throw forbidden('Document templates are restricted to Owner, Admin, HR, and Office Admin only.')
    }

    const title = b.title ?? existing.title
    const htmlContent = b.html_content !== undefined ? cleanWordHtml(b.html_content) : existing.html_content
    const contentChanged =
      title !== existing.title || htmlContent !== existing.html_content
    const rtl = b.rtl !== undefined ? (b.rtl ? 1 : 0) : existing.rtl
    const includeLetterhead =
      b.include_letterhead !== undefined ? (b.include_letterhead ? 1 : 0) : existing.include_letterhead

    // Whenever title or HTML content changes on a saved document, automatically clear prior seal/signature flags
    // unless the direct Owner explicitly enables them (or a non-direct user passes fresh approval matching the new hash).
    let includeSeal =
      contentChanged && !canUseCompanySealDirectly(user)
        ? (b.include_seal ? 1 : 0)
        : (b.include_seal !== undefined ? (b.include_seal ? 1 : 0) : existing.include_seal)
    let includeSignature =
      contentChanged && !canUseCompanySealDirectly(user)
        ? (b.include_signature ? 1 : 0)
        : (b.include_signature !== undefined ? (b.include_signature ? 1 : 0) : Boolean(existing.include_signature) ? 1 : 0)
    if (contentChanged && !canUseCompanySealDirectly(user) && b.include_seal === undefined) includeSeal = 0
    if (contentChanged && !canUseCompanySealDirectly(user) && b.include_signature === undefined) includeSignature = 0

    if (includeSeal || includeSignature) {
      const nextHash = computeSealContentHash({ title, content: htmlContent })
      assertSealAllowed(user, Boolean(includeSeal), Boolean(includeSignature), id, nextHash)
    }

    const linkedEntity = b.linked_entity !== undefined ? b.linked_entity : existing.linked_entity
    const linkedId = b.linked_id !== undefined ? b.linked_id : existing.linked_id
    if (b.linked_entity !== undefined || b.linked_id !== undefined) {
      assertValidWordLink(req.ctx, linkedEntity, linkedId)
    }
    const now = nowIso()

    q.run(
      `UPDATE word_documents
       SET title = ?, html_content = ?, rtl = ?, include_letterhead = ?, include_seal = ?, include_signature = ?,
           linked_entity = ?, linked_id = ?, updated_at = ?
       WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      title,
      htmlContent,
      rtl,
      includeLetterhead,
      includeSeal,
      includeSignature,
      linkedEntity,
      linkedId,
      now,
      id,
      user.id,
    )
    const updated = q.get<any>(`SELECT * FROM word_documents WHERE id = ? AND user_id = ?`, id, user.id)!
    return shapeWordRow(updated)
  }

  app.put('/api/utilities/word/:id', handleWordUpdate)
  app.patch('/api/utilities/word/:id', handleWordUpdate)

  app.delete('/api/utilities/word/:id', async (req) => {
    const user = requireStaff(req)
    const id = idOf((req.params as any).id)
    const now = nowIso()
    const res = q.run(
      `UPDATE word_documents SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      now,
      now,
      id,
      user.id,
    )
    if (!res.changes) throw notFound('Word document not found')
    return { ok: true, id }
  })

  // =========================================================================
  // 2. Word Import / Export (.docx & .pdf) & Universal Converter
  // =========================================================================

  app.post('/api/utilities/word/import-docx', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req) => {
    requireStaff(req)
    const { fields, file } = await readSingleMultipartUpload(req)
    const ext = path.extname(file.name).toLowerCase()

    let htmlContent = ''
    let text = ''
    let warnings: string[] = []
    if (ext === '.docx' || file.mime.includes('wordprocessingml')) {
      const parsed = await extractDocxSafe(file.buf)
      htmlContent = parsed.html
      text = parsed.text
      warnings = parsed.warnings
    } else if (ext === '.html' || ext === '.htm' || file.mime === 'text/html') {
      htmlContent = cleanWordHtml(file.buf.toString('utf8'))
      text = htmlToText(htmlContent)
    } else if (['.txt', '.md', '.csv'].includes(ext) || file.mime.startsWith('text/')) {
      htmlContent = cleanWordHtml(plainTextToHtml(file.buf.toString('utf8')))
      text = htmlToText(htmlContent)
    } else {
      throw bad('Unsupported file type. Upload a .docx, .html, .txt, or .md file.')
    }

    const title = String(fields.title || path.basename(file.name, ext) || 'Imported Document').trim().slice(0, 200)
    return { title, html_content: htmlContent, text, filename: file.name, warnings }
  })

  const exportSchema = z.object({
    id: z.number().int().positive().optional(),
    source_id: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    html_content: z.string().max(MAX_HTML).optional(),
    rtl: z.boolean().optional(),
    include_letterhead: z.boolean().optional(),
    include_seal: z.boolean().optional(),
    include_signature: z.boolean().optional(),
  })

  function resolveExportPayload(user: SessionUser, rawBody: unknown) {
    const b = exportSchema.parse(rawBody ?? {})
    const docId = b.id ?? b.source_id
    let saved: any = null
    if (docId !== undefined) {
      saved = q.get<any>(
        `SELECT * FROM word_documents WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
        docId,
        user.id,
      )
      if (!saved) throw notFound('Word document not found')
    }
    const includeSeal = b.include_seal !== undefined ? b.include_seal : Boolean(saved?.include_seal)
    const includeSignature =
      b.include_signature !== undefined ? b.include_signature : Boolean(saved?.include_signature)

    let title: string
    let htmlContent: string
    if ((includeSeal || includeSignature) && !canUseCompanySealDirectly(user)) {
      if (!saved) {
        throw forbidden('Save the document first and obtain Owner approval before stamping the company seal or owner signature.')
      }
      const savedTitle = String(saved.title ?? 'SWK Document')
      const savedHtml = String(saved.html_content ?? '')
      if (b.title !== undefined && b.title !== savedTitle) {
        throw forbidden('Title cannot be overridden when exporting with an approved Company Seal or Owner Signature.')
      }
      if (b.html_content !== undefined && cleanWordHtml(b.html_content) !== cleanWordHtml(savedHtml)) {
        throw forbidden('HTML content cannot be overridden when exporting with an approved Company Seal or Owner Signature.')
      }
      title = savedTitle
      htmlContent = savedHtml
      const approvedHash = computeSealContentHash({ title: savedTitle, content: savedHtml })
      assertSealAllowed(user, includeSeal, includeSignature, saved.id, approvedHash)
    } else {
      title = b.title ?? saved?.title ?? 'SWK Document'
      htmlContent = b.html_content ?? saved?.html_content ?? ''
      assertSealAllowed(
        user,
        includeSeal,
        includeSignature,
        saved?.id ?? docId ?? null,
        computeSealContentHash({ title, content: htmlContent }),
      )
    }

    const rtl = b.rtl !== undefined ? b.rtl : Boolean(saved?.rtl)
    const includeLetterhead =
      b.include_letterhead !== undefined
        ? b.include_letterhead
        : saved
          ? Boolean(saved.include_letterhead)
          : true
    return {
      title,
      html_content: htmlContent,
      rtl,
      include_letterhead: includeLetterhead,
      include_seal: includeSeal,
      include_signature: includeSignature,
    }
  }

  app.post('/api/utilities/word/export-docx', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireStaff(req)
    const payload = resolveExportPayload(user, req.body)
    const buf = await buildDocxBuffer(payload)
    reply
      .header('content-type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      .header('content-disposition', `attachment; filename="${safeFilename(payload.title, 'docx')}"`)
    return buf
  })

  app.post('/api/utilities/word/export-pdf', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireStaff(req)
    const payload = resolveExportPayload(user, req.body)
    const buf = await renderDocumentToPdfBuffer(payload)
    reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="${safeFilename(payload.title, 'pdf')}"`)
    return buf
  })

  app.post('/api/utilities/word/export-jpeg', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireStaff(req)
    const payload = resolveExportPayload(user, req.body)
    const sanitizedHtml = stripOutOfRangeCodePointEntities(cleanWordHtml(payload.html_content))
    const buf = await renderWordHtmlToJpegBuffer({
      ...payload,
      html_content: sanitizedHtml,
      ctx: req.ctx,
      seal_approved: Boolean(payload.include_seal || payload.include_signature),
    })
    reply
      .header('content-type', 'image/jpeg')
      .header('content-disposition', `attachment; filename="${safeFilename(payload.title, 'jpg')}"`)
    return buf
  })

  app.post('/api/utilities/convert', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    requireStaff(req)
    const { fields, file } = await readSingleMultipartUpload(req)
    const target = z.enum(['docx', 'pdf', 'txt']).parse(String(fields.target || '').trim().toLowerCase())
    const rtl = fields.rtl === 'true' || fields.rtl === '1'
    const includeLetterhead = fields.include_letterhead !== 'false' && fields.include_letterhead !== '0'
    const ext = path.extname(file.name).toLowerCase()
    const baseName = path.basename(file.name, ext) || 'converted'

    let html = ''
    let plainText = ''
    let method = 'text'
    let pages = 1

    if (ext === '.docx' || file.mime.includes('wordprocessingml')) {
      const parsed = await extractDocxSafe(file.buf)
      html = parsed.html
      plainText = parsed.text
    } else if (ext === '.html' || ext === '.htm' || file.mime === 'text/html') {
      html = cleanWordHtml(file.buf.toString('utf8'))
      plainText = htmlToText(html)
    } else if (
      ext === '.pdf' ||
      file.mime === 'application/pdf' ||
      /^image\//.test(file.mime) ||
      ['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.bmp', '.gif'].includes(ext)
    ) {
      if ((ext === '.pdf' || file.mime === 'application/pdf') && target === 'pdf' && !includeLetterhead && !rtl) {
        try {
          const loaded = await PDFDocument.load(file.buf, { ignoreEncryption: true })
          const out = Buffer.from(await loaded.save())
          reply
            .header('content-type', 'application/pdf')
            .header('content-disposition', `attachment; filename="${safeFilename(baseName, 'pdf')}"`)
          return out
        } catch {
          throw bad('Could not read the uploaded PDF file')
        }
      }
      const ex = await extractTextSafe(file.buf, file.name, file.mime)
      plainText = ex.text
      method = ex.method
      pages = ex.pages
      html = cleanWordHtml(plainTextToHtml(plainText))
    } else if (['.txt', '.md', '.csv', '.tsv', '.json'].includes(ext) || file.mime.startsWith('text/')) {
      plainText = file.buf.toString('utf8').trim()
      html = cleanWordHtml(plainTextToHtml(plainText))
    } else {
      throw bad('Unsupported source file. Upload .pdf, .docx, image, .html, .txt, or .md.')
    }

    reply.header('x-convert-method', method).header('x-convert-pages', String(pages))

    if (target === 'txt') {
      reply
        .header('content-type', 'text/plain; charset=utf-8')
        .header('content-disposition', `attachment; filename="${safeFilename(baseName, 'txt')}"`)
      return Buffer.from(plainText, 'utf8')
    }

    if (target === 'docx') {
      const buf = await buildDocxBuffer({
        title: baseName,
        html_content: html || plainTextToHtml(plainText),
        rtl,
        include_letterhead: includeLetterhead,
        include_seal: false,
      })
      reply
        .header('content-type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
        .header('content-disposition', `attachment; filename="${safeFilename(baseName, 'docx')}"`)
      return buf
    }

    const pdfBuf = await renderDocumentToPdfBuffer({
      title: baseName,
      html_content: html || plainTextToHtml(plainText),
      rtl,
      include_letterhead: includeLetterhead,
      include_seal: false,
    })
    reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="${safeFilename(baseName, 'pdf')}"`)
    return pdfBuf
  })

  // =========================================================================
  // 3. PDF Watermark
  // =========================================================================

  app.post('/api/utilities/pdf/watermark', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireStaff(req)
    const { fields, file } = await readSingleMultipartUpload(req)
    const ext = path.extname(file.name).toLowerCase()
    if (ext !== '.pdf' && file.mime !== 'application/pdf') {
      throw bad('Upload a PDF file to watermark')
    }

    const watermarkText = String(fields.text || fields.watermark || `SWK PROPERTIES CONFIDENTIAL · ${user.name} · ${todayStr()}`)
      .trim()
      .slice(0, 140)
    if (!watermarkText) throw bad('Watermark text cannot be empty')
    const opacity = Math.min(0.65, Math.max(0.05, Number(fields.opacity) || 0.18))
    const rawAngle = fields.angle !== undefined ? String(fields.angle).trim() : ''
    const parsedAngle = rawAngle !== '' ? Number(rawAngle) : NaN
    const angleDeg = Number.isFinite(parsedAngle) ? Math.min(360, Math.max(-360, parsedAngle)) : 45

    let pdfDoc: PDFDocument
    try {
      pdfDoc = await PDFDocument.load(file.buf, { ignoreEncryption: true })
    } catch {
      throw bad('The uploaded file is not a valid or readable PDF.')
    }
    if (pdfDoc.getPageCount() > MAX_WATERMARK_PDF_PAGES) {
      throw bad(`PDF exceeds maximum ${MAX_WATERMARK_PDF_PAGES} pages for watermarking.`)
    }

    const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
    const winAnsiOk = canEncodeWinAnsi(font, watermarkText)
    let fallbackPngImg: any = null
    if (!winAnsiOk) {
      const png = renderUnicodeLinePng(watermarkText, { fontSize: 28, bold: true, rtl: false, widthPt: 480 })
      fallbackPngImg = await pdfDoc.embedPng(png)
    }

    for (const page of pdfDoc.getPages()) {
      const { width, height } = page.getSize()
      const diag = Math.hypot(width, height)
      if (winAnsiOk) {
        const baseWidth = font.widthOfTextAtSize(watermarkText, 24) || 100
        const targetWidth = Math.min(diag * 0.65, width * 0.95)
        const fontSize = Math.min(36, Math.max(14, Math.floor((24 * targetWidth) / baseWidth)))
        const textWidth = font.widthOfTextAtSize(watermarkText, fontSize)
        const rad = (angleDeg * Math.PI) / 180
        const x = width / 2 - (textWidth / 2) * Math.cos(rad)
        const y = height / 2 - (textWidth / 2) * Math.sin(rad)
        page.drawText(watermarkText, {
          x,
          y,
          size: fontSize,
          font,
          color: rgb(0.45, 0.45, 0.45),
          opacity,
          rotate: degrees(angleDeg),
        })
      } else if (fallbackPngImg) {
        page.drawImage(fallbackPngImg, {
          x: width * 0.15,
          y: height * 0.4,
          width: width * 0.7,
          height: 46,
          opacity,
          rotate: degrees(angleDeg),
        })
      }
    }

    const out = Buffer.from(await pdfDoc.save())
    reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="${safeFilename('watermarked-' + path.basename(file.name, ext), 'pdf')}"`)
    return out
  })

  // =========================================================================
  // 4. Dedicated UAE Real Estate Translator (Text & Multipart Document)
  // =========================================================================

  const translateSchema = z.object({
    text: z.string().trim().min(1).max(24_000),
    source_lang: z.enum(SOURCE_LANGS).default('auto'),
    target_lang: z.enum(TARGET_LANGS),
    tone: z.enum(TONES).default('legal_rera'),
    glossary_lock: z.boolean().default(true),
    confidential: z.boolean().default(false),
  })

  app.post('/api/utilities/translate', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const user = requireStaff(req)
    const b = translateSchema.parse(req.body ?? {})
    if (b.confidential && !canAccessCrmVault(user)) {
      throw forbidden('Confidential Mode translation is restricted to Leadership (Owner, Admin, Operations Manager).')
    }

    const result = await runTranslation({
      text: b.text,
      source_lang: b.source_lang,
      target_lang: b.target_lang,
      tone: b.tone,
      glossary_lock: b.glossary_lock,
      confidential: b.confidential,
      user,
    })

    return {
      ...result,
      source_lang: b.source_lang,
      target_lang: b.target_lang,
      tone: b.tone,
      glossary_lock: b.glossary_lock,
      glossary_terms: b.glossary_lock ? UAE_REAL_ESTATE_GLOSSARY.map(g => g.term) : [],
      rtl: RTL_LANGS.has(b.target_lang),
    }
  })

  app.post('/api/utilities/translate-document', { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireStaff(req)
    const { fields, file } = await readSingleMultipartUpload(req)
    const params = z
      .object({
        source_lang: z.enum(SOURCE_LANGS).default('auto'),
        target_lang: z.enum(TARGET_LANGS),
        tone: z.enum(TONES).default('legal_rera'),
        glossary_lock: z.boolean().default(true),
        confidential: z.boolean().default(false),
        output_format: z.enum(['json', 'docx']).default('json'),
      })
      .parse({
        source_lang: fields.source_lang || 'auto',
        target_lang: fields.target_lang,
        tone: fields.tone || 'legal_rera',
        glossary_lock: fields.glossary_lock !== 'false' && fields.glossary_lock !== '0',
        confidential: fields.confidential === 'true' || fields.confidential === '1',
        output_format: fields.output_format === 'docx' || fields.download === '1' ? 'docx' : 'json',
      })

    if (params.confidential && !canAccessCrmVault(user)) {
      throw forbidden('Confidential Mode translation is restricted to Leadership.')
    }

    const ext = path.extname(file.name).toLowerCase()
    const baseName = path.basename(file.name, ext) || 'translated-document'
    const ex =
      ext === '.html' || ext === '.htm' || file.mime === 'text/html'
        ? { text: htmlToText(cleanWordHtml(file.buf.toString('utf8'))), method: 'text' as const, pages: 1 }
        : await extractTextSafe(file.buf, file.name, file.mime)

    if (!ex.text.trim()) throw bad('No readable text found in uploaded document')

    const chunks = chunkTextForTranslation(ex.text, 3500)
    if (!inDemo()) {
      const qs = getUserQuotaStatus(user)
      if (!qs.unlimited && qs.remaining_today !== null && qs.remaining_today < chunks.length) {
        throw new HttpError(
          429,
          `This document requires ${chunks.length} translation chunks, exceeding your remaining daily AI quota (${qs.remaining_today}).`,
        )
      }
    }
    const translatedChunks: string[] = []
    let totalPii = 0
    let model = ''
    let provider = ''
    let zeroRetention = true

    for (let i = 0; i < chunks.length; i++) {
      const r = await runTranslation({
        text: chunks[i]!,
        source_lang: params.source_lang,
        target_lang: params.target_lang,
        tone: params.tone,
        glossary_lock: params.glossary_lock,
        confidential: params.confidential,
        user,
        bypassQuota: i > 0,
      })
      if (i > 0 && !inDemo()) {
        recordUserUsage(user, r.tokens)
      }
      translatedChunks.push(r.translated_text)
      totalPii += r.pii_redacted
      model = r.model
      provider = r.provider
      zeroRetention = zeroRetention && r.zero_retention
    }

    const translatedText = translatedChunks.join('\n\n')
    const isRtl = RTL_LANGS.has(params.target_lang)
    const translatedHtml = translatedText
      .split(/\n{2,}/)
      .map(p => `<p${isRtl ? ' dir="rtl"' : ''}>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
      .join('\n')

    const docxBuf = await buildDocxBuffer({
      title: `${baseName} (${params.target_lang.toUpperCase()})`,
      html_content: translatedHtml,
      rtl: isRtl,
      include_letterhead: true,
      include_seal: false,
    })

    if (params.output_format === 'docx') {
      reply
        .header('content-type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
        .header('content-disposition', `attachment; filename="${safeFilename(baseName + '-' + params.target_lang, 'docx')}"`)
      return docxBuf
    }

    return {
      filename: file.name,
      source_lang: params.source_lang,
      target_lang: params.target_lang,
      tone: params.tone,
      glossary_lock: params.glossary_lock,
      rtl: isRtl,
      extraction: { method: ex.method, pages: ex.pages },
      chunks: chunks.length,
      translated_text: translatedText,
      docx_base64: docxBuf.toString('base64'),
      docx_filename: safeFilename(`${baseName}-${params.target_lang}`, 'docx'),
      model,
      provider,
      zero_retention: zeroRetention,
      pii_redacted: totalPii,
    }
  })
}
