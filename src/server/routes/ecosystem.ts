/**
 * Project Ecosystem API — no-limits studio endpoints for Owner (Shabib), Admin, and assigned staff.
 * Only Owner/Admin can manage provider keys, create ecosystems manually, and assign/remove staff.
 * The only unauthenticated endpoint is the revocable PDF share link under /api/public/ecosystem/:token.
 */
import type { FastifyInstance } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { q } from '../db'
import { audit, getDef } from '../engine'
import { hmacWithAppSecret, setSettings } from '../settings'
import { bad, forbidden, notFound, nowIso, safeJson } from '../util'
import { idOf, body, safePublicBaseUrl } from './helpers'
import {
  ECO_ENTITIES,
  NARRATION_VOICES,
  TRAILER_FONTS,
  TRAILER_STYLES,
  advanceAsset,
  assetsOf,
  buildPdfPack,
  canOpenEco,
  deleteAsset,
  draftScript,
  ensureEcosystem,
  generateImage,
  generateNarration,
  generateProceduralModel3d,
  getAsset,
  getEco,
  getEcoFor,
  isEcoManager,
  loadSource,
  localPath,
  newAsset,
  newShareToken,
  patchAsset,
  providerStatus,
  readiness,
  runAsset,
  sourceMediaSummary,
  storeBuffer,
  submitClip,
  submitModel3d,
  testGeminiProvider,
} from '../domain/ecosystem'
import { openStored } from '../integrations/storage'
import { offPlanPage, offPlanShare } from '../domain/launch-pages'
import { listTrending, SHARE_POSTERS, startTrendingBuild, trendingEco, trendingFile, trendingRun } from '../domain/trending'
import { TRENDING, TRENDING_TO, trendingTitle } from '../../shared/uae-catalog/trending'
import { clientContact } from '../../shared/client-contact'
import { same } from './integrations'

