// Adds the running footer and page numbers to every page except the cover, part openers and closing page.
import { readFileSync, writeFileSync } from 'node:fs'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
const [src, out, skipJson] = process.argv.slice(2)
const skip = new Set(JSON.parse(skipJson))
const doc = await PDFDocument.load(readFileSync(src))
const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold)
const petrol = rgb(15/255, 42/255, 51/255), muted = rgb(.45, .52, .56), brass = rgb(154/255, 114/255, 40/255)
doc.getPages().forEach((pg, i) => {
  const n = i + 1
  if (skip.has(n) || n === 1) return
  const { width } = pg.getSize()
  pg.drawLine({ start: { x: 42.5, y: 38 }, end: { x: width - 42.5, y: 38 }, thickness: 0.5, color: rgb(.86, .89, .91) })
  pg.drawText('SWK OS', { x: 42.5, y: 26, size: 7.5, font: fb, color: petrol })
  pg.drawText("The Owner's Book  ·  Prepared for Mr. Shabib Siraj  ·  by Shameem Harfath S M, DigitalBurj", { x: 76, y: 26, size: 7.5, font: f, color: muted })
  const t = String(n), w = fb.widthOfTextAtSize(t, 9)
  pg.drawText(t, { x: width - 42.5 - w, y: 25.5, size: 9, font: fb, color: brass })
})
doc.setTitle("SWK OS: The Owner's Book"); doc.setAuthor('Shameem Harfath S M, DigitalBurj'); doc.setSubject('Working manual for SWK OS, prepared for Mr. Shabib Siraj')
writeFileSync(out, await doc.save())
