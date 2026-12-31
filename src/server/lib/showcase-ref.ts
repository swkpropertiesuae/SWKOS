/**
 * HMAC-signed staff attribution tokens (`ref=<userId>.<sig12>`) for public `/p/:slug` showcase links.
 * Prevents URL-tampering lead hijacking while keeping human-readable `?by=<Staff>` display clean.
 */
import crypto from 'node:crypto'
import { hmacWithAppSecret } from '../settings'

let ephemeralFallback: string | null = null
function fallbackSecret(): string {
  const envSecret = String(process.env.APP_SECRET || '').trim()
  if (envSecret) return envSecret
  if (!ephemeralFallback) ephemeralFallback = crypto.randomBytes(32).toString('hex')
  return ephemeralFallback
}

function signUserId(userId: number): string {
  const payload = `swk-showcase-ref:${userId}`
  try {
    return hmacWithAppSecret(payload).slice(0, 12)
  } catch {
    return crypto.createHmac('sha256', fallbackSecret()).update(payload).digest('hex').slice(0, 12)
  }
}

export function signShowcaseRef(userId: number): string {
  const id = Math.trunc(Number(userId))
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Invalid staff user ID for showcase ref token')
  }
  return `${id}.${signUserId(id)}`
}

export function verifyShowcaseRef(token: unknown): number | null {
  const raw = String(token ?? '').trim()
  const match = /^(\d{1,9})\.([0-9a-f]{12})$/i.exec(raw)
  if (!match) return null
  const id = Number(match[1])
  if (!Number.isInteger(id) || id <= 0) return null
  const expected = Buffer.from(signUserId(id), 'utf8')
  const provided = Buffer.from(match[2]!.toLowerCase(), 'utf8')
  if (expected.length !== provided.length) return null
  return crypto.timingSafeEqual(expected, provided) ? id : null
}