const UPLOAD_EXTS: Record<string, { kind: string; mime: string }> = {
  jpg: { kind: 'upload', mime: 'image/jpeg' },
  jpeg: { kind: 'upload', mime: 'image/jpeg' },
  png: { kind: 'upload', mime: 'image/png' },
  webp: { kind: 'upload', mime: 'image/webp' },
  gif: { kind: 'upload', mime: 'image/gif' },
  avif: { kind: 'upload', mime: 'image/avif' },
  mp4: { kind: 'upload', mime: 'video/mp4' },
  webm: { kind: 'upload', mime: 'video/webm' },
  mov: { kind: 'upload', mime: 'video/quicktime' },
  m4v: { kind: 'upload', mime: 'video/mp4' },
  wav: { kind: 'soundtrack', mime: 'audio/wav' },
  mp3: { kind: 'soundtrack', mime: 'audio/mpeg' },
  m4a: { kind: 'soundtrack', mime: 'audio/mp4' },
  ogg: { kind: 'soundtrack', mime: 'audio/ogg' },
  aac: { kind: 'soundtrack', mime: 'audio/aac' },
  glb: { kind: 'model_3d', mime: 'model/gltf-binary' },
  gltf: { kind: 'model_3d', mime: 'model/gltf+json' },
  usdz: { kind: 'model_3d', mime: 'model/vnd.usdz+zip' },
  pdf: { kind: 'upload', mime: 'application/pdf' },
  ppt: { kind: 'upload', mime: 'application/vnd.ms-powerpoint' },
  pptx: { kind: 'upload', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  docx: { kind: 'upload', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  txt: { kind: 'upload', mime: 'text/plain' },
  csv: { kind: 'upload', mime: 'text/csv' },
}

const shape = (a: Record<string, any>) => {
  const meta = safeJson(a.meta_json, {}) as Record<string, any>
  return {
    id: a.id,
    kind: a.kind,
    title: a.title,
    scene_no: a.scene_no,
    status: a.status,
    prompt: a.prompt,
    mime: a.mime,
    provider: a.provider,
    error: a.error,
    external_url: a.external_url,
    url: a.stored ? `/api/ecosystem/assets/${a.id}/file` : null,
    shared: !!meta.share_token,
    share_token: meta.share_token ?? null,
    progress: meta.progress ?? null,
    voice: meta.voice ?? null,
    aspect_ratio: meta.aspect_ratio ?? null,
    caption: meta.caption ?? null,
    updated_at: a.updated_at,
  }
}

export default async function (app: FastifyInstance) {
  const staff = (req: any) => { if (!req.user || req.user.party_id) throw forbidden('Staff only') }
  const loadEco = (req: any, id: number) => {
    staff(req)
    const eco = getEco(id)
    if (!eco || !canOpenEco(req.user, eco)) throw forbidden('You do not have access to this ecosystem')
    return eco
  }
  const loadAssetFor = (req: any) => {
    const a = getAsset(idOf(req.params.aid))
    if (!a) throw bad('Asset not found')
    return { a, eco: loadEco(req, a.ecosystem_id) }
  }

  // ── Provider configuration (Owner / Admin only)
  app.put('/api/ecosystem/providers', async (req) => {
    if (!isEcoManager(req.user)) throw forbidden('Only the Owner or Admin can configure AI studio providers')
    const b = z.object({
      gemini_api_key: z.string().max(400).optional(),
      openrouter_api_key: z.string().max(400).optional(),
      groq_api_key: z.string().max(400).optional(),
      veo_model: z.string().max(120).optional(),
      meshy_api_key: z.string().max(400).optional(),
    }).parse(body(req))
    const patch: Record<string, any> = {}
    if (b.gemini_api_key !== undefined && b.gemini_api_key !== '********') patch.gemini_api_key = b.gemini_api_key.trim()
    if (b.openrouter_api_key !== undefined && b.openrouter_api_key !== '********') patch.openrouter_api_key = b.openrouter_api_key.trim()
    if (b.groq_api_key !== undefined && b.groq_api_key !== '********') patch.groq_api_key = b.groq_api_key.trim()
    if (b.meshy_api_key !== undefined && b.meshy_api_key !== '********') patch.meshy_api_key = b.meshy_api_key.trim()
    if (b.veo_model !== undefined && b.veo_model.trim()) patch.veo_model = b.veo_model.trim()
    if (Object.keys(patch).length) setSettings(patch)
    return { ok: true, providers: providerStatus(true) }
  })

  app.post('/api/ecosystem/providers/test', async (req) => {
    if (!isEcoManager(req.user)) throw forbidden('Only the Owner or Admin can test providers')
    const b = z.object({ gemini_api_key: z.string().max(400).optional() }).parse(body(req))
    const override = b.gemini_api_key && b.gemini_api_key !== '********' ? b.gemini_api_key.trim() : undefined
    return testGeminiProvider(override)
  })

  // ── List ecosystems accessible to current user
  app.get('/api/ecosystem', async (req) => {
    staff(req)
    const rows = q.all(`SELECT * FROM project_ecosystems WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 500`) as Record<string, any>[]
    return {
      providers: providerStatus(isEcoManager(req.user)),
      manager: isEcoManager(req.user),
      items: rows.filter(e => canOpenEco(req.user, e)).map(e => {
        const as = assetsOf(e.id)
        const script = safeJson(e.script_json, {}) as any
        const rec = loadSource(e.entity, e.record_id)
        const media = rec ? sourceMediaSummary(e.entity, rec) : []
        const cover = media.find(m => m.kind === 'photo' && m.is_cover)?.url || media.find(m => m.kind === 'photo')?.url || null
        return {
          id: e.id,
          entity: e.entity,
          record_id: e.record_id,
          title: e.title,
          kind: e.kind,
          cover,
          logline: script.logline || null,
          has_script: !!script.scenes?.length,
          has_trailer: as.some(a => a.kind === 'trailer_clip' && a.status === 'ready'),
          has_3d: as.some(a => a.kind === 'model_3d' && a.status === 'ready'),
          has_pdf: as.some(a => a.kind === 'pdf_pack' && a.status === 'ready'),
          assets: as.length,
          ready_assets: as.filter(a => a.status === 'ready').length,
          assignees: safeJson(e.assignees_json, []),
          updated_at: e.updated_at,
        }
      }),
    }
  })

  // ── Trending off-plan list: everyone on the team sees it, the Owner and Admin make the presentations
  app.get('/api/ecosystem/trending', async (req) => {
    staff(req)
    return { data_to: TRENDING_TO, manager: isEcoManager(req.user), run: trendingRun(), items: listTrending().map(({ eco, ...i }) => {
      const mine = i.ready && eco ? getEco(eco) : null
      return { ...i, can_open: Boolean(mine && canOpenEco(req.user, mine)) }
    }) }
  })

  /** Everybody on the team may share a project with a client. Their own name is on it; the number is always the company's. */
  const packSign = (n: number, uid: number) => hmacWithAppSecret(`pack:${TRENDING[n]?.slug}:${uid}`).slice(0, 20)
  const shared = (slug: unknown) => { const hit = trendingEco(String(slug)); if (!hit) throw notFound('This project is not in Projects'); return hit }
  app.get('/api/ecosystem/trending/:slug/share', async (req) => {
    staff(req)
    const { p, eco } = shared((req.params as any).slug), sent = offPlanShare('properties', [Number(eco.record_id)], req.user!.name)
    if (!sent) throw notFound('This project is not off-plan any more')
    return { title: trendingTitle(p), contact: clientContact(req.user!.name), link: sent.url, message: sent.message }
  })
  app.get('/api/ecosystem/trending/:slug/files/:file', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req, reply) => {
    staff(req)
    const { slug, file } = req.params as any, { p, eco } = shared(slug)
    if (file !== 'pack' && !Object.hasOwn(SHARE_POSTERS, file)) throw notFound('File not found')
    const buf = await trendingFile(eco, file, clientContact(req.user!.name).name), ext = file === 'pack' ? 'pdf' : 'jpg'
    return reply.type(ext === 'pdf' ? 'application/pdf' : 'image/jpeg').header('cache-control', 'private, no-store')
      .header('content-disposition', `attachment; filename="${p.slug}-${file}.${ext}"`).send(buf)
  })
  /** Links that were sent before 31/12/2026: the PDF pack, in the name of the person who sent it. New messages link to projects.swk.properties. */
  app.get('/pack/:token', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req, reply) => {
    const m = /^(\d{1,4})-(\d{1,9})-([0-9a-f]{20})$/.exec(String((req.params as any).token)), n = Number(m?.[1]), uid = Number(m?.[2])
    if (!m || !TRENDING[n] || !same(packSign(n, uid), m[3]!)) throw notFound('This link is not valid')
    const { p, eco } = shared(TRENDING[n]!.slug)
    // someone who left is not named any more: the link goes on with the Owner's name
    const name = q.val<string>(`SELECT name FROM users WHERE id = ? AND active = 1 AND deleted_at IS NULL AND party_id IS NULL`, uid)
    return reply.type('application/pdf').header('x-robots-tag', 'noindex').header('cache-control', 'private, max-age=300')
      .header('content-disposition', `inline; filename="${p.slug}.pdf"`).send(await trendingFile(eco, 'pack', clientContact(name).name))
  })
  app.post('/api/ecosystem/trending/build', async (req) => {
    if (!isEcoManager(req.user)) throw forbidden('Only the Owner or Admin can make the presentations')
    const b = z.object({ slugs: z.array(z.string().max(200)).max(500).optional(), again: z.boolean().optional() }).parse(body(req) ?? {})
    return startTrendingBuild(b.slugs, Boolean(b.again), req.user!.id)
  })

  /** Opens (creating if needed) the ecosystem for a project or unit; used by the "Ecosystem" button on records. */
  app.get('/api/ecosystem/for/:entity/:id', async (req) => {
    staff(req)
    const { entity, id } = req.params as any
    if (!ECO_ENTITIES.has(entity)) throw bad('Ecosystems exist for projects and units only')
    let eco = getEcoFor(entity, idOf(id))
    if (!eco) {
      if (!isEcoManager(req.user)) throw forbidden('Only the Owner or Admin can create an ecosystem')
      eco = ensureEcosystem(entity, idOf(id), req.user!.id)
    }
    if (!eco) throw bad('Record not found')
    if (!canOpenEco(req.user, eco)) throw forbidden('You do not have access to this ecosystem')
    return { id: eco.id }
  })

  app.get('/api/ecosystem/staff', async (req) => {
    if (!isEcoManager(req.user)) throw forbidden('Only the Owner or Admin can assign people')
    return q.all(`SELECT id, name, email FROM users WHERE active = 1 AND deleted_at IS NULL AND party_id IS NULL ORDER BY name`)
  })

  app.get('/api/ecosystem/:id', async (req) => {
    const eco = loadEco(req, idOf((req.params as any).id))
    let assets = assetsOf(eco.id)
    await Promise.all(assets.filter(a => a.status === 'running').map(a => advanceAsset(a)))
    assets = assetsOf(eco.id)
    const rec = loadSource(eco.entity, eco.record_id)
    const ids = safeJson(eco.assignees_json, []) as number[]
    return {
      id: eco.id,
      entity: eco.entity,
      record_id: eco.record_id,
      title: eco.title,
      kind: eco.kind,
      manager: isEcoManager(req.user),
      project_page: offPlanPage(eco.entity, Number(eco.record_id), req.user?.name),
      brief: safeJson(eco.brief_json, {}),
      script: safeJson(eco.script_json, {}),
      providers: providerStatus(isEcoManager(req.user)),
      catalog: { fonts: TRAILER_FONTS, voices: NARRATION_VOICES, styles: TRAILER_STYLES },
      readiness: rec ? readiness(eco.entity, rec, eco.id) : { ready: false, checks: [], photos: 0, hasDoc: false },
      source_media: rec ? sourceMediaSummary(eco.entity, rec) : [],
      assignees: ids.length ? q.all(`SELECT id, name, email FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids) : [],
      assets: assets.map(shape),
    }
  })

  app.patch('/api/ecosystem/:id', async (req) => {
    const eco = loadEco(req, idOf((req.params as any).id))
    const b = z.object({
      title: z.string().max(200).optional(),
      brief: z.record(z.string(), z.any()).optional(),
      script: z.record(z.string(), z.any()).optional(),
    }).parse(body(req))
    q.run(
      `UPDATE project_ecosystems SET title = ?, brief_json = ?, script_json = ?, updated_at = ? WHERE id = ?`,
      b.title ?? eco.title,
      b.brief ? JSON.stringify(b.brief) : eco.brief_json,
      b.script ? JSON.stringify(b.script) : eco.script_json,
      nowIso(),
      eco.id,
    )
    return { ok: true }
  })

  app.put('/api/ecosystem/:id/assignees', async (req) => {
    if (!isEcoManager(req.user)) throw forbidden('Only the Owner or Admin can assign people')
    const eco = loadEco(req, idOf((req.params as any).id))
    const b = z.object({ user_ids: z.array(z.number().int().positive()).max(200) }).parse(body(req))
    const valid = b.user_ids.length
      ? (q.all(`SELECT id FROM users WHERE active = 1 AND deleted_at IS NULL AND party_id IS NULL AND id IN (${b.user_ids.map(() => '?').join(',')})`, ...b.user_ids) as any[]).map(r => r.id)
      : []
    q.run(`UPDATE project_ecosystems SET assignees_json = ?, updated_at = ? WHERE id = ?`, JSON.stringify(valid), nowIso(), eco.id)
    audit(req.ctx, getDef(eco.entity), eco.record_id, 'ecosystem-assigned', { assignees: [eco.assignees_json, JSON.stringify(valid)] }, eco.title)
    return { ok: true, assignees: valid }
  })

  app.post('/api/ecosystem/:id/script', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const eco = loadEco(req, idOf((req.params as any).id))
    const b = z.object({
      instructions: z.string().max(4000).optional(),
      style: z.string().max(100).optional(),
      sceneCount: z.number().int().min(3).max(12).optional(),
      voice: z.string().max(40).optional(),
      model: z.string().max(60).optional(),
    }).parse(body(req))
    try {
      return { script: await draftScript(eco, b) }
    } catch (e: any) {
      throw bad(String(e?.message || e))
    }
  })

  /** Starts any generation step (or the full ecosystem suite). Unlimited custom posters, renders, plans, scenes, 3D & PDF packs. */
  app.post('/api/ecosystem/:id/generate', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req) => {
    const eco = loadEco(req, idOf((req.params as any).id))
    const b = z.object({
      what: z.enum(['trailer', 'narration', 'render', 'floor_plan', 'corporate_poster', 'model_3d', 'model_3d_procedural', 'pdf_pack', 'full_suite']),
      prompt: z.string().max(4000).optional(),
      title: z.string().max(200).optional(),
      scene: z.number().int().optional(),
      voice: z.string().max(40).optional(),
      model: z.string().max(60).optional(),
      branded: z.boolean().optional(),
      aspectRatio: z.enum(['16:9', '9:16', '1:1', '4:5']).optional(),
    }).parse(body(req))
    const script = safeJson(eco.script_json, {}) as any
    const uid = req.user!.id
    const prov = providerStatus(true)
    const started: number[] = []
    const aspect = b.aspectRatio || (b.what === 'corporate_poster' ? '4:5' : '16:9')
    const voice = b.voice || 'Charon'
    const modelPref = b.model || 'auto'

    const queueTrailer = () => {
      const scenes: any[] = script.scenes || []
      if (!scenes.length) throw bad('Draft or add scenes in the Storyboard first.')
      for (const s of scenes) {
        if (b.scene && Number(s.n) !== b.scene) continue
        const existing = assetsOf(eco.id).find(a => a.kind === 'trailer_clip' && a.scene_no === Number(s.n) && a.status !== 'failed')
        if (existing && !b.scene) continue
        const id = newAsset(eco.id, {
          kind: 'trailer_clip',
          title: `Scene ${s.n}: ${s.title}`,
          scene_no: Number(s.n),
          prompt: String(b.prompt || s.visual_prompt || ''),
          status: 'queued',
          meta: { caption: s.caption, voiceover: s.voiceover, aspect_ratio: aspect === '4:5' ? '9:16' : aspect },
        }, uid)
        started.push(id)
        runAsset(id, () => submitClip(eco, id))
      }
    }

    const queueNarration = () => {
      const id = newAsset(eco.id, {
        kind: 'narration',
        title: b.title || `Trailer Narration (${voice})`,
        prompt: b.prompt || script.narration || '',
        status: 'queued',
        meta: { voice },
      }, uid)
      started.push(id)
      runAsset(id, () => generateNarration(eco, id))
    }

    const queuePoster = () => {
      const id = newAsset(eco.id, {
        kind: 'corporate_poster',
        title: b.title || `Corporate Poster (${aspect})`,
        prompt: b.prompt || script.logline || `${eco.title} — Exclusive Dubai Advisory`,
        status: 'queued',
        meta: { aspect_ratio: aspect, model: modelPref, branded: true },
      }, uid)
      started.push(id)
      runAsset(id, () => generateImage(eco, id))
    }

    const queueRenders = () => {
      const prompts: string[] = b.prompt
        ? [b.prompt]
        : (script.render_prompts || ['Hero exterior architecture at Dubai golden hour', 'Signature penthouse living room overlooking skyline', 'Resort infinity pool and private terrace at dusk'])
      for (let i = 0; i < prompts.length; i++) {
        const p = prompts[i]!
        const id = newAsset(eco.id, {
          kind: 'render',
          title: b.title || (prompts.length === 1 ? 'Corporate Architectural Render' : `Photoreal Render ${i + 1}`),
          prompt: p,
          status: 'queued',
          meta: { aspect_ratio: aspect, model: modelPref, branded: b.branded !== false },
        }, uid)
        started.push(id)
        runAsset(id, () => generateImage(eco, id))
      }
    }

    const queuePlan = () => {
      const id = newAsset(eco.id, {
        kind: 'floor_plan',
        title: b.title || 'Architectural Floor Plan',
        prompt: b.prompt || script.plan_prompt || 'Clean architectural floor plan',
        status: 'queued',
        meta: { aspect_ratio: aspect, model: modelPref, branded: b.branded !== false },
      }, uid)
      started.push(id)
      runAsset(id, () => generateImage(eco, id))
    }

    const queueProcedural3d = () => {
      const id = newAsset(eco.id, {
        kind: 'model_3d',
        title: b.title || 'Architectural 3D Massing (.glb)',
        prompt: b.prompt || script.model_prompt || 'Procedural architectural massing',
        status: 'queued',
      }, uid)
      started.push(id)
      runAsset(id, () => generateProceduralModel3d(eco, id))
    }

    const queuePdf = () => {
      const id = newAsset(eco.id, { kind: 'pdf_pack', title: b.title || `${eco.title} — Luxury Dossier (PDF)`, status: 'queued' }, uid)
      started.push(id)
      runAsset(id, () => buildPdfPack(eco, id))
    }

    if (b.what === 'trailer') {
      if (!prov.gemini) throw bad('Veo video clips require a Gemini API key (free Storyboard, Corporate Posters, Flux Renders, 3D PBR & PDF Packs work with zero API key).')
      queueTrailer()
    } else if (b.what === 'narration') {
      if (!prov.gemini) throw bad('Gemini TTS voice-over requires a Gemini API key (you can also upload an audio track in Vault).')
      queueNarration()
    } else if (b.what === 'corporate_poster') {
      queuePoster()
    } else if (b.what === 'render') {
      queueRenders()
    } else if (b.what === 'floor_plan') {
      queuePlan()
    } else if (b.what === 'model_3d') {
      const id = newAsset(eco.id, { kind: 'model_3d', title: b.title || 'AI Photoreal 3D Model (.glb)', prompt: b.prompt || script.model_prompt || '', status: 'queued' }, uid)
      started.push(id)
      runAsset(id, () => submitModel3d(eco, id))
    } else if (b.what === 'model_3d_procedural') {
      queueProcedural3d()
    } else if (b.what === 'pdf_pack') {
      queuePdf()
    } else if (b.what === 'full_suite') {
      // One-click complete ecosystem production (works 100% free even without Gemini!)
      queuePoster()
      queueProcedural3d()
      queueRenders()
      queuePlan()
      if (prov.gemini) {
        if (script.narration) queueNarration()
        if (script.scenes?.length) queueTrailer()
      }
      if (prov.meshy) {
        const id = newAsset(eco.id, { kind: 'model_3d', title: 'AI Photoreal 3D Model (.glb)', prompt: script.model_prompt || '', status: 'queued' }, uid)
        started.push(id)
        runAsset(id, () => submitModel3d(eco, id))
      }
      queuePdf()
    }

    audit(req.ctx, getDef(eco.entity), eco.record_id, 'ecosystem-generate', { what: [null, b.what] }, eco.title)
    return { started }
  })

  // ── Add anything (notes, links, or any media/3D/doc file)
  app.post('/api/ecosystem/:id/assets', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const eco = loadEco(req, idOf((req.params as any).id))
    if (!req.isMultipart()) {
      const b = z.object({
        title: z.string().min(1).max(200),
        note: z.string().max(20000).optional(),
        url: z.string().url().max(2000).optional(),
        kind: z.enum(['note', 'upload']).optional(),
      }).parse(body(req))
      if (b.url && !/^https:\/\//i.test(b.url)) throw bad('Links must start with https://')
      const id = newAsset(eco.id, { kind: b.kind || 'note', title: b.title, prompt: b.note || '', external_url: b.url || null, status: 'ready' }, req.user!.id)
      return { id }
    }
    const ids: number[] = []
    let preferredKind = ''
    for await (const part of req.parts()) {
      if (part.type === 'field') {
        if (part.fieldname === 'kind') preferredKind = String(part.value || '')
        continue
      }
      const name = path.basename(part.filename || 'file').replace(/[^\w.\- ()]+/g, '_').slice(0, 150)
      const ext = path.extname(name).slice(1).toLowerCase()
      const spec = UPLOAD_EXTS[ext]
      if (!spec) {
        part.file.resume()
        throw bad(`.${ext || 'unknown'} files are not supported here`)
      }
      const buf = await part.toBuffer()
      if ((part.file as any).truncated) throw bad('File exceeds upload size limit')
      if (ext === 'glb' && buf.subarray(0, 4).toString('ascii') !== 'glTF') throw bad('That is not a valid GLB 3D model')
      if (ext === 'pdf' && buf.subarray(0, 5).toString('ascii') !== '%PDF-') throw bad('That is not a valid PDF')
      const stored = await storeBuffer(eco.id, name, buf, spec.mime)
      const finalKind = ['render', 'floor_plan', 'model_3d', 'soundtrack', 'trailer_clip', 'upload'].includes(preferredKind) ? preferredKind : spec.kind
      ids.push(newAsset(eco.id, { kind: finalKind, title: name, stored, mime: spec.mime, status: 'ready', provider: 'upload' }, req.user!.id))
    }
    if (!ids.length) throw bad('Choose a file to upload')
    return { ids }
  })

  app.patch('/api/ecosystem/assets/:aid', async (req) => {
    const { a } = loadAssetFor(req)
    const b = z.object({
      title: z.string().max(200).optional(),
      prompt: z.string().max(20000).optional(),
      voice: z.string().max(40).optional(),
      aspect_ratio: z.enum(['16:9', '9:16', '1:1']).optional(),
      external_url: z.string().max(2000).optional(),
    }).parse(body(req))
    const meta = safeJson(a.meta_json, {}) as Record<string, any>
    if (b.voice) meta.voice = b.voice
    if (b.aspect_ratio) meta.aspect_ratio = b.aspect_ratio
    if (b.external_url && !/^https:\/\//i.test(b.external_url)) throw bad('Links must start with https://')
    patchAsset(a.id, {
      title: b.title ?? a.title,
      prompt: b.prompt ?? a.prompt,
      external_url: b.external_url !== undefined ? (b.external_url || null) : a.external_url,
      meta_json: meta,
    })
    return { ok: true }
  })

  app.post('/api/ecosystem/assets/:aid/regenerate', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const { a, eco } = loadAssetFor(req)
    const run: Record<string, () => Promise<void>> = {
      trailer_clip: () => submitClip(eco, a.id),
      narration: () => generateNarration(eco, a.id),
      render: () => generateImage(eco, a.id),
      floor_plan: () => generateImage(eco, a.id),
      model_3d: () => (a.provider === 'swk-3d-engine' ? generateProceduralModel3d(eco, a.id) : submitModel3d(eco, a.id)),
      pdf_pack: () => buildPdfPack(eco, a.id),
    }
    const fn = run[a.kind]
    if (!fn) throw bad('This item cannot be regenerated; edit or replace it instead.')
    if (a.status === 'running') throw bad('Already generating')
    runAsset(a.id, fn)
    return { ok: true }
  })

  app.delete('/api/ecosystem/assets/:aid', async (req) => {
    const { a } = loadAssetFor(req)
    await deleteAsset(a)
    return { ok: true }
  })

  app.post('/api/ecosystem/assets/:aid/share', async (req) => {
    const { a } = loadAssetFor(req)
    if (a.kind !== 'pdf_pack' || a.status !== 'ready') throw bad('Only a finished PDF pack can be shared')
    const meta = safeJson(a.meta_json, {}) as Record<string, any>
    meta.share_token = meta.share_token || newShareToken()
    patchAsset(a.id, { meta_json: meta })
    return { token: meta.share_token, path: `/api/public/ecosystem/${meta.share_token}` }
  })

  app.delete('/api/ecosystem/assets/:aid/share', async (req) => {
    const { a } = loadAssetFor(req)
    const meta = safeJson(a.meta_json, {}) as Record<string, any>
    delete meta.share_token
    patchAsset(a.id, { meta_json: meta })
    return { ok: true }
  })

  const send = async (a: Record<string, any>, req: any, reply: any, inline = true) => {
    const mime = a.mime || 'application/octet-stream'
    const safeName = String(a.title || 'file').replace(/[^\w.\- ]+/g, '_')
    reply
      .header('Content-Type', mime)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`)
      .header('Cache-Control', 'private, max-age=60')
    const file = localPath(a.stored)
    if (file) {
      const size = fs.statSync(file).size
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''))
      if (m) {
        const start = m[1] ? Number(m[1]) : 0
        const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
        if (start > end || start >= size) return reply.status(416).header('Content-Range', `bytes */${size}`).send()
        return reply
          .status(206)
          .header('Content-Range', `bytes ${start}-${end}/${size}`)
          .header('Accept-Ranges', 'bytes')
          .header('Content-Length', end - start + 1)
          .send(fs.createReadStream(file, { start, end }))
      }
      return reply.header('Accept-Ranges', 'bytes').header('Content-Length', size).send(fs.createReadStream(file))
    }
    const s = await openStored(a.stored)
    if (!s) throw bad('The stored file is missing')
    return reply.send(s)
  }

  app.get('/api/ecosystem/assets/:aid/file', async (req, reply) => {
    const { a } = loadAssetFor(req)
    if (!a.stored) throw bad('Nothing generated yet')
    const inline = (req.query as any)?.download !== '1'
    return send(a, req, reply, inline)
  })

  app.get('/api/public/ecosystem/:token', { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }, async (req, reply) => {
    const token = String((req.params as any).token || '')
    if (!/^[\w-]{20,40}$/.test(token)) throw bad('Invalid link')
    const row = (q.all(
      `SELECT * FROM ecosystem_assets WHERE kind = 'pdf_pack' AND status = 'ready' AND deleted_at IS NULL AND meta_json LIKE ?`,
      `%"share_token":"${token}"%`,
    ) as any[])[0]
    if (!row || !row.stored || (safeJson(row.meta_json, {}) as any).share_token !== token) {
      return reply.status(404).send({ error: 'This link is no longer available' })
    }
    return send({ ...row, mime: 'application/pdf', title: `${row.title || 'Project Dossier'}.pdf` }, req, reply)
  })
}
