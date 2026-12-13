/* SWK Properties OS Service Worker
 * Security invariant: NEVER intercept, store, or cache any /api/* request or HTML page.
 * Only immutable hashed /assets/* bundles may be cached; push & notificationclick drive live alerts.
 */
const ASSETS_CACHE = 'swk-assets-v7'
const MAX_CACHED_ASSETS = 150

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(
      keys
        .filter(k => k !== ASSETS_CACHE)
        .map(k => caches.delete(k)),
    )
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  // EXPLICITLY NEVER cache or intercept /api/* requests
  if (url.pathname.startsWith('/api/')) return

  // Only cache immutable Vite hashed /assets/* bundles without arbitrary query strings.
  // Guard against SPA fallback returning text/html with HTTP 200 for stale asset hashes.
  if (url.pathname.startsWith('/assets/') && !url.search) {
    event.respondWith((async () => {
      const cache = await caches.open(ASSETS_CACHE)
      const hit = await cache.match(req)
      if (hit) return hit
      const res = await fetch(req)
      const ct = (res.headers.get('content-type') || '').toLowerCase()
      if (res.ok && res.type === 'basic' && ct && !ct.includes('text/html')) {
        cache.put(req, res.clone()).then(async () => {
          const allKeys = await cache.keys()
          if (allKeys.length > MAX_CACHED_ASSETS) {
            await Promise.all(allKeys.slice(0, allKeys.length - MAX_CACHED_ASSETS).map(k => cache.delete(k)))
          }
        }).catch(() => {})
      }
      return res
    })())
  }
})

const ICON = '/android-chrome-192x192.png?v=swk-brand-v12'
const BADGE = '/favicon-96x96.png?v=swk-brand-v12'
let unread = 0

self.addEventListener('push', event => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'SWK OS', body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'SWK OS'
  const url = data.url || '/home'
  const isCall = data.channel === 'swk_calls_sos' && /^\/(phone|inside)/.test(url) || (data.data && data.data.type === 'incoming_call')
  const isMessage = data.channel === 'swk_messages'
  const options = {
    body: data.body || '',
    // One notification per chat (newer messages replace older ones but still alert); calls always alert.
    tag: data.tag || (isCall ? 'swk-call' : 'swk-os'),
    renotify: true,
    icon: ICON,
    badge: BADGE,
    timestamp: Date.now(),
    requireInteraction: Boolean(isCall),
    vibrate: isCall ? [400, 200, 400, 200, 400, 200, 400] : isMessage ? [120, 80, 120] : [200],
    actions: isCall
      ? [{ action: 'answer', title: 'Answer' }, { action: 'decline', title: 'Decline' }]
      : isMessage
        ? [{ action: 'open', title: 'Reply' }]
        : [],
    data: {
      url,
      channel: data.channel || 'swk_ops_alerts',
      threadId: data.threadId ?? null,
      isCall: Boolean(isCall),
    },
  }
  event.waitUntil((async () => {
    // Always show: iPhone stops delivering pushes to a web app that receives one without showing it.
    // The server already skips the push when the person has that chat open (isThreadActiveForUser).
    await self.registration.showNotification(title, options)
    if (isMessage && self.navigator && 'setAppBadge' in self.navigator) {
      unread += 1
      try { await self.navigator.setAppBadge(unread) } catch { /* badge not allowed */ }
    }
  })())
})

// The browser can replace the push subscription (expiry, key rotation); register the new one so pushes keep arriving.
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    try {
      const keyRes = await fetch('/api/push/vapid-key', { credentials: 'same-origin', headers: { 'x-swk-client': 'web' } })
      if (!keyRes.ok) return
      const { publicKey } = await keyRes.json()
      const pad = '='.repeat((4 - (publicKey.length % 4)) % 4)
      const raw = atob((publicKey + pad).replace(/-/g, '+').replace(/_/g, '/'))
      const key = Uint8Array.from(raw, ch => ch.charCodeAt(0))
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      const json = sub.toJSON()
      await fetch('/api/push/subscribe', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-swk-client': 'web' },
        body: JSON.stringify({ channel: 'web_push', endpoint: json.endpoint, keys: json.keys }),
      })
    } catch { /* signed out or offline: the app registers again on next open */ }
  })())
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  if (event.action === 'decline') return
  unread = 0
  if (self.navigator && 'clearAppBadge' in self.navigator) self.navigator.clearAppBadge().catch(() => {})
  const rawUrl = event.notification.data && event.notification.data.url
  let target
  try {
    const safeCandidate =
      typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//') && !rawUrl.startsWith('/api/') && !rawUrl.includes('\\')
        ? rawUrl
        : '/home'
    target = new URL(safeCandidate, self.location.origin)
    if (target.origin !== self.location.origin || target.pathname.startsWith('/api/')) {
      target = new URL('/home', self.location.origin)
    }
  } catch {
    target = new URL('/home', self.location.origin)
  }
  const targetUrl = target.href
  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windowClients) {
      if (new URL(client.url).origin === self.location.origin) {
        if ('focus' in client) await client.focus()
        if (client.url !== targetUrl && 'navigate' in client) {
          try {
            await client.navigate(targetUrl)
          } catch {
            /* client may have closed before navigate */
          }
        }
        return
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl)
    }
  })())
})
