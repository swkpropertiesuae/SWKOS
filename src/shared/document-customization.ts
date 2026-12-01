/**
 * Shared Pre-Send / Pre-Download Document Customization Specification.
 * Enables View / Hide / Edit control over every element of any SWK document
 * (letterhead chrome, footer columns, watermark, operational sections, metadata rows,
 * line items, and individual Studio/Word HTML blocks) before final Print, PDF, DOCX,
 * JPEG download, or emailing to a client.
 */

export interface DocumentShowFlags {
  // Corporate Letterhead & Footer Chrome
  topBar: boolean
  logo: boolean
  headerDetails: boolean
  headerDivider: boolean
  watermark: boolean
  footerDivider: boolean
  footer: boolean
  footerHq: boolean
  footerContact: boolean
  footerRegulatory: boolean
  bottomBar: boolean
  pageNumbers: boolean
  footerNote: boolean
  // Operational Document Sections
  recipient: boolean
  titleBlock: boolean
  statusWatermark: boolean
  partyBox: boolean
  metaTable: boolean
  lineItems: boolean
  amountInWords: boolean
  totals: boolean
  paymentDetails: boolean
  termsNotes: boolean
  qrCode: boolean
  timeline: boolean
  signatures: boolean
  issuanceNotice: boolean
  guidanceNotes: boolean
}

export interface DocumentLetterheadOverrides {
  companyName?: string
  addressLine1?: string
  addressLine2?: string
  website?: string
  phone?: string
  email?: string
  tradeLicense?: string
  orn?: string
  footerNote?: string
}

export interface DocumentCustomization {
  show: DocumentShowFlags
  letterhead: DocumentLetterheadOverrides
  /** Editable field overrides keyed by stable field ID (e.g. 'title', 'recipient', 'notes', 'terms', 'issuanceNotice', 'meta:Date', 'row:0:description') */
  fields: Record<string, string>
  /** Metadata row labels hidden by the user (e.g. 'Due date', 'Our deal ref.') */
  hiddenMetaKeys: string[]
  /** Line-item row indexes hidden by the user */
  hiddenRowIndexes: number[]
  /** Studio / Word HTML block IDs hidden by the user (e.g. 'blk-0', 'blk-2') */
  hiddenBlockIds: string[]
  /** Optional full edited HTML body for Studio/Word documents (sanitized server-side) */
  customBodyHtml?: string
}

export const DEFAULT_DOC_SHOW: DocumentShowFlags = {
  topBar: true,
  logo: true,
  headerDetails: true,
  headerDivider: true,
  watermark: true,
  footerDivider: true,
  footer: true,
  footerHq: true,
  footerContact: true,
  footerRegulatory: true,
  bottomBar: true,
  pageNumbers: true,
  footerNote: true,
  recipient: true,
  titleBlock: true,
  statusWatermark: true,
  partyBox: true,
  metaTable: true,
  lineItems: true,
  amountInWords: true,
  totals: true,
  paymentDetails: true,
  termsNotes: true,
  qrCode: true,
  timeline: true,
  signatures: true,
  issuanceNotice: true,
  guidanceNotes: false,
}

export function createDefaultCustomization(): DocumentCustomization {
  return {
    show: { ...DEFAULT_DOC_SHOW },
    letterhead: {},
    fields: {},
    hiddenMetaKeys: [],
    hiddenRowIndexes: [],
    hiddenBlockIds: [],
  }
}

export function mergeDocCustomization(
  raw?: Partial<DocumentCustomization> | null,
): DocumentCustomization {
  const base = createDefaultCustomization()
  if (!raw || typeof raw !== 'object') return base
  const show: DocumentShowFlags = { ...base.show }
  if (raw.show && typeof raw.show === 'object') {
    for (const k of Object.keys(base.show) as Array<keyof DocumentShowFlags>) {
      if (typeof (raw.show as any)[k] === 'boolean') {
        show[k] = (raw.show as any)[k]
      }
    }
  }
  const letterhead: DocumentLetterheadOverrides = {}
  if (raw.letterhead && typeof raw.letterhead === 'object') {
    for (const k of [
      'companyName', 'addressLine1', 'addressLine2', 'website', 'phone',
      'email', 'tradeLicense', 'orn', 'footerNote',
    ] as const) {
      if (typeof (raw.letterhead as any)[k] === 'string') {
        letterhead[k] = String((raw.letterhead as any)[k]).slice(0, 300)
      }
    }
  }
  const fields: Record<string, string> = {}
  if (raw.fields && typeof raw.fields === 'object') {
    let count = 0
    for (const [k, v] of Object.entries(raw.fields)) {
      if (count >= 250) break
      if (typeof v === 'string' && k.length <= 120) {
        fields[k] = v.slice(0, 20_000)
        count++
      }
    }
  }
  const hiddenMetaKeys = Array.isArray(raw.hiddenMetaKeys)
    ? raw.hiddenMetaKeys.filter(x => typeof x === 'string').slice(0, 100)
    : []
  const hiddenRowIndexes = Array.isArray(raw.hiddenRowIndexes)
    ? raw.hiddenRowIndexes.filter(x => typeof x === 'number' && Number.isInteger(x) && x >= 0).slice(0, 500)
    : []
  const hiddenBlockIds = Array.isArray(raw.hiddenBlockIds)
    ? raw.hiddenBlockIds.filter(x => typeof x === 'string').slice(0, 300)
    : []
  const customBodyHtml = typeof raw.customBodyHtml === 'string' ? raw.customBodyHtml.slice(0, 4_000_000) : undefined
  return {
    show,
    letterhead,
    fields,
    hiddenMetaKeys,
    hiddenRowIndexes,
    hiddenBlockIds,
    customBodyHtml,
  }
}

