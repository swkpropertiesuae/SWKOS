import type { FastifyInstance } from 'fastify'
import { readStatement } from '../domain/statement-read'
import { HttpError, forbidden } from '../util'
import { getDef } from '../engine'
import { need } from './helpers'
import { extractText, mapToFields } from '../ocr'
import { aiConfigured } from '../ai/llm'
import { getUserQuotaStatus, recordUserUsage } from '../ai/omni-router'
import { ENTITIES } from '../../shared/entities'
import {
  canAccessDocumentTemplates,
  canViewEmployeeRecords,
  isRestrictedStaffUser,
  RESTRICTED_HR_PII_ENTITIES,
  RESTRICTED_STAFF_ALLOWED_ENTITIES,
} from '../staff-access'

const MAX_OCR_UPLOAD_BYTES = 20 * 1024 * 1024
const PII_SENSITIVE_OCR_ENTITIES = new Set([...RESTRICTED_HR_PII_ENTITIES, 'kyc_checks', 'aml_reports', 'users', 'parties', 'contacts'])

async function readPartBounded(stream: AsyncIterable<Buffer> & { truncated?: boolean; resume?: () => void }, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of stream) {
    total += chunk.length
    if (total > maxBytes) {
      try { stream.resume?.() } catch { /* ignore */ }
      throw new HttpError(413, 'Files can be up to 20 MB')
    }
    chunks.push(chunk)
  }
  if (stream.truncated) throw new HttpError(413, 'Files can be up to 20 MB')
  return Buffer.concat(chunks, total)
}

/** Upload any document, read it (OCR where needed) and, when a record type is given, arrange it into that record's fields for review before import. */
export default async function (app: FastifyInstance) {
  // Mortgage desk: read a client's bank statement into monthly figures. The file is not saved.
  app.post('/api/mortgage-desk/read-statement', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req) => {
    if (!req.user || req.user.party_id || isRestrictedStaffUser(req.user)) throw forbidden('Mortgage Desk requires advisory or leadership access.')
    need(req, 'sales', 'view')
    if (!req.isMultipart()) throw new HttpError(400, 'Upload a file')
    const part = await req.file()
    if (!part) throw new HttpError(400, 'No file received')
    const buf = await readPartBounded(part.file, MAX_OCR_UPLOAD_BYTES)
    return readStatement(buf, part.filename || 'statement', (part.mimetype || '').split(';')[0]!.toLowerCase())
  })
  app.post('/api/ocr/extract', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req) => {
    if (!req.user || req.user.party_id) throw new HttpError(403, 'Staff only')
    if (!req.isMultipart()) throw new HttpError(400, 'Upload a file')
    let entity = '', file: { buf: Buffer; name: string; mime: string } | null = null
    for await (const part of req.parts()) {
      if (part.type === 'field') { if (part.fieldname === 'entity') entity = String(part.value ?? '').trim(); continue }
      if (file) { part.file.resume(); continue }
      const buf = await readPartBounded(part.file, MAX_OCR_UPLOAD_BYTES)
      file = { buf, name: part.filename || 'document', mime: (part.mimetype || '').split(';')[0]!.toLowerCase() }
    }
    if (!file) throw new HttpError(400, 'No file received')
    let targetDef = null
    if (entity) {
      if (!Object.hasOwn(ENTITIES, entity)) throw new HttpError(400, 'Unknown record type')
      targetDef = getDef(entity)
      need(req, targetDef.module, 'create')
      if (RESTRICTED_HR_PII_ENTITIES.has(targetDef.key) && !canViewEmployeeRecords(req.user)) {
        throw forbidden('Access restricted: HR, payroll, salary, and staff visa records are only accessible to Owner, Admin, Operations Manager, and HR.')
      }
      if (targetDef.key === 'doc_templates' && !canAccessDocumentTemplates(req.user)) {
        throw forbidden('Access restricted: Document templates are restricted to Owner, Admin, HR, and Office Admin.')
      }
      if (isRestrictedStaffUser(req.user) && !RESTRICTED_STAFF_ALLOWED_ENTITIES.has(targetDef.key)) {
        throw forbidden('Access restricted for your account role.')
      }
    }
    if (targetDef && aiConfigured() && !PII_SENSITIVE_OCR_ENTITIES.has(targetDef.key)) {
      const qs = getUserQuotaStatus(req.user)
      if (!qs.unlimited && qs.remaining_today !== null && qs.remaining_today <= 0) {
        throw new HttpError(429, `Daily AI request limit (${qs.daily_limit}) reached. Your fair-share quota resets tomorrow.`)
      }
    }
    let ex
    try { ex = await extractText(file.buf, file.name, file.mime) } catch (e: any) { throw new HttpError(e instanceof HttpError ? e.status : 400, e?.message || 'The document could not be read') }
    if (!ex.text) return { ...ex, file: file.name, records: [], by: 'rules', warning: 'No readable text was found in this file.' }
    const mapped = targetDef ? await mapToFields(ex.text, targetDef) : { records: [], by: 'rules' as const }
    if (mapped.by === 'ai') recordUserUsage(req.user, 0)
    return { ...ex, file: file.name, ...mapped }
  })
}
