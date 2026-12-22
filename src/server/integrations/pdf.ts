import fs from 'node:fs'
import path from 'node:path'
import { chromium,type Browser } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import { corporatePdfFooter } from '../../shared/corporate-footer'
import type { DocumentCustomization } from '../../shared/document-customization'
import { publicSettings } from '../settings'
import { config } from '../config'
import { bad } from '../util'

function findChrome(): string | undefined {
  const cand = [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].filter(Boolean) as string[]
  const pw = process.env.PLAYWRIGHT_BROWSERS_PATH
  if (pw && fs.existsSync(pw)) for (const d of fs.readdirSync(pw).filter(x => /^chromium-\d+/.test(x))) cand.push(path.join(pw, d, 'chrome-linux', 'chrome'), path.join(pw, d, 'chrome-linux64', 'chrome'))
  return cand.find(p => { try { return fs.existsSync(p) } catch { return false } })
}
export const pdfAvailable = () => !!findChrome()

/** Clients receive these files: the document properties name the company, not the software that drew the page. */
export async function withCompanyMetadata(bytes: Uint8Array): Promise<Buffer> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  pdf.setProducer('SWK Properties L.L.C')
  pdf.setCreator('SWK Properties L.L.C')
  return Buffer.from(await pdf.save())
}

const MAX_CONCURRENT_RENDERS = 3
let activeRenders = 0
const renderWaiters: Array<() => void> = []

async function acquireRenderSlot(): Promise<void> {
  if (activeRenders < MAX_CONCURRENT_RENDERS) {
    activeRenders++
    return
  }
  await new Promise<void>(resolve => renderWaiters.push(resolve))
  activeRenders++
}

function releaseRenderSlot(): void {
  activeRenders = Math.max(0, activeRenders - 1)
  const next = renderWaiters.shift()
  if (next) {
    next()
  } else {
    scheduleIdleClose()
  }
}

let browser: Browser | null = null
let launching: Promise<Browser> | null = null
let idle: NodeJS.Timeout | null = null

function scheduleIdleClose() {
  if (idle) clearTimeout(idle)
  if (activeRenders > 0) return
  idle = setTimeout(() => {
    if (activeRenders > 0) return
    const b = browser
    browser = null
    void b?.close().catch(() => {})
  }, 60_000)
  idle.unref()
}

async function getBrowser(): Promise<Browser> {
  if (idle) {
    clearTimeout(idle)
    idle = null
  }
  if (browser && browser.isConnected()) return browser
  if (!launching) {
    const exe = findChrome()
    if (!exe) throw bad('PDF engine (Chromium) is not installed on this server. Set CHROME_PATH or use the Docker image, which includes it.')
    launching = chromium
      .launch({
        executablePath: exe,
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--font-render-hinting=none'],
      })
      .then(b => {
        browser = b
        return b
      })
      .finally(() => {
        launching = null
      })
  }
  return launching
}

/** Render one of the app's own print pages to a PDF, authenticated with the requester's session cookie. */
export async function renderPrintPdf(
  printPath: string,
  cookie: { name: string; value: string },
  opts: {
    landscape?: boolean
    pageNumbers?: boolean
    footerText?: string
    customization?: DocumentCustomization
  } = {},
): Promise<Buffer> {
  if (!/^\/print\/[\w-]+\/[\w,-]+(\?[\w=&,%-]*)?$/.test(printPath)) throw bad('Invalid print path')
  await acquireRenderSlot()
  let ctx: Awaited<ReturnType<Browser['newContext']>> | null = null
  try {
    const b = await getBrowser()
    const allowedOrigin = `http://127.0.0.1:${config.port}`
    ctx = await b.newContext({ viewport: { width: 1000, height: 1400 } })
    // Strict SSRF & local CSRF isolation: allow ONLY GET requests to the local app origin or inline data:/blob: resources.
    await ctx.route('**/*', route => {
      const req = route.request()
      const urlStr = req.url()
      if (urlStr.startsWith('data:') || urlStr.startsWith('blob:')) {
        return route.continue()
      }
      try {
        const parsed = new URL(urlStr)
        if (parsed.origin === allowedOrigin && req.method().toUpperCase() === 'GET') {
          return route.continue()
        }
      } catch {
        /* abort invalid URL */
      }
      return route.abort('blockedbyclient')
    })
    await ctx.addCookies([{ name: cookie.name, value: cookie.value, domain: '127.0.0.1', path: '/', httpOnly: true, secure: false }])
    const page = await ctx.newPage()
    if (opts.customization) {
      await page.addInitScript((custom) => {
        ;(window as any).__SWK_DOC_CUSTOMIZATION__ = custom
      }, opts.customization)
    }
    await page.goto(`${allowedOrigin}${printPath}`, { waitUntil: 'load', timeout: 30000 })
    await page.waitForSelector('.print-sheet[data-print-ready="true"]', { timeout: 25000 }).catch(async () => {
      const message = await page.locator('.print-sheet [role=alert]').first().textContent().catch(() => '')
      throw bad(message || 'The document could not finish loading. Check the record and try again.')
    })
    await page.evaluate(async () => {
      await Promise.allSettled(Array.from(document.querySelectorAll<HTMLImageElement>('.print-sheet img')).map(img => img.decode()))
    })
    await page.evaluate(() => (document as any).fonts?.ready)
    await page.waitForTimeout(250)
    // Use Chromium's repeated footer area; reserve space on every page.
    await page.evaluate(() => document.documentElement.classList.add('pdf-export'))
    await page.addStyleTag({ content: '@page { margin-top: 0 !important; margin-left: 0 !important; margin-right: 0 !important; margin-bottom: 28mm !important; } .print-sheet { min-height: 0 !important; padding-bottom: 0 !important; box-shadow: none !important; } .print-document { min-height: 0 !important; }' })
    const cust = opts.customization
    const show = cust?.show
    const effectivePageNumbers = show?.pageNumbers !== undefined ? show.pageNumbers : opts.pageNumbers
    const effectiveFooterText = show?.footerNote === false
      ? ''
      : (cust?.letterhead?.footerNote !== undefined ? cust.letterhead.footerNote : opts.footerText)
    const footerTemplate = corporatePdfFooter(publicSettings(), {
      pageNumbers: effectivePageNumbers,
      footerText: effectiveFooterText,
      showFooter: show?.footer,
      showFooterDivider: show?.footerDivider,
      showFooterHq: show?.footerHq,
      showFooterContact: show?.footerContact,
      showFooterRegulatory: show?.footerRegulatory,
      showBottomBar: show?.bottomBar,
      overrides: cust?.letterhead,
    })
    const hasFooter = show?.footer !== false || show?.bottomBar !== false || effectivePageNumbers !== false
    return await withCompanyMetadata(
      await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        landscape: opts.landscape,
        displayHeaderFooter: hasFooter,
        headerTemplate: '<span></span>',
        footerTemplate,
        margin: { top: '0mm', bottom: hasFooter ? '28mm' : '10mm', left: '0mm', right: '0mm' },
      }),
    )
  } finally {
    await ctx?.close().catch(() => {})
    releaseRenderSlot()
  }
}
