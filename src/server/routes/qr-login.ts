import crypto from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { COOKIE } from '../app'
import { config } from '../config'
import { createSession, loadUser } from '../auth'
import { audit, getDef } from '../engine'
import { HttpError } from '../util'

/**
 * Desk sign-in by QR (ported from Betterway OS, hardened).
 * The desktop shows a QR holding a public code; a signed-in staff phone opens /qr-approve, sees which computer
 * is asking (network address, browser, time) and confirms. Only the browser that started the request holds the
 * poll secret, so a leaked or phished code alone can never collect the session.
 * shortcut: requests live in memory (2-minute TTL) — fine for the single Lightsail instance; move to the DB if the app ever runs on more than one server.
 */
const TTL_MS = 120_000
const MAX_PENDING = 500
type Pending = { secretHash: Buffer; ip: string; ua: string; createdAt: number; status: 'pending' | 'approved' | 'denied'; userId?: number; approvedBy?: string }
const pending = new Map<string, Pending>()

const sha = (s: string) => crypto.createHash('sha256').update(s).digest()
const sweep = () => { const now = Date.now(); for (const [k, v] of pending) if (now - v.createdAt > TTL_MS) pending.delete(k) }
const live = (code: string) => { sweep(); return pending.get(code) }
const codeSchema = z.string().regex(/^[A-Za-z0-9_-]{20,40}$/)

/** Short browser label for the approval screen, e.g. "Chrome on Windows". */
export function describeBrowser(ua: string): string {
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'A browser'
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : 'an unknown system'
  return `${b} on ${os}`
}

export function resetQrLoginForTests() { pending.clear() }

export default async function (app: FastifyInstance) {
  const staffOnly = (req: any) => {
    const u = req.user
    if (!u || u.party_id || u.apiKey) throw new HttpError(403, 'Only signed-in SWK staff can approve a desk sign-in.')
    if (req.isDemo) throw new HttpError(403, 'Desk sign-in by QR is not available in the demo workspace.')
    return u
  }

  app.post('/api/public/qr-login/start', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async req => {
    sweep()
    if (pending.size >= MAX_PENDING) throw new HttpError(503, 'Too many desk sign-in requests right now. Try again in a minute.')
    const code = crypto.randomBytes(18).toString('base64url')
    const pollSecret = crypto.randomBytes(32).toString('base64url')
    pending.set(code, { secretHash: sha(pollSecret), ip: req.ip, ua: String(req.headers['user-agent'] ?? '').slice(0, 200), createdAt: Date.now(), status: 'pending' })
    return { ok: true, code, pollSecret, expiresAt: new Date(Date.now() + TTL_MS).toISOString() }
  })

  app.post('/api/public/qr-login/poll', { config: { rateLimit: { max: 90, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = z.object({ code: codeSchema, pollSecret: z.string().min(20).max(80) }).parse(req.body)
    const p = live(b.code)
    if (!p || !crypto.timingSafeEqual(p.secretHash, sha(b.pollSecret))) return { status: 'expired' }
    if (p.status === 'denied') { pending.delete(b.code); return { status: 'denied' } }
    if (p.status !== 'approved' || !p.userId) return { status: 'pending' }
    pending.delete(b.code) // one use only
    const user = loadUser(p.userId)
    if (!user || user.party_id) return { status: 'expired' }
    const s = createSession(user.id, req.ip, String(req.headers['user-agent'] ?? ''))
    const secure = config.cookieSecure ?? (config.isProd && (req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https'))
    reply.setCookie(COOKIE, s.token, { httpOnly: true, sameSite: 'lax', secure: !!secure, path: '/', expires: s.expires })
    reply.header('cache-control', 'no-store')
    return { status: 'approved', user: { id: user.id, name: user.name, email: user.email, role: user.role_name } }
  })

  app.get('/api/auth/qr-login/:code', async req => {
    staffOnly(req)
    const code = codeSchema.parse((req.params as any).code)
    const p = live(code)
    if (!p || p.status !== 'pending') return { status: 'expired' }
    return { status: 'pending', desktop: { ip: p.ip, browser: describeBrowser(p.ua), requestedAt: new Date(p.createdAt).toISOString() }, expiresAt: new Date(p.createdAt + TTL_MS).toISOString() }
  })

  app.post('/api/auth/qr-login/:code/decision', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async req => {
    const u = staffOnly(req)
    const code = codeSchema.parse((req.params as any).code)
    const b = z.object({ approve: z.boolean() }).parse(req.body)
    const p = live(code)
    if (!p || p.status !== 'pending') throw new HttpError(410, 'This sign-in request has expired. Refresh the QR on the computer and scan again.')
    p.status = b.approve ? 'approved' : 'denied'
    if (b.approve) { p.userId = u.id; p.approvedBy = u.name }
    audit(req.ctx, getDef('users'), u.id, b.approve ? 'qr-desk-signin-approved' : 'qr-desk-signin-denied', { ip: p.ip, browser: describeBrowser(p.ua) }, u.name)
    return { ok: true, status: p.status }
  })
}
