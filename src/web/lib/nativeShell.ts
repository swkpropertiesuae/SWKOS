/**
 * Native app shell behaviour for the Android / iOS (Capacitor) builds of SWK OS.
 *
 * The phone apps load the same web app as os.swk.properties, so every screen and permission is
 * identical. A WebView does not behave like a browser in a few places, and this module closes
 * those gaps so the app never silently does nothing:
 *
 *  - Android back button: closes the open sheet / dialog / menu first, then goes back a screen,
 *    and on a home screen sends the app to the background (Android's standard behaviour).
 *  - File exports (Excel, CSV, PDF, statements): WebViews ignore `<a download>` and blob: windows,
 *    so files are handed to the phone (Android: Downloads/SWK OS and an "Open with" sheet,
 *    iOS: the share sheet with Save to Files, AirDrop, Print).
 *  - Print buttons: window.print() is a no-op in an Android WebView; the system print dialog
 *    (which also offers Save as PDF) is opened instead.
 *  - Links to other websites open in an in-app browser sheet instead of replacing the app.
 *  - Large launch films, decks and brochures are not packed into the app; they stream from
 *    the live server when opened.
 *  - Offline / back-online notice, splash hand-off, keyboard-aware bottom dock, light haptics.
 *
 * Everything here is a no-op in a normal browser.
 */
import { fetchAuthBlob } from './api'
import { getApiBaseUrl, getMobileLockSnapshot, getNativePlatform, isNativeMobile } from './mobileBridge'
import { dubaiTime } from '@shared/dates'

type Listener = { remove?: () => Promise<void> | void }

const ROOT_PATHS = new Set(['/', '/home', '/owner', '/login', '/portal'])
const API_HOST = 'os.swk.properties'

function plugin(name: string): any {
  return (window as any).Capacitor?.Plugins?.[name]
}

function runtimeConfig(): { REMOTE_ASSETS?: string[]; API_BASE?: string } {
  return ((window as any).__SWK_CONFIG__ || {}) as any
}

// ------------------------------------------------------------------ Notice pill (toast without React)
let noticeEl: HTMLDivElement | null = null
let noticeTimer: number | null = null

export function showNativeNotice(text: string, opts: { tone?: 'info' | 'ok' | 'warn' | 'error'; sticky?: boolean; ms?: number } = {}) {
  if (typeof document === 'undefined') return
  if (!noticeEl) {
    noticeEl = document.createElement('div')
    noticeEl.className = 'swk-native-notice'
    noticeEl.setAttribute('role', 'status')
    noticeEl.setAttribute('aria-live', 'polite')
    document.body.appendChild(noticeEl)
  }
  noticeEl.textContent = text
  noticeEl.dataset.tone = opts.tone || 'info'
  noticeEl.classList.add('show')
  if (noticeTimer !== null) window.clearTimeout(noticeTimer)
  noticeTimer = null
  if (!opts.sticky) {
    noticeTimer = window.setTimeout(hideNativeNotice, opts.ms ?? 2600)
  }
}

export function hideNativeNotice() {
  if (noticeTimer !== null) window.clearTimeout(noticeTimer)
  noticeTimer = null
  noticeEl?.classList.remove('show')
}

// ------------------------------------------------------------------ Files
const MIME_EXT: Record<string, string> = {
  'application/pdf': 'pdf',
  'text/csv': 'csv',
  'text/plain': 'txt',
  'application/json': 'json',
  'application/zip': 'zip',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
}

function defaultFileName(mime: string): string {
  const ext = MIME_EXT[(mime || '').split(';')[0]!.trim().toLowerCase()] || 'bin'
  const stamp = dubaiTime().replace(/[-:T]/g, '')
  return `SWK-${stamp}.${ext}`
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error || new Error('read_failed'))
    reader.onload = () => {
      const res = String(reader.result || '')
      const comma = res.indexOf(',')
      resolve(comma >= 0 ? res.slice(comma + 1) : res)
    }
    reader.readAsDataURL(blob)
  })
}

const FILE_ERRORS: Record<string, string> = {
  file_too_large: 'This file is too large to save on the phone. Open it on a computer instead.',
  file_empty: 'The file was empty, so nothing was saved.',
}

const MAX_NATIVE_SAVE_BYTES = 25 * 1024 * 1024

