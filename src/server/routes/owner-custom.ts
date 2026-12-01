import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q } from '../db'
import { audit, getDef } from '../engine'
import { bad, forbidden, nowIso, safeJson } from '../util'
import { ENTITIES } from '../../shared/entities'
import type { EntityDef } from '../../shared/types'
import { isOwnerUser, postCustomInvoice } from '../domain/owner-custom'
import { can } from '../engine'

/**
 * Owner-only screen customisation: rename any field, hide it from forms, choose the list columns and
 * rename form sections, for every record type. Stored once (settings.entity_layouts) and applied to
 * everybody through /api/meta. Custom fields themselves live in the custom_fields records.
 */
const KEY = 'entity_layouts'

export const layoutOverrideSchema = z.object({
  labels: z.record(z.string(), z.string().trim().max(80)).default({}),
  hideForm: z.array(z.string().max(64)).max(300).default([]),
  hideList: z.array(z.string().max(64)).max(300).default([]),
  showList: z.array(z.string().max(64)).max(40).default([]),
  sections: z.record(z.string(), z.string().trim().max(60)).default({}),
}).strict()
export type LayoutOverride = z.infer<typeof layoutOverrideSchema>

export function readEntityLayouts(): Record<string, LayoutOverride> {
  const raw = q.val<string>(`SELECT value FROM settings WHERE key = ?`, KEY)
  const obj = safeJson<Record<string, unknown>>(raw ?? '{}', {}) ?? {}
  const out: Record<string, LayoutOverride> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (!ENTITIES[k]) continue
    const p = layoutOverrideSchema.safeParse(v)
    if (p.success) out[k] = p.data
  }
  return out
}

/** Apply the Owner's overrides to an entity definition (labels, visibility, columns, section names). */
export function applyEntityLayout<T extends EntityDef>(def: T, o: LayoutOverride | undefined): T {
  if (!o) return def
  const required = new Set(def.fields.filter(f => f.required).map(f => f.name))
  return {
    ...def,
    fields: def.fields.map(f => {
      const n = { ...f }
      if (o.labels[f.name]) n.label = o.labels[f.name]
      if (o.hideForm.includes(f.name) && !required.has(f.name)) n.hidden = true
      if (o.hideList.includes(f.name)) n.list = false
      if (o.showList.includes(f.name)) n.list = true
      if (f.section && o.sections[f.section]) n.section = o.sections[f.section]
      return n
    }),
  }
}

export default async function (app: FastifyInstance) {
  app.get('/api/owner/entity-layouts', async req => {
    if (!isOwnerUser(req.user)) throw forbidden('Only the Owner can customise screens')
    return { layouts: readEntityLayouts() }
  })

  app.put('/api/owner/entity-layouts/:entity', async req => {
    const user = req.user!
    if (!isOwnerUser(user)) throw forbidden('Only the Owner can customise screens')
    const entity = String((req.params as { entity: string }).entity)
    const def = ENTITIES[entity]
    if (!def) throw bad(`Unknown record type "${entity}"`)
    const body = layoutOverrideSchema.parse(req.body ?? {})
    const names = new Set(def.fields.map(f => f.name))
    const clean: LayoutOverride = {
      labels: Object.fromEntries(Object.entries(body.labels).filter(([k, v]) => names.has(k) && v)),
      hideForm: body.hideForm.filter(n => names.has(n)),
      hideList: body.hideList.filter(n => names.has(n)),
      showList: body.showList.filter(n => names.has(n)),
      sections: body.sections,
    }
    const all = readEntityLayouts()
    const before = all[entity] ?? null
    all[entity] = clean
    q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, KEY, JSON.stringify(all), nowIso())
    audit(req.ctx, getDef(entity), 0, 'owner_customise_screen', { before, after: clean }, `${def.plural} screen layout`)
    return { layout: clean }
  })

  // Invoice Designer → accounts (journal, receivables, VAT return)
  app.post('/api/finance/custom-invoices/:id/post', async req => {
    if (!can(req.user, 'finance', 'edit')) throw forbidden('You need finance edit rights to post invoices')
    const id = Number((req.params as { id: string }).id)
    const b = z.object({ credit_reason: z.string().trim().max(500).optional() }).parse(req.body ?? {})
    return postCustomInvoice(id, req.ctx, b)
  })

  app.delete('/api/owner/entity-layouts/:entity', async req => {
    if (!isOwnerUser(req.user)) throw forbidden('Only the Owner can customise screens')
    const entity = String((req.params as { entity: string }).entity)
    const all = readEntityLayouts()
    delete all[entity]
    q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, KEY, JSON.stringify(all), nowIso())
    if (ENTITIES[entity]) audit(req.ctx, getDef(entity), 0, 'owner_customise_screen_reset', {}, `${ENTITIES[entity].plural} screen layout`)
    return { ok: true }
  })
}
