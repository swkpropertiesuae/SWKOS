import { createZip } from './xlsx-builder'
import { getLetterheadBuffers, pngDimensions } from '../lib/letterhead-assets'

export interface PptxSlideSpec {
  eyebrow: string
  title: string
  subtitle?: string
  bullets?: string[]
  metrics?: { label: string; value: string }[]
  columns?: { heading: string; items: string[] }[]
  footer: string
  dark?: boolean
}

const xmlEsc = (s: unknown): string =>
  String(s ?? '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const safeHex = (v: string | undefined, fb: string): string => {
  const clean = String(v ?? '').trim().replace(/^#/, '')
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean.toUpperCase() : fb
}

const safeAlign = (v: unknown): '' | 'l' | 'ctr' | 'r' =>
  v === 'l' || v === 'ctr' || v === 'r' ? v : ''

function textShape(opts: {
  id: number
  name: string
  x: number
  y: number
  cx: number
  cy: number
  paragraphs: { text: string; sizePt?: number; bold?: boolean; color?: string; align?: 'l' | 'ctr' | 'r'; spaceAfterPt?: number }[]
  fill?: string
  border?: string
}): string {
  const fillHex = opts.fill ? safeHex(opts.fill, 'FFFFFF') : ''
  const borderHex = opts.border ? safeHex(opts.border, 'CCCCCC') : ''
  const fillXml = fillHex ? `<a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>` : `<a:noFill/>`
  const lineXml = borderHex
    ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${borderHex}"/></a:solidFill></a:ln>`
    : `<a:ln><a:noFill/></a:ln>`
  const pXml = opts.paragraphs
    .map(p => {
      const sz = Math.max(100, Math.min(20000, Math.round((Number(p.sizePt) || 14) * 100)))
      const col = safeHex(p.color, '1E2926')
      const b = p.bold ? ' b="1"' : ''
      const a = safeAlign(p.align)
      const algn = a ? ` algn="${a}"` : ''
      const spc = p.spaceAfterPt && Number.isFinite(p.spaceAfterPt) ? `<a:spcAft><a:spcPts val="${Math.max(0, Math.round(p.spaceAfterPt * 100))}"/></a:spcAft>` : ''
      return `<a:p><a:pPr${algn}>${spc}</a:pPr><a:r><a:rPr lang="en-US" sz="${sz}"${b} dirty="0"><a:solidFill><a:srgbClr val="${col}"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${xmlEsc(p.text)}</a:t></a:r></a:p>`
    })
    .join('')

  return `<p:sp>
  <p:nvSpPr><p:cNvPr id="${opts.id}" name="${xmlEsc(opts.name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
  <p:spPr>
    <a:xfrm><a:off x="${opts.x}" y="${opts.y}"/><a:ext cx="${opts.cx}" cy="${opts.cy}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
    ${fillXml}
    ${lineXml}
  </p:spPr>
  <p:txBody>
    <a:bodyPr wrap="square" lIns="127000" tIns="76200" rIns="127000" bIns="76200"/>
    <a:lstStyle/>
    ${pXml}
  </p:txBody>
</p:sp>`
}

function rectShape(id: number, name: string, x: number, y: number, cx: number, cy: number, fill: string): string {
  const fillHex = safeHex(fill, '0A192F')
  return `<p:sp>
  <p:nvSpPr><p:cNvPr id="${id}" name="${xmlEsc(name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
  <p:spPr>
    <a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
    <a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>
    <a:ln><a:noFill/></a:ln>
  </p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody>
</p:sp>`
}

function pictureShape(id: number, name: string, relId: string, x: number, y: number, cx: number, cy: number): string {
  return `<p:pic>
  <p:nvPicPr>
    <p:cNvPr id="${id}" name="${xmlEsc(name)}" descr="SWK Properties Official Logo"/>
    <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
    <p:nvPr/>
  </p:nvPicPr>
  <p:blipFill>
    <a:blip r:embed="${relId}"/>
    <a:stretch><a:fillRect/></a:stretch>
  </p:blipFill>
  <p:spPr>
    <a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
  </p:spPr>
</p:pic>`
}

export interface PptxThemePalette {
  primary?: string
  accent?: string
  surface?: string
  ink?: string
}

function mixHex(baseHex: string, targetHex: string, ratio: number): string {
  const parse = (h: string) => {
    const clean = h.replace(/^#/, '')
    return [parseInt(clean.slice(0, 2), 16) || 0, parseInt(clean.slice(2, 4), 16) || 0, parseInt(clean.slice(4, 6), 16) || 0]
  }
  const [r1, g1, b1] = parse(baseHex)
  const [r2, g2, b2] = parse(targetHex)
  const mix = (a: number, b: number) => Math.max(0, Math.min(255, Math.round(a + (b - a) * ratio)))
  return [mix(r1, r2), mix(g1, g2), mix(b1, b2)].map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase()
}

// 16:9 widescreen slide canvas: 12192000 x 6858000 EMU (13.333 in x 7.5 in)
function buildSlideXml(
  slide: PptxSlideSpec,
  index: number,
  total: number,
  pal?: PptxThemePalette,
  logoMeta?: { relId: string; ratio: number } | null,
): string {
  const primary = safeHex(pal?.primary, '0A192F')
  const accent = safeHex(pal?.accent, '144272')
  const surface = safeHex(pal?.surface, 'F4F7FA')
  const ink = safeHex(pal?.ink, '1A202C')
  const dark = Boolean(slide.dark)
  const bgColor = dark ? primary : surface
  const titleColor = dark ? 'FFFFFF' : primary
  const subColor = dark ? mixHex(accent, 'FFFFFF', 0.55) : mixHex(ink, 'FFFFFF', 0.28)
  const bodyColor = dark ? 'EBF1F6' : ink
  const gold = dark ? mixHex(accent, 'FFFFFF', 0.45) : accent
  const darkCardFill = mixHex(primary, 'FFFFFF', 0.08)
  const darkPanelFill = mixHex(primary, 'FFFFFF', 0.05)
  const darkBorder = mixHex(primary, 'FFFFFF', 0.22)
  const lightBorder = mixHex(surface, ink, 0.14)
  const darkHeading = mixHex(accent, 'FFFFFF', 0.5)
  const footerRule = dark ? accent : mixHex(surface, ink, 0.18)

  const shapes: string[] = []
  let sid = 2

  // Architectural two-tone top letterhead bar (left 70% Midnight Navy / Primary, right 30% Architectural Blue / Accent)
  shapes.push(rectShape(sid++, 'TopArchLeft', 0, 0, 8450000, 110000, dark ? accent : primary))
  shapes.push(rectShape(sid++, 'TopArchRight', 8520000, 0, 3672000, 110000, dark ? mixHex(accent, 'FFFFFF', 0.35) : accent))
  // Left brand spine bar on dark slides
  if (dark) {
    shapes.push(rectShape(sid++, 'SidePanel', 0, 110000, 180000, 6748000, accent))
  }

  // Official SWK Properties logo in top-right brand zone (light logo on light slides, dark logo on dark slides)
  if (logoMeta) {
    const logoW = dark ? 2150000 : 1850000
    const logoH = Math.max(350000, Math.round(logoW * logoMeta.ratio))
    const logoX = 11510000 - logoW
    const logoY = dark ? 300000 : 250000
    shapes.push(pictureShape(sid++, 'SwkBrandLogo', logoMeta.relId, logoX, logoY, logoW, logoH))
  }

  // Eyebrow + Title + Subtitle
  shapes.push(
    textShape({
      id: sid++,
      name: 'Header',
      x: 680000,
      y: dark ? 1100000 : 340000,
      cx: logoMeta ? 8650000 : 10830000,
      cy: dark ? 2400000 : 1380000,
      paragraphs: [
        { text: String(slide.eyebrow ?? '').toUpperCase(), sizePt: 11, bold: true, color: gold, spaceAfterPt: 6 },
        { text: String(slide.title ?? ''), sizePt: dark ? 34 : 25, bold: true, color: titleColor, spaceAfterPt: 8 },
        ...(slide.subtitle ? [{ text: String(slide.subtitle), sizePt: dark ? 15 : 13, color: subColor, spaceAfterPt: 4 }] : []),
      ],
    }),
  )

  let cursorY = dark ? 3600000 : 1820000

  // KPI Metric cards (up to 4 horizontally)
  if (slide.metrics?.length) {
    const mList = slide.metrics.slice(0, 4)
    const gap = 220000
    const cardW = Math.floor((10830000 - gap * (mList.length - 1)) / mList.length)
    mList.forEach((m, i) => {
      shapes.push(
        textShape({
          id: sid++,
          name: `Metric_${i + 1}`,
          x: 680000 + i * (cardW + gap),
          y: cursorY,
          cx: cardW,
          cy: 1080000,
          fill: dark ? darkCardFill : 'FFFFFF',
          border: dark ? accent : lightBorder,
          paragraphs: [
            { text: String(m.label ?? '').toUpperCase(), sizePt: 9.5, bold: true, color: gold, spaceAfterPt: 6 },
            { text: String(m.value ?? ''), sizePt: 17, bold: true, color: dark ? 'FFFFFF' : primary },
          ],
        }),
      )
    })
    cursorY += 1280000
  }

  // Two-column layout if columns provided
  if (slide.columns?.length) {
    const cols = slide.columns.slice(0, 2)
    const gap = 320000
    const colW = Math.floor((10830000 - gap * (cols.length - 1)) / cols.length)
    const availH = Math.max(1600000, 6100000 - cursorY)
    cols.forEach((col, ci) => {
      shapes.push(
        textShape({
          id: sid++,
          name: `Col_${ci + 1}`,
          x: 680000 + ci * (colW + gap),
          y: cursorY,
          cx: colW,
          cy: availH,
          fill: dark ? darkPanelFill : 'FFFFFF',
          border: dark ? darkBorder : lightBorder,
          paragraphs: [
            { text: col.heading, sizePt: 13.5, bold: true, color: dark ? darkHeading : primary, spaceAfterPt: 8 },
            ...col.items.slice(0, 8).map(item => ({
              text: `•  ${item}`,
              sizePt: 11.5,
              color: bodyColor,
              spaceAfterPt: 5,
            })),
          ],
        }),
      )
    })
  } else if (slide.bullets?.length) {
    const availH = Math.max(1600000, 6100000 - cursorY)
    shapes.push(
      textShape({
        id: sid++,
        name: 'Bullets',
        x: 680000,
        y: cursorY,
        cx: 10830000,
        cy: availH,
        fill: dark ? darkPanelFill : 'FFFFFF',
        border: dark ? darkBorder : lightBorder,
        paragraphs: slide.bullets.slice(0, 10).map(b => ({
          text: `•  ${b}`,
          sizePt: 13,
          color: bodyColor,
          spaceAfterPt: 7,
        })),
      }),
    )
  }

  // Footer band
  shapes.push(rectShape(sid++, 'FooterRule', 680000, 6280000, 10830000, 18000, footerRule))
  shapes.push(
    textShape({
      id: sid++,
      name: 'FooterText',
      x: 680000,
      y: 6330000,
      cx: 9500000,
      cy: 360000,
      paragraphs: [{ text: slide.footer, sizePt: 9.5, color: dark ? 'D7CFC0' : '5C6B66' }],
    }),
  )
  shapes.push(
    textShape({
      id: sid++,
      name: 'SlideNum',
      x: 10200000,
      y: 6330000,
      cx: 1310000,
      cy: 360000,
      paragraphs: [{ text: `${index} / ${total}`, sizePt: 9.5, bold: true, color: gold, align: 'r' }],
    }),
  )

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgColor}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes.join('\n      ')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`
}

/** Build a valid 16:9 OOXML PowerPoint (.pptx) file from slide specs. */
export function buildPptxBuffer(slides: PptxSlideSpec[], palette?: PptxThemePalette): Buffer {
  const primary = safeHex(palette?.primary, '0A192F')
  const accent = safeHex(palette?.accent, '144272')
  const surface = safeHex(palette?.surface, 'F4F7FA')
  const safePalette: PptxThemePalette = {
    primary,
    accent,
    surface,
    ink: safeHex(palette?.ink, '1A202C'),
  }
  const safeSlides = slides.length ? slides : [{ eyebrow: 'SWK Properties', title: 'Presentation', footer: 'SWK Properties LLC' }]
  const n = safeSlides.length

  const lhBufs = getLetterheadBuffers()
  const logoLightBuf = lhBufs.logo
  const logoDarkBuf = lhBufs.logoDark || lhBufs.logo
  const lightDims = pngDimensions(logoLightBuf)
  const darkDims = pngDimensions(logoDarkBuf)
  const lightRatio = lightDims ? lightDims.height / lightDims.width : 1204 / 2624
  const darkRatio = darkDims ? darkDims.height / darkDims.width : 1204 / 2624

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${safeSlides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('\n  ')}
</Types>`

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`

  const presXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
    ${safeSlides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('\n    ')}
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`

  const presRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${safeSlides.map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join('\n  ')}
</Relationships>`

  const slideMasterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  <p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles>
</p:sldMaster>`

  const slideMasterRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`

  const slideLayoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`

  const slideLayoutRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`

  const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="SWK Corporate">
  <a:themeElements>
    <a:clrScheme name="SWK">
      <a:dk1><a:srgbClr val="${primary}"/></a:dk1><a:lt1><a:srgbClr val="${surface}"/></a:lt1>
      <a:dk2><a:srgbClr val="1A202C"/></a:dk2><a:lt2><a:srgbClr val="EBF1F6"/></a:lt2>
      <a:accent1><a:srgbClr val="${accent}"/></a:accent1><a:accent2><a:srgbClr val="${primary}"/></a:accent2>
      <a:accent3><a:srgbClr val="2C74B3"/></a:accent3><a:accent4><a:srgbClr val="4A5568"/></a:accent4>
      <a:accent5><a:srgbClr val="B4C0CC"/></a:accent5><a:accent6><a:srgbClr val="D5E3EE"/></a:accent6>
      <a:hlink><a:srgbClr val="${accent}"/></a:hlink><a:folHlink><a:srgbClr val="2C74B3"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="SWK"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>
    <a:fmtScheme name="SWK">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`

  const makeSlideRel = (logoTarget: string | null) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${
    logoTarget
      ? `\n  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${logoTarget}"/>`
      : ''
  }
</Relationships>`

  const files: { name: string; content: string | Buffer }[] = [
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'ppt/presentation.xml', content: presXml },
    { name: 'ppt/_rels/presentation.xml.rels', content: presRels },
    { name: 'ppt/slideMasters/slideMaster1.xml', content: slideMasterXml },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', content: slideMasterRels },
    { name: 'ppt/slideLayouts/slideLayout1.xml', content: slideLayoutXml },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', content: slideLayoutRels },
    { name: 'ppt/theme/theme1.xml', content: themeXml },
  ]
  if (logoLightBuf) files.push({ name: 'ppt/media/logo-light.png', content: logoLightBuf })
  if (logoDarkBuf) files.push({ name: 'ppt/media/logo-dark.png', content: logoDarkBuf })

  safeSlides.forEach((s, idx) => {
    const isDark = Boolean(s.dark)
    const hasLogo = isDark ? Boolean(logoDarkBuf) : Boolean(logoLightBuf)
    const logoTarget = hasLogo ? (isDark ? '../media/logo-dark.png' : '../media/logo-light.png') : null
    const logoMeta = hasLogo ? { relId: 'rId2', ratio: isDark ? darkRatio : lightRatio } : null
    files.push({ name: `ppt/slides/slide${idx + 1}.xml`, content: buildSlideXml(s, idx + 1, n, safePalette, logoMeta) })
    files.push({ name: `ppt/slides/_rels/slide${idx + 1}.xml.rels`, content: makeSlideRel(logoTarget) })
  })

  return createZip(files)
}
