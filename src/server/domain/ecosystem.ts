/**
 * Project Ecosystem — one complete, no-limits studio hub per Off-Plan project, unit, or secondary listing.
 *
 * Auto-created when a project or unit is saved. Reads BOTH uploaded images AND PDF/DOCX brochures,
 * then powers:
 *   - Hollywood-grade storyboard & non-generic editorial typography direction (unlimited scenes)
 *   - Veo photoreal live-action video clips (16:9 cinema, 9:16 reels, 1:1 square)
 *   - Gemini TTS cinematic narration (selectable luxury voice actors)
 *   - Unlimited photoreal renders & clean architectural floor plans (Gemini image)
 *   - Interactive 3D models: instant procedural architectural PBR .glb + Meshy AI photoreal image-to-3D + custom .glb/.usdz upload
 *   - Luxury multi-page editorial PDF brochure & investor pack with revocable client share link
 *   - Vault for adding/editing anything (notes, links, brochures, soundtracks, videos, images, 3D files)
 *
 * Access: Owner (Shabib) and Admin always have full access and can assign any staff member to a specific ecosystem.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { q } from '../db'
import { dirs } from '../config'
import { SYSTEM_CTX, getDef, getRecord } from '../engine'
import { companyDetails, getSetting, publicSettings } from '../settings'
import { nowIso, safeJson } from '../util'
import { persistUpload, openStored, removeStored } from '../integrations/storage'
import { normalizeMediaList } from '../../shared/media'
import { isAdminSwkUser, isOwnerSwkUser } from '../staff-access'
import { SWK_COMPANY_ADDRESS, SWK_COMPANY_EMAIL, SWK_COMPANY_PHONE, SWK_RERA_ORN, SWK_TRADE_LICENSE } from '../../shared/corporate-footer'
import { extractText } from '../ocr'
import { buildArchitecturalGlb } from './ecosystem-3d'
import { brandFrame, drawPoster, type PosterAspect } from './brand-kit'

export type EcoEntity = 'properties' | 'units'
export const ECO_ENTITIES = new Set<string>(['properties', 'units'])
export const ASSET_KINDS = ['trailer_clip', 'narration', 'soundtrack', 'render', 'floor_plan', 'corporate_poster', 'model_3d', 'pdf_pack', 'note', 'upload'] as const

export const ECOSYSTEM_AI_MODELS = [
  { id: 'auto', label: 'Auto — Best Available (Free Studio + Gemini)', cost: 'Free / Optional Key', kind: 'all' },
  { id: 'swk_free', label: 'SWK Corporate Studio Engine (Instant)', cost: '100% Free · Zero Key', kind: 'all' },
  { id: 'pollinations_free', label: 'Pollinations Flux & Open AI (Web Free)', cost: '100% Free · Zero Key', kind: 'all' },
  { id: 'openrouter_free', label: 'OpenRouter Free Tier (Llama 3.3 / Gemini Flash Free)', cost: 'Free Tier Key', kind: 'text' },
  { id: 'groq_free', label: 'Groq Free Tier (Llama 3.3 70B Versatile)', cost: 'Free Tier Key', kind: 'text' },
  { id: 'gemini', label: 'Google Gemini (2.5 Flash · Image · Veo)', cost: 'Gemini API Key', kind: 'all' },
] as const

/** Curated luxury display fonts bundled with the OS — never generic system sans-serif. */
export const TRAILER_FONTS = [
  'Cinzel',
  'Bodoni Moda',
  'Playfair Display',
  'Italiana',
  'Marcellus',
  'Syncopate',
  'Unbounded',
  'Fraunces',
  'Cormorant Garamond',
  'Bebas Neue',
] as const

export const NARRATION_VOICES = [
  { id: 'Charon', label: 'Charon — Deep Hollywood Baritone' },
  { id: 'Fenrir', label: 'Fenrir — Commanding Cinema Trailer' },
  { id: 'Orus', label: 'Orus — Architectural Documentary' },
  { id: 'Kore', label: 'Kore — Luxury Editorial (Warm Female)' },
  { id: 'Aoede', label: 'Aoede — Poetic Haute Living' },
  { id: 'Zephyr', label: 'Zephyr — Modern Skyline Launch' },
  { id: 'Puck', label: 'Puck — High-Energy Investor Reveal' },
] as const

export const TRAILER_STYLES = [
  'Hollywood Blockbuster',
  'Dubai Ultra-Luxury Noir',
  'Architectural Documentary',
  'Golden Hour Editorial',
  'High-Energy Launch Reel',
] as const

type Row = Record<string, any>

// ───────────────────────── access ─────────────────────────
type U = { id?: number; email?: string | null; role?: string | null; role_name?: string | null; name?: string | null; party_id?: number | null } | null | undefined
export const isEcoManager = (u: U) => !!u && !u.party_id && (isOwnerSwkUser(u) || isAdminSwkUser(u))
export function canOpenEco(u: U, eco: Row): boolean {
  if (!u || u.party_id) return false
  if (isEcoManager(u)) return true
  return (safeJson(eco.assignees_json, []) as number[]).map(Number).includes(Number(u.id))
}

// ───────────────────────── providers ─────────────────────────
const geminiKey = () => {
  const direct = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || getSetting('gemini_api_key') || '').trim()
  if (direct) return direct
  if (getSetting('ai_provider') === 'gemini' && getSetting('ai_api_key')) return String(getSetting('ai_api_key')).trim()
  if (getSetting('ai_fallback_provider') === 'gemini' && getSetting('ai_fallback_api_key')) return String(getSetting('ai_fallback_api_key')).trim()
  if (getSetting('ai_fallback2_provider') === 'gemini' && getSetting('ai_fallback2_api_key')) return String(getSetting('ai_fallback2_api_key')).trim()
  return ''
}
const openrouterKey = () => String(process.env.OPENROUTER_API_KEY || getSetting('openrouter_api_key') || (getSetting('ai_provider') === 'openrouter' ? getSetting('ai_api_key') : '') || '').trim()
const groqKey = () => String(process.env.GROQ_API_KEY || getSetting('groq_api_key') || (getSetting('ai_provider') === 'groq' ? getSetting('ai_api_key') : '') || '').trim()
const meshyKey = () => String(process.env.MESHY_API_KEY || getSetting('meshy_api_key') || '').trim()
const veoModel = () => String(process.env.VEO_MODEL || getSetting('veo_model') || 'veo-3.0-fast-generate-001').trim()
/** Supplier names, model names and keys are for the Owner and Admin; everyone else sees neutral engine names. */
export const providerStatus = (manager: boolean) => ({
  swk_free: true,
  pollinations_free: true,
  openrouter_free: !!openrouterKey(),
  groq_free: !!groqKey(),
  gemini: !!geminiKey(),
  veo_model: manager ? veoModel() : '',
  meshy: !!meshyKey(),
  procedural_3d: true,
  models: manager ? ECOSYSTEM_AI_MODELS : ECOSYSTEM_AI_MODELS.map((m, i) => ({ ...m, label: m.id === 'auto' ? 'Best available' : m.id === 'swk_free' ? 'SWK Corporate Studio' : `AI engine ${i - 1}`, cost: m.id === 'gemini' ? 'Premium' : 'Included' })),
  note: manager && !geminiKey()
    ? 'Free Studio Models are active at AED 0 cost: SWK Corporate Poster Studio, Pollinations Flux AI Renders, Free Storyboard Director, Instant 3D PBR Models, and Luxury PDF Dossiers work immediately. Add Gemini anytime for Veo video clips & TTS voice-overs.'
    : '',
})
const G = 'https://generativelanguage.googleapis.com/v1beta'
const G_VERTEX = 'https://aiplatform.googleapis.com/v1/publishers/google'

async function gfetchOnce(url: string, key: string, init: RequestInit, ms: number) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(url, {
      ...init,
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key, ...(init.headers as any) },
    })
    const text = await r.text()
    const j = safeJson(text, null) as any
    return { ok: r.ok, status: r.status, j, text }
  } finally {
    clearTimeout(t)
  }
}