/** Saves a Blob on the phone and offers to open or share it. Returns false outside the native app. */
export async function saveBlobNative(blob: Blob, fileName?: string | null): Promise<boolean> {
  const swk = plugin('SwkSecure')
  if (!isNativeMobile() || !swk || typeof swk.saveFile !== 'function') return false
  const name = (fileName || '').trim() || defaultFileName(blob.type)
  if (blob.size === 0) {
    showNativeNotice(FILE_ERRORS.file_empty, { tone: 'error', ms: 4200 })
    return true
  }
  if (blob.size > MAX_NATIVE_SAVE_BYTES) {
    showNativeNotice(FILE_ERRORS.file_too_large, { tone: 'error', ms: 4200 })
    return true
  }
  showNativeNotice(`Preparing ${name}…`, { sticky: true })
  try {
    const base64 = await blobToBase64(blob)
    const res = await swk.saveFile({ base64, fileName: name, mimeType: blob.type || '', open: true })
    if (res?.saved && res?.location) showNativeNotice(`Saved to ${res.location}`, { tone: 'ok', ms: 3200 })
    else hideNativeNotice()
    return true
  } catch (err: any) {
    const code = String(err?.message || err?.code || '')
    showNativeNotice(FILE_ERRORS[code] || 'The file could not be saved. Please try again.', { tone: 'error', ms: 4200 })
    return true
  }
}

async function saveApiFileNative(path: string, fileName?: string | null): Promise<void> {
  try {
    const { blob, filename } = await fetchAuthBlob(path, undefined, fileName || undefined)
    await saveBlobNative(blob, fileName || filename)
  } catch {
    showNativeNotice('The file could not be opened. Please try again.', { tone: 'error', ms: 4200 })
  }
}

// Blobs handed to URL.createObjectURL are remembered so a blob: link can be saved without reading the
// URL back through fetch() (which a Content-Security-Policy connect-src would block).
const objectUrlBlobs = new Map<string, Blob>()

function installObjectUrlRegistry() {
  const create = URL.createObjectURL.bind(URL)
  const revoke = URL.revokeObjectURL.bind(URL)
  URL.createObjectURL = (obj: Blob | MediaSource) => {
    const url = create(obj)
    if (obj instanceof Blob) {
      objectUrlBlobs.set(url, obj)
      // Callers revoke after a second or two; this keeps the map small if they never do.
      if (objectUrlBlobs.size > 64) objectUrlBlobs.delete(objectUrlBlobs.keys().next().value as string)
    }
    return url
  }
  URL.revokeObjectURL = (url: string) => {
    // Kept briefly: a download click is often followed immediately by revoke().
    window.setTimeout(() => objectUrlBlobs.delete(url), 10_000)
    revoke(url)
  }
}

function dataUrlToBlob(url: string): Blob | null {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url)
  if (!m) return null
  try {
    const raw = m[2] ? atob(m[3]!) : decodeURIComponent(m[3]!)
    const bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
    return new Blob([bytes], { type: m[1] || 'application/octet-stream' })
  } catch {
    return null
  }
}

async function saveUrlNative(url: string, fileName?: string | null): Promise<void> {
  try {
    const known = url.startsWith('blob:') ? objectUrlBlobs.get(url) : url.startsWith('data:') ? dataUrlToBlob(url) : null
    if (known) {
      await saveBlobNative(known, fileName)
      return
    }
    const res = await fetch(url)
    if (!res.ok) throw new Error(String(res.status))
    await saveBlobNative(await res.blob(), fileName)
  } catch {
    showNativeNotice('The file could not be opened. Please try again.', { tone: 'error', ms: 4200 })
  }
}

