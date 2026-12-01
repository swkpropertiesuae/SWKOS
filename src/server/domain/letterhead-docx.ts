import fs from 'node:fs'
import path from 'node:path'
import {
  AlignmentType, BorderStyle, Footer, Header, HorizontalPositionAlign, HorizontalPositionRelativeFrom, ImageRun, Paragraph, Table, TableCell, TableRow,
  TextRun, VerticalPositionAlign, VerticalPositionRelativeFrom, WidthType, TextWrappingType,
} from 'docx'
import { corporateFooterDetails, letterheadAddressLines, type FooterCompany } from '../../shared/corporate-footer'

/**
 * The SWK corporate letterhead for Word documents, built to match SWK_Properties_Corporate_Letterhead.docx:
 * navy/blue band across the top of every page, horizontal logo with the company block, blue→grey rule,
 * centred emblem watermark, diamond rule, Headquarters / Direct contact / Regulatory footer, bottom band.
 */
const NAVY = '101823', BLUE = '235576', GREY = '4C5A65'
const A4_W = 794, A4_H = 1123 // px at 96 dpi

const cache = new Map<string, Buffer | null>()
function art(name: string): Buffer | null {
  if (cache.has(name)) return cache.get(name)!
  let buf: Buffer | null = null
  for (const base of ['dist/web', 'public']) {
    try { buf = fs.readFileSync(path.resolve(base, 'brand/swk2', name)); break } catch { /* next */ }
  }
  cache.set(name, buf)
  return buf
}

const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const noBorders = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE }
const run = (text: string, o: { bold?: boolean; color?: string; size?: number; spacing?: number } = {}) =>
  new TextRun({ text, bold: o.bold, color: o.color ?? GREY, size: o.size ?? 15, characterSpacing: o.spacing, font: 'Inter' })
const anchoredImage = (data: Buffer, width: number, height: number, x: number, y: number, behind = false) =>
  new ImageRun({
    type: 'png', data, transformation: { width, height },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: Math.round(x * 9525) },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: Math.round(y * 9525) },
      behindDocument: behind, allowOverlap: true, wrap: { type: TextWrappingType.NONE },
    },
  })

export function letterheadHeader(s: FooterCompany, opts: { rtl?: boolean; watermark?: boolean } = {}): Header {
  const c = corporateFooterDetails(s)
  const [a1, a2] = letterheadAddressLines(c.address)
  const top = art('letterhead/top-band.png'), logo = art('letterhead/logo.png'), rule = art('letterhead/header-rule.png'), wm = art('letterhead/watermark.png')
  const children: (Paragraph | Table)[] = []
  const anchors: ImageRun[] = []
  if (top) anchors.push(anchoredImage(top, A4_W, Math.round(A4_W * 70 / 2480), 0, 0))
  if (wm && opts.watermark !== false) {
    const w = 300, h = Math.round(300 * 1442 / 918)
    anchors.push(new ImageRun({
      type: 'png', data: wm, transformation: { width: w, height: h },
      floating: { horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, align: HorizontalPositionAlign.CENTER }, verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, align: VerticalPositionAlign.CENTER }, behindDocument: true, allowOverlap: true, wrap: { type: TextWrappingType.NONE } },
    }))
  }
  children.push(new Paragraph({ spacing: { before: 0, after: 420 }, children: anchors.length ? anchors : [new TextRun('')] }))
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, borders: noBorders,
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: 45, type: WidthType.PERCENTAGE }, borders: noBorders, children: [new Paragraph({ children: logo ? [new ImageRun({ type: 'png', data: logo, transformation: { width: 200, height: Math.round(200 * 827 / 2933) } })] : [run(c.name, { bold: true, color: NAVY, size: 28 })] })] }),
      new TableCell({ width: { size: 55, type: WidthType.PERCENTAGE }, borders: noBorders, children: [
        new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(c.name.toUpperCase(), { bold: true, color: NAVY, size: 19, spacing: 40 })] }),
        new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(a1)] }),
        new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(a2)] }),
        new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(c.websites[0] ?? c.website, { bold: true, color: BLUE })] }),
      ] }),
    ] })],
  }))
  if (rule) children.push(new Paragraph({ spacing: { before: 120, after: 240 }, children: [new ImageRun({ type: 'png', data: rule, transformation: { width: 640, height: 4 } })] }))
  return new Header({ children })
}