async function gfetch(url: string, init: RequestInit = {}, ms = 120_000, keyOverride?: string): Promise<any> {
  const key = String(keyOverride || '').trim() || geminiKey()
  if (!key) throw new Error('Gemini is not configured. Add your Gemini API key in AI Providers.')
  const res = await gfetchOnce(url, key, init, ms)
  if (res.ok) return res.j
  // AQ.-prefixed keys can be either Google AI Studio keys OR Vertex AI Express Mode keys.
  // If Studio rejects an AQ. key with 400/401/403, automatically retry on Vertex AI Express Mode.
  if (key.startsWith('AQ.') && url.startsWith(G) && [400, 401, 403].includes(res.status)) {
    const altUrl = G_VERTEX + url.slice(G.length)
    const alt = await gfetchOnce(altUrl, key, init, ms)
    if (alt.ok) return alt.j
    throw new Error(String(alt.j?.error?.message || alt.text.slice(0, 300) || `Provider error ${alt.status}`))
  }
  throw new Error(String(res.j?.error?.message || res.text.slice(0, 300) || `Provider error ${res.status}`))
}

export async function testGeminiProvider(keyOverride?: string): Promise<{ ok: boolean; model?: string; error?: string }> {
  try {
    const j = await gfetch(`${G}/models/gemini-2.5-flash:generateContent`, {
      method: 'POST',
      body: JSON.stringify({ contents: [{ parts: [{ text: 'Reply with OK' }] }] }),
    }, 20_000, keyOverride)
    const txt = j?.candidates?.[0]?.content?.parts?.[0]?.text || ''
    return { ok: true, model: `gemini-2.5-flash (${txt.trim().slice(0, 20) || 'ready'})` }
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) }
  }
}

// ───────────────────────── storage ─────────────────────────
function saveBuf(ecoId: number, name: string, buf: Buffer): string {
  const rel = path.join('ecosystem', String(ecoId), `${Date.now()}-${crypto.randomBytes(3).toString('hex')}-${name.replace(/[^\w.\-]+/g, '_')}`)
  const full = path.resolve(dirs.uploads, rel)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, buf)
  return rel.replace(/\\/g, '/')
}
async function storeAsset(ecoId: number, name: string, buf: Buffer, mime: string): Promise<string> {
  return persistUpload(saveBuf(ecoId, name, buf), mime)
}
export const storeBuffer = storeAsset

export async function readStored(stored: string): Promise<Buffer> {
  const s = await openStored(stored)
  if (!s) throw new Error('Stored file is missing')
  const chunks: Buffer[] = []
  for await (const c of s) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks)
}
export function localPath(stored: string): string | null {
  if (!stored || stored.startsWith('r2:')) return null
  const root = path.resolve(dirs.uploads)
  const full = path.resolve(root, stored)
  return full.startsWith(root + path.sep) && fs.existsSync(full) ? full : null
}

// ───────────────────────── records & readiness ─────────────────────────
const defOf = (entity: string) => getDef(entity)
export function loadSource(entity: string, id: number): Row | null {
  try { return getRecord(defOf(entity), id, SYSTEM_CTX, { children: false }) as Row } catch { return null }
}

export function kindOf(entity: string, rec: Row): string {
  if (entity === 'units') {
    const parent = rec.property_id ? loadSource('properties', Number(rec.property_id)) : null
    return parent ? kindOf('properties', parent) : 'Unit'
  }
  const d = String(rec.department_division || '')
  return /off-plan/i.test(d) || /off-plan|new launch/i.test(String(rec.launch_status || rec.status || ''))
    ? 'Off-Plan'
    : /leas/i.test(d)
      ? 'Leasing'
      : 'Secondary'
}

export function titleOf(entity: string, rec: Row): string {
  if (entity === 'units') {
    const p = rec.property_id ? loadSource('properties', Number(rec.property_id)) : null
    return [p?.title || p?.project_name, rec.unit_no ? `Unit ${rec.unit_no}` : ''].filter(Boolean).join(' – ') || `Unit #${rec.id}`
  }
  return String(rec.title || rec.project_name || `Project #${rec.id}`)
}

/** Media of the record, falling back to the parent project for units. */
export function mediaOf(entity: string, rec: Row) {
  let items = normalizeMediaList(rec.media)
  if (entity === 'units' && !items.some(i => i.kind === 'photo') && rec.property_id) {
    const p = loadSource('properties', Number(rec.property_id))
    if (p) items = [...items, ...normalizeMediaList(p.media)]
  }
  return items
}

export function sourceMediaSummary(entity: string, rec: Row) {
  const items = mediaOf(entity, rec)
  return items.map(i => ({
    id: i.id,
    kind: i.kind,
    title: i.title || i.category || i.kind,
    url: i.url,
    is_cover: !!i.is_cover,
    mime: i.mime || null,
  }))
}

export function readiness(entity: string, rec: Row, ecoId?: number) {
  const items = mediaOf(entity, rec)
  const ecoUploads = ecoId ? assetsOf(ecoId).filter(a => a.kind === 'upload' && a.status === 'ready') : []
  const photos = items.filter(i => i.kind === 'photo').length + ecoUploads.filter(a => String(a.mime || '').startsWith('image/')).length
  const hasDoc =
    items.some(i => i.kind === 'brochure' || i.kind === 'floorplan' || i.kind === 'payment_plan') ||
    !!rec.brochure_url ||
    ecoUploads.some(a => String(a.mime || '').includes('pdf'))
  const details = !!(String(rec.description || '').trim().length > 20 || rec.starting_price || rec.price || rec.handover_quarter || rec.payment_plan)
  const checks = [
    { key: 'title', label: 'Project / unit name set', ok: !!titleOf(entity, rec) },
    { key: 'details', label: 'Core details added (description, price, handover or payment plan)', ok: details },
    { key: 'images', label: `Images uploaded (${photos} found — recommended 3+)`, ok: photos >= 1, have: photos },
    { key: 'doc', label: 'Brochure / floor plan PDF attached (read by AI Director)', ok: hasDoc, optional: true },
  ]
  return { ready: checks.filter(c => !c.optional).every(c => c.ok), checks, photos, hasDoc }
}

function facts(entity: string, rec: Row): string {
  const keys = [
    'title', 'project_name', 'unit_no', 'emirate', 'property_type', 'department_division',
    'launch_status', 'status', 'handover_quarter', 'payment_plan', 'payment_plan_summary',
    'bedrooms', 'bathrooms', 'size_sqft', 'area_sqft', 'starting_price', 'price',
    'view', 'furnishing', 'amenities', 'description',
  ]
  const lines = keys
    .filter(k => rec[k] != null && String(rec[k]).trim() !== '')
    .map(k => `${k.replace(/_/g, ' ')}: ${String(rec[k]).slice(0, 1200)}`)
  for (const k of ['developer_ref', 'community_ref']) {
    const l = rec._labels?.[k]
    if (l) lines.push(`${k.replace('_ref', '')}: ${l}`)
  }
  return lines.join('\n')
}

// ───────────────────────── ecosystem rows ─────────────────────────
export const getEco = (id: number): Row | undefined => q.get(`SELECT * FROM project_ecosystems WHERE id = ? AND deleted_at IS NULL`, id) as Row | undefined
export const getEcoFor = (entity: string, recordId: number): Row | undefined => q.get(`SELECT * FROM project_ecosystems WHERE entity = ? AND record_id = ? AND deleted_at IS NULL`, entity, recordId) as Row | undefined
export const getAsset = (id: number): Row | undefined => q.get(`SELECT * FROM ecosystem_assets WHERE id = ? AND deleted_at IS NULL`, id) as Row | undefined
export const assetsOf = (ecoId: number): Row[] => q.all(`SELECT * FROM ecosystem_assets WHERE ecosystem_id = ? AND deleted_at IS NULL ORDER BY (scene_no IS NULL), scene_no, id`, ecoId) as Row[]

export function ensureEcosystem(entity: string, recordId: number, userId?: number | null): Row | undefined {
  if (!ECO_ENTITIES.has(entity)) return undefined
  const have = getEcoFor(entity, recordId)
  if (have) return have
  const rec = loadSource(entity, recordId)
  if (!rec) return undefined
  const now = nowIso()
  try {
    q.run(
      `INSERT INTO project_ecosystems(entity, record_id, title, kind, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`,
      entity, recordId, titleOf(entity, rec), kindOf(entity, rec), userId ?? null, now, now,
    )
  } catch { /* concurrent create: unique index wins */ }
  return getEcoFor(entity, recordId)
}