// ------------------------------------------------------------------ Links
function isRemoteAsset(path: string): boolean {
  const list = runtimeConfig().REMOTE_ASSETS
  if (!Array.isArray(list) || !list.length) return false
  const clean = path.split(/[?#]/)[0]!
  try {
    return list.includes(decodeURI(clean)) || list.includes(clean)
  } catch {
    return list.includes(clean)
  }
}

function remoteBase(): string {
  return getApiBaseUrl() || `https://${API_HOST}`
}

export async function openExternalUrl(url: string): Promise<void> {
  const browser = plugin('Browser')
  try {
    if (browser && typeof browser.open === 'function') {
      await browser.open({ url, toolbarColor: '#2f5f8f', presentationStyle: 'popover' })
      return
    }
  } catch {
    /* fall through to system handler */
  }
  window.location.assign(url)
}

function navigateInApp(path: string, replace = false) {
  window.dispatchEvent(new CustomEvent('swk:navigate', { detail: { url: path, replace } }))
}

/**
 * Decides what a link or window.open() should do inside the app.
 * Returns true when it has been handled natively.
 */
function routeUrl(raw: string, opts: { download?: string | null; newWindow?: boolean } = {}): boolean {
  const href = (raw || '').trim()
  if (!href || href.startsWith('#') || /^javascript:/i.test(href)) return false

  if (href.startsWith('blob:') || href.startsWith('data:')) {
    void saveUrlNative(href, opts.download)
    return true
  }

  let u: URL
  try {
    u = new URL(href, window.location.href)
  } catch {
    return false
  }

  // tel:, mailto:, whatsapp:, geo: … are handed to the phone by Capacitor when the WebView navigates to them.
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    if (opts.newWindow && /^(tel|mailto|sms|whatsapp|geo|maps):$/i.test(u.protocol)) {
      window.location.href = u.href
      return true
    }
    return false
  }

  const sameOrigin = u.origin === window.location.origin
  if (sameOrigin) {
    const path = `${u.pathname}${u.search}${u.hash}`
    if (isRemoteAsset(u.pathname)) {
      void openExternalUrl(`${remoteBase()}${u.pathname}${u.search}`)
      return true
    }
    if (u.pathname.startsWith('/api/')) {
      // Authenticated files live on the SWK server, not inside the app package.
      void saveApiFileNative(path, opts.download || null)
      return true
    }
    if (opts.download !== undefined && opts.download !== null) {
      void saveUrlNative(u.href, opts.download || u.pathname.split('/').pop())
      return true
    }
    if (/\.(pdf|xlsx?|csv|docx?|pptx?|zip|mp4|mov|png|jpe?g|webp|gif|svg|txt|json|vcf|ics)$/i.test(u.pathname)) {
      void saveUrlNative(u.href, u.pathname.split('/').pop())
      return true
    }
    if (opts.newWindow) {
      // A second window does not exist in the app: open the screen in place.
      navigateInApp(path)
      return true
    }
    return false
  }

  // The live SWK OS site: screens open inside the app, files open in the browser sheet.
  if (u.hostname === API_HOST && !u.pathname.startsWith('/api/') && !u.pathname.startsWith('/media/') && !/\.[a-z0-9]{2,5}$/i.test(u.pathname)) {
    navigateInApp(`${u.pathname}${u.search}${u.hash}` || '/')
    return true
  }

  void openExternalUrl(u.href)
  return true
}

function installLinkHandling() {
  // Real taps (and programmatic clicks on attached anchors) bubble through here.
  document.addEventListener(
    'click',
    ev => {
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return
      const a = (ev.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a) return
      const href = a.getAttribute('href') || ''
      const download = a.hasAttribute('download') ? a.getAttribute('download') || '' : null
      const newWindow = (a.getAttribute('target') || '').toLowerCase() === '_blank'
      // In-app router links (no download, same window, same origin) are left to React Router.
      if (download === null && !newWindow && href.startsWith('/') && !href.startsWith('//') && !isRemoteAsset(href) && !href.startsWith('/api/')) return
      if (routeUrl(href, { download, newWindow })) {
        ev.preventDefault()
        ev.stopPropagation()
      }
    },
    true,
  )

  // Programmatic clicks on detached anchors (e.g. `const a = document.createElement('a'); a.click()`)
  // never reach the document, so the click() method itself is wrapped.
  const proto = HTMLAnchorElement.prototype
  const originalClick = proto.click
  proto.click = function patchedClick(this: HTMLAnchorElement) {
    if (!this.isConnected) {
      const href = this.getAttribute('href') || ''
      const download = this.hasAttribute('download') ? this.getAttribute('download') || '' : null
      const newWindow = (this.getAttribute('target') || '').toLowerCase() === '_blank'
      if ((download !== null || newWindow || href.startsWith('blob:')) && routeUrl(href, { download, newWindow })) return
    }
    originalClick.call(this)
  }

  const originalOpen = window.open.bind(window)
  window.open = function patchedOpen(url?: string | URL, target?: string, features?: string) {
    const href = url == null ? '' : String(url)
    if (href && routeUrl(href, { newWindow: true })) {
      // Callers only check that a window object came back; give them a harmless stand-in.
      return { closed: false, close() {}, focus() {}, blur() {}, postMessage() {}, location: { href } } as unknown as Window
    }
    return originalOpen(url as any, target, features)
  }

  window.print = function patchedPrint() {
    const swk = plugin('SwkSecure')
    if (swk && typeof swk.printPage === 'function') {
      void swk.printPage({ jobName: document.title || 'SWK OS document' }).catch(() => {
        showNativeNotice('Printing is not available on this phone.', { tone: 'warn' })
      })
    } else {
      showNativeNotice('Printing is not available on this phone.', { tone: 'warn' })
    }
  }
}

// ------------------------------------------------------------------ Remote media (kept out of the app package)
const MEDIA_ATTRS = ['src', 'poster', 'href'] as const

function rewriteMediaAttrs(el: Element) {
  for (const attr of MEDIA_ATTRS) {
    const v = el.getAttribute(attr)
    if (v && v.startsWith('/') && !v.startsWith('//') && isRemoteAsset(v)) {
      // Anchors keep their local href so the click handler can open them in the browser sheet.
      if (attr === 'href' && el.tagName === 'A') continue
      el.setAttribute(attr, `${remoteBase()}${v}`)
    }
  }
}

function installRemoteMedia() {
  const list = runtimeConfig().REMOTE_ASSETS
  if (!Array.isArray(list) || !list.length) return
  const scan = (root: Element) => {
    rewriteMediaAttrs(root)
    root.querySelectorAll('video,source,img,iframe,embed,object,audio,track').forEach(rewriteMediaAttrs)
  }
  const obs = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'attributes' && r.target instanceof Element) rewriteMediaAttrs(r.target)
      else r.addedNodes.forEach(n => { if (n instanceof Element) scan(n) })
    }
  })
  obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'poster'] })
  scan(document.documentElement)
}

