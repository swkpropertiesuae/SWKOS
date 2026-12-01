import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q } from '../db'
import { audit, can, getDef, getRecord } from '../engine'
import { forbidden, nowIso, safeJson } from '../util'
import { idOf } from './helpers'
import { RESTRICTED_HR_PII_ENTITIES, canViewEmployeeRecords } from '../../shared/swk-staff-access'

/**
 * The review step before a document goes to a client or is downloaded: parts that are hidden, single blocks that
 * are hidden, and text that was edited, per record. The print page applies it, so the browser print, the server
 * PDF download and the PDF e-mailed to the client all show the reviewed version. Edits are plain text only.
 */
export const reviewSchema = z.object({
  hidden_parts: z.array(z.string().max(80)).max(60).default([]),
  hidden: z.array(z.object({ key: z.string().max(20), orig: z.string().max(4000) })).max(400).default([]),
  edits: z.array(z.object({ key: z.string().max(20), orig: z.string().max(4000), text: z.string().max(8000) })).max(400).default([]),
}).strict()
export type DocumentReview = z.infer<typeof reviewSchema>
const EMPTY: DocumentReview = { hidden_parts: [], hidden: [], edits: [] }

function access(req: any, write: boolean) {
  const p = req.params as { entity: string; id: string }
  const def = getDef(p.entity)
  if (def.child) throw forbidden('Review the parent document instead')
  if (RESTRICTED_HR_PII_ENTITIES.has(def.key) && !canViewEmployeeRecords(req.user)) throw forbidden('Employee and HR records are restricted')
  const rec = getRecord(def, idOf(p.id), req.ctx, { children: false }) // throws when the user cannot see it
  if (write && !(can(req.user, def.module, 'edit') || can(req.user, def.module, 'create'))) throw forbidden('You can view this document but not change how it is sent')
  return { def, rec }
}

export function readReview(entity: string, id: number): DocumentReview {
  const raw = q.val<string>(`SELECT data_json FROM document_reviews WHERE entity = ? AND record_id = ?`, entity, id)
  const parsed = reviewSchema.safeParse(safeJson(raw ?? 'null', null) ?? EMPTY)
  return parsed.success ? parsed.data : EMPTY
}

export default async function (app: FastifyInstance) {
  app.get('/api/document-review/:entity/:id', async req => {
    const { def, rec } = access(req, false)
    const row = q.get<any>(`SELECT updated_by_name, updated_at FROM document_reviews WHERE entity = ? AND record_id = ?`, def.key, rec.id)
    return { ...readReview(def.key, rec.id), updated_by_name: row?.updated_by_name ?? null, updated_at: row?.updated_at ?? null }
  })
  app.put('/api/document-review/:entity/:id', async req => {
    const { def, rec } = access(req, true)
    const body = reviewSchema.parse(req.body ?? {})
    const now = nowIso()
    q.run(`INSERT INTO document_reviews(entity, record_id, data_json, updated_by, updated_by_name, updated_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT(entity, record_id) DO UPDATE SET data_json = excluded.data_json, updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name, updated_at = excluded.updated_at`,
      def.key, rec.id, JSON.stringify(body), req.user!.id, req.user!.name, now)
    audit(req.ctx, def, rec.id, 'document_review', { hidden_parts: body.hidden_parts, hidden: body.hidden.length, edits: body.edits.length }, String(rec._title ?? rec.id))
    return { ok: true, updated_at: now }
  })
  app.delete('/api/document-review/:entity/:id', async req => {
    const { def, rec } = access(req, true)
    q.run(`DELETE FROM document_reviews WHERE entity = ? AND record_id = ?`, def.key, rec.id)
    audit(req.ctx, def, rec.id, 'document_review_reset', {}, String(rec._title ?? rec.id))
    return { ok: true }
  })
}