export function patchAsset(id: number, p: Row) {
  const cols = Object.keys(p)
  if (!cols.length) return
  q.run(
    `UPDATE ecosystem_assets SET ${cols.map(c => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
    ...cols.map(c => (typeof p[c] === 'object' && p[c] !== null ? JSON.stringify(p[c]) : p[c])),
    nowIso(),
    id,
  )
}
export function newAsset(ecoId: number, a: Row, userId?: number | null): number {
  const now = nowIso()
  return q.insert(
    `INSERT INTO ecosystem_assets(ecosystem_id, kind, title, scene_no, status, prompt, stored, mime, external_url, provider, meta_json, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ecoId, a.kind, a.title ?? '', a.scene_no ?? null, a.status ?? 'draft', a.prompt ?? '', a.stored ?? null, a.mime ?? null,
    a.external_url ?? null, a.provider ?? null, JSON.stringify(a.meta ?? {}), userId ?? null, now, now,
  )
}
export async function deleteAsset(a: Row) {
  q.run(`UPDATE ecosystem_assets SET deleted_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), a.id)
  if (a.stored) await removeStored(a.stored)
}

// ───────────────────────── source images & brochure PDFs ─────────────────────────
type Img = { mime: string; b64: string; buf: Buffer; title?: string }

async function loadRawFile(url: string, attachmentId?: number): Promise<{ buf: Buffer; mime: string; name: string } | null> {
  try {
    const attId = attachmentId || Number(/^\/api\/files\/(\d+)\/download/.exec(url)?.[1] || 0)
    if (attId) {
      const f = q.get(`SELECT stored_name, mime, file_name FROM attachments WHERE id = ?`, attId) as Row | undefined
      if (f?.stored_name) {
        return { buf: await readStored(String(f.stored_name)), mime: String(f.mime || 'application/octet-stream'), name: String(f.file_name || 'file') }
      }
    } else if (url.startsWith('/media/')) {
      for (const base of ['public', 'dist/web']) {
        const p = path.resolve(base, '.' + url.split('?')[0]!)
        if (p.startsWith(path.resolve(base) + path.sep) && fs.existsSync(p)) {
          return { buf: fs.readFileSync(p), mime: '', name: path.basename(p) }
        }
      }
    } else if (/^https:\/\//i.test(url)) {
      const { assertSafeExternalUrl } = await import('../lib/net-guard')
      await assertSafeExternalUrl(url)
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
      if (r.ok) return { buf: Buffer.from(await r.arrayBuffer()), mime: r.headers.get('content-type') || '', name: path.basename(url.split('?')[0] || 'file') }
    }
    return null
  } catch {
    return null
  }
}

async function imageBytes(url: string, attachmentId?: number, title?: string): Promise<Img | null> {
  const raw = await loadRawFile(url, attachmentId)
  if (!raw || raw.buf.length > 10_000_000) return null
  let mime = raw.mime
  const ext = /\.(png|webp|jpe?g)(\?|$)/i.exec(url || raw.name)?.[1]?.toLowerCase()
  if (!/^image\/(png|jpe?g|webp)/.test(mime)) mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  return { mime: mime.split(';')[0]!, b64: raw.buf.toString('base64'), buf: raw.buf, title }
}

export async function sourceImages(entity: string, rec: Row, ecoId?: number, max = 8): Promise<Img[]> {
  const items = mediaOf(entity, rec).filter(i => i.kind === 'photo' || i.kind === 'floorplan')
  items.sort((a, b) => Number(!!b.is_cover) - Number(!!a.is_cover))
  const out: Img[] = []
  for (const i of items) {
    if (out.length >= max) break
    const im = await imageBytes(i.url, i.attachment_id, i.title)
    if (im) out.push(im)
  }
  if (ecoId && out.length < max) {
    for (const a of assetsOf(ecoId).filter(x => (x.kind === 'upload' || x.kind === 'render') && x.status === 'ready' && x.stored && String(x.mime || '').startsWith('image/'))) {
      if (out.length >= max) break
      try {
        const buf = await readStored(a.stored)
        if (buf.length <= 10_000_000) out.push({ mime: String(a.mime).split(';')[0]!, b64: buf.toString('base64'), buf, title: a.title })
      } catch { /* skip */ }
    }
  }
  return out
}

/** Extracts text from attached developer brochures, payment plans, and uploaded ecosystem PDFs/DOCX. */
export async function brochureExcerpt(entity: string, rec: Row, ecoId?: number): Promise<string> {
  const docs: { name: string; buf: Buffer; mime: string }[] = []
  const items = mediaOf(entity, rec).filter(i => i.kind === 'brochure' || i.kind === 'payment_plan' || i.kind === 'floorplan')
  for (const i of items.slice(0, 3)) {
    const raw = await loadRawFile(i.url, i.attachment_id)
    if (raw && raw.buf.length <= 20_000_000 && (/pdf|word|text/i.test(raw.mime) || /\.(pdf|docx|txt)$/i.test(raw.name))) {
      docs.push(raw)
    }
  }
  if (rec.brochure_url && docs.length < 3) {
    const raw = await loadRawFile(String(rec.brochure_url))
    if (raw && raw.buf.length <= 20_000_000) docs.push(raw)
  }
  if (ecoId && docs.length < 4) {
    for (const a of assetsOf(ecoId).filter(x => x.kind === 'upload' && x.status === 'ready' && x.stored && (/pdf|word|text/i.test(String(x.mime || '')) || /\.(pdf|docx|txt)$/i.test(String(x.title || ''))))) {
      try {
        const buf = await readStored(a.stored)
        if (buf.length <= 20_000_000) docs.push({ name: a.title || 'brochure.pdf', buf, mime: String(a.mime || 'application/pdf') })
      } catch { /* skip */ }
    }
  }
  const chunks: string[] = []
  for (const d of docs) {
    try {
      const r = await extractText(d.buf, d.name, d.mime)
      if (r.text) chunks.push(`--- ${d.name} ---\n${r.text.slice(0, 4500)}`)
    } catch { /* unreadable doc, skip gracefully */ }
  }
  return chunks.join('\n\n').slice(0, 12000)
}

// ───────────────────────── Free AI Model Helpers (Zero-Cost Alongside Gemini) ─────────────────────────
async function callOpenAiCompatJson(url: string, key: string, model: string, prompt: string, extraHeaders: Record<string, string> = {}): Promise<string> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 35_000)
  try {
    const r = await fetch(url, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, ...extraHeaders },
      body: JSON.stringify({
        model,
        temperature: 0.85,
        messages: [
          { role: 'system', content: 'Return strictly valid JSON with no markdown fences.' },
          { role: 'user', content: prompt },
        ],
      }),
    })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const j: any = await r.json()
    return String(j?.choices?.[0]?.message?.content || '')
  } finally {
    clearTimeout(t)
  }
}

async function callPollinationsFreeText(prompt: string): Promise<string> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 22_000)
  try {
    const r = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        messages: [
          { role: 'system', content: 'You are a Dubai ultra-luxury real estate creative director. Return strict JSON only.' },
          { role: 'user', content: prompt },
        ],
      }),
    })
    if (!r.ok) throw new Error(`Pollinations text HTTP ${r.status}`)
    const j: any = await r.json()
    return String(j?.choices?.[0]?.message?.content || '')
  } finally {
    clearTimeout(t)
  }
}

async function fetchPollinationsFluxImage(prompt: string, aspect: string): Promise<Buffer | null> {
  const [w, h] = aspect === '9:16' ? [768, 1344] : aspect === '1:1' ? [1024, 1024] : aspect === '4:5' ? [896, 1120] : [1280, 720]
  const seed = Math.floor(Math.random() * 999999)
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 800))}?width=${w}&height=${h}&model=flux&nologo=true&seed=${seed}`
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 25_000)
  try {
    const r = await fetch(url, { signal: ctl.signal })
    if (!r.ok) return null
    const ct = r.headers.get('content-type') || ''
    if (!ct.startsWith('image/')) return null
    const buf = Buffer.from(await r.arrayBuffer())
    return buf.length > 4000 ? buf : null
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

export function fmtAedGuide(raw: unknown): string {
  const n = Number(raw || 0)
  if (!Number.isFinite(n) || n <= 0) return ''
  // Handle cents or plain AED cleanly
  const val = n > 100_000_000 ? Math.round(n / 100) : Math.round(n)
  if (val >= 1_000_000) return `AED ${(val / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`
  return `AED ${val.toLocaleString('en-US')}`
}

function buildFreeLuxuryStoryboard(eco: Row, rec: Row, style: string, sceneCount: number, brochure: string): Row {
  const title = titleOf(eco.entity, rec)
  const community = String(rec._labels?.community_ref || rec.community || rec.emirate || 'Dubai').trim()
  const developer = String(rec._labels?.developer_ref || rec.developer || 'SWK Advisory').trim()
  const price = fmtAedGuide(rec.starting_price || rec.price)
  const plan = String(rec.payment_plan_summary || rec.payment_plan || '').trim()
  const handover = String(rec.handover_quarter || rec.handover || '').trim()
  const propType = String(rec.property_type || 'Residence').trim()
  const beds = rec.bedrooms ? `${rec.bedrooms} Bedroom ${propType}` : propType

  const highlights = [
    `${title} — Prime ${eco.kind} Allocation in ${community}`,
    price ? `Guide Value from ${price}` : `Direct SWK Properties Advisory (RERA ORN ${SWK_RERA_ORN})`,
    plan ? `Structured Payment Plan: ${plan}` : `Verified Title & Institutional Due Diligence`,
    handover ? `Scheduled Completion: ${handover}` : `Curated Dubai Skyline & Waterfront Positioning`,
    brochure ? brochure.split(/\n+/).map(s => s.trim()).find(s => s.length > 25 && s.length < 130) || '' : '',
  ].filter(Boolean).slice(0, 5)

  const baseScenes = [
    { title: 'Horizon Arrival', caption: `${community.toUpperCase()} · AT DUSK`, voiceover: `Above the horizon of ${community}, a new architectural signature takes shape.`, visual_prompt: `Ultra-wide 35mm anamorphic golden-hour aerial push-in over ${community}, Dubai, revealing the sculpted silhouette of ${title}, soft desert amber light reflecting on architectural glass.` },
    { title: 'Architectural Presence', caption: title.toUpperCase().slice(0, 32), voiceover: `Designed with enduring proportion and quiet authority — ${title}.`, visual_prompt: `Slow architectural crane rise along the facade of ${title} in ${community}, limestone and glacial glass details catching twilight sky, ARRI Alexa 65 cinema aesthetics.` },
    { title: 'Living Sanctuary', caption: 'LIGHT · SPACE · POISE', voiceover: `Floor-to-ceiling glazing frames uninterrupted vistas across every residence.`, visual_prompt: `Smooth steadicam glide through a sunlit luxury ${beds} living salon in ${title}, warm travertine floors, minimalist architectural millwork, panoramic Dubai views.` },
    { title: 'Private Amenities', caption: 'CURATED WELLNESS', voiceover: `Private leisure terraces, serene water decks, and bespoke resident lounges.`, visual_prompt: `Twilight architectural showcase of a tranquil infinity pool deck and landscaped podium terrace overlooking ${community}, subtle water reflections, serene luxury atmosphere.` },
    { title: 'Investment Clarity', caption: price ? `FROM ${price}` : 'INSTITUTIONAL ADVISORY', voiceover: `${price ? `Starting from ${price}${plan ? ` with ${plan} payment terms` : ''}. ` : ''}Presented exclusively by SWK Properties LLC.`, visual_prompt: `Slow macro architectural detail of brushed metal, travertine, and illuminated glass terrace at dusk in ${title}, Dubai.` },
    { title: 'Executive Reveal', caption: 'SWK PROPERTIES · DUBAI', voiceover: `Arrange your private portfolio consultation at Al Saqr Business Tower, Sheikh Zayed Road.`, visual_prompt: `Grand departing aerial pull-back of ${title} illuminated against the Dubai twilight skyline, refined atmospheric depth, no text in frame.` },
  ]
  const scenes = Array.from({ length: sceneCount }, (_, i) => {
    const tpl = baseScenes[i % baseScenes.length]!
    return { n: i + 1, ...tpl, seconds: 8 }
  })

  return {
    logline: `${title} — ${community}'s defining ${eco.kind.toLowerCase()} address, curated by SWK Properties.`,
    tone: `${style} · Architectural restraint, measured pacing, institutional luxury`,
    style,
    provider: 'swk-free-director',
    music_direction: 'Deep cello drone opening into warm modern piano arpeggios and crisp orchestral swell on the final skyline reveal (76 BPM).',
    brochure_highlights: highlights,
    narration: scenes.map(s => s.voiceover).join(' ... '),
    typography: {
      style_name: 'Dubai Institutional Editorial',
      headline_font: 'Cinzel',
      body_font: 'Marcellus',
      treatment: 'Wide-tracked uppercase headlines in crisp white over deep Midnight Navy lower thirds.',
      animation: 'expand',
    },
    scenes,
    render_prompts: [
      `Hero architectural exterior twilight photograph of ${title} in ${community}, Dubai, sculpted contemporary facade with illuminated balconies and serene waterfront reflections`,
      `Sunlit double-height ${beds} living room interior in ${title}, ${community}, travertine marble, warm architectural lighting, panoramic Dubai skyline windows`,
      `Resort-grade infinity pool deck and landscaped sky lounge at ${title}, ${community}, twilight blue hour lighting, calm corporate luxury mood`,
      `Architectural facade and lobby entrance detail of ${title} by ${developer}, brushed steel, stone colonnade, golden hour light`,
    ],
    plan_prompt: `Clean, publication-grade orthographic architectural floor plan for ${beds} at ${title}, ${community}, crisp blue-navy technical lines, balanced room flow, balcony and en-suite layout`,
    model_prompt: `Architectural 3D PBR maquette of ${title} in ${community}, stepped contemporary towers, podium deck, glass curtain wall and water terrace`,
  }
}

// ───────────────────────── script / storyboard ─────────────────────────
export async function draftScript(
  eco: Row,
  opts: { instructions?: string; style?: string; sceneCount?: number; voice?: string; model?: string } = {},
): Promise<Row> {
  const rec = loadSource(eco.entity, eco.record_id)
  if (!rec) throw new Error('Source record not found')
  const [imgs, brochure] = await Promise.all([
    sourceImages(eco.entity, rec, eco.id, 6),
    brochureExcerpt(eco.entity, rec, eco.id),
  ])
  const brief = safeJson(eco.brief_json, {}) as Row
  const sceneCount = Math.max(3, Math.min(12, Number(opts.sceneCount || brief.sceneCount || 6)))
  const style = opts.style || brief.style || 'Hollywood Blockbuster'
  const chosenModel = String(opts.model || 'auto').trim()

  const prompt = `You are an Oscar-caliber Hollywood movie trailer director and Dubai ultra-luxury real-estate creative director.
Study the attached project images, the developer brochure text, and the verified facts below, then craft a bespoke, NON-GENERIC cinematic trailer blueprint for this ${eco.kind} property.
Style direction: ${style}

VERIFIED FACTS (use ONLY facts from here or the brochure/images; never invent prices, handover dates, or fake amenities):
${facts(eco.entity, rec)}
${brochure ? `\nDEVELOPER BROCHURE & DOCUMENT EXTRACT:\n${brochure}` : ''}
${brief.notes ? `\nOWNER / CREATIVE NOTES:\n${brief.notes}` : ''}
${opts.instructions ? `\nDIRECTOR REVISION NOTES:\n${opts.instructions}` : ''}

Return strict JSON:
{
  "logline": "One unforgettable, razor-sharp Hollywood tagline (no cliches like 'welcome to your dream home')",
  "tone": "Specific cinematic mood and pacing",
  "style": "${style}",
  "music_direction": "Exact score direction (instrumentation, tempo, climax drop)",
  "brochure_highlights": ["3-6 key factual selling points extracted from the brochure and record"],
  "narration": "Full dramatic voice-over script (85-150 words), rhythmic, weighted pauses indicated with ellipses, deeply evocative and architectural",
  "typography": {
    "style_name": "Bespoke typographic identity name",
    "headline_font": one of ${JSON.stringify(TRAILER_FONTS)},
    "body_font": one of ${JSON.stringify(TRAILER_FONTS)},
    "treatment": "Tracking, casing, motion choreography and color contrast notes",
    "animation": one of ["fade", "expand", "shimmer", "noir"]
  },
  "scenes": [
    {
      "n": 1,
      "title": "Short evocative beat title",
      "caption": "2-6 words shown on screen in high-fashion cinema typography",
      "voiceover": "The exact narration lines spoken over this beat",
      "seconds": 8,
      "visual_prompt": "One hyper-realistic live-action cinematography shot: exact camera lens (e.g. 35mm anamorphic), camera move, lighting, atmosphere, real textures faithful to the attached images. No text or logos in frame."
    }
  ] (exactly ${sceneCount} scenes),
  "render_prompts": ["4 distinct photoreal architectural render prompts faithful to the images and brochure"],
  "plan_prompt": "Clean, crisp top-down architectural floor plan visualization faithful to the unit/project layout and brochure specs",
  "model_prompt": "Photorealistic 3D architectural maquette description of the exterior silhouette, facade materials, balconies, podium and water features"
}`

  let rawText = ''
  let usedProvider = 'swk-free-director'

  if ((chosenModel === 'gemini' || (chosenModel === 'auto' && geminiKey())) && geminiKey()) {
    try {
      const parts: any[] = [{ text: prompt }, ...imgs.map(i => ({ inlineData: { mimeType: i.mime, data: i.b64 } }))]
      const j = await gfetch(`${G}/models/gemini-2.5-flash:generateContent`, {
        method: 'POST',
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.9 } }),
      })
      rawText = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || ''
      usedProvider = 'gemini-2.5-flash'
    } catch (e) {
      if (chosenModel === 'gemini') throw e
    }
  }

  if (!rawText && (chosenModel === 'openrouter_free' || chosenModel === 'auto') && openrouterKey()) {
    try {
      rawText = await callOpenAiCompatJson(
        'https://openrouter.ai/api/v1/chat/completions',
        openrouterKey(),
        'google/gemini-2.0-flash-exp:free',
        prompt,
        { 'HTTP-Referer': 'https://swkpropertiesuae.com', 'X-Title': 'SWK Properties OS' },
      )
      usedProvider = 'openrouter-free'
    } catch { /* fallback below */ }
  }

  if (!rawText && (chosenModel === 'groq_free' || chosenModel === 'auto') && groqKey()) {
    try {
      rawText = await callOpenAiCompatJson(
        'https://api.groq.com/openai/v1/chat/completions',
        groqKey(),
        'llama-3.3-70b-versatile',
        prompt,
      )
      usedProvider = 'groq-free'
    } catch { /* fallback below */ }
  }

  if (!rawText && (chosenModel === 'pollinations_free' || chosenModel === 'auto')) {
    try {
      rawText = await callPollinationsFreeText(prompt)
      usedProvider = 'pollinations-free'
    } catch { /* fallback to instant offline luxury director */ }
  }

  let script: Row | null = null
  if (rawText) {
    const cleaned = rawText.replace(/^```json\s*|\s*```$/g, '').trim()
    const match = cleaned.match(/\{[\s\S]*\}/)
    script = safeJson(match ? match[0] : cleaned, null) as Row | null
  }
  if (!script?.scenes?.length) {
    script = buildFreeLuxuryStoryboard(eco, rec, style, sceneCount, brochure)
    usedProvider = 'swk-free-director'
  }
  script.provider = usedProvider
  if (!TRAILER_FONTS.includes(script.typography?.headline_font)) script.typography = { ...(script.typography || {}), headline_font: 'Cinzel' }
  if (!TRAILER_FONTS.includes(script.typography?.body_font)) script.typography.body_font = 'Marcellus'
  q.run(`UPDATE project_ecosystems SET script_json = ?, updated_at = ? WHERE id = ?`, JSON.stringify(script), nowIso(), eco.id)
  return script
}