// ------------------------------------------------------------------ Android back button
let lastRootBackAt = 0

function visibleDialogs(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"], [role="dialog"]')).filter(el => {
    if (el.closest('[aria-hidden="true"]')) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  })
}

function sendEscape(): void {
  const target = (document.activeElement as HTMLElement | null) || document.body
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }))
}

const wait = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms))
let backBusy = false

async function handleBack(): Promise<void> {
  if (backBusy) return
  backBusy = true
  try {
    await stepBack()
  } finally {
    backBusy = false
  }
}

async function stepBack(): Promise<void> {
  const app = plugin('App')

  // Never navigate behind the security lock: just leave the app.
  if (getMobileLockSnapshot().locked) {
    void app?.minimizeApp?.()
    return
  }

  // 1. The on-screen keyboard.
  const active = document.activeElement as HTMLElement | null
  if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) && document.documentElement.classList.contains('swk-kb-open')) {
    active.blur()
    return
  }

  // 2. Menus, sheets and dialogs: they all close on Escape. If nothing closed (a side panel
  //    that ignores Escape, or a dialog that must be answered), carry on to the previous screen.
  const openBefore = visibleDialogs().length + (document.querySelector('.swk-body.sb-open') ? 1 : 0)
  if (openBefore) {
    sendEscape()
    await wait(120)
    const openAfter = visibleDialogs().length + (document.querySelector('.swk-body.sb-open') ? 1 : 0)
    if (openAfter < openBefore) return
  }

  // 3. Previous screen.
  const idx = Number((window.history.state as any)?.idx ?? 0)
  if (idx > 0) {
    window.history.back()
    return
  }
  if (!ROOT_PATHS.has(window.location.pathname)) {
    navigateInApp('/', true)
    return
  }

  // 4. Home screen: Android's own behaviour is to send the app to the background.
  const now = Date.now()
  if (now - lastRootBackAt < 2000) {
    void app?.minimizeApp?.()
    lastRootBackAt = 0
    hideNativeNotice()
    return
  }
  lastRootBackAt = now
  showNativeNotice('Press back again to leave SWK OS', { ms: 2000 })
}

async function installBackButton(): Promise<void> {
  const app = plugin('App')
  if (!app || typeof app.addListener !== 'function' || getNativePlatform() !== 'android') return
  try {
    await app.addListener('backButton', () => void handleBack())
  } catch {
    /* Capacitor falls back to WebView history */
  }
}

