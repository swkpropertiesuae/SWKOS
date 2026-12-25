import type { FastifyInstance, FastifyRequest } from 'fastify'
import { q } from '../db'
import { HttpError, fromCents } from '../util'
import { canAccessSwkAdminLogic } from '../staff-access'
import { idOf, need } from './helpers'
import {
  DLD_COLUMNS, DLD_FIELD_LABELS, DLD_REQUIRED, analyseDld, commitDldImport, readDldFile, undoDldImport,
  type DldField, type DldMapping,
} from '../domain/dld-import'

import { matchMarket } from '../domain/permit-night'

const MAX_FILE_BYTES = 60 * 1024 * 1024

/** One uploaded file plus an optional "mapping" field: {"ref": 3, "date": 0, ...} (header index per field, -1 = none). */
async function readUpload(req: FastifyRequest) {
  let file: { name: string; buf: Buffer } | null = null
  let mapping: DldMapping = {}
  for await (const part of req.parts()) {
    if (part.type === 'field') {
      if (part.fieldname === 'mapping' && part.value) {
        try {
          const raw = JSON.parse(String(part.value))
          for (const k of Object.keys(DLD_COLUMNS) as DldField[]) if (Number.isInteger(raw?.[k])) mapping[k] = raw[k]
        } catch { throw new HttpError(400, 'The column choices could not be read. Reload the page and try again.') }
      }
      continue
    }
    if (file) throw new HttpError(400, 'Upload one file at a time.')
    const chunks: Buffer[] = []
    let total = 0
    for await (const chunk of part.file) {
      total += chunk.length
      if (total > MAX_FILE_BYTES) throw new HttpError(400, 'The file is larger than 60 MB. Download a shorter date range from the DLD page.')
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
    if (part.file.truncated) throw new HttpError(400, 'The file is larger than the upload limit. Download a shorter date range from the DLD page.')
    file = { name: String(part.filename || 'dld-file.csv'), buf: Buffer.concat(chunks) }
  }
  if (!file || !file.buf.length) throw new HttpError(400, 'Choose a DLD file (CSV or Excel) to upload.')
  if (!/\.(csv|txt|xlsx|xls)$/i.test(file.name)) throw new HttpError(400, 'Upload the CSV or Excel (.xlsx) file downloaded from the DLD open-data page.')
  return { file, mapping }
}

const fieldList = () => (Object.keys(DLD_COLUMNS) as DldField[]).map(k => ({ key: k, label: DLD_FIELD_LABELS[k], required: DLD_REQUIRED.includes(k) }))

export default async function dldRoutes(app: FastifyInstance) {
  // Check a file and show what would be imported. Saves nothing.
  app.post('/api/dld/preview', async (req) => {
    need(req, 'properties', 'create')
    const { file, mapping } = await readUpload(req)
    const a = analyseDld(await readDldFile(file.buf, file.name), mapping)
    return {
      file_name: file.name, format: a.format, headers: a.headers, mapping: a.mapping, missing: a.missing, fields: fieldList(),
      rows_total: a.rows_total, rows_valid: a.valid.length, rows_new: a.valid.length - a.already_imported,
      already_imported: a.already_imported, duplicates_in_file: a.duplicates_in_file, rows_rejected: a.issues.length,
      issues: a.issues.slice(0, 50), date_from: a.date_from, date_to: a.date_to,
      sample: a.valid.slice(0, 15),
    }
  })

  // Import a file: adds the new transactions as one import that can be undone.
  app.post('/api/dld/import', async (req) => {
    need(req, 'properties', 'create')
    const { file, mapping } = await readUpload(req)
    const a = analyseDld(await readDldFile(file.buf, file.name), mapping)
    if (!a.valid.length) throw new HttpError(400, a.missing.length ? 'Choose the missing columns first.' : 'No rows in this file could be imported. See the reasons in the preview.')
    const done = commitDldImport(a, file.name, req.ctx)
    // The same comparison as at night: a new DLD row may be one of our advertised units.
    try { matchMarket() } catch (e) { req.log.error({ err: e }, 'permit match') }
    return done
  })

  app.get('/api/dld/imports', async (req) => {
    need(req, 'properties', 'view')
    return { items: q.all(`SELECT * FROM dld_import_batches WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 100`) }
  })

  // Undo removes every transaction that import added. Owner, Admin and Operations Manager only.
  app.post('/api/dld/imports/:id/undo', async (req) => {
    need(req, 'properties', 'delete')
    if (!canAccessSwkAdminLogic(req.user)) throw new HttpError(403, 'Only the Owner, Admin or Operations Manager can undo an import.')
    return undoDldImport(idOf((req.params as { id: string }).id), req.ctx)
  })

  // What Market Pulse shows about the data: how fresh it is, and where it came from.
  app.get('/api/dld/status', async (req) => {
    if (!req.user || req.user.party_id) throw new HttpError(403, 'Staff only')
    const stats = q.get<any>(`SELECT COUNT(*) AS n, MAX(txn_date) AS latest, MIN(txn_date) AS earliest FROM dld_market_transactions WHERE deleted_at IS NULL`) ?? {}
    const last = q.get<any>(`SELECT batch_no, file_name, created_at, rows_added, imported_by_name FROM dld_import_batches WHERE deleted_at IS NULL AND status = 'Imported' ORDER BY id DESC LIMIT 1`)
    const byArea = q.all<any>(`SELECT COALESCE(community_code, area_name) AS area, MAX(area_name) AS area_name, COUNT(*) AS n, SUM(transacted_value_aed) AS value, SUM(area_sqft) AS sqft
      FROM dld_market_transactions WHERE deleted_at IS NULL AND procedure_type IN ('Off-Plan Sale (Oqood)', 'Secondary Ready Sale (Title Deed)') AND txn_date >= ?
      GROUP BY COALESCE(community_code, area_name) ORDER BY n DESC LIMIT 25`, new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10))
    return {
      transactions: Number(stats.n ?? 0), latest_date: stats.latest ?? null, earliest_date: stats.earliest ?? null, last_import: last ?? null,
      top_areas_30d: byArea.map(r => ({ area: r.area, area_name: r.area_name, sales: Number(r.n), value_aed: fromCents(r.value), avg_price_per_sqft: Number(r.sqft) > 0 ? Math.round(fromCents(r.value) / Number(r.sqft)) : null })),
    }
  })
}