// ───────────────────────── narration (Gemini TTS) ─────────────────────────
function pcmToWav(pcm: Buffer, rate = 24000): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28)
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

export async function generateNarration(eco: Row, assetId: number) {
  const script = safeJson(eco.script_json, {}) as Row
  const a = getAsset(assetId)!
  const text = String(a.prompt || script.narration || '').trim()
  if (!text) throw new Error('Write or draft the narration first.')
  const voice = String((safeJson(a.meta_json, {}) as Row).voice || 'Charon')
  const j = await gfetch(`${G}/models/gemini-2.5-flash-preview-tts:generateContent`, {
    method: 'POST',
    body: JSON.stringify({
      contents: [{ parts: [{ text: `Deliver this as an unforgettable, slow, deeply resonant Hollywood movie-trailer voice-over with dramatic gravity, deliberate breaths, and luxury cinema presence. Never rush:\n\n${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      },
    }),
  }, 180_000)
  const data = j?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData)?.inlineData?.data
  if (!data) throw new Error('No audio returned')
  const stored = await storeAsset(eco.id, `narration-${voice.toLowerCase()}.wav`, pcmToWav(Buffer.from(data, 'base64')), 'audio/wav')
  patchAsset(assetId, { stored, mime: 'audio/wav', status: 'ready', error: null, provider: `gemini-tts:${voice}` })
}

/** The company line at the foot of a poster, as saved in Settings. */
export const posterContact = () => { const c = companyDetails(); return { phone: c.phone, website: c.primaryWebsite.replace(/^www\./, '') } }

// ───────────────────────── Corporate SWK Posters & Free/Gemini Renders / Floor Plans ─────────────────────────
export async function generateCorporatePoster(eco: Row, assetId: number) {
  const a = getAsset(assetId)!
  const rec = loadSource(eco.entity, eco.record_id) || {}
  const script = safeJson(eco.script_json, {}) as Row
  const meta = safeJson(a.meta_json, {}) as Row
  const aspect: PosterAspect = ['1:1', '4:5', '9:16', '16:9'].includes(meta.aspect_ratio) ? meta.aspect_ratio : '4:5'
  const modelPref = String(meta.model || 'auto')

  const imgs = await sourceImages(eco.entity, rec, eco.id, 3)
  let heroBuf: Buffer | null = imgs[0]?.buf ?? null
  let usedProvider = 'swk-corporate-studio-free'

  // Optionally generate fresh hero photography via Gemini or Pollinations Flux Free when requested or when no source photo exists
  if (modelPref === 'gemini' && geminiKey()) {
    try {
      const j = await gfetch(`${G}/models/gemini-2.5-flash-image:generateContent`, {
        method: 'POST',
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Ultra-photorealistic luxury Dubai architectural photography (${aspect}), dramatic golden hour lighting, ultra crisp, zero text or logos: ${a.prompt || titleOf(eco.entity, rec)}` }, ...imgs.slice(0, 2).map(i => ({ inlineData: { mimeType: i.mime, data: i.b64 } }))] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
        }),
      }, 120_000)
      const part = j?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData)?.inlineData
      if (part?.data) {
        heroBuf = Buffer.from(part.data, 'base64')
        usedProvider = 'gemini+swk-corporate-poster'
      }
    } catch { /* fallback cleanly to real photo / studio backdrop */ }
  } else if (modelPref === 'pollinations_free' || (!heroBuf && modelPref === 'auto')) {
    const aiHero = await fetchPollinationsFluxImage(
      `Ultra-photorealistic luxury Dubai architecture photography of ${a.prompt || titleOf(eco.entity, rec)}, golden hour twilight, crisp glass facade, zero text, zero watermark`,
      aspect,
    )
    if (aiHero) {
      heroBuf = aiHero
      usedProvider = 'pollinations-flux-free+swk-poster'
    }
  }

  const community = String(rec._labels?.community_ref || rec.community || rec.emirate || 'Dubai').trim()
  const developer = String(rec._labels?.developer_ref || rec.developer || '').trim()
  const priceLabel = fmtAedGuide(rec.starting_price || rec.price)
  const paymentPlan = String(rec.payment_plan_summary || rec.payment_plan || '').trim()
  const handover = String(rec.handover_quarter || rec.handover || '').trim()
  const specs = [
    rec.bedrooms ? `${rec.bedrooms} BR` : rec.property_type,
    rec.area_sqft || rec.size_sqft ? `${Math.round(Number(rec.area_sqft || rec.size_sqft)).toLocaleString('en-US')} sq ft` : '',
  ].filter(Boolean).join(' · ')

  const posterPng = await drawPoster({
    title: a.title && !a.title.startsWith('Corporate Poster') ? a.title : titleOf(eco.entity, rec),
    subtitle: a.prompt && a.prompt.length > 8 && a.prompt.length < 180 ? a.prompt : String(script.logline || ''),
    community,
    developer,
    kind: eco.kind,
    priceLabel,
    paymentPlan,
    handover,
    specs,
    aspectRatio: aspect,
    heroImageBuffer: heroBuf,
  }, posterContact())

  const stored = await storeAsset(eco.id, `swk-corporate-poster-${aspect.replace(':', 'x')}.png`, posterPng, 'image/png')
  patchAsset(assetId, { stored, mime: 'image/png', status: 'ready', error: null, provider: usedProvider })
}

