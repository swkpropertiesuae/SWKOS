// Prints book.html to PDF with the pre-installed Chromium.
import { chromium } from 'playwright-core'
const [src, out] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const p = await b.newPage()
await p.goto('file://' + src, { waitUntil: 'networkidle' })
await p.evaluate(() => document.fonts.ready)
await p.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true })
await b.close()