// ------------------------------------------------------------------ Connectivity
async function installConnectivity(): Promise<void> {
  let online = typeof navigator === 'undefined' ? true : navigator.onLine !== false
  const apply = (next: boolean, announce: boolean) => {
    if (next === online && !announce) return
    online = next
    document.documentElement.classList.toggle('swk-offline', !next)
    if (!next) showNativeNotice('You are offline. Saved changes will sync when you reconnect.', { tone: 'warn', sticky: true })
    else if (announce) showNativeNotice('Back online', { tone: 'ok', ms: 1800 })
  }
  window.addEventListener('offline', () => apply(false, true))
  window.addEventListener('online', () => apply(true, true))

  const network = plugin('Network')
  if (network && typeof network.addListener === 'function') {
    try {
      const status = await network.getStatus?.()
      if (status && status.connected === false) apply(false, true)
      await network.addListener('networkStatusChange', (s: { connected?: boolean }) => {
        const next = s?.connected !== false
        if (next !== online) {
          apply(next, true)
          if (next) window.dispatchEvent(new Event('online'))
        }
      })
    } catch {
      /* browser events still cover it */
    }
  } else if (!online) {
    apply(false, true)
  }
}

// ------------------------------------------------------------------ Keyboard, haptics, splash
async function installKeyboard(): Promise<void> {
  const kb = plugin('Keyboard')
  const root = document.documentElement
  if (kb && typeof kb.addListener === 'function') {
    try {
      await kb.addListener('keyboardWillShow', () => root.classList.add('swk-kb-open'))
      await kb.addListener('keyboardWillHide', () => root.classList.remove('swk-kb-open'))
      if (getNativePlatform() === 'ios' && typeof kb.setAccessoryBarVisible === 'function') {
        void kb.setAccessoryBarVisible({ isVisible: true }).catch(() => {})
      }
      return
    } catch {
      /* fall back to the visual viewport below */
    }
  }
  const vv = window.visualViewport
  if (vv) {
    const onResize = () => root.classList.toggle('swk-kb-open', window.innerHeight - vv.height > 140)
    vv.addEventListener('resize', onResize)
  }
}

function installHaptics() {
  const haptics = plugin('Haptics')
  if (!haptics || typeof haptics.impact !== 'function') return
  document.addEventListener(
    'click',
    ev => {
      const el = (ev.target as Element | null)?.closest?.('.swk-tabbar-item, [data-haptic]')
      if (el) void haptics.impact({ style: 'LIGHT' }).catch(() => {})
    },
    { capture: true, passive: true },
  )
}

function hideSplashWhenPainted() {
  const splash = plugin('SplashScreen')
  if (!splash || typeof splash.hide !== 'function') return
  let done = false
  const hide = () => {
    if (done) return
    done = true
    requestAnimationFrame(() => requestAnimationFrame(() => void splash.hide({ fadeOutDuration: 200 }).catch(() => {})))
  }
  const root = document.getElementById('root')
  if (root?.childElementCount) {
    hide()
    return
  }
  if (root) {
    const obs = new MutationObserver(() => {
      if (root.childElementCount) {
        obs.disconnect()
        hide()
      }
    })
    obs.observe(root, { childList: true })
  }
  window.setTimeout(hide, 3500)
}

function installAppResume() {
  const app = plugin('App')
  if (!app || typeof app.addListener !== 'function') return
  // Fresh numbers after the phone was in a pocket: main.tsx listens for swk:app-resume to refetch active queries.
  void Promise.resolve(
    app.addListener('resume', () => {
      window.dispatchEvent(new Event('swk:app-resume'))
      window.dispatchEvent(new Event('focus'))
      if (navigator.onLine !== false) window.dispatchEvent(new Event('online'))
    }),
  ).catch(() => {})
}

let installed = false

export function installNativeShell(): void {
  if (installed || typeof window === 'undefined' || !isNativeMobile()) return
  installed = true
  const root = document.documentElement
  root.classList.add('swk-native-app', `swk-native-${getNativePlatform()}`)
  installObjectUrlRegistry()
  installLinkHandling()
  installRemoteMedia()
  installHaptics()
  hideSplashWhenPainted()
  installAppResume()
  void installBackButton()
  void installConnectivity()
  void installKeyboard()
}