export async function generateImage(eco: Row, assetId: number) {
  const a = getAsset(assetId)!
  if (a.kind === 'corporate_poster') {
    await generateCorporatePoster(eco, assetId)
    return
  }
  const rec = loadSource(eco.entity, eco.record_id)!
  const imgs = await sourceImages(eco.entity, rec, eco.id, 4)
  const meta = safeJson(a.meta_json, {}) as Row
  const aspect = meta.aspect_ratio || '16:9'
  const modelPref = String(meta.model || 'auto')
  const applyBrand = meta.branded !== false

  const guard = a.kind === 'floor_plan'
    ? `Clean, publication-grade architectural floor plan (${aspect}), crisp top-down orthographic blueprint, clearly labelled rooms and flow, pure architectural aesthetic, thin precision lines. Stay faithful to any attached floor plan or unit specs; never invent rooms.`
    : `Ultra-photorealistic architectural photography (${aspect}), shot on Phase One IQ4 medium format, true-to-life materials, natural golden-hour Dubai light, reflections, and atmosphere. Stay strictly faithful to the reference images and facts. Zero text, zero watermarks.`

  let rawImg: Buffer | null = null
  let mime = 'image/png'
  let provider = 'swk-corporate-studio-free'

  // 1. Gemini Image when explicitly requested or in Auto mode with key configured
  if ((modelPref === 'gemini' || (modelPref === 'auto' && geminiKey())) && geminiKey()) {
    try {
      const j = await gfetch(`${G}/models/gemini-2.5-flash-image:generateContent`, {
        method: 'POST',
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${guard}\n\nCreative brief: ${a.prompt}\n\nProject facts:\n${facts(eco.entity, rec)}` }, ...imgs.map(i => ({ inlineData: { mimeType: i.mime, data: i.b64 } }))] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
        }),
      }, 180_000)
      const part = j?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData)?.inlineData
      if (part?.data) {
        rawImg = Buffer.from(part.data, 'base64')
        mime = part.mimeType || 'image/png'
        provider = 'gemini-image'
      }
    } catch (e) {
      if (modelPref === 'gemini') throw e
    }
  }

  // 2. Free Pollinations Flux model (Zero API key required!)
  if (!rawImg && modelPref !== 'swk_free') {
    const fluxBuf = await fetchPollinationsFluxImage(`${guard} ${a.prompt} ${titleOf(eco.entity, rec)} Dubai`, aspect)
    if (fluxBuf) {
      rawImg = fluxBuf
      mime = 'image/png'
      provider = 'pollinations-flux-free'
    }
  }

  // 3. Always-Available Zero-Cost SWK Corporate Studio Render (never fails offline!)
  if (!rawImg) {
    const safeAspect: PosterAspect = ['1:1', '4:5', '9:16', '16:9'].includes(aspect) ? (aspect as PosterAspect) : '16:9'
    const posterBuf = await drawPoster({
      title: titleOf(eco.entity, rec),
      subtitle: a.prompt || '',
      community: String(rec._labels?.community_ref || rec.community || 'Dubai'),
      developer: String(rec._labels?.developer_ref || rec.developer || ''),
      kind: a.kind === 'floor_plan' ? 'Floor plan' : eco.kind,
      priceLabel: fmtAedGuide(rec.starting_price || rec.price),
      paymentPlan: String(rec.payment_plan_summary || rec.payment_plan || '').trim(),
      handover: String(rec.handover_quarter || rec.handover || '').trim(),
      aspectRatio: safeAspect,
      heroImageBuffer: imgs[0]?.buf ?? null,
    }, posterContact())
    const stored = await storeAsset(eco.id, `${a.kind}.png`, posterBuf, 'image/png')
    patchAsset(assetId, { stored, mime: 'image/png', status: 'ready', error: null, provider: 'swk-corporate-studio-free' })
    return
  }

  // Apply pixel-perfect SWK Corporate crest & RERA ORN 51517 framing on generated renders
  const finalBuf = applyBrand ? await brandFrame(rawImg, titleOf(eco.entity, rec)) : rawImg
  const stored = await storeAsset(eco.id, `${a.kind}.png`, finalBuf, 'image/png')
  patchAsset(assetId, { stored, mime: applyBrand ? 'image/png' : mime, status: 'ready', error: null, provider: applyBrand ? `${provider}+swk-brand` : provider })
}

// ───────────────────────── trailer clips (Veo) ─────────────────────────
export async function submitClip(eco: Row, assetId: number) {
  const a = getAsset(assetId)!
  const rec = loadSource(eco.entity, eco.record_id)!
  const imgs = await sourceImages(eco.entity, rec, eco.id, 8)
  const meta = safeJson(a.meta_json, {}) as Row
  const aspectRatio = ['16:9', '9:16'].includes(meta.aspect_ratio) ? meta.aspect_ratio : '16:9'
  const instance: Row = {
    prompt: `${a.prompt}\nHyper-realistic live-action cinema footage, ARRI Alexa 65 anamorphic lens, subtle 35mm film grain, physically accurate natural motion and lighting. No on-screen text, subtitles, or watermarks.`,
  }
  const sceneIdx = Math.max(0, Number(a.scene_no || 1) - 1)
  const pick = imgs[sceneIdx % Math.max(1, imgs.length)]
  if (pick) instance.image = { bytesBase64Encoded: pick.b64, mimeType: pick.mime }
  const j = await gfetch(`${G}/models/${veoModel()}:predictLongRunning`, {
    method: 'POST',
    body: JSON.stringify({ instances: [instance], parameters: { aspectRatio } }),
  })
  if (!j?.name) throw new Error('Veo did not accept the job')
  patchAsset(assetId, { op_ref: j.name, status: 'running', error: null, provider: veoModel() })
}

/** Moves a running long-running asset forward by one poll; safe across restarts. */
export async function advanceAsset(a: Row) {
  if (a.status !== 'running' || !a.op_ref) return
  const age = Date.now() - Date.parse(a.updated_at)
  if (age < 5000) return
  q.run(`UPDATE ecosystem_assets SET updated_at = ? WHERE id = ?`, nowIso(), a.id)
  try {
    if (a.kind === 'trailer_clip') {
      const j = await gfetch(`${G}/${a.op_ref}`)
      if (!j.done) return
      if (j.error) throw new Error(j.error.message || 'Video generation failed')
      const uri = j.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri
      if (!uri) throw new Error(j.response?.generateVideoResponse?.raiMediaFilteredReasons?.[0] || 'No video returned')
      const r = await fetch(uri, { headers: { 'x-goog-api-key': geminiKey() }, signal: AbortSignal.timeout(180_000) })
      if (!r.ok) throw new Error(`Could not download the clip (${r.status})`)
      const stored = await storeAsset(a.ecosystem_id, `scene-${a.scene_no || 0}.mp4`, Buffer.from(await r.arrayBuffer()), 'video/mp4')
      patchAsset(a.id, { stored, mime: 'video/mp4', status: 'ready', error: null })
    } else if (a.kind === 'model_3d') {
      const r = await fetch(`https://api.meshy.ai/openapi/v1/image-to-3d/${a.op_ref}`, {
        headers: { authorization: `Bearer ${meshyKey()}` },
        signal: AbortSignal.timeout(30_000),
      })
      const j: any = await r.json()
      if (j.status === 'FAILED' || j.status === 'CANCELED') throw new Error(j.task_error?.message || '3D generation failed')
      if (j.status !== 'SUCCEEDED') {
        patchAsset(a.id, { meta_json: { ...(safeJson(a.meta_json, {}) as Row), progress: j.progress ?? 0 } })
        return
      }
      const glb = j.model_urls?.glb
      if (!glb) throw new Error('No GLB returned')
      const f = await fetch(glb, { signal: AbortSignal.timeout(180_000) })
      const stored = await storeAsset(a.ecosystem_id, 'model-ai.glb', Buffer.from(await f.arrayBuffer()), 'model/gltf-binary')
      patchAsset(a.id, { stored, mime: 'model/gltf-binary', status: 'ready', error: null })
    }
  } catch (e: any) {
    patchAsset(a.id, { status: 'failed', error: String(e?.message || e).slice(0, 400) })
  }
}

