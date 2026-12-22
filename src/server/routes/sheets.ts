/** Every kind of entry as a sheet with rows and columns, for the website and the app. See domain/sheets.ts. */
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { loadSheet, sheetList } from '../domain/sheets'
import { buildXlsxBuffer } from '../domain/xlsx-builder'
import { notFound, todayStr } from '../util'
import { showDates } from '../../shared/dates'
import { staffOnly } from './expenses'

const PAGE = 200
export default async function (app: FastifyInstance) {
  app.get('/api/v1/sheets', async req => { staffOnly(req); return { sheets: sheetList() } })

  app.get('/api/v1/sheets/:key', async (req, reply) => {
    const u = staffOnly(req)
    const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    const month = todayStr().slice(0, 7)
    const p = z.object({ from: iso.default(`${month}-01`), to: iso.default(`${month}-31`), user: z.coerce.number().int().positive().optional(), page: z.coerce.number().int().min(1).default(1), format: z.enum(['json', 'xlsx']).default('json') }).parse(req.query)
    const sheet = loadSheet(u, String((req.params as any).key), p.from, p.to, p.user)
    if (!sheet) throw notFound('Sheet not found')
    if (p.format === 'xlsx') {
      const cell = (v: unknown) => (typeof v === 'number' ? v : showDates(String(v ?? '')))
      const total = sheet.columns.map((c, i) => (i === 0 ? 'Total' : c.type ? sheet.totals[c.key]! : ''))
      reply.header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('content-disposition', `attachment; filename="${sheet.key}-${p.from}-${p.to}.xlsx"`)
      return buildXlsxBuffer([{ name: sheet.label, headers: sheet.columns.map(c => c.label), rows: [...sheet.rows.map(r => sheet.columns.map(c => cell(r[c.key]))), ...(Object.keys(sheet.totals).length ? [total] : [])] }])
    }
    return { ...sheet, from: p.from, to: p.to, count: sheet.rows.length, page: p.page, pages: Math.max(1, Math.ceil(sheet.rows.length / PAGE)), rows: sheet.rows.slice((p.page - 1) * PAGE, p.page * PAGE) }
  })
}
