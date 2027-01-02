import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q } from '../db'
import { audit, getDef } from '../engine'
import { bad, forbidden, nowIso, safeJson } from '../util'
import { ENTITIES } from '../../shared/entities'
import { optionsEditable, optValue, type EntityDef } from '../../shared/types'
import { isOwnerUser, postCustomInvoice } from '../domain/owner-custom'
import { can } from '../engine'
import { idOf } from './helpers'

/**
 * Owner-only screen customisation: rename any field, hide it from forms, choose the list columns, change the
 * list of a drop-down and rename form sections, for every record type. Stored once (settings.entity_layouts) and applied to
 * everybody through /api/meta. Custom fields themselves live in the custom_fields records.
 */
const KEY = 'entity_layouts'

export const layoutOverrideSchema = z.object({
  labels: z.record(z.string(), z.string().trim().max(80)).default({}),
  hideForm: z.array(z.string().max(64)).max(300).default([]),
  hideList: z.array(z.string().max(64)).max(300).default([]),
  showList: z.array(z.string().max(64)).max(40).default([]),
  sections: z.record(z.string(), z.string().trim().max(60)).default({}),
  options: z.record(z.string(), z.array(z.string().trim().min(1).max(120)).max(100)).default({}),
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
      // an option that stays keeps its label and colour
      if (o.options[f.name]?.length && optionsEditable(def, f)) n.options = o.options[f.name].map(v => f.options?.find(x => optValue(x) === v) ?? v)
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
      options: Object.fromEntries(def.fields.filter(f => optionsEditable(def, f) && body.options[f.name]?.length).map(f => [f.name, [...new Set(body.options[f.name])]])),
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
    const id = idOf((req.params as { id: string }).id)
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

  // ---------------- God-Level Page Customiser (per-route hidden/renamed sections, custom blocks & free stickies) ----------------
  const FORBIDDEN_OBJ_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
  const PAGE_LAYOUTS_KEY = 'swk_page_layouts'
  const readPageLayouts = (): Record<string, any> => {
    const raw = q.val<string>(`SELECT value FROM settings WHERE key = ?`, PAGE_LAYOUTS_KEY)
    const parsed = safeJson<Record<string, any>>(raw ?? '{}', {})
    return parsed && typeof parsed === 'object' ? parsed : {}
  }

  app.get('/api/owner/page-layouts', async req => {
    if (!req.user || req.user.party_id) throw forbidden('Staff access required')
    const page = String((req.query as { page?: string })?.page || '/home').slice(0, 180)
    const all = readPageLayouts()
    const layout = (!FORBIDDEN_OBJ_KEYS.has(page) && Object.hasOwn(all, page)) ? all[page] : { hidden: [], added: [], renamed: {}, freeStickies: [] }
    return { page, layout }
  })

  app.put('/api/owner/page-layouts', async req => {
    if (!isOwnerUser(req.user)) throw forbidden('Only the Owner can customise pages')
    const body = z.object({
      page: z.string().trim().min(1).max(180),
      layout: z.object({
        hidden: z.array(z.string().max(160)).max(200).default([]),
        renamed: z.record(z.string().max(160), z.object({ title: z.string().max(160) })).default({}),
        added: z.array(z.any()).max(40).default([]),
        freeStickies: z.array(z.any()).max(40).default([]),
      }),
    }).parse(req.body ?? {})
    if (FORBIDDEN_OBJ_KEYS.has(body.page)) throw bad('Invalid page key')
    const all = readPageLayouts()
    all[body.page] = body.layout
    q.run(
      `INSERT INTO settings(key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      PAGE_LAYOUTS_KEY,
      JSON.stringify(all),
      nowIso(),
    )
    return { ok: true, page: body.page, layout: body.layout }
  })

  // ---------------- God-Level Launcher Module Customiser (add/rename/recolor/hide/reorder modules) ----------------
  const CUSTOM_MODULES_KEY = 'swk_custom_modules'
  type CustomModulesStore = {
    eyebrow: string
    heading: string
    modules: Array<{
      key: string
      slug: string
      label: string
      blurb: string
      tone: string
      iconName: string
      ownerOnly: boolean
      createdAt: string
    }>
    overrides: Record<string, { label?: string; blurb?: string; tone?: string; hidden?: boolean }>
    order: string[]
  }
  const DEFAULT_MOD_STORE: CustomModulesStore = {
    eyebrow: 'Sections',
    heading: 'All sections',
    modules: [],
    overrides: {},
    order: [],
  }
  const readCustomModules = (): CustomModulesStore => {
    const raw = q.val<string>(`SELECT value FROM settings WHERE key = ?`, CUSTOM_MODULES_KEY)
    const parsed = safeJson<Partial<CustomModulesStore>>(raw ?? '{}', {})
    return {
      eyebrow: typeof parsed?.eyebrow === 'string' && parsed.eyebrow.trim() ? parsed.eyebrow : 'Sections',
      heading: typeof parsed?.heading === 'string' && parsed.heading.trim() ? parsed.heading : 'All sections',
      modules: Array.isArray(parsed?.modules) ? parsed.modules : [],
      overrides: parsed?.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      order: Array.isArray(parsed?.order) ? parsed.order : [],
    }
  }
  const saveCustomModules = (store: CustomModulesStore) => {
    q.run(
      `INSERT INTO settings(key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      CUSTOM_MODULES_KEY,
      JSON.stringify(store),
      nowIso(),
    )
  }

  app.get('/api/owner/custom-modules', async req => {
    if (!req.user || req.user.party_id) throw forbidden('Staff access required')
    const store = readCustomModules()
    const isOwn = isOwnerUser(req.user)
    return {
      store: {
        ...store,
        modules: isOwn ? store.modules : store.modules.filter(m => !m.ownerOnly),
      },
    }
  })

  app.post('/api/owner/custom-modules', async req => {
    if (!isOwnerUser(req.user)) throw forbidden('Only the Owner can customise modules')
    const b = (req.body ?? {}) as Record<string, any>
    const action = String(b.action || '')
    const store = readCustomModules()

    if (action === 'add_module') {
      const label = String(b.label || '').trim().slice(0, 80)
      if (!label) throw bad('Module name is required')
      const baseSlug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 42) || 'module'
      let slug = baseSlug
      let n = 2
      while (store.modules.some(m => m.slug === slug)) {
        slug = `${baseSlug}-${n++}`
      }
      const key = `custom_${slug.replace(/-/g, '_')}`
      store.modules.push({
        key,
        slug,
        label,
        blurb: String(b.blurb || 'Custom workspace module with sub-pages, tables, sheets & notes').trim().slice(0, 180),
        tone: ['navy', 'gold', 'emerald', 'slate', 'rose', 'violet'].includes(String(b.tone)) ? String(b.tone) : 'navy',
        iconName: String(b.iconName || 'Layers').slice(0, 32),
        ownerOnly: Boolean(b.ownerOnly),
        createdAt: nowIso(),
      })
      if (!store.order.includes(key)) store.order.push(key)
    } else if (action === 'update_module') {
      const key = String(b.key || '')
      store.modules = store.modules.map(m =>
        m.key === key
          ? {
              ...m,
              label: String(b.label || m.label).trim().slice(0, 80),
              blurb: String(b.blurb ?? m.blurb).trim().slice(0, 180),
              tone: ['navy', 'gold', 'emerald', 'slate', 'rose', 'violet'].includes(String(b.tone)) ? String(b.tone) : m.tone,
              iconName: String(b.iconName || m.iconName).slice(0, 32),
              ownerOnly: typeof b.ownerOnly === 'boolean' ? b.ownerOnly : m.ownerOnly,
            }
          : m,
      )
    } else if (action === 'delete_module') {
      const key = String(b.key || '')
      store.modules = store.modules.filter(m => m.key !== key)
      if (!FORBIDDEN_OBJ_KEYS.has(key)) delete store.overrides[key]
      store.order = store.order.filter(k => k !== key)
    } else if (action === 'override_module') {
      const key = String(b.key || '').slice(0, 64)
      if (!key || FORBIDDEN_OBJ_KEYS.has(key)) throw bad('Invalid module key')
      if (b.reset) {
        delete store.overrides[key]
      } else {
        const cur = Object.hasOwn(store.overrides, key) ? store.overrides[key] : {}
        store.overrides[key] = {
          ...cur,
          ...(typeof b.label === 'string' ? { label: b.label.trim().slice(0, 80) } : {}),
          ...(typeof b.blurb === 'string' ? { blurb: b.blurb.trim().slice(0, 180) } : {}),
          ...(typeof b.tone === 'string' && ['navy', 'gold', 'emerald', 'slate', 'rose', 'violet'].includes(b.tone) ? { tone: b.tone } : {}),
          ...(typeof b.hidden === 'boolean' ? { hidden: b.hidden } : {}),
        }
      }
    } else if (action === 'reorder') {
      if (Array.isArray(b.order)) {
        store.order = b.order.filter((k: unknown): k is string => typeof k === 'string' && k.length <= 64).slice(0, 80)
      }
    } else if (action === 'rename_header') {
      if (typeof b.heading === 'string' && b.heading.trim()) store.heading = b.heading.trim().slice(0, 80)
      if (typeof b.eyebrow === 'string' && b.eyebrow.trim()) store.eyebrow = b.eyebrow.trim().slice(0, 48)
    } else {
      throw bad('Unsupported custom module action')
    }

    saveCustomModules(store)
    return { ok: true, store }
  })
}