export function letterheadFooter(s: FooterCompany, opts: { note?: string } = {}): Footer {
  const c = corporateFooterDetails(s)
  const [a1, a2] = letterheadAddressLines(c.address)
  const rule = art('letterhead/footer-rule.png'), band = art('letterhead/bottom-band.png')
  const head = (t: string, align: (typeof AlignmentType)[keyof typeof AlignmentType]) => new Paragraph({ alignment: align, children: [run(t.toUpperCase(), { bold: true, color: NAVY, size: 13, spacing: 30 })] })
  const line = (t: string, align: (typeof AlignmentType)[keyof typeof AlignmentType], o: { bold?: boolean; color?: string } = {}) => new Paragraph({ alignment: align, children: [run(t, { size: 14, ...o })] })
  const cell = (paras: Paragraph[]) => new TableCell({ width: { size: 33, type: WidthType.PERCENTAGE }, borders: noBorders, children: paras })
  const children: (Paragraph | Table)[] = []
  if (rule) children.push(new Paragraph({ spacing: { after: 60 }, children: [new ImageRun({ type: 'png', data: rule, transformation: { width: 640, height: 9 } })] }))
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, borders: noBorders,
    rows: [new TableRow({ children: [
      cell([head('Headquarters', AlignmentType.LEFT), line(a1, AlignmentType.LEFT), line(a2, AlignmentType.LEFT)]),
      cell([head('Direct contact', AlignmentType.CENTER), line([c.phone, c.email].filter(Boolean).join('  |  '), AlignmentType.CENTER), line(c.websites[0] ?? c.website, AlignmentType.CENTER, { bold: true, color: BLUE })]),
      cell([head('Regulatory', AlignmentType.RIGHT), line(`DED License: ${c.tradeLicense}`, AlignmentType.RIGHT), line(`RERA ORN: ${c.orn}  |  Dubai, UAE`, AlignmentType.RIGHT)]),
    ] })],
  }))
  if (opts.note) children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [run(opts.note, { size: 13 })] }))
  if (band) children.push(new Paragraph({ children: [anchoredImage(band, A4_W, Math.round(A4_W * 56 / 2480), 0, A4_H - Math.round(A4_W * 56 / 2480))] }))
  return new Footer({ children })
}

/** A4 page with room for the letterhead. Twips: 1 mm ≈ 56.7. */
export const LETTERHEAD_PAGE = {
  size: { width: 11906, height: 16838 },
  margin: { top: 2600, bottom: 2100, left: 1000, right: 1000, header: 0, footer: 300 },
}

/** The same artwork embedded into a pdf-lib document (for PDFs drawn on the server without a browser). */
export async function embedLetterheadArt(pdf: { embedPng: (b: Buffer) => Promise<any> }) {
  const load = async (name: string) => { const b = art(name); return b ? pdf.embedPng(b) : null }
  return {
    top: await load('letterhead/top-band.png'), bottom: await load('letterhead/bottom-band.png'), rule: await load('letterhead/header-rule.png'),
    frule: await load('letterhead/footer-rule.png'), logo: await load('letterhead/logo.png'), wm: await load('letterhead/watermark.png'),
  }
}

/** Body text in the letterhead's typeface (Inter, falling back to the reader's sans-serif). */
export const LETTERHEAD_STYLES = { default: { document: { run: { font: 'Inter', size: 20, color: '101823' }, paragraph: { spacing: { after: 140, line: 300 } } } } }
