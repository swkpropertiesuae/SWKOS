import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { createRecord, getDef } from '../engine'
import { q } from '../db'
import { HttpError, bad, notFound } from '../util'
import { need } from './helpers'
import { BUSINESS_LINES } from '../../shared/business-lines'
import { applyImport, planImport, readInventoryFile, UNIT_STATUSES } from '../domain/inventory-import'

const MAX_BYTES = 20 * 1024 * 1024
const DEPARTMENT = { Leasing: 'Leasing', 'Off-Plan': 'Sales of Off-Plan Projects', Secondary: 'Secondary Projects', Commercial: 'Secondary Projects' } as const

async function readPart(stream: AsyncIterable<Buffer> & { truncated?: boolean }): Promise<Buffer> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const c of stream) {
    total += c.length
    if (total > MAX_BYTES) throw new HttpError(413, 'Files can be up to 20 MB')
    chunks.push(c)
  }
  if (stream.truncated) throw new HttpError(413, 'Files can be up to 20 MB')
  return Buffer.concat(chunks, total)
}

const projectExists = (id: number) => !!q.get(`SELECT id FROM properties WHERE id = ? AND deleted_at IS NULL`, id)

const num = z.number().finite().nonnegative().max(10_000_000_000).nullable().optional()
const unitZ = z.object({
  unit_no: z.string().trim().min(1).max(40),
  project: z.string().max(120).optional(),
  bedrooms: z.number().int().min(0).max(20).nullable().optional(),
  unit_type: z.string().max(40).optional(),
  area_sqft: num, sale_price: num, rent_annual: num, service_charge_annual: num,
  status: z.enum(UNIT_STATUSES).optional(),
  floor_no: z.number().int().min(-10).max(300).nullable().optional(),
  view: z.string().max(80).optional(),
})
const applyZ = z.object({
  project_id: z.number().int().positive().optional(),
  new_project: z.object({ title: z.string().trim().min(2).max(160), line: z.enum(BUSINESS_LINES), developer: z.string().trim().max(120).optional() }).optional(),
  units: z.array(unitZ).min(1).max(3000),
  missing_status: z.enum(['keep', 'Sold', 'Blocked']).default('keep'),
})

/**
 * Inventory lists from developers and management: upload any file, review what changes, then apply.
 * Applying writes OS units through the engine, so the OS screens, the Sales Desk inventory feed and the app update live.
 */
export default async function (app: FastifyInstance) {
  app.get('/api/inventory-import/projects', async (req) => {
    need(req, 'properties', 'view')
    return {
      projects: q.all(`SELECT id, title, department_division, is_off_plan, total_units, available_units FROM properties WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 500`),
    }
  })

  app.post('/api/inventory-import/preview', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req) => {
    need(req, 'properties', 'create')
    if (!req.isMultipart()) throw bad('Upload a file')
    let projectId: number | null = null, file: { buf: Buffer; name: string; mime: string } | null = null
    for await (const part of req.parts()) {
      if (part.type === 'field') { if (part.fieldname === 'project_id' && /^\d+$/.test(String(part.value))) projectId = Number(part.value); continue }
      if (file) { part.file.resume(); continue }
      file = { buf: await readPart(part.file), name: part.filename || 'inventory', mime: (part.mimetype || '').split(';')[0]!.toLowerCase() }
    }
    if (!file) throw bad('No file received')
    if (projectId && !projectExists(projectId)) throw notFound('Project not found')
    const read = await readInventoryFile(file.buf, file.name, file.mime)
    return { file: file.name, ...read, plan: planImport(projectId, read.units) }
  })

  app.post('/api/inventory-import/apply', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    need(req, 'properties', 'create')
    need(req, 'properties', 'edit')
    const b = applyZ.parse(req.body)
    let projectId = b.project_id ?? null
    if (projectId && !projectExists(projectId)) throw notFound('Project not found')
    if (!projectId) {
      if (!b.new_project) throw bad('Pick the project, or name a new one')
      const np = b.new_project
      const rec = createRecord(getDef('properties'), {
        title: np.title, project_name: np.title, property_type: 'Apartment', department_division: DEPARTMENT[np.line],
        is_off_plan: np.line === 'Off-Plan', inventory_source_type: np.line === 'Leasing' ? 'Direct Landlord' : 'Direct Developer',
        status: np.line === 'Off-Plan' ? 'Off-Plan' : 'Available', notes: np.developer ? `Developer / management: ${np.developer}` : '',
      }, req.ctx)
      projectId = Number(rec.id)
    }
    const result = applyImport(req.ctx, { projectId, units: b.units, missingStatus: b.missing_status })
    return { project_id: projectId, ...result }
  })
}