// ───────────────────────── 3D models (AI Meshy + Instant Procedural PBR GLB) ─────────────────────────
export async function submitModel3d(eco: Row, assetId: number) {
  if (!meshyKey()) throw new Error('Meshy API key is not configured yet. Add MESHY_API_KEY in AI Providers, use Instant Architectural 3D, or upload a .glb file.')
  const rec = loadSource(eco.entity, eco.record_id)!
  const [img] = await sourceImages(eco.entity, rec, eco.id, 1)
  if (!img) throw new Error('Upload at least one project image first.')
  const r = await fetch('https://api.meshy.ai/openapi/v1/image-to-3d', {
    method: 'POST',
    signal: AbortSignal.timeout(60_000),
    headers: { authorization: `Bearer ${meshyKey()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ image_url: `data:${img.mime};base64,${img.b64}`, enable_pbr: true, should_texture: true }),
  })
  const j: any = await r.json()
  if (!r.ok || !j.result) throw new Error(String(j?.message || 'The 3D provider rejected the job'))
  patchAsset(assetId, { op_ref: j.result, status: 'running', error: null, provider: 'meshy-ai' })
}

export async function generateProceduralModel3d(eco: Row, assetId: number) {
  const rec = loadSource(eco.entity, eco.record_id) || {}
  const glb = buildArchitecturalGlb({
    title: eco.title,
    propertyType: rec.property_type || eco.kind,
    bedrooms: Number(rec.bedrooms || 3),
    seed: eco.record_id,
  })
  const stored = await storeAsset(eco.id, 'architectural-model.glb', glb, 'model/gltf-binary')
  patchAsset(assetId, { stored, mime: 'model/gltf-binary', status: 'ready', error: null, provider: 'swk-3d-engine' })
}

// ───────────────────────── World-Class Luxury Editorial PDF Pack ─────────────────────────
export async function buildPdfPack(eco: Row, assetId: number) {
  const rec = loadSource(eco.entity, eco.record_id)!
  const script = safeJson(eco.script_json, {}) as Row
  const brief = safeJson(eco.brief_json, {}) as Row
  const co = publicSettings()
  const pdf = await PDFDocument.create({ updateMetadata: false })
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold)
  const serifItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic)
  const sans = await pdf.embedFont(StandardFonts.Helvetica)
  const sansBold = await pdf.embedFont(StandardFonts.HelveticaBold)

  const W = 842, H = 595
  const OBSIDIAN = rgb(0.03, 0.05, 0.09)
  const NAVY = rgb(0.05, 0.11, 0.2)
  const GOLD = rgb(0.84, 0.71, 0.42)
  const GOLD_DIM = rgb(0.55, 0.46, 0.28)
  const IVORY = rgb(0.97, 0.96, 0.93)
  const INK = rgb(0.12, 0.14, 0.18)
  const MUTED = rgb(0.45, 0.48, 0.54)
  const WHITE = rgb(1, 1, 1)

  const ascii = (s: unknown) => String(s ?? '').replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim()
  const wrap = (s: string, maxChars: number) => {
    const words = ascii(s).split(' ').filter(Boolean)
    const lines: string[] = []
    let cur = ''
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > maxChars) {
        if (cur) lines.push(cur)
        cur = w
      } else {
        cur = (cur + ' ' + w).trim()
      }
    }
    if (cur) lines.push(cur)
    return lines
  }
  const drawFooter = (page: any, pageNum: number, dark = false) => {
    const c = dark ? GOLD_DIM : MUTED
    page.drawLine({ start: { x: 44, y: 34 }, end: { x: W - 44, y: 34 }, thickness: 0.5, color: dark ? GOLD_DIM : rgb(0.85, 0.82, 0.75) })
    page.drawText(ascii(`${co.company_name || 'SWK PROPERTIES LLC'}  |  DUBAI, UAE  |  ORN ${SWK_RERA_ORN}`).toUpperCase(), { x: 44, y: 18, size: 7.5, font: sans, color: c })
    page.drawText(`${String(pageNum).padStart(2, '0')}`, { x: W - 56, y: 18, size: 8, font: sansBold, color: c })
  }

  let pageNo = 1

  // ── Page 1: Editorial Luxury Cover ──
  const cover = pdf.addPage([W, H])
  cover.drawRectangle({ x: 0, y: 0, width: W, height: H, color: OBSIDIAN })
  cover.drawRectangle({ x: 24, y: 24, width: W - 48, height: H - 48, borderColor: GOLD_DIM, borderWidth: 0.8 })
  cover.drawText(ascii(`${co.company_name || 'SWK PROPERTIES DUBAI'}  ·  PRIVATE DOSSIER`).toUpperCase(), { x: 56, y: H - 72, size: 9, font: sansBold, color: GOLD })
  cover.drawText(ascii(eco.kind).toUpperCase(), { x: W - 150, y: H - 72, size: 9, font: sansBold, color: GOLD })
  cover.drawLine({ start: { x: 56, y: H - 84 }, end: { x: W - 56, y: H - 84 }, thickness: 0.6, color: GOLD_DIM })

  const titleLines = wrap(eco.title, 28).slice(0, 3)
  let ty = H - 190
  for (const tl of titleLines) {
    cover.drawText(tl, { x: 56, y: ty, size: 42, font: serifBold, color: WHITE })
    ty -= 48
  }
  const loglineLines = wrap(script.logline || `${eco.kind} Architectural Showcase · Curated by SWK Properties`, 74).slice(0, 3)
  ty -= 8
  for (const ll of loglineLines) {
    cover.drawText(ll, { x: 56, y: ty, size: 14, font: serifItalic, color: GOLD })
    ty -= 20
  }

  // Highlight bar at bottom of cover
  const highlights = [
    rec.emirate ? ['LOCATION', `${rec._labels?.community_ref || ''} ${rec.emirate}`.trim()] : null,
    rec.handover_quarter ? ['HANDOVER', rec.handover_quarter] : null,
    rec.payment_plan_summary || rec.payment_plan ? ['PAYMENT PLAN', rec.payment_plan_summary || rec.payment_plan] : null,
    rec.starting_price || rec.price ? ['STARTING FROM', `AED ${Number(rec.starting_price || rec.price).toLocaleString('en-US')}`] : null,
  ].filter(Boolean) as [string, string][]
  if (highlights.length) {
    cover.drawRectangle({ x: 56, y: 74, width: W - 112, height: 64, color: NAVY, borderColor: GOLD_DIM, borderWidth: 0.6 })
    const colW = (W - 144) / highlights.length
    highlights.forEach(([k, v], i) => {
      const x = 72 + i * colW
      cover.drawText(ascii(k), { x, y: 118, size: 7.5, font: sansBold, color: GOLD })
      cover.drawText(ascii(v).slice(0, 26), { x, y: 96, size: 12, font: serifBold, color: WHITE })
    })
  }
  drawFooter(cover, pageNo++, true)

  // ── Page 2: Executive Dossier & Story ──
  const dossier = pdf.addPage([W, H])
  dossier.drawRectangle({ x: 0, y: 0, width: W, height: H, color: IVORY })
  dossier.drawText('EXECUTIVE DOSSIER', { x: 48, y: H - 62, size: 9, font: sansBold, color: GOLD_DIM })
  dossier.drawText(ascii(eco.title).slice(0, 48), { x: 48, y: H - 90, size: 24, font: serifBold, color: NAVY })
  dossier.drawLine({ start: { x: 48, y: H - 102 }, end: { x: W - 48, y: H - 102 }, thickness: 0.8, color: GOLD })

  // Left column: Verified Facts
  let ly = H - 130
  dossier.drawText('PROJECT SPECIFICATIONS', { x: 48, y: ly, size: 9, font: sansBold, color: NAVY })
  ly -= 18
  for (const line of facts(eco.entity, rec).split('\n').slice(0, 18)) {
    for (const l of wrap(line, 56).slice(0, 3)) {
      if (ly < 64) break
      dossier.drawText(l, { x: 48, y: ly, size: 9.5, font: sans, color: INK })
      ly -= 13.5
    }
  }

  // Right column: Narration / Brochure Highlights / Notes
  let ry = H - 130
  const rx = 440
  if (script.narration) {
    dossier.drawText('CINEMA NARRATION', { x: rx, y: ry, size: 9, font: sansBold, color: NAVY })
    ry -= 18
    for (const l of wrap(script.narration, 56).slice(0, 12)) {
      if (ry < 64) break
      dossier.drawText(l, { x: rx, y: ry, size: 10, font: serifItalic, color: INK })
      ry -= 14
    }
    ry -= 14
  }
  const bh: string[] = Array.isArray(script.brochure_highlights) ? script.brochure_highlights : []
  if (bh.length && ry > 110) {
    dossier.drawText('KEY HIGHLIGHTS', { x: rx, y: ry, size: 9, font: sansBold, color: NAVY })
    ry -= 18
    for (const item of bh.slice(0, 6)) {
      for (const l of wrap(`• ${item}`, 54).slice(0, 2)) {
        if (ry < 64) break
        dossier.drawText(l, { x: rx, y: ry, size: 9.5, font: sans, color: INK })
        ry -= 13.5
      }
    }
    ry -= 10
  }
  if (brief.notes && ry > 90) {
    dossier.drawText('PRIVATE NOTES', { x: rx, y: ry, size: 9, font: sansBold, color: NAVY })
    ry -= 16
    for (const l of wrap(brief.notes, 54).slice(0, 4)) {
      if (ry < 64) break
      dossier.drawText(l, { x: rx, y: ry, size: 9.5, font: sans, color: MUTED })
      ry -= 13
    }
  }
  drawFooter(dossier, pageNo++, false)

  // ── Visual Gallery Pages (All generated renders, floor plans + source photos) ──
  const galleryImgs: { title: string; label: string; buf: Buffer; mime: string }[] = []
  for (const a of assetsOf(eco.id).filter(x => x.status === 'ready' && (x.kind === 'render' || x.kind === 'floor_plan') && x.stored)) {
    try {
      galleryImgs.push({
        title: a.title || (a.kind === 'floor_plan' ? 'Architectural Floor Plan' : 'Photoreal Visualization'),
        label: a.kind === 'floor_plan' ? 'Floor plan' : 'PHOTOREAL VISUALIZATION',
        buf: await readStored(a.stored),
        mime: String(a.mime || 'image/png'),
      })
    } catch { /* skip */ }
  }
  const srcImgs = await sourceImages(eco.entity, rec, eco.id, 6)
  for (const s of srcImgs) {
    if (s.mime === 'image/png' || s.mime === 'image/jpeg') {
      galleryImgs.push({ title: s.title || eco.title, label: 'PROJECT GALLERY', buf: s.buf, mime: s.mime })
    }
  }

  for (const g of galleryImgs) {
    try {
      const img = /png/.test(g.mime) ? await pdf.embedPng(g.buf) : await pdf.embedJpg(g.buf)
      const p = pdf.addPage([W, H])
      p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: OBSIDIAN })
      p.drawText(ascii(g.label), { x: 44, y: H - 36, size: 8, font: sansBold, color: GOLD })
      p.drawText(ascii(g.title).slice(0, 72), { x: 44, y: H - 56, size: 16, font: serifBold, color: WHITE })
      const maxW = W - 88, maxH = H - 120
      const scale = Math.min(maxW / img.width, maxH / img.height)
      const iw = img.width * scale, ih = img.height * scale
      const ix = (W - iw) / 2, iy = 48 + (maxH - ih) / 2
      p.drawRectangle({ x: ix - 2, y: iy - 2, width: iw + 4, height: ih + 4, borderColor: GOLD_DIM, borderWidth: 0.7 })
      p.drawImage(img, { x: ix, y: iy, width: iw, height: ih })
      drawFooter(p, pageNo++, true)
    } catch { /* skip incompatible format (e.g. webp) */ }
  }

  // ── Closing Page: SWK Properties Dubai Advisory ──
  const end = pdf.addPage([W, H])
  end.drawRectangle({ x: 0, y: 0, width: W, height: H, color: OBSIDIAN })
  end.drawRectangle({ x: 24, y: 24, width: W - 48, height: H - 48, borderColor: GOLD_DIM, borderWidth: 0.8 })
  end.drawText('PRIVATE ADVISORY & RESERVATIONS', { x: 56, y: H - 180, size: 10, font: sansBold, color: GOLD })
  end.drawText(ascii(co.company_name || 'SWK Properties LLC'), { x: 56, y: H - 226, size: 36, font: serifBold, color: WHITE })
  const contactLines = [
    co.company_address || SWK_COMPANY_ADDRESS,
    `Tel: ${co.company_phone || SWK_COMPANY_PHONE}   ·   Email: ${co.company_email || SWK_COMPANY_EMAIL}`,
    `RERA ORN: ${SWK_RERA_ORN}   ·   DET Trade Licence: ${co.company_trade_license || SWK_TRADE_LICENSE}`,
  ]
  let cy = H - 270
  for (const cl of contactLines) {
    end.drawText(ascii(cl), { x: 56, y: cy, size: 11, font: sans, color: rgb(0.82, 0.84, 0.88) })
    cy -= 20
  }
  drawFooter(end, pageNo++, true)

  const stored = await storeAsset(eco.id, `${eco.title.slice(0, 40)}-dossier.pdf`, Buffer.from(await pdf.save()), 'application/pdf')
  patchAsset(assetId, { stored, mime: 'application/pdf', status: 'ready', error: null, provider: 'swk-editorial-pdf' })
}

export const newShareToken = () => crypto.randomBytes(18).toString('base64url')

/** Fire-and-forget wrapper that records any failure on the asset instead of crashing the process. */
export function runAsset(assetId: number, fn: () => Promise<void>) {
  patchAsset(assetId, { status: 'running', error: null })
  void fn().catch(e => patchAsset(assetId, { status: 'failed', error: String(e?.message || e).slice(0, 400) }))
}

// ───────────────────────── entity hooks ─────────────────────────
/** Called after every project/unit save: creates the ecosystem immediately and drafts the storyboard once details + images exist. */
export function onInventorySaved(entity: string, rec: Row, userId?: number | null) {
  if (!rec?.id) return
  const eco = ensureEcosystem(entity, Number(rec.id), userId)
  if (!eco) return
  // Keep title & kind synced when record is updated
  const src = loadSource(entity, Number(rec.id))
  if (src) {
    const t = titleOf(entity, src), k = kindOf(entity, src)
    if (t !== eco.title || k !== eco.kind) {
      q.run(`UPDATE project_ecosystems SET title = ?, kind = ?, updated_at = ? WHERE id = ?`, t, k, nowIso(), eco.id)
    }
  }
  if (!geminiKey() || !src) return
  const curScript = safeJson(eco.script_json, {}) as Row
  if (curScript?.scenes?.length) return
  if (!readiness(entity, src, eco.id).ready) return
  const tag = `eco-drafting-${eco.id}`
  if ((globalThis as any)[tag]) return
  ;(globalThis as any)[tag] = true
  void draftScript(eco).catch(() => {}).finally(() => { delete (globalThis as any)[tag] })
}