export interface HtmlDocBlock {
  id: string
  index: number
  tag: string
  label: string
  preview: string
  html: string
}

const stripTags = (s: string) =>
  s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/\s+/g, ' ').trim()

/**
 * Splits an HTML document body into logical top-level blocks so users can
 * individually View, Hide, or Edit any paragraph, heading, metadata bar, subject bar,
 * table, list, callout, or signature block before downloading or sending.
 */
export function splitHtmlIntoBlocks(html: string): HtmlDocBlock[] {
  const src = String(html || '').trim()
  if (!src) return []
  const blocks: HtmlDocBlock[] = []
  let i = 0
  const len = src.length
  const voidTags = new Set(['br', 'hr', 'img', 'col', 'input', 'meta', 'link'])

  while (i < len) {
    while (i < len && /\s/.test(src[i]!)) i++
    if (i >= len) break
    if (src[i] !== '<') {
      const next = src.indexOf('<', i)
      const end = next === -1 ? len : next
      const chunk = src.slice(i, end).trim()
      if (chunk) {
        blocks.push(makeBlock(blocks.length, 'p', `<p>${chunk}</p>`))
      }
      i = end
      continue
    }
    // HTML comment
    if (src.startsWith('<!--', i)) {
      const end = src.indexOf('-->', i + 4)
      i = end === -1 ? len : end + 3
      continue
    }
    const openMatch = /^<([a-zA-Z][a-zA-Z0-9]*)\b[^>]*(\/?)>/.exec(src.slice(i))
    if (!openMatch) {
      i++
      continue
    }
    const tag = openMatch[1]!.toLowerCase()
    const selfClosed = openMatch[2] === '/' || voidTags.has(tag)
    if (selfClosed) {
      const chunk = openMatch[0]
      blocks.push(makeBlock(blocks.length, tag, chunk))
      i += chunk.length
      continue
    }
    // Walk matching nested tags of the same tag name
    let depth = 1
    let pos = i + openMatch[0].length
    const tagRe = new RegExp(`<(\\/?)${tag}\\b[^>]*(\\/?)>`, 'gi')
    tagRe.lastIndex = pos
    let m: RegExpExecArray | null
    let endPos = len
    while ((m = tagRe.exec(src)) !== null) {
      if (m[1] === '/') {
        depth--
        if (depth === 0) {
          endPos = m.index + m[0].length
          break
        }
      } else if (m[2] !== '/') {
        depth++
      }
    }
    const chunk = src.slice(i, endPos)
    blocks.push(makeBlock(blocks.length, tag, chunk))
    i = endPos
  }
  return blocks
}

function makeBlock(index: number, tag: string, html: string): HtmlDocBlock {
  const txt = stripTags(html)
  const clsMatch = /\bclass="([^"]+)"/i.exec(html)
  const cls = clsMatch?.[1] || ''
  let kindLabel = tag.toUpperCase()
  if (cls.includes('lh-ref-row') || cls.includes('doc-meta')) kindLabel = 'Reference & Date'
  else if (cls.includes('lh-recipient')) kindLabel = 'Recipient Block'
  else if (cls.includes('lh-subject')) kindLabel = 'Subject Line'
  else if (cls.includes('lh-signatory') || cls.includes('sig')) kindLabel = 'Signature Block'
  else if (cls.includes('contact-strip')) kindLabel = 'Contact Strip'
  else if (cls.includes('cover')) kindLabel = 'Cover Banner'
  else if (cls.includes('note') || cls.includes('guidance')) kindLabel = 'Guidance / Note'
  else if (cls.includes('kicker')) kindLabel = 'Eyebrow / Kicker'
  else if (tag === 'h1') kindLabel = 'Document Title'
  else if (tag === 'h2') kindLabel = 'Section Heading'
  else if (tag === 'h3' || tag === 'h4') kindLabel = 'Sub-heading'
  else if (tag === 'table') kindLabel = 'Table'
  else if (tag === 'ul' || tag === 'ol') kindLabel = 'List'
  else if (tag === 'hr') kindLabel = 'Divider'
  else if (tag === 'p') kindLabel = 'Paragraph'
  else if (tag === 'div') kindLabel = 'Section Block'

  const preview = txt.slice(0, 72) || (tag === 'hr' ? 'Horizontal rule' : `Empty ${tag}`)
  const label = txt && ['h1', 'h2', 'h3', 'h4'].includes(tag)
    ? `${kindLabel}: ${txt.slice(0, 44)}`
    : `${kindLabel} ${index + 1}`

  return {
    id: `blk-${index}`,
    index,
    tag,
    label,
    preview,
    html,
  }
}

/**
 * Removes hidden blocks (and optionally guidance notes) from an HTML document before
 * final Print / PDF / DOCX / JPEG / Email delivery.
 */
export function filterHtmlBlocks(
  html: string,
  hiddenBlockIds: readonly string[],
  opts: { includeGuidance?: boolean; markHiddenForEdit?: boolean } = {},
): string {
  const hiddenSet = new Set(hiddenBlockIds)
  if (!hiddenSet.size && opts.includeGuidance !== false && !opts.markHiddenForEdit) return html
  const blocks = splitHtmlIntoBlocks(html)
  const out: string[] = []
  for (const blk of blocks) {
    const isHidden = hiddenSet.has(blk.id)
    const isGuidance = /\bclass="[^"]*\bguidance\b[^"]*"/i.test(blk.html)
    if (isGuidance && opts.includeGuidance === false && !opts.markHiddenForEdit) continue
    if (isHidden) {
      if (opts.markHiddenForEdit) {
        out.push(`<div class="lh-hidden" data-block-id="${blk.id}">${blk.html}</div>`)
      }
      continue
    }
    out.push(blk.html)
  }
  return out.join('\n')
}
