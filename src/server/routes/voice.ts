import type { FastifyInstance } from 'fastify'
import crypto from 'node:crypto'
import { z } from 'zod'
import { q } from '../db'
import { can } from '../engine'
import { getSetting } from '../settings'
import { bad, forbidden, HttpError, todayStr } from '../util'
import { need } from './helpers'
import { aiConfigured } from '../ai/llm'
import { getUserQuotaStatus, recordUserUsage } from '../ai/omni-router'
import { greeting, voiceConfigured, voiceEnd, voiceTurn, RECEPTIONIST_KEY } from '../integrations/voice'
import { ensureAgents } from '../ai/agents'
import { logIntegration } from '../integrations/log'

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y) }
const pick = (b: any, ...keys: string[]) => { for (const k of keys) if (b?.[k] !== undefined && b[k] !== null && b[k] !== '') return b[k]; return undefined }

const publicTurnSchema = z.object({
  call_id: z.string().trim().min(1).max(120),
  from: z.string().trim().max(64).optional(),
  to: z.string().trim().max(64).optional(),
  text: z.string().max(4000).optional(),
  direction: z.enum(['in', 'out']).optional(),
})

const publicEndSchema = z.object({
  call_id: z.string().trim().min(1).max(120),
  duration_sec: z.number().finite().min(0).max(86_400).optional(),
  transcript: z.array(z.object({ role: z.string().max(32), content: z.string().max(4000) })).max(200).optional(),
})

const testCallSchema = z.object({
  call_id: z.string().trim().min(1).max(120).optional(),
  from: z.string().trim().max(64).optional(),
  text: z.string().max(4000).optional(),
  end: z.boolean().optional(),
})

function extractPublicVoiceSecret(req: any): string {
  const hdr = String(req.headers?.['x-voice-secret'] ?? '').trim()
  if (hdr) return hdr
  const auth = String(req.headers?.authorization ?? '').trim()
  if (/^bearer\s+/i.test(auth)) return auth.replace(/^bearer\s+/i, '').trim()
  return String(req.params?.secret ?? '')
}

function assertPublicCallIdSafe(callId: string) {
  if (/^(?:sip-|test-)/i.test(callId)) {
    throw bad('Reserved call_id prefix is not allowed on the public voice gateway')
  }
}

export default async function (app: FastifyInstance) {
  // =================================================================== public gateway (called by the voice platform)
  const gate = { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }
  const authorised = (req: any) => {
    const provided = extractPublicVoiceSecret(req)
    return Boolean(provided) && voiceConfigured() && same(String(getSetting('voice_secret')), provided)
  }

  const handleGreeting = async (req: any, reply: any) => {
    if (!authorised(req)) return reply.status(404).send({ error: 'Not found' })
    return greeting()
  }

  const handleTurn = async (req: any, reply: any) => {
    if (!authorised(req)) return reply.status(404).send({ error: 'Not found' })
    const b: any = req.body ?? {}
    const parsed = publicTurnSchema.parse({
      call_id: String(pick(b, 'call_id', 'callId', 'call_sid', 'id') ?? ''),
      from: pick(b, 'from', 'caller', 'from_number', 'caller_id') !== undefined ? String(pick(b, 'from', 'caller', 'from_number', 'caller_id')) : undefined,
      to: pick(b, 'to', 'called', 'to_number') !== undefined ? String(pick(b, 'to', 'called', 'to_number')) : undefined,
      text: pick(b, 'text', 'transcript', 'message', 'utterance') !== undefined ? String(pick(b, 'text', 'transcript', 'message', 'utterance')) : undefined,
      direction: pick(b, 'direction') === 'out' ? 'out' : pick(b, 'direction') === 'in' ? 'in' : undefined,
    })
    assertPublicCallIdSafe(parsed.call_id)
    return voiceTurn(parsed)
  }

  const handleEnd = async (req: any, reply: any) => {
    if (!authorised(req)) return reply.status(404).send({ error: 'Not found' })
    const b: any = req.body ?? {}
    const rawDur = pick(b, 'duration_sec', 'duration', 'durationSeconds')
    const parsed = publicEndSchema.parse({
      call_id: String(pick(b, 'call_id', 'callId', 'call_sid', 'id') ?? ''),
      duration_sec: rawDur !== undefined ? Number(rawDur) : 0,
      transcript: Array.isArray(b.transcript) ? b.transcript : undefined,
    })
    assertPublicCallIdSafe(parsed.call_id)
    return voiceEnd(parsed)
  }

  /** Header-authenticated public endpoints (preferred — avoids leaking secret in URL/proxy logs). */
  app.get('/api/public/voice/greeting', gate, handleGreeting)
  app.post('/api/public/voice/turn', gate, handleTurn)
  app.post('/api/public/voice/end', gate, handleEnd)

  /** Backward-compatible path-secret public endpoints (prefer X-Voice-Secret or Authorization: Bearer header). */
  app.get('/api/public/voice/:secret/greeting', gate, handleGreeting)
  app.post('/api/public/voice/:secret/turn', gate, handleTurn)
  app.post('/api/public/voice/:secret/end', gate, handleEnd)

  // =================================================================== staff
  app.get('/api/voice/status', async (req) => {
    need(req, 'ai', 'view')
    ensureAgents()
    const agent = q.get(`SELECT id, name, active FROM ai_agents WHERE role_key = ? AND deleted_at IS NULL ORDER BY id LIMIT 1`, RECEPTIONIST_KEY)
    const today = todayStr()
    return {
      enabled: !!getSetting('voice_enabled'), secret_set: !!getSetting('voice_secret'), ai_configured: aiConfigured(), agent: agent ? { id: agent.id, name: agent.name, active: !!agent.active } : null,
      transfer_configured: !!String(getSetting('voice_transfer_number') || '').trim(), greeting: greeting(),
      calls_today: q.val<number>(`SELECT COUNT(*) FROM voice_calls WHERE deleted_at IS NULL AND substr(started_at,1,10) = ?`, today) ?? 0,
      ready: voiceConfigured() && !!agent?.active && aiConfigured(),
    }
  })

  /** Try the receptionist from the browser without any telephony: each call is logged like a real one. */
  app.post('/api/voice/test', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    need(req, 'ai', 'edit')
    const b = testCallSchema.parse(req.body ?? {})
    const requiredPrefix = `test-${req.user!.id}-`
    const call_id = (b.call_id || `${requiredPrefix}${Date.now()}`).slice(0, 120)
    if (!call_id.startsWith(requiredPrefix)) {
      throw forbidden('Test calls must use your own scoped call_id prefix.')
    }
    if (b.end) return voiceEnd({ call_id })
    const qs = getUserQuotaStatus(req.user)
    if (!qs.unlimited && qs.remaining_today !== null && qs.remaining_today <= 0) {
      throw new HttpError(429, `Daily AI request limit (${qs.daily_limit}) reached. Your fair-share quota resets tomorrow.`)
    }
    const safeFrom = can(req.user, 'crm', 'view') ? String(b.from || '') : ''
    logIntegration('voice', 'test', true, `Test call turn by ${req.user!.name}`)
    const out = await voiceTurn({ call_id, from: safeFrom, to: 'web test', text: String(b.text ?? '') })
    recordUserUsage(req.user, 0)
    return out
  })
}
