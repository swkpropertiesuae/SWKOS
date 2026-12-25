import path from 'node:path'
import fs from 'node:fs'
import net from 'node:net'
import Fastify,{ type FastifyInstance,type FastifyRequest } from 'fastify'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import multipart from '@fastify/multipart'
import rateLimit from '@fastify/rate-limit'
import fstatic from '@fastify/static'
import { config } from './config'
import { HttpError } from './util'
import { userFromToken,userFromApiKey,consumeStreamTicketWithMeta,isDemoStreamTicket } from './auth'
import { enterDb,bindDb,inDemo,q } from './db'
import { can } from './engine'
import { getDemoDb } from './demo/workspace'
import type { Ctx,SessionUser } from './engine'
import { ZodError } from 'zod'
import { isPrivateIp } from './lib/net-guard'
import { friendlyValidation } from './lib/friendly-errors'
import { assertRbacAllowsRequest } from './lib/rbac-enforce'

declare module 'fastify' {
  interface FastifyRequest { user: SessionUser | null; ctx: Ctx; sessionHash?: string; sessionDeviceId?: string | null; isDemo?: boolean; _demoDb?: any }
}

export const COOKIE = 'swk_sid'
export const DEMO_PREFIX = 'demo.'
const PUBLIC = [/^\/api\/demo\/status$/, /^\/api\/health$/, /^\/api\/auth\/login$/, /^\/api\/v1\/auth\/login$/, /^\/api\/public\//, /^\/api\/v1\/public\//, /^\/api\/auth\/branding$/]
const SSE_TICKET_ENDPOINTS = new Set([
  '/api/chat/stream',
  '/api/notifications/stream',
  '/api/field-gps/stream',
  '/api/sip/stream',
  '/api/pbx/stream',
])
/**
 * Everything a customer-portal user may call. The record API (/api/e) is scoped to their company by the engine; the rest read their own data only.
 * Any other endpoint is company-wide (bank balances, rate cards, other customers' open items) and stays closed to portal accounts, whatever module permissions the portal role carries.
 */
const PORTAL_OK_READ = [
  /^\/api\/auth\//, /^\/api\/meta$/, /^\/api\/dashboard$/, /^\/api\/notifications(\/read|\/stream)?$/, /^\/api\/sync\/changes$/, /^\/api\/calendar(\/context)?$/, /^\/api\/tags$/, /^\/api\/search\/(jobs|global)$/,
  /^\/api\/e\/[a-z_]+(\/\d+|\/lookup)?$/, /^\/api\/print\/[a-z_]+\/\d+\/parties$/, /^\/api\/pdf\/(status|[a-z_]+\/\d+)$/, /^\/api\/files\/\d+\/download$/, /^\/api\/finance\/statement\/\d+$/, /^\/api\/jobs\/\d+\/tracking-token$/,
  /^\/api\/portal\/maintenance(\/\d+\/(vendor-update|landlord-decision|feedback))?$/,
]
const PORTAL_OK_WRITE = [
  /^\/api\/auth\//, /^\/api\/notifications\/read$/, /^\/api\/e\/[a-z_]+(\/\d+)?$/,
  /^\/api\/jobs\/\d+\/tracking-token$/,
  /^\/api\/portal\/maintenance(\/\d+\/(vendor-update|landlord-decision|feedback))?$/,
]
const API_KEY_BLOCKED_PREFIXES = [
  '/api/owner-corner',
  '/api/privacy-fast-track',
  '/api/seal-approvals',
  '/api/core-masters/change-requests',
  '/api/swk-ops/recycle-bin',
  '/api/swk-ops/withdrawals',
  '/api/swk-ops/owner-admin-control',
  '/api/swk-ops/admin-decisions',
  '/api/shabib-workspace',
  '/api/owner',
  '/api/admin',
  '/api/pbx/admin',
  '/api/sip/admin',
  '/api/inside/vault/admin',
  '/api/v1/settings/livekit',
  '/api/v1/approvals',
]
const PASSWORD_SETUP = new Set([
  '/api/auth/me',
  '/api/v1/auth/me',
  '/api/meta',
  '/api/auth/change-password',
  '/api/v1/auth/change-password',
  '/api/auth/verify-password',
  '/api/auth/logout',
  '/api/v1/auth/logout',
  '/api/auth/sessions',
  '/api/auth/login-history',
])

// Webhook secrets, tracking tokens, calendar/invite/share/sign tokens, and one-time SSE tickets travel in URLs; keep them out of the request log.
export const redactUrl = (u: string) =>
  u
    .replace(/^(\/api\/public\/(?:bank|voice|sip|pbx|tracking|track|deal|crm-bridge\/twiml|calendar|lead|sign|share|invite|reset|esign)\/)[^/?#]+/, '$1[redacted]')
    .replace(/([?&](?:ticket|token)=)[^&#]*/gi, '$1[redacted]')

const isTrustedProxyPeer = (addr: string | undefined): boolean => {
  if (!addr) return false
  const clean = addr.replace(/^::ffff:/i, '')
  return clean === '127.0.0.1' || clean === '::1' || isPrivateIp(clean)
}

/** Extract real client IP from Cloudflare, AWS CloudFront, or AWS ALB X-Forwarded-For behind a trusted proxy peer. */
export function extractProxyClientIp(headers: Record<string, any> | undefined): string | null {
  if (!headers) return null
  const cf = headers['cf-connecting-ip']
  if (typeof cf === 'string' && cf.trim() && (!config.isProd || config.behindCloudflare)) {
    const clean = cf.trim().replace(/^::ffff:/i, '')
    if (net.isIP(clean)) return clean
  }
  const cfViewer = headers['cloudfront-viewer-address']
  if (typeof cfViewer === 'string' && cfViewer.trim()) {
    const raw = cfViewer.trim()
    const hostPart = raw.startsWith('[')
      ? raw.slice(1, raw.indexOf(']') > 0 ? raw.indexOf(']') : undefined)
      : raw.includes(':') && raw.indexOf(':') === raw.lastIndexOf(':')
        ? raw.slice(0, raw.lastIndexOf(':'))
        : raw
    const clean = hostPart.replace(/^::ffff:/i, '')
    if (net.isIP(clean)) return clean
  }
  const xff = headers['x-forwarded-for']
  if (typeof xff === 'string' && xff.trim()) {
    const parts = xff.split(',').map(s => s.trim().replace(/^::ffff:/i, '')).filter(s => net.isIP(s) !== 0)
    if (parts.length) {
      // Pick rightmost non-private IP appended by AWS ALB / CloudFront (prevents client-spoofed leftmost header), falling back to leftmost valid IP.
      for (let i = parts.length - 1; i >= 0; i--) {
        if (!isPrivateIp(parts[i]!)) return parts[i]!
      }
      return parts[0]!
    }
  }
  return null
}

export const rateLimitKey = (req: FastifyRequest): string => {
  const peer = req.raw.socket?.remoteAddress || req.ip
  if (config.isProd && config.trustProxy && isTrustedProxyPeer(peer)) {
    const proxied = extractProxyClientIp(req.headers)
    if (proxied) return proxied
  }
  return peer
}

/**
 * Key for the per-route rate limits. Signed-in requests are counted per account (and workspace), so a whole office
 * behind one NAT address does not share a single budget for endpoints every page load calls (e.g. /api/sip/my-config).
 * Anonymous requests (sign-in, public links) stay keyed by client address.
 */
export const rateLimitClientKey = (req: FastifyRequest): string =>
  req.user?.id ? `user:${req.isDemo ? 'demo:' : ''}${req.user.id}${req.user.apiKey ? ':key' : ''}` : rateLimitKey(req)

const stripProtoKey = (k: string, v: any) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v)

export async function buildApp(): Promise<FastifyInstance> {
  const logger = { level: config.isProd ? 'info' : 'warn', serializers: { req: (r: any) => ({ method: r.method, url: redactUrl(String(r.url ?? '')), host: r.host, remoteAddress: r.ip, remotePort: r.socket?.remotePort }) } }
  const app = Fastify({ logger, trustProxy: config.trustProxy, bodyLimit: 12 * 1024 * 1024 })

  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, raw, done) => {
    const out: Record<string, string> = Object.create(null)
    for (const [k, v] of new URLSearchParams(String(raw))) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      out[k] = v
    }
    done(null, out)
  })
  // tolerate empty JSON bodies (action endpoints such as POST .../post) and strip prototype-pollution keys
  app.removeContentTypeParser('application/json')
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, raw, done) => {
    ;(req as any).rawBody = raw
    if (!raw || !(raw as string).trim()) return done(null, {})
    try { done(null, JSON.parse(raw as string, stripProtoKey)) } catch { const e: any = new Error('Invalid JSON body'); e.statusCode = 400; done(e) }
  })

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        mediaSrc: ["'self'", 'blob:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
        connectSrc: config.isProd ? ["'self'", 'https:', 'wss:'] : ["'self'", 'https:', 'http:', 'wss:', 'ws:'],
        objectSrc: ["'none'"],
        frameSrc: [
          "'self'",
          'blob:',
          'https://www.youtube.com',
          'https://www.youtube-nocookie.com',
          'https://player.vimeo.com',
          'https://my.matterport.com',
          'https://kuula.co',
          'https://sketchfab.com',
          'https://www.google.com',
          'https://maps.google.com',
        ],
        frameAncestors: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false, hsts: config.isProd ? { maxAge: 31536000 } : false,
  })
  await app.register(cookie)
  await app.register(multipart, { limits: { fileSize: Math.max(1, config.maxUploadMb) * 1024 * 1024, files: 25 } })
  await app.register(rateLimit, { global: false, keyGenerator: rateLimitClientKey })

  app.decorateRequest('user', null)
  app.decorateRequest('ctx', null as any)
  app.decorateRequest('isDemo', false)
  app.decorateRequest('_demoDb', null)

  // Demo sessions (cookie/mobile prefix "demo.") and demo tracking links run against the isolated demo database.
  app.addHook('onRequest', (req: FastifyRequest, reply, done) => {
    const origin = req.headers.origin
    const normOrigin = origin ? origin.trim().replace(/\/+$/, '').toLowerCase() : ''
    const isSwkDomainOrigin = !!origin && (config.isProd
      ? /^https:\/\/([a-z0-9-]+\.)?(swkpropertiesuae\.com|swk\.properties|swk\.property)$/i.test(origin)
      : /^https?:\/\/([a-z0-9-]+\.)?(swkpropertiesuae\.com|swk\.properties|swk\.property)$/i.test(origin))
    const isConfiguredCorsOrigin = !!normOrigin && config.corsAllowedOrigins.includes(normOrigin)
    const escapedAmplifyId = config.amplifyAppId ? config.amplifyAppId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : ''
    const isAmplifyOrigin = !!normOrigin && !!escapedAmplifyId && new RegExp(`^https://[a-z0-9-]+\\.${escapedAmplifyId}\\.amplifyapp\\.com$`, 'i').test(normOrigin)
    const isDevLocalhost = !!origin && !config.isProd && /^https?:\/\/localhost(:\d+)?$/i.test(origin)
    const isNativeWebViewOrigin = !!origin && /^(?:capacitor|https):\/\/localhost(:\d+)?$/i.test(origin)
    const isTrustedOrigin = isSwkDomainOrigin || isConfiguredCorsOrigin || isAmplifyOrigin || isDevLocalhost || isNativeWebViewOrigin
    if (isTrustedOrigin && origin) {
      reply.header('Access-Control-Allow-Origin', origin)
      // Native Capacitor clients authenticate via X-SWK-Session with credentials:'omit'; do not grant cookie credentials to https://localhost in production.
      if (isSwkDomainOrigin || isConfiguredCorsOrigin || isAmplifyOrigin || isDevLocalhost || /^capacitor:\/\/localhost(:\d+)?$/i.test(origin)) {
        reply.header('Access-Control-Allow-Credentials', 'true')
      }
      reply.header('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS')
      reply.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-SWK-Client, X-SWK-Session, X-SWK-Audit-Reason, X-SWK-Recycle')
      reply.header('Access-Control-Expose-Headers', 'Content-Disposition')
      reply.header('Vary', 'Origin')
      if (req.method === 'OPTIONS') {
        reply.status(204).send()
        return
      }
    } else if (origin && req.url.startsWith('/api/public/reception-qr')) {
      // Public reception display polling without credentials
      reply.header('Access-Control-Allow-Origin', '*')
      reply.header('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
      reply.header('Vary', 'Origin')
      if (req.method === 'OPTIONS') {
        reply.status(204).send()
        return
      }
    }
    const clientHeader = String(req.headers['x-swk-client'] || '').trim().toLowerCase()
    const mobSession = clientHeader === 'mobile' && typeof req.headers['x-swk-session'] === 'string'
      ? req.headers['x-swk-session'].trim()
      : undefined
    const raw = req.cookies?.[COOKIE]
    const url = req.url.split('?')[0]
    const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : undefined
    const publicRequest = PUBLIC.some(r => r.test(url))
    let sseTicket: string | undefined
    if (!publicRequest && req.method === 'GET' && SSE_TICKET_ENDPOINTS.has(url)) {
      const qIdx = req.url.indexOf('?')
      if (qIdx !== -1) {
        const t = new URLSearchParams(req.url.slice(qIdx + 1)).get('ticket')?.trim()
        if (t) sseTicket = t
      }
    }
    const tokSource = clientHeader === 'mobile' ? mobSession : clientHeader === 'native' ? bearer : raw
    const isNativeBearer = clientHeader === 'native' && !!bearer
    // Public links select their workspace by the link, never by an unrelated browser cookie.
    // API keys always belong to production; a demo cookie must not change their database.
    const demoRequest =
      url.startsWith('/api/public/deal/demo-') ||
      url.startsWith('/api/public/track/demo-') ||
      (!publicRequest && (!bearer || isNativeBearer) && (sseTicket ? isDemoStreamTicket(sseTicket) : !!tokSource?.startsWith(DEMO_PREFIX)))
    const demoDb = demoRequest ? getDemoDb() : null
    if (demoRequest && !demoDb) return done(new HttpError(503, 'The demo workspace is unavailable'))
    req.isDemo = demoRequest
    req._demoDb = demoDb
    enterDb(demoDb ?? undefined, () => {
      try {
        req.user = null
        req.sessionHash = undefined
        req.sessionDeviceId = null
        if (!publicRequest && isNativeBearer && bearer) {
          const found = userFromToken(bearer.startsWith(DEMO_PREFIX) ? bearer.slice(DEMO_PREFIX.length) : bearer)
          if (found) {
            req.user = found.user
            req.sessionHash = found.hash
            req.sessionDeviceId = found.deviceId
          } else {
            req.user = userFromApiKey(bearer)
          }
        } else if (!publicRequest && bearer) {
          req.user = userFromApiKey(bearer)
        } else if (!publicRequest && sseTicket) {
          const ticketMeta = consumeStreamTicketWithMeta(sseTicket)
          if (ticketMeta) {
            req.user = ticketMeta.user
            req.sessionHash = ticketMeta.sessionHash ?? undefined
            req.sessionDeviceId = ticketMeta.deviceId
          }
        } else if (!publicRequest && tokSource) {
          const found = userFromToken(tokSource.startsWith(DEMO_PREFIX) ? tokSource.slice(DEMO_PREFIX.length) : tokSource)
          if (found) {
            req.user = found.user
            req.sessionHash = found.hash
            req.sessionDeviceId = found.deviceId
          }
        }
        const rawReason = typeof req.headers['x-swk-audit-reason'] === 'string' ? req.headers['x-swk-audit-reason'] : undefined
        let auditReason: string | undefined
        if (rawReason) {
          try { auditReason = decodeURIComponent(rawReason).trim() } catch { auditReason = rawReason.trim() }
        }
        const recycleBin = req.headers['x-swk-recycle'] === '1'
        req.ctx = { user: req.user, ip: req.ip, auditReason, recycleBin }
        done()
      } catch (e: any) { done(e) }
    })
  })

  // Re-bind AsyncLocalStorage across body parsing / multipart boundaries so a demo request can NEVER escape into production DB.
  app.addHook('preParsing', (req, _reply, payload, done) => {
    if (req.isDemo && req._demoDb) bindDb(req._demoDb)
    done(null, payload)
  })

  app.addHook('preHandler', async (req) => {
    if (req.isDemo && req._demoDb && !inDemo()) bindDb(req._demoDb)
    if (Boolean(req.isDemo) !== inDemo()) {
      throw new HttpError(500, 'Workspace isolation check failed')
    }
    const url = req.url.split('?')[0]
    if (!url.startsWith('/api/')) return
    if (PUBLIC.some(r => r.test(url))) return
    if (!req.user) throw new HttpError(401, 'Please sign in')
    // CSRF: cookie/session-authenticated mutations must carry the custom client header ('web', 'mobile', or 'native')
    const clientHeader = String(req.headers['x-swk-client'] || '').trim().toLowerCase()
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !req.user.apiKey && clientHeader !== 'web' && clientHeader !== 'mobile' && clientHeader !== 'native') {
      throw new HttpError(403, 'Missing client header')
    }
    const mustChange = q.val<number>('SELECT must_change_password FROM users WHERE id = ?', req.user.id)
    if (mustChange && !(PASSWORD_SETUP.has(url) && !req.user.apiKey)) throw new HttpError(403, 'Change your temporary password before using the application')
    if (req.user.party_id) {
      const isRead = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS'
      const allowList = isRead ? PORTAL_OK_READ : PORTAL_OK_WRITE
      if (!allowList.some(r => r.test(url))) throw new HttpError(403, 'This area is for company staff')
    }
    // Owner-controlled access matrix: narrows staff access only where the Owner switched a permission off.
    assertRbacAllowsRequest(req.user, req.method, url)
    // Account security & Owner governance endpoints require an interactive browser session, not an integration API key.
    if (req.user.apiKey) {
      const normalizedUrl = url.length > 1 && url.endsWith('/') ? url.slice(0, -1) : url
      if (
        (normalizedUrl.startsWith('/api/auth/') && normalizedUrl !== '/api/auth/me')
        || (normalizedUrl.startsWith('/api/v1/auth/') && normalizedUrl !== '/api/v1/auth/me')
        || API_KEY_BLOCKED_PREFIXES.some(p => normalizedUrl === p || normalizedUrl.startsWith(p + '/'))
      ) {
        throw new HttpError(403, 'Use your signed-in browser to manage account security and executive governance')
      }
    }
  })

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message, details: err.details })
    if (err instanceof ZodError) {
      // Plain sentences ("Email must be a valid email address"), plus each problem by field for forms that mark fields.
      const v = friendlyValidation(err.issues as any)
      return reply.status(400).send({ error: v.error, fields: v.fields })
    }
    const errStatus = typeof err?.statusCode === 'number' ? err.statusCode : (typeof err?.status === 'number' ? err.status : 0)
    if (errStatus === 413) {
      // The upload library's own wording ("request file too large") means nothing to most people: say what the limit is.
      const tooMany = err?.code === 'FST_FILES_LIMIT' || err?.code === 'FST_PARTS_LIMIT'
      const body = err?.code === 'FST_ERR_CTP_BODY_TOO_LARGE'
      return reply.status(413).send({
        error: tooMany ? 'Too many files at once. Send up to 25 files at a time.'
          : body ? 'This is too much to send at once. Try a smaller file or fewer items.'
          : `This file is too large. The limit is ${Math.max(1, config.maxUploadMb)} MB per file.`,
      })
    }
    if (errStatus >= 400 && errStatus < 500) return reply.status(errStatus).send({ error: err.message })
    if (typeof err?.code === 'string' && (err.code.startsWith('SQLITE_CONSTRAINT') || /^23\d{3}$/.test(err.code))) {
      req.log.warn({ err }, 'constraint')
      return reply.status(409).send({ error: /UNIQUE/.test(err.message) || err.code === '23505' || /duplicate key/.test(err.message) ? 'A record with the same unique value already exists' : 'The change conflicts with existing data' })
    }
    req.log.error({ err, url: redactUrl(req.url) }, 'unhandled')
    return reply.status(500).send({ error: config.isProd ? 'Unexpected server error' : String(err?.message ?? err) })
  })

  // routes
  const mods = await Promise.all([
    import('./routes/studio'), import('./routes/writing'), import('./routes/sync'), import('./routes/daily'), import('./routes/email'), import('./routes/auth'), import('./routes/meta'), import('./routes/crud'), import('./routes/panel'), import('./routes/files'),
    import('./routes/enterprise'), import('./routes/work'), import('./routes/jobs'), import('./routes/sales'), import('./routes/finance'), import('./routes/insights'), import('./routes/admin'), import('./routes/integrations'), import('./routes/compliance'), import('./routes/demo'),
    import('./routes/properties'), import('./routes/mandates'), import('./routes/transactions'), import('./routes/leases'), import('./routes/aml'), import('./routes/voice'), import('./routes/sip'), import('./routes/pbx'), import('./routes/inside-app'), import('./routes/sales-desk'), import('./routes/inventory-lists'), import('./routes/open-data'), import('./routes/academy'), import('./routes/social-media'), import('./routes/staff-desk'), import('./routes/expenses'), import('./routes/sheets'), import('./routes/call-lists'), import('./routes/team'), import('./routes/enquiries'), import('./routes/brand-kit'),
    import('./routes/swk-ops'), import('./routes/chat'), import('./routes/push'), import('./routes/growth'), import('./routes/crm-vault'), import('./routes/website'), import('./routes/share'), import('./routes/promo'), import('./routes/ocr'), import('./routes/omni-ai'), import('./routes/utilities'), import('./routes/search-unified'), import('./routes/field-gps'), import('./routes/maps'), import('./routes/seal-approvals'), import('./routes/ecosystem'), import('./routes/executive-os'), import('./routes/catalog-kit'), import('./routes/shabib-workspace'), import('./routes/agency-hub'), import('./routes/ui-preferences'), import('./routes/task-followups'), import('./routes/dld'), import('./routes/owner-home'), import('./routes/layout'), import('./routes/owner-custom'), import('./routes/home-board'), import('./routes/app-download'), import('./routes/brokerage-insights'), import('./routes/mobile-v1'), import('./routes/rbac'), import('./routes/partners'), import('./routes/qr-login'), import('./routes/legal'), import('./routes/nocs'),
  ])
  for (const m of mods) await app.register(m.default)
  app.get('/api/health', async () => ({ ok: true, time: new Date().toISOString() }))
  // Database round-trip time. The app talks to PostgreSQL synchronously, so this is the number that decides whether the host is close enough to the database.
  app.get('/api/health/db', { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }, async (req) => {
    if (req.user!.party_id || !can(req.user, 'admin', 'view')) throw new HttpError(403, 'Administrators only')
    const { q, isPg } = await import('./db')
    const t = process.hrtime.bigint(); const n = 10
    for (let i = 0; i < n; i++) q.val('SELECT 1')
    const ms = Number(process.hrtime.bigint() - t) / 1e6 / n
    return { ok: true, driver: isPg ? 'postgresql' : 'sqlite', avg_query_ms: Math.round(ms * 100) / 100, verdict: !isPg ? 'local database' : ms < 10 ? 'excellent' : ms < 40 ? 'good' : ms < 100 ? 'slow - pages will feel sluggish' : 'too slow - move the app closer to the database' }
  })

  // static web app; the two build files are for the Cloudflare container's own check, not for visitors
  const webDir = path.resolve('dist/web')
  if (fs.existsSync(webDir)) {
    await app.register(fstatic, { root: webDir, wildcard: false, index: false, cacheControl: false, allowedPath: (p, _root, req) => !['/_headers', '/release.json'].includes(p) || req.hostname === 'container', setHeaders(res, p) { if (/[/\\]assets[/\\]/.test(p)) res.header('Cache-Control', 'public, max-age=31536000, immutable'); else res.header('Cache-Control', 'no-cache') } })
    const { buildPromoOgMeta } = await import('./routes/promo')
    const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.status(404).send({ error: 'Not found' })
      const cleanPath = req.url.split('?')[0]
      // The apps' public privacy policy (linked from Google Play), a plain page that works without JavaScript.
      if (cleanPath === '/privacy' || cleanPath === '/privacy/' || cleanPath === '/privacy-policy') {
        const policy = path.join(webDir, 'privacy.html')
        if (fs.existsSync(policy)) return reply.header('Cache-Control', 'no-cache').type('text/html; charset=utf-8').send(fs.readFileSync(policy, 'utf8'))
      }
      const host = String(req.headers.host || '').split(':')[0]!.toLowerCase()
      const isInsideApp =
        cleanPath === '/inside' ||
        cleanPath.startsWith('/inside/') ||
        cleanPath === '/get-inside' ||
        cleanPath.startsWith('/get-inside/') ||
        cleanPath === '/download-inside' ||
        cleanPath.startsWith('/download-inside/') ||
        cleanPath === '/inside-app' ||
        cleanPath.startsWith('/inside-app/') ||
        host.startsWith('inside.')
      const idxPath = path.join(webDir, 'index.html')
      if (isInsideApp && fs.existsSync(idxPath)) {
        let html = fs.readFileSync(idxPath, 'utf8')
        html = html
          .replace(/href="\/manifest\.webmanifest[^"]*"/i, 'href="/inside-manifest.webmanifest?v=swk-inside-v3"')
          .replace(/href="\/apple-touch-icon\.png[^"]*"/i, 'href="/brand/apps/inside-apple-touch-icon.png?v=swk-inside-v3"')
          .replace(/href="\/brand\/swk-app-icon-rounded\.png[^"]*"/i, 'href="/brand/apps/inside-icon-rounded.png?v=swk-inside-v3"')
          .replace(/<meta name="apple-mobile-web-app-title" content="[^"]*"\s*\/>/i, '<meta name="apple-mobile-web-app-title" content="SWK Inside" />')
          .replace(/<title>[\s\S]*?<\/title>/i, '<title>SWK Inside · Team Messenger &amp; Cloud PBX</title>')
        return reply.type('text/html; charset=utf-8').header('Cache-Control', 'no-cache').send(html)
      }
      const promoMatch = /^\/p\/([a-z0-9-]+)\/?$/i.exec(cleanPath)
      if (promoMatch) {
        const safeBase = (config.baseUrl || 'https://os.swk.properties').replace(/\/$/, '')
        const og = buildPromoOgMeta(promoMatch[1]!, safeBase)
        if (og && fs.existsSync(idxPath)) {
          let html = fs.readFileSync(idxPath, 'utf8')
          const ogTags = [
            `<title>${escAttr(og.title)}</title>`,
            `<meta name="description" content="${escAttr(og.description)}" />`,
            `<meta property="og:type" content="website" />`,
            `<meta property="og:title" content="${escAttr(og.title)}" />`,
            `<meta property="og:description" content="${escAttr(og.description)}" />`,
            `<meta property="og:image" content="${escAttr(og.image)}" />`,
            `<meta property="og:url" content="${escAttr(og.url)}" />`,
            `<meta name="twitter:card" content="summary_large_image" />`,
            `<meta name="twitter:title" content="${escAttr(og.title)}" />`,
            `<meta name="twitter:description" content="${escAttr(og.description)}" />`,
            `<meta name="twitter:image" content="${escAttr(og.image)}" />`,
          ].join('\n    ')
          html = html.replace(/<title>[\s\S]*?<\/title>/i, () => ogTags)
          return reply.type('text/html; charset=utf-8').header('Cache-Control', 'no-cache').send(html)
        }
      }
      return reply.sendFile('index.html')
    })
  } else {
    app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: 'Not found' }))
  }
  return app
}
